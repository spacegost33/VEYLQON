package com.veylqon.ownervoice

import java.io.File
import java.io.ByteArrayInputStream
import java.net.URI
import java.nio.file.Files

/** Test without network. Pass a directory of the four independently fetched pinned assets
 * to test the full byte stream and success path. No real user voice is used. */
fun main(args: Array<String>) {
    val temp=Files.createTempDirectory("owner-download-test").toFile()
    try {
        check(OwnerVoiceDownload.allowed(URI("https://github.com/k2-fsa/x")))
        check(OwnerVoiceDownload.allowed(URI("https://us.aws.cdn.hf.co/file")))
        check(OwnerVoiceDownload.allowed(URI("https://eu.aws.cdn.hf.co/file")))
        listOf("http://github.com/a","https://github.com.example.org/a","https://eu.aws.cdn.hf.co.attacker.example/a","https://user@github.com/a","https://github.com:8080/a","https://127.0.0.1/x","https://github.com/a#bad").forEach{check(!OwnerVoiceDownload.allowed(URI(it)))}
        fun stage(name:String)=File(temp,name).apply{check(mkdir())}
        val bad=stage("bad")
        check(!OwnerVoiceDownload.fetchTo(bad,{false},{_,_->}){_,_,consume->consume(ByteArrayInputStream(byteArrayOf(1)))})
        check(!bad.exists())
        val cancelled=stage("cancelled")
        check(!OwnerVoiceDownload.fetchTo(cancelled,{true},{_,_->}){_,_,_->error("cancel should stop before opening connection")})
        check(!cancelled.exists())
        if(args.firstOrNull()=="--live"){
            val live=stage("live")
            check(OwnerVoiceDownload.fetchTo(live,{false},{received,total->if(received==total)println("Live HTTPS download verified: $received bytes")}))
        } else if(args.isNotEmpty()){
            val source=File(args[0]);val good=stage("good");val progress=mutableListOf<Long>()
            check(OwnerVoiceDownload.fetchTo(good,{false},{received,total->check(total==OwnerVoiceDownload.totalBytes);progress+=received}){asset,_,consume->File(source,asset.name).inputStream().use(consume)})
            check(progress.first()==0L&&progress.last()==OwnerVoiceDownload.totalBytes&&progress.zipWithNext().all{it.first<=it.second})
            check(good.list()?.toSet()==OwnerVoiceDownload.assets.map{it.name}.toSet())
            check(OwnerVoiceDownload.assets.all{File(good,it.name).length()==it.bytes})
            val corrupt=stage("corrupt")
            check(!OwnerVoiceDownload.fetchTo(corrupt,{false},{_,_->}){asset,_,consume->
                object:java.io.FilterInputStream(File(source,asset.name).inputStream()){
                    var first=true
                    override fun read(b:ByteArray,off:Int,len:Int):Int{
                        val n=super.read(b,off,len)
                        if(first&&n>0){b[off]=(b[off].toInt() xor 1).toByte();first=false}
                        return n
                    }
                }.use(consume)
            });check(!corrupt.exists())
            val oversized=stage("oversized")
            check(!OwnerVoiceDownload.fetchTo(oversized,{false},{_,_->}){asset,_,consume->
                java.io.SequenceInputStream(File(source,asset.name).inputStream(),ByteArrayInputStream(byteArrayOf(1))).use(consume)
            });check(!oversized.exists())
            val interrupted=stage("interrupted");var stop=false
            check(!OwnerVoiceDownload.fetchTo(interrupted,{stop},{_,_->}){asset,_,consume->
                object:java.io.FilterInputStream(File(source,asset.name).inputStream()){
                    override fun read(b:ByteArray,off:Int,len:Int):Int=super.read(b,off,len).also{stop=true}
                }.use(consume)
            });check(!interrupted.exists())
        }
        println("Owner model download policy, cancellation, integrity and byte limits passed")
    }finally{temp.deleteRecursively()}
}
