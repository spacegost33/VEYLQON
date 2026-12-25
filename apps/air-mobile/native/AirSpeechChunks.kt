package com.veylqon.air

/** A bounded first sentence makes neural playback begin promptly; no JNI callback is needed. */
internal object AirSpeechChunks {
    private const val MAX = 120
    fun of(text: String): List<String> {
        val chunks = ArrayList<String>()
        for (sentence in text.trim().split(Regex("(?<=[.!?])\\s+|\\n+"))) {
            var remaining = sentence.trim()
            while (remaining.length > MAX) {
                val space = remaining.lastIndexOf(' ', MAX)
                val end = if (space > 0) space else MAX
                chunks += remaining.take(end).trim()
                remaining = remaining.drop(end).trimStart()
            }
            if (remaining.isNotBlank()) chunks += remaining
        }
        return chunks
    }
}
