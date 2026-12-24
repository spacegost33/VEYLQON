package com.veylqon.air

import java.io.ByteArrayInputStream
import java.io.InputStream

fun main() {
    val p=AirDocumentPolicy
    listOf("note.txt","My notes.csv","source.py","readme.MD","code.tsx").forEach{check(p.allowedExportName(it))}
    listOf("../a.txt","/tmp/a.txt","a\\b.txt","a.txt.exe","a.exe",".env","a.pdf","a.docx","x.txt\n","a\u202e.txt","x".repeat(65)+".txt").forEach{check(!p.allowedExportName(it))}
    check(p.allowedImportName("ನನ್ನ ಟಿಪ್ಪಣಿ.md"))
    check(!p.allowedImportName("nested/a.txt"))
    check(!p.allowedImportName(".env"))
    val unicode="ನಮಸ್ಕಾರ 🙂\r\n\t"
    check(p.decode(p.encode(unicode))==unicode)
    check(p.encode("🙂".repeat(8192)).size==p.MAX_BYTES)
    check(runCatching{p.encode("🙂".repeat(8193))}.isFailure)
    check(runCatching{p.encode("\uD800")}.isFailure)
    check(runCatching{p.decode(byteArrayOf(0xC0.toByte(),0xAF.toByte()))}.isFailure)
    check(runCatching{p.decode(byteArrayOf(0))}.isFailure)
    check(runCatching{p.encode("x\u202ey")}.isFailure)
    check(p.readBounded(ByteArrayInputStream(ByteArray(p.MAX_BYTES){65})){true}.size==p.MAX_BYTES)
    check(runCatching{p.readBounded(ByteArrayInputStream(ByteArray(p.MAX_BYTES+1){65})){true}}.isFailure)
    check(runCatching{p.readBounded(ByteArrayInputStream(byteArrayOf(65))){false}}.isFailure)
    val stall=object:InputStream(){override fun read()=0;override fun read(b:ByteArray,off:Int,len:Int)=0}
    check(runCatching{p.readBounded(stall){true}}.isFailure)
    check(p.mimeFor("a.md")=="text/markdown")
    check(p.mimeFor("a.csv")=="text/csv")
    check(p.mimeFor("a.json")=="application/json")
    check(runCatching{p.mimeFor("a.apk")}.isFailure)
    println("AIR document policy: filename, UTF-8, byte limit, malformed data, cancellation checks passed")
}
