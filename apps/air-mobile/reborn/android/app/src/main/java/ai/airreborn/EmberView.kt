package ai.airreborn

import android.content.Context
import android.graphics.*
import android.view.View
import kotlin.math.*
class EmberView(ctx:Context):View(ctx){
    private val paint=Paint(Paint.ANTI_ALIAS_FLAG)
    private val start=android.os.SystemClock.elapsedRealtime()
    override fun onDraw(c:Canvas){
        super.onDraw(c); val time=(android.os.SystemClock.elapsedRealtime()-start)/1000f; val centerX=width/2f; val centerY=height/2f
        val scale=min(width,height)/2f
        for(i in 0..20){
            val phase=i*2.399963f; val movement=time*.38f+phase
            val cx=centerX+cos(movement)*scale*(.20f+(i%4)*.10f)
            val cy=centerY+sin(movement*1.2f)*scale*(.12f+(i%3)*.09f)
            val radius=scale*(.25f+(i%5)*.045f)
            paint.shader=RadialGradient(cx,cy,radius,intArrayOf(Color.argb(85,255,54+((i%5)*10),45),Color.argb(18,209,12,24),Color.TRANSPARENT),floatArrayOf(0f,.55f,1f),Shader.TileMode.CLAMP)
            c.drawCircle(cx,cy,radius,paint)
        }
        paint.shader=null
        for(i in 0..19){
            val phase=i*2.39f+time*.3f; val rad=scale*(.28f+(i%6)*.08f)
            paint.color=Color.argb(80+(i%5)*25,255,80,61)
            c.drawCircle(centerX+rad*cos(phase),centerY+rad*.55f*sin(phase),scale*.012f,paint)
        }
        if(isShown)postInvalidateDelayed(32)
    }
}
