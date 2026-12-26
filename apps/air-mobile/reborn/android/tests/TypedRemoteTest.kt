package ai.airreborn

import org.json.JSONObject
import org.json.JSONArray

fun main(){
    var checks=0
    fun verify(v:Boolean){check(v);checks++}
    val token="test"
    // Mock transport only; this runs on JVM without a device or provider.
    val calls=mutableListOf<String>()
    val result=TypedRemote.run(Step("workflow_run","Revision"),token,"en-IN"){p,b,t->
        verify(t==token&&p=="/api/ai/air-workflows")
        val action=b?.optString("action")?:"list";calls.add(action)
        when(action){
            "list"->JSONObject().put("workflows",JSONArray().put(JSONObject().put("title","Revision").put("id","owned").put("revision",4)))
            "run"->{verify(b!!.getInt("revision")==4&&b.getBoolean("confirmed")&&b.getString("id")=="owned")
                JSONObject().put("run",JSONObject().put("id","run-id").put("status","queued"))}
            "advance"->JSONObject().put("run",JSONObject().put("id","run-id").put("status","waiting"))
            else->error("unexpected request")
        }
    }
    verify(calls==listOf("list","run","advance"))
    verify(result.openCenter&&result.message.contains("waiting")&&result.message.contains("Review"))
    val fact=TypedRemote.run(Step("memory_save","My name is Alex"),token,"en-IN"){p,b,t->
        verify(p=="/api/ai/air-memory"&&t==token&&b!!.getBoolean("confirmed")&&b.optString("fact")=="My name is Alex")
        JSONObject().put("ok",true)
    }
    verify(fact.message.contains("saved"))
    verify(runCatching{TypedRemote.run(Step("workflow_run","Missing"),token,"en-IN"){_,_,_->JSONObject().put("workflows",JSONArray())}}.isFailure)
    verify(runCatching{TypedRemote.run(Step("life_create","Test"),token,"en-IN"){_,_,_->JSONObject()}}.isFailure)
    println("PASS: $checks typed transport and review assertions")
}
