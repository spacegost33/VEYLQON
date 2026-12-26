package ai.airreborn

import android.app.*
import android.content.*
import android.content.pm.ServiceInfo
import android.graphics.PixelFormat
import android.media.AudioManager
import android.media.ToneGenerator
import android.os.*
import android.provider.Settings
import android.speech.*
import android.view.*
import java.util.concurrent.Executors

class WakeService:Service(),RecognitionListener {
    companion object{
        const val START="ai.airreborn.START"
        const val STOP="ai.airreborn.STOP"
        const val STATUS="ai.airreborn.STATUS"
        const val TEXT="ai.airreborn.TEXT"
        const val TALK="ai.airreborn.TALK"
        const val INTERRUPT="ai.airreborn.INTERRUPT"
        @Volatile var lastStatus="Standby disabled"
        @Volatile var running=false
        @Volatile var draft:String?=null
        @Volatile var workflowDraft:String?=null
    }
    private val main=Handler(Looper.getMainLooper())
    private val workers=Executors.newSingleThreadExecutor()
    private lateinit var session:Session
    private lateinit var device:DeviceActions
    private var recognizer:SpeechRecognizer?=null
    private var detector:WakeDetector?=null
    private var detectorBusy=false
    private var detectorEpoch=0
    private var armed=false
    private var active=false
    private var speaking=false
    private var processing=false
    private var voiceTurn:AirNeuralVoice.Turn?=null
    private var speechEpoch=0
    private var barge:SpeechRecognizer?=null
    private var pending:Step?=null
    private var pendingNoticeId:String?=null
    private var noticeReceiverRegistered=false
    private val noticeReceiver=object:BroadcastReceiver(){override fun onReceive(c:Context?,i:Intent?){
        val n=NotificationBridge.current()?:return
        if(!armed||processing||speaking||pending!=null||getSystemService(KeyguardManager::class.java).isDeviceLocked)return
        if(!getSharedPreferences("air_control",MODE_PRIVATE).getBoolean("announcements",false))return
        if(!active)activate(false)
        say("New ${n.app} notification, sir. Would you like to reply?")
    }}
    private var pendingUntil=0L
    private var queue=ArrayDeque<Step>()
    private var epoch=0
    private var overlay:EmberView?=null
    private var errorCount=0
    private var lastInput=0L
    private var lastQuotaQuestion:String?=null
    private val nudge=Runnable{if(active&&!processing&&!speaking){publish("Standing by. Anything else, sir?");say("Anything else, sir.",resetFollowup=false){main.removeCallbacks(idle);if(active)main.postDelayed(idle,15000)}}}
    private val idle=Runnable{if(active&&!processing&&!speaking){dormant()}}
    private val listen=Runnable{beginListen()}
    override fun onBind(intent:Intent?)=null
    override fun onCreate(){
        super.onCreate();session=Session(this);device=DeviceActions(this)
        AirNeuralVoice.acquire(this)
        if(Build.VERSION.SDK_INT>=33)registerReceiver(noticeReceiver,IntentFilter("ai.airreborn.NOTICE"),Context.RECEIVER_NOT_EXPORTED) else @Suppress("DEPRECATION") registerReceiver(noticeReceiver,IntentFilter("ai.airreborn.NOTICE"))
        noticeReceiverRegistered=true
    }
    override fun onStartCommand(intent:Intent?,flags:Int,startId:Int):Int{
        if(intent?.action==STOP){stopSelf();return START_NOT_STICKY}
        if(session.token()==null){publish("Sign in first.");stopSelf();return START_NOT_STICKY}
        if(!armed){
            val nm=getSystemService(NotificationManager::class.java)
            nm.createNotificationChannel(NotificationChannel("air_wake","AIR background microphone",NotificationManager.IMPORTANCE_LOW))
            val stop=PendingIntent.getService(this,1,Intent(this,WakeService::class.java).setAction(STOP),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val open=PendingIntent.getActivity(this,0,Intent(this,MainActivity::class.java),PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
            val notification=Notification.Builder(this,"air_wake").setSmallIcon(android.R.drawable.ic_btn_speak_now).setContentTitle("AIR standby").setContentText("Microphone listening locally • tap to open AIR").setContentIntent(open).setOngoing(true).addAction(android.R.drawable.ic_delete,"Stop",stop).build()
            try{if(Build.VERSION.SDK_INT>=30)startForeground(100,notification,ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE) else startForeground(100,notification)}
            catch(e:Exception){publish("Android did not allow background microphone.");stopSelf();return START_NOT_STICKY}
            armed=true;running=true;publish("Standby armed. Say ${session.name}.")
            if(Build.VERSION.SDK_INT>=31&&SpeechRecognizer.isOnDeviceRecognitionAvailable(this)){
                recognizer=SpeechRecognizer.createOnDeviceSpeechRecognizer(this).apply{setRecognitionListener(this@WakeService)}
            }else publish("On-device speech engine unavailable. Local wake may still work; install an offline recognizer for commands.")
            scheduleListen(100)
        }
        if(intent?.action==TALK&&!getSystemService(KeyguardManager::class.java).isDeviceLocked){if(active){resetIdle();publish("Listening, sir.")}else activate()}
        if(intent?.action==INTERRUPT&&active&&!getSystemService(KeyguardManager::class.java).isDeviceLocked){interrupt();return START_NOT_STICKY}
        if(intent?.action==TEXT){val text=intent.getStringExtra("text")?.take(1200);if(!text.isNullOrBlank()){if(!active)activate(false);if(CommandCore.parse(text).firstOrNull()?.action=="stop"){interrupt()}else if(speaking){publish("AIR is speaking. Interrupt first or wait for the reply.")}else handle(text)}}
        return START_NOT_STICKY
    }
    private fun publish(s:String){lastStatus=s;sendBroadcast(Intent(STATUS).setPackage(packageName).putExtra("status",s))}
    private fun scheduleListen(ms:Long=250){main.removeCallbacks(listen);if(armed&&!speaking)main.postDelayed(listen,ms)}
    private fun beginListen(){
        if(!armed||speaking)return
        if(!session.active()){stopSelf();return}
        if(!active&&session.name.equals("AIR",true)){
            if(detectorBusy)return
            recognizer?.cancel();detectorBusy=true;val ep=++detectorEpoch
            detector=WakeDetector(this,{armed&&session.active()},{main.post{if(armed&&!active)publish("Local wake ready, sir. Say AIR.")}}){heard,error->main.post{
                if(ep!=detectorEpoch)return@post
                detectorBusy=false;detector=null
                if(!armed)return@post
                if(heard&&!active){activate();return@post}
                if(error.isNotBlank())publish("Local wake: $error. Retrying.")
                scheduleListen(if(error.isNotBlank())2000 else 100)
            }}
            detector?.start();return
        }
        if(detectorBusy){scheduleListen(250);return}
        val i=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,session.language).putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,3)
        if(Build.VERSION.SDK_INT>=34){i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_DETECTION,true);i.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH,RecognizerIntent.LANGUAGE_SWITCH_QUICK_RESPONSE);i.putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES,arrayListOf("en-IN","kn-IN","hi-IN",session.language).distinct().let{ArrayList(it)})}
        try{recognizer?.startListening(i)}catch(e:Exception){scheduleListen(1500)}
    }
    private fun activate(cue:Boolean=true){
        if(active)return
        active=true;detector?.stop();lastInput=SystemClock.elapsedRealtime();showOverlay();resetIdle()
        publish("Listening, sir.")
        if(cue)say("Ready, sir.",2200) else scheduleListen()
    }
    private fun resetIdle(){main.removeCallbacks(nudge);main.removeCallbacks(idle);if(active){main.postDelayed(nudge,(session.followupSeconds-15)*1000L);main.postDelayed(idle,session.followupSeconds*1000L)}}
    private fun stopBarge(){val b=barge;barge=null;try{b?.cancel();b?.destroy()}catch(_:Exception){}}
    private fun headsetPresent():Boolean=runCatching{
        getSystemService(AudioManager::class.java).getDevices(AudioManager.GET_DEVICES_OUTPUTS).any{
            it.type in setOf(android.media.AudioDeviceInfo.TYPE_WIRED_HEADPHONES,android.media.AudioDeviceInfo.TYPE_WIRED_HEADSET,android.media.AudioDeviceInfo.TYPE_USB_HEADSET)
        }
    }.getOrDefault(false)
    // Opt-in, wired-headset-only local interruption. Never route this recognizer
    // to handle(), confirmations, models or tools: its sole authority is stop.
    private fun startBarge(speech:Int,text:String,attempt:Int=1){
        if(!session.headsetBargeIn||!headsetPresent()||AirBargeIn.spokenPhrase(text)||Build.VERSION.SDK_INT<31||!SpeechRecognizer.isOnDeviceRecognitionAvailable(this))return
        stopBarge()
        val b=runCatching{SpeechRecognizer.createOnDeviceSpeechRecognizer(this)}.getOrNull()?:return
        barge=b
        fun check(r:Bundle?){
            if(barge!==b||speech!=speechEpoch||!speaking||!headsetPresent()||getSystemService(KeyguardManager::class.java).isDeviceLocked)return
            if(r?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.let(AirBargeIn::matches)==true)interrupt()
        }
        b.setRecognitionListener(object:RecognitionListener{
            override fun onReadyForSpeech(p:Bundle?){};override fun onBeginningOfSpeech(){};override fun onRmsChanged(r:Float){};override fun onBufferReceived(b:ByteArray?){};override fun onEndOfSpeech(){}
            override fun onError(e:Int){if(barge===b){stopBarge();if(attempt<3&&e in setOf(SpeechRecognizer.ERROR_NO_MATCH,SpeechRecognizer.ERROR_SPEECH_TIMEOUT))main.postDelayed({if(speech==speechEpoch&&speaking)startBarge(speech,text,attempt+1)},450)}}
            override fun onResults(r:Bundle?){check(r);if(barge===b){stopBarge();if(attempt<3)main.postDelayed({if(speech==speechEpoch&&speaking)startBarge(speech,text,attempt+1)},450)}}
            override fun onPartialResults(r:Bundle?){check(r)}
            override fun onEvent(t:Int,p:Bundle?){}
        })
        try{b.startListening(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE,"en-IN").putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1))}catch(_:Exception){stopBarge()}
    }
    private fun interrupt(){stopBarge();
        epoch++;speechEpoch++;LocalModel.cancel();pending=null;queue.clear();processing=false;recognizer?.cancel();voiceTurn?.cancel();voiceTurn=null;speaking=false
        publish("Interrupted, sir. Listening again.");resetIdle();scheduleListen(100)
    }
    private fun dormant(){stopBarge();
        epoch++;speechEpoch++;LocalModel.cancel();pending=null;queue.clear();processing=false;active=false;voiceTurn?.cancel();voiceTurn=null;speaking=false
        main.removeCallbacks(nudge);main.removeCallbacks(idle);hideOverlay()
        publish("Standing by. Say ${session.name} to wake.");scheduleListen()
    }
    private fun say(text:String,limit:Long=16000,resetFollowup:Boolean=true,after:()->Unit={}){
        stopBarge();val speech=++speechEpoch
        V2Conversation.add("AIR",text);publish(text);if(recognizer!=null)recognizer?.cancel();main.removeCallbacks(listen);speaking=true
        if(voiceTurn!=null){voiceTurn?.cancel();voiceTurn=null}
        val finish={if(speech==speechEpoch){stopBarge();speaking=false;voiceTurn=null;if(armed){if(resetFollowup)resetIdle();scheduleListen(200);after()}} }
        val turn=AirNeuralVoice.speak(text,limit){ok,started->
            if(speech==speechEpoch&&!ok&&!started)try{ToneGenerator(AudioManager.STREAM_MUSIC,35).apply{startTone(ToneGenerator.TONE_PROP_BEEP,110);main.postDelayed({release()},180)}}catch(_:Exception){}
            finish()
        }
        voiceTurn=turn
        if(turn!=null)main.postDelayed({if(speech==speechEpoch&&speaking)startBarge(speech,text)},350)
        if(turn==null){try{ToneGenerator(AudioManager.STREAM_MUSIC,35).apply{startTone(ToneGenerator.TONE_PROP_BEEP,100);main.postDelayed({release()},170)}}catch(_:Exception){};finish()}
    }
    private fun handle(input:String){
        if(!active)return
        if(getSystemService(KeyguardManager::class.java).isDeviceLocked){say("Unlock the device before issuing commands, sir.");return}
        if(session.token()==null){stopSelf();return}
        V2Conversation.add("You",input);publish("Received, sir.");lastInput=SystemClock.elapsedRealtime();resetIdle()
        val steps=CommandCore.parse(input)
        if(steps.firstOrNull()?.action=="sleep"){say("Standing by. Call me when needed, sir."){dormant()};return}
        if(steps.firstOrNull()?.action=="stop"){val reviewed=pending;epoch++;LocalModel.cancel();queue.clear();pending=null;processing=false;if(reviewed?.action=="workflow_approve")say("Stopped listening to that approval, sir. The workflow remains paused in Command Center.")else say("Stopped, sir. Standing by.");return}
        if(processing){publish("Working, sir. Say stop to cancel the response.");return}
        pending?.let{p ->
            if(SystemClock.elapsedRealtime()>pendingUntil){pending=null;queue.clear();say("Confirmation expired. Repeat the command, sir.");return}
            when(CommandCore.confirmation(input)){
                1->{pending=null;if(p.action in setOf("life_create","execute_draft","memory_save","memory_clear","research","workflow_create","workflow_run","workflow_approve")){remoteAction(p);return}
                    if(p.action=="download_model"){downloadModel();return}
                    if(p.action=="defer_task"){deferTask(p.arg);return}
                    if(p.action=="retry_task"){ask(p.arg,true);return};val r=if(p.action=="notification_reply")NotificationBridge.reply(this,pendingNoticeId.orEmpty(),p.arg) else device.run(p);pendingNoticeId=null;say("Affirmative, sir. "+r.text){if(r.proceed)next() else queue.clear()};return}
                -1->{pending=null;queue.clear();say("Cancelled, sir. Standing by.");return}
                else->{say("Please confirm or cancel the requested action, sir.");return}
            }
        }
        queue.clear();queue.addAll(steps);next()
    }
    private fun next(){
        if(!armed||!active)return
        var step=queue.removeFirstOrNull()?:run{resetIdle();scheduleListen();return}
        if(step.action=="defer_task"){
            val q=lastQuotaQuestion
            if(q==null){say("No quota-blocked task to postpone, sir.");return}
            step=step.copy(arg=q)
        } else if(step.action=="retry_task"){
            val q=session.deferred()
            if(q==null){say("No saved deferred task, sir.");return}
            step=step.copy(arg=q)
        }
        if(step.action=="execute_draft"&&draft==null){say("No reviewed code draft is available, sir.");queue.clear();return}
        if(step.action=="notification_reply"){
            val n=NotificationBridge.current()
            if(n==null||n.action==null||n.recipient.isBlank()){say("No supported current notification reply, sir.");queue.clear();return}
            pendingNoticeId=n.id;pending=step;pendingUntil=SystemClock.elapsedRealtime()+60000
            say("Confirm sending this exact reply to ${n.recipient} on ${n.app}: ${step.arg}?");return
        }
        if(CommandCore.review(step)){
            pending=step;pendingUntil=SystemClock.elapsedRealtime()+60000
            val details=when(step.action){"timer"->"${step.number} second timer";"alarm"->"alarm at %02d:%02d".format(step.number/60,step.number%60);"execute_draft"->"running the reviewed Python draft "+(draft?.let{org.json.JSONObject(it).optString("filename")}?: "unknown");"download_model"->"downloading the optional 219 megabyte private local model";"defer_task"->"saving this question for later: ${step.arg}";"retry_task"->"retrying this saved cloud task: ${step.arg}";"memory_save"->"saving this fact to your VEYLQON account: ${step.arg}";"memory_clear"->"permanently deleting all AIR memory for your account";"research"->"sending this exact public query to Wikipedia: ${step.arg}";"workflow_create"->"sending this goal to VEYLQON to draft a reviewed workflow: ${step.arg}";"workflow_run"->"running saved workflow ${step.arg}";else->"${step.action}: ${step.arg}"}
            say("Confirm $details, sir?");return
        }
        if(step.action=="ask"){ask(step.arg);return}
        if(step.action in setOf("life_list","memory_list","workflow_list")){remoteAction(step);return}
        val result=device.run(step)
        say(result.text){if(result.proceed)next() else{queue.clear();resetIdle()}}
    }
    private fun ask(input:String,retry:Boolean=false){
        val token=session.token()?:return
        LocalMath.solve(input)?.let{say(it){next()};return}
        processing=true;val current=++epoch;val contextEpoch=AirDialogue.epoch()
        val question=input.replace(Regex("^(?:cloud|offline) answer ",RegexOption.IGNORE_CASE),"")
        val cloudHistory=session.cloudDialogue
        publish("Working, sir.");scheduleListen()
        workers.execute{
            var answer:String;var contextRoute:Boolean?=null
            var artifact:String?=null
            var quota=false
            var success=false
            try{
                if(retry||CommandCore.complex(input)){
                    if(!session.cloud)answer="Complex task requires authorized cloud reasoning, sir. Enable cloud in Intelligence settings, or ask for a limited offline answer."
                    else{
                        val result=BrainClient.agent(input,token,session.language){partial->main.post{if(epoch==current&&active)publish(partial)}}
                        answer=result.reply;success=true
                        artifact=result.artifact?.toString()
                        if(artifact!=null)answer+=" Code draft prepared. Review the file in AIR before asking me to execute it."
                    }
                }else if(input.startsWith("offline answer ",true)){val result=LocalModel.answer(this,AirDialogue.prompt(question,false));if(result!=null)contextRoute=false;answer=result?:"Offline model is not ready, sir."}
                else if(input.startsWith("cloud answer ",true)){
                    if(!session.cloud)answer="Cloud access is disabled, sir." else {answer=BrainClient.answer(AirDialogue.prompt(question,true,cloudHistory),token,session.language){partial->main.post{if(epoch==current&&active)publish(partial)}};if(cloudHistory)contextRoute=true}
                }else {val result=LocalModel.answer(this,AirDialogue.prompt(question,false));if(result!=null)contextRoute=false;answer=result ?: "Offline model is not ready, sir. Download the optional 219 MB model, or say cloud answer followed by your question if you want to use cloud quota."}
            }catch(e:Exception){quota=e.message?.contains("quota",true)==true;answer="Negative, sir. "+(e.message?.take(160)?:"Answer unavailable. Try again later.")
                if(quota)answer+=" Say postpone this task, download offline model, or ask for a limited offline answer."}
            main.post{if(epoch!=current||!active||!armed)return@post;processing=false;contextRoute?.let{AirDialogue.remember(contextEpoch,it,question,answer)};if(artifact!=null)draft=artifact;if(quota)lastQuotaQuestion=input;if(retry&&success)session.clearDeferred();say(answer){next()}}
        }
    }
    private fun downloadModel(){
        processing=true;val current=++epoch;publish("Downloading model, sir. 219 MB.");scheduleListen()
        workers.execute{
            val msg=try{if(LocalModel.installed(this))"Offline model already installed, sir." else {
                var last=0L;LocalModel.download(this){n->if(n-last>=10L*1024*1024){last=n;main.post{if(epoch==current)publish("Downloaded ${n/(1024*1024)} MB of 209 MiB.")}}}
                "Download complete and checksum verified, sir. Offline model is ready for evaluation."
            }}catch(e:Exception){"Model download unavailable, sir. "+(e.message?:"").take(150)}
            main.post{if(current!=epoch||!armed||!active)return@post;processing=false;say(msg){next()}}
        }
    }
    private fun deferTask(question:String){
        try{
            session.defer(question)
            val r=device.run(Step("reminder","to review the postponed AIR task in 12 hours"))
            lastQuotaQuestion=null;say("Task encrypted and saved, sir. Say retry deferred task when ready. "+r.text){next()}
        }catch(e:Exception){say("Unable to save the deferred task, sir.")}
    }
    private fun remoteAction(step:Step){
        val token=session.token()?:return
        val artifact=draft
        if(step.action=="execute_draft"&&(artifact==null||!reviewedDraft(artifact))){say("Review the exact Python draft in AIR first, sir.");queue.clear();return}
        processing=true;val current=++epoch;publish("Working, sir.");scheduleListen()
        workers.execute{
            var workflowReview:Step?=null
            var newWorkflowDraft:String?=null
            val message=try{
                when(step.action){
                    "workflow_create"->{
                        if(!session.cloud)throw IllegalStateException("Cloud planning is disabled. Enable it in Intelligence settings.")
                        val response=BrainClient.json("/api/ai/air-workflows/plan",org.json.JSONObject().put("goal",step.arg).put("confirmed",true),token)
                        val plan=response.optJSONObject("draft")?:throw IllegalStateException("No workflow draft")
                        newWorkflowDraft=plan.toString()
                        "Workflow draft ready, sir: "+plan.optString("title")+". "+plan.optJSONArray("steps")?.length()+" steps. Open command center, Workflows, and review voice-created draft."
                    }
                    "workflow_list"->{
                        val d=BrainClient.json("/api/ai/air-workflows",token=token);val rows=d.optJSONArray("workflows")?:org.json.JSONArray()
                        if(rows.length()==0)"No saved workflows, sir." else (0 until minOf(rows.length(),8)).joinToString("; "){rows.getJSONObject(it).optString("title")}
                    }
                    "workflow_run","workflow_approve"->{
                        fun call(a:String,id:String)=BrainClient.json("/api/ai/air-workflows",org.json.JSONObject().put("action",a).put("id",id),token).getJSONObject("run")
                        var run=if(step.action=="workflow_approve"){
                            val parts=step.arg.split("|");require(parts.size==2)
                            BrainClient.json("/api/ai/air-workflows",org.json.JSONObject().put("action","approve").put("id",parts[0]).put("hash",parts[1]).put("confirmed",true),token).getJSONObject("run")
                        }else{
                            val rows=BrainClient.json("/api/ai/air-workflows",token=token).optJSONArray("workflows")?:org.json.JSONArray()
                            val hits=(0 until rows.length()).mapNotNull{rows.optJSONObject(it)}.filter{it.optString("title").equals(step.arg,true)}
                            require(hits.size==1){"Choose one exact saved workflow name in AIR."};val w=hits.single()
                            BrainClient.json("/api/ai/air-workflows",org.json.JSONObject().put("action","run").put("id",w.optString("id")).put("revision",w.optInt("revision")).put("request",java.util.UUID.randomUUID().toString()).put("confirmed",true),token).getJSONObject("run")
                        }
                        val runId=run.optString("id")
                        repeat(8){if(run.optString("status")=="queued")run=call("advance",runId)}
                        if(run.optString("status")=="waiting"){
                            val approval=run.optJSONObject("approval");val details=approval?.optJSONObject("step")?.toString().orEmpty()
                            if(details.length in 1..700&&approval!=null){workflowReview=Step("workflow_approve",runId+"|"+approval.optString("hash")); "Exact connected action requires approval, sir: "+details+". Confirm or cancel."}
                            else "Workflow is waiting for exact review in AIR Command Center. I will not execute it without approval, sir."
                        }else "Workflow "+run.optString("status")+", sir. "+run.optJSONArray("log")?.let{if(it.length()>0)it.getJSONObject(it.length()-1).optString("output").take(400) else ""}.orEmpty()
                    }
                    "memory_save","memory_clear"->{
                        val payload=org.json.JSONObject().put("action",if(step.action=="memory_save")"remember" else "clear").put("confirmed",true)
                        if(step.action=="memory_save")payload.put("fact",step.arg)
                        val r=BrainClient.json("/api/ai/air-memory",payload,token);require(r.optBoolean("ok"))
                        if(step.action=="memory_save")"Fact saved to your account, sir." else "Your AIR memory has been cleared, sir."
                    }
                    "memory_list"->{
                        val entries=BrainClient.json("/api/ai/air-memory",token=token).optJSONArray("memories")?:throw IllegalStateException("Memory unavailable")
                        if(entries.length()==0)"No saved facts, sir." else "You have ${entries.length()} saved facts, sir. "+(0 until minOf(3,entries.length())).joinToString("; "){entries.getJSONObject(it).optString("fact")}+". Open My memory to view all."
                    }
                    "research"->{
                        val result=BrainClient.json("/api/ai/air-research",org.json.JSONObject().put("query",step.arg).put("language",session.language.substringBefore("-").takeIf{it in setOf("en","kn","hi")}?: "en").put("consent",true),token)
                        val rows=result.optJSONArray("results")?:throw IllegalStateException("Reference unavailable")
                        if(rows.length()==0)"No public reference results, sir." else {
                            val first=rows.getJSONObject(0)
                            "Wikipedia reference: "+first.optString("title")+". "+first.optString("summary").take(600)+" Source: "+first.optString("url")
                        }
                    }
                    "life_list"->{val list=BrainClient.json("/api/ai/air-agent/tasks",token=token).optJSONArray("tasks")?:throw IllegalStateException("Task list unavailable");(0 until minOf(list.length(),12)).joinToString("; "){i->list.getJSONObject(i).optString("title")}.ifBlank{"No pending Life OS tasks."}}
                    "life_create"->{val title=step.arg.trim();require(title.length in 1..180);val body=org.json.JSONObject().put("kind","lo.tasks").put("data",org.json.JSONObject().put("title",title).put("status","Planned").put("priority","Medium"));val r=BrainClient.json("/api/records",body,token);require(r.optString("id").isNotBlank()&&r.optString("kind")=="lo.tasks"&&r.optString("title")==title); "Task created and verified, sir."}
                    "execute_draft"->{val r=BrainClient.execute(org.json.JSONObject(artifact!!),token); "Python result: "+r.optString("status")+". "+(r.optString("stdout")+" "+r.optString("stderr")).take(1000)}
                    else->"Unsupported operation."
                }
            }catch(e:Exception){"Operation could not be verified, sir. No automatic retry. "+(e.message?:"").take(150)}
            main.post{if(epoch!=current||!armed||!active)return@post;processing=false;if(newWorkflowDraft!=null)workflowDraft=newWorkflowDraft;if(workflowReview!=null){pending=workflowReview;pendingUntil=SystemClock.elapsedRealtime()+60000;say(message)}else say(message){next()}}
        }
    }
    private fun reviewedDraft(artifact:String):Boolean {
        val hash=java.security.MessageDigest.getInstance("SHA-256").digest(artifact.toByteArray()).joinToString(""){"%02x".format(it.toInt() and 255)}
        return getSharedPreferences("air_review",MODE_PRIVATE).getString("hash",null)==hash
    }
    private fun showOverlay(){
        if(!Settings.canDrawOverlays(this)||overlay!=null)return
        try{
            val v=EmberView(this); val density=resources.displayMetrics.density
            val lp=WindowManager.LayoutParams((180*density).toInt(),(96*density).toInt(),WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE,PixelFormat.TRANSLUCENT)
            lp.gravity=Gravity.TOP or Gravity.CENTER_HORIZONTAL;lp.y=(35*density).toInt();getSystemService(WindowManager::class.java).addView(v,lp);overlay=v
        }catch(_:Exception){}
    }
    private fun hideOverlay(){overlay?.let{try{getSystemService(WindowManager::class.java).removeView(it)}catch(_:Exception){}};overlay=null}
    override fun onResults(results:Bundle?){
        if(!armed||speaking)return
        errorCount=0;val texts=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION).orEmpty()
        if(!active){
            val wake=texts.firstNotNullOfOrNull{CommandCore.wake(it,session.name)}
            if(wake!=null){activate(wake.isBlank());if(wake.isNotBlank())handle(wake)}else scheduleListen()
        }else {texts.firstOrNull()?.let(::handle) ?: scheduleListen()}
    }
    override fun onError(error:Int){if(!armed||speaking||detectorBusy)return;errorCount++;if(errorCount==3)publish("Offline speech needs attention. Check installed language recognition.");scheduleListen(if(errorCount<3)350 else 2000)}
    override fun onReadyForSpeech(params:Bundle?){}
    override fun onBeginningOfSpeech(){}
    override fun onRmsChanged(rmsdB:Float){}
    override fun onBufferReceived(buffer:ByteArray?){}
    override fun onEndOfSpeech(){}
    override fun onPartialResults(partialResults:Bundle?){}
    override fun onEvent(eventType:Int,params:Bundle?){}
    override fun onDestroy(){stopBarge();armed=false;running=false;active=false;epoch++;speechEpoch++;draft=null;workflowDraft=null;NotificationBridge.clear();if(noticeReceiverRegistered)unregisterReceiver(noticeReceiver);LocalModel.cancel();main.removeCallbacksAndMessages(null);voiceTurn?.cancel();AirNeuralVoice.release();detector?.stop();recognizer?.destroy();hideOverlay();workers.shutdownNow();publish("AIR standby disabled.");super.onDestroy()}
}
