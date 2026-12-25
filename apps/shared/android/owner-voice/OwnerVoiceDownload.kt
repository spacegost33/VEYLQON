package com.veylqon.ownervoice

import java.io.File
import java.io.InputStream
import java.net.HttpURLConnection
import java.net.URI
import java.security.MessageDigest
import java.util.Locale

/** Private research-only model setup. The fixed upstream files are the same
 * bytes as the existing developer pack; no account tokens, voice or custom URLs.
 * The transport accepts only explicitly listed HTTPS asset hosts and validates
 * every redirect, byte count and SHA-256 before the pack can be installed. */
internal object OwnerVoiceDownload {
    internal data class Asset(val name: String, val url: String, val bytes: Long, val sha256: String)
    private const val HF = "https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny/resolve/65176e2deb88badc814a94058666cadccc29b61c/"
    internal val assets = listOf(
        Asset("campplus.onnx", "https://github.com/k2-fsa/sherpa-onnx/releases/download/speaker-recongition-models/3dspeaker_speech_campplus_sv_en_voxceleb_16k.onnx",29596979L,"98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5"),
        Asset("tiny-encoder.int8.onnx",HF+"tiny-encoder.int8.onnx",12937772L,"d24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434"),
        Asset("tiny-decoder.int8.onnx",HF+"tiny-decoder.int8.onnx",89855401L,"d2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925"),
        Asset("tiny-tokens.txt",HF+"tiny-tokens.txt",816730L,"b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126")
    )
    val totalBytes = assets.sumOf { it.bytes }
    private val hosts = setOf("github.com", "release-assets.githubusercontent.com", "objects.githubusercontent.com", "huggingface.co", "us.aws.cdn.hf.co", "cas-bridge.xethub.hf.co", "cdn-lfs.huggingface.co", "cdn-lfs-us-1.hf.co", "cdn-lfs.hf.co")
    internal fun allowed(uri: URI): Boolean {
        val host=uri.host?.lowercase(Locale.ROOT)?:return false
        // Hugging Face may choose another regional edge. Only its own CDN suffix is allowed.
        val approved=host in hosts||host.endsWith(".aws.cdn.hf.co")
        return uri.scheme=="https"&&uri.rawUserInfo==null&&uri.rawFragment==null&&uri.port in listOf(-1,443)&&approved
    }

    private fun upstream(asset: Asset, cancelled: () -> Boolean, consume: (InputStream) -> Unit) {
        var uri=URI(asset.url)
        repeat(7) {
            check(!cancelled() && allowed(uri))
            val connection=uri.toURL().openConnection() as HttpURLConnection
            try {
                connection.instanceFollowRedirects=false
                connection.connectTimeout=15000;connection.readTimeout=20000
                connection.requestMethod="GET"
                connection.setRequestProperty("Accept-Encoding","identity")
                connection.setRequestProperty("User-Agent","AIR owner-voice research setup")
                val status=connection.responseCode
                if(status in setOf(301,302,303,307,308)) {
                    uri=uri.resolve(connection.getHeaderField("Location") ?: error("Missing redirect"))
                    check(allowed(uri))
                } else {
                    check(status==200)
                    val length=connection.getHeaderField("Content-Length")
                    check(length==null || length.toLongOrNull()==asset.bytes)
                    connection.inputStream.use(consume)
                    return
                }
            } finally { connection.disconnect() }
        }
        error("Too many redirects")
    }

    /** Public network is never used by tests: inject bounded streams. The
     * directory must be freshly created and private to this download attempt. */
    internal fun fetchTo(directory: File, cancelled: () -> Boolean, progress: (Long,Long)->Unit,
                         source: (Asset, ()->Boolean, (InputStream)->Unit)->Unit = ::upstream): Boolean {
        if(!directory.isDirectory || directory.list()?.isNotEmpty()!=false)return false
        val deadline=System.nanoTime()+15L*60L*1_000_000_000L
        val stopped={cancelled()||System.nanoTime()>deadline}
        var completed=0L
        var lastPercent=-5
        var success=false
        try {
            progress(0,totalBytes)
            for(asset in assets) {
                check(!stopped())
                val digest=MessageDigest.getInstance("SHA-256")
                var count=0L
                source(asset,stopped) { input ->
                    File(directory,asset.name).outputStream().use { output ->
                        val buffer=ByteArray(65536)
                        while(true) {
                            check(!stopped())
                            val amount=input.read(buffer)
                            if(amount<0)break
                            check(amount>0)
                            count+=amount;check(count<=asset.bytes)
                            digest.update(buffer,0,amount);output.write(buffer,0,amount)
                            val received=completed+count
                            val percent=(received*100/totalBytes).toInt()
                            if(percent>=lastPercent+5){lastPercent=percent;progress(received,totalBytes)}
                        }
                        output.fd.sync()
                    }
                }
                check(!stopped() && count==asset.bytes && digest.digest().joinToString(""){"%02x".format(it)}==asset.sha256)
                completed+=count
            }
            check(!stopped() && completed==totalBytes)
            progress(totalBytes,totalBytes);success=true
            return true
        } catch(_:Exception){return false}
        finally { if(!success)directory.deleteRecursively() }
    }
}
