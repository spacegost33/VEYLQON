package com.veylqon.air

import java.util.Locale

/** Volatile, bounded permission to take follow-up speech turns. Main thread only. */
internal class AirConversationWindow {
    private var deadline=0L

    fun open(now:Long){deadline=now+90000L}
    fun active(now:Long)=deadline!=0L&&now<deadline
    fun expired(now:Long)=deadline!=0L&&now>=deadline
    fun canListen(now:Long)=active(now)
    fun recordTurn(now:Long){if(active(now))deadline=now+90000L}
    fun close(){deadline=0L}
    companion object {
        // The wake detector is independent of the visible HUD. Idle and
        // retry states never create an overlay; active turns reveal it.
        fun showHud(phase:String):Boolean=phase in setOf("release","greeting","command","followup","reply","handoff")
        // Exact local phrase; never let model output issue a sleep/control action.
        fun isSleepCommand(text:String):Boolean {
            val normalized=text.lowercase(Locale.ROOT).trim().replace(Regex("[.!?]+$"),"").replace(Regex("\\s+")," ")
            return normalized in setOf("sleep","go to sleep","air go to sleep","go to sleep air","stop listening","stop talking","stop talking air","stop listening air","air stop listening","good night air","air sleep","sleep air","सो जाओ","ಸಾಕು ಕೇಳಬೇಡ")
        }
    }
}
