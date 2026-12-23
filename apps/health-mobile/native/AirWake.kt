package com.novax.health

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.provider.Settings
import org.json.JSONObject
import android.media.*
import android.net.Uri
import android.os.*
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import com.k2fsa.sherpa.onnx.*
import com.veylqon.ownervoice.OwnerVoiceRuntime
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
    private var transcript:String?=null
    @Volatile var phase="off"
    @Volatile var issue=""
    @Volatile var lastWake=0L
    @Volatile var lastWakeAccount=""
    @Volatile var lastWakeLabel=""
    @Volatile var service:AirWakeService?=null
    fun event(name:String,value:String) {
        val c=emitter ?: return
        try { c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value) } catch (_: Exception) {}
    }
    fun state(value:String) { mode=value; if(value=="off")phase="off"; event("AirWakeState",value) }
    fun detail(value:String){phase=value;event("AirWakeDiagnostic",value)}
    fun problem(message:String){issue=message;event("AirWakeError",message)}
    private fun prefs(ctx:Context)=ctx.getSharedPreferences("air-wake-overlay-v1",Context.MODE_PRIVATE)
    fun overlay(ctx:Context,key:String)=false // Health never draws over other apps in v1.33
    fun saveOverlay(ctx:Context,key:String,value:Boolean):Boolean {
        if(!validAccount(key))return false
        val ok=prefs(ctx).edit().putBoolean(key,value).commit()
        if(ok)event("AirWakeOverlayChanged",key)
        return ok
    }
    fun bareWake(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean("short-aliases-v2:$key",false)
    fun sensitiveWake(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean("sensitive:$key",false)
    fun saveSensitiveWake(ctx:Context,key:String,value:Boolean)=validAccount(key)&&prefs(ctx).edit().putBoolean("sensitive:$key",value).commit()
    fun setBareWake(ctx:Context,key:String,value:Boolean)=validAccount(key)&&prefs(ctx).edit().putBoolean("short-aliases-v2:$key",value).commit()
    fun language(ctx:Context,key:String)=prefs(ctx).getString("language:$key","en-IN")?.takeIf{it in setOf("en-IN","kn-IN","hi-IN")}?: "en-IN"
    fun setLanguage(ctx:Context,key:String,locale:String)=validAccount(key)&&locale in setOf("en-IN","kn-IN","hi-IN")&&prefs(ctx).edit().putString("language:$key",locale).commit()
    fun overlayGranted(ctx:Context)=Build.VERSION.SDK_INT>=26&&Settings.canDrawOverlays(ctx)
    fun notifications(ctx:Context)= (Build.VERSION.SDK_INT<33||ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) &&
        (Build.VERSION.SDK_INT<24||(ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).areNotificationsEnabled())
    fun assetsReady(ctx:Context)=try{arrayOf("encoder.onnx","decoder.onnx","joiner.onnx","tokens.txt","keywords.txt","keywords-bare.txt").all{f->ctx.assets.open("air-kws/$f").use{it.read()!=-1}}}catch(_:Exception){false}
    fun diagnostics(ctx:Context,key:String):WritableMap=Arguments.createMap().apply{
        putString("mode",preference(ctx,key));putString("phase",if(account==key)phase else "off")
        putString("issue",if(account==key)issue else "")
        putBoolean("assets",assetsReady(ctx))
        putBoolean("microphone",ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
        putBoolean("notifications",notifications(ctx))
        putBoolean("overlay",overlay(ctx,key));putBoolean("overlayGranted",overlayGranted(ctx))
        putBoolean("offlineSpeech",AirWakeSpeech(ctx).available())
        putBoolean("batteryExempt",Build.VERSION.SDK_INT<23||(ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName))
        putDouble("lastWakeMs",if(lastWakeAccount==key)lastWake.toDouble() else 0.0)
        putString("lastWakeLabel",if(lastWakeAccount==key)lastWakeLabel else "")
        putBoolean("sensitiveWake",sensitiveWake(ctx,key));putBoolean("bareWake",bareWake(ctx,key))
    }
    fun validAccount(key:String)=key.length in 1..512 && key.contains("|")
    fun validMode(mode:String)=mode=="off"||mode=="in_app"
    fun preference(ctx:Context,key:String):String {
        if(!validAccount(key))return "off"
        val saved=ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).getString(key,"off")
        // Narrow old background consent to foreground-only; never request overlay.
        return if(saved=="background")"in_app" else saved?.takeIf{validMode(it)}?:"off"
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
        clearHandoff()
        state("off")
    }
    @Synchronized fun clearHandoff(){nonce="";nonceAccount="";nonceExpiry=0L;transcript=null}
    @Synchronized fun clearIfCurrent(value:String){if(value==nonce)clearHandoff()}
    @Synchronized fun makeHandoff(key:String,text:String?=null):String {
        clearHandoff()
        nonce=java.util.UUID.randomUUID().toString()
        nonceAccount=key;transcript=text?.trim()?.take(1200)?.takeIf{it.isNotEmpty()}
        nonceExpiry=SystemClock.elapsedRealtime()+120000L
        val value=nonce
        Handler(Looper.getMainLooper()).postDelayed({clearIfCurrent(value)},120000L)
        return value
    }
    @Synchronized fun consume(ctx:Context,key:String,supplied:String):WritableMap? {
        if(nonce.isEmpty()||key!=nonceAccount||supplied!=nonce||SystemClock.elapsedRealtime()>=nonceExpiry||preference(ctx,key)!="background")return null
        val result=Arguments.createMap()
        if(transcript==null)result.putNull("transcript") else result.putString("transcript",transcript)
        clearHandoff()
        return result
    }
    @Synchronized fun matches(epoch:Long,key:String,expected:String):Boolean =
        generation==epoch&&account==key&&mode==expected
}

class AirWakeModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    init { WakeSession.emitter=ctx;ctx.addLifecycleEventListener(this);WakeSession.visible=ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED;if(WakeSession.visible)signalHealth(true) }
    override fun getName()="AirWake"
    @ReactMethod fun addListener(eventName:String) {}
    @ReactMethod fun removeListeners(count:Double) {}
    @ReactMethod fun status(promise:Promise) { promise.resolve(WakeSession.mode) }
    @ReactMethod fun preference(account:String,promise:Promise) { promise.resolve(WakeSession.preference(ctx,account)) }
    @ReactMethod fun consumeHandoff(account:String,nonce:String,promise:Promise) { promise.resolve(WakeSession.consume(ctx,account,nonce)) }
    private fun microphoneGranted()=ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED
    private fun notificationGranted()=WakeSession.notifications(ctx)
    @ReactMethod fun diagnostics(account:String,promise:Promise){Handler(Looper.getMainLooper()).post{promise.resolve(WakeSession.diagnostics(ctx,account))}}
    @ReactMethod fun setSpeechLanguage(account:String,language:String,promise:Promise){
        val locale=when(language){"kn"->"kn-IN";"hi"->"hi-IN";"en"->"en-IN";else->language}
        promise.resolve(WakeSession.setLanguage(ctx,account,locale))
    }
    @ReactMethod fun setBareWake(account:String,value:Boolean,promise:Promise){
        if(value&&(!WakeSession.visible||ctx.currentActivity==null)){promise.reject("VISIBLE","Open Health to enable this wake phrase");return}
        val saved=WakeSession.setBareWake(ctx,account,value)
        if(saved){if(WakeSession.account==account&&WakeSession.mode!="off")stopService();WakeSession.event("AirWakePreferenceChanged",account)}
        promise.resolve(saved)
    }
    @ReactMethod fun setSensitiveWake(account:String,value:Boolean,promise:Promise){
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open Health to change wake sensitivity");return}
        val saved=WakeSession.saveSensitiveWake(ctx,account,value)
        if(saved){if(WakeSession.account==account&&WakeSession.mode!="off")stopService();WakeSession.event("AirWakePreferenceChanged",account)}
        promise.resolve(saved)
    }
    @ReactMethod fun openOverlaySettings(promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val activity=ctx.currentActivity
            if(!WakeSession.visible||activity==null||Build.VERSION.SDK_INT<26){promise.reject("VISIBLE","Open Health to manage floating AIR");return@post}
            try{activity.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+ctx.packageName)));promise.resolve(true)}
            catch(_:Exception){promise.reject("SETTINGS","Open Android settings > Special app access > Display over other apps")}
        }
    }
    @ReactMethod fun setOverlayPreference(account:String,value:Boolean,promise:Promise){
        if(!WakeSession.validAccount(account)||value&&(!WakeSession.visible||ctx.currentActivity==null||!WakeSession.overlayGranted(ctx)||WakeSession.preference(ctx,account)!="background"||!microphoneGranted()||!notificationGranted())){
            promise.reject("PERMISSION","Enable background wake, then grant display over other apps from Health");return
        }
        if(WakeSession.saveOverlay(ctx,account,value)){
            Handler(Looper.getMainLooper()).post{WakeSession.service?.overlayChanged(account)}
            promise.resolve(true)
        }else promise.reject("SAVE","Could not save floating AIR setting")
    }
    @ReactMethod fun suspendWake(account:String,promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val s=WakeSession.service
            if(s!=null&&WakeSession.mode=="background"&&WakeSession.account==account){s.suspendTurn{promise.resolve(it)}}
            else {stopService();awaitMicRelease(promise,0)}
        }
    }
    private fun awaitMicRelease(promise:Promise,attempt:Int){
        if(!WakeSession.workerBusy){promise.resolve(true);return}
        if(attempt>=25){promise.resolve(false);return}
        Handler(Looper.getMainLooper()).postDelayed({awaitMicRelease(promise,attempt+1)},80L)
    }
    @ReactMethod fun resumeWake(account:String,promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val s=WakeSession.service
            promise.resolve(s!=null&&WakeSession.account==account&&WakeSession.mode=="background"&&s.resumeTurn())
        }
    }
    @ReactMethod fun setPreference(account:String,mode:String,promise:Promise) {
        if(!WakeSession.validAccount(account)||!WakeSession.validMode(mode)){promise.reject("MODE","Invalid preference");return}
        if(mode!="off"&&(!WakeSession.visible||ctx.currentActivity==null||!microphoneGranted()||!notificationGranted())){
            promise.reject("PERMISSION","Open Health and grant microphone and notification permissions first");return
        }
        synchronized(WakeSession){
            if(WakeSession.account==account&&WakeSession.mode!=mode)stopService()
            if(mode=="off"&&WakeSession.mode=="off")WakeSession.invalidateSession()
            if(mode!="background")WakeSession.saveOverlay(ctx,account,false)
            if(WakeSession.save(ctx,account,mode))promise.resolve(true) else promise.reject("SAVE","Could not save wake preference")
        }
    }
    @ReactMethod fun start(account:String,mode:String,promise:Promise) {
        if(mode!="in_app"){promise.reject("MODE","Health AIR only listens inside Health");return}
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open Health to enable AIR wake");return}
        if(!microphoneGranted()){promise.reject("MIC","Allow microphone first");return}
        if(!notificationGranted()){promise.reject("NOTICE","Allow notifications so microphone activity is always visible");return}
        if(!WakeSession.assetsReady(ctx)){promise.reject("ASSETS","Wake model files are missing from this APK");return}
        synchronized(WakeSession){
            if(WakeSession.preference(ctx,account)!=mode){promise.reject("CONSENT","Wake preference is not enabled for this account");return}
            if(WakeSession.mode==mode&&WakeSession.account==account){promise.resolve(true);return}
            if(WakeSession.serviceBusy||WakeSession.workerBusy||WakeSession.mode!="off"){promise.reject("BUSY","The previous microphone session is stopping");return}
            try {
                WakeSession.generation++
                WakeSession.account=account;WakeSession.issue="";WakeSession.detail("starting")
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
    private fun signalHealth(active:Boolean){
        // Standalone AIR receives this only from a matching signature-authorized
        // app; it controls microphone lifecycle, never workout execution.
        try{ctx.sendBroadcast(Intent("com.veylqon.air.HEALTH_ACTIVE").setPackage("com.veylqon.air").putExtra("active",active))}catch(_:Exception){}
    }
    override fun onHostResume(){WakeSession.visible=true;signalHealth(true);Handler(Looper.getMainLooper()).post{WakeSession.service?.visibilityChanged()}}
    override fun onHostPause(){WakeSession.visible=false;stopService();signalHealth(false)}
    override fun onHostDestroy(){WakeSession.visible=false;stopService();signalHealth(false)}
    override fun invalidate(){stopService();signalHealth(false);ctx.removeLifecycleEventListener(this);WakeSession.emitter=null;super.invalidate()}
}
class AirWakePackage:ReactPackage{
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirWakeModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
class AirWakeService:Service(){
    private val running=AtomicBoolean(false)
    private val paused=AtomicBoolean(false)
    private val tapRequested=AtomicBoolean(false)
    @Volatile private var detectorSeq=0L
    @Volatile private var recorder:AudioRecord?=null
    private val main=Handler(Looper.getMainLooper())
    private val channel="air-wake"
    private val wakeChannel="air-wake-trigger"
    private var sessionAccount=""
    private var sessionMode="off"
    private var sessionGeneration=-1L
    private var pendingNonce:String?=null
    private var micRetryCount=0
    private var statusLabel="AIR"
    private var hiddenResumeScheduled=false
    private lateinit var bubble:AirWakeOverlay
    private lateinit var speech:AirWakeSpeech
    private lateinit var localVoice:AirWakeLocalVoice
    private var listeningTone:ToneGenerator?=null
    private val ticker=object:Runnable{
        override fun run(){
            if(!valid()){shutdown();return}
            visibilityChanged()
            if(WakeSession.phase in setOf("command","greeting")&&(!unlocked()||!WakeSession.overlayGranted(this@AirWakeService)||!WakeSession.overlay(this@AirWakeService,sessionAccount)||!WakeSession.visible&&!bubble.visible())){
                speech.cancel();localVoice.stop();releaseTone()
                if(WakeSession.visible)resumeAfterCommand(300L) else fallback(null,"Open Health to continue AIR")
            }
            if(valid())main.postDelayed(this,650L)
        }
    }
    override fun onBind(intent:Intent?)=null
    override fun onCreate(){
        super.onCreate();WakeSession.serviceBusy=true;WakeSession.service=this
        bubble=AirWakeOverlay(this,{bubbleTap()},{turnOff()})
        speech=AirWakeSpeech(this);localVoice=AirWakeLocalVoice(this);localVoice.prepare()
    }
    private fun notificationManager()=getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    private fun channels(){
        if(Build.VERSION.SDK_INT>=26){
            notificationManager().createNotificationChannel(NotificationChannel(channel,"AIR wake word microphone",NotificationManager.IMPORTANCE_LOW))
            notificationManager().createNotificationChannel(NotificationChannel(wakeChannel,"AIR wake detected",NotificationManager.IMPORTANCE_HIGH))
        }
    }
    private fun builder(id:String):Notification.Builder=if(Build.VERSION.SDK_INT>=26)Notification.Builder(this,id) else Notification.Builder(this)
    private fun stopIntent():PendingIntent=PendingIntent.getService(this,4523,Intent(this,AirWakeService::class.java).setAction("STOP").putExtra("generation",sessionGeneration),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun openActivityIntent(nonce:String?=null):Intent{
        val url=if(nonce==null)"novahealth://air" else "novahealth://air?wake=$nonce"
        return Intent(Intent.ACTION_VIEW,Uri.parse(url)).setPackage(packageName).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
    }
    private fun openIntent(nonce:String?=null):PendingIntent=PendingIntent.getActivity(this,if(nonce==null)4524 else 4525,openActivityIntent(nonce),PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    private fun ongoing(label:String="AIR wake word enabled")=builder(channel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle(label).setContentText("Local wake • no conversations saved").setOngoing(true).setContentIntent(openIntent()).addAction(android.R.drawable.ic_menu_close_clear_cancel,"Turn off",stopIntent()).build()
    private fun setStatus(phase:String,label:String){
        if(!running.get())return
        WakeSession.detail(phase);statusLabel=label
        try{notificationManager().notify(4521,ongoing(label))}catch(_:Exception){}
        visibilityChanged()
    }
    private fun unlocked():Boolean{
        val keyguard=getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        val power=getSystemService(Context.POWER_SERVICE) as PowerManager
        return !keyguard.isKeyguardLocked&&power.isInteractive
    }
    private fun micGranted()=checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED
    private fun valid():Boolean=running.get()&&WakeSession.matches(sessionGeneration,sessionAccount,sessionMode)&&WakeSession.preference(this,sessionAccount)==sessionMode&&micGranted()&&WakeSession.notifications(this)
    private fun overlayEnabled():Boolean=false
    fun visibilityChanged(){
        if(!::bubble.isInitialized)return
        if(valid()&&overlayEnabled()&&!WakeSession.visible)bubble.show(statusLabel,WakeSession.phase) else bubble.hide()
        // Health cancels its own microphone turn when it loses visibility.
        // Resume the existing foreground service even if React timers are
        // suspended, never use this path to start a new microphone service.
        if(valid()&&sessionMode=="background"&&!WakeSession.visible&&WakeSession.phase=="suspended"&&pendingNonce==null&&!hiddenResumeScheduled){
            hiddenResumeScheduled=true
            main.postDelayed({
                hiddenResumeScheduled=false
                if(valid()&&!WakeSession.visible&&WakeSession.phase=="suspended"&&pendingNonce==null)resumeTurn()
            },1500L)
        }
    }
    fun overlayChanged(account:String){
        if(account!=sessionAccount)return
        visibilityChanged()
        if(WakeSession.phase in setOf("command","greeting")&&!WakeSession.overlay(this,sessionAccount)){
            speech.cancel();localVoice.stop();releaseTone();resumeAfterCommand(300L)
        }
    }
    private fun shutdown(){
        running.set(false);paused.set(true);tapRequested.set(false)
        main.removeCallbacksAndMessages(null)
        releaseTone()
        if(::speech.isInitialized)speech.cancel()
        if(::localVoice.isInitialized)localVoice.destroy()
        if(::bubble.isInitialized)bubble.hide()
        try{recorder?.stop()}catch(_:Exception){}
        if(WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))WakeSession.state("off")
        stopSelf()
    }
    private fun turnOff(){
        if(!running.get()||!WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))return
        WakeSession.invalidateSession()
        if(!WakeSession.save(this,sessionAccount,"off"))WakeSession.problem("Wake stopped, but the preference could not be saved. Turn it off in Health settings.")
        WakeSession.saveOverlay(this,sessionAccount,false)
        notificationManager().cancel(4522)
        shutdown()
    }
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action=="STOP"){
            if(intent.getLongExtra("generation",-1L)==sessionGeneration&&WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))turnOff()
            else if(!running.get())stopSelf()
            return START_NOT_STICKY
        }
        val mode=intent?.getStringExtra("mode")?:"off"
        val account=intent?.getStringExtra("account")?:""
        val epoch=intent?.getLongExtra("generation",-1L)?:-1L
        if(mode!="in_app"){stopSelf();return START_NOT_STICKY}
        // New microphone FGS must be initiated from visible Health.
        if(!WakeSession.visible||!WakeSession.matches(epoch,account,mode)||WakeSession.preference(this,account)!=mode||!micGranted()||!WakeSession.notifications(this)){
            if(WakeSession.matches(epoch,account,mode))WakeSession.invalidateSession()
            stopSelf();return START_NOT_STICKY
        }
        if(!running.compareAndSet(false,true))return START_NOT_STICKY
        sessionAccount=account;sessionMode=mode;sessionGeneration=epoch
        try{
            channels()
            if(Build.VERSION.SDK_INT>=30)startForeground(4521,ongoing(),ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) else startForeground(4521,ongoing())
            WakeSession.event("AirWakeState",mode)
        }catch(_:Exception){running.set(false);WakeSession.state("off");WakeSession.problem("Could not start visible microphone service");stopSelf();return START_NOT_STICKY}
        startDetector();main.post(ticker)
        return START_NOT_STICKY
    }
    private fun startDetector(retry:Int=0){
        if(OwnerVoiceRuntime.setupBusy()){if(valid()){paused.set(true);setStatus("suspended","AIR · Owner voice setup active")};return}
        if(!valid()||paused.get()||sessionMode=="in_app"&&!WakeSession.visible)return
        if(WakeSession.workerBusy||OwnerVoiceRuntime.captureBusy()){
            if(retry<20)main.postDelayed({startDetector(retry+1)},150L) else WakeSession.problem("Previous microphone is still settling")
            return
        }
        tapRequested.set(false)
        WakeSession.workerBusy=true;WakeSession.issue=""
        setStatus("starting","AIR · starting wake engine")
        val seq=++detectorSeq
        Thread({listen(sessionMode,sessionAccount,sessionGeneration,seq)},"AIR keyword detector").start()
    }
    // Keep the user-started microphone FGS alive while Health's own command
    // recorder is in use, but release the mic before resolving the handoff.
    fun suspendTurn(done:(Boolean)->Unit){
        if(sessionMode!="background"||!valid()){done(false);return}
        paused.set(true);tapRequested.set(false);detectorSeq++
        speech.cancel();localVoice.stop();releaseTone()
        pendingNonce?.let{WakeSession.clearIfCurrent(it)};pendingNonce=null
        setStatus("suspended","AIR · command in Health")
        try{recorder?.stop()}catch(_:Exception){}
        awaitRelease(done,0)
    }
    private fun awaitRelease(done:(Boolean)->Unit,attempt:Int){
        if(!WakeSession.workerBusy){done(true);return}
        if(attempt>=25||!running.get()){done(false);return}
        Handler(Looper.getMainLooper()).postDelayed({awaitRelease(done,attempt+1)},80L)
    }
    fun resumeTurn():Boolean{
        if(OwnerVoiceRuntime.setupBusy())return false
        if(sessionMode!="background"||!valid())return false
        if(WakeSession.phase=="handoff"||WakeSession.phase=="greeting"||WakeSession.phase=="command"||WakeSession.phase=="reply"||WakeSession.phase=="starting"||WakeSession.phase=="wake")return true
        if(!paused.getAndSet(false))return true
        startDetector()
        return true
    }
    private fun bubbleTap(){
        if(!valid()||!overlayEnabled()||!bubble.visible()||WakeSession.visible)return
        when(WakeSession.phase){
            "handoff"->launchPending()
            "command","greeting"->{speech.cancel();localVoice.stop();resumeAfterCommand(300L)}
            "wake"->{tapRequested.set(true);setStatus("release","AIR · opening microphone")}
            "paused","suspended"->resumeTurn()
            else->{}
        }
    }
    private fun resumeAfterCommand(delay:Long){
        if(!valid())return
        paused.set(true)
        setStatus("paused","AIR · ready soon")
        main.postDelayed({
            if(valid()&&WakeSession.phase=="paused"&&!WakeSession.visible){
                paused.set(false);startDetector()
            }else if(valid()&&WakeSession.phase=="paused"){
                paused.set(false);startDetector()
            }
        },delay)
    }
    private fun fallback(text:String?,label:String){
        if(!valid())return
        speech.cancel();localVoice.stop();paused.set(true)
        val nonce=WakeSession.makeHandoff(sessionAccount,text)
        pendingNonce=nonce
        try{
            notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR is ready").setContentText(label).setAutoCancel(true).setContentIntent(openIntent(nonce)).build())
        }catch(_:Exception){}
        if(WakeSession.visible){
            setStatus("suspended","AIR · command in Health")
            WakeSession.event("AirWakeCommandReady",JSONObject().put("account",sessionAccount).put("nonce",nonce).toString())
            return
        }
        if(!overlayEnabled()||!bubble.visible()){
            // Locked screen or permission denied: leave only the explicit
            // notification handoff, and do not continue microphone capture.
            shutdown()
            return
        }
        setStatus("handoff","AIR · Open Health")
        main.postDelayed({
            if(valid()&&pendingNonce==nonce&&WakeSession.phase=="handoff"){
                pendingNonce=null;WakeSession.clearIfCurrent(nonce);notificationManager().cancel(4522)
                resumeAfterCommand(150L)
            }
        },20000L)
    }
    private fun launchPending(){
        val nonce=pendingNonce?:return
        // This function is called only on an explicit bubble tap, or after a
        // clearly directed Health command. Respect the OS overlay restriction.
        if(!valid()||!overlayEnabled()||!bubble.visible()||WakeSession.visible)return
        try{startActivity(openActivityIntent(nonce))}catch(_:Exception){setStatus("handoff","AIR · tap notification")}
    }
    private fun releaseTone(){try{listeningTone?.release()}catch(_:Exception){};listeningTone=null}
    private fun listeningCue(){
        releaseTone()
        try{
            val tone=ToneGenerator(AudioManager.STREAM_NOTIFICATION,40)
            listeningTone=tone
            tone.startTone(ToneGenerator.TONE_PROP_BEEP,75)
            main.postDelayed({if(listeningTone===tone)releaseTone()},180L)
        }catch(_:Exception){releaseTone()}
    }
    private fun commandTurn(){
        if(!valid())return
        if(WakeSession.visible){
            if(sessionMode=="background"){
                paused.set(true);setStatus("suspended","AIR · command in Health")
                WakeSession.event("AirWakeDetected",sessionAccount)
            }else{
                WakeSession.state("off");WakeSession.event("AirWakeDetected",sessionAccount);shutdown()
            }
            return
        }
        if(!overlayEnabled()||!bubble.visible()||!speech.available()){
            fallback(null,"Tap to speak in Health");return
        }
        paused.set(true)
        val locale=WakeSession.language(this,sessionAccount)
        val greeting=when(locale){"kn-IN"->"ನಾನು ಇಲ್ಲಿದ್ದೇನೆ.";"hi-IN"->"मैं यहाँ हूँ।";else->"I'm here."}
        setStatus("greeting","AIR · I’m here")
        // Speak before opening the command microphone, never recognize AIR's own voice.
        // On a slow/unavailable offline TTS engine the short timeout falls back to the cue.
        localVoice.speak(greeting,locale,1800L){
            if(!valid()||WakeSession.phase!="greeting")return@speak
            if(WakeSession.visible){commandTurn();return@speak}
            if(!overlayEnabled()||!bubble.visible()){fallback(null,"Tap to speak in Health");return@speak}
            captureCommand(locale)
        }
    }
    private fun captureCommand(locale:String){
        if(!valid())return
        setStatus("command","AIR · preparing offline speech")
        speech.listen(locale,{
            if(valid()){setStatus("command","AIR · Listening — speak now");listeningCue()}
        }){text,reason->
            if(!valid()||WakeSession.phase!="command")return@listen
            if(text.isNullOrBlank()){
                if(reason=="No command heard"&&overlayEnabled()&&!WakeSession.visible)resumeAfterCommand(500L)
                else {WakeSession.problem(reason?:"Offline speech unavailable");fallback(null,"Open Health to speak or type")}
                return@listen
            }
            val answer=airLocalClockAnswer(text)
            if(answer!=null&&!WakeSession.visible&&overlayEnabled()&&bubble.visible()){
                setStatus("reply",answer)
                localVoice.speak(answer){if(valid()&&WakeSession.phase=="reply")resumeAfterCommand(1600L)}
                return@listen
            }
            fallback(text,"Tap to continue in Health")
            if(airOpenHealthAction(text))launchPending()
        }
    }
    private fun listen(mode:String,account:String,epoch:Long,seq:Long){
        var kws:KeywordSpotter?=null
        var stream:OnlineStream?=null
        var heard=false
        var heardLabel=""
        var failure="Wake model could not load"
        var failed=false
        var temporaryBlocked=false
        try{
            val dir="air-kws"
            val model=OnlineModelConfig(transducer=OnlineTransducerModelConfig(encoder="$dir/encoder.onnx",decoder="$dir/decoder.onnx",joiner="$dir/joiner.onnx"),tokens="$dir/tokens.txt",modelType="zipformer2")
            // Default .25; experimental .20 only with explicit opt-in. Actual wake rates need phone testing.
            // Device false-positive and miss rates still need validation.
            val keywordsFile=if(WakeSession.bareWake(this,account))"$dir/keywords-bare.txt" else "$dir/keywords.txt"
            val engine=KeywordSpotter(assets,KeywordSpotterConfig(modelConfig=model,keywordsFile=keywordsFile,keywordsThreshold=if(WakeSession.sensitiveWake(this,account))0.20f else 0.25f,numTrailingBlanks=1))
            kws=engine
            val input=engine.createStream();stream=input
            failure="Android microphone unavailable or busy"
            val min=AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT)
            if(min<=0)throw IllegalStateException("Microphone unavailable")
            val rec=AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,maxOf(min*2,3200))
            recorder=rec
            if(rec.state!=AudioRecord.STATE_INITIALIZED)throw IllegalStateException("Microphone not initialized")
            if(!running.get()||paused.get()||seq!=detectorSeq||!WakeSession.matches(epoch,account,mode)||(mode=="in_app"&&!WakeSession.visible))return
            rec.startRecording()
            if(rec.recordingState!=AudioRecord.RECORDSTATE_RECORDING)throw IllegalStateException("Microphone not recording")
            main.post{if(valid()&&!paused.get()&&seq==detectorSeq)setStatus("wake","AIR · Hey AIR")}
            val buffer=ShortArray(800) // 50 ms: wake processing cadence, not a model accuracy guarantee
            var count=0
            var zeroReads=0
            val healthyStart=SystemClock.elapsedRealtime()
            var healthyReported=false
            try{
                while(running.get()&&!paused.get()&&!tapRequested.get()&&seq==detectorSeq&&WakeSession.matches(epoch,account,mode)&&(mode=="background"||WakeSession.visible)){
                    val n=rec.read(buffer,0,buffer.size)
                    if(n<0){if(running.get()&&!paused.get()&&!tapRequested.get()){temporaryBlocked=n==AudioRecord.ERROR_DEAD_OBJECT;throw IllegalStateException("Microphone read failed")};break}
                    if(n==0){if(++zeroReads>50){temporaryBlocked=true;throw IllegalStateException("Microphone produced no samples")};Thread.sleep(20L);continue}
                    zeroReads=0
                    if(++count%10==0&&Build.VERSION.SDK_INT>=29&&rec.activeRecordingConfiguration?.isClientSilenced==true){
                        temporaryBlocked=true;failure="Android silenced AIR because another app is using the microphone";throw IllegalStateException("Microphone silenced")
                    }
                    if(!healthyReported&&SystemClock.elapsedRealtime()-healthyStart>=10000L){healthyReported=true;main.post{if(valid()&&seq==detectorSeq)micRetryCount=0}}
                    val audio=FloatArray(n){buffer[it]/32768f}
                    try{input.acceptWaveform(audio,16000);while(engine.isReady(input)){engine.decode(input);val keyword=engine.getResult(input).keyword.trim().removePrefix("@").uppercase(java.util.Locale.ROOT).replace(' ','_');if(keyword in setOf("HEY_AIR","HELLO_AIR","HI_AIR","WAKE_UP_AIR","AIR_WAKE_UP")||(keyword in setOf("AIR","WAKE_UP")&&WakeSession.bareWake(this,account))){heardLabel=keyword;heard=true;break}}}
                    finally{audio.fill(0f);buffer.fill(0)}
                    if(heard){
                        main.post{if(valid()&&seq==detectorSeq&&!WakeSession.visible)setStatus("release","AIR · waking up")}
                        break
                    }
                }
            }finally{buffer.fill(0)}
        }catch(_:Throwable){failed=running.get()&&!paused.get()}
        finally{
            try{recorder?.stop()}catch(_:Exception){}
            try{recorder?.release()}catch(_:Exception){};recorder=null
            try{stream?.release()}catch(_:Exception){}
            try{kws?.release()}catch(_:Exception){}
            WakeSession.workerBusy=false
            val tapped=tapRequested.getAndSet(false)
            main.post{
                if(valid()&&!paused.get()&&seq==detectorSeq){
                    if(heard||tapped){
                        if(heard){WakeSession.lastWake=System.currentTimeMillis();WakeSession.lastWakeAccount=account;WakeSession.lastWakeLabel=heardLabel;WakeSession.event("AirWakeDiagnostic","detected")}
                        commandTurn()
                    }else if(failed){
                        WakeSession.problem(failure)
                        // Retry a briefly silenced/disconnected microphone from
                        // this existing consented FGS only, with visible status.
                        val delays=longArrayOf(2000L,5000L,10000L)
                        if(temporaryBlocked&&sessionMode=="background"&&micRetryCount<delays.size){
                            val delay=delays[micRetryCount++]
                            setStatus("retry","AIR · microphone busy, retrying")
                            main.postDelayed({if(valid()&&!paused.get()&&seq==detectorSeq&&WakeSession.phase=="retry")startDetector()},delay)
                            return@post
                        }
                        if(sessionMode=="background")try{
                            notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR wake paused").setContentText(failure).setAutoCancel(true).setContentIntent(openIntent()).build())
                        }catch(_:Exception){}
                        shutdown()
                    }else if(sessionMode=="in_app"&&!WakeSession.visible)shutdown()
                }
            }
        }
    }
    override fun onTaskRemoved(rootIntent:Intent?){if(WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))WakeSession.invalidateSession();shutdown();super.onTaskRemoved(rootIntent)}
    override fun onDestroy(){
        running.set(false);paused.set(true);tapRequested.set(false)
        main.removeCallbacksAndMessages(null)
        releaseTone()
        if(::speech.isInitialized)speech.cancel()
        if(::localVoice.isInitialized)localVoice.destroy()
        if(::bubble.isInitialized)bubble.hide()
        if(WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))WakeSession.invalidateSession()
        try{recorder?.stop()}catch(_:Exception){}
        stopForeground(true)
        if(WakeSession.service===this){WakeSession.service=null;WakeSession.serviceBusy=false}
        super.onDestroy()
    }
}
