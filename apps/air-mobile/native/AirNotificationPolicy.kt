package com.veylqon.air

/** Pure policy; the notification body is deliberately not an input. */
internal object AirNotificationPolicy {
    val apps = linkedMapOf(
        "com.whatsapp" to "WhatsApp",
        "com.whatsapp.w4b" to "WhatsApp Business",
        "org.telegram.messenger" to "Telegram",
        "com.instagram.android" to "Instagram"
    )
    const val MAX_REPLY=500
    fun eligible(pkg:String,enabled:Boolean,unlocked:Boolean,personal:Boolean,message:Boolean,secret:Boolean,summary:Boolean,ongoing:Boolean)=
        pkg in apps && enabled && unlocked && personal && message && !secret && !summary && !ongoing
    fun cleanTitle(raw:String?):String? {
        val title=raw?.trim()?.takeIf{it.isNotEmpty()&&it.length<=100}?:return null
        // Reject hidden directional formatting/control characters, ambiguous
        // summary labels and bare app names instead of inventing a recipient.
        if(title.any{Character.isISOControl(it)||Character.getType(it)==Character.FORMAT.toInt()})return null
        if(title.lowercase() in apps.values.map{it.lowercase()} || Regex("(?i)^[0-9]+\\s+(?:new\\s+)?messages?.*").matches(title))return null
        return title
    }
    fun replyText(raw:String):String?=raw.takeIf{it.isNotBlank()&&it.length<=MAX_REPLY&&it.none{c->Character.isISOControl(c)&&c!='\n' || Character.getType(c)==Character.FORMAT.toInt()}}
}
