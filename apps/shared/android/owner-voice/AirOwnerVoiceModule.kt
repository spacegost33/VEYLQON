package com.veylqon.ownervoice

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Handler
import android.os.Looper
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.facebook.react.uimanager.ViewManager
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicLong

/** The UI explicitly selects the signed-in local subject. No arbitrary transcript or audio is accepted. */
class AirOwnerVoiceModule(private val ctx: ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener{
    private val ui=Handler(Looper.getMainLooper())
    private val epoch=AtomicLong()
    @Volatile private var subject=""
    @Volatile private var session:OwnerVoiceSession?=null
    @Volatile private var operation=""
    @Volatile private var guided=false
    @Volatile private var requireAfterEnrollment=false
    @Volatile private var step=0
    @Volatile private var stepLatch:CountDownLatch?=null
    @Volatile private var stepAccepted=false
    private var credential:OwnerEnrollmentCredential?=null
    private var credentialAction:(()->Unit)?=null
    private var pending:Promise?=null
    private var holdsUiOperation=false
    private val importCode=56431
    private val credentialCode=56432
    private val events=object:BaseActivityEventListener(){
        override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?){
            ui.post {
                when(requestCode){
                    importCode -> {
                        if(operation!="import")return@post
                        if(resultCode!=Activity.RESULT_OK||data?.data==null){finish("cancelled");return@post}
                        val uri=data.data!!
                        if(uri.scheme!="content"){finish("unavailable");return@post}
                        val models=OwnerVoiceRuntime.reviewedModels()?:run{finish("unavailable");return@post}
                        val stamp=epoch.get()
                        val account=subject
                        // Keep explicit selection only, never persist external file permission.
                        Thread({
                            val ok=try {ctx.contentResolver.openInputStream(uri)?.use{
                                OwnerVoicePack.install(ctx,it,models){!current(account,stamp)}
                            }==true}catch(_:Exception){false}
                            ui.post{if(current(account,stamp))finish(if(ok)"imported" else "unavailable")}
                        },"AIR verified model pack").start()
                    }
                    credentialCode -> {
                        if(operation !in setOf("credential","credential_change"))return@post
                        val grant=credential?:run{finish("credential_required");return@post}
                        grant.onActivityResult(requestCode,resultCode)
                        if(resultCode!=Activity.RESULT_OK){finish("credential_required");return@post}
                        if(operation=="credential_change"){
                            if(!grant.consume(subject)){finish("credential_required");return@post}
                            val action=credentialAction;credentialAction=null
                            if(action==null){finish("unavailable");return@post}
                            action();return@post
                        }
                        if(!OwnerVoiceRuntime.setCommandMode(ctx,subject,false)){finish("unavailable");return@post}
                        operation="enrollment"
                        val stamp=epoch.get();val account=subject
                        val work=session?:run{finish("unavailable");return@post}
                        val isGuided=guided
                        val requireOnSave=requireAfterEnrollment
                        Thread({
                            val result=work.enroll(grant,isGuided){number->
                                if(!current(account,stamp))return@enroll false
                                val latch=CountDownLatch(1)
                                stepAccepted=false;step=number;stepLatch=latch
                                ui.post{
                                    if(current(account,stamp)){
                                        event("OwnerVoiceEnrollmentStep",Arguments.createMap().apply{
                                            putInt("step",number);putString("account",account)
                                        })
                                    }else latch.countDown()
                                }
                                val accepted=try{latch.await(35,TimeUnit.SECONDS)&&stepAccepted}catch(_:InterruptedException){false}
                                stepLatch=null;step=0
                                accepted&&current(account,stamp)
                            }
                            ui.post{
                                if(current(account,stamp)){
                                    // Only the new, expressly approved initial-command flow
                                    // can enable the requirement together with saving. The
                                    // final step explicitly says "save and require".
                                    if(requireOnSave&&result==OwnerVoiceResult.Enrolled){
                                        val required=visible()!=null&&unlocked()&&OwnerVoiceRuntime.setEnabled(ctx,account,true)
                                        finish(if(required)"enrolled_required" else "enrolled_not_required")
                                    }else finish(resultName(result))
                                }
                            }
                        },"AIR owner enrollment").start()
                    }
                }
            }
        }
    }
    init{ctx.addActivityEventListener(events);ctx.addLifecycleEventListener(this)}
    override fun getName()="AirOwnerVoice"
    @ReactMethod fun addListener(eventName:String){}
    @ReactMethod fun removeListeners(count:Double){}
    private fun event(name:String,body:WritableMap){
        try{ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java).emit(name,body)}catch(_:Exception){}
    }
    private fun validSubject(s:String)=s.length in 1..512&&s.contains('|')&&s.substringAfterLast('|')!="local-device"&&s.substringAfterLast('|').isNotBlank()
    private fun visible():Activity?=ctx.currentActivity?.takeIf{
        ctx.lifecycleState==com.facebook.react.common.LifecycleState.RESUMED&&!it.isFinishing
    }
    private fun unlocked():Boolean{
        val keyguard=ctx.getSystemService(Context.KEYGUARD_SERVICE) as android.app.KeyguardManager
        val power=ctx.getSystemService(Context.POWER_SERVICE) as android.os.PowerManager
        return !keyguard.isKeyguardLocked&&power.isInteractive
    }
    private fun current(account:String,stamp:Long)=subject==account&&epoch.get()==stamp
    private fun resultName(result:OwnerVoiceResult)=when(result){
        is OwnerVoiceResult.Verified->"verified"
        OwnerVoiceResult.Enrolled->"enrolled"
        OwnerVoiceResult.VoiceMismatch->"voice_mismatch"
        OwnerVoiceResult.InsufficientAudio->"insufficient_audio"
        OwnerVoiceResult.NotEnrolled->"not_enrolled"
        OwnerVoiceResult.Unavailable->"unavailable"
        OwnerVoiceResult.Cancelled->"cancelled"
        OwnerVoiceResult.CredentialRequired->"credential_required"
    }
    private fun finish(status:String,text:String?=null){
        val reply=pending;pending=null;operation="";guided=false;requireAfterEnrollment=false;step=0;stepLatch=null;credential?.clear();credential=null;credentialAction=null;session=null
        if(holdsUiOperation){holdsUiOperation=false;OwnerVoiceRuntime.finishUiOperation()}
        reply?.resolve(Arguments.createMap().apply{putString("status",status);if(status=="verified"&&text!=null)putString("text",text)})
    }
    private fun cancel(){
        epoch.incrementAndGet();session?.cancel();stepAccepted=false;stepLatch?.countDown()
        finish("cancelled")
    }
    private fun begin(account:String,name:String,promise:Promise):Boolean{
        if(!validSubject(account)||subject!=account||visible()==null||!unlocked()){
            promise.reject("ACCOUNT","Open AIR and sign into your account first.");return false
        }
        if(operation.isNotEmpty()||!OwnerVoiceRuntime.beginUiOperation()){promise.reject("BUSY","Another owner voice operation is active.");return false}
        holdsUiOperation=true;epoch.incrementAndGet();operation=name;pending=promise
        return true
    }
    @ReactMethod fun setAccount(account:String,promise:Promise){ui.post{
        if(account.isNotEmpty()&&(!validSubject(account)||visible()==null)){promise.resolve(false);return@post}
        if(subject!=account){cancel();subject=account}
        promise.resolve(true)
    }}
    @ReactMethod fun status(account:String,promise:Promise){
        val valid=validSubject(account)&&subject==account
        if(!valid){promise.resolve(Arguments.createMap().apply{putBoolean("available",false);putBoolean("enabled",false);putBoolean("commandMode",false);putString("status","unavailable")});return}
        val stamp=epoch.get()
        Thread({
            val s=try{OwnerVoiceRuntime.status(ctx,account){current(account,stamp)}}catch(_:Exception){OwnerVoiceStatus.UNAVAILABLE}
            val enabled=try{OwnerVoiceRuntime.enabled(ctx,account)}catch(_:Exception){true}
            if(!current(account,stamp)){promise.resolve(Arguments.createMap().apply{
                putBoolean("available",false);putBoolean("enabled",false);putBoolean("commandMode",false);putString("status","unavailable")
            });return@Thread}
            promise.resolve(Arguments.createMap().apply{
                putString("account",account)
                putBoolean("available",OwnerVoiceRuntime.reviewedModels()!=null)
                putBoolean("enabled",enabled)
                putBoolean("packReady",OwnerVoiceRuntime.packReady(ctx))
                putBoolean("commandMode",s==OwnerVoiceStatus.ENROLLED&&OwnerVoiceRuntime.commandModeActive(ctx,account))
                putString("status",s.name.lowercase(java.util.Locale.ROOT))
            })
        },"AIR owner status").start()
    }
    @ReactMethod fun selectModelPack(account:String,promise:Promise){ui.post{
        if(!begin(account,"import",promise))return@post
        if(!OwnerVoiceRuntime.setCommandMode(ctx,account,false)){finish("unavailable");return@post}
        if(OwnerVoiceRuntime.reviewedModels()==null){finish("unavailable");return@post}
        try{visible()!!.startActivityForResult(Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE).setType("application/zip"),importCode)}
        catch(_:Exception){finish("unavailable")}
    }}
    // Explicit foreground setup in the standalone private research build.
    @ReactMethod fun downloadModelPack(account:String,promise:Promise){ui.post{
        if(!begin(account,"download",promise))return@post
        val models=OwnerVoiceRuntime.reviewedModels()
        if(models==null||ctx.packageName!="com.veylqon.air"||!OwnerVoiceRuntime.setCommandMode(ctx,account,false)){finish("unavailable");return@post}
        val stamp=epoch.get()
        Thread({
            val root=ctx.noBackupFilesDir
            val staging=java.io.File(root,"air-owner-download-"+java.util.UUID.randomUUID())
            val cancelled={ !current(account,stamp)||!unlocked() }
            val result=try{
                // Reclaim abandoned attempts from a previous killed process only
                // after the entire 15-minute transfer deadline could have elapsed.
                val cutoff=System.currentTimeMillis()-60L*60*1000
                root.listFiles()?.filter{it.name.startsWith("air-owner-download-")&&it.lastModified() in 1 until cutoff}?.forEach{it.deleteRecursively()}
                if(root.usableSpace<OwnerVoiceDownload.totalBytes+32L*1024*1024)"download_storage"
                else if(!staging.mkdir())"download_failed"
                else{
                    val ok=OwnerVoiceDownload.fetchTo(staging,cancelled,{received,total->ui.post{
                        if(current(account,stamp)&&operation=="download")event("OwnerVoiceDownloadProgress",Arguments.createMap().apply{
                            putString("account",account);putDouble("receivedBytes",received.toDouble());putDouble("totalBytes",total.toDouble())
                        })
                    }})
                    if(cancelled())"cancelled"
                    else if(ok&&OwnerVoicePack.installDownloaded(ctx,staging,models,cancelled))"downloaded"
                    else "download_failed"
                }
            }catch(_:Exception){"download_failed"}finally{staging.deleteRecursively()}
            ui.post{if(current(account,stamp))finish(result)}
        },"AIR owner model download").start()
    }}
    @ReactMethod fun enroll(account:String,promise:Promise)=startEnrollment(account,false,false,promise)
    @ReactMethod fun enrollConversation(account:String,promise:Promise)=startEnrollment(account,true,false,promise)
    // Explicit opt-in only. This is a foreground rehearsal; no ordinary command
    // audio or transcript is passed into enrollment.
    @ReactMethod fun enrollInitialCommands(account:String,promise:Promise)=startEnrollment(account,true,true,promise)
    private fun startEnrollment(account:String,conversation:Boolean,requireOnSave:Boolean,promise:Promise){ui.post{
        if(!begin(account,"credential",promise))return@post
        guided=conversation
        requireAfterEnrollment=requireOnSave
        if(OwnerVoiceRuntime.reviewedModels()==null){finish("unavailable");return@post}
        val stamp=epoch.get()
        val work=OwnerVoiceRuntime.session(ctx,account){current(account,stamp)&&(operation!="enrollment"||unlocked())}
        session=work
        val grant=work.enrollmentCredential();credential=grant
        if(!grant.launch(visible()!!,credentialCode))finish("credential_required")
    }}
    @ReactMethod fun recordEnrollmentStep(account:String,number:Int,promise:Promise){ui.post{
        if(subject!=account||operation!="enrollment"||step!=number||stepLatch==null||visible()==null||!unlocked()){
            promise.resolve(false);return@post
        }
        stepAccepted=true;stepLatch?.countDown();promise.resolve(true)
    }}
    private fun requireCredentialChange(account:String,promise:Promise,action:()->Unit){
        if(!begin(account,"credential_change",promise))return
        val stamp=epoch.get()
        val work=OwnerVoiceRuntime.session(ctx,account){current(account,stamp)}
        session=work
        val grant=work.enrollmentCredential();credential=grant
        credentialAction=action
        if(!grant.launch(visible()!!,credentialCode))finish("credential_required")
    }
    @ReactMethod fun setEnabled(account:String,enabled:Boolean,promise:Promise){ui.post{
        requireCredentialChange(account,promise){
            val stamp=epoch.get()
            Thread({
                val ready=!enabled||OwnerVoiceRuntime.status(ctx,account){current(account,stamp)}==OwnerVoiceStatus.ENROLLED
                ui.post{
                    if(current(account,stamp)){
                        val saved=ready&&OwnerVoiceRuntime.setEnabled(ctx,account,enabled)
                        finish(if(saved)"saved" else "unavailable")
                    }
                }
            },"AIR owner check").start()
        }
    }}
    /** Enter protected control only after the device's own credential screen and
     * a currently enrolled, enabled account. Exit is always a direct safe disarm. */
    @ReactMethod fun setCommandMode(account:String,active:Boolean,promise:Promise){ui.post{
        if(!validSubject(account)||subject!=account||visible()==null||!unlocked()){
            promise.resolve(Arguments.createMap().apply{putString("status","unavailable")});return@post
        }
        if(!active){
            if(operation.isNotEmpty())cancel()
            val ok=OwnerVoiceRuntime.setCommandMode(ctx,account,false)
            promise.resolve(Arguments.createMap().apply{putString("status",if(ok)"saved" else "unavailable")});return@post
        }
        requireCredentialChange(account,promise){
            val stamp=epoch.get()
            Thread({
                val ready=OwnerVoiceRuntime.reviewedModels()!=null&&
                    OwnerVoiceRuntime.enabled(ctx,account)&&
                    OwnerVoiceRuntime.status(ctx,account){current(account,stamp)}==OwnerVoiceStatus.ENROLLED
                ui.post{
                    if(current(account,stamp)){
                        val saved=ready&&visible()!=null&&unlocked()&&OwnerVoiceRuntime.setCommandMode(ctx,account,true)
                        finish(if(saved)"saved" else "unavailable")
                    }
                }
            },"AIR command mode check").start()
        }
    }}
    @ReactMethod fun captureCommand(account:String,language:String,promise:Promise){ui.post{
        if(!begin(account,"command",promise))return@post
        if(!OwnerVoiceRuntime.enabled(ctx,account)){finish("not_enrolled");return@post}
        val stamp=epoch.get()
        val work=OwnerVoiceRuntime.session(ctx,account){current(account,stamp)&&unlocked()}
        session=work
        Thread({
            val result=work.verifyCommand(language){ui.post{if(current(account,stamp))event("OwnerVoiceCommandReady",Arguments.createMap().apply{putString("account",account)})}}
            ui.post{if(current(account,stamp)){val verified=result as? OwnerVoiceResult.Verified;finish(resultName(result),verified?.text)}}
        },"AIR verified command").start()
    }}
    @ReactMethod fun revoke(account:String,promise:Promise){ui.post{
        requireCredentialChange(account,promise){
            val stamp=epoch.get()
            Thread({
                val removed=OwnerVoiceRuntime.setCommandMode(ctx,account,false)&&OwnerVoiceRuntime.session(ctx,account){current(account,stamp)}.revoke()
                ui.post{if(current(account,stamp))finish(if(removed)"revoked" else "unavailable")}
            },"AIR revoke owner template").start()
        }
    }}
    @ReactMethod fun cancelCapture(account:String,promise:Promise){ui.post{
        if(subject==account&&operation.isNotEmpty())cancel()
        promise.resolve(true)
    }}
    override fun onHostResume(){}
    override fun onHostPause(){ui.post{
        // The system credential and file picker are expected visible handoffs.
        // Actual microphone capture/enrollment may not continue in background.
        if(operation=="command"||operation=="enrollment"||operation=="download")cancel()
    }}
    override fun onHostDestroy(){ui.post{cancel();subject=""}}
    override fun invalidate(){ui.post{cancel();subject=""};ctx.removeActivityEventListener(events);ctx.removeLifecycleEventListener(this);super.invalidate()}
}
class AirOwnerVoicePackage:ReactPackage{
    override fun createNativeModules(context:ReactApplicationContext):List<NativeModule> = listOf(AirOwnerVoiceModule(context))
    override fun createViewManagers(context:ReactApplicationContext):List<ViewManager<in Nothing,in Nothing>> = emptyList()
}
