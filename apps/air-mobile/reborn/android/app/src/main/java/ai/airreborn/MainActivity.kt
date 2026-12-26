package ai.airreborn

import android.Manifest
import android.app.*
import android.content.*
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.*
import android.provider.Settings
import android.text.InputType
import android.view.*
import android.widget.*
import org.json.JSONObject
import java.util.concurrent.Executors

class MainActivity:Activity(){
    private lateinit var session:Session
    private lateinit var box:LinearLayout
    private var status:TextView?=null
    private var consoleLog:TextView?=null
    private val worker=Executors.newSingleThreadExecutor()
    private val ink=Color.rgb(238,231,226)
    private val muted=Color.rgb(155,143,145)
    private val red=Color.rgb(183,53,62)
    private val bg=Color.rgb(19,16,20)
    private var registered=false
    private var openedHub=false
    private var startTalk=false
    private var typedEpoch=0
    private var viewGeneration=0
    private val hidePasswords=mutableListOf<()->Unit>()
    private val receiver=object:BroadcastReceiver(){override fun onReceive(c:Context?,i:Intent?){status?.text=i?.getStringExtra("status")?:WakeService.lastStatus; refreshConsole()}}
    private fun dp(x:Int)=(x*resources.displayMetrics.density).toInt()
    override fun onCreate(saved:Bundle?){
        super.onCreate(saved);window.statusBarColor=bg;window.navigationBarColor=bg
        session=Session(this)
        if(Build.VERSION.SDK_INT>=33)registerReceiver(receiver,IntentFilter(WakeService.STATUS),Context.RECEIVER_NOT_EXPORTED)
        else @Suppress("DEPRECATION") registerReceiver(receiver,IntentFilter(WakeService.STATUS))
        registered=true
        if(session.rawToken()!=null)validate() else welcome()
    }
    private fun screen(){
        hidePasswords.forEach{it()};hidePasswords.clear();viewGeneration++;status=null;consoleLog=null
        val sc=ScrollView(this);sc.setFillViewport(true);sc.setBackgroundColor(bg)
        box=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(26),dp(28),dp(26),dp(28))}
        sc.addView(box);setContentView(sc)
    }
    private fun text(v:String,size:Float=15f,color:Int=ink,bold:Boolean=false):TextView {
        val t=TextView(this).apply{text=v;textSize=size;setTextColor(color);if(bold)setTypeface(null,Typeface.BOLD);setPadding(0,dp(7),0,dp(7))}
        box.addView(t);return t
    }
    private fun art(h:Int=170){box.addView(EmberView(this),LinearLayout.LayoutParams(-1,dp(h)))}
    private fun button(label:String,action:()->Unit):Button {
        val b=Button(this).apply{text=label;isAllCaps=false;textSize=15f;setTextColor(ink);background=GradientDrawable().apply{cornerRadius=dp(18).toFloat();setColor(Color.rgb(90,29,38))};setOnClickListener{action()}}
        val lp=LinearLayout.LayoutParams(-1,dp(54)).apply{topMargin=dp(9);bottomMargin=dp(4)};box.addView(b,lp);return b
    }
    private fun field(label:String,password:Boolean=false,type:Int=InputType.TYPE_CLASS_TEXT):EditText {
        val e=EditText(this).apply{hint=label;setHintTextColor(muted);setTextColor(ink);inputType=if(password)InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_PASSWORD else type;setPadding(dp(12),dp(8),dp(12),dp(8));background=GradientDrawable().apply{setColor(Color.rgb(35,28,33));cornerRadius=dp(12).toFloat()}}
        val fieldParams=LinearLayout.LayoutParams(-1,dp(53)).apply{topMargin=dp(7)}
        if(!password){box.addView(e,fieldParams);return e}
        val row=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
        row.addView(e,LinearLayout.LayoutParams(0,-1,1f))
        var visible=false
        val toggle=Button(this).apply{isAllCaps=false;textSize=12f;minWidth=0;minimumWidth=0;setTextColor(ink);setPadding(dp(8),0,dp(8),0);background=GradientDrawable().apply{cornerRadius=dp(12).toFloat();setColor(Color.rgb(35,28,33))}}
        fun show(value:Boolean){
            val position=e.selectionEnd.coerceIn(0,e.text.length)
            visible=value
            e.transformationMethod=if(value)null else android.text.method.PasswordTransformationMethod.getInstance()
            e.setSelection(position)
            toggle.text=if(value)"Hide" else "Show"
            toggle.contentDescription=(if(value)"Hide " else "Show ")+label
        }
        show(false);toggle.setOnClickListener{show(!visible)}
        row.addView(toggle,LinearLayout.LayoutParams(dp(72),-1).apply{marginStart=dp(6)})
        box.addView(row,fieldParams);hidePasswords.add{show(false)}
        return e
    }
    private fun welcome(){
        screen();text("A I R",48f,ink,true);art(260);text("Your intelligence. Always ready.",23f,ink,true);text("A personal agent by VEYLQON",14f,muted);button("Get started"){authChoice()}
    }
    private fun authChoice(){
        screen();art(130);text("AIR",40f,ink,true);text("Connect your account",24f,ink,true)
        button("Log in"){login()};button("Create account"){register()}
    }
    private fun login(){
        screen();text("Log in",32f,ink,true)
        val id=field("Email or username");val pwd=field("Password",true)
        val msg=text("",13f,muted)
        button("Log in"){
            val identifier=id.text.toString().trim();val password=pwd.text.toString()
            if(identifier.isBlank()||password.isBlank()){msg.text="Enter both fields.";return@button}
            auth("/api/mobile/login",JSONObject().put("identifier",identifier).put("password",password).put("remember",true),msg)
        };button("Back"){authChoice()}
    }
    private fun register(){
        screen();text("Create account",30f,ink,true);text("Use your VEYLQON account across services.",14f,muted)
        val name=field("Full name");val email=field("Email",type=InputType.TYPE_CLASS_TEXT or InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS)
        val user=field("Username");val phone=field("Phone number",type=InputType.TYPE_CLASS_PHONE);val dob=field("Date of birth (YYYY-MM-DD)")
        val gender=field("Gender (male / female / other / prefer_not_to_say)")
        val pass=field("Password (12+ characters)",true);val confirm=field("Confirm password",true)
        val msg=text("",13f,muted)
        button("Create account"){
            if(pass.text.length<12||pass.text.toString()!=confirm.text.toString()){msg.text="Passwords must match and contain at least 12 characters.";return@button}
            val payload=JSONObject().put("name",name.text.toString()).put("email",email.text.toString().trim()).put("username",user.text.toString().trim()).put("phone",phone.text.toString()).put("dob",dob.text.toString()).put("gender",gender.text.toString()).put("timezone",java.util.TimeZone.getDefault().id).put("password",pass.text.toString()).put("confirmPassword",confirm.text.toString()).put("remember",true)
            auth("/api/mobile/register",payload,msg)
        };button("Back"){authChoice()}
    }
    private fun auth(path:String,body:JSONObject,msg:TextView){
        val epoch=viewGeneration;msg.text="Connecting securely…"
        worker.execute{try{
            val r=BrainClient.json(path,body)
            val u=r.optJSONObject("user")?:throw IllegalStateException("Missing account in response")
            val verified=!u.optBoolean("emailRequired",false)||u.optBoolean("emailVerified",false)
            val token=r.optString("token");val expiry=r.optString("expires")
            runOnUiThread{if(epoch!=viewGeneration)return@runOnUiThread;try{typedEpoch++;WakeService.workflowDraft=null;V2Conversation.clear();session.save(token,expiry,verified);if(verified)dashboard() else verify()}catch(e:Exception){msg.text="Invalid account session."}}
        }catch(e:Exception){runOnUiThread{if(epoch==viewGeneration)msg.text=e.message?:"Connection failed."}}}
    }
    private fun validate(){
        screen();text("Checking account…",24f,ink,true);val msg=text("",14f,muted);val epoch=viewGeneration
        val token=session.rawToken()?:run{welcome();return}
        val offline=runCatching{
            val cm=getSystemService(android.net.ConnectivityManager::class.java)
            val caps=cm.getNetworkCapabilities(cm.activeNetwork)
            caps==null||!caps.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET)
        }.getOrDefault(false)
        if(offline&&session.token()!=null){openedHub=true;dashboard();status?.text="Offline standby, sir. Local commands available.";return}
        worker.execute{try{
            val u=BrainClient.json("/api/session",token=token).optJSONObject("user")?:throw IllegalStateException("Account unavailable")
            val ok=!u.optBoolean("emailRequired",false)||u.optBoolean("emailVerified",false)
            runOnUiThread{if(epoch==viewGeneration){session.verify(ok);if(ok)dashboard() else verify()}}
        }catch(e:Exception){runOnUiThread{if(epoch==viewGeneration){msg.text="Unable to check account. AIR stays inactive.";button("Retry"){validate()};button("Sign out"){signout()}}}}}
    }
    private fun verify(){
        screen();text("Verify email",30f,ink,true);text("AIR stays inactive until verification.",14f,muted)
        val token=session.rawToken()?:run{welcome();return};val msg=text("",13f,muted);val code=field("6-digit code",type=InputType.TYPE_CLASS_NUMBER)
        button("Send verification code"){worker.execute{try{BrainClient.json("/api/auth/send-verification-code",JSONObject(),token);runOnUiThread{msg.text="Code request accepted."}}catch(e:Exception){runOnUiThread{msg.text=e.message?:"Request failed"}}}}
        button("Verify"){val c=code.text.toString();if(!c.matches(Regex("[0-9]{6}"))){msg.text="Enter the six-digit code.";return@button}
            worker.execute{try{BrainClient.json("/api/auth/verify-code",JSONObject().put("code",c),token);runOnUiThread{validate()}}catch(e:Exception){runOnUiThread{msg.text=e.message?:"Verification failed"}}}
        };button("Sign out"){signout()}
    }
    private fun refreshConsole(){
        consoleLog?.text=V2Conversation.render()
    }
    private fun dashboard(){
        screen();text("AIR  /  COMMAND",13f,red,true);art(145);text("Standing by, sir.",30f,ink,true)
        button("Open Command Center"){startActivity(Intent(this,WorkflowActivity::class.java))}
        button("Start voice conversation"){voicePage()}
        status=text(WakeService.lastStatus,16f,muted)
        button(if(WakeService.running)"Disarm background listening" else "Arm hands-free standby"){if(WakeService.running){stopService(Intent(this,WakeService::class.java));dashboard()}else requestMic()}
        text("Device control",19f,ink,true);text("One setup for local Android commands. Android may require individual system permissions or on-screen actions.",13f,muted)
        button("Device control setup"){deviceSetup()}
        // AIR v2's Run and conversation console, backed by the existing
        // permission-scoped engine instead of model-driven screen clicks.
        text("Command console",19f,ink,true)
        consoleLog=text(V2Conversation.render(),14f,ink).apply{
            setTextIsSelectable(true);setPadding(dp(12),dp(12),dp(12),dp(12))
            background=GradientDrawable().apply{cornerRadius=dp(12).toFloat();setColor(Color.rgb(35,28,33))}
        }
        val command=field("Tell AIR what to do")
        button("Run"){
            val input=command.text.toString().trim()
            if(input.isNotBlank()){if(WakeService.running)startService(Intent(this,WakeService::class.java).setAction(WakeService.TEXT).putExtra("text",input.take(1200)))else runTyped(input.take(1200));command.setText("");refreshConsole()}
        }
        button("Stop current task"){
            if(WakeService.running)startService(Intent(this,WakeService::class.java).setAction(WakeService.INTERRUPT)) else {typedEpoch++;LocalModel.cancel();status?.text="Stopped, sir."}
        }
        button("Clear conversation"){V2Conversation.clear();refreshConsole()}
        button("Save conversation to AIR files"){
            val snapshot=V2Conversation.render()
            if(snapshot=="Standing by, sir."){status?.text="No conversation to save.";return@button}
            val token=session.token()?:return@button;val ep=viewGeneration
            AlertDialog.Builder(this).setTitle("Save conversation privately?").setMessage("Save this exact transcript to your VEYLQON AIR file workspace. It is not sent to a language model.").setPositiveButton("Save"){_,_->
                worker.execute{try{BrainClient.json("/api/ai/air-workflows",JSONObject().put("action","upload").put("confirmed",true).put("name","chat-"+System.currentTimeMillis()+".txt").put("mime","text/plain").put("content",snapshot),token);runOnUiThread{if(ep==viewGeneration)status?.text="Conversation saved to AIR Files, sir."}}catch(e:Exception){runOnUiThread{if(ep==viewGeneration)status?.text=e.message?:"Unable to save chat."}}}
            }.setNegativeButton("Cancel",null).show()
        }
        text("Conversation stays in memory on this device. Only authorized text questions go to VEYLQON cloud.",12f,muted)
        text("Voice pack: ${AirNeuralVoice.status()} • independent British male",12f,muted)
        button("My memory"){memoryPage()}
        button("Review code draft"){reviewDraft()}
        button("Intelligence and wake settings"){settings()}
        button("Sign out"){signout()}
        if(!openedHub){openedHub=true;startActivity(Intent(this,WorkflowActivity::class.java))}
        val epoch=viewGeneration
        session.token()?.let{token->worker.execute{
            val admin=runCatching{BrainClient.json("/api/ai/air-admin",token=token)}.getOrNull()
            if(admin?.optBoolean("admin")==true)runOnUiThread{if(epoch==viewGeneration)button("AIR administration"){adminPage()}}
        }}
    }
    private fun voicePage(){
        screen();text("AIR  /  VOICE SESSION",13f,red,true);art(235)
        status=text(WakeService.lastStatus,20f,ink,true)
        text("Hands-free voice turns. Enable wired-headset spoken interrupt in Intelligence settings, or use the interrupt control.",13f,muted)
        consoleLog=text(V2Conversation.render(),14f,ink).apply{setTextIsSelectable(true)}
        button("Connect voice"){startTalk=true;requestMic()}
        button("Interrupt / listen now"){
            if(WakeService.running)startService(Intent(this,WakeService::class.java).setAction(WakeService.INTERRUPT))
            else {startTalk=true;requestMic()}
        }
        button("End conversation and disarm"){stopService(Intent(this,WakeService::class.java));dashboard()}
        button("Back to command console"){dashboard()}
    }
    private fun runTyped(input:String){
        if(session.token()==null)return
        val generation=viewGeneration
        val job=++typedEpoch
        fun reply(s:String){if(generation==viewGeneration&&job==typedEpoch){V2Conversation.add("AIR",s);status?.text=s;refreshConsole()}}
        V2Conversation.add("You",input);refreshConsole()
        LocalMath.solve(input)?.let{reply(it);return}
        val actions=CommandCore.parse(input)
        if(actions.size!=1){reply("For multi-step tasks, create a workflow in Command Center.");return}
        val step=actions.single()
        val token=session.token()?:return
        if(step.action=="workflow_create"){
            if(!session.cloud){reply("Enable authorized cloud planning under Intelligence settings.");return}
            AlertDialog.Builder(this).setTitle("Draft a workflow?").setMessage(step.arg).setPositiveButton("Draft"){_,_->
                worker.execute{try{val plan=BrainClient.json("/api/ai/air-workflows/plan",JSONObject().put("goal",step.arg).put("confirmed",true),token).getJSONObject("draft")
                    runOnUiThread{if(generation==viewGeneration&&job==typedEpoch){WakeService.workflowDraft=plan.toString();reply("Draft ready. Review it in Command Center.");startActivity(Intent(this,WorkflowActivity::class.java))}}
                }catch(e:Exception){runOnUiThread{reply(e.message?:"Draft unavailable.")}}}
            }.setNegativeButton("Cancel",null).show();return
        }
        if(step.action in setOf("workflow_list","workflow_run","memory_save","memory_clear","memory_list","life_create","life_list","research")){
            val execute={
                worker.execute {
                    val result=try {TypedRemote.run(step,token,session.language)}
                    catch(e:Exception){TypedRemote.Result("Operation not verified. No automatic retry. "+(e.message?:"").take(160))}
                    runOnUiThread{if(generation==viewGeneration&&job==typedEpoch&&token==session.token()){
                        reply(result.message)
                        if(result.openCenter)startActivity(Intent(this,WorkflowActivity::class.java))
                    }}
                }
            }
            if(CommandCore.review(step))AlertDialog.Builder(this).setTitle("Review exact action").setMessage(input).setPositiveButton("Confirm"){_,_->if(job==typedEpoch&&generation==viewGeneration&&token==session.token())execute()}.setNegativeButton("Cancel"){_,_->reply("Cancelled, sir.")}.show() else execute()
            return
        }
        if(step.action=="download_model"){settings();return}
        if(step.action=="execute_draft"){reviewDraft();return}
        if(step.action in setOf("notification_reply","defer_task","retry_task")){reply("Arm voice mode to use this command, sir.");return}
        if(step.action=="ask"){
            status?.text="Working, sir."
            val contextEpoch=AirDialogue.epoch();val cloudHistory=session.cloudDialogue;val question=input.replace(Regex("^(?:cloud|offline) answer ",RegexOption.IGNORE_CASE),"")
            worker.execute{var contextRoute:Boolean?=null;val answer=try{
                when{
                    CommandCore.complex(input)->{require(session.cloud){"Cloud access disabled."};val result=BrainClient.agent(input,token,session.language){partial->runOnUiThread{if(generation==viewGeneration&&job==typedEpoch&&token==session.token())status?.text=partial}}
                        runOnUiThread{if(generation==viewGeneration&&job==typedEpoch&&token==session.token())result.artifact?.let{WakeService.draft=it.toString()}}
                        result.reply+if(result.artifact!=null)" Code draft ready for review." else ""}
                    input.startsWith("cloud answer ",true)->{require(session.cloud){"Cloud access disabled."};BrainClient.answer(AirDialogue.prompt(question,true,cloudHistory),token,session.language){partial->runOnUiThread{if(generation==viewGeneration&&job==typedEpoch&&token==session.token())status?.text=partial}}.also{if(cloudHistory)contextRoute=true}}
                    else->LocalModel.answer(this,AirDialogue.prompt(question,false))?.also{contextRoute=false}?:"Offline model is not ready. Download it or explicitly ask for a cloud answer."
                }
            }catch(e:Exception){e.message?:"Answer unavailable."};runOnUiThread{if(generation==viewGeneration&&job==typedEpoch&&token==session.token()){contextRoute?.let{AirDialogue.remember(contextEpoch,it,question,answer)};reply(answer)}}};return
        }
        val execute={if(generation==viewGeneration&&job==typedEpoch&&token==session.token())reply(DeviceActions(this).run(step).text)}
        if(CommandCore.review(step))AlertDialog.Builder(this).setTitle("Confirm requested action").setMessage(input).setPositiveButton("Confirm"){_,_->execute()}.setNegativeButton("Cancel"){_,_->reply("Cancelled, sir.")}.show() else execute()
    }
    private fun adminPage(){
        screen();text("AIR administration",28f,ink,true);text("AIR operator status only. Model and quota settings are managed by the authorized Cloudflare operator.",13f,muted)
        val msg=text("Loading…",14f,muted);val epoch=viewGeneration
        val token=session.token()?:run{welcome();return}
        worker.execute{try{
            val a=BrainClient.json("/api/ai/air-admin",token=token);require(a.optBoolean("admin"))
            runOnUiThread{if(epoch==viewGeneration){
                msg.text="Cloud configured: ${a.optBoolean("cloudConfigured")}"
                text("Conversational model: ${a.optString("conversationModel")}")
                text("Advanced model: ${a.optString("advancedModel")}")
                val q=a.optJSONObject("quota")
                text(if(q==null)"Managed request quota unavailable." else "Daily request limits: ${q.optInt("perUser")} per account / ${q.optInt("global")} global")
                text("Public reference lookup: ${a.optBoolean("referenceLookup")}")
                text("Total saved memory facts: ${a.optInt("savedFacts")}")
            }}
        }catch(e:Exception){runOnUiThread{if(epoch==viewGeneration)msg.text="AIR admin access unavailable."}}}
        button("Back"){dashboard()}
    }
    private fun requestMic(){
        if(checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){requestPermissions(arrayOf(Manifest.permission.RECORD_AUDIO),101);return}
        if(Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS),102);return}
        arm()
    }
    private fun arm(){if(session.token()==null){welcome();return};try{startForegroundService(Intent(this,WakeService::class.java).setAction(if(startTalk)WakeService.TALK else WakeService.START));startTalk=false;status?.text="Arming local standby…"}catch(e:Exception){status?.text="Android rejected background microphone start."}}
    override fun onRequestPermissionsResult(r:Int,p:Array<out String>,g:IntArray){super.onRequestPermissionsResult(r,p,g);if(r==101||r==102){if(g.firstOrNull()==PackageManager.PERMISSION_GRANTED)requestMic() else status?.text="Permission denied; AIR remains off."}}
    private fun reviewDraft(){
        screen();text("Code draft",29f,ink,true)
        val raw=WakeService.draft
        if(raw==null){text("No current code draft. Ask AIR to generate one.",15f,muted);button("Back"){dashboard()};return}
        val j=BrainClient.validateArtifact(JSONObject(raw))
        text(j.optString("filename"),17f,red,true)
        text(j.optString("content"),13f,ink).apply{typeface=Typeface.MONOSPACE;setTextIsSelectable(true)}
        if(j.optString("language")=="python")button("Mark exact draft reviewed"){
            val hash=java.security.MessageDigest.getInstance("SHA-256").digest(raw.toByteArray()).joinToString(""){"%02x".format(it.toInt() and 255)}
            getSharedPreferences("air_review",MODE_PRIVATE).edit().putString("hash",hash).apply()
            text("Reviewed. Say 'run this code'; AIR will request spoken confirmation.",13f,muted)
        }
        button("Export file"){exportDraft=raw;startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_TITLE,j.optString("filename")),202)}
        button("Back"){dashboard()}
    }
    private var exportDraft:String?=null
    private var exportMemory:Pair<String,String>?=null
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==203){
            val value=exportMemory;exportMemory=null
            if(resultCode==RESULT_OK&&value!=null&&value.first==session.token()&&data?.data!=null)try{
                contentResolver.openOutputStream(data.data!!,"wt")?.use{it.write(value.second.toByteArray(Charsets.UTF_8))}?:throw IllegalStateException("No stream")
                Toast.makeText(this,"Memory exported",Toast.LENGTH_SHORT).show()
            }catch(_:Exception){Toast.makeText(this,"Memory export failed",Toast.LENGTH_LONG).show()}
            return
        }
        if(requestCode==202&&resultCode==RESULT_OK){
            val value=exportDraft;exportDraft=null
            if(value!=null&&data?.data!=null)try{val artifact=BrainClient.validateArtifact(JSONObject(value));contentResolver.openOutputStream(data.data!!,"wt")?.use{it.write(artifact.optString("content").toByteArray())}?:throw IllegalStateException("No stream");Toast.makeText(this,"Exported draft",Toast.LENGTH_SHORT).show()}catch(e:Exception){Toast.makeText(this,"Export failed",Toast.LENGTH_LONG).show()}
        }
    }
    private fun memoryPage(){
        screen();text("My memory",28f,ink,true)
        text("Saved facts belong to your VEYLQON account. Only explicit requests are stored. Memory is not automatically sent to a model.",13f,muted)
        val msg=text("Loading…",14f,muted);val epoch=viewGeneration
        val token=session.token()?:run{welcome();return}
        fun change(payload:JSONObject){
            msg.text="Saving…"
            worker.execute{try{
                require(BrainClient.json("/api/ai/air-memory",payload.put("confirmed",true),token).optBoolean("ok"))
                runOnUiThread{if(epoch==viewGeneration)memoryPage()}
            }catch(e:Exception){runOnUiThread{if(epoch==viewGeneration)msg.text=e.message?:"Memory change failed."}}}
        }
        val newFact=field("Fact to remember")
        button("Save fact"){
            val value=newFact.text.toString().trim()
            if(value.length !in 1..300){msg.text="Enter 1–300 characters.";return@button}
            AlertDialog.Builder(this).setTitle("Remember this fact?").setMessage(value).setPositiveButton("Save"){_,_->change(JSONObject().put("action","remember").put("fact",value))}.setNegativeButton("Cancel",null).show()
        }
        button("Clear all memory"){
            AlertDialog.Builder(this).setTitle("Delete all saved AIR memory?").setMessage("This permanently removes your saved AIR facts from your account.").setPositiveButton("Delete"){_,_->change(JSONObject().put("action","clear"))}.setNegativeButton("Cancel",null).show()
        }
        button("Back"){dashboard()}
        worker.execute{try{
            val rows=BrainClient.json("/api/ai/air-memory",token=token).optJSONArray("memories")?:throw IllegalStateException("Memory unavailable")
            runOnUiThread{if(epoch!=viewGeneration)return@runOnUiThread
                msg.text="${rows.length()} saved facts."
                if(rows.length()>0)button("Export memory"){
                    val snapshot=(0 until rows.length()).joinToString("\n"){rows.getJSONObject(it).optString("fact")}
                    AlertDialog.Builder(this).setTitle("Export saved AIR facts?").setMessage("Choose where to save a plain-text copy.").setPositiveButton("Export"){_,_->
                        exportMemory=token to snapshot
                        startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("text/plain").putExtra(Intent.EXTRA_TITLE,"AIR-memory.txt"),203)
                    }.setNegativeButton("Cancel",null).show()
                }
                for(i in 0 until rows.length()){
                    val row=rows.getJSONObject(i)
                    val value=field("Remembered fact");value.setText(row.optString("fact"))
                    button("Save edited fact"){
                        val fact=value.text.toString().trim()
                        if(fact.length !in 1..300){msg.text="Enter 1–300 characters.";return@button}
                        AlertDialog.Builder(this).setTitle("Update remembered fact?").setMessage(fact).setPositiveButton("Save"){_,_->change(JSONObject().put("action","edit").put("id",row.optString("id")).put("revision",row.optInt("revision")).put("fact",fact))}.setNegativeButton("Cancel",null).show()
                    }
                    button("Forget this fact"){
                        AlertDialog.Builder(this).setMessage("Delete this remembered fact?").setPositiveButton("Delete"){_,_->change(JSONObject().put("action","forget").put("id",row.optString("id")).put("revision",row.optInt("revision")))}.setNegativeButton("Cancel",null).show()
                    }
                }
            }
        }catch(e:Exception){runOnUiThread{if(epoch==viewGeneration)msg.text=e.message?:"Memory unavailable."}}}
    }
    private fun deviceSetup(){
        screen();text("Device control",28f,ink,true);text("Microphone, background indicator and optional transparent Ember overlay. No unrestricted screen or notification access.",14f,muted)
        button("Microphone and background standby"){requestMic()}
        button("Select AIR as Android assistant"){
            if(Build.VERSION.SDK_INT>=29){val role=getSystemService(android.app.role.RoleManager::class.java);if(role.isRoleAvailable(android.app.role.RoleManager.ROLE_ASSISTANT)&&!role.isRoleHeld(android.app.role.RoleManager.ROLE_ASSISTANT))startActivityForResult(role.createRequestRoleIntent(android.app.role.RoleManager.ROLE_ASSISTANT),303)
            else text("Assistant role held or unavailable.",13f,muted)}
            else startActivity(Intent(Settings.ACTION_VOICE_INPUT_SETTINGS))
        }
        val screenOpt=Switch(this).apply{text="Allow local Android assist text preview";setTextColor(ink);isChecked=getSharedPreferences("air_control",MODE_PRIVATE).getBoolean("read_screen",false)}
        screenOpt.setOnCheckedChangeListener{_,v->
            getSharedPreferences("air_control",MODE_PRIVATE).edit().putBoolean("read_screen",v).apply()
        };box.addView(screenOpt)
        button("Allow flashlight access"){if(checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED)requestPermissions(arrayOf(Manifest.permission.CAMERA),104) else text("Flashlight permission granted.",13f,muted)}
        text("Camera permission is used only for flashlight control, never for image capture.",12f,muted)
        button("Enable Ember overlay"){startActivity(Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:$packageName")))}
        text("Alarms and timers use the Clock app; calendar drafts require saving. Wi-Fi, Bluetooth and mobile-data controls use Android settings.",14f,muted)
        if(packageName.endsWith(".notificationlab")){
            text("Notification research",20f,ink,true)
            val settings=getSharedPreferences("air_control",MODE_PRIVATE)
            val announce=Switch(this).apply{text="Announce allowlisted app notifications";setTextColor(ink);isChecked=settings.getBoolean("announcements",false)}
            announce.setOnCheckedChangeListener{_,v->settings.edit().putBoolean("announcements",v).apply()};box.addView(announce)
            NotificationBridge.supported.forEach{(id,label)->val toggle=Switch(this).apply{text=label;setTextColor(ink);isChecked=settings.getBoolean("notify_"+id,false)};toggle.setOnCheckedChangeListener{_,v->settings.edit().putBoolean("notify_"+id,v).apply()};box.addView(toggle)}
            button("Android notification access"){startActivity(Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS))}
            text("Private lab only. Say 'reply to last notification with [message]' and confirm the exact recipient and text by voice. Never bypass Android's access warning.",13f,muted)
        }
        button("Back"){dashboard()}
    }
    private fun settings(){
        screen();text("Intelligence",30f,ink,true)
        val name=field("Wake name");name.setText(session.name)
        val lang=field("Speech recognition locale");lang.setText(session.language)
        val delay=field("Follow-up seconds (60–300)",type=InputType.TYPE_CLASS_NUMBER);delay.setText(session.followupSeconds.toString())
        button("Save wake settings"){session.name=name.text.toString();session.followupSeconds=delay.text.toString().toIntOrNull()?:60;session.language=lang.text.toString().takeIf{it.matches(Regex("[a-z]{2}-[A-Z]{2}"))}?:"en-IN";if(WakeService.running)stopService(Intent(this,WakeService::class.java));dashboard()}
        val cloudContext=Switch(this).apply{text="Include recent cloud answer history (text only)";setTextColor(ink);isChecked=session.cloudDialogue}
        box.addView(cloudContext)
        cloudContext.setOnCheckedChangeListener{_,v->if(v){if(!session.cloud){cloudContext.isChecked=false;text("Enable cloud answers first.",13f,muted)}else AlertDialog.Builder(this).setTitle("Cloud conversation context").setMessage("Recent cloud questions and answers may be included in subsequent cloud requests, within the existing text limit. Offline history and device actions remain private. Disable this switch to clear history.").setPositiveButton("Allow"){_,_->session.cloudDialogue=true}.setNegativeButton("Cancel"){_,_->cloudContext.isChecked=false}.show()}else session.cloudDialogue=false}
        val bargeIn=Switch(this).apply{text="Experimental wired-headset spoken interrupt";setTextColor(ink);isChecked=session.headsetBargeIn}
        box.addView(bargeIn);bargeIn.setOnCheckedChangeListener{_,v->session.headsetBargeIn=v}
        text("With supported wired headphones, say AIR interrupt during playback. Local recognition can only stop speech; it never executes actions. If unavailable use the interrupt button.",13f,muted)
        val cloud=Switch(this).apply{text="Allow text-only cloud answers";setTextColor(ink);isChecked=session.cloud}
        cloud.setOnCheckedChangeListener{_,v->if(v)AlertDialog.Builder(this).setTitle("Cloud answers").setMessage("Only text questions are sent to the existing VEYLQON model. Cloud quota may apply. Allow?").setPositiveButton("Allow"){_,_->session.cloud=true}.setNegativeButton("Cancel"){_,_->cloud.isChecked=false}.setOnCancelListener{cloud.isChecked=false}.show()else session.cloud=false}
        box.addView(cloud)
        val note=text("Local model: "+if(LocalModel.installed(this))"installed" else if(LocalModel.runtimePresent())"available · 219 MB download" else "native runtime not bundled",14f,muted)
        button("Download optional offline model"){
            AlertDialog.Builder(this).setTitle("Offline model · private evaluation").setMessage("Download 219 MB from the pinned model source? License review required before public use.").setPositiveButton("Download"){_,_->worker.execute{try{LocalModel.download(this){done->if(done%1048576<65536)runOnUiThread{note.text="Downloaded ${done/1048576} MB"}};runOnUiThread{note.text="Model verified and ready."}}catch(e:Exception){runOnUiThread{note.text=e.message?:"Download failed."}}}}.setNegativeButton("Cancel",null).show()
        }
        if(session.deferred()!=null){text("One deferred cloud task is saved.",14f,muted);button("Delete saved deferred task"){session.clearDeferred();settings()}}
        button("Back"){dashboard()}
    }
    private fun signout(){
        val token=session.rawToken();stopService(Intent(this,WakeService::class.java));session.clear();openedHub=false;typedEpoch++;exportMemory=null;V2Conversation.clear();getSharedPreferences("air_review",MODE_PRIVATE).edit().clear().apply();WakeService.draft=null;WakeService.workflowDraft=null;NotificationBridge.clear();getSharedPreferences("air_control",MODE_PRIVATE).edit().clear().apply();welcome()
        if(token!=null)worker.execute{try{BrainClient.json("/api/logout",JSONObject(),token)}catch(_:Exception){}}
    }
    override fun onResume(){super.onResume();refreshConsole()}
    override fun onPause(){hidePasswords.forEach{it()};super.onPause()}
    override fun onDestroy(){if(registered)unregisterReceiver(receiver);worker.shutdownNow();super.onDestroy()}
}
