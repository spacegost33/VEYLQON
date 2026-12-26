package ai.airreborn

import java.util.Locale
data class Step(val action:String,val arg:String="",val number:Int=0)
object CommandCore {
    private fun clean(s:String)=s.lowercase(Locale.ROOT).trim().replace(Regex("[?!.,]+$"),"").replace(Regex("\\s+")," ")
    fun wake(text:String, name:String="AIR"): String? {
        val n=Regex.escape(clean(name))
        val pattern=Regex("^(?:(?:hey|hello|hi|wake up)\\s+)?$n(?:[ ,.!?]+(.*))?$|^wake up(?:[ ,.!?]+(.*))?$",RegexOption.IGNORE_CASE)
        val match=pattern.matchEntire(clean(text)) ?: return null
        return match.groupValues.drop(1).firstOrNull{it.isNotBlank()} ?: ""
    }
    fun confirmation(s:String):Int {
        // Interpret only in the context of a pending action. Negation/deferral
        // wins over positive words. Acknowledgment alone never means approval.
        val x=clean(s).replace(Regex("[,;:]+")," ").replace(Regex("\\s+")," ")
        if(Regex("(^|\\s)(no|don't|dont|do not|cancel|stop|ಬೇಡ|ಇಲ್ಲ|नहीं|मत)(\\s|$)").containsMatchIn(x)) return -1
        if(Regex("(^|\\s)(but|wait|later|maybe|not now|hold|ಆಮೇಲೆ|ನಂತರ|रुको)(\\s|$)").containsMatchIn(x)) return 0
        val positive=Regex("^(?:(?:yes|yeah|yep|affirmative|sure|okay|ok)(?: sir)?(?: please)?(?: i (?:do|am|will) (?:confirm|confirming|approve|approving)(?: it| this| the action)?)?|(?:yes|yeah|affirmative|sure|ok|okay) (?:go ahead|do it|do that|proceed|confirm(?: it)?|i confirm)|confirm(?:ed| it| this| the action)?|i (?:confirm|approve)(?: it| this| the action)?|go ahead(?: sir)?|do (?:it|that)|please proceed|proceed|approved|make it happen)$")
        return if(positive.matches(x)||x in setOf("ಹೌದು","ಮಾಡು","ಮಾಡಿ","ಹೌದು ಮಾಡಿ","ಸರಿ ಮಾಡಿ","ಕನ್ಫರ್ಮ್ ಮಾಡಿ","हाँ","करो","ठीक है करो","हाँ करो","कन्फर्म करो"))1 else 0
    }
    fun parse(text:String):List<Step> {
        // Preserve exact user wording for memory and public research queries.
        val original=text.trim().take(1200)
        Regex("^(?:please )?(?:create|build|draft|make) (?:a )?workflow(?: for| to)? (.{1,1000})$",RegexOption.IGNORE_CASE).matchEntire(original)?.let{return listOf(Step("workflow_create",it.groupValues[1].trim()))}
        Regex("^(?:please )?run workflow (.{1,100})$",RegexOption.IGNORE_CASE).matchEntire(original)?.let{return listOf(Step("workflow_run",it.groupValues[1].trim()))}
        Regex("^(?:please )?remember(?: that)? (.{1,300})$",RegexOption.IGNORE_CASE).matchEntire(original)?.let{return listOf(Step("memory_save",it.groupValues[1].trim()))}
        Regex("^(?:please )?(?:research|look up|wikipedia) (.{1,200})$",RegexOption.IGNORE_CASE).matchEntire(original)?.let{return listOf(Step("research",it.groupValues[1].trim()))}
        Regex("^(?:please )?(?:add|create) (?:life os|livtide) task (?:called |titled )?(.{1,180})$",RegexOption.IGNORE_CASE).matchEntire(original)?.let{return listOf(Step("life_create",it.groupValues[1].trim()))}
        val x=clean(text).removePrefix("please ")
        if(x in setOf("show workflows","list workflows","my workflows","workflow status"))return listOf(Step("workflow_list"))
        if(x in setOf("open workflows","open automation center","open command center"))return listOf(Step("workflow_open"))
        if(x in setOf("my memory","show my memory","show memories","what do you remember","read my memory"))return listOf(Step("memory_list"))
        if(x in setOf("forget everything","clear my memory","delete all air memory"))return listOf(Step("memory_clear"))
        Regex("^(?:turn )?(on|off) (?:the )?(?:torch|flashlight)$|^(?:turn )?(?:the )?(?:torch|flashlight) (on|off)$").matchEntire(x)?.let{return listOf(Step("torch",it.groupValues.drop(1).first{v->v.isNotBlank()}))}

        if(x in setOf("sleep","go to sleep","stand down","ಮಲಗು","sleep air")) return listOf(Step("sleep"))
        if(x in setOf("stop","pause","cancel","ನಿಲ್ಲಿಸು")) return listOf(Step("stop"))
        // Divide only before explicit imperative. Preserve search/message contents.
        val parts=x.split(Regex("\\s+(?:and then|then|and|ಮತ್ತೆ)\\s+(?=(?:open|close|go|set|start|search|find|send|message|play|turn|remind|scroll|show|stop|pause)\\b)"))
        if(parts.size>8)return listOf(Step("unsupported","Too many commands for one reviewed workflow. Break them into smaller groups."))
        return parts.map{ part ->
            val p=part.trim()
            when {
                p in setOf("hi","hello","hey","how are you","whats up","what's up","ನಮಸ್ಕಾರ") -> Step("greet")
                p in setOf("thanks","thank you","ಧನ್ಯವಾದ") -> Step("thanks")
                p in setOf("go home","home screen","close","close app","close this app","homeಗೆ ಹೋಗು","ಹೋಮ್ ಸ್ಕ್ರೀನ್","ಮನೆಗೆ ಹೋಗು","होम स्क्रीन","घर जाओ") || Regex("close .+").matches(p) -> Step("home")
                Regex("(open|launch|bring up|switch to) (.+)").matches(p) -> Step("open",p.replace(Regex("^(open|launch|bring up|switch to) "),""))
                Regex("(.+) open ಮಾಡು").matches(p) -> Step("open",p.removeSuffix(" open ಮಾಡು"))
                Regex("(.+) (ತೆರೆ|ತೆರೆಯಿರಿ|खोलो)").matches(p) -> Step("open",p.substringBeforeLast(" "))
                Regex("open ಮಾಡು (.+)").matches(p) -> Step("open",p.removePrefix("open ಮಾಡು "))
                p in setOf("ಇನ್ನೇನು","what can you do","ನೀನು ಏನು ಮಾಡಬಲ್ಲೆ") -> Step("capabilities")
                Regex("set (?:a )?timer (?:for )?([0-9]+) (seconds?|minutes?|hours?)").matches(p) -> {
                    val m=Regex("set (?:a )?timer (?:for )?([0-9]+) (seconds?|minutes?|hours?)").matchEntire(p)!!
                    val n=m.groupValues[1].toIntOrNull() ?: 0
                    val factor=if(m.groupValues[2].startsWith("hour"))3600 else if(m.groupValues[2].startsWith("minute"))60 else 1
                    val sec=n.toLong()*factor
                    if(sec in 1..86400) Step("timer",number=sec.toInt()) else Step("unsupported","Timer duration must be 1 second to 24 hours")
                }
                Regex("set (?:an )?alarm (?:for |at )?([0-9]{1,2})(?::([0-9]{2}))? ?(am|pm)?").matches(p) -> {
                    val m=Regex("set (?:an )?alarm (?:for |at )?([0-9]{1,2})(?::([0-9]{2}))? ?(am|pm)?").matchEntire(p)!!
                    var h=m.groupValues[1].toInt(); val min=m.groupValues[2].toIntOrNull()?:0
                    if(m.groupValues[3].isNotEmpty()){ if(h !in 1..12) h=99 else {h%=12;if(m.groupValues[3]=="pm") h+=12} }
                    if(h in 0..23&&min in 0..59) Step("alarm",number=h*60+min) else Step("unsupported","Invalid alarm time")
                }
                p.startsWith("search for ") -> Step("search",p.removePrefix("search for "))
                p.startsWith("search ") -> Step("search",p.removePrefix("search "))
                p.startsWith("play ") -> Step("music",p.removePrefix("play "))
                p.contains("wifi")||p.contains("wi-fi") -> Step("settings","wifi")
                p.contains("bluetooth") -> Step("settings","bluetooth")
                p.contains("mobile data") -> Step("settings","data")
                p in setOf("download offline model","download local model","install offline model") -> Step("download_model")
                p in setOf("postpone this task","defer this task","save this task for later") -> Step("defer_task")
                p in setOf("retry deferred task","resume deferred task","continue deferred task") -> Step("retry_task")
                p.startsWith("reply to last notification with ") -> Step("notification_reply",part.substringAfter("with "))
                p.startsWith("add life os task ")||p.startsWith("create life os task ") -> Step("life_create",p.substringAfter("life os task ").removePrefix("called ").removePrefix("titled "))
                p in setOf("show my life os tasks","list life os tasks","show life os tasks","show my livtide tasks","list livtide tasks") -> Step("life_list")
                p in setOf("run code","run this code","execute python draft") -> Step("execute_draft")
                p.startsWith("go to ")||p.startsWith("find ")||p.startsWith("message ")||p.startsWith("send ")||p.startsWith("scroll ") -> Step("unsupported",p)
                p.startsWith("remind me ") -> Step("reminder",p.removePrefix("remind me "))
                p.startsWith("add to calendar ") -> Step("calendar",p.removePrefix("add to calendar "))
                p.startsWith("what time")||p=="time" -> Step("time")
                p.startsWith("what date")||p=="date" -> Step("date")
                p.startsWith("battery")||p=="how much battery" -> Step("battery")
                else -> Step("ask",part)
            }
        }.take(8)
    }
    fun complex(text:String):Boolean = Regex("^(?:agent:|(?:write|generate|create|build|debug|review|fix|refactor|implement|explain).{0,180}(?:code|script|program|function|algorithm|app|website|python|javascript|kotlin|sql)|(?:plan|compare|analyze|analyse|solve).{0,100}(?:problem|options|budget|step.by.step))",RegexOption.IGNORE_CASE).containsMatchIn(text)
    fun review(step:Step)=step.action in setOf("timer","alarm","calendar","reminder","life_create","execute_draft","notification_reply","download_model","defer_task","retry_task","memory_save","memory_clear","research","workflow_create","workflow_run")
}
