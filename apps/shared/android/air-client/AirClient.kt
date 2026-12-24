package com.veylqon.shared.airclient

import android.content.Intent
import android.net.Uri
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

/** A tap in a registered product can open central AIR. It cannot send commands or personal data. */
class AirClientModule(private val ctx: ReactApplicationContext) : ReactContextBaseJavaModule(ctx) {
    override fun getName() = "VeylqonAirClient"
    @ReactMethod fun open(promise: Promise) {
        val source = when (ctx.packageName) {
            "com.novax.health" -> "health"
            "com.novax.lifeos" -> "life"
            "com.veylqon.learn" -> "learn"
            "com.veylqon.shop", "com.veylqon.shop.preview" -> "shop"
            else -> null
        }
        val activity = ctx.currentActivity
        if (source == null || activity == null) {
            promise.reject("UNAVAILABLE", "Open the product before opening AIR")
            return
        }
        activity.runOnUiThread {
            try {
                if (activity.isFinishing || activity.isDestroyed) throw IllegalStateException()
                activity.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("veylqonair://air?service=$source")).setPackage("com.veylqon.air"))
                promise.resolve(true)
            } catch (_: Exception) {
                promise.reject("AIR_UNAVAILABLE", "Install or update the standalone VEYLQON AIR app")
            }
        }
    }
}
class AirClientPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(AirClientModule(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<*, *>> = emptyList()
}
