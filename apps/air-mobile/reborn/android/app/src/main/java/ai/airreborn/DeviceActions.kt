package ai.airreborn

import android.app.*
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CameraCharacteristics
import android.content.*
import android.net.Uri
import android.os.Build
import android.os.BatteryManager
import android.provider.AlarmClock
import android.provider.CalendarContract
import android.provider.Settings
import java.text.DateFormat
import java.util.Date
import java.util.UUID

data class ActionResult(val text:String,val proceed:Boolean=true)
class DeviceActions(private val ctx:Context){
    private fun launch(i:Intent,success:String):ActionResult=try {
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);ctx.startActivity(i);ActionResult(success)
    }catch(e:Exception){ActionResult("Unable to open that screen on this device.",false)}
    fun run(s:Step):ActionResult {
        return when(s.action){
            "greet"->ActionResult("Online, sir. How can I help?")
            "thanks"->ActionResult("Anytime, sir.")
            "capabilities"->ActionResult("Local phone commands, alarms, timers, reminders, browser search, arithmetic, optional cloud reasoning and reviewed code drafts. Standing by, sir.")
            "time"->ActionResult(DateFormat.getTimeInstance(DateFormat.SHORT).format(Date()))
            "date"->ActionResult(DateFormat.getDateInstance(DateFormat.FULL).format(Date()))
            "battery"->{val b=ctx.getSystemService(BatteryManager::class.java).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);ActionResult(if(b in 0..100)"Battery is $b percent." else "Battery level unavailable.")}
            "torch"->try{
                require(s.arg in setOf("on","off"))
                val manager=ctx.getSystemService(CameraManager::class.java)
                val id=manager.cameraIdList.firstOrNull{manager.getCameraCharacteristics(it).get(CameraCharacteristics.FLASH_INFO_AVAILABLE)==true}
                if(id==null)ActionResult("No supported flashlight on this device.",false)
                else{manager.setTorchMode(id,s.arg=="on");ActionResult("Flashlight ${s.arg} requested, sir.")}
            }catch(_:SecurityException){ActionResult("Flashlight permission is needed. Open AIR Device control setup.",false)}
            catch(_:Exception){ActionResult("Flashlight unavailable, sir.",false)}
            "workflow_open"->launch(Intent(ctx,WorkflowActivity::class.java),"Opening AIR Command Center, sir.")
            "home"->launch(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),"Home screen requested.")
            "open"->open(s.arg)
            "timer"->launch(Intent(AlarmClock.ACTION_SET_TIMER).putExtra(AlarmClock.EXTRA_LENGTH,s.number).putExtra(AlarmClock.EXTRA_SKIP_UI,false),"Timer request opened in your clock app. Check its display.")
            "alarm"->launch(Intent(AlarmClock.ACTION_SET_ALARM).putExtra(AlarmClock.EXTRA_HOUR,s.number/60).putExtra(AlarmClock.EXTRA_MINUTES,s.number%60).putExtra(AlarmClock.EXTRA_SKIP_UI,false),"Alarm request opened in your clock app. Check its display.")
            "calendar"->launch(Intent(Intent.ACTION_INSERT,CalendarContract.Events.CONTENT_URI).putExtra(CalendarContract.Events.TITLE,s.arg),"Calendar draft opened. Review and save it in Calendar.")
            "reminder"->remind(s.arg)
            "settings"->{val action=when(s.arg){"wifi"->if(Build.VERSION.SDK_INT>=29)Settings.Panel.ACTION_WIFI else Settings.ACTION_WIFI_SETTINGS;"bluetooth"->Settings.ACTION_BLUETOOTH_SETTINGS;else->if(Build.VERSION.SDK_INT>=29)Settings.Panel.ACTION_INTERNET_CONNECTIVITY else Settings.ACTION_WIRELESS_SETTINGS};launch(Intent(action),"Opened settings request. Android requires you to change this control yourself.")}
            "search"->launch(Intent(Intent.ACTION_VIEW,Uri.parse("https://www.google.com/search?q="+Uri.encode(s.arg))),"Browser search requested.")
            "music"->launch(Intent(Intent.ACTION_VIEW,Uri.parse("https://www.youtube.com/results?search_query="+Uri.encode(s.arg))),"Music search requested. Playback is not confirmed.")
            "unsupported"->ActionResult("I cannot verify this action: ${s.arg}. I will not claim it is complete.",false)
            else->ActionResult("This action is not supported locally.",false)
        }
    }
    private fun open(name:String):ActionResult {
        val pm=ctx.packageManager; val q=Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val aliases=mapOf("ಇನ್ಸ್ಟಾಗ್ರಾಮ್" to "Instagram","ಇನ್‌ಸ್ಟಾಗ್ರಾಂ" to "Instagram","ಕ್ರೋಮ್" to "Chrome","ಕ್ರೋಮ" to "Chrome","व्हाट्सऐप" to "WhatsApp","इंस्टाग्राम" to "Instagram","क्रोम" to "Chrome")
        val target=aliases[name]?:name
        val matches=pm.queryIntentActivities(q,0).filter{it.loadLabel(pm).toString().equals(target,true)}.distinctBy{it.activityInfo.packageName}
        if(matches.size!=1)return ActionResult(if(matches.isEmpty())"I could not find an installed app named $name." else "More than one app has that name. Specify which one.",false)
        val a=matches.single().activityInfo
        return launch(Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER).setClassName(a.packageName,a.name),"Open request sent to $name.")
    }
    private fun remind(arg:String):ActionResult{
        val m=Regex("^(?:to )?(.{1,200}) in ([0-9]+) (minutes?|hours?)$").matchEntire(arg)
            ?:return ActionResult("Tell me what to remind you about and in how many minutes or hours.",false)
        val amount=m.groupValues[2].toLongOrNull()?:0
        val mins=if(m.groupValues[3].startsWith("hour"))amount*60 else amount
        if(mins !in 1..10080)return ActionResult("Please choose a time between 1 minute and 7 days.",false)
        val nm=ctx.getSystemService(NotificationManager::class.java)
        if(!nm.areNotificationsEnabled())return ActionResult("Enable AIR notifications before setting reminders.",false)
        val id=UUID.randomUUID().toString()
        val intent=Intent(ctx,ReminderReceiver::class.java).setData(Uri.parse("airlab://reminder/$id")).putExtra("title",m.groupValues[1])
        val pi=PendingIntent.getBroadcast(ctx,0,intent,PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
        ctx.getSystemService(AlarmManager::class.java).setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,System.currentTimeMillis()+mins*60000L,pi)
        return ActionResult("Reminder scheduled in $mins minutes. Android may delay delivery while the phone is idle.")
    }
}
class ReminderReceiver:BroadcastReceiver(){
    override fun onReceive(context:Context,intent:Intent){
        val nm=context.getSystemService(NotificationManager::class.java)
        nm.createNotificationChannel(NotificationChannel("air_reminders","AIR reminders",NotificationManager.IMPORTANCE_HIGH))
        val title=intent.getStringExtra("title")?.take(200)?:return
        nm.notify(intent.data.toString().hashCode(),Notification.Builder(context,"air_reminders").setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("AIR reminder").setContentText(title).setAutoCancel(true).build())
    }
}
