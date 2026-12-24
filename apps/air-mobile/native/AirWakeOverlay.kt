package com.veylqon.air

import android.animation.ValueAnimator
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.widget.ImageView
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
import android.media.AudioManager
import android.media.audiofx.Equalizer
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import android.view.Gravity
import android.view.MotionEvent
import android.view.ViewConfiguration
import android.view.View
import android.view.WindowManager
import android.widget.LinearLayout
import android.widget.TextView
import java.util.Locale

// Non-focusable, bounded overlay. Never examines other apps' content.
internal class AirWakeOverlay(private val context:Context,private val onTap:()->Unit,private val onSleep:()->Unit){
    private val manager=context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var root:LinearLayout?=null
    private var caption:TextView?=null
    private var lumen:ImageView?=null
    private val main=Handler(Looper.getMainLooper())
    private var bitmaps:List<Bitmap?>?=null
    private var frame=0
    private var visualPhase="rest"
    private var strongVoice=false
    private var animator:Runnable?=null
    private fun animate(phase:String){
        if(visualPhase==phase&&animator!=null)return
        animator?.let{main.removeCallbacks(it)};animator=null
        visualPhase=phase;strongVoice=false
        val image=lumen?:return
        val images=bitmaps?:return
        val target=if(phase=="rest")0 else 6
        if(Build.VERSION.SDK_INT>=26&&!ValueAnimator.areAnimatorsEnabled()){
            frame=target;image.setImageBitmap(images.getOrNull(if(phase=="thinking")8 else target))
            animator=Runnable{};return
        }
        var mouth=false
        val step=object:Runnable{
            override fun run(){
                if(lumen!==image||visualPhase!=phase)return
                if(frame!=target)frame+=if(target>frame)1 else -1
                val index=if(frame==6&&(phase=="speaking"&&mouth||phase=="listening"&&strongVoice))7 else if(frame==6&&phase=="thinking")8 else frame
                image.setImageBitmap(images.getOrNull(index))
                mouth=!mouth
                if(frame!=target||phase=="speaking")main.postDelayed(this,if(frame==target)160L else 44L)
                // Keep the token so a periodic status update won't restart it.
            }
        }
        animator=step;step.run()
    }
    fun level(rms:Float){
        val strong=rms.isFinite()&&rms>2f
        if(visualPhase!="listening"||frame!=6||strong==strongVoice)return
        strongVoice=strong
        if(Build.VERSION.SDK_INT>=26&&!ValueAnimator.areAnimatorsEnabled())return
        lumen?.setImageBitmap(bitmaps?.getOrNull(if(strong)7 else 6))
    }
    private fun phaseOf(phase:String)=when(phase){
        "greeting","reply"->"speaking"
        "release","command","followup"->"listening"
        "handoff"->"thinking"
        else->"rest"
    }
    private var savedX:Int?=null
    private var savedY:Int?=null
    private var userPlaced=false
    private fun dp(n:Int)=(n*context.resources.displayMetrics.density).toInt()
    private fun chip(color:Int)=GradientDrawable().apply{setColor(color);cornerRadius=dp(22).toFloat();setStroke(dp(1),Color.rgb(203,77,89))}
    fun visible():Boolean=root?.let{it.isAttachedToWindow&&it.isShown&&it.windowVisibility==View.VISIBLE}==true
    fun show(label:String,phase:String):Boolean{
        if(Build.VERSION.SDK_INT<26||!Settings.canDrawOverlays(context)||!AirConversationWindow.showHud(phase)){hide();return false}
        if(root==null)try{
            val row=LinearLayout(context).apply{orientation=LinearLayout.VERTICAL;gravity=Gravity.CENTER_HORIZONTAL;setPadding(dp(4),dp(2),dp(4),dp(2))}
            val text=TextView(context).apply{
                setTextColor(Color.rgb(255,235,236));textSize=12f;gravity=Gravity.CENTER_VERTICAL;setPadding(dp(9),0,dp(7),0);maxWidth=dp(180);minHeight=dp(44);background=chip(Color.argb(235,32,17,22));contentDescription="AIR, open or dismiss";isClickable=true;setOnClickListener{onTap()}
            }
            if(bitmaps==null)bitmaps=(0..8).map{index->
                try{context.assets.open("air-halo/halo_%02d.png".format(Locale.ROOT,index)).use{BitmapFactory.decodeStream(it)}}catch(_:Exception){null}
            }
            val mascot=ImageView(context).apply{scaleType=ImageView.ScaleType.FIT_CENTER;importantForAccessibility=View.IMPORTANT_FOR_ACCESSIBILITY_YES;contentDescription="AIR Halo, active voice interface";setImageBitmap(bitmaps?.getOrNull(0))}
            if(bitmaps?.getOrNull(0)==null)return false
            row.addView(mascot,LinearLayout.LayoutParams(dp(108),dp(108)))
            val controls=LinearLayout(context).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL}
            controls.addView(text)
            val off=TextView(context).apply{this.text="×";setTextColor(Color.rgb(255,235,236));textSize=24f;gravity=Gravity.CENTER;minWidth=dp(44);minHeight=dp(44);contentDescription="Put AIR to sleep; wake remains enabled";isClickable=true;background=chip(Color.argb(235,32,17,22));setOnClickListener{onSleep()}}
            controls.addView(off);row.addView(controls)
            val params=WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT)
            params.gravity=Gravity.TOP or Gravity.START
            val metrics=context.resources.displayMetrics
            params.x=savedX?:maxOf(dp(8),(metrics.widthPixels-dp(132))/2)
            params.y=savedY?:dp(42)
            fun relocate(x:Int,y:Int){
                val dm=context.resources.displayMetrics
                val nx=x.coerceIn(dp(4),maxOf(dp(4),dm.widthPixels-row.width-dp(4)))
                val ny=y.coerceIn(dp(24),maxOf(dp(24),dm.heightPixels-row.height-dp(24)))
                savedX=nx;savedY=ny
                if(params.x!=nx||params.y!=ny){
                    params.x=nx;params.y=ny
                    try{manager.updateViewLayout(row,params)}catch(_:Exception){}
                }
            }
            var initialX=0;var initialY=0;var downX=0f;var downY=0f;var dragging=false
            val slop=ViewConfiguration.get(context).scaledTouchSlop
            val dragListener=View.OnTouchListener{view,event->
                when(event.actionMasked){
                    MotionEvent.ACTION_DOWN->{initialX=params.x;initialY=params.y;downX=event.rawX;downY=event.rawY;dragging=false;true}
                    MotionEvent.ACTION_MOVE->{
                        val dx=event.rawX-downX;val dy=event.rawY-downY
                        if(!dragging&&(kotlin.math.abs(dx)>slop||kotlin.math.abs(dy)>slop))dragging=true
                        if(dragging){userPlaced=true;relocate(initialX+dx.toInt(),initialY+dy.toInt())}
                        true
                    }
                    MotionEvent.ACTION_UP->{if(!dragging)view.performClick();true}
                    MotionEvent.ACTION_CANCEL->{dragging=false;true}
                    else->true
                }
            }
            text.setOnTouchListener(dragListener)
            mascot.isClickable=true;mascot.setOnClickListener{onTap()};mascot.setOnTouchListener(dragListener)
            manager.addView(row,params)
            root=row;caption=text;lumen=mascot;frame=0;visualPhase="rest"
            // Labels can change width during an active turn. Keep Halo
            // centred unless the user explicitly dragged it elsewhere.
            fun place(){
                if(root!==row||row.width<=0)return
                val dm=context.resources.displayMetrics
                val x=if(userPlaced)savedX?:params.x else maxOf(dp(4),(dm.widthPixels-row.width)/2)
                relocate(x,savedY?:params.y)
            }
            row.addOnLayoutChangeListener{_,l,_,r,_,oldL,_,oldR,_->if(r-l!=oldR-oldL)place()}
            row.post{place()}
        }catch(_:Exception){hide();return false}
        caption?.text=label.take(90)
        // The scene itself is transparent; only the readable status and
        // explicit stop control have small translucent contrast chips.
        lumen?.contentDescription=label.take(90)+", drag or open"
        animate(phaseOf(phase))
        root?.let{row->
            val params=row.layoutParams as? WindowManager.LayoutParams
            if(params!=null&&row.width>0&&row.height>0){
                val dm=context.resources.displayMetrics
                val x=params.x.coerceIn(dp(4),maxOf(dp(4),dm.widthPixels-row.width-dp(4)))
                val y=params.y.coerceIn(dp(24),maxOf(dp(24),dm.heightPixels-row.height-dp(24)))
                if(x!=params.x||y!=params.y){params.x=x;params.y=y;savedX=x;savedY=y;try{manager.updateViewLayout(row,params)}catch(_:Exception){}}
            }
        }
        return visible()
    }
    fun hide(){animator?.let{main.removeCallbacks(it)};animator=null;lumen=null;strongVoice=false;val old=root;root=null;caption=null;if(old!=null)try{manager.removeViewImmediate(old)}catch(_:Exception){}}
}

internal class AirWakeSpeech(private val context:Context){
    private val main=Handler(Looper.getMainLooper())
    private var recognizer:SpeechRecognizer?=null
    private var callback:((String?,String?)->Unit)?=null
    private var timeout:Runnable?=null
    private var retry:Runnable?=null
    private var generation=0L
    companion object {
        const val MICROPHONE_RETRY="Android speech microphone is temporarily unavailable"
    }
    fun available(allowPlatform:Boolean=false):Boolean=try{
        (Build.VERSION.SDK_INT>=31&&SpeechRecognizer.isOnDeviceRecognitionAvailable(context))||(allowPlatform&&SpeechRecognizer.isRecognitionAvailable(context))
    }catch(_:Exception){false}
    fun listen(locale:String,allowPlatform:Boolean,onReady:()->Unit,onLevel:(Float)->Unit,done:(String?,String?)->Unit){
        cancel()
        val offline=Build.VERSION.SDK_INT>=31&&try{SpeechRecognizer.isOnDeviceRecognitionAvailable(context)}catch(_:Exception){false}
        if(!offline&&!allowPlatform){done(null,"Offline speech unavailable. Download Android speech data or explicitly allow Android speech service.");return}
        if(!available(allowPlatform)){done(null,"No Android speech provider installed");return}
        callback=done
        val expires=android.os.SystemClock.elapsedRealtime()+15000L
        val epoch=generation
        var retries=0
        var lastTransientFailure=false
        fun expirationReason()=if(lastTransientFailure)MICROPHONE_RETRY else "No command heard"
        fun begin(platform:Boolean){
            if(epoch!=generation||callback==null)return
            if(android.os.SystemClock.elapsedRealtime()>=expires){finish(null,expirationReason());return}

            try{
                val speech=if(platform)SpeechRecognizer.createSpeechRecognizer(context) else {
                    if(Build.VERSION.SDK_INT<31){finish(null,"Offline speech requires Android 12");return}
                    SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
                }
                recognizer=speech
                var ready=false
                speech.setRecognitionListener(object:RecognitionListener{
                    override fun onReadyForSpeech(params:Bundle?){if(recognizer===speech){ready=true;lastTransientFailure=false;onReady()}}
                    override fun onBeginningOfSpeech(){}
                    override fun onRmsChanged(rmsdB:Float){if(recognizer===speech)onLevel(rmsdB)}
                    override fun onBufferReceived(buffer:ByteArray?){}
                    override fun onEndOfSpeech(){}
                    override fun onError(error:Int){if(recognizer===speech){
                        val noSpeech=error==SpeechRecognizer.ERROR_NO_MATCH||error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT
                        val remaining=expires-android.os.SystemClock.elapsedRealtime()
                        val audioFailure=error==SpeechRecognizer.ERROR_RECOGNIZER_BUSY||error==SpeechRecognizer.ERROR_AUDIO||error==SpeechRecognizer.ERROR_SERVER_DISCONNECTED
                        lastTransientFailure=audioFailure||noSpeech&&!ready
                        val transient=noSpeech||audioFailure
                        if(transient&&remaining>0L&&(noSpeech&&ready||retries<6)){
                            recognizer=null;try{speech.cancel();speech.destroy()}catch(_:Exception){}
                            timeout?.let{main.removeCallbacks(it)};timeout=null
                            val delay=minOf(1200L,220L+180L*retries++)
                            retry=Runnable{if(epoch==generation&&callback!=null){retry=null;if(android.os.SystemClock.elapsedRealtime()>=expires)finish(null,expirationReason())else begin(platform)}}
                            main.postDelayed(retry!!,minOf(delay,remaining))
                        }else if(!platform&&allowPlatform&&!transient&&remaining>0L){
                            // Only after the user separately allowed platform speech.
                            recognizer=null;try{speech.cancel();speech.destroy()}catch(_:Exception){}
                            timeout?.let{main.removeCallbacks(it)};timeout=null;begin(true)
                        }else finish(null,if(transient)expirationReason() else "Android speech failed (code $error). Check language download and microphone permission.")
                    }}
                    override fun onResults(results:Bundle?){if(recognizer===speech){
                        val text=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.take(1200)
                        if(text.isNullOrBlank())onError(SpeechRecognizer.ERROR_NO_MATCH) else finish(text,null)
                    }}
                    override fun onPartialResults(partialResults:Bundle?){}
                    override fun onEvent(eventType:Int,params:Bundle?){}
                })
                val request=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                    .putExtra(RecognizerIntent.EXTRA_LANGUAGE,locale)
                    .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,!platform)
                    .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false)
                    .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)
                val deadline=Runnable{if(recognizer===speech){if(!ready)lastTransientFailure=true;finish(null,expirationReason())}}
                timeout=deadline;main.postDelayed(deadline,(expires-android.os.SystemClock.elapsedRealtime()).coerceAtLeast(0L))
                speech.startListening(request)
            }catch(_:Exception){if(!platform&&allowPlatform){val old=recognizer;recognizer=null;try{old?.destroy()}catch(_:Exception){};timeout?.let{main.removeCallbacks(it)};timeout=null;begin(true)}else finish(null,"Speech unavailable. Check Android speech settings.")}
        }
        begin(!offline)
    }
    private fun finish(text:String?,reason:String?){val done=callback;cancel();done?.invoke(text,reason)}
    fun cancel(){
        generation++;callback=null
        retry?.let{main.removeCallbacks(it)};retry=null
        timeout?.let{main.removeCallbacks(it)};timeout=null
        val speech=recognizer;recognizer=null
        if(speech!=null){
            try{speech.cancel()}catch(_:Exception){}
            try{speech.destroy()}catch(_:Exception){}
        }
    }
}

// Only small, local, non-personal clock/date answers are spoken here. The
// external voice path does not send audio or transcripts to the network.
internal class AirWakeLocalVoice(private val context:Context){
    private val main=Handler(Looper.getMainLooper())
    private var tts:TextToSpeech?=null
    private var ready=false
    private var initializationEpoch=0
    private var generation=0
    private var done:((Boolean)->Unit)?=null
    private var pending:Runnable?=null
    private var timeout:Runnable?=null
    private var voiceEffect:Equalizer?=null
    private var voiceSession=0
    private var effectAttempted=false
    // A unique session applies only to AIR's TTS. No output-mix session,
    // system EQ, recorded speech, or cloud calls. Optional on OEM engines.
    private fun prepareVoiceEffect(){
        if(effectAttempted)return
        effectAttempted=true
        var effect:Equalizer?=null
        try{
            val manager=context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val session=manager.generateAudioSessionId()
            if(session<=0)return
            effect=Equalizer(0,session)
            val range=effect.bandLevelRange
            if(range.size!=2||range[0]>range[1])return
            val count=effect.numberOfBands.toInt()
            if(count !in 1..64)return
            for(i in 0 until count){
                val band=i.toShort()
                effect.setBandLevel(band,AirFixedVoiceProfile.bandGain(effect.getCenterFreq(band),range[0].toInt(),range[1].toInt()))
            }
            if(effect.setEnabled(true)!=android.media.audiofx.AudioEffect.SUCCESS)return
            voiceSession=session;voiceEffect=effect;effect=null
        }catch(_:Exception){
            // Pitch/rate speech still operates when an effect is unavailable.
        }finally{
            try{effect?.release()}catch(_:Exception){}
        }
    }
    // Initialize before wake so acknowledgment does not pay the cold-start cost.
    fun prepare(){
        if(tts!=null)return
        val epoch=++initializationEpoch
        ready=false
        try{
            tts=TextToSpeech(context){status->main.post{
                if(tts==null||epoch!=initializationEpoch)return@post
                ready=status==TextToSpeech.SUCCESS
                if(ready){prepareVoiceEffect();pending?.run()} else {
                    val failedEngine=tts;tts=null
                    try{failedEngine?.shutdown()}catch(_:Exception){}
                    finish(generation,false)
                    // A later command can retry initialization after transient errors.
                }
            }}
        }catch(_:Exception){ready=false;tts=null}
    }
    fun speak(text:String,locale:String="en-IN",limit:Long=8000L,finished:(Boolean)->Unit){
        cancel();val token=generation;done=finished
        val deadline=Runnable{finish(token,false)}
        timeout=deadline;main.postDelayed(deadline,limit)
        val request=Runnable{
            pending=null
            if(token!=generation)return@Runnable
            val engine=tts
            if(engine==null||!ready){finish(token,false);return@Runnable}
            try{
                val language=Locale.forLanguageTag(locale)
                val installed=engine.voices?.associateBy{it.name}?:emptyMap()
                val candidates=installed.values.map{voice->AirFixedVoiceProfile.Candidate(
                    voice.name,voice.locale,voice.isNetworkConnectionRequired,
                    voice.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)==true,
                    voice.quality,voice.latency
                )}
                // A pack can be missing even if the engine advertises a voice.
                // Never switch to a network-dependent or different-language voice.
                val voice=AirFixedVoiceProfile.ordered(candidates,language).firstOrNull{candidate->
                    val installedVoice=installed[candidate.name]
                    if(installedVoice==null)false else try{
                        if(engine.setVoice(installedVoice)!=TextToSpeech.SUCCESS)false
                        else {
                            val actual=engine.voice
                            actual!=null&&actual.name==installedVoice.name&&!actual.isNetworkConnectionRequired&&
                                actual.features?.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)!=true
                        }
                    }catch(_:Exception){false}
                }
                if(voice==null){finish(token,false);return@Runnable}
                val style=AirFixedVoiceProfile.style(language,quick=limit<=2200L)
                engine.setPitch(style.pitch)
                engine.setSpeechRate(style.rate)
                engine.setOnUtteranceProgressListener(object:UtteranceProgressListener(){
                    override fun onStart(utteranceId:String?){}
                    override fun onDone(utteranceId:String?){if(utteranceId=="air-$token")main.post{finish(token,true)}}
                    override fun onError(utteranceId:String?){if(utteranceId=="air-$token")main.post{finish(token,false)}}
                })
                val params=Bundle().apply{
                    if(voiceSession>0&&voiceEffect!=null){
                        putInt(TextToSpeech.Engine.KEY_PARAM_SESSION_ID,voiceSession)
                        // Leave modest headroom for the low-mid EQ boost.
                        putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME,.85f)
                    }
                }
                if(engine.speak(text.replace(Regex("VEYLQON",RegexOption.IGNORE_CASE),"Vayl-kon"),TextToSpeech.QUEUE_FLUSH,params,"air-$token")!=TextToSpeech.SUCCESS)finish(token,false)
            }catch(_:Exception){finish(token,false)}
        }
        pending=request
        prepare()
        if(ready)request.run()
    }
    private fun finish(token:Int,ok:Boolean){if(token!=generation)return;val cb=done;stop();cb?.invoke(ok)}
    fun stop(){generation++;done=null;pending=null;timeout?.let{main.removeCallbacks(it)};timeout=null;try{tts?.stop()}catch(_:Exception){}}
    fun cancel(){val cb=done;stop();cb?.invoke(false)}
    fun destroy(){
        cancel();initializationEpoch++;val engine=tts;tts=null;ready=false
        try{engine?.shutdown()}catch(_:Exception){}
        val effect=voiceEffect;voiceEffect=null;voiceSession=0;effectAttempted=false
        try{effect?.release()}catch(_:Exception){}
    }
}

internal fun airLocalClockAnswer(raw:String):String?{
    val phrase=raw.lowercase(Locale.ROOT).trim().replace(Regex("[?.!]+$"),"").replace(Regex("\\s+")," ")
    val now=java.util.Date()
    return when(phrase){
        "hello","hi","hello air","hi air","hey air","wake up air","wake up"->"I'm here, sir. How can I help?"
        "who are you","what is your name","what's your name"->"I'm AIR, the VEYLQON assistant, sir."
        "what time is it","what's the time","whats the time","tell me the time","current time"->"It is "+java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT,Locale.getDefault()).format(now)
        "what is the date","what's the date","whats the date","what day is it","what is today's date","tell me today's date"->java.text.DateFormat.getDateInstance(java.text.DateFormat.FULL,Locale.getDefault()).format(now)
        else->null
    }
}
