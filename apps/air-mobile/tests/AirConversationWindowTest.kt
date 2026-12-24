package com.veylqon.air

fun main() {
    val w=AirConversationWindow()
    check(!w.canListen(1000))
    w.open(1000)
    repeat(12) {
        check(w.canListen(1500L+it))
        w.recordTurn(1500L+it)
    }
    check(w.canListen(1512))
    check(w.active(1512)) // Follow-up remains active while speaking.
    w.close()
    check(!w.canListen(1511))
    w.open(2000)
    check(w.canListen(91999))
    check(w.expired(92000))
    check(!w.canListen(92000))
    w.close()
    check(!w.expired(92001))
    check(AirConversationWindow.isSleepCommand("Go to sleep!"))
    check(AirConversationWindow.isSleepCommand(" AIR   STOP LISTENING "))
    check(!AirConversationWindow.isSleepCommand("When should I go to sleep?"))
    check(!AirConversationWindow.isSleepCommand("Set an alarm then go to sleep"))
    listOf("wake","starting","paused","retry","suspended","off","health","unknown").forEach{check(!AirConversationWindow.showHud(it))}
    listOf("release","greeting","command","followup","reply","handoff").forEach{check(AirConversationWindow.showHud(it))}
    println("AIR conversation window and active-only HUD: all checks passed")
}
