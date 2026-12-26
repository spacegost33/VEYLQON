package ai.airreborn

/** In-memory AIR v2 console; no screen capture, cloud serialization, or disk writes. */
object V2Conversation {
    private data class Line(val speaker:String,val text:String)
    private val lines=ArrayDeque<Line>()
    @Synchronized fun add(speaker:String,text:String){
        require(speaker=="You"||speaker=="AIR")
        val value=text.trim().take(1800)
        if(value.isEmpty())return
        lines.addLast(Line(speaker,value))
        while(lines.size>24)lines.removeFirst()
    }
    @Synchronized fun render():String =
        if(lines.isEmpty())"Standing by, sir." else lines.joinToString("\n\n"){line->"${line.speaker}: ${line.text}"}
    @Synchronized fun clear(){lines.clear();AirDialogue.clear()}
}
