package com.veylqon.ownervoice

import android.app.Activity
import android.app.KeyguardManager
import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.os.SystemClock
import android.util.AtomicFile
import java.io.File
import java.nio.ByteBuffer
import java.security.KeyStore
import java.security.MessageDigest
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/** All identifiers hashed locally. Use verified account id + canonical API origin, not email or token. */
internal class OwnerVoiceStore(context: Context, subject: String) {
    private val digest = MessageDigest.getInstance("SHA-256")
    private val subjectHash = digest.digest(subject.toByteArray(Charsets.UTF_8)).joinToString("") { "%02x".format(it) }
    private val alias = "air-owner-voice-v1-$subjectHash"
    private val file = AtomicFile(File(context.noBackupFilesDir, alias))
    private fun keystore() = KeyStore.getInstance("AndroidKeyStore").apply { load(null) }
    private fun key(create: Boolean): SecretKey? {
        val existing = keystore().getKey(alias, null) as? SecretKey
        if (existing != null || !create) return existing
        val generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore")
        generator.init(KeyGenParameterSpec.Builder(alias, KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build())
        return generator.generateKey()
    }
    private fun aad(modelId: String) = "$alias:$modelId".toByteArray(Charsets.UTF_8)
    fun exists(): Boolean = file.baseFile.exists() || File(file.baseFile.path + ".bak").exists()
    @Synchronized fun load(modelId: String): FloatArray? {
        if (!exists()) return null
        val data = file.openRead().use { input ->
            val bytes = ByteArray(8193)
            var total = 0
            while (total < bytes.size) {
                val n = input.read(bytes, total, bytes.size - total)
                if (n < 0) break
                total += n
            }
            bytes.copyOf(total)
        }
        if (data.size !in 29..8192) return null
        val secret = key(false) ?: return null
        val iv = data.copyOfRange(0,12)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, secret, GCMParameterSpec(128, iv))
        cipher.updateAAD(aad(modelId))
        val plain = cipher.doFinal(data,12,data.size-12)
        try {
            if (plain.size % 4 != 0 || plain.size !in 64..4096) return null
            val buffer = ByteBuffer.wrap(plain)
            val vector = FloatArray(plain.size / 4) { buffer.float }
            try { return OwnerVoiceCore.unit(vector) } finally { vector.fill(0f) }
        } finally { plain.fill(0) }
    }
    @Synchronized fun save(modelId: String, vector: FloatArray) {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, checkNotNull(key(true)))
        check(cipher.iv.size == 12)
        cipher.updateAAD(aad(modelId))
        val plain = ByteBuffer.allocate(vector.size*4).apply { vector.forEach { putFloat(it) } }.array()
        try {
            val encrypted = cipher.iv + cipher.doFinal(plain)
            val out = file.startWrite()
            try { out.write(encrypted); file.finishWrite(out) }
            catch (e: Exception) { file.failWrite(out); throw e }
        } finally { plain.fill(0) }
    }
    @Synchronized fun revoke(): Boolean {
        file.delete()
        keystore().deleteEntry(alias)
        return !exists() && !keystore().containsAlias(alias)
    }
}

/** The only grant issuer. Native activity must forward *actual* OS callback, never a JS boolean. */
internal class OwnerEnrollmentCredential(private val subject: String, private val isCurrent: () -> Boolean) {
    private var requestCode: Int? = null
    private var expires = 0L
    private var launchedAt = 0L
    @Suppress("DEPRECATION")
    @Synchronized fun launch(activity: Activity, code: Int): Boolean {
        clear()
        if (!isCurrent() || activity.isFinishing || code !in 1..65535) return false
        val manager = activity.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if (!manager.isDeviceSecure) return false
        val intent = manager.createConfirmDeviceCredentialIntent("Confirm VEYLQON AIR enrollment",
            "Confirm your device credentials before recording a private voice template.") ?: return false
        return try {
            requestCode = code
            launchedAt = SystemClock.elapsedRealtime()
            activity.startActivityForResult(intent,code)
            true
        } catch (_: Exception) { clear(); false }
    }
    @Synchronized fun onActivityResult(code: Int, result: Int) {
        if (code != requestCode) return
        requestCode = null
        if (isCurrent() && result == Activity.RESULT_OK &&
            SystemClock.elapsedRealtime() - launchedAt <= 120000) expires = SystemClock.elapsedRealtime()+120000
        else clear()
    }
    @Synchronized fun consume(requestedSubject: String): Boolean {
        val valid = expires > SystemClock.elapsedRealtime() && requestedSubject == subject && isCurrent()
        clear()
        return valid
    }
    @Synchronized fun clear() { requestCode = null; expires = 0; launchedAt = 0 }
}
