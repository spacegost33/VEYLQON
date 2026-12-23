package com.veylqon.air

fun main() {
    val w=AirConversationWindow()
    check(!w.canListen(1000))
    w.open(1000)
    repeat(6) {
        check(w.canListen(1500L+it))
        w.recordTurn()
    }
    check(!w.canListen(1510))
    check(w.active(1510)) // Sixth reply may still finish before session closes.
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
    println("AIR conversation window: all checks passed")
}
