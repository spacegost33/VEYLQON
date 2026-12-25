package ai.airreborn

import android.content.Context
import java.io.File
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.security.MessageDigest

object LocalModel{
    const val SIZE=219312832L
    const val HASH="3d10b6ab8fc91a919534b9558e266255aca0bbc7f6d015963599aa9e74e05b1d"
    const val URL_PATH="https://huggingface.co/LiquidAI/LFM2.5-350M-GGUF/resolve/657e078c94084481950a2d555a941481f715536b/LFM2.5-350M-QAD-Q4_0.gguf"
    private val downloading=java.util.concurrent.atomic.AtomicBoolean(false)
    private val cancelDownload=java.util.concurrent.atomic.AtomicBoolean(false)
    private val available=try{System.loadLibrary("air_local");true}catch(e:Throwable){false}
    fun runtimePresent()=available
    private fun model(ctx:Context)=File(ctx.filesDir,"LFM2.5-350M-QAD-Q4_0.gguf")
    fun installed(ctx:Context)=model(ctx).length()==SIZE
    fun download(ctx:Context,progress:(Long)->Unit){
        require(available){"Native model runtime not bundled"}
        require(downloading.compareAndSet(false,true)){"Model download already running"}
        cancelDownload.set(false)
        val path=model(ctx);val stage=File(ctx.filesDir,"model.partial")
        try{
            require(ctx.filesDir.usableSpace>SIZE*2){"Not enough free storage"}
            val sha=MessageDigest.getInstance("SHA-256")
            var url=URL(URL_PATH);var c:HttpsURLConnection?=null
            repeat(6){
                if(c!=null)return@repeat
                require(url.protocol=="https"&&(url.host=="huggingface.co"||url.host.endsWith(".hf.co")||url.host.endsWith(".huggingface.co"))){"Unexpected model redirect"}
                val trial=url.openConnection() as HttpsURLConnection;trial.instanceFollowRedirects=false;trial.connectTimeout=15000;trial.readTimeout=30000
                val code=trial.responseCode
                if(code in 300..399){val loc=trial.getHeaderField("Location")?:throw IllegalStateException("Redirect missing");url=URL(url,loc);trial.disconnect()}else if(code==200)c=trial else {trial.disconnect();throw IllegalStateException("Download failed: $code")}
            }
            val response=c?:throw IllegalStateException("Too many redirects")
            try{response.inputStream.use{input->stage.outputStream().use{out->val buf=ByteArray(65536);var total=0L;while(true){require(!cancelDownload.get()){"Model download cancelled"};val n=input.read(buf);if(n<0)break;total+=n;require(total<=SIZE);out.write(buf,0,n);sha.update(buf,0,n);progress(total)}}}}finally{response.disconnect()}
            require(stage.length()==SIZE&&sha.digest().joinToString(""){"%02x".format(it.toInt() and 255)}==HASH){"Model checksum mismatch"}
            require(stage.renameTo(path)){"Unable to save model"}
        }finally{stage.delete();downloading.set(false)}
    }
    fun answer(ctx:Context,text:String):String? {
        if(!available||!installed(ctx))return null
        val raw=answerNative(model(ctx).path,text.take(900).toByteArray(Charsets.UTF_8))
        return raw?.toString(Charsets.UTF_8)?.takeIf{it.isNotBlank()}
    }
    fun cancel(){cancelDownload.set(true);if(available)cancelNative()}
    private external fun cancelNative()
    private external fun answerNative(path:String,prompt:ByteArray):ByteArray?
}
