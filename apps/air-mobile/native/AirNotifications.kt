package com.veylqon.air

import android.app.Activity
import android.app.AlertDialog
import android.app.Notification
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.RemoteInput
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.media.AudioManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.os.SystemClock
import android.provider.Settings
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager
import java.util.UUID

internal object AirNotificationConsent {
    private const val PREFS="air-notifications-v1"
    fun grant(ctx:Context):Boolean=try{
        val name=ComponentName(ctx,AirNotificationListener::class.java)
        if(Build.VERSION.SDK_INT>=27)(ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).isNotificationListenerAccessGranted(name)
        else Settings.Secure.getString(ctx.contentResolver,"enabled_notification_listeners").orEmpty().split(":").any{ComponentName.unflattenFromString(it)==name}
    }catch(_:Exception){false}
    fun enabled(ctx:Context,account:String,pkg:String):Boolean=
        AirAccountGate.allows(account)&&pkg in AirNotificationPolicy.apps&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getBoolean("$account:$pkg",false)
    fun set(ctx:Context,account:String,pkg:String,value:Boolean):Boolean=
        AirAccountGate.allows(account)&&pkg in AirNotificationPolicy.apps&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).edit().putBoolean("$account:$pkg",value).commit()
    fun spoken(ctx:Context,account:String):Boolean=
        AirAccountGate.allows(account)&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).getBoolean("$account:spoken",false)
    fun setSpoken(ctx:Context,account:String,value:Boolean):Boolean=
        AirAccountGate.allows(account)&&ctx.getSharedPreferences(PREFS,Context.MODE_PRIVATE).edit().putBoolean("$account:spoken",value).commit()
    fun mayAnnounce(ctx:Context,account:String,pkg:String):Boolean=try{
        grant(ctx)&&enabled(ctx,account,pkg)&&spoken(ctx,account)&&AirPhoneConsent.unlocked(ctx)&&
          (ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).currentInterruptionFilter==NotificationManager.INTERRUPTION_FILTER_ALL&&
          (ctx.getSystemService(Context.AUDIO_SERVICE) as AudioManager).ringerMode==AudioManager.RINGER_MODE_NORMAL
    }catch(_:Exception){false}
}

/** The OS binds this service only after the user grants Notification access.
 * No body/extras text read during automatic notifications, no persistence,
 * network, model input or logs. Eligibility uses package/category/flags only.
 */
class AirNotificationListener:NotificationListenerService(){
    companion object{
        @Volatile internal var connected:AirNotificationListener?=null
            private set
    }
    private var seenAccount=""
    private val seen=linkedSetOf<String>()
    private var lastAnnouncement=0L
    override fun onListenerConnected(){super.onListenerConnected();connected=this;seen.clear();seenAccount="";lastAnnouncement=0}
    override fun onListenerDisconnected(){if(connected===this)connected=null;seen.clear();super.onListenerDisconnected()}
    override fun onDestroy(){if(connected===this)connected=null;seen.clear();super.onDestroy()}
    internal fun eligible(sbn:StatusBarNotification,account:String):Boolean{
        val n=sbn.notification?:return false
        return AirNotificationConsent.grant(this)&&AirNotificationPolicy.eligible(
            sbn.packageName,AirNotificationConsent.enabled(this,account,sbn.packageName),AirPhoneConsent.unlocked(this),
            sbn.user==Process.myUserHandle(),n.category==Notification.CATEGORY_MESSAGE,
            n.visibility==Notification.VISIBILITY_SECRET,n.flags and Notification.FLAG_GROUP_SUMMARY!=0,
            n.flags and Notification.FLAG_ONGOING_EVENT!=0)
    }
    override fun onNotificationPosted(sbn:StatusBarNotification,rankingMap:RankingMap){
        val account=AirAccountGate.account()
        if(account!=seenAccount){seen.clear();seenAccount=account;lastAnnouncement=0}
        if(!eligible(sbn,account)||!AirNotificationConsent.mayAnnounce(this,account,sbn.packageName))return
        val ranking=Ranking()
        if(!rankingMap.getRanking(sbn.key,ranking)||ranking.importance<NotificationManager.IMPORTANCE_DEFAULT)return
        if(!seen.add(sbn.key))return
        while(seen.size>64)seen.remove(seen.first())
        val now=SystemClock.elapsedRealtime()
        if(lastAnnouncement!=0L&&now-lastAnnouncement<8_000L)return
        lastAnnouncement=now
        announceAirNotification(account,sbn.packageName)
    }
    override fun onNotificationRemoved(sbn:StatusBarNotification){seen.remove(sbn.key)}
    internal fun active(account:String):List<StatusBarNotification>{
        if(!AirAccountGate.allows(account)||!AirPhoneConsent.unlocked(this)||!AirNotificationConsent.grant(this)||connected!==this)return emptyList()
        return try{activeNotifications.orEmpty().filter{eligible(it,account)}.sortedByDescending{it.postTime}.take(20)}catch(_:Exception){emptyList()}
    }
}
private data class AirReplyAction(val pending:PendingIntent,val input:RemoteInput)
private fun replyAction(sbn:StatusBarNotification):AirReplyAction?{
    // Require an unambiguous app-provided text-only Reply action. On older
    // Android versions where semantics cannot be checked, offer no send.
    if(Build.VERSION.SDK_INT<28)return null
    val actions=sbn.notification.actions.orEmpty().mapNotNull{action->
        if(action.semanticAction!=Notification.Action.SEMANTIC_ACTION_REPLY||(Build.VERSION.SDK_INT>=29&&action.isContextual))return@mapNotNull null
        val pi=action.actionIntent?:return@mapNotNull null
        if(pi.creatorPackage!=sbn.packageName||(Build.VERSION.SDK_INT>=31&&pi.isImmutable))return@mapNotNull null
        val input=action.remoteInputs?.singleOrNull()?.takeIf{it.allowFreeFormInput&&it.resultKey.isNotBlank()&&!it.isDataOnly}?:return@mapNotNull null
        AirReplyAction(pi,input)
    }
    return actions.singleOrNull()
}

// Only selected titles are exposed on the unlocked, foreground review screen,
// and only as untrusted display strings. We do not inspect incoming message text.
private fun titleOf(sbn:StatusBarNotification)=AirNotificationPolicy.cleanTitle(sbn.notification.extras?.getCharSequence(Notification.EXTRA_TITLE)?.toString())
class AirNotificationsModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener{
    override fun getName()="AirNotifications"
    private val main=Handler(Looper.getMainLooper())
    private data class Ticket(val account:String,val key:String,val time:Long,val pkg:String,val title:String,val action:AirReplyAction,val deadline:Long)
    private val tickets=mutableMapOf<String,Ticket>()
    private var review:AlertDialog?=null
    private var reviewPromise:Promise?=null
    init{ctx.addLifecycleEventListener(this)}
    private fun visible(account:String):Activity?=ctx.currentActivity?.takeIf{
        !it.isFinishing&&ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED&&AirAccountGate.allows(account)&&AirPhoneConsent.unlocked(ctx)
    }
    private fun cancelReview(){review?.dismiss();review=null;reviewPromise?.resolve(false);reviewPromise=null;tickets.clear()}
    override fun onHostResume(){}
    override fun onHostPause(){cancelReview()}
    override fun onHostDestroy(){cancelReview()}
    override fun invalidate(){main.post{cancelReview()};ctx.removeLifecycleEventListener(this);super.invalidate()}
    @ReactMethod fun status(account:String,p:Promise){main.post{
        if(visible(account)==null){p.reject("SESSION","Unlock AIR and sign in first.");return@post}
        p.resolve(Arguments.createMap().apply{
            putBoolean("granted",AirNotificationConsent.grant(ctx))
            putBoolean("connected",AirNotificationListener.connected!=null)
            putBoolean("spoken",AirNotificationConsent.spoken(ctx,account))
            putMap("apps",Arguments.createMap().apply{for(pkg in AirNotificationPolicy.apps.keys)putBoolean(pkg,AirNotificationConsent.enabled(ctx,account,pkg))})
        })
    }}
    @ReactMethod fun openSettings(account:String,p:Promise){main.post{
        val activity=visible(account)
        if(activity==null){p.reject("SESSION","Open unlocked AIR.");return@post}
        try{activity.startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS));p.resolve(true)}catch(_:Exception){p.reject("SETTINGS","Open Android Settings and search for Notification access.")}
    }}
    @ReactMethod fun enableApp(account:String,pkg:String,value:Boolean,p:Promise){main.post{
        if(visible(account)==null||value&&!AirNotificationConsent.grant(ctx)||pkg !in AirNotificationPolicy.apps){p.reject("CONSENT","Grant Notification access in Android and choose a supported app.");return@post}
        cancelReview();p.resolve(AirNotificationConsent.set(ctx,account,pkg,value))
    }}
    @ReactMethod fun enableSpeech(account:String,value:Boolean,p:Promise){main.post{
        if(visible(account)==null||value&&!AirNotificationConsent.grant(ctx)){p.reject("CONSENT","Grant Notification access in Android first.");return@post}
        p.resolve(AirNotificationConsent.setSpoken(ctx,account,value))
    }}
    @ReactMethod fun listReplies(account:String,p:Promise){main.post{
        if(visible(account)==null||!AirNotificationConsent.grant(ctx)){p.reject("CONSENT","Open AIR, unlock and grant Notification access.");return@post}
        if(review!=null){p.reject("REVIEW","Finish your current reply review.");return@post}
        tickets.clear()
        val listener=AirNotificationListener.connected
        if(listener==null){p.reject("UNAVAILABLE","Android has not connected the Notification access service.");return@post}
        val rows=Arguments.createArray()
        for(sbn in listener.active(account)){
            val title=titleOf(sbn)?:continue
            val action=replyAction(sbn)?:continue
            val id=UUID.randomUUID().toString()
            val ticket=Ticket(account,sbn.key,sbn.postTime,sbn.packageName,title,action,SystemClock.elapsedRealtime()+90_000L)
            tickets[id]=ticket
            main.postDelayed({if(tickets[id]===ticket)tickets.remove(id)},90_000L)
            rows.pushMap(Arguments.createMap().apply{
                putString("id",id);putString("app",AirNotificationPolicy.apps.getValue(sbn.packageName));putString("title",title);putDouble("postedAt",sbn.postTime.toDouble())
            })
        }
        p.resolve(rows)
    }}
    private fun stillCurrent(t:Ticket):Boolean{
        if(SystemClock.elapsedRealtime()>=t.deadline||visible(t.account)==null||!AirNotificationConsent.enabled(ctx,t.account,t.pkg)||!AirNotificationConsent.grant(ctx))return false
        return AirNotificationListener.connected?.active(t.account)?.any{
            it.key==t.key&&it.packageName==t.pkg&&it.postTime==t.time&&titleOf(it)==t.title&&replyAction(it)?.let{a->a.pending==t.action.pending&&a.input.resultKey==t.action.input.resultKey}==true
        }==true
    }
    @ReactMethod fun reviewReply(account:String,id:String,raw:String,p:Promise){main.post{
        val activity=visible(account)
        val text=AirNotificationPolicy.replyText(raw)
        if(activity==null||text==null||review!=null){p.reject("REVIEW","Open unlocked AIR and enter a message of up to 500 characters.");return@post}
        val ticket=tickets.remove(id)
        tickets.clear()
        if(ticket==null||ticket.account!=account||!stillCurrent(ticket)){p.reject("STALE","This notification changed or expired. Refresh and select it again.");return@post}
        // Native dialog is the final send confirmation, not a JS/model flag.
        reviewPromise=p
        val dialog=AlertDialog.Builder(activity).setTitle("Review notification reply")
            .setMessage("App: ${AirNotificationPolicy.apps.getValue(ticket.pkg)}\nConversation: ${ticket.title}\n\nMessage:\n$text\n\nVerify the conversation name; Android only supplies the notification title. Send exactly this text?")
            .setNegativeButton("Cancel"){_,_->finish(false)}
            .setPositiveButton("Send reply"){_,_->
                if(!stillCurrent(ticket)){finishError("Notification changed. No reply sent.");return@setPositiveButton}
                try{
                    val intent=Intent()
                    val bundle=Bundle().apply{putCharSequence(ticket.action.input.resultKey,text)}
                    RemoteInput.addResultsToIntent(arrayOf(ticket.action.input),intent,bundle)
                    if(Build.VERSION.SDK_INT>=28)RemoteInput.setResultsSource(intent,RemoteInput.SOURCE_FREE_FORM_INPUT)
                    ticket.action.pending.send(ctx,0,intent)
                    finish(true)
                }catch(_:Exception){finishError("Android could not hand off the reply. Check the messaging app before trying again.")}
            }.create()
        dialog.setOnCancelListener{finish(false)}
        dialog.setOnDismissListener{if(review===dialog)finish(false)}
        review=dialog
        try{
            dialog.show()
            main.postDelayed({if(review===dialog)cancelReview()},maxOf(1L,ticket.deadline-SystemClock.elapsedRealtime()))
        }catch(_:Exception){finishError("Could not open reply confirmation.")}
    }}
    private fun finish(result:Boolean){review=null;reviewPromise?.resolve(result);reviewPromise=null}
    private fun finishError(message:String){review=null;reviewPromise?.reject("REPLY",message);reviewPromise=null}
}
class AirNotificationsPackage:ReactPackage{
    override fun createNativeModules(reactContext:ReactApplicationContext)=listOf<NativeModule>(AirNotificationsModule(reactContext))
    override fun createViewManagers(reactContext:ReactApplicationContext)=emptyList<ViewManager<*,*>>()
}
