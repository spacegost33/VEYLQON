package com.novax.health

import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.graphics.PixelFormat
import android.graphics.drawable.GradientDrawable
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
internal class AirWakeOverlay(private val context:Context,private val onTap:()->Unit,private val onOff:()->Unit){
    private val manager=context.getSystemService(Context.WINDOW_SERVICE) as WindowManager
    private var root:LinearLayout?=null
    private var caption:TextView?=null
    private var savedX:Int?=null
    private var savedY:Int?=null
    private fun dp(n:Int)=(n*context.resources.displayMetrics.density).toInt()
    private fun chip(color:Int)=GradientDrawable().apply{setColor(color);cornerRadius=dp(22).toFloat();setStroke(dp(1),Color.rgb(137,171,174))}
    fun visible():Boolean=root?.let{it.isAttachedToWindow&&it.isShown&&it.windowVisibility==View.VISIBLE}==true
    fun show(label:String):Boolean{
        if(Build.VERSION.SDK_INT<26||!Settings.canDrawOverlays(context)){hide();return false}
        if(root==null)try{
            val row=LinearLayout(context).apply{orientation=LinearLayout.HORIZONTAL;gravity=Gravity.CENTER_VERTICAL;background=chip(Color.rgb(25,43,45));setPadding(dp(7),dp(4),dp(7),dp(4))}
            val text=TextView(context).apply{
                setTextColor(Color.rgb(231,239,240));textSize=12f;gravity=Gravity.CENTER_VERTICAL;setPadding(dp(9),0,dp(7),0);maxWidth=dp(180);minHeight=dp(44);contentDescription="AIR, tap to speak or continue";isClickable=true;setOnClickListener{onTap()}
            }
            row.addView(text)
            val off=TextView(context).apply{text="×";setTextColor(Color.rgb(231,239,240));textSize=24f;gravity=Gravity.CENTER;minWidth=dp(44);minHeight=dp(44);contentDescription="Turn off AIR wake";isClickable=true;setOnClickListener{onOff()}}
            row.addView(off)
            val params=WindowManager.LayoutParams(WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.WRAP_CONTENT,WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE or WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL,PixelFormat.TRANSLUCENT)
            params.gravity=Gravity.TOP or Gravity.START
            val metrics=context.resources.displayMetrics
            params.x=savedX?:maxOf(dp(8),metrics.widthPixels-dp(190))
            params.y=savedY?:metrics.heightPixels/2
            fun relocate(x:Int,y:Int){
                val dm=context.resources.displayMetrics
                params.x=x.coerceIn(dp(4),maxOf(dp(4),dm.widthPixels-row.width-dp(4)))
                params.y=y.coerceIn(dp(24),maxOf(dp(24),dm.heightPixels-row.height-dp(24)))
                savedX=params.x;savedY=params.y
                try{manager.updateViewLayout(row,params)}catch(_:Exception){}
            }
            var initialX=0;var initialY=0;var downX=0f;var downY=0f;var dragging=false
            val slop=ViewConfiguration.get(context).scaledTouchSlop
            text.setOnTouchListener{view,event->
                when(event.actionMasked){
                    MotionEvent.ACTION_DOWN->{initialX=params.x;initialY=params.y;downX=event.rawX;downY=event.rawY;dragging=false;true}
                    MotionEvent.ACTION_MOVE->{
                        val dx=event.rawX-downX;val dy=event.rawY-downY
                        if(!dragging&&(kotlin.math.abs(dx)>slop||kotlin.math.abs(dy)>slop))dragging=true
                        if(dragging)relocate(initialX+dx.toInt(),initialY+dy.toInt())
                        true
                    }
                    MotionEvent.ACTION_UP->{if(!dragging)view.performClick();true}
                    MotionEvent.ACTION_CANCEL->{dragging=false;true}
                    else->true
                }
            }
            manager.addView(row,params)
            root=row;caption=text
            row.post{if(root===row)relocate(savedX?:maxOf(dp(4),metrics.widthPixels-row.width-dp(8)),savedY?:params.y)}
        }catch(_:Exception){hide();return false}
        caption?.text=label.take(90)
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
    fun hide(){val old=root;root=null;caption=null;if(old!=null)try{manager.removeViewImmediate(old)}catch(_:Exception){}}
}

internal class AirWakeSpeech(private val context:Context){
    private val main=Handler(Looper.getMainLooper())
    private var recognizer:SpeechRecognizer?=null
    private var callback:((String?,String?)->Unit)?=null
    private var timeout:Runnable?=null
    fun available()=Build.VERSION.SDK_INT>=31&&try{SpeechRecognizer.isOnDeviceRecognitionAvailable(context)}catch(_:Exception){false}
    fun listen(locale:String,onReady:()->Unit,done:(String?,String?)->Unit){
        cancel()
        if(!available()){done(null,"Offline speech engine unavailable");return}
        if(Build.VERSION.SDK_INT<31){done(null,"Offline speech requires Android 12 or later");return}
        callback=done
        try{
            val speech=SpeechRecognizer.createOnDeviceSpeechRecognizer(context)
            recognizer=speech
            speech.setRecognitionListener(object:RecognitionListener{
                override fun onReadyForSpeech(params:Bundle?){if(recognizer===speech)onReady()}
                override fun onBeginningOfSpeech(){}
                override fun onRmsChanged(rmsdB:Float){}
                override fun onBufferReceived(buffer:ByteArray?){}
                override fun onEndOfSpeech(){}
                override fun onError(error:Int){if(recognizer===speech)finish(null,if(error==SpeechRecognizer.ERROR_NO_MATCH||error==SpeechRecognizer.ERROR_SPEECH_TIMEOUT)"No command heard" else "Offline speech unavailable; check language download")}
                override fun onResults(results:Bundle?){if(recognizer===speech){
                    val text=results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)?.firstOrNull()?.trim()?.take(1200)
                    finish(text?.takeIf{it.isNotBlank()},if(text.isNullOrBlank())"No command heard" else null)
                }}
                override fun onPartialResults(partialResults:Bundle?){}
                override fun onEvent(eventType:Int,params:Bundle?){}
            })
            val request=Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL,RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE,locale)
                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE,true)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS,false)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS,1)
            val deadline=Runnable{if(recognizer===speech)finish(null,"No command heard")}
            timeout=deadline
            main.postDelayed(deadline,12000L)
            speech.startListening(request)
        }catch(_:Exception){finish(null,"Offline speech unavailable; check language download")}
    }
    private fun finish(text:String?,reason:String?){val done=callback;cancel();done?.invoke(text,reason)}
    fun cancel(){
        callback=null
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
    private var done:((Boolean)->Unit)?=null
    private var timeout:Runnable?=null
    fun speak(text:String,finished:(Boolean)->Unit){
        stop();done=finished
        val deadline=Runnable{finish(false)}
        timeout=deadline;main.postDelayed(deadline,8000L)
        try {
            tts=TextToSpeech(context){status->main.post{
                val engine=tts?:return@post
                if(status!=TextToSpeech.SUCCESS){finish(false);return@post}
                try{
                    val voice=engine.voices?.filter{!it.isNetworkConnectionRequired&&it.locale.language=="en"}?.sortedByDescending{it.locale.country=="IN"}?.firstOrNull()
                    if(voice==null||engine.setVoice(voice)!=TextToSpeech.SUCCESS){finish(false);return@post}
                    engine.setOnUtteranceProgressListener(object:UtteranceProgressListener(){
                        override fun onStart(utteranceId:String?){}
                        override fun onDone(utteranceId:String?){main.post{finish(true)}}
                        override fun onError(utteranceId:String?){main.post{finish(false)}}
                    })
                    if(engine.speak(text,TextToSpeech.QUEUE_FLUSH,null,"air-clock")!=TextToSpeech.SUCCESS)finish(false)
                }catch(_:Exception){finish(false)}
            }}
        }catch(_:Exception){finish(false)}
    }
    private fun finish(ok:Boolean){val cb=done;stop();cb?.invoke(ok)}
    fun stop(){done=null;timeout?.let{main.removeCallbacks(it)};timeout=null;val engine=tts;tts=null;try{engine?.stop();engine?.shutdown()}catch(_:Exception){}}
}

internal fun airLocalClockAnswer(raw:String):String?{
    val phrase=raw.lowercase(Locale.ROOT).trim().replace(Regex("[?.!]+$"),"").replace(Regex("\\s+")," ")
    val now=java.util.Date()
    return when(phrase){
        "what time is it","what's the time","whats the time","tell me the time","current time"->"It is "+java.text.DateFormat.getTimeInstance(java.text.DateFormat.SHORT,Locale.getDefault()).format(now)
        "what is the date","what's the date","whats the date","what day is it","what is today's date","tell me today's date"->java.text.DateFormat.getDateInstance(java.text.DateFormat.FULL,Locale.getDefault()).format(now)
        else->null
    }
}
internal fun airOpenHealthAction(raw:String):Boolean{
    val phrase=raw.lowercase(Locale.ROOT).trim().replace(Regex("[?.!]+$"),"").replace(Regex("\\s+")," ")
    // Only explicit, anchored requests to open Health or one of its own
    // surfaces/workout controls. This merely hands off to JS authorization.
    val open=Regex("^(?:please )?(?:open|launch|show|view)(?: me)? (?:air|veylqon|health|coach|(?:my |the )?(?:health|workout|run|profile|coach|progress|feed|messages|history|activity history|training|map|social))(?: now)?(?: please)?$")
    val workout=Regex("^(?:please )?(?:record|start(?: recording| tracking)?|begin(?: recording| tracking)?|pause|resume|finish|stop|end) (?:my |the |a )?(?:running|run|jog|jogging|workout|activity)(?: now)?(?: please)?$")
    return open.matches(phrase)||workout.matches(phrase)||phrase in setOf(
        "ಏರ್ ತೆರೆಯಿರಿ","ಏರ್ ಓಪನ್ ಮಾಡು","ರನ್ ಸ್ಟಾರ್ಟ್ ಮಾಡು","ನನ್ನ ರನ್ ಸ್ಟಾರ್ಟ್ ಮಾಡು","ನನ್ನ ಪ್ರೋಗ್ರೆಸ್ ತೋರಿಸು","ನನ್ನ ಫೀಡ್ ತೋರಿಸು",
        "एयर खोलो","मेरी दौड़ शुरू करो","रन शुरू करो","हेल्थ खोलो","मेरा प्रोग्रेस दिखाओ","मेरे मैसेज दिखाओ",
        "nanna run start madu","nanna jog start madu","nanna progress torisu","nanna feed torisu","air open madu",
        "mera run start karo","mera jog shuru karo","mera progress dikhao","air kholo"
    )
}
