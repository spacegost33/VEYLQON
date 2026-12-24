package com.veylqon.air

// Run using the Kotlin/JVM compiler against only the finite phone grammar.
fun main() {
    check(AirPhoneGrammar.parse("open Life OS") == AirDeviceCommand.Launch("veylqon life os"))
    check(AirPhoneGrammar.parse("open Shop") == AirDeviceCommand.Launch("veylqon shop"))
    check(AirPhoneGrammar.parse("open VEYLQON Learn") == AirDeviceCommand.Launch("veylqon learn"))
    check(AirPhoneGrammar.apps["veylqon life os"] == "com.novax.lifeos")
    check(AirPhoneGrammar.apps["veylqon shop"] == "com.veylqon.shop")
    check(AirPhoneGrammar.apps["veylqon learn"] == "com.veylqon.learn")
    check(AirPhoneGrammar.parse("set alarm at 6:30 AM then open Shop") == null)
    check(AirPhoneGrammar.parse("set alarm at 6:30 AM and open Shop") == null)
    check(AirPhoneGrammar.parse("set alarm at 6:30 AM; open Shop") == null)
    check(AirPhoneGrammar.parse("open com.example.unlisted") == null)
    check(AirPhoneGrammar.parse("do not open Shop") == null)
    check(AirPhoneGrammar.parse("set a timer for five minutes") == AirDeviceCommand.Timer(300))
    check(AirPhoneGrammar.parse("open Wi-Fi settings") == AirDeviceCommand.Launch("wifi settings"))
    check(AirPhoneGrammar.parse("open Bluetooth settings") == AirDeviceCommand.Launch("bluetooth settings"))
    check(AirPhoneGrammar.parse("open battery settings") == AirDeviceCommand.Launch("battery saver settings"))
    check(AirPhoneGrammar.parse("turn on wifi") == null)
    check(AirPhoneGrammar.parse("Could you set a five-minute timer") == AirDeviceCommand.Timer(300))
    check(AirPhoneGrammar.parse("start a 5 minute timer") == AirDeviceCommand.Timer(300))
    check(AirPhoneGrammar.parse("timer for five minutes") == AirDeviceCommand.Timer(300))
    check(AirPhoneGrammar.parse("could you not set a five minute timer") == null)
    check(AirPhoneGrammar.parse("timer for five minutes and open Shop") == null)
    println("21 Kotlin grammar assertions passed")
}
