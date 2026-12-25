package com.veylqon.ownervoice

import android.app.ActivityManager
import android.content.Context
import com.k2fsa.sherpa.onnx.*
import java.security.MessageDigest
import java.io.File

/** Build-reviewed, pinned assets only. Never fill from remotely supplied manifest or thresholds. */
internal data class TrustedAsset(val path: String, val sha256: String) {
    init { require(path.startsWith("air-owner/") && !path.contains("..") && sha256.matches(Regex("[0-9a-f]{64}"))) }
    fun verify(context: Context): String {
        val root = context.noBackupFilesDir.canonicalFile
        val file = File(root,path).canonicalFile
        check(file.path.startsWith(root.path + File.separator + "air-owner" + File.separator) && file.isFile) { "Voice model missing" }
        val digest = MessageDigest.getInstance("SHA-256")
        file.inputStream().use { input ->
            val bytes = ByteArray(65536)
            while (true) {
                val n = input.read(bytes)
                if (n < 0) break
                digest.update(bytes, 0, n)
            }
        }
        check(digest.digest().joinToString("") { "%02x".format(it) } == sha256) { "Voice model integrity check failed" }
        return file.absolutePath
    }
}

internal data class ReviewedOwnerModels(
    val speaker: TrustedAsset, val encoder: TrustedAsset, val decoder: TrustedAsset,
    val tokens: TrustedAsset, val matchThreshold: Double, val enrollmentConsistency: Double,
    val calibrationId: String
) {
    init {
        require(matchThreshold in 0.0..1.0 && enrollmentConsistency in 0.0..1.0)
        require(calibrationId.matches(Regex("[A-Za-z0-9_.-]{1,80}")))
    }
    val id: String get() = listOf(speaker.sha256, encoder.sha256, decoder.sha256, tokens.sha256,
        matchThreshold.toString(), enrollmentConsistency.toString(), calibrationId).joinToString(":")
}

internal interface OwnerVoiceEngine : AutoCloseable {
    fun embedding(pcm: FloatArray): FloatArray?
    fun transcribe(pcm: FloatArray, language: String): String
}

/** Conservative admission check only, not a memory reservation. Native inference
 * may still exhaust RAM or abort; this research runtime is not isolated. */
internal object OwnerVoiceAdmission {
    private const val MIN_TOTAL_BYTES = 2_000_000_000L
    private const val MIN_AVAILABLE_BYTES = 650_000_000L
    fun permits(total: Long, available: Long, lowMemory: Boolean): Boolean =
        !lowMemory && total >= MIN_TOTAL_BYTES && available >= MIN_AVAILABLE_BYTES && available <= total
    fun permits(context: Context): Boolean = try {
        val manager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        if (manager == null) false
        else {
            val info = ActivityManager.MemoryInfo()
            manager.getMemoryInfo(info)
            permits(info.totalMem, info.availMem, info.lowMemory)
        }
    } catch (_: Exception) { false }
    fun requireMemory(context: Context) {
        check(permits(context)) { "Owner voice needs 2 GB reported RAM and at least 650 MB available; no command executed" }
    }
}

internal class SherpaOwnerVoiceEngine(
    private val context: Context, private val models: ReviewedOwnerModels
) : OwnerVoiceEngine {
    private val extractor: SpeakerEmbeddingExtractor
    private var recognizer: OfflineRecognizer? = null
    private var recognizerLanguage: String? = null
    private val encoderPath: String
    private val decoderPath: String
    private val tokensPath: String
    init {
        val speakerPath = models.speaker.verify(context)
        encoderPath = models.encoder.verify(context)
        decoderPath = models.decoder.verify(context)
        tokensPath = models.tokens.verify(context)
        OwnerVoiceAdmission.requireMemory(context)
        extractor = SpeakerEmbeddingExtractor(null, SpeakerEmbeddingExtractorConfig(
            model = speakerPath, numThreads = 1, debug = false, provider = "cpu"))
    }
    override fun embedding(pcm: FloatArray): FloatArray? {
        val stream = extractor.createStream()
        try {
            stream.acceptWaveform(pcm, OwnerVoiceCore.SAMPLE_RATE)
            stream.inputFinished()
            return if (extractor.isReady(stream)) extractor.compute(stream) else null
        } finally { stream.release() }
    }
    override fun transcribe(pcm: FloatArray, language: String): String {
        require(language in listOf("", "en", "kn", "hi"))
        if (recognizer == null || recognizerLanguage != language) {
            recognizer?.release()
            recognizer = null
            OwnerVoiceAdmission.requireMemory(context)
            recognizer = OfflineRecognizer(null, OfflineRecognizerConfig(
                featConfig = FeatureConfig(sampleRate = OwnerVoiceCore.SAMPLE_RATE, featureDim = 80),
                modelConfig = OfflineModelConfig(
                    whisper = OfflineWhisperModelConfig(encoder = encoderPath,
                        decoder = decoderPath, language = language, task = "transcribe"),
                    tokens = tokensPath, numThreads = 1, debug = false, provider = "cpu"),
                decodingMethod = "greedy_search"))
            recognizerLanguage = language
        }
        val asr = checkNotNull(recognizer)
        val stream = asr.createStream()
        try {
            stream.acceptWaveform(pcm, OwnerVoiceCore.SAMPLE_RATE)
            asr.decode(stream)
            return asr.getResult(stream).text.trim().take(1000)
        } finally { stream.release() }
    }
    override fun close() {
        recognizer?.release()
        recognizer = null
        extractor.release()
    }
}
