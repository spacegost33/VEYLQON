package com.veylqon.air

import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.SystemClock

/**
 * Main-process controller only. No model or native synthesis calls live here.
 * A native abort/OOM in the separate voice process must not close AIR or its
 * microphone service. All controller operations except the diagnostic getter
 * run on the main looper (the same one used by AirWakeLocalVoice).
 */
internal object AirNeuralVoice {
    private val main = Handler(Looper.getMainLooper())
    private const val ROOT = "air-voice"
    private const val PREPARE_MS = 45_000L
    @Volatile private var state = "idle"
    private var refs = 0
    private var failed = false
    private var link: Connection? = null
    private var nextId = 0
    private var active: Turn? = null

    fun status(): String = state

    internal class Turn internal constructor(val id: Int, internal val done: (Boolean, Boolean) -> Unit) {
        internal var started = false
        internal var startup: Runnable? = null
        fun cancel() { AirNeuralVoice.cancel(this) }
    }

    private class Connection(val context: Context) : ServiceConnection {
        var bound = false
        var peer: Messenger? = null
        val watchdog = Runnable { if (link === this) drop(this, "unavailable", true) }
        val receiver = Messenger(Handler(Looper.getMainLooper()) { msg ->
            if (link === this && msg.sendingUid == android.os.Process.myUid()) {
                when (msg.what) {
                    AirVoiceWire.PREPARED -> {
                        main.removeCallbacks(watchdog)
                        val status = msg.data.getString("status") ?: "unavailable"
                        if (status == "ready") state = status
                        else drop(this, if (status == "low-memory") status else "unavailable", false)
                    }
                    AirVoiceWire.STARTED -> active?.takeIf { it.id == msg.arg1 }?.let { turn ->
                        turn.started = true
                        turn.startup?.let(main::removeCallbacks)
                        turn.startup = null
                    }
                    AirVoiceWire.FINISHED -> active?.takeIf { it.id == msg.arg1 }?.let { turn ->
                        complete(turn, msg.arg2 == 1, turn.started || msg.data.getBoolean("started"))
                    }
                }
            }
            true
        })
        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            if (link !== this) return
            peer = Messenger(binder)
            if (!send(AirVoiceWire.PREPARE)) drop(this, "unavailable", true)
        }
        override fun onServiceDisconnected(name: ComponentName) { if (link === this) drop(this, "unavailable", true) }
        override fun onBindingDied(name: ComponentName) { if (link === this) drop(this, "unavailable", true) }
        override fun onNullBinding(name: ComponentName) { if (link === this) drop(this, "unavailable", true) }
        fun send(what: Int, id: Int = 0, data: Bundle? = null): Boolean {
            val remote = peer ?: return false
            return try {
                remote.send(Message.obtain(null, what, id, 0).apply {
                    replyTo = receiver
                    if (data != null) this.data = data
                })
                true
            } catch (_: Exception) { false }
        }
    }

    fun acquire(context: Context) {
        refs++
        if (refs != 1) return
        if (failed) { state = "unavailable"; return }
        val application = context.applicationContext
        // Avoid binding the voice process in lightweight APKs.
        val assets = try { application.assets.list(ROOT)?.toSet().orEmpty() } catch (_: Exception) { emptySet() }
        if (!assets.containsAll(listOf("voice.onnx", "tokens.txt", "espeak-ng-data"))) {
            state = "not-bundled"
            return
        }
        val connection = Connection(application)
        link = connection
        state = "preparing"
        try {
            connection.bound = application.bindService(
                Intent(application, AirNeuralVoiceService::class.java),
                connection, Context.BIND_AUTO_CREATE
            )
        } catch (_: Exception) {}
        if (!connection.bound) { drop(connection, "unavailable", true); return }
        main.postDelayed(connection.watchdog, PREPARE_MS)
    }

    fun release() {
        if (refs <= 0) return
        refs--
        if (refs != 0) return
        active?.let(::cancel)
        link?.let { drop(it, if (failed) "unavailable" else "idle", false) }
        if (!failed) state = "idle"
    }

    /** Null means use the already-warmed offline platform voice immediately. */
    fun speak(text: String, limit: Long, done: (Boolean, Boolean) -> Unit): Turn? {
        val connection = link ?: return null
        if (state != "ready" || refs <= 0 || active != null || text.isBlank() || limit <= 0) return null
        // Only the pre-generated English cue uses the neural engine in the
        // time-critical wake path. A cold inference must not delay listening.
        if (limit <= 2200L && !text.trim().equals("Ready, sir.", ignoreCase = true)) return null
        val turn = Turn(++nextId, done)
        active = turn
        val payload = Bundle().apply {
            putString("text", text.take(1800))
            putLong("deadline", SystemClock.elapsedRealtime() + limit.coerceAtMost(20_000L))
            putBoolean("quick", limit <= 2200L)
        }
        if (!connection.send(AirVoiceWire.SPEAK, turn.id, payload)) {
            active = null
            drop(connection, "unavailable", true)
            return null
        }
        // Reserve time for a real fallback before the outer speech timeout.
        // Native inference may get stuck without calling a callback.
        val beginBy = if (limit <= 2200L) 350L else (limit / 3).coerceIn(750L, 4000L)
        val startup = Runnable {
            if (active !== turn || turn.started) return@Runnable
            connection.send(AirVoiceWire.CANCEL, turn.id)
            if (limit > 2200L) drop(connection, "unavailable", true)
            else complete(turn, false, false)
        }
        turn.startup = startup
        main.postDelayed(startup, beginBy)
        return turn
    }

    private fun complete(turn: Turn, success: Boolean, started: Boolean) {
        if (active !== turn) return
        active = null
        turn.startup?.let(main::removeCallbacks)
        turn.startup = null
        turn.done(success, started)
    }

    private fun cancel(turn: Turn) {
        if (active !== turn) return
        active = null
        turn.startup?.let(main::removeCallbacks)
        turn.startup = null
        link?.send(AirVoiceWire.CANCEL, turn.id)
    }

    private fun drop(connection: Connection, newState: String, tripBreaker: Boolean) {
        if (link !== connection) return
        // Prevent Android from repeatedly restarting a crashing native worker.
        link = null
        if (tripBreaker) failed = true
        state = newState
        main.removeCallbacks(connection.watchdog)
        connection.peer = null
        if (connection.bound) try { connection.context.unbindService(connection) } catch (_: Exception) {}
        connection.bound = false
        active?.let { complete(it, false, it.started) }
    }
}

internal object AirVoiceWire {
    const val PREPARE = 1
    const val SPEAK = 2
    const val CANCEL = 3
    const val PREPARED = 4
    const val STARTED = 5
    const val FINISHED = 6
}
