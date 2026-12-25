package ai.airreborn

import android.app.KeyguardManager
import android.app.assist.AssistContent
import android.app.assist.AssistStructure
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import android.service.voice.VoiceInteractionService
import android.service.voice.VoiceInteractionSession
import android.service.voice.VoiceInteractionSessionService
import android.view.View
import android.widget.*

class AirAssistService:VoiceInteractionService()
class AirAssistSessions:VoiceInteractionSessionService(){
    override fun onNewSession(args:Bundle?):VoiceInteractionSession=AirAssistSession(this)
}
class AirAssistSession(private val c:Context):VoiceInteractionSession(c){
    private var preview:TextView?=null
    private var locallyCollected=""
    private var reveal=false
    override fun onCreate(){super.onCreate();setDisabledShowContext(SHOW_WITH_SCREENSHOT)}
    override fun onCreateContentView():View{
        val b=LinearLayout(c).apply{orientation=LinearLayout.VERTICAL;setPadding(32,24,32,24);setBackgroundColor(Color.rgb(25,19,23))}
        b.addView(TextView(c).apply{text="AIR · screen assistance";textSize=22f;setTextColor(Color.WHITE)})
        preview=TextView(c).apply{text="Screen text remains local. Select Read visible text to preview Android-provided labels.";setTextColor(Color.LTGRAY);textSize=14f}
        b.addView(preview)
        b.addView(Button(c).apply{text="Read visible text";isAllCaps=false;setOnClickListener{
            if(!allowed()){preview?.text="Unlock and enable screen assistance in AIR.";return@setOnClickListener}
            reveal=true;preview?.text=locallyCollected.ifBlank{"No readable labels supplied by Android for this screen."}
        }})
        b.addView(Button(c).apply{text="Open AIR";setOnClickListener{if(!c.getSystemService(KeyguardManager::class.java).isDeviceLocked)startAssistantActivity(Intent(c,MainActivity::class.java));hide()}})
        b.addView(Button(c).apply{text="Close";setOnClickListener{hide()}})
        return b
    }
    private fun allowed()=Session(c).token()!=null&&!c.getSystemService(KeyguardManager::class.java).isDeviceLocked&&c.getSharedPreferences("air_control",Context.MODE_PRIVATE).getBoolean("read_screen",false)
    @Suppress("DEPRECATION")
    override fun onHandleAssist(data:Bundle?,structure:AssistStructure?,content:AssistContent?){
        if(!allowed()||structure==null){locallyCollected="";return}
        val labels=LinkedHashSet<String>();var nodes=0
        fun visit(node:AssistStructure.ViewNode,depth:Int){
            if(depth>20||nodes++>200||labels.size>=30||node.isAssistBlocked||node.visibility!=View.VISIBLE)return
            // Do not read form values, credentials, editable fields, autofill or screenshots.
            if(node.inputType==0&&!node.className.orEmpty().contains("EditText",true)){
                val s=node.text?.toString()?.trim().orEmpty()
                if(s.isNotBlank()&&s.length<=160)labels.add(s)
            }
            for(i in 0 until minOf(node.childCount,40))visit(node.getChildAt(i),depth+1)
        }
        for(i in 0 until minOf(structure.windowNodeCount,3))visit(structure.getWindowNodeAt(i).rootViewNode,0)
        locallyCollected=labels.joinToString("\n").take(1800)
        if(reveal)preview?.text=locallyCollected.ifBlank{"No readable visible labels."}
    }
    override fun onHide(){reveal=false;locallyCollected="";preview?.text="Screen context cleared.";super.onHide()}
    override fun onLockscreenShown(){hide()}
}
