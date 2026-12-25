package com.veylqon.air

import android.app.SearchManager
import android.provider.MediaStore
import android.app.Activity
import android.app.ActivityManager
import android.os.StatFs
import android.os.Environment
import android.app.KeyguardManager
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.Uri
import android.os.BatteryManager
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import android.provider.AlarmClock
import android.provider.ContactsContract
import android.provider.ContactsContract.CommonDataKinds.Phone
import android.provider.Settings
import android.view.KeyEvent
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.util.Locale
import com.veylqon.ownervoice.OwnerVoiceRuntime
import com.veylqon.ownervoice.OwnerVoiceBuildPolicy

internal object AirPhoneConsent{
    val scopes=listOf("alarm","launch","media","message","deviceStatus","browser","volume")
    private const val PREFS="air-phone-controls-v1"
    fun enabled(ctx:Context,scope:String):Boolean {
        val account=AirAccountGate.account();return account.isNotEmpty()&&scope in scopes&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getBoolean("$account:$scope",false)
    }
    fun save(ctx:Context,scope:String,value:Boolean):Boolean{
        val account=AirAccountGate.account();return account.isNotEmpty()&&scope in scopes&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).edit().putBoolean("$account:$scope",value).commit()
    }
    fun unlocked(ctx:Context):Boolean {
        val lock=ctx.getSystemService(Context.KEYGUARD_SERVICE) as? KeyguardManager ?:return false
        val power=ctx.getSystemService(Context.POWER_SERVICE) as? PowerManager ?:return false
        return !lock.isKeyguardLocked&&power.isInteractive
    }
    // Standard typed actions keep their individually granted scopes. In an
    // owner-research build (or if an owner profile is required), device actions
    // also require a currently enabled Command Mode. The spoken turn is verified
    // by the wake service and passed via the single-use nonce to the app.
    fun controlAllowed(ctx:Context):Boolean {
        val account=AirAccountGate.account()
        if(account.isEmpty())return false
        return try{
            if(OwnerVoiceBuildPolicy.EXPERIMENTAL||OwnerVoiceRuntime.enabled(ctx,account))
                OwnerVoiceRuntime.commandModeActive(ctx,account)
            else true
        }catch(_:Exception){false}
    }
    fun snapshot(ctx:Context):WritableMap=Arguments.createMap().apply{
        for(scope in scopes)putBoolean(scope,enabled(ctx,scope))
    }
}

/** Local, finite device action dispatcher. No generic Intent or package argument. */
internal object AirPhoneControlEngine{
    private fun scope(c:AirDeviceCommand):String=when(c){
        is AirDeviceCommand.Alarm,is AirDeviceCommand.Timer->"alarm"
        is AirDeviceCommand.Launch,is AirDeviceCommand.SettingsPanel->"launch"
        is AirDeviceCommand.WebSearch,is AirDeviceCommand.Website,is AirDeviceCommand.MapSearch->"browser"
        is AirDeviceCommand.Status->"deviceStatus"
        is AirDeviceCommand.Volume->"volume"
        is AirDeviceCommand.Media,is AirDeviceCommand.MusicSearch->"media"
        is AirDeviceCommand.Clarify->c.scope
    }
    private fun volume(ctx:Context,percent:Int):String {
        if(percent !in 0..100)return "Invalid media volume."
        return try{
            val audio=ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val max=audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
            if(audio.isVolumeFixed||max<=0)return "Android does not allow AIR to adjust media volume on this device."
            val target=(percent*max+50)/100
            audio.setStreamVolume(AudioManager.STREAM_MUSIC,target,AudioManager.FLAG_SHOW_UI)
            val actual=audio.getStreamVolume(AudioManager.STREAM_MUSIC)
            if(actual==target)"Media volume confirmed at "+((100*actual+max/2)/max)+" percent."
            else "Android did not confirm the requested media volume."
        }catch(_:Exception){"Android could not adjust media volume."}
    }
    fun capacity(ctx:Context,kind:String):Pair<Long,Long>?=try{
        val pair=when(kind){
            "memory"->{val am=ctx.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
                val m=ActivityManager.MemoryInfo();am.getMemoryInfo(m);m.availMem to m.totalMem}
            "storage"->{val fs=StatFs(Environment.getDataDirectory().absolutePath);fs.availableBytes to fs.totalBytes}
            else->null
        }
        pair?.takeIf{it.second>0&&it.first in 0..it.second}
    }catch(_:Exception){null}
    private fun status(ctx:Context,kind:String):String {
        return try{when(kind){
            "battery"->{
                val data=ctx.registerReceiver(null,IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                val level=data?.getIntExtra(BatteryManager.EXTRA_LEVEL,-1)?:-1
                val scale=data?.getIntExtra(BatteryManager.EXTRA_SCALE,-1)?:-1
                if(scale<=0||level !in 0..scale)"Battery level is unavailable."
                else "Battery is at "+((100.0*level)/scale).toInt()+" percent."
            }
            "mediaVolume"->{val audio=ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                val max=audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC)
                val level=audio.getStreamVolume(AudioManager.STREAM_MUSIC)
                if(max<=0||level !in 0..max)"Media volume is unavailable." else "Media volume is "+((100*level+max/2)/max)+" percent."}
            "memory","storage"->{val c=capacity(ctx,kind)
                if(c==null)"Device status is unavailable."
                else String.format(Locale.ROOT,"%.1f GiB of %.1f GiB %s available.",c.first/1073741824.0,c.second/1073741824.0,if(kind=="memory")"RAM" else "internal storage")}
            else->"Unsupported device status."
        }}catch(_:Exception){"Android could not read that device status."}
    }
    private fun start(ctx:Context,intent:Intent):Boolean=try{
        ctx.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
        true
    }catch(_:ActivityNotFoundException){false}catch(_:SecurityException){false}catch(_:Exception){false}

    /**
     * OS-owned connectivity and power controls. Never use privileged system
     * setters, shell, accessibility or write-settings APIs. Official panels
     * are available from API 29; Settings activities are the fallback.
     * No status/result callback claims the user's requested state changed.
     */
    private fun openSettingsPanel(ctx:Context,c:AirDeviceCommand.SettingsPanel):String{
        if(!AirPhoneGrammar.validSettingsPanel(c.setting,c.requested))return "Unsupported Android settings command."
        val label=AirPhoneGrammar.settingsPanels.getValue(c.setting)
        val actions=when(c.setting){
            "wifi"->listOfNotNull(if(Build.VERSION.SDK_INT>=29)Settings.Panel.ACTION_WIFI else null,Settings.ACTION_WIFI_SETTINGS)
            "data"->listOfNotNull(if(Build.VERSION.SDK_INT>=29)Settings.Panel.ACTION_INTERNET_CONNECTIVITY else null,Settings.ACTION_DATA_USAGE_SETTINGS,Settings.ACTION_WIRELESS_SETTINGS)
            "internet"->listOfNotNull(if(Build.VERSION.SDK_INT>=29)Settings.Panel.ACTION_INTERNET_CONNECTIVITY else null,Settings.ACTION_WIRELESS_SETTINGS)
            "wireless"->listOf(Settings.ACTION_WIRELESS_SETTINGS,Settings.ACTION_SETTINGS)
            "bluetooth"->listOf(Settings.ACTION_BLUETOOTH_SETTINGS)
            "airplane"->listOf(Settings.ACTION_AIRPLANE_MODE_SETTINGS)
            "batterySaver"->listOf(Settings.ACTION_BATTERY_SAVER_SETTINGS)
            else->emptyList()
        }
        val opened=actions.any{action->
            // In the app, keep the panel above that activity. In the opted-in
            // background overlay path a new-task activity launch is required.
            val intent=Intent(action)
            if(ctx is Activity)try{ctx.startActivity(intent);true}catch(_:Exception){false}
            else start(ctx,intent)
        }
        if(!opened)return "Android could not open $label controls. Open Settings yourself."
        return if(c.requested=="open")"Requested $label controls in Android Settings."
            else "Requested $label controls. Switch "+c.requested+" in Android Settings yourself; AIR has not changed it."
    }

    // Called only by the existing opted-in, visible-overlay wake service after
    // a bounded recognized command from the user. Never accept model text here.
    fun executeBackground(ctx:Context,raw:String,overlayVisible:Boolean,resolvedAlarm:AirDeviceCommand.Alarm?=null):String?{
        val command=resolvedAlarm?:AirPhoneGrammar.parse(raw)?:return null
        if(!overlayVisible||!AirPhoneConsent.unlocked(ctx)||!Settings.canDrawOverlays(ctx))
            return "Open AIR to perform that phone command."
        return execute(ctx,command)
    }
    fun execute(ctx:Context,c:AirDeviceCommand):String{
        if(AirAccountGate.account().isEmpty())return "Sign in to AIR first."
        if(!AirPhoneConsent.controlAllowed(ctx))return "Enable Command Mode before using that action."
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
                    "wifi settings"->Intent(Settings.ACTION_WIFI_SETTINGS)
                    "bluetooth settings"->Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                    "display settings"->Intent(Settings.ACTION_DISPLAY_SETTINGS)
                    "sound settings"->Intent(Settings.ACTION_SOUND_SETTINGS)
                    "battery saver settings"->Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS)
                    else->try{ctx.packageManager.getLaunchIntentForPackage(AirPhoneGrammar.apps.getValue(c.app))}catch(_:Exception){null}
                }
                if(intent!=null&&start(ctx,intent))"Requested to open $display." else "Android could not open $display. Check that it is available on your device."
            }
            is AirDeviceCommand.SettingsPanel->openSettingsPanel(ctx,c)
            is AirDeviceCommand.Volume->volume(ctx,c.percent)
            is AirDeviceCommand.Status->status(ctx,c.kind)
            is AirDeviceCommand.Website->{
                if(AirPhoneGrammar.validWebsite(c.url)!=c.url)return "Invalid HTTPS destination."
                val i=Intent(Intent.ACTION_VIEW,Uri.parse(c.url)).addCategory(Intent.CATEGORY_BROWSABLE)
                if(start(ctx,i))"Requested to open the website. Check your browser." else "Android could not open the website."
            }
            is AirDeviceCommand.MapSearch->{
                if(!AirPhoneGrammar.validMapQuery(c.query))return "Invalid Maps search."
                val i=Intent(Intent.ACTION_VIEW,Uri.parse("geo:0,0?q="+Uri.encode(c.query)))
                if(start(ctx,i))"Requested the Maps search. Check the destination in your Maps app." else "No compatible Maps app could handle that search."
            }
            is AirDeviceCommand.WebSearch->{
                if(c.browser !in AirPhoneGrammar.webBrowsers||!AirPhoneGrammar.validWebQuery(c.query))return "Unsupported web search."
                // Fixed HTTPS origin. User words are encoded only as q; never a supplied URL or action.
                val url=Uri.Builder().scheme("https").authority("www.google.com").path("/search").appendQueryParameter("q",c.query).build()
                val intent=Intent(Intent.ACTION_VIEW,url).addCategory(Intent.CATEGORY_BROWSABLE)
                if(c.browser=="chrome")intent.setPackage(AirPhoneGrammar.apps.getValue("chrome"))
                if(start(ctx,intent))"Requested a browser search, sir. Check the results in your browser." else "Your requested browser could not open that search. Open your browser and try the search there."
            }
            is AirDeviceCommand.MusicSearch->{
                if(c.player !in AirPhoneGrammar.mediaPlayers||!AirPhoneGrammar.validMediaQuery(c.query))return "Unsupported music request."
                val intent=Intent(MediaStore.INTENT_ACTION_MEDIA_PLAY_FROM_SEARCH).putExtra(SearchManager.QUERY,c.query)
                if(c.player!="default")intent.setPackage(AirPhoneGrammar.apps.getValue(c.player))
                val player=AirPhoneGrammar.displayNames[c.player]?:"your Android music player"
                if(start(ctx,intent))"Requested music search for ${c.query} in $player. Check playback in your player."
                else "That player cannot handle this music search on your phone. Open the player and search manually."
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
    private var contactAccount=""
    private val requestContact=7361
    private val activityEvents=object:BaseActivityEventListener(){
        override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
            if(requestCode!=requestContact)return
            val reply=contactPromise?:return;contactPromise=null
            if(resultCode!=Activity.RESULT_OK||data?.data==null){reply.resolve(null);return}
            if(!AirAccountGate.allows(contactAccount)||!AirPhoneConsent.controlAllowed(ctx)||!AirPhoneConsent.enabled(ctx,"message")){reply.reject("CONSENT","Message permission was revoked.");return}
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
            val saved=AirPhoneConsent.save(ctx,scope,enabled)
            promise.resolve(saved)
        }
    }
    // User-requested phone status only. No identifier, location, screen,
    // network, settings mutation or additional Android permission is needed.
    @ReactMethod fun getDeviceStatus(expectedAccount:String,kind:String,promise:Promise){
        main.post{
            if(visibleActivity()==null||!AirAccountGate.allows(expectedAccount)||!AirPhoneConsent.enabled(ctx,"deviceStatus")||!AirPhoneConsent.unlocked(ctx)||!AirPhoneConsent.controlAllowed(ctx)){
                promise.reject("CONSENT","Open AIR, unlock your phone and enable device status access.");return@post
            }
            try{
                val info=Arguments.createMap()
                when(kind){
                    "battery"->{
                        val data=ctx.registerReceiver(null,IntentFilter(Intent.ACTION_BATTERY_CHANGED))
                        val level=data?.getIntExtra(BatteryManager.EXTRA_LEVEL,-1)?:-1
                        val scale=data?.getIntExtra(BatteryManager.EXTRA_SCALE,-1)?:-1
                        if(scale<=0||level !in 0..scale){promise.reject("UNAVAILABLE","Battery level is unavailable.");return@post}
                        val status=data?.getIntExtra(BatteryManager.EXTRA_STATUS,BatteryManager.BATTERY_STATUS_UNKNOWN)?:BatteryManager.BATTERY_STATUS_UNKNOWN
                        info.putInt("percent",((100.0*level)/scale).toInt())
                        info.putString("status",when(status){
                            BatteryManager.BATTERY_STATUS_CHARGING->"charging"
                            BatteryManager.BATTERY_STATUS_FULL->"full"
                            BatteryManager.BATTERY_STATUS_DISCHARGING->"discharging"
                            BatteryManager.BATTERY_STATUS_NOT_CHARGING->"not charging"
                            else->"unknown"
                        })
                    }
                    "mediaVolume"->{
                        val audio=ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
                        val max=audio?.getStreamMaxVolume(AudioManager.STREAM_MUSIC)?:0
                        val actual=audio?.getStreamVolume(AudioManager.STREAM_MUSIC)?:-1
                        if(max<=0||actual !in 0..max){promise.reject("UNAVAILABLE","Media volume is unavailable.");return@post}
                        info.putInt("level",actual);info.putInt("max",max)
                    }
                    "memory","storage"->{
                        val cap=AirPhoneControlEngine.capacity(ctx,kind)
                        if(cap==null){promise.reject("UNAVAILABLE","Device status unavailable.");return@post}
                        info.putDouble("freeBytes",cap.first.toDouble());info.putDouble("totalBytes",cap.second.toDouble())
                    }
                    else->{promise.reject("COMMAND","Unsupported device status request.");return@post}
                }
                promise.resolve(info)
            }catch(_:Exception){promise.reject("UNAVAILABLE","Android could not read that device status.")}
        }
    }
    @ReactMethod fun pickRecipient(promise:Promise){
        main.post{
            val activity=visibleActivity()
            if(activity==null||!AirPhoneConsent.controlAllowed(ctx)||!AirPhoneConsent.enabled(ctx,"message")){promise.reject("CONSENT","Open AIR and enable message drafts first.");return@post}
            if(contactPromise!=null){promise.reject("PICKER","A contact picker is already open.");return@post}
            contactPromise=promise;contactAccount=AirAccountGate.account()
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
            if(AirAccountGate.account().isEmpty()){promise.reject("SESSION","Sign in to AIR first.");return@post}
            // Reviewed workflow actions carry the original account identity.
            // Recheck on the main thread immediately before the Intent/dispatch.
            if(c.hasKey("expectedAccount")){
                val expected=str(c,"expectedAccount")
                if(expected==null||!AirAccountGate.allows(expected)){promise.reject("SESSION","Workflow account changed.");return@post}
            }
            if(!AirPhoneConsent.unlocked(ctx)){promise.reject("LOCKED","Unlock your phone first.");return@post}
            if(!AirPhoneConsent.controlAllowed(ctx)){promise.reject("CONSENT","Enable Command Mode before using that action.");return@post}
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
                    // SEND_SMS or any sending API.
                    val draft=Intent(Intent.ACTION_SENDTO,Uri.fromParts("smsto",number,null)).putExtra("sms_body",body)
                    try {activity.startActivity(draft);promise.resolve("Opened SMS draft. Review it and tap Send yourself.")}
                    catch(_:Exception){promise.reject("MESSAGE","No SMS app could open the draft.")}
                    return@post
                }
                val command:AirDeviceCommand?=when(type){
                    "alarm"->{val h=integer(c,"hour");val m=integer(c,"minute");if(h!=null&&m!=null&&h in 0..23&&m in 0..59)AirDeviceCommand.Alarm(h,m) else null}
                    "timer"->integer(c,"seconds")?.takeIf{it in 1..86400}?.let{AirDeviceCommand.Timer(it)}
                    "launch"->str(c,"app")?.takeIf{AirPhoneGrammar.apps.containsKey(it)}?.let{AirDeviceCommand.Launch(it)}
                    "settingsPanel"->{val setting=str(c,"setting");val requested=str(c,"requested");if(setting!=null&&requested!=null&&AirPhoneGrammar.validSettingsPanel(setting,requested))AirDeviceCommand.SettingsPanel(setting,requested) else null}
                    "volume"->integer(c,"percent")?.takeIf{it in 0..100}?.let{AirDeviceCommand.Volume(it)}
                    "website"->str(c,"url")?.takeIf{AirPhoneGrammar.validWebsite(it)==it}?.let{AirDeviceCommand.Website(it)}
                    "mapSearch"->str(c,"query")?.takeIf{AirPhoneGrammar.validMapQuery(it)}?.let{AirDeviceCommand.MapSearch(it)}
                    "webSearch"->{val query=str(c,"query");val browser=str(c,"browser");if(query!=null&&browser!=null&&browser in AirPhoneGrammar.webBrowsers&&AirPhoneGrammar.validWebQuery(query))AirDeviceCommand.WebSearch(query,browser) else null}
                    "musicSearch"->{val query=str(c,"query");val player=str(c,"player");if(query!=null&&player!=null&&AirPhoneGrammar.validMediaQuery(query)&&player in AirPhoneGrammar.mediaPlayers)AirDeviceCommand.MusicSearch(query,player) else null}
                    "media"->str(c,"action")?.takeIf{it in setOf("play","pause","next","previous")}?.let{AirDeviceCommand.Media(it)}
                    else->null
                }
                if(command==null){promise.reject("COMMAND","Unsupported or invalid phone command.");return@post}
                promise.resolve(AirPhoneControlEngine.execute(if(command is AirDeviceCommand.SettingsPanel)activity else ctx,command))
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
