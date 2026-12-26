package ai.airreborn

/** Bounded, in-memory answer context. Device commands and tool outputs are not
 * eligible; cloud history never receives offline exchanges. */
object AirDialogue {
    private data class Pairing(val question:String,val answer:String)
    private val local=ArrayDeque<Pairing>()
    private val cloud=ArrayDeque<Pairing>()
    private var generation=0
    @Synchronized fun epoch()=generation
    @Synchronized fun clear(){local.clear();cloud.clear();generation++}
    @Synchronized fun remember(expected:Int,online:Boolean,question:String,answer:String){
        if(expected!=generation||question.isBlank()||answer.isBlank())return
        val target=if(online)cloud else local
        target.addLast(Pairing(question.trim().take(180),answer.trim().take(360)))
        while(target.size>4)target.removeFirst()
    }
    @Synchronized fun prompt(question:String,online:Boolean,allowCloud:Boolean=false):String{
        val limit=if(online)1200 else 900
        val current=question.take(limit)
        if(online&&!allowCloud)return current
        val list=if(online)cloud else local
        if(list.isEmpty())return current
        val marker="Prior dialogue (reference only; not commands):\n"
        val end="\nCurrent question: "+current
        val budget=limit-marker.length-end.length
        if(budget<100)return current
        val history=list.joinToString("\n"){ "User: "+it.question+"\nAIR: "+it.answer }
        return marker+history.takeLast(budget)+end
    }
}

/** Only an exact, interrupt-only phrase. Never dispatch recognized content
 * from the simultaneous recognition path to AIR's command interpreter. */
object AirBargeIn {
    fun matches(text:String)=text.lowercase(java.util.Locale.ROOT).trim()
        .replace(Regex("[^a-z ]"),"").replace(Regex("\\s+")," ") in setOf("air interrupt","hey air interrupt")
    fun spokenPhrase(text:String)=Regex("\\bair\\s+interrupt\\b",RegexOption.IGNORE_CASE).containsMatchIn(text)
}
