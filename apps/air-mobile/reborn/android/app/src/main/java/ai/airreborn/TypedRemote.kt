package ai.airreborn

import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

/** Text does not require microphone access. Only the caller's explicit review
 * can dispatch a reviewed request, and external workflow actions stay paused. */
object TypedRemote {
    data class Result(val message:String,val openCenter:Boolean=false)
    fun run(step:Step,token:String,language:String,
            request:(String,JSONObject?,String)->JSONObject={p,b,t->BrainClient.json(p,b,t)}):Result {
        fun api(p:String,b:JSONObject?=null)=request(p,b,token)
        fun wf(b:JSONObject?=null)=api("/api/ai/air-workflows",b)
        fun rows(a:JSONArray?)=(0 until (a?.length()?:0)).mapNotNull{a?.optJSONObject(it)}
        return when(step.action){
            "workflow_list"->Result(rows(wf().optJSONArray("workflows")).joinToString("\n"){it.optString("title")}.ifBlank{"No saved workflows, sir."})
            "workflow_run"->{
                val hits=rows(wf().optJSONArray("workflows")).filter{it.optString("title").equals(step.arg,true)}
                require(hits.size==1){"Choose one exact saved workflow name."}
                val w=hits.single()
                var r=wf(JSONObject().put("action","run").put("id",w.optString("id")).put("revision",w.optInt("revision")).put("request",UUID.randomUUID().toString()).put("confirmed",true)).getJSONObject("run")
                val id=r.getString("id")
                repeat(8){if(r.optString("status")=="queued")r=wf(JSONObject().put("action","advance").put("id",id)).getJSONObject("run")}
                Result("Workflow "+r.optString("status")+", sir. "+if(r.optString("status")=="waiting")"Review the exact pending action." else rows(r.optJSONArray("log")).lastOrNull()?.optString("output").orEmpty().take(1000),true)
            }
            "memory_list"->Result(rows(api("/api/ai/air-memory").optJSONArray("memories")).joinToString("\n"){it.optString("fact")}.take(1800).ifBlank{"No saved facts, sir."})
            "memory_save","memory_clear"->{
                val b=JSONObject().put("action",if(step.action=="memory_save")"remember" else "clear").put("confirmed",true)
                if(step.action=="memory_save")b.put("fact",step.arg)
                require(api("/api/ai/air-memory",b).optBoolean("ok"))
                Result(if(step.action=="memory_save")"Fact saved, sir." else "AIR memory cleared, sir.")
            }
            "life_list"->Result(rows(api("/api/ai/air-agent/tasks").optJSONArray("tasks")).joinToString("\n"){it.optString("title")}.take(1800).ifBlank{"No pending Livtide tasks."})
            "life_create"->{
                require(step.arg.length in 1..180)
                val b=JSONObject().put("kind","lo.tasks").put("data",JSONObject().put("title",step.arg).put("status","Planned").put("priority","Medium"))
                val r=api("/api/records",b)
                require(r.optString("id").isNotBlank()&&r.optString("kind")=="lo.tasks"&&r.optString("title")==step.arg)
                Result("Task created and verified, sir.")
            }
            "research"->{
                val b=JSONObject().put("query",step.arg).put("language",language.substringBefore("-").takeIf{it in setOf("en","kn","hi")}?: "en").put("consent",true)
                val first=rows(api("/api/ai/air-research",b).optJSONArray("results")).firstOrNull()
                Result(first?.let{"Wikipedia: "+it.optString("title")+"\n"+it.optString("summary").take(1200)+"\nSource: "+it.optString("url")}?: "No public reference results, sir.")
            }
            else->error("Unsupported typed action")
        }
    }
}
