package com.veylqon.air

import android.app.ActivityManager
import android.content.Context
import android.net.Uri
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Build
import android.os.StatFs
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.io.File
import java.net.URL
import java.net.HttpURLConnection
import java.util.concurrent.atomic.AtomicBoolean
import java.security.MessageDigest
import java.util.concurrent.Executors

// No account, identifiers, location or phone-control functions are exposed.
// Only coarse validated connectivity and unmetered Wi-Fi are exposed for routing.
class AirLocalModelModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    private val worker = Executors.newSingleThreadExecutor()
    private val downloading=AtomicBoolean(false)
    private val cancelDownload=AtomicBoolean(false)
    @Volatile private var transferred=0L
    @Volatile private var transferConnection:HttpURLConnection?=null
    private val packBytes=491400032L
    private val packUrl="https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF/resolve/9217f5db79a29953eb74d5343926648285ec7e67/qwen2.5-0.5b-instruct-q4_k_m.gguf"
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
    @ReactMethod fun networkStatus(promise: Promise) {
        try {
            val cm=ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
            val n=cm.activeNetwork
            val cap=n?.let{cm.getNetworkCapabilities(it)}
            promise.resolve(Arguments.createMap().apply {
                putBoolean("internet",cap?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)==true && cap?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)==true)
                putBoolean("wifi",cap?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)==true)
                putBoolean("unmetered",cap?.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)==true && !cm.isActiveNetworkMetered)
            })
        }catch(e:Exception){promise.reject("NETWORK","Connectivity state unavailable",e)}
    }
    // The automatic transfer is bound to the one validated unmetered Wi-Fi
    // network. Losing Wi-Fi fails closed; it cannot migrate to cellular.
    @ReactMethod fun wifiDownloadProgress(promise:Promise){promise.resolve(transferred.toDouble())}
    @ReactMethod fun cancelWifiDownload(promise:Promise){
        cancelDownload.set(true)
        transferConnection?.disconnect()
        promise.resolve(true)
    }
    @ReactMethod fun downloadWifiModel(confirmed:Boolean,promise:Promise){
        if(!confirmed){promise.reject("CONSENT","Confirm automatic offline preparation first.");return}
        if(!downloading.compareAndSet(false,true)){promise.reject("BUSY","Model download already running.");return}
        cancelDownload.set(false);transferred=0L
        worker.execute {
            var part:File?=null;var completed=false
            try {
                val cm=ctx.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
                val network=cm.activeNetwork?:error("No active Wi-Fi")
                fun wifiLive():Boolean {
                    val cap=cm.getNetworkCapabilities(network)?:return false
                    return !cancelDownload.get()&&cm.activeNetwork==network&&cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)&&cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)&&cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED)&&cap.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED)&&!cm.isActiveNetworkMetered
                }
                require(wifiLive()){ "Waiting for unmetered Wi-Fi" }
                val root=File(ctx.filesDir,"air-models").canonicalFile
                require(root.exists()||root.mkdirs())
                require(StatFs(root.path).availableBytes>=800L*1024*1024)
                part=File(root,"qwen-lite.gguf.part").canonicalFile
                require(part.parentFile==root)
                if(part.exists())require(part.delete())
                var url=URL(packUrl)
                var redirects=0
                while(true){
                    require(wifiLive()){ "Wi-Fi unavailable; automatic model download stopped" }
                    val host=url.host.lowercase(java.util.Locale.ROOT)
                    require(url.protocol=="https"&&url.userInfo==null&&(host=="huggingface.co"||host.endsWith(".huggingface.co")||host.endsWith(".hf.co"))){"Unexpected model redirect"}
                    val c=network.openConnection(url) as HttpURLConnection
                    transferConnection=c;c.instanceFollowRedirects=false;c.connectTimeout=15000;c.readTimeout=20000
                    c.setRequestProperty("Accept-Encoding","identity")
                    val code=c.responseCode
                    if(code in setOf(301,302,303,307,308)){
                        require(++redirects<=6){"Too many model redirects"}
                        val next=c.getHeaderField("Location")?:error("Missing model redirect")
                        url=URL(url,next);c.disconnect();transferConnection=null;continue
                    }
                    require(code==200){"Model host returned HTTP $code"}
                    val length=c.contentLengthLong
                    require(length<0||length==packBytes){"Unexpected model size"}
                    c.inputStream.buffered(256*1024).use{input->
                        part.outputStream().buffered(256*1024).use{out->
                            val buffer=ByteArray(256*1024)
                            while(true){
                                require(wifiLive()){ "Wi-Fi changed; download stopped" }
                                val n=input.read(buffer)
                                if(n<0)break
                                require(transferred+n<=packBytes){"Model exceeded expected length"}
                                out.write(buffer,0,n);transferred+=n
                            }
                        }
                    }
                    require(wifiLive()&&transferred==packBytes&&part.length()==packBytes){"Incomplete model file"}
                    completed=true;promise.resolve(true);break
                }
            }catch(e:Exception){promise.reject("WIFI_DOWNLOAD","Automatic model download stopped or unavailable.",e)}
            finally{
                transferConnection?.disconnect();transferConnection=null
                if(!completed)part?.delete()
                downloading.set(false)
            }
        }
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
    override fun invalidate(){cancelDownload.set(true);transferConnection?.disconnect();worker.shutdown();super.invalidate()}
}
class AirLocalModelPackage:ReactPackage {
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirLocalModelModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
