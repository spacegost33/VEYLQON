package com.veylqon.air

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
import com.veylqon.ownervoice.OwnerVoiceBuildPolicy
import com.veylqon.ownervoice.OwnerVoiceRuntime
import com.veylqon.ownervoice.OwnerVoiceSession
import com.veylqon.ownervoice.OwnerVoiceResult
import java.util.concurrent.atomic.AtomicBoolean

// A volatile local lease is installed only after VEYLQON login/restore.
// No token is passed to the microphone service, and a guest cannot arm it.
internal object AirAccountGate {
    @Volatile private var key=""
    @Volatile private var deadline=0L
    fun validKey(value:String)=Regex("https://[a-zA-Z0-9.-]+(?::[0-9]+)?[|][A-Za-z0-9_-]{1,160}").matches(value)&&!value.endsWith("|local-device")
    @Synchronized fun account():String=key.takeIf{it.isNotEmpty()&&SystemClock.elapsedRealtime()<deadline}?:""
    fun allows(value:String)=value.isNotEmpty()&&value==account()
    @Synchronized fun set(value:String,remaining:Long){
        key=value;deadline=if(value.isEmpty())0L else SystemClock.elapsedRealtime()+remaining
    }
}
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
    private var verifiedHandoffOwner=false
    @Volatile var phase="off"
    @Volatile var issue=""
    @Volatile var lastWake=0L
    @Volatile var service:AirWakeService?=null
    fun event(name:String,value:String) {
        val c=emitter ?: return
        try { c.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,value) } catch (_: Exception) {}
    }
    fun state(value:String) { mode=value; if(value=="off")phase="off"; event("AirWakeState",value) }
    fun detail(value:String){phase=value;event("AirWakeDiagnostic",value)}
    fun problem(message:String){issue=message;event("AirWakeError",message)}
    private fun prefs(ctx:Context)=ctx.getSharedPreferences("air-wake-overlay-v1",Context.MODE_PRIVATE)
    fun overlay(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean(key,false)
    fun saveOverlay(ctx:Context,key:String,value:Boolean):Boolean {
        if(!validAccount(key))return false
        val ok=prefs(ctx).edit().putBoolean(key,value).commit()
        if(ok)event("AirWakeOverlayChanged",key)
        return ok
    }
    fun language(ctx:Context,key:String)=AirFixedVoiceProfile.LOCALE
    fun setLanguage(ctx:Context,key:String,locale:String)=validAccount(key)&&locale==AirFixedVoiceProfile.LOCALE&&prefs(ctx).edit().putString("language:$key",locale).commit()
    fun onlineSpeech(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean("online:$key",false)
    fun bareWake(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean("short-aliases-v2:$key",false)
    fun sensitiveWake(ctx:Context,key:String)=validAccount(key)&&prefs(ctx).getBoolean("sensitive:$key",false)
    fun saveSensitiveWake(ctx:Context,key:String,value:Boolean)=validAccount(key)&&prefs(ctx).edit().putBoolean("sensitive:$key",value).commit()
    fun savePolicy(ctx:Context,key:String,online:Boolean,bare:Boolean)=validAccount(key)&&prefs(ctx).edit().putBoolean("online:$key",online).putBoolean("short-aliases-v2:$key",bare).remove("voice:$key").commit()
    fun overlayGranted(ctx:Context)=Build.VERSION.SDK_INT>=26&&Settings.canDrawOverlays(ctx)
    fun notifications(ctx:Context)= (Build.VERSION.SDK_INT<33||ctx.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED) &&
        (Build.VERSION.SDK_INT<24||(ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).areNotificationsEnabled())
    fun assetsReady(ctx:Context)=try{arrayOf("encoder.onnx","decoder.onnx","joiner.onnx","tokens.txt","keywords.txt","keywords-bare.txt").all{f->ctx.assets.open("air-kws/$f").use{it.read()!=-1}}}catch(_:Exception){false}
    fun diagnostics(ctx:Context,key:String):WritableMap=Arguments.createMap().apply{
        putString("mode",preference(ctx,key));putString("phase",if(account==key)phase else "off")
        putBoolean("taskSurvival",taskSurvival(ctx,key))
        putString("issue",if(account==key)issue else "")
        putBoolean("ownerTest",OwnerVoiceBuildPolicy.EXPERIMENTAL)
        putBoolean("assets",assetsReady(ctx))
        putBoolean("microphone",ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED)
        putBoolean("notifications",notifications(ctx))
        putBoolean("overlay",overlay(ctx,key));putBoolean("overlayGranted",overlayGranted(ctx))
        putBoolean("offlineSpeech",AirWakeSpeech(ctx).available());putBoolean("platformSpeech",AirWakeSpeech(ctx).available(true));putBoolean("onlineSpeech",onlineSpeech(ctx,key));putBoolean("sensitiveWake",sensitiveWake(ctx,key));putBoolean("bareWake",bareWake(ctx,key));putString("voiceProfile",AirFixedVoiceProfile.ID);putString("neuralVoiceStatus",AirNeuralVoice.status())
        putBoolean("batteryExempt",Build.VERSION.SDK_INT<23||(ctx.getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(ctx.packageName))
        putDouble("lastWakeMs",if(account==key)lastWake.toDouble() else 0.0)
    }
    fun validAccount(key:String)=AirAccountGate.allows(key)
    fun validMode(mode:String)=mode=="off"||mode=="in_app"||mode=="background"
    fun preference(ctx:Context,key:String):String {
        if(!validAccount(key))return "off"
        return ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).getString(key,"off")?.takeIf{validMode(it)}?:"off"
    }
    // Existing background grants preceded this consent. They retain the
    // former stop-on-task-removal behavior until the user re-selects
    // Background wake and accepts the updated, explicit disclosure.
    fun taskSurvival(ctx:Context,key:String)=preference(ctx,key)=="background"&&ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).getBoolean("keep-after-task-v1:$key",false)
    fun save(ctx:Context,key:String,mode:String,allowTaskSurvival:Boolean=false):Boolean {
        if(!validAccount(key)||!validMode(mode))return false
        val ok=ctx.getSharedPreferences("air-wake-consent-v1",Context.MODE_PRIVATE).edit().putString(key,mode).putBoolean("keep-after-task-v1:$key",mode=="background"&&allowTaskSurvival).commit()
        if(ok)event("AirWakePreferenceChanged",key)
        return ok
    }
    @Synchronized fun invalidateSession(){
        generation++
        account=""
        clearHandoff()
        state("off")
    }
    @Synchronized fun clearHandoff(){nonce="";nonceAccount="";nonceExpiry=0L;transcript=null;verifiedHandoffOwner=false}
    @Synchronized fun clearIfCurrent(value:String){if(value==nonce)clearHandoff()}
    @Synchronized fun makeHandoff(key:String,text:String?=null,verifiedOwner:Boolean=false):String {
        clearHandoff()
        nonce=java.util.UUID.randomUUID().toString()
        nonceAccount=key;transcript=text?.trim()?.take(1200)?.takeIf{it.isNotEmpty()}
        verifiedHandoffOwner=transcript!=null&&verifiedOwner
        nonceExpiry=SystemClock.elapsedRealtime()+120000L
        val value=nonce
        Handler(Looper.getMainLooper()).postDelayed({clearIfCurrent(value)},120000L)
        return value
    }
    @Synchronized fun consume(ctx:Context,key:String,supplied:String):WritableMap? {
        if((ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked||nonce.isEmpty()||key!=nonceAccount||supplied!=nonce||SystemClock.elapsedRealtime()>=nonceExpiry||preference(ctx,key)=="off"||!visible)return null
        val result=Arguments.createMap()
        if(transcript==null)result.putNull("transcript") else result.putString("transcript",transcript)
        result.putBoolean("verifiedOwner",verifiedHandoffOwner)
        clearHandoff()
        return result
    }
    @Synchronized fun matches(epoch:Long,key:String,expected:String):Boolean =
        generation==epoch&&account==key&&mode==expected&&AirAccountGate.allows(key)
    // Clean up a stopped service's stale phase/nonce even after its account
    // lease expires. Never invalidate a newer service generation.
    @Synchronized fun invalidateIfOwner(epoch:Long,key:String,expected:String){
        if(generation==epoch&&account==key&&mode==expected)invalidateSession()
    }
}

// Notification listener may only ask the already-running microphone service
// to speak a fixed, app-name-only cue. Never start a wake service here.
internal fun announceAirNotification(account:String,pkg:String){
    WakeSession.service?.announceNotification(account,pkg)
}

class AirWakeModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    private val replyVoice=AirWakeLocalVoice(ctx)
    private val ui=Handler(Looper.getMainLooper())
    private var expiryTask:Runnable?=null
    @ReactMethod fun setAuthenticatedAccount(account:String,expiresAt:Double,promise:Promise){ui.post{
        val remaining=expiresAt.toLong()-System.currentTimeMillis()
        if(account.isNotEmpty()&&(!AirAccountGate.validKey(account)||!expiresAt.isFinite()||remaining<=0||remaining>7L*86400000L+60000L)){
            promise.reject("SESSION","Sign in again to enable AIR.");return@post
        }
        expiryTask?.let{ui.removeCallbacks(it)};expiryTask=null
        replyVoice.cancel();stopService()
        AirAccountGate.set(account,remaining)
        if(account.isEmpty())replyVoice.destroy()
        if(account.isNotEmpty()){
            // Warm local synthesis at sign-in rather than on the first answer.
            replyVoice.prepare()
            val task=Runnable{AirAccountGate.set("",0);replyVoice.destroy();stopService()}
            expiryTask=task;ui.postDelayed(task,remaining)
        }
        promise.resolve(true)
    }}
    @ReactMethod fun setRecognitionPolicy(account:String,online:Boolean,bare:Boolean,voice:String,promise:Promise){
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open AIR to change speech settings");return}
        // The legacy voice argument is deliberately ignored: AIR has one fixed profile.
        val saved=WakeSession.savePolicy(ctx,account,online,bare)
        if(saved)ui.post{WakeSession.service?.policyChanged(account)}
        promise.resolve(saved)
    }
    @ReactMethod fun setSensitiveWake(account:String,value:Boolean,promise:Promise){
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open AIR to change wake sensitivity");return}
        val saved=WakeSession.saveSensitiveWake(ctx,account,value)
        if(saved)ui.post{WakeSession.service?.policyChanged(account)}
        promise.resolve(saved)
    }
    @ReactMethod fun speakReply(account:String,text:String,locale:String,promise:Promise){
        ui.post{
            if(!WakeSession.visible||!WakeSession.validAccount(account)||(ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked){promise.resolve(false);return@post}
            replyVoice.speak(text.take(1800),locale,AirFixedVoiceProfile.MAX_UTTERANCE_MS){promise.resolve(it)}
        }
    }
    @ReactMethod fun stopReply(promise:Promise){ui.post{replyVoice.cancel();promise.resolve(true)}}
    @ReactMethod fun requestTurn(account:String,promise:Promise){ui.post{
        val service=WakeSession.service
        promise.resolve(WakeSession.visible&&service!=null&&WakeSession.account==account&&service.manualTurn())
    }}
    @ReactMethod fun openHealthReview(review:String,promise:Promise)=openHealthReviewForAccount(AirAccountGate.account(),review,promise)
    @ReactMethod fun openHealthReviewForAccount(account:String,review:String,promise:Promise){ui.post{
        if(!AirAccountGate.allows(account)||!AirPhoneConsent.controlAllowed(ctx)||!WakeSession.visible||ctx.currentActivity==null||(ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager).isKeyguardLocked||review !in setOf("","run.start","run.pause","run.resume","run.finish","walk.start","walk.pause","walk.resume","walk.finish","cycle.start","cycle.pause","cycle.resume","cycle.finish","hike.start","hike.pause","hike.resume","hike.finish")){promise.reject("ACTION","Open AIR to review this Health request");return@post}
        val url=if(review.isEmpty())"novahealth://air" else "novahealth://air?review=$review"
        try{ctx.currentActivity!!.startActivity(Intent(Intent.ACTION_VIEW,Uri.parse(url)).setPackage("com.novax.health"));promise.resolve(true)}
        catch(_:Exception){promise.reject("HEALTH","Install or update VEYLQON Health first")}
    }}
    init { WakeSession.emitter=ctx;ctx.addLifecycleEventListener(this);WakeSession.visible=ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED }
    override fun getName()="AirWake"
    @ReactMethod fun addListener(eventName:String) {}
    @ReactMethod fun removeListeners(count:Double) {}
    @ReactMethod fun status(promise:Promise) { promise.resolve(WakeSession.mode) }
    @ReactMethod fun preference(account:String,promise:Promise) { promise.resolve(WakeSession.preference(ctx,account)) }
    @ReactMethod fun consumeHandoff(account:String,nonce:String,promise:Promise) {
        val value=if(AirAccountGate.allows(account))WakeSession.consume(ctx,account,nonce) else null
        if(value!=null)ui.post{WakeSession.service?.handoffConsumed(nonce)}
        promise.resolve(value)
    }
    private fun microphoneGranted()=ctx.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED
    private fun notificationGranted()=WakeSession.notifications(ctx)
    @ReactMethod fun diagnostics(account:String,promise:Promise){Handler(Looper.getMainLooper()).post{promise.resolve(WakeSession.diagnostics(ctx,account))}}
    @ReactMethod fun setSpeechLanguage(account:String,language:String,promise:Promise){
        val locale=if(language=="en")AirFixedVoiceProfile.LOCALE else language
        promise.resolve(WakeSession.setLanguage(ctx,account,locale))
    }
    @ReactMethod fun openOverlaySettings(promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val activity=ctx.currentActivity
            if(!WakeSession.visible||activity==null||Build.VERSION.SDK_INT<26){promise.reject("VISIBLE","Open AIR to manage floating AIR");return@post}
            try{activity.startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+ctx.packageName)));promise.resolve(true)}
            catch(_:Exception){promise.reject("SETTINGS","Open Android settings > Special app access > Display over other apps")}
        }
    }
    @ReactMethod fun setOverlayPreference(account:String,value:Boolean,promise:Promise){
        if(!WakeSession.validAccount(account)||value&&(!WakeSession.visible||ctx.currentActivity==null||!WakeSession.overlayGranted(ctx)||WakeSession.preference(ctx,account)!="background"||!microphoneGranted()||!notificationGranted())){
            promise.reject("PERMISSION","Enable background wake, then grant display over other apps from AIR");return
        }
        if(WakeSession.saveOverlay(ctx,account,value)){
            Handler(Looper.getMainLooper()).post{WakeSession.service?.overlayChanged(account)}
            promise.resolve(true)
        }else promise.reject("SAVE","Could not save floating AIR setting")
    }
    @ReactMethod fun suspendWake(account:String,promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val s=WakeSession.service
            if(s!=null&&WakeSession.mode!="off"&&WakeSession.account==account){s.suspendTurn{promise.resolve(it)}}
            else {stopService();awaitMicRelease(promise,0)}
        }
    }
    private fun awaitMicRelease(promise:Promise,attempt:Int){
        if(!WakeSession.workerBusy){promise.resolve(true);return}
        if(attempt>=25){promise.resolve(false);return}
        Handler(Looper.getMainLooper()).postDelayed({awaitMicRelease(promise,attempt+1)},80L)
    }
    // Only a native-consumed wake transcript may preserve a conversation;
    // typed input and settings use suspendWake, which always closes it.
    @ReactMethod fun holdVoiceTurn(account:String,promise:Promise){ui.post{
        val service=WakeSession.service
        if(!WakeSession.visible||service==null||WakeSession.account!=account){promise.resolve(false);return@post}
        service.suspendTurn(true){promise.resolve(it)}
    }}
    @ReactMethod fun sleepConversation(account:String,promise:Promise){ui.post{
        val service=WakeSession.service
        if(service!=null&&WakeSession.account==account)service.sleepConversation()
        promise.resolve(true)
    }}
    @ReactMethod fun completeVoiceTurn(account:String,keepListening:Boolean,promise:Promise){ui.post{
        val service=WakeSession.service
        promise.resolve(service!=null&&WakeSession.account==account&&service.completeVoiceTurn(keepListening))
    }}
    @ReactMethod fun resumeWake(account:String,promise:Promise){
        Handler(Looper.getMainLooper()).post{
            val s=WakeSession.service
            promise.resolve(s!=null&&WakeSession.account==account&&WakeSession.mode!="off"&&s.resumeTurn())
        }
    }
    @ReactMethod fun setPreference(account:String,mode:String,promise:Promise) {
        if(!WakeSession.validAccount(account)||!WakeSession.validMode(mode)){promise.reject("MODE","Invalid preference");return}
        if(mode!="off"&&(!WakeSession.visible||ctx.currentActivity==null||!microphoneGranted()||!notificationGranted())){
            promise.reject("PERMISSION","Open AIR and grant microphone and notification permissions first");return
        }
        synchronized(WakeSession){
            if(WakeSession.account==account&&WakeSession.mode!=mode)stopService()
            if(mode=="off"){
                if(!OwnerVoiceRuntime.setCommandMode(ctx,account,false))WakeSession.problem("Command Mode could not be disarmed. Wake is disabled.")
                if(WakeSession.mode=="off")WakeSession.invalidateSession()
            }
            if(mode!="background")WakeSession.saveOverlay(ctx,account,false)
            if(WakeSession.save(ctx,account,mode,allowTaskSurvival=mode=="background"))promise.resolve(true) else promise.reject("SAVE","Could not save wake preference")
        }
    }
    @ReactMethod fun start(account:String,mode:String,promise:Promise) {
        if(!AirAccountGate.allows(account)){promise.reject("SESSION","Sign in to AIR first");return}
        if(mode!="in_app"&&mode!="background"){promise.reject("MODE","Invalid wake mode");return}
        if(!WakeSession.visible||ctx.currentActivity==null){promise.reject("VISIBLE","Open AIR to enable AIR wake");return}
        if(!microphoneGranted()){promise.reject("MIC","Allow microphone first");return}
        if(!notificationGranted()){promise.reject("NOTICE","Allow notifications so microphone activity is always visible");return}
        if(!WakeSession.assetsReady(ctx)){promise.reject("ASSETS","Wake model files are missing from this APK");return}
        synchronized(WakeSession){
            if(WakeSession.preference(ctx,account)!=mode){promise.reject("CONSENT","Wake preference is not enabled for this account");return}
            if(WakeSession.mode==mode&&WakeSession.account==account){promise.resolve(true);return}
            if(WakeSession.serviceBusy||WakeSession.workerBusy||WakeSession.mode!="off"){promise.reject("BUSY","The previous microphone session is stopping");return}
            try {
                WakeSession.generation++
                WakeSession.account=account;WakeSession.issue="";WakeSession.lastWake=0L;WakeSession.detail("starting")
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
    override fun onHostResume(){if(WakeSession.emitter===ctx){WakeSession.visible=true;ui.post{if(WakeSession.emitter===ctx)WakeSession.service?.visibilityChanged()}}}
    override fun onHostPause(){replyVoice.cancel();if(WakeSession.emitter===ctx){WakeSession.visible=false;if(WakeSession.mode=="in_app")stopService() else ui.post{WakeSession.service?.visibilityChanged()}}}
    override fun onHostDestroy(){if(WakeSession.emitter===ctx){WakeSession.visible=false;if(WakeSession.mode!="background")stopService() else ui.post{WakeSession.service?.visibilityChanged()}}}
    override fun invalidate(){
        expiryTask?.let{ui.removeCallbacks(it)};expiryTask=null
        ctx.removeLifecycleEventListener(this)
        // The native foreground service has its own volatile account lease,
        // mic/notice checks and expiry ticker. Destroying React UI must not
        // revoke an explicitly retained, still-valid background service.
        ui.post{
            replyVoice.destroy()
            if(WakeSession.emitter===ctx){
                WakeSession.visible=false;WakeSession.emitter=null
                if(WakeSession.service?.retainAfterUiRemoval()!=true){
                    AirAccountGate.set("",0);stopService()
                }
            }
        }
        super.invalidate()
    }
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
    private var announcedPackage:String?=null
    private val conversation=AirConversationWindow()
    private var pendingAlarm:AirPhoneGrammar.PendingAlarm?=null
    private var handedVoice=false
    private var handoffConsumption=0L
    private var wasVisible=false
    private var micRetryCount=0
    private var statusLabel="AIR"
    private var hiddenResumeScheduled=false
    private var healthForeground=false
    private var receiverRegistered=false
    private val healthLifecycle=object:BroadcastReceiver(){
        override fun onReceive(context:Context,intent:Intent){
            if(intent.action!="com.veylqon.air.HEALTH_ACTIVE")return
            healthForeground=intent.getBooleanExtra("active",false)&&!WakeSession.visible
            if(!valid())return
            if(healthForeground){
                suspendTurn{if(valid()&&healthForeground)setStatus("health","AIR · Health microphone active")}
            }else if(WakeSession.phase=="health")resumeTurn()
        }
    }
    private lateinit var bubble:AirWakeOverlay
    private lateinit var speech:AirWakeSpeech
    private var ownerCapture:OwnerVoiceSession?=null
    private fun cancelCommandCapture(){
        if(::speech.isInitialized)speech.cancel()
        ownerCapture?.cancel();ownerCapture=null
    }
    private fun ownerRequired():Boolean=OwnerVoiceBuildPolicy.EXPERIMENTAL||try{OwnerVoiceRuntime.enabled(this,sessionAccount)}catch(_:Exception){true}
    private lateinit var localVoice:AirWakeLocalVoice
    private var listeningTone:ToneGenerator?=null
    private val ticker=object:Runnable{
        override fun run(){
            if(!valid()){shutdown();return}
            visibilityChanged()
            if(WakeSession.phase=="notification"&&announcedPackage?.let{!AirNotificationConsent.mayAnnounce(this@AirWakeService,sessionAccount,it)}!=false){
                announcedPackage=null;localVoice.stop();resumeAfterCommand(300L)
            }
            if(!unlocked()){
                conversation.close();pendingAlarm=null;handedVoice=false
                if(pendingNonce!=null&&WakeSession.phase in setOf("handoff","suspended")){
                    WakeSession.clearHandoff()
                    pendingNonce=null;notificationManager().cancel(4522)
                    if(WakeSession.phase=="handoff")resumeAfterCommand(300L)
                }
            }
            if(WakeSession.phase in setOf("command","greeting","reply","followup")&&!hearingAllowed()){
                cancelCommandCapture();localVoice.stop();releaseTone();resumeAfterCommand(300L)
            }
            // An expired JS reply may still be speaking. Expire its session,
            // but do not reopen the microphone until JS completes or stops.
            if(conversation.expired(SystemClock.elapsedRealtime())){
                conversation.close();pendingAlarm=null
                if(WakeSession.phase in setOf("command","greeting","reply","followup")){
                    cancelCommandCapture();localVoice.stop();resumeAfterCommand(300L)
                }
            }
            if(valid())main.postDelayed(this,650L)
        }
    }
    override fun onBind(intent:Intent?)=null
    override fun onCreate(){
        super.onCreate();WakeSession.serviceBusy=true;WakeSession.service=this
        bubble=AirWakeOverlay(this,{bubbleTap()},{dismissHud()})
        speech=AirWakeSpeech(this);localVoice=AirWakeLocalVoice(this);localVoice.prepare()
        try{
            val filter=IntentFilter("com.veylqon.air.HEALTH_ACTIVE")
            val permission="com.veylqon.air.permission.HEALTH_MIC"
            if(Build.VERSION.SDK_INT>=33)registerReceiver(healthLifecycle,filter,permission,main,Context.RECEIVER_EXPORTED)
            else registerReceiver(healthLifecycle,filter,permission,main)
            receiverRegistered=true
        }catch(_:Exception){}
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
        val url=if(nonce==null)"veylqonair://air" else "veylqonair://air?wake=$nonce"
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
    private fun overlayEnabled():Boolean=sessionMode=="background"&&WakeSession.overlay(this,sessionAccount)&&WakeSession.overlayGranted(this)&&unlocked()
    fun visibilityChanged(){
        if(!::bubble.isInitialized)return
        // When AIR is left during a foreground turn, discard follow-up
        // permission. A new explicit wake is needed outside AIR.
        val departed=wasVisible&&!WakeSession.visible
        wasVisible=WakeSession.visible
        if(departed){conversation.close();pendingAlarm=null;handedVoice=false
            if(WakeSession.phase in setOf("command","greeting","reply","followup")){
                cancelCommandCapture();localVoice.stop();resumeAfterCommand(300L)
            }
        }
        if(WakeSession.visible&&healthForeground){healthForeground=false;if(WakeSession.phase=="health")resumeTurn()}
        if(WakeSession.visible&&WakeSession.phase=="handoff"&&pendingNonce!=null){
            val nonce=pendingNonce!!
            setStatus("suspended","AIR · command in AIR")
            WakeSession.event("AirWakeCommandReady",JSONObject().put("account",sessionAccount).put("nonce",nonce).toString())
            // Deep link also carries nonce; only first consumer can use it.
            return
        }
        if(valid()&&overlayEnabled()&&!WakeSession.visible&&AirConversationWindow.showHud(WakeSession.phase))bubble.show(statusLabel,WakeSession.phase) else bubble.hide()
        // Health cancels its own microphone turn when it loses visibility.
        // Resume the existing foreground service even if React timers are
        // suspended, never use this path to start a new microphone service.
        if(valid()&&sessionMode=="background"&&!WakeSession.visible&&WakeSession.phase=="suspended"&&pendingNonce==null&&!hiddenResumeScheduled&&!healthForeground&&!OwnerVoiceRuntime.setupBusy()){
            hiddenResumeScheduled=true
            main.postDelayed({
                hiddenResumeScheduled=false
                if(valid()&&!WakeSession.visible&&WakeSession.phase=="suspended"&&pendingNonce==null&&!OwnerVoiceRuntime.setupBusy())resumeTurn()
            },1500L)
        }
    }
    fun handoffConsumed(nonce:String){
        if(pendingNonce==nonce){
            pendingNonce=null;handedVoice=conversation.active(SystemClock.elapsedRealtime());notificationManager().cancel(4522)
            // If JS consumed a nonce just as its UI became busy, no reply
            // turn may begin. Don't leave the microphone suspended forever.
            val consumption=++handoffConsumption
            if(handedVoice)main.postDelayed({
                if(valid()&&handoffConsumption==consumption&&handedVoice&&pendingNonce==null&&WakeSession.phase=="suspended"){
                    resumeAfterCommand(300L)
                }
            },5000L)
        }
    }
    fun policyChanged(account:String){
        if(account!=sessionAccount||!valid())return
        conversation.close();pendingAlarm=null;handedVoice=false
        if(WakeSession.phase in setOf("command","greeting","reply","followup")){
            cancelCommandCapture();localVoice.stop();resumeAfterCommand(300L)
        } else if(WakeSession.phase in setOf("wake","starting","release","retry")){
            // Reload the opted-in keyword file. Short aliases may
            // match a longer wake phrase before it finishes; both only wake.
            paused.set(true);tapRequested.set(false);detectorSeq++
            try{recorder?.stop()}catch(_:Exception){}
            resumeAfterCommand(300L)
        }
    }
    fun overlayChanged(account:String){
        if(account!=sessionAccount)return
        if(!WakeSession.overlay(this,sessionAccount)){conversation.close();pendingAlarm=null;handedVoice=false}
        visibilityChanged()
        if(WakeSession.phase in setOf("command","greeting","reply","followup")&&!WakeSession.overlay(this,sessionAccount)){
            cancelCommandCapture();localVoice.stop();releaseTone();resumeAfterCommand(300L)
        }
    }
    private fun shutdown(){
        running.set(false);paused.set(true);tapRequested.set(false)
        main.removeCallbacksAndMessages(null)
        releaseTone()
        cancelCommandCapture()
        if(::localVoice.isInitialized)localVoice.destroy()
        if(::bubble.isInitialized)bubble.hide()
        try{recorder?.stop()}catch(_:Exception){}
        WakeSession.invalidateIfOwner(sessionGeneration,sessionAccount,sessionMode)
        stopSelf()
    }
    private fun turnOff(){
        if(!running.get()||!WakeSession.matches(sessionGeneration,sessionAccount,sessionMode))return
        WakeSession.invalidateSession()
        if(!OwnerVoiceRuntime.setCommandMode(this,sessionAccount,false))WakeSession.problem("Command Mode could not be disarmed. Wake is disabled.")
        if(!WakeSession.save(this,sessionAccount,"off"))WakeSession.problem("Wake stopped, but the preference could not be saved. Turn it off in AIR settings.")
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
        if(mode!="in_app"&&mode!="background"){stopSelf();return START_NOT_STICKY}
        // New microphone FGS must be initiated from visible AIR.
        if(!WakeSession.visible||!WakeSession.matches(epoch,account,mode)||WakeSession.preference(this,account)!=mode||!micGranted()||!WakeSession.notifications(this)){
            if(WakeSession.matches(epoch,account,mode))WakeSession.invalidateSession()
            stopSelf();return START_NOT_STICKY
        }
        if(!running.compareAndSet(false,true))return START_NOT_STICKY
        sessionAccount=account;sessionMode=mode;sessionGeneration=epoch;pendingAlarm=null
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
        if(healthForeground&&!WakeSession.visible)return
        if(!valid()||paused.get()||sessionMode=="in_app"&&!WakeSession.visible)return
        if(WakeSession.workerBusy||OwnerVoiceRuntime.captureBusy()){
            val waitingSeq=detectorSeq
            if(WakeSession.workerBusy&&WakeSession.phase=="wake")return
            if(retry<20)main.postDelayed({if(valid()&&!paused.get()&&waitingSeq==detectorSeq)startDetector(retry+1)},150L) else {
                val delay=AirConversationWindow.microphoneRetryDelay(micRetryCount)
                if(delay!=null){
                    micRetryCount++
                    setStatus("retry","AIR · microphone still settling")
                    main.postDelayed({if(valid()&&!paused.get()&&waitingSeq==detectorSeq&&WakeSession.phase=="retry")startDetector()},delay)
                }else {
                    WakeSession.problem("Previous microphone did not release. Open AIR to restart wake.")
                    shutdown()
                }
            }
            return
        }
        tapRequested.set(false)
        WakeSession.workerBusy=true;WakeSession.issue=""
        setStatus("starting","AIR · starting wake engine")
        val seq=++detectorSeq
        Thread({listen(sessionMode,sessionAccount,sessionGeneration,seq)},"AIR keyword detector").start()
    }
    // Keep the user-started microphone FGS alive while AIR's own command
    // recorder is in use, but release the mic before resolving the handoff.
    fun suspendTurn(keepConversation:Boolean=false,done:(Boolean)->Unit){
        if(!valid()){done(false);return}
        if(!keepConversation||!handedVoice){conversation.close();pendingAlarm=null}
        handedVoice=false
        paused.set(true);tapRequested.set(false);detectorSeq++
        cancelCommandCapture();localVoice.stop();releaseTone()
        pendingNonce?.let{WakeSession.clearIfCurrent(it)};pendingNonce=null
        setStatus("suspended","AIR · command in AIR")
        try{recorder?.stop()}catch(_:Exception){}
        awaitRelease(done,0)
    }
    fun sleepConversation(){
        conversation.close();pendingAlarm=null;handedVoice=false
        if(WakeSession.phase in setOf("command","greeting","followup","reply","notification")){
            cancelCommandCapture();localVoice.stop();releaseTone();resumeAfterCommand(300L)
        }
    }
    fun completeVoiceTurn(keepListening:Boolean):Boolean{
        if(!valid()||WakeSession.phase!="suspended")return false
        if(keepListening&&WakeSession.visible&&conversation.canListen(SystemClock.elapsedRealtime())){
            conversation.recordTurn(SystemClock.elapsedRealtime())
            followupAfterReply()
        }else resumeAfterCommand(300L)
        return true
    }
    private fun awaitRelease(done:(Boolean)->Unit,attempt:Int){
        if(!WakeSession.workerBusy){done(true);return}
        if(attempt>=25||!running.get()){done(false);return}
        Handler(Looper.getMainLooper()).postDelayed({awaitRelease(done,attempt+1)},80L)
    }
    internal fun announceNotification(account:String,pkg:String){
        main.post{
            // No interruption of a conversation or a simultaneous command.
            if(account!=sessionAccount||!valid()||WakeSession.phase!="wake"||healthForeground||
                OwnerVoiceRuntime.setupBusy()||!AirNotificationConsent.mayAnnounce(this,account,pkg))return@post
            val app=AirNotificationPolicy.apps[pkg]?:return@post
            // Stop KWS before speaking so AIR cannot wake or execute its own audio.
            announcedPackage=pkg;paused.set(true);tapRequested.set(false);detectorSeq++
            conversation.close();pendingAlarm=null;handedVoice=false
            setStatus("notification","AIR · Notification announcement")
            try{recorder?.stop()}catch(_:Exception){}
            awaitRelease({released->
                if(!valid()||WakeSession.phase!="notification")return@awaitRelease
                if(!released||!AirNotificationConsent.mayAnnounce(this,account,pkg)){
                    announcedPackage=null;resumeAfterCommand(300L);return@awaitRelease
                }
                val locale=WakeSession.language(this,account)
                val phrase="Sir, you have a notification from $app."
                localVoice.speak(phrase,locale,8000L){
                    announcedPackage=null
                    if(valid()&&WakeSession.phase=="notification")resumeAfterCommand(300L)
                }
            },0)
        }
    }
    fun manualTurn():Boolean{
        if(!valid()||!WakeSession.visible||WakeSession.phase!="wake")return false
        tapRequested.set(true);setStatus("release","AIR · preparing microphone")
        return true
    }
    fun resumeTurn():Boolean{
        if(OwnerVoiceRuntime.setupBusy())return false
        if(!valid()||sessionMode=="in_app"&&!WakeSession.visible||healthForeground&&!WakeSession.visible)return false
        if(WakeSession.phase=="handoff"||WakeSession.phase=="greeting"||WakeSession.phase=="command"||WakeSession.phase=="reply"||WakeSession.phase=="starting"||WakeSession.phase=="wake"||WakeSession.phase=="followup")return true
        if(!paused.getAndSet(false))return true
        pendingNonce?.let{WakeSession.clearIfCurrent(it)};pendingNonce=null
        notificationManager().cancel(4522)
        startDetector()
        return true
    }
    private fun dismissHud(){
        if(!valid()||!AirConversationWindow.showHud(WakeSession.phase))return
        cancelCommandCapture();localVoice.stop();releaseTone()
        pendingNonce?.let{WakeSession.clearIfCurrent(it)};pendingNonce=null
        notificationManager().cancel(4522)
        resumeAfterCommand(150L)
    }
    private fun bubbleTap(){
        if(!valid()||!overlayEnabled()||!bubble.visible()||WakeSession.visible)return
        when(WakeSession.phase){
            "handoff"->launchPending()
            "command","greeting","reply","followup"->{cancelCommandCapture();localVoice.stop();resumeAfterCommand(300L)}
            "wake"->{tapRequested.set(true);setStatus("release","AIR · opening microphone")}
            "paused","suspended"->resumeTurn()
            else->{}
        }
    }
    private fun resumeAfterCommand(delay:Long){
        conversation.close();pendingAlarm=null;handedVoice=false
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
    private fun fallback(text:String?,label:String,verifiedOwner:Boolean=false){
        if(!valid())return
        cancelCommandCapture();localVoice.stop();paused.set(true)
        val safeText=text?.takeIf{hearingAllowed()}
        if(safeText.isNullOrBlank()){conversation.close();pendingAlarm=null}
        val nonce=WakeSession.makeHandoff(sessionAccount,safeText,verifiedOwner)
        pendingNonce=nonce
        if(WakeSession.visible){
            setStatus("suspended","AIR · command in AIR")
            WakeSession.event("AirWakeCommandReady",JSONObject().put("account",sessionAccount).put("nonce",nonce).toString())
            main.postDelayed({
                if(valid()&&pendingNonce==nonce&&WakeSession.phase=="suspended"){
                    pendingNonce=null;WakeSession.clearIfCurrent(nonce);resumeAfterCommand(150L)
                }
            },20000L)
            return
        }
        try{
            notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR is ready").setContentText(label).setAutoCancel(true).setContentIntent(openIntent(nonce)).build())
        }catch(_:Exception){}
        if(!overlayEnabled()||!bubble.visible()){
            // Locked screen or permission denied: leave only the explicit
            // notification handoff, and do not continue microphone capture.
            setStatus("handoff","AIR · Open notification to continue")
        }else setStatus("handoff","AIR · Open AIR")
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
    private fun hearingAllowed()=valid()&&unlocked()&&!healthForeground&&(WakeSession.visible||(overlayEnabled()&&bubble.visible()))
    // WindowManager attaches a newly revealed overlay asynchronously.
    // Never open command speech until its visible indicator exists.
    private fun revealThenCommand(seq:Long,attempt:Int=0){
        if(!valid()||paused.get()||seq!=detectorSeq||WakeSession.phase!="release")return
        if(WakeSession.visible||!overlayEnabled()||bubble.visible()||attempt>=16){commandTurn();return}
        main.postDelayed({revealThenCommand(seq,attempt+1)},25L)
    }
    private fun commandTurn(){
        if(!valid())return
        if(!hearingAllowed()){fallback(null,"Open AIR to continue");return}
        if(!ownerRequired()&&!speech.available(WakeSession.onlineSpeech(this,sessionAccount))){
            val reason="Speech engine unavailable. Download offline Android speech data or enable Android speech service in AIR settings."
            WakeSession.problem(reason)
            paused.set(true);setStatus("greeting","AIR · Speech unavailable")
            localVoice.speak("Sir, please open AIR speech settings.","en-IN",7000L){
                if(valid()&&WakeSession.phase=="greeting"){fallback(null,"Open AIR speech settings");if(!WakeSession.visible&&overlayEnabled()&&bubble.visible())launchPending()}
            }
            return
        }
        paused.set(true)
        val locale=WakeSession.language(this,sessionAccount)
        conversation.open(SystemClock.elapsedRealtime())
        val greeting=if(ownerRequired())"Listening." else "Ready, sir."
        setStatus("greeting","AIR · Listening soon")
        // Fixed neural playback must release before opening the microphone.
        // Bound the cached acknowledgment so a slow voice worker cannot
        // keep command capture waiting. The HUD reports ready only from ASR.
        localVoice.speak(greeting,locale,if(ownerRequired())2200L else 1400L){spoken->
            if(!valid()||WakeSession.phase!="greeting")return@speak
            if(!hearingAllowed()){fallback(null,"Open AIR to continue");return@speak}
            if(!spoken){setStatus("greeting","AIR · Fixed voice unavailable — listening cue");listeningCue()}
            main.postDelayed({
                if(valid()&&WakeSession.phase=="greeting"){
                    if(hearingAllowed())captureCommand(locale) else resumeAfterCommand(300L)
                }
            },if(spoken)150L else 180L)
        }
    }
    private fun followupAfterReply(){
        if(!conversation.canListen(SystemClock.elapsedRealtime())||!hearingAllowed()){
            resumeAfterCommand(300L);return
        }
        // TTS onDone/stop fires first. A short gap avoids tail audio pickup.
        setStatus("followup","AIR · Listening for your next question")
        main.postDelayed({
            if(valid()&&WakeSession.phase=="followup"){
                if(hearingAllowed()&&conversation.canListen(SystemClock.elapsedRealtime()))captureCommand(WakeSession.language(this,sessionAccount))
                else resumeAfterCommand(300L)
            }
        },300L)
    }
    private fun retryCapture(locale:String,label:String,delay:Long){
        setStatus("followup",label)
        main.postDelayed({
            if(valid()&&WakeSession.phase=="followup"){
                if(hearingAllowed()&&conversation.canListen(SystemClock.elapsedRealtime()))captureCommand(locale)
                else resumeAfterCommand(300L)
            }
        },delay)
    }
    private fun ownerRejection(reason:String,locale:String){
        conversation.close();pendingAlarm=null
        setStatus("reply","AIR · Voice not verified")
        WakeSession.problem(reason)
        localVoice.speak(reason,locale,10000L){
            if(valid()&&WakeSession.phase=="reply")resumeAfterCommand(400L)
        }
    }
    private fun captureCommand(locale:String){
        if(!valid()||!hearingAllowed()||!conversation.canListen(SystemClock.elapsedRealtime())){resumeAfterCommand(300L);return}
        if(ownerRequired()){
            val account=sessionAccount
            if(OwnerVoiceBuildPolicy.EXPERIMENTAL&&(account.endsWith("|local-device")||!try{OwnerVoiceRuntime.enabled(this,account)}catch(_:Exception){false})){
                ownerRejection("Connect your account and enable your enrolled owner voice before giving commands.",locale);return
            }
            val epoch=sessionGeneration
            val language="en"
            val work=OwnerVoiceRuntime.session(this,account){
                valid()&&sessionAccount==account&&sessionGeneration==epoch&&hearingAllowed()&&WakeSession.phase=="command"
            }
            ownerCapture=work
            setStatus("command","AIR · Preparing owner voice microphone")
            Thread({
                val result=work.verifyCommand(language){main.post{if(ownerCapture===work&&valid()&&sessionAccount==account&&sessionGeneration==epoch&&WakeSession.phase=="command")setStatus("command","AIR · Listening for your verified command")}}
                main.post{
                    if(ownerCapture!==work||!valid()||sessionAccount!=account||sessionGeneration!=epoch||WakeSession.phase!="command")return@post
                    ownerCapture=null
                    if(!hearingAllowed()||!conversation.active(SystemClock.elapsedRealtime())){resumeAfterCommand(300L);return@post}
                    when(result){
                        is OwnerVoiceResult.Verified->handleCommand(result.text,locale,true)
                        OwnerVoiceResult.VoiceMismatch->ownerRejection("Voice mismatch. No command executed.",locale)
                        OwnerVoiceResult.InsufficientAudio->ownerRejection("Voice was too short or unclear. No command executed.",locale)
                        OwnerVoiceResult.Cancelled->resumeAfterCommand(300L)
                        else->ownerRejection("Owner voice could not be verified. No command executed.",locale)
                    }
                }
            },"AIR owner command").start()
            return
        }
        setStatus("command","AIR · preparing speech")
        speech.listen(locale,WakeSession.onlineSpeech(this,sessionAccount),{
            if(valid()&&WakeSession.phase=="command"&&hearingAllowed()){
                WakeSession.issue=""
                setStatus("command","AIR · Listening — speak now")
            }
        },{rms->if(valid()&&WakeSession.phase=="command")bubble.level(rms)}){text,reason->
            if(!valid()||WakeSession.phase!="command")return@listen
            if(!hearingAllowed()||!conversation.active(SystemClock.elapsedRealtime())){resumeAfterCommand(300L);return@listen}
            if(text.isNullOrBlank()){
                if(reason!="No command heard"&&reason!=AirWakeSpeech.MICROPHONE_RETRY)WakeSession.problem(reason?:"Speech engine unavailable")
                if(reason=="No command heard"){
                    if(conversation.retryAfterSilence(SystemClock.elapsedRealtime()))retryCapture(locale,"AIR · Still listening",250L)
                    else resumeAfterCommand(300L)
                }else if(reason==AirWakeSpeech.MICROPHONE_RETRY){
                    // No permanent error, no settings launch, and no false
                    // "no command heard" while another app held the mic.
                    if(conversation.retryMicrophone(SystemClock.elapsedRealtime()))retryCapture(locale,"AIR · Reconnecting microphone",500L)
                    else {WakeSession.problem(AirWakeSpeech.MICROPHONE_RETRY);resumeAfterCommand(400L)}
                }else {fallback(null,"Open AIR speech settings");if(!WakeSession.visible&&overlayEnabled()&&bubble.visible())launchPending()}
                return@listen
            }
            handleCommand(text,locale,false)
        }
    }
    private fun handleCommand(text:String,locale:String,verifiedOwner:Boolean){
        if(!valid()||!hearingAllowed()||WakeSession.phase!="command"||!conversation.active(SystemClock.elapsedRealtime())){resumeAfterCommand(300L);return}
        // A newly enabled owner requirement must not accept an old platform ASR result.
        if(ownerRequired()&&!verifiedOwner){ownerRejection("Voice not verified. No command executed.",locale);return}
        // A duplicated wake phrase or its tail is not a request. Leave
        // the original inactivity bound in place and capture the next utterance.
        if(AirConversationWindow.isWakeOnly(text)){
            if(conversation.retryWakeOnly(SystemClock.elapsedRealtime()))retryCapture(locale,"AIR · Ready for your request",200L)
            else resumeAfterCommand(300L)
            return
        }
        conversation.recordTurn(SystemClock.elapsedRealtime())
        if(AirConversationWindow.isSleepCommand(text)){
            conversation.close();pendingAlarm=null
            setStatus("reply","AIR · Going to sleep")
            localVoice.speak("Copy, sir. Standing down.",locale,6000L){if(valid()&&WakeSession.phase=="reply")resumeAfterCommand(300L)}
            return
        }
        val prior=pendingAlarm;pendingAlarm=null
        val answer=if(!WakeSession.visible&&overlayEnabled()&&bubble.visible()){
            val now=SystemClock.elapsedRealtime()
            val resolved=AirPhoneGrammar.resolveAlarmFollowUp(text,prior,now)
            if(resolved==null)pendingAlarm=AirPhoneGrammar.pendingAlarm(text,now)
            airLocalClockAnswer(text)?:if(resolved!=null||AirPhoneGrammar.parse(text)!=null){
                if(!verifiedOwner||!OwnerVoiceRuntime.commandModeActive(this,sessionAccount))"Negative, sir. Enable Command Mode and verify your owner voice first."
                else try{AirPhoneControlEngine.executeBackground(this,text,true,resolved)}catch(_:Exception){null}
            }else null
        }else null
        if(answer!=null){
            setStatus("reply","AIR · Responding")
            localVoice.speak(when{
                answer.startsWith("Requested ")->"Copy, sir. "+answer
                answer.startsWith("Media volume confirmed at ")->"Affirmative, sir. "+answer
                answer.startsWith("Android could not")||answer.startsWith("Android couldn't")||answer.startsWith("Android did not")||answer.startsWith("Unlock your phone")||answer.startsWith("Enable the ")||answer.startsWith("Scrolling other apps")->"Negative, sir. "+answer
                else->answer
            },locale,15000L){spoken->
                if(!valid()||WakeSession.phase!="reply")return@speak
                if(spoken)followupAfterReply() else {
                    // Keep a visible result for unlocked overlay users even
                    // when the fixed speaker is recovering. Do not put the
                    // actual result text in the ongoing system notification.
                    setStatus("reply","AIR · Fixed voice unavailable")
                    if(hearingAllowed()&&!WakeSession.visible&&bubble.visible())
                        bubble.show("Voice unavailable · "+answer.take(140),"reply")
                    main.postDelayed({if(valid()&&WakeSession.phase=="reply")followupAfterReply()},2000L)
                }
            }
            return
        }
        fallback(text,"Open AIR to continue",verifiedOwner)
        if(!WakeSession.visible&&overlayEnabled()&&bubble.visible())launchPending()
    }
    private fun listen(mode:String,account:String,epoch:Long,seq:Long){
        var kws:KeywordSpotter?=null
        var stream:OnlineStream?=null
        var heard=false
        var failure="Wake model could not load"
        var failed=false
        var temporaryBlocked=false
        try{
            val dir="air-kws"
            val model=OnlineModelConfig(transducer=OnlineTransducerModelConfig(encoder="$dir/encoder.onnx",decoder="$dir/decoder.onnx",joiner="$dir/joiner.onnx"),tokens="$dir/tokens.txt",modelType="zipformer2")
            // Default .25; experimental .20 only with explicit opt-in. Verify actual detection on device.
            // Device false-positive and miss rates still need validation.
            val keywordsFile=if(WakeSession.bareWake(this,account))"$dir/keywords-bare.txt" else "$dir/keywords.txt"
            val engine=KeywordSpotter(assets,KeywordSpotterConfig(modelConfig=model,keywordsFile=keywordsFile,keywordsThreshold=if(WakeSession.sensitiveWake(this,account))0.20f else 0.25f,numTrailingBlanks=1))
            kws=engine
            val input=engine.createStream();stream=input
            failure="Android microphone unavailable or busy"
            temporaryBlocked=true // Mic setup/read failures are potentially transient.
            val min=AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT)
            if(min<=0)throw IllegalStateException("Microphone unavailable")
            val rec=AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,maxOf(min*2,3200))
            recorder=rec
            if(rec.state!=AudioRecord.STATE_INITIALIZED)throw IllegalStateException("Microphone not initialized")
            if(!running.get()||paused.get()||seq!=detectorSeq||!WakeSession.matches(epoch,account,mode)||(mode=="in_app"&&!WakeSession.visible))return
            rec.startRecording()
            if(rec.recordingState!=AudioRecord.RECORDSTATE_RECORDING)throw IllegalStateException("Microphone not recording")
            main.post{if(valid()&&!paused.get()&&seq==detectorSeq)setStatus("wake","AIR · wake words ready")}
            val buffer=ShortArray(800)
            var count=0
            var zeroReads=0
            val healthyStart=SystemClock.elapsedRealtime()
            var healthyReported=false
            try{
                while(running.get()&&!paused.get()&&!tapRequested.get()&&seq==detectorSeq&&WakeSession.matches(epoch,account,mode)&&(mode=="background"||WakeSession.visible)){
                    val n=rec.read(buffer,0,buffer.size)
                    if(n<0){if(running.get()&&!paused.get()&&!tapRequested.get()&&seq==detectorSeq){temporaryBlocked=true;throw IllegalStateException("Microphone read failed")};break}
                    if(n==0){if(++zeroReads>50){temporaryBlocked=true;throw IllegalStateException("Microphone produced no samples")};Thread.sleep(20L);continue}
                    zeroReads=0
                    if(++count%10==0&&Build.VERSION.SDK_INT>=29&&rec.activeRecordingConfiguration?.isClientSilenced==true){
                        temporaryBlocked=true;failure="Android silenced AIR because another app is using the microphone";throw IllegalStateException("Microphone silenced")
                    }
                    if(!healthyReported&&SystemClock.elapsedRealtime()-healthyStart>=10000L){healthyReported=true;main.post{if(valid()&&seq==detectorSeq)micRetryCount=0}}
                    val audio=FloatArray(n){buffer[it]/32768f}
                    // Exceptions from keyword inference are not retried as if
                    // they were microphone arbitration errors.
                    temporaryBlocked=false;failure="Wake model processing failed"
                    try{input.acceptWaveform(audio,16000);while(engine.isReady(input)){engine.decode(input);val tag=engine.getResult(input).keyword;if(tag.isNotBlank()&&AirConversationWindow.acceptsWakeTag(tag,WakeSession.bareWake(this,account))){heard=true;break}}}
                    finally{audio.fill(0f);buffer.fill(0)}
                    temporaryBlocked=true;failure="Android microphone unavailable or busy"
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
                        if(heard){WakeSession.lastWake=System.currentTimeMillis();WakeSession.event("AirWakeDiagnostic","detected")}
                        setStatus("release","AIR · waking up")
                        revealThenCommand(seq)
                    }else if(failed){
                        // Retry a briefly silenced/disconnected microphone from
                        // this existing consented FGS only, with visible status.
                        val delay=AirConversationWindow.microphoneRetryDelay(micRetryCount)
                        if(temporaryBlocked&&delay!=null){
                            micRetryCount++
                            setStatus("retry","AIR · microphone busy, retrying")
                            main.postDelayed({if(valid()&&!paused.get()&&seq==detectorSeq&&WakeSession.phase=="retry")startDetector()},delay)
                            return@post
                        }
                        WakeSession.problem(failure)
                        if(sessionMode=="background")try{
                            notificationManager().notify(4522,builder(wakeChannel).setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR wake paused").setContentText(failure).setAutoCancel(true).setContentIntent(openIntent()).build())
                        }catch(_:Exception){}
                        shutdown()
                    }else if(sessionMode=="in_app"&&!WakeSession.visible)shutdown()
                }
            }
        }
    }
    // Main thread only. Recents removal is not Force stop or Android's
    // active-app Stop command. Keep only an already-running, explicitly
    // retained background service; no service start/restart from here.
    fun retainAfterUiRemoval():Boolean {
        if(sessionMode!="background"||!valid()||!WakeSession.taskSurvival(this,sessionAccount))return false
        WakeSession.visible=false;wasVisible=false
        // Discard any conversation, review handoff, or manual capture from
        // the removed screen. Subsequent commands require a fresh wake.
        conversation.close();pendingAlarm=null;handedVoice=false;handoffConsumption++
        pendingNonce=null;WakeSession.clearHandoff();notificationManager().cancel(4522)
        if(::bubble.isInitialized)bubble.hide()
        // The detector (or its existing bounded mic retry) needs no React UI.
        // Repeated task-removal/invalidate callbacks are safe while idle.
        if(WakeSession.phase in setOf("wake","starting","retry","paused","health")&&!tapRequested.get())return true
        paused.set(true);tapRequested.set(false);detectorSeq++
        announcedPackage=null;cancelCommandCapture();localVoice.stop();releaseTone()
        try{recorder?.stop()}catch(_:Exception){}
        if(healthForeground)setStatus("health","AIR · Health microphone active")
        else resumeAfterCommand(300L)
        return true
    }
    override fun onTaskRemoved(rootIntent:Intent?){
        if(!retainAfterUiRemoval())shutdown()
        super.onTaskRemoved(rootIntent)
    }
    override fun onDestroy(){
        if(receiverRegistered)try{unregisterReceiver(healthLifecycle)}catch(_:Exception){}
        running.set(false);paused.set(true);tapRequested.set(false)
        main.removeCallbacksAndMessages(null)
        releaseTone()
        cancelCommandCapture()
        if(::localVoice.isInitialized)localVoice.destroy()
        if(::bubble.isInitialized)bubble.hide()
        WakeSession.invalidateIfOwner(sessionGeneration,sessionAccount,sessionMode)
        try{recorder?.stop()}catch(_:Exception){}
        stopForeground(true)
        if(WakeSession.service===this){WakeSession.service=null;WakeSession.serviceBusy=false}
        super.onDestroy()
    }
}
