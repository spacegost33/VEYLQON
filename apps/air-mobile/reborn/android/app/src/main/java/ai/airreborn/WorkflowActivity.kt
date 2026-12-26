package ai.airreborn

import android.app.*
import android.content.*
import android.graphics.*
import android.graphics.drawable.GradientDrawable
import android.net.Uri
import android.os.Bundle
import android.provider.OpenableColumns
import android.view.*
import android.widget.*
import org.json.JSONArray
import org.json.JSONObject
import java.time.*
import java.time.format.DateTimeFormatter
import java.util.UUID
import java.util.concurrent.Executors

/** Native, account-scoped Android automation workspace. Provider credentials stay server-side. */
class WorkflowActivity:Activity(){
    private lateinit var session:Session
    private lateinit var box:LinearLayout
    private val worker=Executors.newSingleThreadExecutor()
    private var epoch=0
    private var light=false
    private var current="Overview"
    private var data=JSONObject()
    private var accounts=JSONArray()
    private var catalog=JSONArray()
    private var search=""
    private var cursor=""
    private var cursorNext=""
    private var editId:String?=null
    private var revision=0
    private var titleDraft=""
    private val steps=mutableListOf<JSONObject>()
    private var pendingExport:JSONObject?=null
    private var fileFilter=""
    private var chatFilter=""
    private var runFilter="All"
    private var awaitingConnectorReturn=false
    private val red=Color.rgb(194,60,72)
    private fun ink()=if(light)Color.rgb(40,29,32) else Color.rgb(245,235,232)
    private fun muted()=if(light)Color.rgb(110,90,95) else Color.rgb(168,151,158)
    private fun bg()=if(light)Color.rgb(249,242,239) else Color.rgb(15,12,17)
    private fun card()=if(light)Color.rgb(239,225,222) else Color.rgb(39,29,35)
    private fun dp(v:Int)=(v*resources.displayMetrics.density).toInt()
    private fun rows(a:JSONArray?)=(0 until (a?.length()?:0)).mapNotNull{a?.optJSONObject(it)}
    private fun shape(color:Int,r:Int=18,stroke:Boolean=false)=GradientDrawable().apply{setColor(color);cornerRadius=dp(r).toFloat();if(stroke)setStroke(dp(1),red)}
    private fun json(vararg values:Pair<String,Any?>)=JSONObject().apply{values.forEach{put(it.first,it.second?:JSONObject.NULL)}}
    private fun api(body:JSONObject?=null,plan:Boolean=false):JSONObject{
        val token=session.token()?:throw IllegalStateException("Sign in to VEYLQON first")
        return BrainClient.json(if(plan)"/api/ai/air-workflows/plan" else "/api/ai/air-workflows",body,token)
    }
    private fun work(operation:()->JSONObject,ready:(JSONObject)->Unit){
        val e=epoch
        worker.execute{
            val result=runCatching(operation)
            runOnUiThread{if(e==epoch&&!isFinishing&&!isDestroyed){
                result.onSuccess(ready).onFailure{error(it.message?:"Request failed, sir.")}
            }}
        }
    }
    private fun error(s:String){AlertDialog.Builder(this).setTitle("AIR command center").setMessage(s.take(400)).setPositiveButton("OK",null).show()}
    private fun prompt(title:String,message:String,run:()->Unit){AlertDialog.Builder(this).setTitle(title).setMessage(message).setPositiveButton("Confirm"){_,_->run()}.setNegativeButton("Cancel",null).show()}
    private fun t(value:String,size:Float=15f,bold:Boolean=false,color:Int=ink(),parent:LinearLayout=box):TextView=TextView(this).apply{text=value;textSize=size;setTextColor(color);if(bold)setTypeface(null,Typeface.BOLD);setPadding(0,dp(6),0,dp(6));parent.addView(this)}
    private fun btn(label:String,parent:LinearLayout=box,click:()->Unit):Button=Button(this).apply{
        text=label;isAllCaps=false;setTextColor(ink());textSize=13f;background=shape(card(),12);setPadding(dp(12),0,dp(12),0);setOnClickListener{click()}
        val lp=LinearLayout.LayoutParams(if(parent.orientation==LinearLayout.HORIZONTAL)-2 else -1,dp(48)).apply{setMargins(0,dp(5),dp(6),dp(4))};parent.addView(this,lp)
    }
    private fun field(hintText:String,value:String="",parent:LinearLayout=box,multi:Boolean=false):EditText=EditText(this).apply{
        hint=hintText;setHintTextColor(muted());setTextColor(ink());setText(value);textSize=14f;background=shape(card(),10);setPadding(dp(12),dp(10),dp(12),dp(10))
        if(multi){inputType=android.text.InputType.TYPE_CLASS_TEXT or android.text.InputType.TYPE_TEXT_FLAG_MULTI_LINE;minLines=3}else setSingleLine(true)
        parent.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(5);bottomMargin=dp(5)})
    }
    private fun group():LinearLayout=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(14),dp(10),dp(14),dp(10));background=shape(card());box.addView(this,LinearLayout.LayoutParams(-1,-2).apply{topMargin=dp(10)})}
    private fun row(parent:LinearLayout=box)=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;parent.addView(this,LinearLayout.LayoutParams(-1,-2))}
    override fun onCreate(b:Bundle?){super.onCreate(b);session=Session(this);if(session.token()==null){finish();return};light=getSharedPreferences("air_hq",MODE_PRIVATE).getBoolean("light",false);open("Overview")}
    override fun onResume(){super.onResume();if(::session.isInitialized&&session.token()==null){finish();return};if(awaitingConnectorReturn){awaitingConnectorReturn=false;open("Network")}}
    override fun onDestroy(){epoch++;pendingExport=null;worker.shutdownNow();super.onDestroy()}
    private fun screen(tab:String){
        epoch++;current=tab;window.statusBarColor=bg();window.navigationBarColor=bg()
        val sc=ScrollView(this).apply{isFillViewport=true;setBackgroundColor(bg())}
        box=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(20),dp(18),dp(20),dp(24))};sc.addView(box);setContentView(sc)
        val header=row();t("AIR  /  COMMAND CENTER",14f,true,red,header).apply{layoutParams=LinearLayout.LayoutParams(0,-2,1f)};btn(if(light)"Dark" else "Light",header){light=!light;getSharedPreferences("air_hq",MODE_PRIVATE).edit().putBoolean("light",light).apply();if(current=="Builder")builder() else open(current)}
        t(tab,30f,true)
        val strip=HorizontalScrollView(this).apply{isHorizontalScrollBarEnabled=false};val tabs=LinearLayout(this).apply{orientation=LinearLayout.HORIZONTAL};strip.addView(tabs);box.addView(strip)
        listOf("Overview","Network","Browser","Workflows","Schedules","Chats","Files","Activity").forEach{n->btn(n,tabs){open(n)}.apply{if(n==tab)background=shape(card(),12,true)}}
        val r=row();btn("Talk to AIR",r){finish()};btn("Refresh",r){if(current=="Builder")builder() else open(current)}
    }
    private fun open(tab:String){
        screen(tab);t("Synchronizing account workspace…",13f,false,muted())
        work({api()}){d->data=d;screen(tab);when(tab){"Overview"->overview();"Network"->network();"Browser"->browser();"Workflows"->workflows();"Schedules"->schedules();"Files"->files();"Chats"->chats();"Activity"->activity()}}
    }
    private fun overview(){
        val w=rows(data.optJSONArray("workflows"));val r=rows(data.optJSONArray("runs"))
        val banner=group();t("AIR • SYSTEM ONLINE",12f,true,red,banner);t("Standing by, sir.",24f,true,parent=banner);t("Your apps. One command.",14f,false,muted(),banner);btn("Start conversation",banner){finish()}
        val graph=NetworkView(this,light,rows(accounts).filter{it.optBoolean("active")}.map{it.optString("toolkit")});graph.contentDescription="Connected app network. Details are available in Network."
        box.addView(graph,LinearLayout.LayoutParams(-1,dp(230)))
        if(data.optBoolean("providerConfigured"))work({api(json("action" to "accounts"))}){a->accounts=a.optJSONArray("accounts")?:JSONArray();graph.update(rows(accounts).filter{it.optBoolean("active")}.map{it.optString("toolkit")})}
        val cards=group();t("${w.size} workflows  ·  ${r.size} recent runs",20f,true,parent=cards);t("${r.count{it.optString("status")=="completed"}} completed  •  ${r.count{it.optString("status")=="waiting"}} awaiting approval",14f,false,muted(),cards)
        t(if(data.optBoolean("providerConfigured"))"Connected-app catalog available" else "Connected-app provider not configured",14f,false,muted(),cards);t("Web search: "+if(data.optBoolean("webSearchConfigured"))"Ready" else "Setup required",13f,false,muted(),cards);t("Image generation: "+if(data.optBoolean("imageEnabled"))"Enabled" else "Operator opt-in required",13f,false,muted(),cards);t("Public browser: "+if(data.optBoolean("browserConfigured"))"Ready" else "Setup required",13f,false,muted(),cards);t("Reference editing: "+if(data.optBoolean("imageEditEnabled"))"Ready" else "Operator opt-in required",13f,false,muted(),cards)
        box.addView(RunChart(this,light,r.map{it.optString("status")}),LinearLayout.LayoutParams(-1,dp(165)).apply{topMargin=dp(10)})
        btn("Build a workflow"){newBuilder()};btn("Public browser workspace"){open("Browser")};btn("Explore connected apps"){open("Network")};btn("Saved conversations"){open("Chats")};btn("View activity"){open("Activity")}
        r.take(3).forEach{runCard(it)}
    }
    private fun network(){
        t("Connected apps",18f,true);t("Each account has its own authorization. No device screen or private app data is collected.",13f,false,muted())
        if(!data.optBoolean("providerConfigured")){
            box.addView(NetworkView(this,light,emptyList()),LinearLayout.LayoutParams(-1,dp(230)))
            t("Provider not configured by VEYLQON. Internal workflows, schedules and files remain available.",14f,false,muted());return
        }
        work({api(json("action" to "accounts"))}){a->accounts=a.optJSONArray("accounts")?:JSONArray();renderNetwork()}
    }
    private fun browser(){
        t("Reviewed public navigation",20f,true)
        t("AIR can read public pages or discover links on approved hosts. It never signs into sites, submits forms or controls your private browser session.",14f,false,muted())
        val url=field("Approved public HTTPS URL","https://example.com/")
        btn("Open in Android browser"){reviewPublicUrl(url.text.toString())}
        btn("Build page-reading workflow"){newBrowserWorkflow("read_page",url.text.toString())}
        btn("Build link-discovery workflow"){newBrowserWorkflow("list_links",url.text.toString())}
        if(!data.optBoolean("browserConfigured"))t("Browser Run token missing. Manual browser opening remains available after URL validation.",13f,false,muted())
    }
    private fun newBrowserWorkflow(kind:String,url:String){
        editId=null;revision=0;titleDraft=if(kind=="list_links")"Discover public links" else "Read public page"
        steps.clear();steps.add(json("kind" to kind,"url" to url));builder()
    }
    private fun reviewPublicUrl(raw:String){
        val value=raw.trim();if(value.isBlank()){error("Enter a public HTTPS URL");return}
        prompt("Open external browser?",value+"\nAndroid opens the page; redirects and sign-ins remain under your control."){
            work({api(json("action" to "public_url","url" to value,"confirmed" to true))}){v->
                try{val u=Uri.parse(v.getString("url"));require(u.scheme=="https"&&!u.host.isNullOrBlank()&&u.userInfo==null&&u.port==-1&&u.query==null&&u.fragment==null)
                    startActivity(Intent(Intent.ACTION_VIEW,u).addCategory(Intent.CATEGORY_BROWSABLE))
                }catch(_:Exception){error("No supported browser or approved URL")}
            }
        }
    }
    private fun connectionReadiness(account:JSONObject){
        work({api(json("action" to "connection_check","id" to account.optString("id")))}){v->
            val live=v.getJSONObject("connection");val actions=rows(v.optJSONArray("tools"))
            val details=if(!live.optBoolean("active"))"Provider reports "+live.optString("status")+". Reauthorize before running a workflow." else if(actions.isEmpty())"Connected, but no approved AIR actions are available for this toolkit." else "Provider confirms this connection is active. Execution still requires review.\n\n"+actions.joinToString("\n"){it.optString("name")+" · "+it.optString("slug")}
            AlertDialog.Builder(this).setTitle("Live tool catalog · "+account.optString("alias")).setMessage(details).setPositiveButton("OK",null).show()
        }
    }
    private fun renderNetwork(){
        val active=rows(accounts).filter{it.optBoolean("active")}
        box.addView(NetworkView(this,light,active.map{it.optString("toolkit")}),LinearLayout.LayoutParams(-1,dp(240)))
        rows(accounts).forEach{a->val c=group();t(a.optString("toolkit").uppercase(),17f,true,parent=c);t(a.optString("alias")+"  ·  "+a.optString("status"),13f,false,muted(),c)
            if(a.optBoolean("active"))btn("Check approved actions",c){connectionReadiness(a)}
            btn("Disconnect",c){prompt("Disconnect app?","Revoke AIR access for "+a.optString("alias")){work({api(json("action" to "disconnect","id" to a.optString("id"),"confirmed" to true))}){open("Network")}}}
        }
        val q=field("Search app catalog",search);btn("Search apps"){search=q.text.toString().trim();cursor="";loadCatalog()}
        btn("Browse apps"){search="";cursor="";loadCatalog()}
    }
    private fun loadCatalog(){
        work({api(json("action" to "catalog","search" to search,"cursor" to cursor))}){r->
            catalog=r.optJSONArray("items")?:JSONArray();cursorNext=r.optString("next");screen("Network")
            t("Catalog • "+rows(catalog).size+" results",17f,true);val q=field("Search apps",search);btn("Search"){search=q.text.toString();cursor="";loadCatalog()}
            rows(catalog).forEach{app->val c=group();val slug=app.optString("slug");t(app.optString("name"),17f,true,parent=c);t(app.optString("description"),13f,false,muted(),c)
                val linked=rows(accounts).any{it.optString("toolkit")==slug&&it.optBoolean("active")}
                if(linked)t("CONNECTED",12f,true,red,c)else if(app.optBoolean("connectable"))btn("Connect",c){prompt("Authorize "+app.optString("name")+"?","Open the provider's secure consent page. AIR never asks for your password."){work({api(json("action" to "connect","toolkit" to slug,"confirmed" to true))}){v->
                    val u=Uri.parse(v.optString("url"));if(u.scheme=="https"&&u.host in setOf("app.composio.dev","connect.composio.dev")){awaitingConnectorReturn=true;try{startActivity(Intent(Intent.ACTION_VIEW,u));Toast.makeText(this,"Return to AIR after authorization",Toast.LENGTH_LONG).show()}catch(_:Exception){awaitingConnectorReturn=false;error("Authorization browser not available")}}else error("Invalid authorization link")
                }}}else t("No account connection available",12f,false,muted(),c)
            }
            if(cursorNext.isNotBlank())btn("Next page"){cursor=cursorNext;loadCatalog()}
            btn("Back to connections"){open("Network")}
        }
    }
    private fun workflows(){
        btn("New visual workflow"){newBuilder()}
        btn("Describe a workflow"){newBuilder();aiDraft()}
        btn("Templates"){templates()}
        WakeService.workflowDraft?.let{draft->btn("Review voice-created draft"){loadDraft(JSONObject(draft));WakeService.workflowDraft=null}}
        rows(data.optJSONArray("workflows")).forEach{w->val c=group();t(w.optString("title"),19f,true,parent=c);t("${w.optInt("steps")} nodes  ·  "+if(w.isNull("next"))"Not scheduled" else "Scheduled",13f,false,muted(),c)
            btn("Open builder",c){work({api(json("action" to "get","id" to w.optString("id")))}){loadSaved(it.getJSONObject("workflow"))}}
            btn("Run workflow",c){prompt("Run "+w.optString("title")+"?","Execute the saved plan. Connected app actions and cloud summaries pause for exact approval."){startRun(w)}}
        }
    }
    private fun templates(){
        screen("Templates");t("Start from a real plan",17f,true)
        for((name,items) in listOf(
            "Research report" to listOf(json("kind" to "research","query" to "Artificial intelligence"),json("kind" to "summarize","instruction" to "Summarize the main points and keep source references."),json("kind" to "file","name" to "research.md","content" to "{{previous}}")),
            "Meeting preparation" to listOf(json("kind" to "task","title" to "Prepare meeting agenda"),json("kind" to "file","name" to "agenda.txt","content" to "Meeting agenda: objectives, discussion, decisions, next steps.")),
            "Social post draft" to listOf(json("kind" to "image","prompt" to "Create an original promotional illustration for the reviewed topic","name" to "social-image.jpg"),json("kind" to "file","name" to "caption.txt","content" to "Write your reviewed caption here.")),
            "Email and document" to listOf(json("kind" to "file","name" to "email-draft.txt","content" to "Subject: Update\n\nEdit the email body before sending.")))){
            val c=group();t(name,18f,true,parent=c);t("${items.size} ready-to-edit nodes",13f,false,muted(),c)
            btn("Use template",c){editId=null;revision=0;titleDraft=name;steps.clear();steps.addAll(items);builder()}
        };btn("Back"){open("Workflows")}
    }
    private fun newBuilder(){editId=null;revision=0;titleDraft="";steps.clear();builder()}
    private fun loadDraft(d:JSONObject){editId=null;revision=0;titleDraft=d.optString("title");steps.clear();steps.addAll(rows(d.optJSONArray("steps")));builder()}
    private fun loadSaved(d:JSONObject){editId=d.optString("id");revision=d.optInt("revision");titleDraft=d.optString("title");steps.clear();steps.addAll(rows(d.optJSONArray("steps")));builder()}
    private fun builder(){
        screen("Builder");val title=field("Workflow name",titleDraft);title.addTextChangedListener(object:android.text.TextWatcher{override fun beforeTextChanged(s:CharSequence?,start:Int,count:Int,after:Int){};override fun onTextChanged(s:CharSequence?,start:Int,before:Int,count:Int){titleDraft=s?.toString().orEmpty()};override fun afterTextChanged(s:android.text.Editable?){} })
        t("Long-press a node and drag it to reorder, or tap the arrows.",12f,false,muted())
        steps.forEachIndexed{i,node->
            val c=group();t("NODE %02d   %s".format(i+1,node.optString("kind").uppercase()),15f,true,red,c);t(node.toString(2),13f,false,muted(),c)
            c.setOnLongClickListener{c.startDragAndDrop(ClipData.newPlainText("AIR workflow node",i.toString()),View.DragShadowBuilder(c),i,0);true}
            c.setOnDragListener{_,event->when(event.action){DragEvent.ACTION_DRAG_STARTED->event.localState is Int;DragEvent.ACTION_DROP->{val from=event.localState as? Int;if(from!=null&&from in steps.indices&&from!=i){val n=steps.removeAt(from);steps.add(i.coerceAtMost(steps.size),n);builder()};true};else->true}}
            val r=row(c);btn("Edit",r){editNode(node.optString("kind"),i,node)};btn("↑",r){if(i>0){java.util.Collections.swap(steps,i,i-1);builder()}};btn("↓",r){if(i<steps.lastIndex){java.util.Collections.swap(steps,i,i+1);builder()}};btn("Remove",r){steps.removeAt(i);builder()}
        }
        btn("Add node"){if(steps.size>=8){error("Eight-node limit per workflow");return@btn};val kinds=arrayOf("research","summarize","file","task","read_file","connector","image","web_search","read_page","list_links","edit_image");AlertDialog.Builder(this).setTitle("Add node").setItems(arrayOf("Wikipedia research","Cloud summary","Save text / CSV file","Create Livtide task","Read owned file","Connected app action","Generate image","General web search","Read approved public webpage","Discover approved page links","Edit owned reference image")){_,i->editNode(kinds[i],null,null)}.show()}
        btn("Generate from a goal"){aiDraft()}
        btn("Save workflow"){if(titleDraft.isBlank()||steps.isEmpty()){error("Set a name and add at least one node");return@btn};val wf=json("title" to titleDraft,"steps" to JSONArray(steps));prompt("Save reviewed workflow?",wf.toString(2).take(12000)){val payload=json("action" to "save","workflow" to wf,"confirmed" to true);editId?.let{payload.put("id",it).put("revision",revision)};work({api(payload)}){loadSaved(it.getJSONObject("workflow"))}}}
        if(editId!=null)btn("Delete workflow"){prompt("Delete workflow?","Any saved history for this workflow will also be removed. Cancel active runs first."){work({api(json("action" to "delete","id" to editId,"confirmed" to true))}){open("Workflows")}}}
    }
    private fun aiDraft(){
        val e=EditText(this).apply{hint="Describe your goal";setSingleLine(false);minLines=4}
        AlertDialog.Builder(this).setTitle("Generate workflow plan").setView(e).setPositiveButton("Draft"){_,_->val goal=e.text.toString().trim();if(goal.isBlank())return@setPositiveButton;prompt("Send goal to VEYLQON cloud?",goal){work({api(json("goal" to goal,"confirmed" to true),true)}){loadDraft(it.getJSONObject("draft"))}}}.setNegativeButton("Cancel",null).show()
    }
    private fun addNode(index:Int?,node:JSONObject){if(index!=null)steps[index]=node else steps.add(node);builder()}
    private fun editNode(kind:String,index:Int?,old:JSONObject?){
        if(kind=="connector"){selectConnector(index);return}
        if(kind=="edit_image"){
            work({api()}){d->val list=rows(d.optJSONArray("files")).filter{it.optString("mime").startsWith("image/")}
                if(list.isEmpty()){error("Upload a reference image in Files first.");return@work}
                AlertDialog.Builder(this).setTitle("Choose an owned image").setItems(list.map{it.optString("name")}.toTypedArray()){_,i->
                    val item=list[i];val layout=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(18),dp(10),dp(18),dp(10))}
                    val prompt=field("Describe the edit",old?.optString("prompt").orEmpty(),layout,true)
                    val name=field("Output filename","edited.jpg",layout)
                    AlertDialog.Builder(this).setTitle("Edit "+item.optString("name")).setMessage("The selected image and instructions are shared with the configured image model only when the exact workflow step is approved.").setView(layout).setPositiveButton("Add node"){_,_->addNode(index,json("kind" to kind,"id" to item.optString("id"),"prompt" to prompt.text.toString(),"name" to name.text.toString()))}.setNegativeButton("Cancel",null).show()
                }.show()
            };return
        }
        val form=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(18),dp(10),dp(18),dp(10))}
        val labels=when(kind){"research","web_search"->listOf("query");"read_page","list_links"->listOf("url");"summarize"->listOf("instruction");"file"->listOf("name","content");"task"->listOf("title");"image"->listOf("prompt","name");"read_file"->listOf("id");else->return}
        if(kind=="read_file"){
            work({api()}){d->val list=rows(d.optJSONArray("files"));if(list.isEmpty()){error("Upload a file first.");return@work};AlertDialog.Builder(this).setTitle("Choose owned file").setItems(list.map{it.optString("name")}.toTypedArray()){_,i->addNode(index,json("kind" to kind,"id" to list[i].optString("id")))}.show()};return
        }
        val edits=labels.associateWith{k->field(if(k=="content")"Text or {{previous}}" else k,old?.optString(k)?:if(kind=="image"&&k=="name")"image.jpg" else "",form,k in listOf("content","instruction","prompt"))}
        AlertDialog.Builder(this).setTitle("Configure "+kind).setView(form).setPositiveButton("Apply"){_,_->val n=json("kind" to kind);edits.forEach{(k,v)->n.put(k,v.text.toString())};addNode(index,n)}.setNegativeButton("Cancel",null).show()
    }
    private fun selectConnector(index:Int?){
        work({api(json("action" to "accounts"))}){r->
            val active=rows(r.optJSONArray("accounts")).filter{it.optBoolean("active")};if(active.isEmpty()){error("Connect an app in Network first.");return@work}
            AlertDialog.Builder(this).setTitle("Select account").setItems(active.map{it.optString("toolkit")+" · "+it.optString("alias")}.toTypedArray()){_,a->
                val account=active[a];work({api(json("action" to "tools","toolkit" to account.optString("toolkit")))}){v->
                    val actions=rows(v.optJSONArray("tools"));if(actions.isEmpty()){error("No reviewed executable actions for this app.");return@work}
                    AlertDialog.Builder(this).setTitle("Select approved tool").setItems(actions.map{it.optString("name")+" • "+it.optString("slug")}.toTypedArray()){_,i->toolForm(index,account,actions[i])}.show()
                }
            }.show()
        }
    }
    private fun toolForm(index:Int?,account:JSONObject,tool:JSONObject){
        val form=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(16),dp(12),dp(16),dp(12))}
        t(tool.optString("description"),13f,false,Color.DKGRAY,form)
        val props=tool.optJSONObject("schema")?.optJSONObject("properties")?:JSONObject()
        val example=JSONObject();props.keys().forEach{k->example.put(k,when(props.optJSONObject(k)?.optString("type")){"number","integer"->0;"boolean"->false;"array"->JSONArray();"object"->JSONObject();else->""})}
        t("Review provider input schema. Replace values, remove unused optional fields. Use {{previous}} only for text content.",12f,false,Color.DKGRAY,form)
        t((tool.optJSONObject("schema")?:JSONObject()).toString(2).take(4000),11f,false,Color.DKGRAY,form)
        val e=EditText(this).apply{setText(example.toString(2));setSingleLine(false);minLines=4};form.addView(e)
        val sc=ScrollView(this);sc.addView(form)
        AlertDialog.Builder(this).setTitle(tool.optString("name")).setView(sc).setPositiveButton("Add action"){_,_->try{
            val args=JSONObject(e.text.toString());addNode(index,json("kind" to "connector","toolkit" to account.optString("toolkit"),"tool" to tool.optString("slug"),"account" to account.optString("id"),"version" to tool.optString("version","latest"),"args" to args))
        }catch(_:Exception){error("Use valid JSON tool arguments")}}.setNegativeButton("Cancel",null).show()
    }
    private fun startRun(w:JSONObject){
        work({api(json("action" to "run","id" to w.optString("id"),"revision" to w.optInt("revision"),"request" to UUID.randomUUID().toString(),"confirmed" to true))}){r->advance(r.getJSONObject("run").optString("id"))}
    }
    private fun advance(id:String){
        screen("Activity");t("Executing approved workflow…",17f,true)
        work({
            var r=api(json("action" to "advance","id" to id)).getJSONObject("run")
            repeat(7){if(r.optString("status")=="queued")r=api(json("action" to "advance","id" to id)).getJSONObject("run")}
            json("run" to r)
        }){showRun(it.getJSONObject("run"))}
    }
    private fun activity(){
        val generation=epoch
        val options=listOf("All","Waiting","Completed","Failed","Queued","Running","Interrupted","Cancelled")
        val select=Spinner(this).apply{adapter=ArrayAdapter(this@WorkflowActivity,android.R.layout.simple_spinner_dropdown_item,options);setSelection(options.indexOf(runFilter).coerceAtLeast(0))}
        box.addView(select)
        val results=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL};box.addView(results)
        fun render(){if(epoch!=generation)return;results.removeAllViews();val previous=box;box=results
            val filtered=rows(data.optJSONArray("runs")).filter{runFilter=="All"||it.optString("status").equals(runFilter,true)}
            filtered.forEach{runCard(it)};if(filtered.isEmpty())t("No matching workflow runs.",14f,false,muted());box=previous
        }
        select.onItemSelectedListener=object:AdapterView.OnItemSelectedListener{
            override fun onNothingSelected(parent:AdapterView<*>?){}
            override fun onItemSelected(parent:AdapterView<*>?,v:View?,position:Int,id:Long){runFilter=options[position];render()}
        };render()
    }
    private fun runCard(r:JSONObject){val c=group();t(r.optString("title"),17f,true,parent=c);t(r.optString("status").uppercase()+"  ·  ${r.optInt("cursor")}/${r.optInt("total")} nodes",13f,true,red,c);btn("Inspect run",c){work({api(json("action" to "inspect","id" to r.optString("id")))}){showRun(it.getJSONObject("run"))}}}
    private fun showRun(r:JSONObject){
        screen("Activity");t(r.optString("title"),21f,true);t(r.optString("status").uppercase(),15f,true,red)
        rows(r.optJSONArray("log")).forEach{v->val c=group();t("Node ${v.optInt("index")+1} · "+v.optString("kind")+" · "+v.optString("status"),15f,true,parent=c);t(v.optString("output"),14f,parent=c).setTextIsSelectable(true);if(v.optString("kind")=="list_links"&&v.optString("status")=="completed"){v.optString("output").lineSequence().filter{it.startsWith("LINK: https://")}.take(10).forEach{line->val url=line.removePrefix("LINK: ");btn("Review link: "+url.take(70),c){reviewPublicUrl(url)}}}}
        val id=r.optString("id")
        if(r.optString("status")=="queued")btn("Continue workflow"){advance(id)}
        if(r.optString("status")=="waiting"){
            val approval=r.optJSONObject("approval");if(approval!=null){val exact=approval.optJSONObject("step")?.toString(2).orEmpty();val c=group();t("Exact action review",18f,true,red,c);t(exact,14f,parent=c).setTextIsSelectable(true)
                btn("Approve this action",c){prompt("Execute exactly this action?",exact){work({api(json("action" to "approve","id" to id,"hash" to approval.optString("hash"),"confirmed" to true))}){val next=it.getJSONObject("run");if(next.optString("status")=="queued")advance(id)else showRun(next)}}}
            }
        }
        if(r.optString("status") in setOf("queued","waiting"))btn("Cancel remaining steps"){prompt("Cancel workflow?","Completed actions are not undone."){work({api(json("action" to "cancel","id" to id,"confirmed" to true))}){open("Activity")}}}
        btn("Refresh run"){work({api(json("action" to "inspect","id" to id))}){showRun(it.getJSONObject("run"))}}
    }
    private fun schedules(){
        t(if(data.optBoolean("schedulerEnabled"))"Server scheduling enabled" else "Server scheduling not enabled. Saved times will not execute until enabled.",14f,false,muted())
        rows(data.optJSONArray("workflows")).forEach{w->val c=group();t(w.optString("title"),18f,true,parent=c);t(if(w.isNull("next"))"Not scheduled" else "Next: "+w.optString("next"),13f,false,muted(),c)
            btn("Set schedule",c){
                val form=LinearLayout(this).apply{orientation=LinearLayout.VERTICAL;setPadding(dp(16),dp(10),dp(16),dp(10))}
                val format=DateTimeFormatter.ofPattern("yyyy-MM-dd HH:mm");val date=field("Local date and time",LocalDateTime.now().plusHours(1).format(format),form)
                val interval=field("Repeat minutes (0 once, ≥60)","0",form)
                AlertDialog.Builder(this).setTitle("Schedule in your timezone").setView(form).setPositiveButton("Review"){_,_->try{val whenAt=LocalDateTime.parse(date.text.toString(),format).atZone(ZoneId.systemDefault()).toInstant().toString();val repeat=interval.text.toString().toInt()
                    prompt("Confirm schedule","Starts "+date.text+" local time. Repeat minutes: "+repeat+". External actions pause for exact review."){work({api(json("action" to "schedule","id" to w.optString("id"),"revision" to w.optInt("revision"),"next" to whenAt,"interval" to repeat,"confirmed" to true))}){open("Schedules")}}
                }catch(_:Exception){error("Invalid date or repeat interval.")}}.setNegativeButton("Cancel",null).show()
            }
            if(!w.isNull("next"))btn("Disable schedule",c){prompt("Disable future runs?","Active runs are unchanged."){work({api(json("action" to "schedule","id" to w.optString("id"),"revision" to w.optInt("revision"),"next" to null,"interval" to 0,"confirmed" to true))}){open("Schedules")}}}
        }
    }
    private fun chats(){
        t("Your explicitly saved conversations",17f,true)
        t("Only conversations you choose to save are stored in your private VEYLQON workspace.",13f,false,muted())
        btn("New conversation"){prompt("Start a new conversation?","This clears the current unsaved conversation. Saved chats remain."){V2Conversation.clear();finish()}}
        val search=field("Search saved chats",chatFilter)
        btn("Search"){chatFilter=search.text.toString().trim();screen("Chats");chats()}
        val matches=rows(data.optJSONArray("files")).filter{it.optString("name").startsWith("chat-")&&it.optString("name").contains(chatFilter,true)}
        if(matches.isEmpty())t("No matching saved chats. Use Save conversation in Talk.",14f,false,muted())
        matches.forEach{f->val c=group();t(f.optString("name").removePrefix("chat-").removeSuffix(".txt").toLongOrNull()?.let{java.text.DateFormat.getDateTimeInstance().format(java.util.Date(it))}?:f.optString("name"),18f,true,parent=c)
            btn("Read conversation",c){work({api(json("action" to "read_file","id" to f.optString("id")))}){preview(it.getJSONObject("file"),"Chats")}}
            btn("Delete conversation",c){prompt("Delete saved chat?","This removes the saved transcript, not your other files."){work({api(json("action" to "delete_file","id" to f.optString("id"),"confirmed" to true))}){open("Chats")}}}
        }
    }
    private fun files(){
        t("Files are private to your AIR account. Upload text, CSV or PNG/JPEG up to 1 MB.",13f,false,muted())
        t("Saved conversations appear here as chat files.",12f,false,muted())
        btn("Upload a file"){startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("text/plain","text/csv","text/markdown","image/png","image/jpeg")),301)}
        val q=field("Find a file",fileFilter);btn("Search files"){fileFilter=q.text.toString().trim();screen("Files");files()}
        rows(data.optJSONArray("files")).filter{it.optString("name").contains(fileFilter,true)}.forEach{f->val c=group();t(f.optString("name"),17f,true,parent=c);t(f.optString("mime"),13f,false,muted(),c)
            btn("Preview / Export",c){work({api(json("action" to "read_file","id" to f.optString("id")))}){preview(it.getJSONObject("file"))}}
            btn("Delete",c){prompt("Delete "+f.optString("name")+"?","The private file will be permanently removed."){work({api(json("action" to "delete_file","id" to f.optString("id"),"confirmed" to true))}){open("Files")}}}
        }
    }
    private fun preview(f:JSONObject,back:String="Files"){
        screen("File preview");t(f.optString("name"),21f,true)
        if(f.optString("mime").startsWith("image/")){
            try{val bytes=android.util.Base64.decode(f.optString("content"),android.util.Base64.DEFAULT)
                val opts=BitmapFactory.Options().apply{inJustDecodeBounds=true};BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts);var sample=1;while(opts.outWidth/sample>1600||opts.outHeight/sample>1600)sample*=2;opts.inJustDecodeBounds=false;opts.inSampleSize=sample
                val bmp=BitmapFactory.decodeByteArray(bytes,0,bytes.size,opts);box.addView(ImageView(this).apply{setImageBitmap(bmp);adjustViewBounds=true},LinearLayout.LayoutParams(-1,-2))
            }catch(_:Exception){t("Image preview unavailable")}
        }else t(f.optString("content"),14f).setTextIsSelectable(true)
        btn("Export file"){pendingExport=f;startActivityForResult(Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(f.optString("mime")).putExtra(Intent.EXTRA_TITLE,f.optString("name")),302)}
        btn("Back"){open(back)}
    }
    override fun onActivityResult(requestCode:Int,resultCode:Int,data:Intent?){
        super.onActivityResult(requestCode,resultCode,data)
        if(requestCode==302){val f=pendingExport;pendingExport=null;if(resultCode==RESULT_OK&&f!=null&&session.token()!=null&&data?.data!=null)try{val bytes=if(f.optString("mime").startsWith("image/"))android.util.Base64.decode(f.optString("content"),0)else f.optString("content").toByteArray();contentResolver.openOutputStream(data.data!!,"wt")?.use{it.write(bytes)}?:error("Export unavailable")}catch(_:Exception){error("Export failed")};return}
        if(requestCode!=301||resultCode!=RESULT_OK||data?.data==null)return
        val uri=data.data!!;val name=contentResolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME),null,null,null)?.use{if(it.moveToFirst())it.getString(0)else null}?:return
        val mime=when(name.substringAfterLast('.').lowercase()){"png"->"image/png";"jpg","jpeg"->"image/jpeg";"txt"->"text/plain";"md"->"text/markdown";"csv"->"text/csv";else->{error("Choose TXT, MD, CSV, PNG or JPEG.");return}}
        prompt("Upload "+name+"?","Store a private copy in your VEYLQON AIR account."){
            work({val bytes=contentResolver.openInputStream(uri)?.use{run{val out=java.io.ByteArrayOutputStream();val buf=ByteArray(8192);while(true){val n=it.read(buf);if(n<0)break;require(out.size()+n<=1048576){"File exceeds 1 MB"};out.write(buf,0,n)};out.toByteArray()}}?:throw IllegalStateException("Unable to read file")
                require(bytes.size<=1048576){"File exceeds 1 MB"}
                val content=if(mime.startsWith("image/"))android.util.Base64.encodeToString(bytes,2)else String(bytes,Charsets.UTF_8).also{require(it.length<=64000){"Text exceeds 64 KB"}}
                api(json("action" to "upload","name" to name,"mime" to mime,"content" to content,"confirmed" to true))
            }){open("Files")}
        }
    }
}

/** Original node-network visualization, adapted for a phone screen. */
class NetworkView(ctx:Context,private val light:Boolean,private var connected:List<String>):View(ctx){
    private val p=Paint(Paint.ANTI_ALIAS_FLAG);private val red=Color.rgb(210,67,80)
    fun update(value:List<String>){connected=value;invalidate()}
    override fun onDraw(c:Canvas){super.onDraw(c);val w=width.toFloat();val h=height.toFloat();val cx=w/2;val cy=h/2
        val apps=(connected.distinct().take(8)+listOf("gmail","googlecalendar","googledrive","googledocs","googlesheets","notion","instagram","github")).distinctBy{it.lowercase()}.take(8)
        val aliases=mapOf("gmail" to "Gmail","googlecalendar" to "Calendar","googledrive" to "Drive","googledocs" to "Docs","googlesheets" to "Sheets","notion" to "Notion","instagram" to "Instagram","github" to "GitHub")
        val radius=minOf(w*.36f,h*.36f)
        p.style=Paint.Style.STROKE
        apps.forEachIndexed{i,a->val angle=2*Math.PI*i/apps.size-Math.PI/2;val x=cx+(radius*Math.cos(angle)).toFloat();val y=cy+(radius*Math.sin(angle)).toFloat();val live=connected.any{it.equals(a,true)}
            p.color=if(live)red else Color.rgb(86,76,82);p.strokeWidth=2f;c.drawLine(cx,cy,x,y,p)
        }
        p.style=Paint.Style.FILL;p.color=Color.rgb(95,26,40);c.drawCircle(cx,cy,28*resources.displayMetrics.density,p);p.color=Color.WHITE;p.textAlign=Paint.Align.CENTER;p.textSize=14*resources.displayMetrics.scaledDensity;p.typeface=Typeface.DEFAULT_BOLD;c.drawText("AIR",cx,cy+5*resources.displayMetrics.density,p)
        apps.forEachIndexed{i,a->val angle=2*Math.PI*i/apps.size-Math.PI/2;val x=cx+(radius*Math.cos(angle)).toFloat();val y=cy+(radius*Math.sin(angle)).toFloat();val live=connected.any{it.equals(a,true)}
            p.color=if(live)red else if(light)Color.rgb(205,190,192) else Color.rgb(52,43,49);c.drawCircle(x,y,19*resources.displayMetrics.density,p);p.color=if(light&&!live)Color.DKGRAY else Color.WHITE;p.textSize=10*resources.displayMetrics.scaledDensity;c.drawText((aliases[a.lowercase()]?:a).take(10),x,y+4*resources.displayMetrics.density,p)
        }
    }
}

private class RunChart(ctx:Context,private val light:Boolean,private val states:List<String>):View(ctx){
 private val p=Paint(Paint.ANTI_ALIAS_FLAG)
 override fun onDraw(c:Canvas){super.onDraw(c);val w=width.toFloat();val h=height.toFloat();val d=resources.displayMetrics.density
  p.textSize=12*d;p.color=if(light)Color.DKGRAY else Color.rgb(225,210,215);p.textAlign=Paint.Align.LEFT;c.drawText("RECENT WORKFLOW RUNS",12*d,17*d,p)
  val names=listOf("Completed","Waiting","Failed","Other");val values=listOf(states.count{it=="completed"},states.count{it=="waiting"},states.count{it in setOf("failed","interrupted")},states.count{it !in setOf("completed","waiting","failed","interrupted")})
  val max=values.maxOrNull()?.coerceAtLeast(1)?:1
  for(i in names.indices){val y=35*d+i*(h-40*d)/4;p.color=if(light)Color.DKGRAY else Color.LTGRAY;c.drawText(names[i]+"  "+values[i],12*d,y+12*d,p);p.color=if(light)Color.rgb(228,212,213)else Color.rgb(56,44,50);c.drawRoundRect(RectF(115*d,y,w-12*d,y+16*d),8*d,8*d,p);p.color=listOf(Color.rgb(177,50,66),Color.rgb(224,156,73),Color.rgb(135,80,98),Color.rgb(101,91,113))[i];c.drawRoundRect(RectF(115*d,y,115*d+(w-127*d)*values[i]/max,y+16*d),8*d,8*d,p)}
 }
}
