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

// The preference is account-and-origin scoped. Session state and handoff
// nonces are volatile: no microphone restart at boot or from background.
private object WakeSession {
    @Volatile var visible=false
    @Volatile var mode="off"
    @Volatile var account=""
    @Volatile var generation=0L
    @Volatile var serviceBusy=false
    @Volatile var workerBusy=false
    @Volatile var emitter: ReactApplicationContext?=null
    private var nonce=""
    private var nonceAccount=""
    private var nonceExpiry=0L
    fun event(name:String,value:String) {
        val c=emitter ?: return
        try { c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value) } catch (_: Exception) {}
    }
    fun state(value:String) { mode=value; event("AirWakeState",value) }
    fun validAccount(key:String)=key.length in 1..512 && key.contains("|")
    fun validMode(mode:String)=mode=="off"||mode=="in_app"||mode=="background"
    fun preference(ctx:Context,key:String):String {
        if(!validAccount(key))return "off"
        return ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).getString(key,"off")?.takeIf{validMode(it)}?:"off"
    }
    fun save(ctx:Context,key:String,mode:String):Boolean {
        if(!validAccount(key)||!validMode(mode))return false
        val ok=ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).edit().putString(key,mode).commit()
        if(ok)event("AirWakePreferenceChanged",key)
        return ok
    }
    @Synchronized fun invalidateSession(){
        generation++
        account=""
        nonce="";nonceAccount="";nonceExpiry=0L
        state("off")
    }
    @Synchronized fun makeHandoff(key:String):String {
        nonce=java.util.UUID.randomUUID().toString()
        nonceAccount=key
        nonceExpiry=SystemClock.elapsedRealtime()+120000L
        return nonce
    }
    @Synchronized fun consume(ctx:Context,key:String,supplied:String):Boolean {
        val ok=nonce.isNotEmpty()&&key==nonceAccount&&supplied==nonce&&SystemClock.elapsedRealtime()<nonceExpiry&&preference(ctx,key)=="background"
        if(ok){nonce="";nonceAccount="";nonceExpiry=0L}
        return ok
    }
    @Synchronized fun matches(epoch:Long,key:String,expected:String):Boolean =
        generation==epoch&&account==key&&mode==expected
}

class AirWakeModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    init { WakeSession.emitter=ctx;ctx.addLifecycleEventListener(this);WakeSession.visible=ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED }
    override fun getName()="AirWake"
    @ReactMethod fun addListener(eventName:String) {}
    @ReactMethod fun removeListeners(count:Double) {}
    @ReactMethod fun status(promise:Promise) { promise.resolve(WakeSession.mode) }
    @ReactMethod fun preference(account:String,promise:Promise) { promise.resolve(WakeSession.preference(ctx,account)) }
    @ReactMethod fun consumeHandoff(account:String,nonce:String,promise:Promise) { promise.resolve(WakeSession.consume(ctx,account,nonce)) }
    private fun microphoneGranted()=ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED
    private fun notificationGranted()=Build.VERSION.SDK_INT<33||ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED
    @ReactMethod fun setPreference(account:String,mode:String,promise:Promise) {
        if(!WakeSession.validAccount(account)||!WakeSession.validMode(mode)){promise.reject("MODE","Invalid preference");return}
        if(mode!="off"&&(!WakeSession.visible||ctx.currentActivity==null||!microphoneGranted()||!notificationGranted())){
            promise.reject("PERMISSION","Open Health and grant microphone and notification permissions first");return
        }
        synchronized(WakeSession){
            if(WakeSession.account==account&&WakeSession.mode!=mode)stopService()
            if(mode=="off"&&WakeSession.mode=="off")WakeSession.invalidateSession()
            if(WakeSession.save(ctx,account,mode))promise.resolve(true) else promise.reject("SAVE","Could not save wake preference")
        }
    }
    @ReactMethod fun start(account:String,mode:String,promise:Promise) {
        if(mode!="in_app"&&mode!="background"){promise.reject("MODE","Invalid wake mode");return}
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open Health to enable AIR wake");return}
        if(!microphoneGranted()){promise.reject("MIC","Allow microphone first");return}
        if(!notificationGranted()){promise.reject("NOTICE","Allow notifications so microphone activity is always visible");return}
        synchronized(WakeSession){
            if(WakeSession.preference(ctx,account)!=mode){promise.reject("CONSENT","Wake preference is not enabled for this account");return}
            if(WakeSession.mode==mode&&WakeSession.account==account){promise.resolve(true);return}
            if(WakeSession.serviceBusy||WakeSession.workerBusy||WakeSession.mode!="off"){promise.reject("BUSY","The previous microphone session is stopping");return}
            try {
                WakeSession.generation++
                WakeSession.account=account
                WakeSession.state(mode)
                val intent=Intent(ctx,AirWakeService::class.java).putExtra("mode",mode).putExtra("account",account).putExtra("generation",WakeSession.generation)
                if(Build.VERSION.SDK_INT>=26)ctx.startForegroundService(intent) else ctx.startService(intent)
                promise.resolve(true)
            } catch(e:Exception){WakeSession.invalidateSession();promise.reject("START","Could not start wake detection",e)}
        }
    }
    @ReactMethod fun stop(promise:Promise){stopService();promise.resolve(true)}
    private fun stopService(){
        synchronized(WakeSession){WakeSession.invalidateSession();ctx.stopService(Intent(ctx,AirWakeService::class.java))}
        (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).cancel(4522)
    }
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
    private var sessionAccount=""
    private var sessionMode="off"
    private var sessionGeneration=-1L
    override fun onBind(intent:Intent?)=null
    override fun onCreate(){super.onCreate();WakeSession.serviceBusy=true}
    private fun notificationManager()=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private fun channels(){
        if(Build.VERSION.SDK_INT>=26){
            notificationManager().createNotificationChannel(NotificationChannel(channel,"AIR wake word microphone",NotificationManager.IMPORTANCE_LOW))
            notificationManager().createNotificationChannel(NotificationChannel(wakeChannel,"AIR wake detected",NotificationManager.IMPORTANCE_HIGH))
        }
    }
    private fun builder(id:String):Notification.Builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,id) else Notification.Builder(this)
    private fun stopIntent():PendingIntent=PendingIntent.getService(this,4523,Intent(this,AirWakeService::class.java).setAction("STOP").putExtra("generation",sessionGeneration),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun openIntent(nonce:String?=null):PendingIntent{
        val url=if(nonce==null)"novahealth://air" else "novahealth://air?wake=$nonce"
        val i=Intent(Intent.ACTION_VIEW,Uri.parse(url)).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(this,if(nonce==null)4524 else 4525,i,PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    private fun ongoing()=builder(channel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR wake word enabled").setContentText("Local keyword detection • no transcripts saved").setOngoing(true).setContentIntent(openIntent()).addAction(android.R.drawable.ic_menu_close_clear_cancel,"Turn off",stopIntent()).build()
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action=="STOP"){
            if(intent.getLongExtra("generation",-1L)==sessionGeneration&&WakeSession.matches(sessionGeneration,sessionAccount,sessionMode)){
                // The notification's Turn off button is revocation, not suspension.
                WakeSession.invalidateSession()
                if(!WakeSession.save(this,sessionAccount,"off"))WakeSession.event("AirWakeError","Wake stopped, but the preference could not be saved. Turn it off in Health settings.")
                notificationManager().cancel(4522)
                stopSelf()
            }else if(!running.get())stopSelf()
            return START_NOT_STICKY
        }
        val mode=intent?.getStringExtra("mode")?:"off"
        val account=intent?.getStringExtra("account")?:""
        val epoch=intent?.getLongExtra("generation",-1L)?:-1L
        if(mode!="in_app"&&mode!="background"){stopSelf();return START_NOT_STICKY}
        // Never start a new microphone service when the user isn't in the app.
        if(!WakeSession.visible||!WakeSession.matches(epoch,account,mode)||WakeSession.preference(this,account)!=mode||checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED||(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)){
            if(WakeSession.matches(epoch,account,mode))WakeSession.invalidateSession()
            stopSelf();return START_NOT_STICKY
        }
        if(!running.compareAndSet(false,true))return START_NOT_STICKY
        sessionAccount=account;sessionMode=mode;sessionGeneration=epoch
        try { channels();startForeground(4521,ongoing());WakeSession.event("AirWakeState",mode) }
        catch(_:Exception){running.set(false);WakeSession.invalidateSession();WakeSession.event("AirWakeError","Could not start visible wake detection");stopSelf();return START_NOT_STICKY}
        WakeSession.workerBusy=true
        Thread({ listen(mode,account,epoch) },"AIR keyword detector").start()
        return START_NOT_STICKY
    }
    private fun listen(mode:String,account:String,epoch:Long){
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
            if(!running.get()||!WakeSession.matches(epoch,account,mode)||(mode=="in_app"&&!WakeSession.visible))return
            rec.startRecording()
            val buffer=ShortArray(1600)
            try {
                while(running.get()&&WakeSession.matches(epoch,account,mode)&&(mode=="background"||WakeSession.visible)){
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
            try{recorder?.release()}catch(_:Exception){};recorder=null
            try{stream?.release()}catch(_:Exception){}
            try{kws?.release()}catch(_:Exception){}
            WakeSession.workerBusy=false
            val permitted=running.getAndSet(false)
            Handler(Looper.getMainLooper()).post{
                synchronized(WakeSession){
                    if(WakeSession.matches(epoch,account,mode)){
                        WakeSession.state("off")
                        if(heard&&permitted&&WakeSession.preference(this,account)==mode&&checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED){
                            if(WakeSession.visible)WakeSession.event("AirWakeDetected",account)
                            else if(mode=="background"&&(Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED)){
                                val nonce=WakeSession.makeHandoff(account)
                                notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR is ready").setContentText("Tap to speak your request").setAutoCancel(true).setContentIntent(openIntent(nonce)).build())
                            }
                        }
                    }
                }
                stopSelf()
            }
        }
    }
    override fun onTaskRemoved(rootIntent:Intent?){
        if(WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))WakeSession.invalidateSession()
        stopSelf();super.onTaskRemoved(rootIntent)
    }
    override fun onDestroy(){
        running.set(false)
        if(WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))WakeSession.invalidateSession()
        try{recorder?.stop()}catch(_:Exception){}
        stopForeground(true)
        WakeSession.serviceBusy=false
        super.onDestroy()
    }
}
