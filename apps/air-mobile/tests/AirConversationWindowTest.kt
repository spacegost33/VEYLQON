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
    check(!w.retryAfterSilence(92001))
    w.open(100)
    repeat(4){check(w.retryAfterSilence(100L+(it+1)*15000L))}
    check(!w.retryAfterSilence(75100))
    // Silence must not extend the original 90-second bound.
    check(w.expired(90100))
    w.open(100)
    check(w.retryAfterSilence(200))
    w.recordTurn(300)
    repeat(4){check(w.retryAfterSilence(400L+it))}
    check(!w.retryAfterSilence(500))
    w.close()
    w.open(100)
    check(w.retryMicrophone(150))
    check(w.retryMicrophone(200))
    check(!w.retryMicrophone(250))
    check(w.retryWakeOnly(350))
    check(w.retryWakeOnly(450))
    check(!w.retryWakeOnly(550))
    // Recovery/wake echoes never keep AIR awake beyond the user's original
    // inactivity limit, and a genuine command renews the separate budgets.
    check(w.expired(90100))
    check(!w.retryMicrophone(90100))
    check(!w.retryWakeOnly(90100))
    w.open(100)
    check(w.retryMicrophone(110))
    check(w.retryMicrophone(120))
    check(w.retryWakeOnly(130))
    check(w.retryWakeOnly(140))
    w.recordTurn(150)
    check(w.retryMicrophone(200))
    check(w.retryWakeOnly(200))
    w.close()
    check(!w.retryMicrophone(201))
    check(!w.retryWakeOnly(201))
    (0..3).zip(listOf(1000L,2500L,5000L,10000L)).forEach { (attempt,delay)->check(AirConversationWindow.microphoneRetryDelay(attempt)==delay) }
    check(AirConversationWindow.microphoneRetryDelay(4)==null)
    check(AirConversationWindow.microphoneRetryDelay(-1)==null)
    for(tag in listOf("HEY_AIR","@hello_air","hi air","WAKE_UP_AIR","air wake up")){
        check(AirConversationWindow.acceptsWakeTag(tag,false))
        check(AirConversationWindow.acceptsWakeTag(tag,true))
    }
    for(tag in listOf("AIR","@wake_up")){
        check(!AirConversationWindow.acceptsWakeTag(tag,false))
        check(AirConversationWindow.acceptsWakeTag(tag,true))
    }
    for(tag in listOf("PAIR","HEIR","HERE","HEY_AIR_AND_RUN","AIR_OPEN_INSTAGRAM","wake up to air","hello there","AIR.","","@AIR!")){
        check(!AirConversationWindow.acceptsWakeTag(tag,false))
        check(!AirConversationWindow.acceptsWakeTag(tag,true))
    }
    listOf("Hey AIR.","Hello AIR","Air","wake up","AIR wake up","Hi AIR!").forEach{check(AirConversationWindow.isWakeOnly(it))}
    listOf("Hey AIR, open Instagram","Wake up AIR set alarm","hello there","air quality","AIR go to sleep").forEach{check(!AirConversationWindow.isWakeOnly(it))}
    check(AirConversationWindow.isSleepCommand("Go to sleep!"))
    check(AirConversationWindow.isSleepCommand(" AIR   STOP LISTENING "))
    check(!AirConversationWindow.isSleepCommand("When should I go to sleep?"))
    check(!AirConversationWindow.isSleepCommand("Set an alarm then go to sleep"))
    listOf("wake","starting","paused","retry","suspended","off","health","unknown").forEach{check(!AirConversationWindow.showHud(it))}
    listOf("release","greeting","command","followup","reply","handoff").forEach{check(AirConversationWindow.showHud(it))}
    println("AIR conversation window and active-only HUD: all checks passed")
}
