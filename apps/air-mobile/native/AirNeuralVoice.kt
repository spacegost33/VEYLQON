package com.veylqon.air

import android.app.ActivityManager
import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import java.io.File
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean

/** One independent local British male voice; never uses captured speaker audio.
 * The wake and foreground paths share one runtime instead of duplicating weights. */
internal object AirNeuralVoice {
    private const val ROOT = "air-voice"
    private const val SAMPLE_RATE = 22050
    private val worker = Executors.newSingleThreadExecutor { r -> Thread(r,"AIR neural speech").apply { isDaemon = true } }
    private val main = Handler(Looper.getMainLooper())
    @Volatile private var state = "idle"
    @Volatile private var refs = 0
    private var engine: OfflineTts? = null // worker-only
    private var wake: FloatArray? = null // worker-only
    fun status(): String = state

    @Synchronized fun acquire(context: Context) {
        refs++
        if (refs != 1) return
        val app = context.applicationContext
        state = "preparing"
        worker.execute {
            if (refs == 0) { state = "idle"; return@execute }
            if (engine != null) { state = "ready"; return@execute }
            try {
                val memory = ActivityManager.MemoryInfo()
                (app.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
                if (memory.lowMemory || memory.totalMem < 2_000_000_000L || memory.availMem < 350_000_000L) {
                    state = "low-memory"; return@execute
                }
                app.assets.open("$ROOT/voice.onnx").use { require(it.read() >= 0) }
                val data = File(app.noBackupFilesDir,"air-voice-northern-v1")
                val marker = File(data,"complete")
                val phonemes = File(data,"espeak-ng-data")
                if (!marker.isFile || !File(phonemes,"phontab").isFile || !File(phonemes,"en_dict").isFile) {
                    data.deleteRecursively()
                    check(data.mkdirs())
                    copyAssets(app,"$ROOT/espeak-ng-data",phonemes)
                    check(File(phonemes,"phontab").length()>0 && File(phonemes,"en_dict").length()>0)
                    marker.writeText("verified-build-pack-v1")
                }
                val model = OfflineTts(
                    assetManager = app.assets,
                    config = OfflineTtsConfig(model = OfflineTtsModelConfig(
                        vits = OfflineTtsVitsModelConfig(
                            model = "$ROOT/voice.onnx", tokens = "$ROOT/tokens.txt",
                            dataDir = phonemes.absolutePath, noiseScale = .5f, noiseScaleW = .65f
                        ),
                        numThreads = 2, debug = false, provider = "cpu"
                    ), maxNumSentences = 1, silenceScale = .2f)
                )
                engine = model
                require(model.sampleRate() == SAMPLE_RATE && model.numSpeakers() == 1)
                // Generate the app's own fixed wake cue once privately on the phone.
                // Keep only in memory; no game audio, recordings, or user text at rest.
                wake = model.generate("Ready, sir.", sid = 0, speed = 1.05f).samples.takeIf { it.isNotEmpty() && it.size < SAMPLE_RATE * 3 }
                if (refs == 0) dispose() else state = "ready"
            } catch (_: Exception) {
                dispose(); state = "unavailable"
            } catch (_: LinkageError) {
                dispose(); state = "unavailable"
            } catch (_: OutOfMemoryError) {
                dispose(); state = "low-memory"
            }
        }
    }
    @Synchronized fun release() {
        if (refs <= 0) return
        refs--
        if (refs == 0) worker.execute { if (refs == 0) dispose() }
    }
    private fun dispose() {
        try { engine?.release() } catch (_: Exception) {}
        engine = null; wake = null; state = "idle"
    }
    private fun copyAssets(context: Context, source: String, dest: File) {
        val children = context.assets.list(source) ?: error("Missing voice data")
        if (children.isEmpty()) {
            check(dest.parentFile?.exists()==true || dest.parentFile?.mkdirs()==true)
            context.assets.open(source).use { input -> dest.outputStream().use { output -> input.copyTo(output) } }
        } else {
            check(dest.isDirectory || dest.mkdirs())
            for (child in children) copyAssets(context,"$source/$child",File(dest,child))
        }
    }

    internal class Turn {
        val cancelled = AtomicBoolean(false)
        @Volatile var track: AudioTrack? = null
        fun cancel() {
            cancelled.set(true)
            // Unblock pending writes; the worker still owns final release.
            try { track?.pause(); track?.flush() } catch (_: Exception) {}
        }
    }

    /** Null means not currently ready. Never blocks the main/UI or microphone thread.
     * Callback reports whether audio started; a fallback must not repeat a partial reply. */
    fun speak(text: String, limit: Long, done: (Boolean, Boolean) -> Unit): Turn? {
        if (state != "ready") return null
        val turn = Turn()
        val deadline = SystemClock.elapsedRealtime()+limit
        worker.execute {
            var started = false
            var success = false
            var output: AudioTrack? = null
            try {
                val model = engine ?: error("Voice model unavailable")
                fun available() = !turn.cancelled.get() && SystemClock.elapsedRealtime() < deadline && refs > 0
                if (!available()) error("Speech cancelled")
                var written = 0L
                var writeFailed = false
                fun play(samples: FloatArray): Int {
                    if (!available()) return 0
                    if (samples.isEmpty()) return 1
                    val track = output ?: run {
                        val buffer = AudioTrack.getMinBufferSize(SAMPLE_RATE,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_FLOAT)
                        require(buffer>0)
                        val instance = AudioTrack.Builder()
                            .setAudioAttributes(AudioAttributes.Builder()
                                .setUsage(if(Build.VERSION.SDK_INT>=26)AudioAttributes.USAGE_ASSISTANT else AudioAttributes.USAGE_MEDIA)
                                .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
                            .setAudioFormat(AudioFormat.Builder().setEncoding(AudioFormat.ENCODING_PCM_FLOAT)
                                .setSampleRate(SAMPLE_RATE).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                            .setBufferSizeInBytes(maxOf(buffer*2, SAMPLE_RATE)).setTransferMode(AudioTrack.MODE_STREAM).build()
                        output = instance; turn.track=instance
                        require(instance.state==AudioTrack.STATE_INITIALIZED)
                        if (!available()) return 0
                        instance.play(); instance
                    }
                    var offset=0
                    while(offset<samples.size && available()) {
                        val count=track.write(samples,offset,samples.size-offset,AudioTrack.WRITE_NON_BLOCKING)
                        if(count<0) { writeFailed=true; return 0 }
                        if(count==0) { Thread.sleep(6); continue }
                        started=true; offset+=count; written+=count.toLong()
                    }
                    return if(offset==samples.size && available())1 else 0
                }
                val cached = wake?.takeIf { text.trim().equals("Ready, sir.",ignoreCase=true) }
                val speed = if(limit<=2200L)1.05f else .96f
                if (cached != null) play(cached) else {
                    model.generateWithCallback(text,sid=0,speed=speed,callback=::play)
                }
                // Keep command capture paused until playback has actually drained.
                val track = output
                if(track != null && started && available()) {
                    while(available() && (track.playbackHeadPosition.toLong() and 0xffffffffL)<written)Thread.sleep(15)
                    success=!writeFailed && available() && (track.playbackHeadPosition.toLong() and 0xffffffffL)>=written
                }
            } catch (_: Exception) {
                success=false
            } catch (_: LinkageError) {
                success=false
            } finally {
                turn.track=null
                try { output?.pause(); output?.flush(); output?.release() } catch (_: Exception) {}
                if(!turn.cancelled.get()) main.post { if(!turn.cancelled.get())done(success,started) }
            }
        }
        return turn
    }
}
