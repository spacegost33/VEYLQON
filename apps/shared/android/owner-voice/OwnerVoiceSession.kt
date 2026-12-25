package com.veylqon.ownervoice

import android.content.Context
import android.os.SystemClock
import java.util.concurrent.atomic.AtomicBoolean

internal sealed class OwnerVoiceResult {
    data class Verified(val text: String) : OwnerVoiceResult()
    object Enrolled : OwnerVoiceResult()
    object VoiceMismatch : OwnerVoiceResult()
    object InsufficientAudio : OwnerVoiceResult()
    object NotEnrolled : OwnerVoiceResult()
    object Unavailable : OwnerVoiceResult()
    object Cancelled : OwnerVoiceResult()
    object CredentialRequired : OwnerVoiceResult()
}
internal enum class OwnerVoiceStatus { UNAVAILABLE, NOT_ENROLLED, ENROLLED, ENROLLMENT_INVALID }

/**
 * One per signed-in account, origin and app installation. All blocking operations run on a dedicated
 * worker; caller cancels on account/lifecycle changes and owns microphone exclusivity.
 * The caller never supplies arbitrary audio or a claimed transcript. No fallback to system ASR.
 * Prototype deliberately has no default reviewed models or threshold.
 */
internal class OwnerVoiceSession(
    context: Context, private val subject: String,
    private val models: ReviewedOwnerModels?,
    private val isCurrent: () -> Boolean
) {
    private val appContext = context.applicationContext
    private val store = OwnerVoiceStore(appContext,subject)
    private val capture = OwnerVoiceCapture(appContext)
    private val generation = OwnerVoiceEpoch(isCurrent)
    private val busy = AtomicBoolean(false)
    private val commitLock = Any()
    init { require(subject.isNotBlank() && subject.length <= 512) }

    fun status(): OwnerVoiceStatus {
        val config = models ?: return OwnerVoiceStatus.UNAVAILABLE
        if (!OwnerVoiceRuntime.packReady(appContext)) return OwnerVoiceStatus.UNAVAILABLE
        if (!isCurrent()) return OwnerVoiceStatus.UNAVAILABLE
        if (!store.exists()) return OwnerVoiceStatus.NOT_ENROLLED
        return try {
            val vector = store.load(config.id) ?: return OwnerVoiceStatus.ENROLLMENT_INVALID
            vector.fill(0f)
            OwnerVoiceStatus.ENROLLED
        } catch (_: Exception) { OwnerVoiceStatus.ENROLLMENT_INVALID }
    }

    fun cancel() { synchronized(commitLock) { generation.invalidate() } }

    fun revoke(): Boolean = synchronized(commitLock) {
        generation.invalidate()
        try { store.revoke() } catch (_: Exception) { false }
    }

    /** Caller must use explicit consent and request Android credential confirmation first. */
    fun enrollmentCredential() = OwnerEnrollmentCredential(subject,isCurrent)

    /** Each prompt callback must synchronously await explicit owner recording confirmation.
     * No TTS or wake listener may be active during capture; callback should return false if canceled.
     */
    fun enroll(credential: OwnerEnrollmentCredential, guided: Boolean = false, prompt: (Int) -> Boolean): OwnerVoiceResult {
        val config = models ?: return OwnerVoiceResult.Unavailable
        if (!OwnerVoiceAdmission.permits(appContext) || !busy.compareAndSet(false,true)) return OwnerVoiceResult.Unavailable
        val epoch = generation.lease()
        val until = SystemClock.elapsedRealtime()+120000
        fun cancelled() = generation.cancelled(epoch) || SystemClock.elapsedRealtime() >= until
        val vectors = mutableListOf<FloatArray>()
        try {
            if (!credential.consume(subject)) return OwnerVoiceResult.CredentialRequired
            if (cancelled()) return OwnerVoiceResult.Cancelled
            SherpaOwnerVoiceEngine(appContext,config).use { engine ->
                for (i in 0 until OwnerVoiceCore.ENROLL_UTTERANCES) {
                    if (cancelled() || !prompt(i+1) || cancelled()) return OwnerVoiceResult.Cancelled
                    val buffer = capture.capture(::cancelled) ?: return invalid(cancelled())
                    try {
                        if (!OwnerVoiceCore.quality(buffer)) return OwnerVoiceResult.InsufficientAudio
                        val pcm = FloatArray(buffer.size) { buffer[it] / 32768f }
                        try {
                            val raw = engine.embedding(pcm) ?: return OwnerVoiceResult.InsufficientAudio
                            try { vectors += OwnerVoiceCore.unit(raw) ?: return OwnerVoiceResult.InsufficientAudio }
                            finally { raw.fill(0f) }
                        } finally { pcm.fill(0f) }
                    } finally { buffer.fill(0) }
                }
                val template = OwnerVoiceCore.template(vectors,config.enrollmentConsistency)
                    ?: return OwnerVoiceResult.VoiceMismatch
                try {
                    // The optional guided flow checks an independent conversational
                    // sample before committing and asks for explicit final confirmation.
                    if(guided){
                        if(cancelled() || !prompt(4) || cancelled()) return OwnerVoiceResult.Cancelled
                        val testBuffer=capture.capture(::cancelled) ?: return invalid(cancelled())
                        try {
                            if(!OwnerVoiceCore.quality(testBuffer))return OwnerVoiceResult.InsufficientAudio
                            val testPcm=FloatArray(testBuffer.size){testBuffer[it]/32768f}
                            try {
                                val embedding=engine.embedding(testPcm) ?: return OwnerVoiceResult.InsufficientAudio
                                val score=try{OwnerVoiceCore.score(template,embedding)}finally{embedding.fill(0f)}
                                if(score==null||score<config.matchThreshold)return OwnerVoiceResult.VoiceMismatch
                            }finally{testPcm.fill(0f)}
                        }finally{testBuffer.fill(0)}
                        if(cancelled() || !prompt(5) || cancelled())return OwnerVoiceResult.Cancelled
                    }
                    synchronized(commitLock) {
                        if (cancelled()) return OwnerVoiceResult.Cancelled
                        store.save(config.id,template)
                    }
                } finally { template.fill(0f) }
            }
            return if (cancelled()) OwnerVoiceResult.Cancelled else OwnerVoiceResult.Enrolled
        } catch (_: Exception) { return if(cancelled()) OwnerVoiceResult.Cancelled else OwnerVoiceResult.Unavailable }
        catch (_: LinkageError) { return OwnerVoiceResult.Unavailable }
        catch (_: OutOfMemoryError) { return OwnerVoiceResult.Unavailable }
        finally { vectors.forEach { it.fill(0f) }; busy.set(false) }
    }

    /** Locale en/kn/hi or auto. Voice mismatch intentionally has no transcript, score or account data. */
    fun verifyCommand(language: String,onReady: () -> Unit = {}): OwnerVoiceResult {
        val config = models ?: return OwnerVoiceResult.Unavailable
        if (language !in listOf("auto","en","kn","hi") || !OwnerVoiceRuntime.packReady(appContext)) return OwnerVoiceResult.Unavailable
        if (!OwnerVoiceAdmission.permits(appContext) || !busy.compareAndSet(false,true)) return OwnerVoiceResult.Unavailable
        val epoch = generation.lease()
        val until = SystemClock.elapsedRealtime()+30000
        fun cancelled() = generation.cancelled(epoch) || SystemClock.elapsedRealtime() >= until
        try {
            if (cancelled()) return OwnerVoiceResult.Cancelled
            val owner = store.load(config.id) ?: return OwnerVoiceResult.NotEnrolled
            try {
                if (cancelled()) return OwnerVoiceResult.Cancelled
                // Capture first; cold hashing/model init must not make AIR miss the user's opening words.
                // Model integrity is still checked before inference, and rejected audio never leaves RAM.
                val buffer = capture.capture(::cancelled,onReady) ?: return invalid(cancelled())
                try {
                    if (!OwnerVoiceCore.quality(buffer)) return OwnerVoiceResult.InsufficientAudio
                    if (cancelled()) return OwnerVoiceResult.Cancelled
                    val pcm = FloatArray(buffer.size) { buffer[it]/32768f }
                    buffer.fill(0)
                    try {
                        SherpaOwnerVoiceEngine(appContext,config).use { engine ->
                            if (cancelled()) return OwnerVoiceResult.Cancelled
                            val embedding = engine.embedding(pcm) ?: return OwnerVoiceResult.InsufficientAudio
                            val match = try { OwnerVoiceCore.score(owner,embedding) } finally { embedding.fill(0f) }
                            if (cancelled()) return OwnerVoiceResult.Cancelled
                            if (match == null || match < config.matchThreshold) return OwnerVoiceResult.VoiceMismatch
                            val text = engine.transcribe(pcm,if(language=="auto") "" else language)
                            if (cancelled()) return OwnerVoiceResult.Cancelled
                            if (text.isBlank()) return OwnerVoiceResult.InsufficientAudio
                            return OwnerVoiceResult.Verified(text)
                        }
                    } finally { pcm.fill(0f) }
                } finally { buffer.fill(0) }
            } finally { owner.fill(0f) }
        } catch (_: Exception) { return if(cancelled()) OwnerVoiceResult.Cancelled else OwnerVoiceResult.Unavailable }
        catch (_: LinkageError) { return OwnerVoiceResult.Unavailable }
        catch (_: OutOfMemoryError) { return OwnerVoiceResult.Unavailable }
        finally { busy.set(false) }
    }
    private fun invalid(cancelled: Boolean) =
        if(cancelled) OwnerVoiceResult.Cancelled else OwnerVoiceResult.InsufficientAudio
}
