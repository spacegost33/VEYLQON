package com.veylqon.ownervoice

import android.content.Context
import java.io.File
import java.security.MessageDigest

/** Shared account-scoped settings for app UI and native service. No model shipped by default.
 * Always gate every voice path on enabled() before invoking Android SpeechRecognizer.
 */
internal object OwnerVoiceRuntime {
    /** Deliberately unset: release candidate needs reviewed redistributable model + calibration.
     * Do not replace this with user-provided threshold or arbitrary file path. */
    fun reviewedModels(): ReviewedOwnerModels? =
        if (OwnerVoiceBuildPolicy.EXPERIMENTAL) OwnerVoiceResearchConfig.candidate() else null
    /** Cheap UI hint, not integrity proof; engine and importer always hash all four files. */
    fun packReady(context: Context): Boolean {
        if (!OwnerVoiceBuildPolicy.EXPERIMENTAL) return false
        val root = File(context.noBackupFilesDir,"air-owner")
        val expected = mapOf("campplus.onnx" to 29596979L,
            "tiny-encoder.int8.onnx" to 12937772L,"tiny-decoder.int8.onnx" to 89855401L,
            "tiny-tokens.txt" to 816730L)
        return expected.all { (name,size) -> File(root,name).let { it.isFile && it.length()==size } }
    }
    fun captureBusy(): Boolean = OwnerVoiceCapture.busy()
    private val uiOperation = java.util.concurrent.atomic.AtomicBoolean(false)
    fun beginUiOperation(): Boolean = uiOperation.compareAndSet(false,true)
    fun finishUiOperation(){uiOperation.set(false)}
    fun setupBusy(): Boolean = uiOperation.get()

    private fun enabledFile(context: Context, subject: String): File {
        require(subject.isNotBlank() && subject.length <= 512)
        val hash = MessageDigest.getInstance("SHA-256").digest(subject.toByteArray(Charsets.UTF_8))
            .joinToString("") { "%02x".format(it) }
        return File(context.noBackupFilesDir,"air-owner-required-v1-$hash")
    }
    @Synchronized fun enabled(context: Context, subject: String): Boolean {
        // Corrupt contents still mean required, not a downgrade to unrestricted speech.
        return enabledFile(context,subject).exists()
    }
    /** UI only, after explicit informed opt-in/revocation. An unavailable model remains fail-closed. */
    @Synchronized fun setEnabled(context: Context, subject: String, enabled: Boolean): Boolean {
        val file = enabledFile(context,subject)
        return try {
            if(enabled) { file.createNewFile(); file.exists() }
            else { file.delete(); !file.exists() }
        } catch (_: Exception) { false }
    }
    fun session(context: Context, subject: String, isCurrent: () -> Boolean): OwnerVoiceSession =
        OwnerVoiceSession(context,subject,reviewedModels(),isCurrent)

    fun status(context: Context, subject: String, isCurrent: () -> Boolean): OwnerVoiceStatus =
        session(context,subject,isCurrent).status()
}
