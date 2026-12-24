package com.veylqon.air

import java.util.Locale

// Small, deterministic phone command grammar. This path is never driven by
// model responses or screen content. Background voice cannot create messages.
internal sealed class AirDeviceCommand {
    data class Alarm(val hour:Int,val minute:Int):AirDeviceCommand()
    data class Timer(val seconds:Int):AirDeviceCommand()
    data class Launch(val app:String):AirDeviceCommand()
    data class Media(val action:String):AirDeviceCommand()
    data class Clarify(val scope:String,val message:String):AirDeviceCommand()
}
internal object AirPhoneGrammar {
    val apps=mapOf(
        "spotify" to "com.spotify.music",
        "instagram" to "com.instagram.android",
        "youtube" to "com.google.android.youtube",
        "youtube music" to "com.google.android.apps.youtube.music",
        "whatsapp" to "com.whatsapp",
        "chrome" to "com.android.chrome",
        "veylqon health" to "com.novax.health",
        "veylqon life os" to "com.novax.lifeos",
        "veylqon learn" to "com.veylqon.learn",
        "veylqon shop" to "com.veylqon.shop",
        "clock" to "",
        "settings" to "",
        "wifi settings" to "",
        "bluetooth settings" to "",
        "display settings" to "",
        "sound settings" to "",
        "battery saver settings" to ""
    )
    val displayNames=mapOf("spotify" to "Spotify","instagram" to "Instagram","youtube" to "YouTube","youtube music" to "YouTube Music","whatsapp" to "WhatsApp","chrome" to "Chrome","veylqon health" to "VEYLQON Health","veylqon life os" to "VEYLQON Life OS","veylqon learn" to "VEYLQON Learn","veylqon shop" to "VEYLQON Shop","clock" to "Clock","settings" to "Settings","wifi settings" to "Wi-Fi settings","bluetooth settings" to "Bluetooth settings","display settings" to "Display settings","sound settings" to "Sound settings","battery saver settings" to "Battery saver settings")
    private val aliases=mapOf("health" to "veylqon health","veylqon" to "veylqon health","life os" to "veylqon life os","learn" to "veylqon learn","shop" to "veylqon shop","you tube" to "youtube","you tube music" to "youtube music","google chrome" to "chrome","android settings" to "settings","wi-fi settings" to "wifi settings","wi fi settings" to "wifi settings","battery settings" to "battery saver settings")
    private val nums=mapOf("zero" to 0,"one" to 1,"two" to 2,"three" to 3,"four" to 4,"five" to 5,"six" to 6,"seven" to 7,"eight" to 8,"nine" to 9,"ten" to 10,"eleven" to 11,"twelve" to 12,"thirteen" to 13,"fourteen" to 14,"fifteen" to 15,"sixteen" to 16,"seventeen" to 17,"eighteen" to 18,"nineteen" to 19,"twenty" to 20,"thirty" to 30,"forty" to 40,"fifty" to 50,"sixty" to 60,"ninety" to 90)
    private fun number(raw:String):Int? {
        if(Regex("[0-9]{1,4}").matches(raw))return raw.toIntOrNull()
        val p=raw.lowercase(Locale.ROOT).split(Regex("[ -]+"))
        if(p.size==1)return nums[p[0]]
        if(p.size==2){
            val a=nums[p[0]]?:return null
            val b=nums[p[1]]?:return null
            if(a>=20&&a%10==0&&b in 1..9)return a+b
        }
        return null
    }
    private fun alarmTime(raw:String):AirDeviceCommand.Alarm?{
        val n=raw.trim().lowercase(Locale.ROOT).replace(Regex("\\b(a|p)\\.?\\s*m\\.?$"),"$1m").replace(Regex("\\s+")," ")
        val am=Regex("(am|pm)$").find(n)?.groupValues?.get(1)
        val body=n.replace(Regex("\\s*(?:am|pm)$"),"").trim()
        val digits=Regex("([0-9]{1,2})[: ]([0-9]{2})").matchEntire(body)
        var h:Int;var m=0
        if(digits!=null){h=digits.groupValues[1].toInt();m=digits.groupValues[2].toInt();if(am==null&&h in 1..12&&!digits.groupValues[1].startsWith("0"))return null}
        else if(am!=null){
            val p=body.split(" ")
            h=number(p[0])?:return null
            if(p.size>1)m=number(p.drop(1).joinToString(" ").replace(Regex("^(?:oh|o)\\s+"),""))?:return null
        }else if(Regex("[0-9]{1,2}").matches(body)&&(body.toIntOrNull()?:0)>=13)h=body.toInt()
        else return null
        if(m !in 0..59)return null
        if(am!=null){if(h !in 1..12)return null;h=h%12+if(am=="pm")12 else 0}
        if(h !in 0..23)return null
        return AirDeviceCommand.Alarm(h,m)
    }
    fun parse(raw:String):AirDeviceCommand? {
        if(raw.length>1200||raw.any{it.code<32||it.code==127})return null
        val text=java.text.Normalizer.normalize(raw,java.text.Normalizer.Form.NFKC).trim().lowercase(Locale.ROOT)
            .replace(Regex("^(?:(?:hey|hello|hi)\\s+air|wake\\s+up\\s+air)\\b[,\\s:]+"),"")
            .replace(Regex("^(?:(?:can|could|would) you (?:please )?|please )"),"").replace(Regex("^please\\s+"),"").replace(Regex("\\s+")," ")
            .replace(Regex("[.?!]+$"),"").trim().replace(Regex("\\s+please$"),"").replace(Regex("\\s+for me$"),"").trim()
        // Compound commands must reach the visible app for its explicit
        // workflow review; no background execution of a partial step.
        if(Regex("\\b(?:and|then)\\b|;").containsMatchIn(text))return null
        Regex("(?:set\\s+(?:an?\\s+)?alarm\\s+(?:for|at)|alarm\\s+(?:for|at)|wake\\s+me\\s+at)\\s+(.+)").matchEntire(text)?.let{
            return alarmTime(it.groupValues[1])?:AirDeviceCommand.Clarify("alarm","Please tell me the exact alarm time, including AM or PM, or use a 24-hour time.")
        }
        (Regex("(?:set|start)\\s+(?:an?\\s+)?timer\\s+for\\s+([0-9]{1,4}|[a-z]+(?:[ -][a-z]+)?)\\s*(second|seconds|sec|minute|minutes|min|hour|hours|hr)").matchEntire(text)?:Regex("(?:set|start)\\s+(?:an?\\s+)?([0-9]{1,4}|[a-z]+(?:[ -][a-z]+)?)[ -]*(second|seconds|sec|minute|minutes|min|hour|hours|hr)\\s+timer").matchEntire(text)?:Regex("timer\\s+for\\s+([0-9]{1,4}|[a-z]+(?:[ -][a-z]+)?)\\s*(second|seconds|sec|minute|minutes|min|hour|hours|hr)").matchEntire(text))?.let{
            val value=number(it.groupValues[1]);val unit=it.groupValues[2]
            val seconds=value?.times(if(unit.startsWith("h"))3600 else if(unit.startsWith("m"))60 else 1)
            return if(seconds!=null&&seconds in 1..86400)AirDeviceCommand.Timer(seconds) else AirDeviceCommand.Clarify("alarm","Please tell me a timer duration between one second and 24 hours.")
        }
        Regex("(?:open|launch|start)\\s+([a-z][a-z -]{1,39})").matchEntire(text)?.let{
            val app=aliases[it.groupValues[1]]?:it.groupValues[1]
            return if(apps.containsKey(app))AirDeviceCommand.Launch(app) else null
        }
        return when{
            Regex("(?:pause (?:the )?music|pause playback)").matches(text)->AirDeviceCommand.Media("pause")
            Regex("(?:play (?:the )?music|resume (?:the )?music|resume playback)").matches(text)->AirDeviceCommand.Media("play")
            Regex("(?:next (?:song|track)|skip (?:this |the )?(?:song|track))").matches(text)->AirDeviceCommand.Media("next")
            Regex("(?:previous (?:song|track)|go back (?:one |a )?(?:song|track))").matches(text)->AirDeviceCommand.Media("previous")
            Regex("(?:next reel|next short|scroll down|scroll to (?:the )?next reel|scroll to (?:the )?next short|swipe up)").matches(text)->AirDeviceCommand.Clarify("unavailable","Scrolling other apps is not available in this version, sir.")
            Regex("(?:previous reel|previous short|scroll up|swipe down)").matches(text)->AirDeviceCommand.Clarify("unavailable","Scrolling other apps is not available in this version, sir.")
            else->null
        }
    }
}
