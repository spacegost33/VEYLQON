package com.veylqon.air

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.AccessibilityServiceInfo
import android.accessibilityservice.GestureDescription
import android.app.Activity
import android.app.AlertDialog
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.graphics.Path
import android.media.AudioManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.Settings
import android.view.KeyEvent
import android.view.WindowManager
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityManager
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.util.Locale

internal object AirPhoneConsent{
    val scopes=listOf("alarm","launch","media","scroll","message")
    private const val PREFS="air-phone-controls-v1"
    fun enabled(ctx:Context,scope:String)=scope in scopes&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getBoolean(scope,false)
    fun save(ctx:Context,scope:String,value:Boolean):Boolean=scope in scopes&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).edit().putBoolean(scope,value).commit()
    fun unlocked(ctx:Context):Boolean {
        val lock=ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?:return false
        val power=ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager ?:return false
        return !lock.isKeyguardLocked&&power.isInteractive
    }
    fun scrollEnabled(ctx:Context):Boolean=try{
        val service=ctx.getSystemService(Context.ACCESSIBILITY_SERVICE) as AccessibilityManager
        service.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK).any{
            val i=it.resolveInfo?.serviceInfo
            i?.packageName==ctx.packageName&&i?.name==AirExplicitScrollService::class.java.name
        }
    }catch(_:Exception){false}
    fun snapshot(ctx:Context):WritableMap=Arguments.createMap().apply{
        for(scope in scopes)putBoolean(scope,enabled(ctx,scope))
        putBoolean("accessibilityEnabled",scrollEnabled(ctx))
    }
}

/**
 * Optional one-shot, user-directed swipe only. No node tree, text, screenshots,
 * gestures from other apps, notifications, microphone or event logging.
 * The foreground package identifier is volatile, never persisted or sent online.
 * Unknown/new windows clear it. The service cannot plan autonomous sequences.
 */
class AirExplicitScrollService:AccessibilityService(){
    companion object{
        @Volatile private var instance:AirExplicitScrollService?=null
        private val supported=setOf("com.instagram.android","com.google.android.youtube")
        fun revoke(){val current=instance;current?.clearWindow();current?.disableSelf()}
        fun oneSwipe(direction:String):String{
            val current=instance?:return "Enable AIR's Android accessibility swipe service in settings first."
            return current.swipe(direction)
        }
    }
    @Volatile private var activePackage:String?=null
    @Volatile private var activeSeenAt=0L
    @Volatile private var gesturePending=false
    private fun clearWindow(){activePackage=null;activeSeenAt=0L}
    override fun onServiceConnected(){
        super.onServiceConnected();clearWindow()
        if(!AirPhoneConsent.enabled(this,"scroll")){disableSelf();return}
        instance=this
    }
    override fun onAccessibilityEvent(event:AccessibilityEvent?){
        if(event==null||!AirPhoneConsent.enabled(this,"scroll")){clearWindow();return}
        // Only the owning package is examined. Do not read contentDescription,
        // text, source, window tree, view IDs, interaction coordinates or other data.
        when(event.eventType){
            AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED -> {
                val pkg=event.packageName?.toString()
                if(pkg in supported){activePackage=pkg;activeSeenAt=SystemClock.elapsedRealtime()}else clearWindow()
            }
            AccessibilityEvent.TYPE_WINDOWS_CHANGED -> {
                // A previously allowed app may no longer own the focused window.
                val pkg=event.packageName?.toString()
                if(pkg==null||pkg!=activePackage)clearWindow()
            }
        }
    }
    @Suppress("DEPRECATION")
    private fun swipe(direction:String):String{
        if(Looper.myLooper()!=Looper.getMainLooper())return "AIR could not safely request a swipe."
        if(!AirPhoneConsent.enabled(this,"scroll")||!AirPhoneConsent.scrollEnabled(this))return "Enable the optional swipe permission in AIR and Android settings first."
        if(!AirPhoneConsent.unlocked(this)||Build.VERSION.SDK_INT<24)return "Unlock your phone to use the swipe control."
        if(activePackage !in supported||SystemClock.elapsedRealtime()-activeSeenAt>60_000L)return "I couldn't verify Instagram or YouTube is in the foreground. Reopen the reel or short, then ask again."
        if(direction !in setOf("forward","backward")||gesturePending)return "Wait until the current swipe finishes."
        return try{
            val wm=getSystemService(Context.WINDOW_SERVICE) as WindowManager
            val bounds=if(Build.VERSION.SDK_INT>=30)wm.currentWindowMetrics.bounds else android.graphics.Rect().also {r->
                val display=wm.defaultDisplay
                val p=android.graphics.Point()
                display.getRealSize(p)
                r.set(0,0,p.x,p.y)
            }
            if(bounds.width()<100||bounds.height()<100)return "AIR couldn't verify the screen size."
            val x=bounds.left+bounds.width()*.5f
            val low=bounds.top+bounds.height()*.72f
            val high=bounds.top+bounds.height()*.32f
            val path=Path().apply{moveTo(x,if(direction=="forward")low else high);lineTo(x,if(direction=="forward")high else low)}
            val gesture=GestureDescription.Builder().addStroke(GestureDescription.StrokeDescription(path,0,330)).build()
            gesturePending=true
            val accepted=dispatchGesture(gesture,object:GestureResultCallback(){
                override fun onCompleted(gestureDescription:GestureDescription){gesturePending=false}
                override fun onCancelled(gestureDescription:GestureDescription){gesturePending=false}
            },Handler(Looper.getMainLooper()))
            if(!accepted){gesturePending=false;return "Android didn't accept that swipe."}
            "Requested one swipe."
        }catch(_:Exception){gesturePending=false;"Android couldn't perform that swipe."}
    }
    override fun onInterrupt(){clearWindow();gesturePending=false}
    override fun onDestroy(){if(instance===this)instance=null;clearWindow();gesturePending=false;super.onDestroy()}
}

/** Local, finite device action dispatcher. No generic Intent or package argument. */
internal object AirPhoneControlEngine{
    private fun scope(c:AirDeviceCommand):String=when(c){
        is AirDeviceCommand.Alarm,is AirDeviceCommand.Timer->"alarm"
        is AirDeviceCommand.Launch->"launch"
        is AirDeviceCommand.Media->"media"
        is AirDeviceCommand.Scroll->"scroll"
        is AirDeviceCommand.Clarify->c.scope
    }
    private fun start(ctx:Context,intent:Intent):Boolean=try{
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }catch(_:ActivityNotFoundException){false}catch(_:SecurityException){false}catch(_:Exception){false}

    // Called only by the existing opted-in, visible-overlay wake service after
    // a bounded recognized command from the user. Never accept model text here.
    fun executeBackground(ctx:Context,raw:String,overlayVisible:Boolean):String?{
        val command=AirPhoneGrammar.parse(raw)?:return null
        if(!overlayVisible||!AirPhoneConsent.unlocked(ctx)||!Settings.canDrawOverlays(ctx))
            return "Open AIR to perform that phone command."
        return execute(ctx,command)
    }
    fun execute(ctx:Context,c:AirDeviceCommand):String{
        if(c is AirDeviceCommand.Clarify)return c.message
        val name=scope(c)
        if(!AirPhoneConsent.enabled(ctx,name))return "Enable the $name permission in AIR first."
        if(!AirPhoneConsent.unlocked(ctx))return "Unlock your phone before using that command."
        return when(c){
            is AirDeviceCommand.Alarm->{
                if(c.hour !in 0..23||c.minute !in 0..59)return "Please specify a valid alarm time."
                val intent=Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR,c.hour).putExtra(AlarmClock.EXTRA_MINUTES,c.minute).putExtra(AlarmClock.EXTRA_SKIP_UI,true)
                val time=String.format(Locale.ROOT,"%02d:%02d",c.hour,c.minute)
                if(start(ctx,intent))"Requested a Clock alarm for $time." else "Android couldn't open an alarm app. Check your Clock app."
            }
            is AirDeviceCommand.Timer->{
                if(c.seconds !in 1..86400)return "Please specify a timer from one second to 24 hours."
                val i=Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH,c.seconds).putExtra(AlarmClock.EXTRA_SKIP_UI,true)
                if(start(ctx,i))"Requested a Clock timer for ${c.seconds} seconds." else "Android couldn't open a timer app."
            }
            is AirDeviceCommand.Launch->{
                if(!AirPhoneGrammar.apps.containsKey(c.app))return "AIR doesn't support opening that app."
                val display=AirPhoneGrammar.displayNames[c.app]?:return "Unsupported app."
                val intent=when(c.app){
                    "clock"->Intent(AlarmClock.ACTION_SHOW_ALARMS)
                    "settings"->Intent(Settings.ACTION_SETTINGS)
                    else->try{ctx.packageManager.getLaunchIntentForPackage(AirPhoneGrammar.apps.getValue(c.app))}catch(_:Exception){null}
                }
                if(intent!=null&&start(ctx,intent))"Requested to open $display." else "$display isn't installed or Android blocked opening it."
            }
            is AirDeviceCommand.Media->{
                val code=when(c.action){"play"->KeyEvent.KEYCODE_MEDIA_PLAY;"pause"->KeyEvent.KEYCODE_MEDIA_PAUSE;"next"->KeyEvent.KEYCODE_MEDIA_NEXT;"previous"->KeyEvent.KEYCODE_MEDIA_PREVIOUS;else->return "Unsupported media command."}
                try{
                    val audio=ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN,code))
                    audio.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP,code))
                    "Requested ${c.action} from Android's media player."
                }catch(_:Exception){"Android couldn't send that media command."}
            }
            is AirDeviceCommand.Scroll->AirExplicitScrollService.oneSwipe(c.direction)
            is AirDeviceCommand.Clarify->c.message
        }
    }
    fun normalizePhone(raw:String):String?{
        if(!Regex("\\+?[0-9 ()-]+").matches(raw.trim()))return null
        return raw.trim().replace(Regex("[ ()-]"),"").takeIf{Regex("\\+?[0-9]{7,15}").matches(it)}
    }
}

/** React bridge is only present in the standalone AIR app. */
class AirPhoneControlsModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx){
    private val main=Handler(Looper.getMainLooper())
    private var contactPromise:Promise?=null
    private val requestContact=7361
    private val activityEvents=object:BaseActivityEventListener(){
        override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
            if(requestCode!=requestContact)return
            val reply=contactPromise?:return;contactPromise=null
            if(resultCode!=Activity.RESULT_OK||data?.data==null){reply.resolve(null);return}
            if(!AirPhoneConsent.enabled(ctx,"message")){reply.reject("CONSENT","Message permission was revoked.");return}
            try{
                // Only query the selected phone record URI from the Contacts
                // picker, never request or enumerate the contacts database.
                val uri=data.data!!
                if(uri.scheme!="content"||uri.authority!=ContactsContract.AUTHORITY){reply.reject("CONTACT","Contacts provider not recognized. Type the number manually instead.");return}
                val record=ctx.contentResolver.query(uri,arrayOf(Phone.DISPLAY_NAME,Phone.NUMBER),null,null,null)?.use{cursor->
                    if(!cursor.moveToFirst())null else {
                        val number=AirPhoneControlEngine.normalizePhone(cursor.getString(1)?:"")
                        if(number==null)null else Arguments.createMap().apply{
                            putString("name",(cursor.getString(0)?:"Selected contact").take(80))
                            putString("number",number)
                        }
                    }
                }
                if(record==null)reply.reject("CONTACT","Couldn't read the selected number. Type it manually instead.") else reply.resolve(record)
            }catch(_:Exception){reply.reject("CONTACT","Contacts didn't provide that number. Type it manually instead.")}
        }
    }
    init{ctx.addActivityEventListener(activityEvents)}
    override fun getName()="AirPhoneControls"
    private fun visibleActivity():Activity?=ctx.currentActivity?.takeIf{ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED&&!it.isFinishing}
    @ReactMethod fun getPermissions(promise:Promise){promise.resolve(AirPhoneConsent.snapshot(ctx))}
    @ReactMethod fun setPermission(scope:String,enabled:Boolean,promise:Promise){
        main.post{
            val activity=visibleActivity()
            if(activity==null){promise.reject("VISIBLE","Open AIR to change permissions.");return@post}
            if(scope !in AirPhoneConsent.scopes){promise.reject("SCOPE","Unknown permission.");return@post}
            if(scope=="scroll"&&enabled&&!AirPhoneConsent.enabled(ctx,scope)){
                try{AlertDialog.Builder(activity)
                    .setTitle("Optional AIR swipe controls")
                    .setMessage("AIR uses Android Accessibility to identify the foreground app package and perform one explicit swipe in Instagram or YouTube. AIR does not read screen content, save or share accessibility data, or autonomously plan or execute tasks. You can disable this anytime. This is optional.")
                    .setNegativeButton("Not now"){_,_->promise.resolve(false)}
                    .setPositiveButton("Agree and enable"){_,_->promise.resolve(AirPhoneConsent.save(ctx,scope,true))}
                    .setOnCancelListener{promise.resolve(false)}
                    .show()}catch(_:Exception){promise.reject("DISCLOSURE","Could not show the optional swipe disclosure.")}
                return@post
            }
            val saved=AirPhoneConsent.save(ctx,scope,enabled)
            if(saved&&scope=="scroll"&&!enabled)AirExplicitScrollService.revoke()
            promise.resolve(saved)
        }
    }
    @ReactMethod fun openAccessibilitySettings(promise:Promise){
        main.post{
            val activity=visibleActivity()
            if(activity==null||!AirPhoneConsent.enabled(ctx,"scroll")){promise.reject("CONSENT","Open AIR and accept the optional swipe disclosure first.");return@post}
            try {activity.startActivity(Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));promise.resolve(true)}
            catch(_:Exception){promise.reject("SETTINGS","Open Android Settings > Accessibility to manage AIR's service.")}
        }
    }
    @ReactMethod fun pickRecipient(promise:Promise){
        main.post{
            val activity=visibleActivity()
            if(activity==null||!AirPhoneConsent.enabled(ctx,"message")){promise.reject("CONSENT","Open AIR and enable message drafts first.");return@post}
            if(contactPromise!=null){promise.reject("PICKER","A contact picker is already open.");return@post}
            contactPromise=promise
            try {activity.startActivityForResult(Intent(Intent.ACTION_PICK,Phone.CONTENT_URI),requestContact)}
            catch(_:Exception){contactPromise=null;promise.reject("CONTACT","Android Contacts isn't available. Type the phone number instead.")}
        }
    }
    private fun str(c:ReadableMap,key:String):String?=if(c.hasKey(key)&&!c.isNull(key)&&c.getType(key)==ReadableType.String)c.getString(key) else null
    private fun integer(c:ReadableMap,key:String):Int?{
        if(!c.hasKey(key)||c.isNull(key)||c.getType(key)!=ReadableType.Number)return null
        val n=c.getDouble(key)
        return if(n.isFinite()&&n in Int.MIN_VALUE.toDouble()..Int.MAX_VALUE.toDouble()&&n==n.toInt().toDouble())n.toInt() else null
    }
    @ReactMethod fun execute(c:ReadableMap,promise:Promise){
        main.post{
            val activity=visibleActivity()
            if(activity==null){promise.reject("VISIBLE","Open AIR to execute this action.");return@post}
            if(!AirPhoneConsent.unlocked(ctx)){promise.reject("LOCKED","Unlock your phone first.");return@post}
            try{
                val type=str(c,"type")
                if(type=="message"){
                    if(!AirPhoneConsent.enabled(ctx,"message")||!c.hasKey("confirmed")||c.getType("confirmed")!=ReadableType.Boolean||!c.getBoolean("confirmed")){
                        promise.reject("CONFIRM","Review and confirm the exact message and recipient first.");return@post
                    }
                    val number=AirPhoneControlEngine.normalizePhone(str(c,"number")?:"")
                    val body=str(c,"body")
                    if(number==null||body.isNullOrBlank()||body.length>500||body.any{it.code<32||it.code==127}){
                        promise.reject("DRAFT","Invalid number or message.");return@post
                    }
                    // Opens the external SMS composer; never invokes SmsManager,
                    // SEND_SMS, Accessibility tap-to-send or any sending API.
                    val draft=Intent(Intent.ACTION_SENDTO,Uri.fromParts("smsto",number,null)).putExtra("sms_body",body)
                    try {activity.startActivity(draft);promise.resolve("Opened SMS draft. Review it and tap Send yourself.")}
                    catch(_:Exception){promise.reject("MESSAGE","No SMS app could open the draft.")}
                    return@post
                }
                val command:AirDeviceCommand?=when(type){
                    "alarm"->{val h=integer(c,"hour");val m=integer(c,"minute");if(h!=null&&m!=null&&h in 0..23&&m in 0..59)AirDeviceCommand.Alarm(h,m) else null}
                    "timer"->integer(c,"seconds")?.takeIf{it in 1..86400}?.let{AirDeviceCommand.Timer(it)}
                    "launch"->str(c,"app")?.takeIf{AirPhoneGrammar.apps.containsKey(it)}?.let{AirDeviceCommand.Launch(it)}
                    "media"->str(c,"action")?.takeIf{it in setOf("play","pause","next","previous")}?.let{AirDeviceCommand.Media(it)}
                    "scroll"->str(c,"direction")?.takeIf{it in setOf("forward","backward")}?.let{AirDeviceCommand.Scroll(it)}
                    else->null
                }
                if(command==null){promise.reject("COMMAND","Unsupported or invalid phone command.");return@post}
                promise.resolve(AirPhoneControlEngine.execute(ctx,command))
            }catch(_:Exception){promise.reject("COMMAND","Android couldn't execute that command.")}
        }
    }
    override fun invalidate(){
        contactPromise?.reject("CANCELLED","AIR closed.");contactPromise=null
        ctx.removeActivityEventListener(activityEvents);super.invalidate()
    }
}
class AirPhoneControlsPackage:ReactPackage{
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirPhoneControlsModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
