package com.veylqon.air

import android.app.Activity
import android.app.KeyguardManager
import android.app.role.RoleManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.os.PowerManager
import android.provider.Settings
import android.view.Gravity
import android.view.WindowManager
import android.widget.Button
import android.widget.LinearLayout
import android.widget.TextView
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

/**
 * An Android default assistant entry point, not a recognition provider.
 * Never forwards assist context, app text, screenshots, extras, commands or audio.
 * An external intent can at most open the regular AIR UI, never initiate an action.
 */
class AirAssistantActivity : Activity() {
    private fun unlocked(): Boolean {
        val keyguard=getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        val power=getSystemService(Context.POWER_SERVICE) as PowerManager
        return !keyguard.isKeyguardLocked && power.isInteractive
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if(intent?.action!=Intent.ACTION_ASSIST || !AirAssistantRole.isSelected(this)){
            finish();return
        }
        if(unlocked()){
            // Explicit own component, and a fresh intent. Inbound extras and
            // ClipData (including any Android assist content) are never used.
            val launch=Intent(Intent.ACTION_MAIN).setComponent(ComponentName(packageName,"com.veylqon.air.MainActivity"))
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            try { startActivity(launch) } catch(_:Exception) {}
            finish();return
        }
        // An OEM may invoke the assistant while locked. Only generic text is
        // eligible for display. Do not unlock, turn the screen on, listen, or
        // read account data. The user unlocks normally and invokes AIR again.
        if(Build.VERSION.SDK_INT>=27)setShowWhenLocked(true)
        else window.addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED)
        window.addFlags(WindowManager.LayoutParams.FLAG_SECURE)
        val layout=LinearLayout(this).apply{
            orientation=LinearLayout.VERTICAL
            gravity=Gravity.CENTER
            val inset=(28*resources.displayMetrics.density).toInt()
            setPadding(inset,inset,inset,inset)
            setBackgroundColor(Color.rgb(32,41,34))
        }
        layout.addView(TextView(this).apply{
            text="VEYLQON AIR"
            textSize=24f
            setTextColor(Color.rgb(238,241,232))
            gravity=Gravity.CENTER
        })
        layout.addView(TextView(this).apply{
            text="Unlock your phone, then invoke AIR again."
            textSize=16f
            setTextColor(Color.rgb(194,207,192))
            gravity=Gravity.CENTER
        })
        layout.addView(Button(this).apply{
            text="Close"
            setOnClickListener{finish()}
        })
        setContentView(layout)
    }
}

internal object AirAssistantRole {
    fun available(ctx:Context):Boolean = Build.VERSION.SDK_INT>=29&&try{
        ctx.getSystemService(RoleManager::class.java)?.isRoleAvailable(RoleManager.ROLE_ASSISTANT)==true
    }catch(_:Exception){false}

    fun isSelected(ctx:Context):Boolean = if(Build.VERSION.SDK_INT>=29){
        available(ctx)&&try{ctx.getSystemService(RoleManager::class.java)?.isRoleHeld(RoleManager.ROLE_ASSISTANT)==true}catch(_:Exception){false}
    }else {
        // Legacy Android's user-selected assist component. No settings write.
        try {
            val component=Settings.Secure.getString(ctx.contentResolver,"assistant")?.let{ComponentName.unflattenFromString(it)}
            component?.packageName==ctx.packageName&&component.className=="com.veylqon.air.AirAssistantActivity"
        }catch(_:Exception){false}
    }
}

class AirAssistantRoleModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),ActivityEventListener {
    private var pending:Promise?=null
    init{ctx.addActivityEventListener(this)}
    override fun getName()="AirAssistantRole"
    @ReactMethod fun getStatus(promise:Promise){
        promise.resolve(Arguments.createMap().apply{
            putBoolean("available",AirAssistantRole.available(ctx))
            putBoolean("selected",AirAssistantRole.isSelected(ctx))
            putBoolean("legacySettings",Build.VERSION.SDK_INT<29)
        })
    }
    private fun activity():Activity? {
        val a=ctx.currentActivity?:return null
        val lock=ctx.getSystemService(Context.KEYGUARD_SERVICE) as KeyguardManager
        if(lock.isKeyguardLocked||a.isFinishing||ctx.lifecycleState!=com.facebook.react.common.LifecycleState.RESUMED)return null
        return a
    }
    @ReactMethod fun requestRole(promise:Promise){
        UiThreadUtil.runOnUiThread{
            val a=activity()
            if(a==null){promise.reject("VISIBLE","Open AIR and unlock the phone to change your default assistant.");return@runOnUiThread}
            if(AirAssistantRole.isSelected(ctx)){promise.resolve(true);return@runOnUiThread}
            if(!AirAssistantRole.available(ctx)||Build.VERSION.SDK_INT<29){promise.reject("UNAVAILABLE","Assistant selection dialog unavailable. Use Android default app settings.");return@runOnUiThread}
            if(pending!=null){promise.reject("BUSY","Assistant selection is already open.");return@runOnUiThread}
            try{
                pending=promise
                val role=ctx.getSystemService(RoleManager::class.java)
                a.startActivityForResult(role.createRequestRoleIntent(RoleManager.ROLE_ASSISTANT),41731)
            }catch(_:Exception){pending=null;promise.reject("ROLE","Android could not open the assistant selection dialog.")}
        }
    }
    @ReactMethod fun openDefaultApps(promise:Promise){
        UiThreadUtil.runOnUiThread{
            val a=activity()
            if(a==null){promise.reject("VISIBLE","Open AIR and unlock the phone first.");return@runOnUiThread}
            try{
                a.startActivity(Intent(Settings.ACTION_MANAGE_DEFAULT_APPS_SETTINGS));promise.resolve(true)
            }catch(_:Exception){promise.reject("SETTINGS","Go to Android Settings > Apps > Default apps > Digital assistant app.")}
        }
    }
    override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
        if(requestCode==41731){
            val p=pending;pending=null
            p?.resolve(AirAssistantRole.isSelected(ctx))
        }
    }
    override fun onNewIntent(intent:Intent){}
    override fun invalidate(){
        ctx.removeActivityEventListener(this)
        pending?.reject("CANCELLED","AIR closed before Android returned the assistant selection.")
        pending=null
        super.invalidate()
    }
}

class AirAssistantRolePackage:ReactPackage {
    override fun createNativeModules(reactContext:ReactApplicationContext):List<NativeModule> = listOf(AirAssistantRoleModule(reactContext))
    override fun createViewManagers(reactContext:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
