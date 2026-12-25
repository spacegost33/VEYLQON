package ai.airreborn

import android.app.Notification
import android.content.Intent
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/** Private opt-in research. Does not read body, history, images, OTPs, or passwords;
 * only app identity and active free-form reply action of allowlisted messages. */
class NotificationLabService:NotificationListenerService(){
    override fun onNotificationPosted(sbn:StatusBarNotification){
        val app=NotificationBridge.supported[sbn.packageName]?:return
        if(Session(this).token()==null||!getSharedPreferences("air_control",MODE_PRIVATE).getBoolean("announcements",false))return
        if(!getSharedPreferences("air_control",MODE_PRIVATE).getBoolean("notify_"+sbn.packageName,false))return
        if(getSystemService(android.app.KeyguardManager::class.java).isDeviceLocked)return
        if(sbn.notification.flags and Notification.FLAG_GROUP_SUMMARY !=0)return
        val action=if(android.os.Build.VERSION.SDK_INT>=28) sbn.notification.actions?.filter{it.semanticAction==Notification.Action.SEMANTIC_ACTION_REPLY&&it.remoteInputs?.count{r->r.allowFreeFormInput}==1}?.singleOrNull() else null
        val title=sbn.notification.extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        NotificationBridge.receive(sbn.key,app,title,action?.actionIntent,action?.remoteInputs?:emptyArray())
        if(WakeService.running)sendBroadcast(Intent("ai.airreborn.NOTICE").setPackage(packageName).putExtra("app",app))
    }
    override fun onNotificationRemoved(sbn:StatusBarNotification){NotificationBridge.remove(sbn.key)}
    override fun onListenerDisconnected(){NotificationBridge.clear();super.onListenerDisconnected()}
    override fun onDestroy(){NotificationBridge.clear();super.onDestroy()}
}
