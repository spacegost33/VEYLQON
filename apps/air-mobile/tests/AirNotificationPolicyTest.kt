package com.veylqon.air

fun main(){
    val p=AirNotificationPolicy
    check(p.eligible("com.whatsapp",true,true,true,true,false,false,false))
    check(!p.eligible("com.bank.example",true,true,true,true,false,false,false))
    check(!p.eligible("com.whatsapp",false,true,true,true,false,false,false))
    check(!p.eligible("com.whatsapp",true,false,true,true,false,false,false))
    check(!p.eligible("com.whatsapp",true,true,false,true,false,false,false))
    check(!p.eligible("com.whatsapp",true,true,true,false,false,false,false))
    check(!p.eligible("com.whatsapp",true,true,true,true,true,false,false))
    check(!p.eligible("com.whatsapp",true,true,true,true,false,true,false))
    check(!p.eligible("com.whatsapp",true,true,true,true,false,false,true))
    check(p.cleanTitle("Ravi Kumar")=="Ravi Kumar")
    check(p.cleanTitle("5 new messages")==null)
    check(p.cleanTitle("WhatsApp")==null)
    check(p.cleanTitle("x\u202Ey")==null)
    check(p.cleanTitle("a".repeat(101))==null)
    check(p.replyText("Hi, thank you.")=="Hi, thank you.")
    check(p.replyText("a".repeat(501))==null)
    check(p.replyText("\u0000")==null)
    check(p.replyText("   ")==null)
    println("18 notification policy assertions passed")
}
