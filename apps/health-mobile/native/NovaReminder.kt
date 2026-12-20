package com.novax.health

import android.app.*
import android.content.*
import android.os.Build
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.util.Calendar

private const val CHANNEL = "nova_daily"
private fun intentFor(context: Context) = PendingIntent.getBroadcast(context, 221,
    Intent(context, NovaReminderReceiver::class.java), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)

class NovaReminderReceiver: BroadcastReceiver() {
 override fun onReceive(context: Context, intent: Intent) {
    val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (!manager.areNotificationsEnabled()) return
    if (Build.VERSION.SDK_INT >= 26) manager.createNotificationChannel(NotificationChannel(CHANNEL,"Workout reminders",NotificationManager.IMPORTANCE_DEFAULT))
    val builder = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(context,CHANNEL) else Notification.Builder(context)
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
    val open = PendingIntent.getActivity(context,222,launch,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
    try {
      manager.notify(221,builder.setContentTitle("NOVA Health").setContentText("Time to check your daily training plan.")
        .setSmallIcon(android.R.drawable.ic_dialog_info).setContentIntent(open).setAutoCancel(true).build())
    } catch (_: SecurityException) {}
 }
}
class NovaReminder(context: ReactApplicationContext): ReactContextBaseJavaModule(context) {
 override fun getName() = "NovaReminder"
 @ReactMethod fun schedule(time: String,promise: Promise) {
    try {
      val parts = time.split(":")
      val next = Calendar.getInstance().apply {
        set(Calendar.HOUR_OF_DAY,parts[0].toInt());set(Calendar.MINUTE,parts[1].toInt())
        set(Calendar.SECOND,0);set(Calendar.MILLISECOND,0)
        if(timeInMillis<=System.currentTimeMillis()) add(Calendar.DAY_OF_YEAR,1)
      }
      val ctx = reactApplicationContext
      (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).setInexactRepeating(AlarmManager.RTC_WAKEUP,next.timeInMillis,AlarmManager.INTERVAL_DAY,intentFor(ctx))
      promise.resolve(true)
    } catch (e: Exception) { promise.reject("REMINDER",e) }
 }
 @ReactMethod fun cancel() {
    val ctx = reactApplicationContext
    (ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager).cancel(intentFor(ctx))
 }
}
class NovaReminderPackage: ReactPackage {
 override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(NovaReminder(context))
 override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<in Nothing, in Nothing>> = emptyList()
}
