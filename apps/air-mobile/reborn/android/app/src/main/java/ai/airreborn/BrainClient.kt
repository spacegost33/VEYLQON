package ai.airreborn

import org.json.JSONObject
import java.net.URL
import javax.net.ssl.HttpsURLConnection
import java.io.IOException

object BrainClient {
    const val BASE="https://veylqon-api.spacegostchess7.workers.dev"
    fun json(path:String,body:JSONObject?=null,token:String?=null):JSONObject {
        require(path in setOf("/api/mobile/login","/api/mobile/register","/api/session","/api/logout","/api/auth/send-verification-code","/api/auth/verify-code","/api/records","/api/ai/air-agent/tasks","/api/ai/air-memory","/api/ai/air-research","/api/ai/air-admin","/api/ai/air-workflows","/api/ai/air-workflows/plan"))
        val c=URL(BASE+path).openConnection() as HttpsURLConnection
        try{
            c.connectTimeout=8000;c.readTimeout=if(path.startsWith("/api/ai/air-workflows"))45000 else 12000;c.instanceFollowRedirects=false;c.requestMethod=if(body!=null)"POST" else "GET"
            c.setRequestProperty("Accept","application/json"); token?.let{c.setRequestProperty("Authorization","Bearer $it")}
            if(body!=null){c.doOutput=true;c.setRequestProperty("Content-Type","application/json");c.outputStream.use{it.write(body.toString().toByteArray())}}
            val status=c.responseCode
            val reply=(if(status in 200..299)c.inputStream else c.errorStream)?.bufferedReader()?.use{reader->val max=if(path.startsWith("/api/ai/air-workflows"))2100000 else 32768;val out=StringBuilder();val part=CharArray(4096);while(true){val n=reader.read(part);if(n<0)break;require(out.length+n<=max){"Response exceeds limit"};out.append(part,0,n)};out.toString()} ?: "{}"
            val j=try{JSONObject(reply)}catch(e:Exception){JSONObject()}
            if(status !in 200..299) throw IOException(j.optString("error",j.optString("message","Server returned $status")).take(200))
            return j
        }finally{c.disconnect()}
    }
    data class AgentAnswer(val reply:String,val artifact:JSONObject?)
    fun agent(input:String,token:String,language:String,onDelta:(String)->Unit):AgentAnswer =
        stream(input,token,language,true,onDelta)
    fun answer(input:String,token:String,language:String,onDelta:(String)->Unit):String =
        stream(input,token,language,false,onDelta).reply
    private fun stream(input:String,token:String,language:String,agent:Boolean,onDelta:(String)->Unit):AgentAnswer {
        val c=URL(BASE+(if(agent)"/api/ai/air-agent" else "/api/ai/air-answer-stream")).openConnection() as HttpsURLConnection
        try{
            c.requestMethod="POST";c.connectTimeout=8000;c.readTimeout=if(agent)38000 else 24000;c.instanceFollowRedirects=false;c.doOutput=true
            c.setRequestProperty("Authorization","Bearer $token");c.setRequestProperty("Content-Type","application/json");c.setRequestProperty("Accept","application/x-ndjson")
            val l=language.substringBefore("-").takeIf{it in setOf("en","kn","hi")} ?: "auto"
            val body=JSONObject().put("provider","veylqon").put("consent",true).put("text",input.take(1200)).put("language",l)
            if(agent)body.put("agentConsent",true)
            c.outputStream.use{it.write(body.toString().toByteArray())}
            val code=c.responseCode
            if(code==429)throw IOException("Cloud quota or capacity reached. Retry later, or ask to use the local model.")
            if(code !in 200..299) throw IOException("Cloud unavailable ($code).")
            require(c.contentType?.startsWith("application/x-ndjson",true)==true){"Unexpected cloud response"}
            val result=StringBuilder();var started=false;var complete=false;var artifact:JSONObject?=null;var bytes=0
            c.inputStream.bufferedReader().useLines{ lines -> lines.forEach{line->
                if(line.isBlank())return@forEach
                bytes+=line.length;require(bytes<=65536&&line.length<=32768&&!complete){"Invalid AIR stream"}
                val j=JSONObject(line)
                when(j.optString("type")){
                    "start"->{require(!started);started=true}
                    "delta"->{require(started&&!agent);val delta=j.optString("text");require(result.length+delta.length<=1800);result.append(delta);onDelta(result.toString())}
                    "tool"->{require(started&&agent&&j.optString("name") in setOf("calculate","convert"));onDelta("Performing "+j.optString("name")+"…")}
                    "done"->{require(started);if(agent){val reply=j.optString("reply");require(reply.length in 1..900);result.append(reply);artifact=j.optJSONObject("artifact")?.let(::validateArtifact)};require(result.isNotBlank());complete=true}
                    "error"->throw IOException("Cloud answer could not complete. No external action confirmed.")
                    else->throw IOException("Invalid AIR stream.")
                }
            }}
            require(complete){"Cloud reply interrupted"}
            return AgentAnswer(result.toString(),artifact)
        } finally {c.disconnect()}
    }
    fun validateArtifact(j:JSONObject):JSONObject{
        val ext=mapOf("python" to "py","javascript" to "js","typescript" to "ts","html" to "html","css" to "css","java" to "java","kotlin" to "kt","c" to "c","cpp" to "cpp","rust" to "rs","sql" to "sql","json" to "json","markdown" to "md","text" to "txt","go" to "go","shell" to "sh")
        val lang=j.optString("language");val name=j.optString("filename");val content=j.optString("content")
        require(j.length()==3&&ext.containsKey(lang)&&name.matches(Regex("[A-Za-z0-9][A-Za-z0-9_-]{0,64}\\.[a-z]{1,10}"))&&name.endsWith("."+ext[lang])&&content.length in 1..4800&&!content.any{it.code<32&&it !in listOf('\n','\r','\t')}){"Invalid code artifact"}
        return j
    }
    fun execute(artifact:JSONObject,token:String):JSONObject{
        validateArtifact(artifact);require(artifact.optString("language")=="python")
        val c=URL(BASE+"/api/ai/air-agent/execute").openConnection() as HttpsURLConnection
        try{c.connectTimeout=8000;c.readTimeout=14000;c.requestMethod="POST";c.instanceFollowRedirects=false;c.doOutput=true
            c.setRequestProperty("Authorization","Bearer $token");c.setRequestProperty("Content-Type","application/json")
            c.outputStream.use{it.write(JSONObject().put("consent",true).put("confirmed",true).put("artifact",artifact).toString().toByteArray())}
            if(c.responseCode !in 200..299)throw IOException("Python runner unavailable. No automatic retry.")
            val r=JSONObject(c.inputStream.bufferedReader().use{it.readText().take(100000)})
            require(r.optString("status") in setOf("completed","failed","timeout","output-limit","rejected","unavailable","cancelled","busy"))
            require(r.optString("stdout").length+r.optString("stderr").length<=16384)
            return r
        }finally{c.disconnect()}
    }
}
