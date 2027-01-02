package com.veylqon.air

import java.util.Locale

// Small, deterministic phone command grammar. This path is never driven by
// model responses or screen content. Background voice cannot create messages.
internal sealed class AirDeviceCommand {
    data class Alarm(val hour:Int,val minute:Int):AirDeviceCommand()
    data class Timer(val seconds:Int):AirDeviceCommand()
    data class Launch(val app:String):AirDeviceCommand()
    data class SettingsPanel(val setting:String,val requested:String):AirDeviceCommand()
    data class Media(val action:String):AirDeviceCommand()
    data class WebSearch(val query:String,val browser:String):AirDeviceCommand()
    data class MusicSearch(val query:String,val player:String):AirDeviceCommand()
    data class Volume(val percent:Int):AirDeviceCommand()
    data class Website(val url:String):AirDeviceCommand()
    data class MapSearch(val query:String):AirDeviceCommand()
    data class Status(val kind:String):AirDeviceCommand()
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
    val displayNames=mapOf("spotify" to "Spotify","instagram" to "Instagram","youtube" to "YouTube","youtube music" to "YouTube Music","whatsapp" to "WhatsApp","chrome" to "Chrome","veylqon health" to "Fitvyn","veylqon life os" to "Livtide","veylqon learn" to "MentorSlate","veylqon shop" to "Bookvyn","clock" to "Clock","settings" to "Settings","wifi settings" to "Wi-Fi settings","bluetooth settings" to "Bluetooth settings","display settings" to "Display settings","sound settings" to "Sound settings","battery saver settings" to "Battery saver settings")
    private val aliases=mapOf("livtide" to "veylqon life os","veyday" to "veylqon life os","fitvyn" to "veylqon health","mentorslate" to "veylqon learn","mentor slate" to "veylqon learn","skilqon" to "veylqon learn","bookvyn" to "veylqon shop","health" to "veylqon health","veylqon" to "veylqon health","life os" to "veylqon life os","learn" to "veylqon learn","shop" to "veylqon shop","you tube" to "youtube","you tube music" to "youtube music","google chrome" to "chrome","android settings" to "settings","wi-fi settings" to "wifi settings","wi fi settings" to "wifi settings","battery settings" to "battery saver settings")
    // Keep this finite vocabulary in sync with phone-controls.mjs. The
    // requested state only instructs the human on the Android-owned UI.
    val settingsPanels=mapOf(
        "wifi" to "Wi-Fi","data" to "Mobile data","internet" to "Internet connectivity",
        "bluetooth" to "Bluetooth","airplane" to "Airplane mode","batterySaver" to "Battery saver",
        "wireless" to "Wireless controls")
    private val settingsAliases=mapOf(
        "wifi" to "wifi","wi-fi" to "wifi","wi fi" to "wifi",
        "data" to "data","mobile data" to "data","cellular data" to "data","mobile network" to "data","cellular network" to "data",
        "internet" to "internet","internet connection" to "internet","internet connectivity" to "internet",
        "bluetooth" to "bluetooth","blue tooth" to "bluetooth",
        "airplane mode" to "airplane","flight mode" to "airplane","aeroplane mode" to "airplane",
        "battery saver" to "batterySaver","power saver" to "batterySaver","power saving mode" to "batterySaver","battery saving mode" to "batterySaver",
        "wireless" to "wireless","wireless controls" to "wireless","network settings" to "wireless","control panel" to "wireless","quick settings" to "wireless")
    fun validSettingsPanel(setting:String,requested:String):Boolean=settingsPanels.containsKey(setting)&&requested in setOf("open","on","off")&&(requested=="open"||setting!="wireless")
    private fun settingsPanel(text:String):AirDeviceCommand.SettingsPanel?{
        fun command(name:String,state:String):AirDeviceCommand.SettingsPanel?{
            val setting=settingsAliases[name]?:return null
            return if(validSettingsPanel(setting,state))AirDeviceCommand.SettingsPanel(setting,state) else null
        }
        Regex("""(?:turn|switch) (on|off) (?:(?:the|my) )?(.+)""").matchEntire(text)?.let{return command(it.groupValues[2],it.groupValues[1])}
        Regex("""(?:turn|switch|set) (?:(?:the|my) )?(.+?) (?:to )?(on|off)""").matchEntire(text)?.let{return command(it.groupValues[1],it.groupValues[2])}
        Regex("""(enable|disable) (?:(?:the|my) )?(.+)""").matchEntire(text)?.let{return command(it.groupValues[2],if(it.groupValues[1]=="enable")"on" else "off")}
        val open=Regex("""(?:open|show|bring up) (?:(?:the|my) )?(.+)""").matchEntire(text)?:return null
        val raw=open.groupValues[1]
        if(text.startsWith("open ")&&apps.containsKey(aliases[raw]?:raw))return null
        return command(raw,"open")?:command(raw.replace(Regex(""" (?:settings|controls|panel)$"""),""),"open")
    }
    private val nums=mapOf("hundred" to 100,"seventy" to 70,"eighty" to 80,"zero" to 0,"one" to 1,"two" to 2,"three" to 3,"four" to 4,"five" to 5,"six" to 6,"seven" to 7,"eight" to 8,"nine" to 9,"ten" to 10,"eleven" to 11,"twelve" to 12,"thirteen" to 13,"fourteen" to 14,"fifteen" to 15,"sixteen" to 16,"seventeen" to 17,"eighteen" to 18,"nineteen" to 19,"twenty" to 20,"thirty" to 30,"forty" to 40,"fifty" to 50,"sixty" to 60,"ninety" to 90)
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
    val mediaPlayers=setOf("default","spotify","youtube music")
    fun validMediaQuery(query:String):Boolean=query.length in 1..120&&query.trim()==query&&!Regex("""[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069;]|https?:|\b(?:then|and then)\b|\b(?:and|also)\s+(?:open|launch|set|start|send|delete|buy|pay|scroll|pause|stop|play)\b""",RegexOption.IGNORE_CASE).containsMatchIn(query)
    val webBrowsers=setOf("default","chrome")
    fun validWebQuery(query:String):Boolean=query.length in 1..160&&query.trim()==query&&!Regex("""[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069;]|https?:|\b(?:then|and then)\b|\b(?:and|also)\s+(?:open|launch|set|start|send|delete|buy|pay|scroll|pause|stop|play|search)\b""",RegexOption.IGNORE_CASE).containsMatchIn(query)
    fun validWebsite(raw:String):String? {
        if(raw.length>240||!Regex("""(?:https://)?(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(?:/[a-z0-9._~%/-]*)?""",RegexOption.IGNORE_CASE).matches(raw)||Regex("""%(?![0-9a-f]{2})|%(?:00|0a|0d|2f|5c)""",RegexOption.IGNORE_CASE).containsMatchIn(raw))return null
        return if(raw.startsWith("https://",ignoreCase=true))"https://"+raw.drop(8) else "https://$raw"
    }
    fun validMapQuery(query:String)=validWebQuery(query)&&!Regex("[#?=&]").containsMatchIn(query)
    private fun alarmTime(raw:String):AirDeviceCommand.Alarm?{
        val n=raw.trim().lowercase(Locale.ROOT).replace(Regex("""\s+(?:in the )?morning$""")," am").replace(Regex("""\s+(?:in the )?(?:afternoon|evening)$""")," pm").replace(Regex("\\b(a|p)\\.?\\s*m\\.?$"),"$1m").replace(Regex("\\s+")," ")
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
    data class PendingAlarm(val am:AirDeviceCommand.Alarm,val pm:AirDeviceCommand.Alarm,val expires:Long)
    fun pendingAlarm(raw:String,now:Long):PendingAlarm?{
        val input=raw.trim().replace(Regex("""[.?!]+$"""),"")
        if((parse(input) as? AirDeviceCommand.Clarify)?.scope!="alarm")return null
        val am=parse("$input am") as? AirDeviceCommand.Alarm?:return null
        val pm=parse("$input pm") as? AirDeviceCommand.Alarm?:return null
        return if(am.minute==pm.minute&&pm.hour-am.hour==12)PendingAlarm(am,pm,now+45000L) else null
    }
    fun resolveAlarmFollowUp(raw:String,pending:PendingAlarm?,now:Long):AirDeviceCommand.Alarm?{
        if(pending==null||now>=pending.expires)return null
        val t=raw.trim().lowercase(Locale.ROOT).replace(Regex("""[.?!]+$"""),"").replace(".","")
        return when(t){"am","a m","morning","in the morning"->pending.am;"pm","p m","evening","in the evening","afternoon","in the afternoon"->pending.pm;else->null}
    }
    fun parse(raw:String):AirDeviceCommand? {
        if(raw.length>1200||raw.any{it.code<32||it.code==127})return null
        val original=java.text.Normalizer.normalize(raw,java.text.Normalizer.Form.NFKC).trim()
        val single=original.replace(Regex("""^(?:(?:hey|hello|hi)\s+air|wake\s+up\s+air)\b[,\s:]+""",RegexOption.IGNORE_CASE),"").replace(Regex("""^(?:(?:can|could|would) you (?:please )?|i (?:want (?:you )?to|would like to) |please )""",RegexOption.IGNORE_CASE),"").replace(Regex("""\s+(?:please|for me)$""",RegexOption.IGNORE_CASE),"").trim()
        val text=original.lowercase(Locale.ROOT)
            .replace(Regex("^(?:(?:hey|hello|hi)\\s+air|wake\\s+up\\s+air)\\b[,\\s:]+"),"")
            .replace(Regex("^(?:(?:can|could|would) you (?:please )?|please )"),"").replace(Regex("^please\\s+"),"").replace(Regex("\\s+")," ")
            .replace(Regex("[.?!]+$"),"").trim().replace(Regex("\\s+please$"),"").replace(Regex("\\s+for me$"),"").trim()
        val settingsText=single.lowercase(Locale.ROOT).replace(Regex("""\s+""")," ").replace(Regex("""[.?!]+$"""),"").trim()
            .replace(Regex("""^(?:please )"""),"").replace(Regex(""" (?:please|for me)$"""),"").trim()
        if(Regex("""(?:mute (?:the |my )?(?:music|media)(?: volume)?|turn off (?:the |my )?(?:music|media) volume)""").matches(settingsText))return AirDeviceCommand.Volume(0)
        settingsPanel(settingsText)?.let{return it}
        Regex("""(?:open|visit|go to) (?:the )?website (.+)""",RegexOption.IGNORE_CASE).matchEntire(single)?.let{
            return validWebsite(it.groupValues[1])?.let{url->AirDeviceCommand.Website(url)}
        }
        val location=Regex("""(?:show|find|search for) (.+?) (?:on|in) (?:google )?maps[.?!]?""",RegexOption.IGNORE_CASE).matchEntire(single)?:Regex("""(?:open (?:google )?maps and search for|search (?:google )?maps for) (.+)""",RegexOption.IGNORE_CASE).matchEntire(single)
        if(location!=null){val q=location.groupValues[1].trim();return if(validMapQuery(q))AirDeviceCommand.MapSearch(q) else null}
        Regex("""(?:set|change|adjust|turn) (?:(?:the|my) )?(?:media |music )?volume to ([0-9]{1,3}|[a-z]+(?:[ -][a-z]+)?) ?(?:%|percent|per cent)""",RegexOption.IGNORE_CASE).matchEntire(single)?.let{
            val p=number(it.groupValues[1]);return if(p!=null&&p in 0..100)AirDeviceCommand.Volume(p) else AirDeviceCommand.Clarify("volume","Tell me the desired media volume from 0 to 100 percent.")
        }
        if(Regex("""(?:(?:what(?: is|'s) (?:my |the |my phone's )?)?(?:battery(?: level| percentage| status)?|phone battery(?: level)?)|how much battery (?:do i have|is left)|is my phone charging|check (?:the |my )?battery)""").matches(text))return AirDeviceCommand.Status("battery")
        if(Regex("""(?:(?:what(?: is|'s)|check|tell me) (?:my |the )?(?:music|media) volume(?: level| percentage)?|how loud is (?:my |the )?(?:music|media) volume)""").matches(text))return AirDeviceCommand.Status("mediaVolume")
        if(Regex("""(?:check (?:my |the )?(?:phone )?(?:storage|memory|ram)|how much (?:free )?(?:storage|memory|ram) (?:is left|do i have)|what is my (?:phone )?(?:storage|memory|ram))""").matches(text))return AirDeviceCommand.Status(if(text.contains("storage"))"storage" else "memory")
        val chromeSearch=Regex("""(?:open|launch)\s+(?:google )?chrome\s+(?:and(?: then)?|then)\s+search(?:\s+for)?\s+(.+)""",RegexOption.IGNORE_CASE).matchEntire(single)?:Regex("""search\s+(?:in|on)\s+(?:google )?chrome\s+for\s+(.+)""",RegexOption.IGNORE_CASE).matchEntire(single)?:Regex("""search(?:\s+for)?\s+(.+?)\s+(?:in|on)\s+(?:google )?chrome[.?!]?""",RegexOption.IGNORE_CASE).matchEntire(single)
        val webSearch=Regex("""(?:search\s+(?:(?:the web|google)\s+)?for|google)\s+(.+)""",RegexOption.IGNORE_CASE).matchEntire(single)
        val search=chromeSearch?:webSearch
        if(search!=null){
            val query=search.groupValues[1].trim()
            return if(validWebQuery(query))AirDeviceCommand.WebSearch(query,if(chromeSearch!=null)"chrome" else "default") else null
        }
        val combined=Regex("""(?:open|launch)\s+(spotify|youtube music)\s+(?:and(?: then)?|then)\s+(?:play|put on)\s+(?:(?:the )?(?:song|track|music)\s+)?(.+)""",RegexOption.IGNORE_CASE).matchEntire(single)
        if(combined!=null){
            val query=combined.groupValues[2].trim()
            return if(validMediaQuery(query)&&!Regex("""(?:on|in)\s+(?:spotify|youtube music)$""",RegexOption.IGNORE_CASE).containsMatchIn(query))AirDeviceCommand.MusicSearch(query,combined.groupValues[1].lowercase(Locale.ROOT)) else null
        }
        val named=Regex("""(?:play|put on)\s+(?:(?:the )?(?:song|track|music)\s+)?(.+?)\s+(?:on|in)\s+(spotify|youtube music)[.?!]?""",RegexOption.IGNORE_CASE).matchEntire(single)
        val generic=Regex("""(?:play|put on)\s+(?:the )?(?:song|track|music)\s+(.+?)""",RegexOption.IGNORE_CASE).matchEntire(single)
        val song=named?:generic
        if(song!=null){
            val query=song.groupValues[1].trim()
            val player=named?.groupValues?.get(2)?.lowercase(Locale.ROOT)?:"default"
            return if(validMediaQuery(query))AirDeviceCommand.MusicSearch(query,player) else null
        }
        Regex("""(?:(?:set|start) (?:a )?timer for |timer for )(\d{1,2}) (hours?|minutes?) (?:and )?(\d{1,2}) (minutes?|seconds?)""").matchEntire(text)?.let{
            val first=it.groupValues[1].toInt();val second=it.groupValues[3].toInt();val hours=it.groupValues[2].startsWith("h")
            if((hours&&!it.groupValues[4].startsWith("m"))||(!hours&&!it.groupValues[4].startsWith("s"))||second>59)return null
            val seconds=first*(if(hours)3600 else 60)+second*(if(hours)60 else 1)
            return if(seconds in 1..86400)AirDeviceCommand.Timer(seconds) else null
        }
        // Compound commands must reach the visible app for its explicit
        // workflow review; no background execution of a partial step.
        if(Regex("\\b(?:and|then)\\b|;").containsMatchIn(text))return null
        Regex("(?:set\\s+(?:an?\\s+)?alarm\\s+(?:for|at)|alarm\\s+(?:for|at)|wake\\s+me\\s+(?:up\\s+)?at)\\s+(.+)").matchEntire(text)?.let{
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
