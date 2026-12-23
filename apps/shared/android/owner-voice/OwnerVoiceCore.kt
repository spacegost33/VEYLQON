package com.veylqon.ownervoice

import kotlin.math.sqrt

/** Prototype: no default production threshold. A held-out risk evaluation is required. */
internal object OwnerVoiceCore {
    const val SAMPLE_RATE = 16000
    const val MAX_SAMPLES = SAMPLE_RATE * 15
    const val MIN_SPEECH_SAMPLES = SAMPLE_RATE * 3
    const val ENROLL_UTTERANCES = 3
    /** Energy gate only, not speaker matching or a VAD. Reject silence, clips and too-short utterances. */
    fun quality(pcm: ShortArray): Boolean {
        if (pcm.size !in MIN_SPEECH_SAMPLES..MAX_SAMPLES) return false
        var voiced = 0
        var clips = 0
        for (offset in pcm.indices step 320) {
            val end = minOf(offset + 320, pcm.size)
            var squares = 0.0
            for (i in offset until end) {
                val v = pcm[i].toInt()
                if (v <= -32700 || v >= 32700) clips++
                squares += v.toDouble() * v
            }
            if (sqrt(squares / (end - offset)) >= 180) voiced += end - offset
        }
        return voiced >= MIN_SPEECH_SAMPLES && clips.toDouble() / pcm.size < 0.01
    }

    fun unit(vector: FloatArray): FloatArray? {
        if (vector.size !in 16..1024 || vector.any { !it.isFinite() }) return null
        val norm = sqrt(vector.sumOf { it.toDouble() * it })
        if (norm <= 1e-8 || !norm.isFinite()) return null
        return FloatArray(vector.size) { (vector[it] / norm).toFloat() }
    }

    fun score(a: FloatArray, b: FloatArray): Double? {
        if (a.size != b.size) return null
        val u = unit(a) ?: return null
        try {
            val v = unit(b) ?: return null
            try { return u.indices.sumOf { u[it].toDouble() * v[it] }.coerceIn(-1.0, 1.0) }
            finally { v.fill(0f) }
        } finally { u.fill(0f) }
    }

    fun template(samples: List<FloatArray>, consistency: Double): FloatArray? {
        if (samples.size != ENROLL_UTTERANCES || consistency !in 0.0..1.0) return null
        val normalized = mutableListOf<FloatArray>()
        try {
            for (sample in samples) normalized += unit(sample) ?: return null
            for (i in normalized.indices) {
                for (j in i+1 until normalized.size) {
                    if ((score(normalized[i], normalized[j]) ?: return null) < consistency) return null
                }
            }
            val average = FloatArray(normalized[0].size) { i ->
                normalized.sumOf { it[i].toDouble() }.toFloat()
            }
            try { return unit(average) } finally { average.fill(0f) }
        } finally { normalized.forEach { it.fill(0f) } }
    }
}
