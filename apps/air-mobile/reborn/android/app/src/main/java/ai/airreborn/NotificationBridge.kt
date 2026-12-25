package ai.airreborn

import android.app.PendingIntent
import android.app.RemoteInput
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.SystemClock
import java.util.UUID

object NotificationBridge {
    val supported=linkedMapOf("com.whatsapp" to "WhatsApp","com.whatsapp.w4b" to "WhatsApp Business","org.telegram.messenger" to "Telegram","com.instagram.android" to "Instagram")
    data class Notice(val id:String,val key:String,val app:String,val recipient:String,val action:PendingIntent?,val inputs:Array<RemoteInput>,val until:Long)
    @Volatile private var notice:Notice?=null
    fun current()=notice?.takeIf{SystemClock.elapsedRealtime()<it.until}
    fun receive(key:String,app:String,recipient:String,action:PendingIntent?,inputs:Array<RemoteInput>){
        notice=Notice(UUID.randomUUID().toString(),key,app,recipient.take(100),action,inputs,SystemClock.elapsedRealtime()+300000)
    }
    fun remove(key:String){if(notice?.key==key)notice=null}
    fun clear(){notice=null}
    fun reply(ctx:Context,id:String,text:String):ActionResult{
        val n=current()?:return ActionResult("No current notification reply is available.",false)
        if(n.id!=id||n.action==null||n.inputs.isEmpty()||n.recipient.isBlank()||text.length !in 1..500)return ActionResult("Notification changed or cannot be replied to.",false)
        if(ctx.getSystemService(android.app.KeyguardManager::class.java).isDeviceLocked)return ActionResult("Unlock the phone before replying.",false)
        val actual=n.inputs.filter{it.allowFreeFormInput}
        if(actual.size!=1)return ActionResult("Ambiguous notification input.",false)
        // Consume before dispatch; never retry automatically.
        notice=null
        return try{
            val fill=Intent();RemoteInput.addResultsToIntent(actual.toTypedArray(),fill,Bundle().apply{putCharSequence(actual.single().resultKey,text)})
            n.action.send(ctx,0,fill);ActionResult("Reply handed to ${n.app}, sir. Delivery is not confirmed.")
        }catch(e:Exception){ActionResult("Reply dispatch could not be confirmed. No automatic retry.",false)}
    }
}
