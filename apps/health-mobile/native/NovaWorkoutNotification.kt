package com.novax.health

import android.content.Intent
import android.os.SystemClock
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.uimanager.ViewManager

// Local app-only updates to the existing Expo Location foreground service.
// This bridge neither creates a notification nor starts a second service.
class NovaWorkoutNotification(private val context: ReactApplicationContext) : ReactContextBaseJavaModule(context) {
    override fun getName(): String = "NovaWorkoutNotification"

    @ReactMethod
    fun update(title: String, body: String, elapsedMs: Double, ticking: Boolean, snapshotAt: Double, promise: Promise) {
        try {
            if (!elapsedMs.isFinite() || elapsedMs < 0 || elapsedMs > 86400000 || !snapshotAt.isFinite()) {
                promise.resolve(false)
                return
            }
            val event = Intent(context.packageName + ".WORKOUT_METRICS")
                .setPackage(context.packageName)
                .putExtra("title", title.take(100))
                .putExtra("body", body.take(240))
                .putExtra("elapsedMs", elapsedMs.toLong())
                .putExtra("ticking", ticking)
                .putExtra("sentAt", SystemClock.elapsedRealtime())
                .putExtra("snapshotAt", snapshotAt.toLong())
            context.sendBroadcast(event)
            promise.resolve(true)
        } catch (_: Exception) {
            // A display-only update must never interrupt or destroy the GPS draft.
            promise.resolve(false)
        }
    }
}

class NovaWorkoutNotificationPackage : ReactPackage {
    override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> =
        listOf(NovaWorkoutNotification(context))
    override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<in Nothing, in Nothing>> =
        emptyList()
}
