package com.veylqon.ownervoice

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.os.SystemClock
import kotlin.math.sqrt
import java.util.concurrent.atomic.AtomicBoolean

/** Blocking worker-thread turn. No files, no platform recognizer, no concurrent KWS/TTS. */
internal class OwnerVoiceCapture(private val context: Context) {
    companion object {
        private val ownedMic = AtomicBoolean(false)
        fun busy() = ownedMic.get()
    }
    fun capture(cancelled: () -> Boolean, onReady: () -> Unit = {}): ShortArray? {
        if (cancelled() || !ownedMic.compareAndSet(false,true)) return null
        try { return captureOwned(cancelled,onReady) }
        finally { ownedMic.set(false) }
    }
    private fun captureOwned(cancelled: () -> Boolean,onReady: () -> Unit): ShortArray? {
        if (context.checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED ||
            cancelled()) return null
        val rate = OwnerVoiceCore.SAMPLE_RATE
        val frame = ShortArray(320)
        val scratch = ShortArray(OwnerVoiceCore.MAX_SAMPLES)
        val required = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        if (required <= 0) return null
        val microphone = AudioRecord(MediaRecorder.AudioSource.VOICE_RECOGNITION, rate,
            AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, maxOf(required, 6400))
        try {
            if (microphone.state != AudioRecord.STATE_INITIALIZED) return null
            microphone.startRecording()
            if (microphone.recordingState != AudioRecord.RECORDSTATE_RECORDING) return null
            onReady()
            val start = SystemClock.elapsedRealtime()
            var total = 0
            var spoken = false
            var lastSpeech = start
            while (!cancelled() && total + frame.size <= scratch.size &&
                SystemClock.elapsedRealtime() - start < 15000) {
                val n = microphone.read(frame, 0, frame.size, AudioRecord.READ_NON_BLOCKING)
                if (n < 0) return null
                if (n == 0) { Thread.sleep(10); continue }
                val rms = sqrt((0 until n).sumOf { frame[it].toDouble() * frame[it] } / n)
                val now = SystemClock.elapsedRealtime()
                if (rms >= 180) { spoken = true; lastSpeech = now }
                frame.copyInto(scratch, total, 0, n)
                total += n
                if ((!spoken && now - start > 8000) || (spoken && now-lastSpeech > 1100)) break
            }
            return if (cancelled() || !spoken) null else scratch.copyOf(total)
        } finally {
            frame.fill(0); scratch.fill(0)
            runCatching { microphone.stop() }
            microphone.release()
        }
    }
}
