package com.novax.health

import android.app.ActivityManager
import android.content.Context
import android.os.Build
import android.os.StatFs
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

class NovaLocalModelModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val worker = Executors.newSingleThreadExecutor()
    override fun getName() = "NovaLocalModel"

    @ReactMethod
    fun deviceInfo(promise: Promise) {
        try {
            val mem = ActivityManager.MemoryInfo()
            (ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(mem)
            val result = Arguments.createMap()
            result.putBoolean("supported", android.os.Process.is64Bit() && Build.SUPPORTED_64_BIT_ABIS.contains("arm64-v8a"))
            result.putDouble("totalRam", mem.totalMem.toDouble())
            result.putDouble("availableRam", mem.availMem.toDouble())
            result.putBoolean("lowMemory", mem.lowMemory)
            result.putDouble("freeBytes", StatFs(ctx.filesDir.path).availableBytes.toDouble())
            promise.resolve(result)
        } catch (e: Exception) { promise.reject("DEVICE_INFO", "Device information unavailable", e) }
    }

    @ReactMethod
    fun sha256(uri: String, promise: Promise) {
        worker.execute {
            try {
                val parsed = Uri.parse(uri)
                require(parsed.scheme == "file")
                val root = File(ctx.filesDir, "nova-models").canonicalFile
                val file = File(parsed.path ?: error("Missing path")).canonicalFile
                require(file.parentFile == root && file.name.matches(Regex("qwen-(lite|standard)\\.gguf(\\.part)?")) && file.isFile)
                val digest = MessageDigest.getInstance("SHA-256")
                file.inputStream().buffered(256 * 1024).use { stream ->
                    val bytes = ByteArray(256 * 1024)
                    while (true) {
                        val count = stream.read(bytes)
                        if (count < 0) break
                        digest.update(bytes, 0, count)
                    }
                }
                promise.resolve(digest.digest().joinToString("") { "%02x".format(it.toInt() and 0xff) })
            } catch (e: Exception) { promise.reject("MODEL_HASH", "Could not verify model file", e) }
        }
    }
    override fun invalidate() {
        worker.shutdown()
        super.invalidate()
    }
}

class NovaLocalModelPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(NovaLocalModelModule(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<in Nothing, in Nothing>> = emptyList()
}
