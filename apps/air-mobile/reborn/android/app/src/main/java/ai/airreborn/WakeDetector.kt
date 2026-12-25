package ai.airreborn

import android.content.Context
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.Build
import com.k2fsa.sherpa.onnx.KeywordSpotter
import com.k2fsa.sherpa.onnx.KeywordSpotterConfig
import com.k2fsa.sherpa.onnx.OnlineModelConfig
import com.k2fsa.sherpa.onnx.OnlineTransducerModelConfig
import java.util.concurrent.atomic.AtomicBoolean

class WakeDetector(private val ctx:Context,private val valid:()->Boolean,private val ready:()->Unit,private val callback:(Boolean,String)->Unit){
    private val running=AtomicBoolean(false)
    @Volatile private var rec:AudioRecord?=null
    fun start(){
        if(!running.compareAndSet(false,true))return
        Thread({var heard=false;var error="";var kws:KeywordSpotter?=null;var stream:com.k2fsa.sherpa.onnx.OnlineStream?=null
            try{
                val d="air-kws";val model=OnlineModelConfig(transducer=OnlineTransducerModelConfig(encoder="$d/encoder.onnx",decoder="$d/decoder.onnx",joiner="$d/joiner.onnx"),tokens="$d/tokens.txt",modelType="zipformer2")
                val engine=KeywordSpotter(ctx.assets,KeywordSpotterConfig(modelConfig=model,keywordsFile="$d/keywords-bare.txt",keywordsThreshold=.25f,numTrailingBlanks=1));kws=engine
                val input=engine.createStream();stream=input
                if(!running.get())return@Thread
                val min=AudioRecord.getMinBufferSize(16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);require(min>0)
                val r=AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION,16000,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,maxOf(min*2,3200));rec=r
                require(r.state==AudioRecord.STATE_INITIALIZED);if(!running.get())return@Thread;r.startRecording()
                require(r.recordingState==AudioRecord.RECORDSTATE_RECORDING)
                ready()
                val buf=ShortArray(800)
                try{while(running.get()&&valid()){
                    val n=r.read(buf,0,buf.size);if(n<0)throw IllegalStateException("Microphone unavailable");if(n==0){Thread.sleep(20);continue}
                    if(Build.VERSION.SDK_INT>=29&&r.activeRecordingConfiguration?.isClientSilenced==true)throw IllegalStateException("Microphone is busy")
                    val data=FloatArray(n){buf[it]/32768f}
                    try{input.acceptWaveform(data,16000);while(engine.isReady(input)){engine.decode(input);val tag=engine.getResult(input).keyword
                       if(tag in setOf("HEY_AIR","HELLO_AIR","HI_AIR","WAKE_UP_AIR","AIR_WAKE_UP","AIR","WAKE_UP")){heard=true;break}
                    }}finally{data.fill(0f);buf.fill(0)}
                    if(heard)break
                }}finally{buf.fill(0)}
            }catch(e:Throwable){if(running.get())error=e.message?.take(120)?:"Local wake detection unavailable"}
            finally{try{rec?.stop()}catch(_:Exception){};try{rec?.release()}catch(_:Exception){};rec=null
                try{stream?.release()}catch(_:Throwable){};try{kws?.release()}catch(_:Throwable){}
                val notify=running.getAndSet(false);callback(notify&&heard,if(notify)error else "")
            }
        },"AIR local wake").apply{isDaemon=true;start()}
    }
    fun stop(){running.set(false);try{rec?.stop()}catch(_:Exception){}}
}
