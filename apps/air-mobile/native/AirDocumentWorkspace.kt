package com.veylqon.air

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.provider.OpenableColumns
import android.provider.DocumentsContract
import java.util.concurrent.atomic.AtomicBoolean
import com.facebook.react.ReactPackage
import com.facebook.react.bridge.*
import com.facebook.react.uimanager.ViewManager

/**
 * One deliberate foreground Storage Access Framework picker per operation.
 * No persisted URI grant, directory enumeration, arbitrary path, service,
 * executable or network request. Stream I/O runs off the UI thread.
 */
internal class AirDocumentWorkspaceModule(private val ctx:ReactApplicationContext):ReactContextBaseJavaModule(ctx),LifecycleEventListener {
    private class Request(val code:Int,val account:String,val promise:Promise,val content:ByteArray?=null) {
        @Volatile var accepted=false
    }
    companion object {
        // Never reuse a request code within the process, even after cancellation.
        // Android request codes fit in the low 16 bits.
        private val nextRequest=java.util.concurrent.atomic.AtomicInteger(23000)
    }
    private val main=Handler(Looper.getMainLooper())
    @Volatile private var pending:Request?=null
    @Volatile private var live=true
    private val providerBusy=AtomicBoolean(false)
    private val listener=object:BaseActivityEventListener(){
        override fun onActivityResult(activity:Activity,requestCode:Int,resultCode:Int,data:Intent?) {
            val request=pending?:return
            if(request.code!=requestCode||request.accepted)return
            request.accepted=true
            if(resultCode!=Activity.RESULT_OK){finish(request,null,null);return}
            val uri=data?.data
            if(uri==null||uri.scheme!="content"||uri.authority.isNullOrBlank()||!isDocument(uri)||data.clipData?.itemCount?.let{it>1}==true){
                finish(request,null,"Android did not return one supported document.");return
            }
            if(!allowed(request)){finish(request,null,"Account or device state changed.");return}
            // Do not wait for a slow provider on the main thread. A stuck
            // provider remains one worker; cancelling must not spawn unlimited I/O.
            if(!providerBusy.compareAndSet(false,true)){finish(request,null,"Previous Android document provider is still busy.");return}
            Thread({perform(request,uri)},"AIR selected-document I/O").start()
        }
    }
    init{ctx.addActivityEventListener(listener);ctx.addLifecycleEventListener(this)}
    override fun getName()="AirDocumentWorkspace"
    private fun isDocument(uri:Uri)=try{DocumentsContract.isDocumentUri(ctx,uri)}catch(_:Exception){false}
    private fun allowed(r:Request)=live&&pending===r&&AirAccountGate.allows(r.account)&&AirPhoneConsent.unlocked(ctx)
    private fun finish(r:Request,value:WritableMap?,error:String?){
        main.post{
            if(pending!==r){if(!providerBusy.get())r.content?.fill(0);return@post}
            pending=null
            r.content?.fill(0)
            if(error!=null)r.promise.reject("DOCUMENT",error)
            else if(value!=null&&(!live||!AirAccountGate.allows(r.account)||!AirPhoneConsent.unlocked(ctx)))r.promise.reject("DOCUMENT","Account or device state changed.")
            else r.promise.resolve(value)
        }
    }
    private fun start(account:String,intent:Intent,promise:Promise,bytes:ByteArray?=null){
        main.post{
            val activity=ctx.currentActivity
            if(!live||!AirAccountGate.allows(account)||!AirPhoneConsent.unlocked(ctx)||ctx.lifecycleState!=com.facebook.react.common.LifecycleState.RESUMED||activity==null||activity.isFinishing||activity.isDestroyed){
                bytes?.fill(0);promise.reject("DOCUMENT","Open and unlock AIR with an active signed-in account.");return@post
            }
            if(pending!=null||providerBusy.get()){bytes?.fill(0);promise.reject("DOCUMENT","Finish the current document picker or wait for its Android provider.");return@post}
            val code=nextRequest.getAndIncrement()
            if(code>=24000){bytes?.fill(0);promise.reject("DOCUMENT","Restart AIR to open another document.");return@post}
            val r=Request(code,account,promise,bytes)
            pending=r
            try{activity.startActivityForResult(intent,r.code)}
            catch(_:Exception){finish(r,null,"Android document picker is unavailable.")}
        }
    }
    @ReactMethod fun openText(account:String,promise:Promise){
        // CATEGORY_OPENABLE limits the picker to file-like providers, not trees.
        val picker=Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*").putExtra(Intent.EXTRA_ALLOW_MULTIPLE,false)
            .putExtra(Intent.EXTRA_LOCAL_ONLY,true)
            .putExtra(Intent.EXTRA_MIME_TYPES,arrayOf("text/*","application/json","application/javascript","application/xml","application/yaml","application/sql","application/octet-stream"))
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        start(account,picker,promise)
    }
    @ReactMethod fun exportText(account:String,filename:String,exactContent:String,promise:Promise){
        try{
            val mime=AirDocumentPolicy.mimeFor(filename)
            val bytes=AirDocumentPolicy.encode(exactContent)
            val picker=Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                .putExtra(Intent.EXTRA_TITLE,filename).putExtra(Intent.EXTRA_LOCAL_ONLY,true)
                .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION)
            start(account,picker,promise,bytes)
        }catch(_:Exception){promise.reject("DOCUMENT","Enter a supported plain-text filename and valid UTF-8 content of at most 32 KiB.")}
    }
    private fun perform(r:Request,uri:Uri){
        try{
            check(allowed(r))
            val resolver=ctx.contentResolver
            val bytes=r.content
            if(bytes==null){
                val name=resolver.query(uri,arrayOf(OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE),null,null,null)?.use{c->
                    check(c.moveToFirst())
                    val size=c.getColumnIndex(OpenableColumns.SIZE)
                    require(size<0||c.isNull(size)||c.getLong(size) in 0..AirDocumentPolicy.MAX_BYTES.toLong())
                    c.getString(c.getColumnIndexOrThrow(OpenableColumns.DISPLAY_NAME))
                }?:throw IllegalArgumentException()
                require(AirDocumentPolicy.allowedImportName(name))
                check(allowed(r))
                val input=resolver.openInputStream(uri)?:throw IllegalArgumentException()
                val data=input.use{AirDocumentPolicy.readBounded(it){allowed(r)}}
                try{
                    val text=AirDocumentPolicy.decode(data)
                    check(allowed(r))
                    val result=Arguments.createMap().apply{putString("name",name);putString("content",text);putInt("bytes",data.size)}
                    finish(r,result,null)
                }finally{data.fill(0)}
            }else{
                // Snapshot is the exact user-reviewed draft. No URI is exposed
                // to JavaScript, and the picker is the only possible target.
                check(allowed(r))
                val size=bytes.size
                resolver.openOutputStream(uri,"wt")?.use{out->check(allowed(r));out.write(bytes);out.flush()}
                    ?:throw IllegalArgumentException()
                val result=Arguments.createMap().apply{putInt("bytes",size)}
                finish(r,result,null)
            }
        }catch(_:Exception){
            finish(r,null,if(r.content==null)"Could not open one supported UTF-8 text file (32 KiB maximum)." else "Could not save the selected document. Android may have created an empty or partial file; check your chosen location.")
        }finally{
            r.content?.fill(0)
            providerBusy.set(false)
        }
    }
    @ReactMethod fun cancel(account:String){
        main.post{
            val r=pending?:return@post
            if(r.account!=account)return@post
            // The OS may still be processing provider I/O; no new operation
            // will use its result. Do not attempt to delete the user's file.
            pending=null
            r.promise.reject("DOCUMENT","Document request cancelled.")
            if(!r.accepted)r.content?.fill(0)
        }
    }
    override fun onHostResume(){}
    override fun onHostPause(){} // The genuine system picker pauses AIR.
    override fun onHostDestroy(){cancelPending()}
    private fun cancelPending(){
        val r=pending?:return
        pending=null
        r.promise.reject("DOCUMENT","Document request ended.")
        if(!r.accepted)r.content?.fill(0)
    }
    override fun invalidate(){
        live=false
        main.post{cancelPending()}
        ctx.removeActivityEventListener(listener);ctx.removeLifecycleEventListener(this)
        super.invalidate()
    }
}
class AirDocumentWorkspacePackage:ReactPackage{
    override fun createNativeModules(ctx:ReactApplicationContext):List<NativeModule> = listOf(AirDocumentWorkspaceModule(ctx))
    override fun createViewManagers(ctx:ReactApplicationContext):List<ViewManager<*,*>> = emptyList()
}
