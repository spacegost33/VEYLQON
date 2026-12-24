package com.veylqon.air

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.StatFs
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.Executors

// No account, permission, network or phone-control functions are exposed.
class AirLocalModelModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val worker = Executors.newSingleThreadExecutor()
    override fun getName() = "AirLocalModel"
    @ReactMethod fun deviceInfo(promise: Promise) {
        try {
            val memory=ActivityManager.MemoryInfo()
            (ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager).getMemoryInfo(memory)
            promise.resolve(Arguments.createMap().apply {
                putBoolean("supported",android.os.Process.is64Bit() && Build.SUPPORTED_64_BIT_ABIS.contains("arm64-v8a"))
                putDouble("totalRam",memory.totalMem.toDouble())
                putDouble("availableRam",memory.availMem.toDouble())
                putBoolean("lowMemory",memory.lowMemory)
                putDouble("freeBytes",StatFs(ctx.filesDir.path).availableBytes.toDouble())
            })
        } catch(e:Exception) { promise.reject("DEVICE_INFO","Local AI resource information unavailable",e) }
    }
    @ReactMethod fun sha256(uri:String,promise:Promise) {
        worker.execute {
            try {
                val root=File(ctx.filesDir,"air-models").canonicalFile
                val parsed=Uri.parse(uri)
                require(parsed.scheme=="file" && parsed.path!=null)
                val file=File(parsed.path!!).canonicalFile
                require(file.parentFile==root && file.name in setOf("qwen-lite.gguf","qwen-lite.gguf.part") && file.isFile && file.length()==491400032L)
                val digest=MessageDigest.getInstance("SHA-256")
                file.inputStream().buffered(256*1024).use { stream ->
                    val bytes=ByteArray(256*1024)
                    while(true) {
                        val n=stream.read(bytes)
                        if(n<0)break
                        digest.update(bytes,0,n)
                    }
                }
                promise.resolve(digest.digest().joinToString(""){"%02x".format(it.toInt() and 0xff)})
            } catch(e:Exception) { promise.reject("MODEL_HASH","Could not verify AIR model",e) }
        }
    }
    override fun invalidate(){worker.shutdown();super.invalidate()}
}
class AirLocalModelPackage:ReactPackage {
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirLocalModelModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
