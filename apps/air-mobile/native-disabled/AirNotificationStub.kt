package com.veylqon.air

import android.content.Context

/** Standard sideload build has no NotificationListenerService or React module. */
internal object AirNotificationPolicy {
    val apps:Map<String,String> = emptyMap()
}
internal object AirNotificationConsent {
    fun mayAnnounce(ctx:Context,account:String,pkg:String)=false
}
