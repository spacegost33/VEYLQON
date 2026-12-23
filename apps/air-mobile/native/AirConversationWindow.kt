package com.veylqon.air

import java.util.Locale

/** Volatile, bounded permission to take follow-up speech turns. Main thread only. */
internal class AirConversationWindow {
    private var deadline=0L
    private var turns=0
    fun open(now:Long){deadline=now+90000L;turns=0}
    fun active(now:Long)=deadline!=0L&&now<deadline
    fun expired(now:Long)=deadline!=0L&&now>=deadline
    fun canListen(now:Long)=active(now)&&turns<6
    fun recordTurn(){if(deadline!=0L)turns++}
    fun close(){deadline=0L;turns=0}
    companion object {
        // Exact local phrase; never let model output issue a sleep/control action.
        fun isSleepCommand(text:String):Boolean {
            val normalized=text.lowercase(Locale.ROOT).trim().replace(Regex("[.!?]+$"),"").replace(Regex("\\s+")," ")
            return normalized in setOf("sleep","go to sleep","air go to sleep","go to sleep air","stop listening","stop listening air","air stop listening","good night air","air sleep","sleep air","सो जाओ","ಸಾಕು ಕೇಳಬೇಡ")
        }
    }
}
