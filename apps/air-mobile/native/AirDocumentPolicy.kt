package com.veylqon.air

import java.io.ByteArrayOutputStream
import java.io.InputStream
import java.nio.ByteBuffer
import java.nio.CharBuffer
import java.nio.charset.CodingErrorAction
import java.util.Locale

/** Shared by the local document picker. Never accepts a path or executable. */
internal object AirDocumentPolicy {
    const val MAX_BYTES=32768
    private val extensions=setOf("txt","md","markdown","csv","json","js","mjs","ts","jsx","tsx","py","kt","kts","java","c","h","cpp","rs","go","sql","html","css","xml","yaml","yml","sh")
    private val exactName=Regex("[A-Za-z0-9][A-Za-z0-9 _-]{0,63}\\.[A-Za-z0-9]{1,10}")
    private fun extension(name:String)=name.substringAfterLast('.', "").lowercase(Locale.ROOT)
    fun allowedImportName(name:String):Boolean=name.length in 1..120 && !name.startsWith('.') && name.none{it=='/'||it=='\\'||it.isISOControl()||it in '\u202a'..'\u202e'||it in '\u2066'..'\u2069'} && extension(name) in extensions
    fun allowedExportName(name:String):Boolean=exactName.matches(name)&&extension(name) in extensions
    fun mimeFor(name:String):String {
        require(allowedExportName(name)){"Choose a supported plain-text filename."}
        return when(extension(name)){"md","markdown"->"text/markdown";"csv"->"text/csv";"json"->"application/json";else->"text/plain"}
    }
    private fun checkedText(text:String):String {
        require(text.none{(it.isISOControl()&&it!='\n'&&it!='\r'&&it!='\t') || it in '\u202a'..'\u202e' || it in '\u2066'..'\u2069'}){"Unsupported control characters in document."}
        return text
    }
    fun encode(text:String):ByteArray {
        require(text.length<=MAX_BYTES){"Document exceeds 32 KiB."}
        val buffer=Charsets.UTF_8.newEncoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).encode(CharBuffer.wrap(checkedText(text)))
        require(buffer.remaining()<=MAX_BYTES){"Document exceeds 32 KiB."}
        return ByteArray(buffer.remaining()).also{buffer.get(it)}
    }
    fun decode(bytes:ByteArray):String {
        require(bytes.size<=MAX_BYTES){"Document exceeds 32 KiB."}
        return checkedText(Charsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT).onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString())
    }
    fun readBounded(stream:InputStream,allowed:()->Boolean):ByteArray {
        val out=ByteArrayOutputStream();val chunk=ByteArray(4096)
        var zeroReads=0
        try{
            while(true){
                check(allowed()){"Document request no longer active."}
                val n=stream.read(chunk,0,minOf(chunk.size,MAX_BYTES+1-out.size()))
                if(n<0)break
                if(n==0){check(++zeroReads<8){"Document provider did not respond."};continue}
                zeroReads=0;out.write(chunk,0,n)
                require(out.size()<=MAX_BYTES){"Document exceeds 32 KiB."}
            }
            check(allowed()){"Document request no longer active."}
            return out.toByteArray()
        }finally{chunk.fill(0)}
    }
}
