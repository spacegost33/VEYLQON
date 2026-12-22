package com.novax.health

import android.app.*
import android.annotation.SuppressLint
import android.bluetooth.*
import android.health.connect.*
import android.health.connect.datatypes.*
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
      manager.notify(221,builder.setContentTitle("VEYLQON Health").setContentText(if(intent.data!=null)"Your scheduled training is coming up." else "Time to check your daily training plan.")
        .setSmallIcon(android.R.drawable.ic_dialog_info).setContentIntent(open).setAutoCancel(true).build())
    } catch (_: SecurityException) {}
 }
}
class NovaReminder(context: ReactApplicationContext): ReactContextBaseJavaModule(context) {
 private var picker: Promise? = null
 init {
    context.addActivityEventListener(object: BaseActivityEventListener(){
        override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
            if(requestCode!=7154)return
            val p=picker ?: return
            picker=null
            val uri=data?.data
            if(resultCode!=Activity.RESULT_OK || uri==null || uri.scheme!="content"){p.reject("cancel","No file selected");return}
            Thread {
                try{
                    val bytes=java.io.ByteArrayOutputStream()
                    context.contentResolver.openInputStream(uri)!!.use { input ->
                        val buf=ByteArray(8192)
                        while(true){
                            val n=input.read(buf)
                            if(n<0)break
                            require(bytes.size()+n<=1500000){"Limit 1.5 MB"}
                            bytes.write(buf,0,n)
                        }
                    }
                    p.resolve(bytes.toString("UTF-8"))
                }catch(e:Exception){p.reject("read",e)}
            }.start()
        }
    })
 }
 @ReactMethod fun pickTrack(p:Promise){
    val a=reactApplicationContext.currentActivity
    if(a==null||picker!=null){p.reject("picker","Please retry");return}
    picker=p
    try{a.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),7154)}
    catch(e:Exception){picker=null;p.reject("picker",e)}
 }
 @ReactMethod fun health(kind:String,p:Promise){
    if(Build.VERSION.SDK_INT<34){p.reject("health","Requires Android 14 or later");return}
    try{HealthReader.read(reactApplicationContext,kind,p)}catch(e:Exception){p.reject("health",e)}
 }
 private var gatt:BluetoothGatt?=null
 @Volatile private var bpm=0
 @Volatile private var stamp=0L
 @ReactMethod fun heart(p:Promise){p.resolve(if(System.currentTimeMillis()-stamp<10000)bpm else 0)}
 @SuppressLint("MissingPermission")
 @ReactMethod fun paired(p:Promise){
    try{
        val result=Arguments.createArray()
        val manager=reactApplicationContext.getSystemService(BluetoothManager::class.java)
        manager?.adapter?.bondedDevices?.forEach { d ->
            result.pushMap(Arguments.createMap().apply{putString("id",d.address);putString("name",d.name?:"Sensor")})
        }
        p.resolve(result)
    }catch(e:Exception){p.reject("devices",e)}
 }
 @SuppressLint("MissingPermission")
 @ReactMethod fun connectHeart(address:String,p:Promise){
    try{
      gatt?.close();gatt=null;stamp=0L
      if(address.isEmpty()){p.resolve(true);return}
      val device=reactApplicationContext.getSystemService(BluetoothManager::class.java)?.adapter?.getRemoteDevice(address)?:error("Bluetooth unavailable")
      val serviceId=java.util.UUID.fromString("0000180d-0000-1000-8000-00805f9b34fb")
      val valueId=java.util.UUID.fromString("00002a37-0000-1000-8000-00805f9b34fb")
      gatt=device.connectGatt(reactApplicationContext,false,object:BluetoothGattCallback(){
        override fun onConnectionStateChange(g:BluetoothGatt,status:Int,newState:Int){
           if(newState==BluetoothProfile.STATE_CONNECTED)g.discoverServices()
           if(newState==BluetoothProfile.STATE_DISCONNECTED)stamp=0L
        }
        override fun onServicesDiscovered(g:BluetoothGatt,status:Int){
           val v=g.getService(serviceId)?.getCharacteristic(valueId)?:return
           if(!g.setCharacteristicNotification(v,true))return
           val d=v.getDescriptor(java.util.UUID.fromString("00002902-0000-1000-8000-00805f9b34fb"))?:return
           d.value=BluetoothGattDescriptor.ENABLE_NOTIFICATION_VALUE
           g.writeDescriptor(d)
        }
        override fun onCharacteristicChanged(g:BluetoothGatt,c:BluetoothGattCharacteristic){
            if(g!=gatt||c.uuid!=valueId)return
            val bytes=c.value?:return
            if(bytes.size<2)return
            val wide=(bytes[0].toInt() and 1)!=0
            if(wide&&bytes.size<3)return
            bpm=(bytes[1].toInt() and 255)+(if(wide)(bytes[2].toInt() and 255)*256 else 0)
            stamp=System.currentTimeMillis()
        }
      },BluetoothDevice.TRANSPORT_LE)
      p.resolve(true)
    }catch(e:Exception){p.reject("connect",e)}
 }
 override fun getName() = "NovaReminder"
 private fun eventIntent(id:String): PendingIntent {
    val ctx=reactApplicationContext
    return PendingIntent.getBroadcast(ctx,223,Intent(ctx,NovaReminderReceiver::class.java).setData(android.net.Uri.parse("novahealth://event/"+id)),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
 }
 @ReactMethod fun event(id:String,whenMs:Double,weekly:Boolean,p:Promise){
    try{
      val ctx=reactApplicationContext
      val alarms=ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
      val intent=eventIntent(id)
      alarms.cancel(intent)
      val pref=ctx.getSharedPreferences("events",Context.MODE_PRIVATE)
      pref.edit().remove(id).apply()
      if(whenMs>0){
        var t=whenMs.toLong()
        val week=7L*AlarmManager.INTERVAL_DAY
        if(weekly&&t<=System.currentTimeMillis())t+=((System.currentTimeMillis()-t)/week+1)*week
        require(t>System.currentTimeMillis()){"Reminder is in the past"}
        if(weekly)alarms.setInexactRepeating(AlarmManager.RTC_WAKEUP,t,week,intent)
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,t,intent)
        pref.edit().putBoolean(id,true).apply()
      }
      p.resolve(true)
    }catch(e:Exception){p.reject("alarm",e)}
 }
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
    val pref=ctx.getSharedPreferences("events",Context.MODE_PRIVATE)
    val alarms=ctx.getSystemService(Context.ALARM_SERVICE) as AlarmManager
    pref.all.keys.forEach { alarms.cancel(eventIntent(it)) }
    pref.edit().clear().apply()
    alarms.cancel(intentFor(ctx))
 }
}
class NovaReminderPackage: ReactPackage {
 override fun createNativeModules(context: ReactApplicationContext): List<NativeModule> = listOf(NovaReminder(context))
 override fun createViewManagers(context: ReactApplicationContext): List<ViewManager<in Nothing, in Nothing>> = emptyList()
}
@android.annotation.TargetApi(34)
private object HealthReader {
 fun read(ctx:Context,kind:String,p:Promise){
    when(kind){
      "STEPS" -> fetch(ctx,StepsRecord::class.java,p){it.count.toString()+" steps"}
      "DISTANCE" -> fetch(ctx,DistanceRecord::class.java,p){it.distance.inMeters.toInt().toString()+" m"}
      "HEART_RATE" -> fetch(ctx,HeartRateRecord::class.java,p){it.samples.lastOrNull()?.beatsPerMinute?.toString()?.plus(" bpm")?:"No samples"}
      "EXERCISE" -> fetch(ctx,ExerciseSessionRecord::class.java,p){it.title?.toString()?:"Exercise session"}
      else -> p.reject("type","Unknown data type")
    }
 }
 private fun <T:android.health.connect.datatypes.Record> fetch(ctx:Context,type:Class<T>,p:Promise,display:(T)->String){
    val manager=ctx.getSystemService(HealthConnectManager::class.java)?:error("Health Connect unavailable")
    val end=java.time.Instant.now()
    val range=TimeInstantRangeFilter.Builder().setStartTime(end.minusSeconds(86400)).setEndTime(end).build()
    val request=ReadRecordsRequestUsingFilters.Builder<T>(type).setTimeRangeFilter(range).setAscending(false).setPageSize(1).build()
    manager.readRecords(request,ctx.mainExecutor,object:android.os.OutcomeReceiver<ReadRecordsResponse<T>,HealthConnectException>{
       override fun onResult(result:ReadRecordsResponse<T>){p.resolve(result.records.firstOrNull()?.let(display)?:"No records in 24 h")}
       override fun onError(error:HealthConnectException){p.reject("health",error)}
    })
 }
}

class HealthUsageActivity: Activity(){
 override fun onCreate(savedInstanceState:android.os.Bundle?){
    super.onCreate(savedInstanceState)
    setContentView(android.widget.TextView(this).apply {
       setPadding(50,100,50,50)
       textSize=18f
       text="VEYLQON Health • Health Connect\n\nWhen you tap Read, VEYLQON requests the latest step, exercise, distance or heart rate sample from the past 24 hours. These samples are displayed on this device only. You can revoke each permission in Android Health Connect settings.\n\nGPS workouts are separate. Saved workouts sync to your VEYLQON account under your activity privacy settings."
    })
 }
}
