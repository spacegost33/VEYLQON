package com.novax.health

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.media.*
import android.net.Uri
import android.os.*
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.k2fsa.sherpa.onnx.*
import java.util.concurrent.atomic.AtomicBoolean

// Volatile, intentionally not persisted across process death. Never turns the mic on
// following reboot or background launch.
private object WakeSession {
    @Volatile var visible=false
    @Volatile var mode="off"
    @Volatile var active=false
    @Volatile var emitter: ReactApplicationContext?=null
    fun event(name:String,value:String) {
        val c=emitter ?: return
        try { c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value) } catch (_: Exception) {}
    }
    fun state(value:String) { mode=value; event("AirWakeState",value) }
}

class AirWakeModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    init { WakeSession.emitter=ctx;ctx.addLifecycleEventListener(this);WakeSession.visible=ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED }
    override fun getName()="AirWake"
    @ReactMethod fun addListener(eventName:String) {}
    @ReactMethod fun removeListeners(count:Double) {}
    @ReactMethod fun status(promise:Promise) { promise.resolve(if(WakeSession.active) WakeSession.mode else "off") }
    @ReactMethod fun start(mode:String,promise:Promise) {
        if(mode!="in_app"&&mode!="background"){promise.reject("MODE","Invalid wake mode");return}
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open Health to enable AIR wake");return}
        if(ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){promise.reject("MIC","Allow microphone first");return}
        if(Build.VERSION.SDK_INT>=33&&ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){promise.reject("NOTICE","Allow notifications so microphone activity is always visible");return}
        if(WakeSession.active||WakeSession.mode!="off"){promise.reject("BUSY","Stop the current wake session first");return}
        try {
            WakeSession.state(mode)
            val intent=Intent(ctx,AirWakeService::class.java).putExtra("mode",mode)
            if(Build.VERSION.SDK_INT>=26)ctx.startForegroundService(intent) else ctx.startService(intent)
            promise.resolve(true)
        } catch(e:Exception){WakeSession.state("off");promise.reject("START","Could not start wake detection",e)}
    }
    @ReactMethod fun stop(promise:Promise){stopService();promise.resolve(true)}
    private fun stopService(){WakeSession.state("off");ctx.stopService(Intent(ctx,AirWakeService::class.java)); (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(4522)}
    override fun onHostResume(){WakeSession.visible=true}
    override fun onHostPause(){WakeSession.visible=false;if(WakeSession.mode=="in_app")stopService()}
    override fun onHostDestroy(){WakeSession.visible=false;stopService()}
    override fun invalidate(){stopService();ctx.removeLifecycleEventListener(this);WakeSession.emitter=null;super.invalidate()}
}
class AirWakePackage:ReactPackage{
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirWakeModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
class AirWakeService:Service(){
    private val running=AtomicBoolean(false)
    @Volatile private var recorder:AudioRecord?=null
    private val channel="air-wake"
    private val wakeChannel="air-wake-trigger"
    override fun onBind(intent:Intent?)=null
    private fun notificationManager()=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private fun channels(){
        if(Build.VERSION.SDK_INT>=26){
            notificationManager().createNotificationChannel(NotificationChannel(channel,"AIR wake word microphone",NotificationManager.IMPORTANCE_LOW))
            notificationManager().createNotificationChannel(NotificationChannel(wakeChannel,"AIR wake detected",NotificationManager.IMPORTANCE_HIGH))
        }
    }
    private fun builder(id:String):Notification.Builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,id) else Notification.Builder(this)
    private fun stopIntent():PendingIntent=PendingIntent.getService(this,4523,Intent(this,AirWakeService::class.java).setAction("STOP"),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun openIntent():PendingIntent{
        val i=Intent(Intent.ACTION_VIEW,Uri.parse("novahealth://air")).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(this,4524,i,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    private fun ongoing()=builder(channel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR wake word enabled").setContentText("Local keyword detection • no transcripts saved").setOngoing(true).setContentIntent(openIntent()).addAction(android.R.drawable.ic_menu_close_clear_cancel,"Stop",stopIntent()).build()
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action=="STOP"){stopSelf();return START_NOT_STICKY}
        val mode=intent?.getStringExtra("mode")
        if(mode!="in_app"&&mode!="background"){stopSelf();return START_NOT_STICKY}
        // Never start a new microphone service when the user isn't in the app.
        if(!WakeSession.visible||WakeSession.mode!=mode||checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){stopSelf();return START_NOT_STICKY}
        if(!running.compareAndSet(false,true))return START_NOT_STICKY
        try { channels();startForeground(4521,ongoing());WakeSession.active=true;WakeSession.event("AirWakeState",mode) }
        catch(_:Exception){running.set(false);stopSelf();return START_NOT_STICKY}
        Thread({ listen(mode) },"AIR keyword detector").start()
        return START_NOT_STICKY
    }
    private fun listen(mode:String){
        var kws:KeywordSpotter?=null
        var stream:OnlineStream?=null
        var heard=false
        try{
            val dir="air-kws"
            val model=OnlineModelConfig(transducer=OnlineTransducerModelConfig(encoder="$dir/encoder.onnx",decoder="$dir/decoder.onnx",joiner="$dir/joiner.onnx"),tokens="$dir/tokens.txt",modelType="zipformer2")
            val engine=KeywordSpotter(assets,KeywordSpotterConfig(modelConfig=model,keywordsFile="$dir/keywords.txt",keywordsThreshold=0.35f))
            kws=engine
            val input=engine.createStream()
            stream=input
            val min=AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT)
            if(min<=0)throw IllegalStateException("Microphone unavailable")
            val rec=AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,maxOf(min*2,3200))
            recorder=rec
            if(!running.get()||WakeSession.mode!=mode||(mode=="in_app"&&!WakeSession.visible))return
            rec.startRecording()
            val buffer=ShortArray(1600)
            try {
                while(running.get()&&WakeSession.mode==mode&&(mode=="background"||WakeSession.visible)){
                    val n=rec.read(buffer,0,buffer.size)
                    if(n<0)break
                    if(n==0)continue
                    val audio=FloatArray(n){buffer[it]/32768f}
                    try { input.acceptWaveform(audio,16000);while(engine.isReady(input)){engine.decode(input);val keyword=engine.getResult(input).keyword;if(keyword=="HEY_AIR"||keyword=="HELLO_AIR"){heard=true;break}} }
                    finally{audio.fill(0f);buffer.fill(0)}
                    if(heard)break
                }
            } finally {buffer.fill(0)}
        }catch(_:Throwable){if(running.get())WakeSession.event("AirWakeError","Local wake detector is unavailable; no voice was stored.")}
        finally{
            try{recorder?.stop()}catch(_:Exception){}
            recorder?.release();recorder=null
            try{stream?.release()}catch(_:Exception){}
            try{kws?.release()}catch(_:Exception){}
            val permitted=running.getAndSet(false)&&WakeSession.mode==mode
            WakeSession.active=false
            WakeSession.state("off")
            if(heard&&permitted)Handler(Looper.getMainLooper()).post{
                if(WakeSession.visible)WakeSession.event("AirWakeDetected","ready")
                else if(mode=="background"){
                    if(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)
                        notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR is ready").setContentText("Tap to open AIR and speak your request").setAutoCancel(true).setContentIntent(openIntent()).build())
                }
            }
            stopSelf()
        }
    }
    override fun onTaskRemoved(rootIntent:Intent?){stopSelf();super.onTaskRemoved(rootIntent)}
    override fun onDestroy(){running.set(false);WakeSession.state("off");try{recorder?.stop()}catch(_:Exception){};stopForeground(true);super.onDestroy()}
}
