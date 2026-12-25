package com.veylqon.air

import android.app.ActivityManager
import android.app.Application
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.Message
import android.os.Messenger
import android.os.StatFs
import android.os.SystemClock
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicLong
import kotlin.math.roundToInt

/**
 * Non-exported bound service in AIR's dedicated :airvoice process.
 * No microphone, account credentials, network, React runtime or utterance
 * storage. Its only source of text is the in-process app's private Messenger.
 * ONNX and eSpeak both run here so process-level JNI faults cannot close AIR.
 */
class AirNeuralVoiceService : Service() {
    companion object {
        private const val ROOT = "air-voice"
        private const val SAMPLE_RATE = 22050
        private val setupLock = Any()
        private val instances = AtomicLong()
        fun inVoiceProcess(): Boolean {
            val name = try {
                if (Build.VERSION.SDK_INT >= 28) Application.getProcessName()
                else File("/proc/self/cmdline").readText().substringBefore('\u0000')
            } catch (_: Exception) { "" }
            return name?.endsWith(":airvoice") == true
        }
    }
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r, "AIR isolated voice").apply { isDaemon = true } }
    private val main = Handler(Looper.getMainLooper())
    private val closed = AtomicBoolean(false)
    private val instance = instances.incrementAndGet()
    @Volatile private var state = "idle"
    private var engine: OfflineTts? = null // worker-only
    private var wake: Map<String,FloatArray> = emptyMap() // worker-only
    private var active: SpeechTurn? = null // main-only
    private val receiver = Messenger(Handler(Looper.getMainLooper()) { msg ->
        if (msg.sendingUid == android.os.Process.myUid() && !closed.get()) handle(msg)
        true
    })

    override fun onBind(intent: Intent?): IBinder? = if (inVoiceProcess()) receiver.binder else null

    private fun handle(msg: Message) {
        val reply = msg.replyTo ?: return
        when (msg.what) {
            AirVoiceWire.PREPARE -> {
                if (state != "idle") return
                state = "preparing"
                worker.execute { synchronized(setupLock) { if (!closed.get()) prepare(reply) } }
            }
            AirVoiceWire.SPEAK -> {
                val text = msg.data.getString("text").orEmpty()
                val deadline = msg.data.getLong("deadline")
                if (state != "ready" || !AirFixedVoiceProfile.supports(AirFixedVoiceProfile.LOCALE,text) || text.length > 1800 ||
                    deadline <= SystemClock.elapsedRealtime() || deadline - SystemClock.elapsedRealtime() > AirFixedVoiceProfile.MAX_UTTERANCE_MS) {
                    send(reply, AirVoiceWire.FINISHED, msg.arg1)
                    return
                }
                active?.cancel()
                val turn = SpeechTurn(msg.arg1, deadline, msg.data.getBoolean("quick"), reply)
                active = turn
                worker.execute { playTurn(turn, text) }
            }
            AirVoiceWire.CANCEL -> if (active?.id == msg.arg1) active?.cancel()
            // A worker-queue heartbeat, not another native inference. It
            // catches a wedged synthesis thread after idle or cancellation.
            AirVoiceWire.PING -> {
                val id=msg.arg1
                worker.execute { if (!closed.get()) send(reply, AirVoiceWire.PONG, id, status = state) }
            }
        }
    }

    private fun prepare(reply: Messenger) {
        var outcome = "unavailable"
        try {
            val memory = ActivityManager.MemoryInfo()
            (getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
            if (memory.lowMemory || memory.totalMem < 2_000_000_000L || memory.availMem < 350_000_000L) {
                outcome = "low-memory"
                return
            }
            // Use complete ordinary filesystem paths for model, tokens AND
            // phoneme data, never mix AssetManager lookup with absolute paths.
            // The archive is checksum-pinned by CI; no user text is persisted.
            val data = File(noBackupFilesDir, "air-voice-northern-v2")
            val marker = File(data, "complete")
            val modelFile = File(data, "voice.onnx")
            val tokens = File(data, "tokens.txt")
            val phonemes = File(data, "espeak-ng-data")
            fun valid() = modelFile.length() > 0 && tokens.length() > 0 &&
                File(phonemes, "phontab").length() > 0 && File(phonemes, "en_dict").length() > 0
            if (!marker.isFile || !valid()) {
                check(StatFs(noBackupFilesDir.absolutePath).availableBytes >= 140_000_000L)
                data.deleteRecursively()
                check(data.mkdirs())
                copyAssets("$ROOT/voice.onnx", modelFile)
                copyAssets("$ROOT/tokens.txt", tokens)
                copyAssets("$ROOT/espeak-ng-data", phonemes)
                check(valid())
                marker.writeText("verified-build-pack-v2")
            }
            if (closed.get()) return
            val model = OfflineTts(
                assetManager = null,
                config = OfflineTtsConfig(model = OfflineTtsModelConfig(
                    vits = OfflineTtsVitsModelConfig(
                        model = modelFile.absolutePath, tokens = tokens.absolutePath,
                        dataDir = phonemes.absolutePath, noiseScale = .5f, noiseScaleW = .65f
                    ),
                    numThreads = 2, debug = false, provider = "cpu"
                ), maxNumSentences = 1, silenceScale = .2f)
            )
            engine = model
            check(model.sampleRate() == SAMPLE_RATE && model.numSpeakers() == 1)
            // Single-speaker ready cue in RAM. No JNI generation on wake.
            // Both normal wake and owner-unverified wake are pre-generated
            // by this identical single-speaker model, not Android TTS.
            wake = AirFixedVoiceProfile.CUES.associateWith { cue ->
                model.generate(cue, sid = 0, speed = 1.05f).samples.also {
                    check(it.isNotEmpty() && it.size < SAMPLE_RATE * 3)
                }
            }
            outcome = "ready"
        } catch (_: Exception) {
            outcome = "unavailable"
        } catch (_: LinkageError) {
            outcome = "unavailable"
        } catch (_: OutOfMemoryError) {
            outcome = "low-memory"
        } finally {
            if (outcome != "ready" || closed.get()) dispose()
            if (!closed.get()) {
                state = outcome
                send(reply, AirVoiceWire.PREPARED, status = outcome)
            }
        }
    }

    private fun copyAssets(source: String, dest: File) {
        check(!closed.get())
        val children = assets.list(source) ?: error("Missing voice data")
        if (children.isEmpty()) {
            check(dest.parentFile?.exists() == true || dest.parentFile?.mkdirs() == true)
            assets.open(source).use { input ->
                dest.outputStream().use { output ->
                    input.copyTo(output)
                }
            }
        } else {
            check(dest.isDirectory || dest.mkdirs())
            for (child in children) copyAssets("$source/$child", File(dest, child))
        }
    }

    private class SpeechTurn(val id: Int, val deadline: Long, val quick: Boolean, val reply: Messenger) {
        val cancelled = AtomicBoolean(false)
        @Volatile var track: AudioTrack? = null
        fun cancel() {
            cancelled.set(true)
            try { track?.pause(); track?.flush() } catch (_: Exception) {}
        }
    }

    private fun playTurn(turn: SpeechTurn, text: String) {
        var started = false
        var success = false
        var fault: String? = null
        var output: AudioTrack? = null
        try {
            val model = engine ?: error("Voice model unavailable")
            fun available() = !closed.get() && !turn.cancelled.get() && SystemClock.elapsedRealtime() < turn.deadline
            if (!available()) return
            var written = 0L
            fun play(samples: FloatArray): Boolean {
                if (!available() || samples.isEmpty()) return false
                // PCM16 is supported by more Android/OEM audio sinks than
                // floating point output. Convert only one short chunk at once.
                val pcm = ShortArray(samples.size) { i ->
                    val sample = samples[i].takeIf { it.isFinite() } ?: 0f
                    (sample.coerceIn(-1f, 1f) * 32767f).roundToInt().toShort()
                }
                val track = output ?: run {
                    val buffer = AudioTrack.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
                    require(buffer > 0)
                    val instance = AudioTrack.Builder()
                        .setAudioAttributes(AudioAttributes.Builder()
                            .setUsage(if (Build.VERSION.SDK_INT >= 26) AudioAttributes.USAGE_ASSISTANT else AudioAttributes.USAGE_MEDIA)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                        .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(SAMPLE_RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                        .setBufferSizeInBytes(maxOf(buffer * 2, SAMPLE_RATE)).setTransferMode(AudioTrack.MODE_STREAM).build()
                    output = instance; turn.track = instance
                    require(instance.state == AudioTrack.STATE_INITIALIZED)
                    if (!available()) return false
                    instance.play()
                    instance
                }
                var offset = 0
                while (offset < pcm.size && available()) {
                    val count = track.write(pcm, offset, pcm.size - offset, AudioTrack.WRITE_NON_BLOCKING)
                    if (count < 0) return false
                    if (count == 0) { Thread.sleep(6); continue }
                    if (!started) {
                        started = true
                        send(turn.reply, AirVoiceWire.STARTED, turn.id)
                    }
                    offset += count
                    written += count.toLong()
                }
                return offset == pcm.size && available()
            }
            val cached = AirFixedVoiceProfile.cue(text)?.let(wake::get)
            if (cached != null) {
                if (!play(cached)) return
            } else {
                if (turn.quick) return
                // Avoid JNI callbacks inside the audio writer. Keep native
                // allocations and first-sound delay bounded by generating
                // one short sentence/phrase at a time with the basic API.
                for (chunk in AirSpeechChunks.of(text)) {
                    if (!available()) return
                    val audio = model.generate(chunk, sid = 0, speed = .96f)
                    val samples = audio.samples
                    if (samples.size > SAMPLE_RATE * 45 || !play(samples)) return
                }
            }
            // Release the mic only after the actual playback head drains.
            val track = output
            if (track != null && started && available()) {
                while (available() && (track.playbackHeadPosition.toLong() and 0xffffffffL) < written) Thread.sleep(15)
                success = available() && (track.playbackHeadPosition.toLong() and 0xffffffffL) >= written
            }
        } catch (_: Exception) {
            success = false
            if (!turn.cancelled.get() && !closed.get() && SystemClock.elapsedRealtime() < turn.deadline) fault = "unavailable"
        } catch (_: LinkageError) {
            success = false; fault = "unavailable"
        } catch (_: OutOfMemoryError) {
            success = false; fault = "low-memory"
        } finally {
            turn.track = null
            try { output?.pause(); output?.flush(); output?.release() } catch (_: Exception) {}
            if (fault != null) state = fault!!
            main.post {
                if (active === turn) active = null
                if (!closed.get()) send(turn.reply, AirVoiceWire.FINISHED, turn.id, success, started, fault)
            }
        }
    }

    private fun dispose() {
        try { engine?.release() } catch (_: Exception) {} catch (_: LinkageError) {}
        engine = null
        wake = emptyMap()
    }
    private fun send(to: Messenger, what: Int, id: Int = 0, ok: Boolean = false, started: Boolean = false, status: String? = null) {
        try {
            to.send(Message.obtain(null, what, id, if (ok) 1 else 0).apply {
                data = Bundle().apply { putBoolean("started", started); if (status != null) putString("status", status) }
            })
        } catch (_: Exception) {}
    }
    override fun onDestroy() {
        closed.set(true)
        active?.cancel()
        active = null
        worker.execute { dispose() }
        worker.shutdown()
        super.onDestroy()
        // A stuck native call ignores Java cancellation. Retire ONLY this
        // dedicated service process if cleanup did not finish, before the
        // controller's next backoff attempt. Never kill the main AIR process
        // or a newer replacement service instance.
        main.postDelayed({
            if (!worker.isTerminated && instances.get() == instance && inVoiceProcess())
                android.os.Process.killProcess(android.os.Process.myPid())
        }, 750L)
    }
}
