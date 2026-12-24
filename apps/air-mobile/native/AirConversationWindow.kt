package com.veylqon.air

import java.util.Locale

/** Volatile, bounded permission to take follow-up speech turns. Main thread only. */
internal class AirConversationWindow {
    private var deadline=0L
    private var silentAttempts=0
    private var microphoneRecoveries=0
    private var repeatedWakeAttempts=0

    fun open(now:Long){deadline=now+90000L;resetAttempts()}
    fun active(now:Long)=deadline!=0L&&now<deadline
    fun expired(now:Long)=deadline!=0L&&now>=deadline
    fun canListen(now:Long)=active(now)
    fun recordTurn(now:Long){if(active(now)){deadline=now+90000L;resetAttempts()}}
    // Android recognition sessions may end after short silence. Keep the
    // visible, authorized conversation open for a few fresh capture windows,
    // never renew the absolute inactivity deadline on empty recognitions.
    fun retryAfterSilence(now:Long):Boolean {
        if(!active(now)||silentAttempts>=4)return false
        silentAttempts++
        return true
    }
    // Android recognizer readiness and microphone arbitration can fail briefly.
    // A finite recovery budget keeps the original deadline intact and stops
    // even when the OS never reports that speech recognition became ready.
    fun retryMicrophone(now:Long):Boolean {
        if(!active(now)||microphoneRecoveries>=2)return false
        microphoneRecoveries++
        return true
    }
    fun retryWakeOnly(now:Long):Boolean {
        if(!active(now)||repeatedWakeAttempts>=2)return false
        repeatedWakeAttempts++
        return true
    }
    private fun resetAttempts(){silentAttempts=0;microphoneRecoveries=0;repeatedWakeAttempts=0}
    fun close(){deadline=0L;resetAttempts()}
    companion object {
        // The wake detector is independent of the visible HUD. Idle and
        // retry states never create an overlay; active turns reveal it.
        fun showHud(phase:String):Boolean=phase in setOf("release","greeting","command","followup","reply","handoff")
        private val namedWake=setOf("HEY_AIR","HELLO_AIR","HI_AIR","WAKE_UP_AIR","AIR_WAKE_UP")
        private val shortWake=setOf("AIR","WAKE_UP")
        // KWS output is a fixed tag, never a free-form action. Keep short,
        // ambiguous triggers opt-in and reject unknown/concatenated tags.
        fun acceptsWakeTag(raw:String,allowBare:Boolean):Boolean {
            val tag=raw.trim().removePrefix("@").uppercase(Locale.ROOT).replace(' ','_')
            return tag in namedWake||(allowBare&&tag in shortWake)
        }
        // A wake phrase alone may be the tail of the utterance. It is not
        // a command, does not renew the inactivity deadline, and must not
        // get sent to the model. Actual commands with prefixes are retained.
        fun isWakeOnly(text:String):Boolean {
            val normalized=text.lowercase(Locale.ROOT).trim().replace(Regex("[.!?]+$"),"").replace(Regex("\\s+")," ")
            return normalized in setOf("air","hey air","hello air","hi air","air wake up","wake up air","wake up")
        }
        fun microphoneRetryDelay(attempt:Int):Long?=longArrayOf(1000L,2500L,5000L,10000L).getOrNull(attempt)
        // Exact local phrase; never let model output issue a sleep/control action.
        fun isSleepCommand(text:String):Boolean {
            val normalized=text.lowercase(Locale.ROOT).trim().replace(Regex("[.!?]+$"),"").replace(Regex("\\s+")," ")
            return normalized in setOf("sleep","go to sleep","air go to sleep","go to sleep air","stop listening","stop talking","stop talking air","stop listening air","air stop listening","good night air","air sleep","sleep air","सो जाओ","ಸಾಕು ಕೇಳಬೇಡ")
        }
    }
}
