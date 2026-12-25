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
 * Main-process controller only. The one approved neural voice runs in a
 * private child process. On worker failure we re-warm that SAME voice with
 * bounded backoff; never substitute a device-dependent speaker.
 */
internal object AirNeuralVoice {
    private val main = Handler(Looper.getMainLooper())
    private const val ROOT = "air-voice"
    private const val PREPARE_MS = 45_000L
    private const val IDLE_PING_MS = 60_000L
    private const val PING_TIMEOUT_MS = 5000L
    @Volatile private var state = "idle"
    private var refs = 0
    private var app: Context? = null
    private var packPresent = false
    private var link: Connection? = null
    private var nextId = 0
    private var active: Turn? = null
    private var retry: Runnable? = null
    private val recovery = AirVoiceRecoveryPolicy()
    fun status(): String = state

    internal class Turn internal constructor(
        val id: Int, val text: String, val deadline: Long, val quick: Boolean,
        internal val done: (Boolean, Boolean) -> Unit
    ) {
        internal var started = false
        internal var sent = false
        internal var startup: Runnable? = null
        internal var timeout: Runnable? = null
        fun cancel() { AirNeuralVoice.cancel(this) }
    }

    private class Connection(val context: Context) : ServiceConnection {
        var bound = false
        var peer: Messenger? = null
        private var pingId = 0
        val watchdog = Runnable { if (link === this) drop(this, "unavailable") }
        private val pongTimeout = Runnable { if (link === this) drop(this, "unavailable") }
        private val heartbeat = Runnable {
            if (link !== this || state != "ready") return@Runnable
            if (active != null) { scheduleHealthCheck(); return@Runnable }
            if (!send(AirVoiceWire.PING, ++pingId)) drop(this, "unavailable")
            else main.postDelayed(pongTimeout, PING_TIMEOUT_MS)
        }
        val receiver = Messenger(Handler(Looper.getMainLooper()) { msg ->
            if (link === this && msg.sendingUid == android.os.Process.myUid()) {
                when (msg.what) {
                    AirVoiceWire.PREPARED -> {
                        main.removeCallbacks(watchdog)
                        val status = msg.data.getString("status") ?: "unavailable"
                        if (status == "ready") {
                            state = status
                            scheduleHealthCheck()
                            active?.takeIf { !it.sent }?.let { dispatch(this, it) }
                        } else drop(this, if (status == "low-memory") status else "unavailable")
                    }
                    AirVoiceWire.PONG -> if (msg.arg1 == pingId) {
                        main.removeCallbacks(pongTimeout)
                        if (msg.data.getString("status") == "ready") scheduleHealthCheck()
                        else drop(this, "unavailable")
                    }
                    AirVoiceWire.STARTED -> active?.takeIf { it.id == msg.arg1 }?.let { turn ->
                        turn.started = true
                        turn.startup?.let(main::removeCallbacks)
                        turn.startup = null
                    }
                    AirVoiceWire.FINISHED -> active?.takeIf { it.id == msg.arg1 }?.let { turn ->
                        val started = turn.started || msg.data.getBoolean("started")
                        val ok = msg.arg2 == 1
                        val fault = msg.data.getString("status")
                        if (fault != null && fault != "ready") { turn.started = started; drop(this, fault) }
                        else {
                            if (ok && !turn.quick) recovery.success()
                            complete(turn, ok, started)
                            scheduleHealthCheck()
                        }
                    }
                }
            }
            true
        })
        override fun onServiceConnected(name: ComponentName, binder: IBinder) {
            if (link !== this) return
            peer = Messenger(binder)
            if (!send(AirVoiceWire.PREPARE)) drop(this, "unavailable")
        }
        override fun onServiceDisconnected(name: ComponentName) { if (link === this) drop(this, "unavailable") }
        override fun onBindingDied(name: ComponentName) { if (link === this) drop(this, "unavailable") }
        override fun onNullBinding(name: ComponentName) { if (link === this) drop(this, "unavailable") }
        fun scheduleHealthCheck() {
            if (link !== this || state != "ready") return
            main.removeCallbacks(heartbeat)
            // Do not postpone an outstanding heartbeat reply watchdog.
            main.postDelayed(heartbeat, IDLE_PING_MS)
        }
        fun stopChecks() {
            main.removeCallbacks(watchdog)
            main.removeCallbacks(heartbeat)
            main.removeCallbacks(pongTimeout)
        }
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
        val application = context.applicationContext
        app = application
        val assets = try { application.assets.list(ROOT)?.toSet().orEmpty() } catch (_: Exception) { emptySet() }
        packPresent = assets.containsAll(listOf("voice.onnx", "tokens.txt", "espeak-ng-data"))
        if (!packPresent) { state = "not-bundled"; return }
        recovery.success()
        ensureReady()
    }

    /** Called by a new voice request or an explicit Preview. A bounded
     * automatic recovery continues while an authenticated client has a lease. */
    fun ensureReady() {
        if (refs <= 0 || !packPresent || link != null || retry != null) return
        if (!recovery.demand(SystemClock.elapsedRealtime())) return
        val application = app ?: return
        val connection = Connection(application)
        link = connection
        state = "preparing"
        try {
            connection.bound = application.bindService(
                Intent(application, AirNeuralVoiceService::class.java),
                connection, Context.BIND_AUTO_CREATE
            )
        } catch (_: Exception) {}
        if (!connection.bound) { drop(connection, "unavailable"); return }
        main.postDelayed(connection.watchdog, PREPARE_MS)
    }

    fun release() {
        if (refs <= 0) return
        refs--
        if (refs != 0) return
        retry?.let(main::removeCallbacks); retry = null
        active?.let(::cancel)
        link?.let(::unlink)
        app = null
        packPresent = false
        state = "idle"
    }

    /** One pending ordinary utterance may wait for an already-started re-warm.
     * The quick wake cue never waits for cold inference. Null means silent
     * visual/nonverbal status, rather than a different speaker. */
    fun speak(text: String, limit: Long, done: (Boolean, Boolean) -> Unit): Turn? {
        if (refs <= 0 || active != null || text.isBlank() || limit <= 0) return null
        ensureReady()
        val quick = limit <= 2200L
        if (quick && (AirFixedVoiceProfile.cue(text) == null || state != "ready")) return null
        if (state != "ready" && link == null && retry == null) return null
        val turn = Turn(++nextId, text.take(1800), SystemClock.elapsedRealtime() + limit.coerceAtMost(AirFixedVoiceProfile.MAX_UTTERANCE_MS), quick, done)
        active = turn
        val timeout = Runnable {
            if (active !== turn) return@Runnable
            if (turn.sent) link?.send(AirVoiceWire.CANCEL, turn.id)
            complete(turn, false, turn.started)
        }
        turn.timeout = timeout
        main.postDelayed(timeout, limit.coerceAtMost(AirFixedVoiceProfile.MAX_UTTERANCE_MS))
        link?.takeIf { state == "ready" }?.let { dispatch(it, turn) }
        return turn
    }

    private fun dispatch(connection: Connection, turn: Turn) {
        if (active !== turn || turn.sent || link !== connection) return
        val remaining = turn.deadline - SystemClock.elapsedRealtime()
        if (remaining <= 250L) { complete(turn, false, false); return }
        val payload = Bundle().apply {
            putString("text", turn.text)
            putLong("deadline", turn.deadline)
            putBoolean("quick", turn.quick)
        }
        if (!connection.send(AirVoiceWire.SPEAK, turn.id, payload)) {
            drop(connection, "unavailable")
            return
        }
        turn.sent = true
        // The former 4 s timeout permanently disabled this voice. Ordinary
        // inference gets a longer, bounded first-sound budget; wake stays brisk.
        val beginBy = if (turn.quick) minOf(450L, remaining - 100L)
            else minOf(10_000L, remaining - 250L)
        val startup = Runnable {
            if (active !== turn || turn.started) return@Runnable
            connection.send(AirVoiceWire.CANCEL, turn.id)
            drop(connection, "unavailable")
        }
        turn.startup = startup
        main.postDelayed(startup, beginBy.coerceAtLeast(100L))
    }

    private fun complete(turn: Turn, success: Boolean, started: Boolean) {
        if (active !== turn) return
        active = null
        clearTimers(turn)
        turn.done(success, started)
    }

    private fun clearTimers(turn: Turn) {
        turn.startup?.let(main::removeCallbacks); turn.startup = null
        turn.timeout?.let(main::removeCallbacks); turn.timeout = null
    }

    private fun cancel(turn: Turn) {
        if (active !== turn) return
        active = null
        clearTimers(turn)
        if (turn.sent) link?.send(AirVoiceWire.CANCEL, turn.id)
    }

    private fun unlink(connection: Connection) {
        if (link !== connection) return
        link = null
        connection.stopChecks()
        connection.peer = null
        if (connection.bound) try { connection.context.unbindService(connection) } catch (_: Exception) {}
        connection.bound = false
    }

    private fun drop(connection: Connection, reason: String) {
        if (link !== connection) return
        unlink(connection)
        val delay = recovery.failure(SystemClock.elapsedRealtime())
        state = if (reason == "low-memory") reason else if (delay != null) "recovering" else "waiting-retry"
        // A request whose audio MAY already have started is never repeated.
        // Only an unsent ordinary request can survive a warmup failure.
        active?.takeIf { it.sent || delay == null || it.quick }?.let { complete(it, false, it.started) }
        if (refs > 0 && packPresent && delay != null) {
            val task = Runnable { retry = null; ensureReady() }
            retry = task
            main.postDelayed(task, delay)
        }
    }
}

internal object AirVoiceWire {
    const val PREPARE = 1
    const val SPEAK = 2
    const val CANCEL = 3
    const val PREPARED = 4
    const val STARTED = 5
    const val FINISHED = 6
    const val PING = 7
    const val PONG = 8
}
