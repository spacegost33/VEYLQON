package com.veylqon.ownervoice

import android.content.Context
import java.io.File
import java.io.InputStream
import java.security.MessageDigest
import java.util.zip.ZipInputStream

/**
 * Explicit user-selected ZIP SAF InputStream. Only exact build-reviewed files; no archive traversal,
 * unbounded inflation, network access, unknown entries, user-supplied thresholds or silent install.
 * Caller must stop all voice sessions before installing/removing a pack; all operations worker thread.
 */
internal object OwnerVoicePack {
    private const val MAX_PACK_BYTES = 180L * 1024 * 1024
    @Synchronized fun install(context: Context, stream: InputStream, models: ReviewedOwnerModels,
                             cancelled: () -> Boolean): Boolean {
        val root = context.noBackupFilesDir
        val destination = File(root,"air-owner")
        val staging = File(root,"air-owner-staging")
        val old = File(root,"air-owner-old")
        val expected = listOf(models.speaker,models.encoder,models.decoder,models.tokens).associateBy {
            require(it.path.count { char -> char=='/' } == 1)
            it.path.substringAfter('/')
        }
        require(expected.size==4)
        staging.deleteRecursively()
        if (!staging.mkdir()) return false
        val seen = mutableSetOf<String>()
        var total = 0L
        try {
            ZipInputStream(stream).use { zip ->
                while (true) {
                    val entry = zip.nextEntry ?: break
                    val asset = expected[entry.name] ?: return false
                    if (entry.isDirectory || !seen.add(entry.name) || cancelled()) return false
                    val digest = MessageDigest.getInstance("SHA-256")
                    File(staging,entry.name).outputStream().use { out ->
                        val bytes = ByteArray(65536)
                        while (true) {
                            val count = zip.read(bytes)
                            if (count < 0) break
                            total += count
                            if (total > MAX_PACK_BYTES || cancelled()) return false
                            digest.update(bytes,0,count)
                            out.write(bytes,0,count)
                        }
                        out.fd.sync()
                    }
                    if (digest.digest().joinToString("") { "%02x".format(it) } != asset.sha256) return false
                    zip.closeEntry()
                }
            }
            if (seen.size != expected.size || cancelled()) return false
            old.deleteRecursively()
            if (destination.exists() && !destination.renameTo(old)) return false
            if (!staging.renameTo(destination)) {
                if (old.exists()) old.renameTo(destination)
                return false
            }
            old.deleteRecursively()
            return true
        } catch (_: Exception) { return false }
        finally { staging.deleteRecursively() }
    }
    @Synchronized fun remove(context: Context): Boolean {
        val root = context.noBackupFilesDir
        return listOf("air-owner","air-owner-staging","air-owner-old").map { File(root,it).deleteRecursively() }.all { it }
    }
}
