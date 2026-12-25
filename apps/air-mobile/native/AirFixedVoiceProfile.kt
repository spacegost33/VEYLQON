package com.veylqon.air

import java.util.Locale

/** Only the checksum-pinned independent English male VITS model is permitted.
 * Android system voices are intentionally not a synthesis provider for AIR. */
internal object AirFixedVoiceProfile {
    const val ID = "air-crimson-neural-v4"
    const val LOCALE = "en-IN"
    const val MAX_UTTERANCE_MS = 30_000L
    val CUES = listOf("Ready, sir.", "Listening.")
    fun cue(text: String): String? = CUES.firstOrNull { it.equals(text.trim(), ignoreCase = true) }
    fun supports(locale: String, text: String): Boolean {
        if (Locale.forLanguageTag(locale).language != "en" || text.isBlank()) return false
        // Refuse unsupported scripts rather than route them to a different
        // speaker. Numbers, punctuation and Latin letters remain speakable.
        return text.codePoints().allMatch {
            !Character.isLetter(it) || Character.UnicodeScript.of(it) == Character.UnicodeScript.LATIN
        }
    }
}

/** Bounded, testable backoff. A successful utterance clears an outage. After
 * three automatic retries, wait 60 s before accepting a NEW demand. No endless
 * crash/rebind loop and no permanent "failed once" latch. */
internal class AirVoiceRecoveryPolicy {
    private var failures = 0
    private var eligibleAt = 0L
    fun failure(now: Long): Long? {
        failures++
        val delay = when(failures) {
            1 -> 1500L
            2 -> 5000L
            3 -> 15000L
            else -> 60000L
        }
        eligibleAt = now + delay
        return if (failures <= 3) delay else null
    }
    fun demand(now: Long): Boolean {
        if (now < eligibleAt) return false
        if (failures > 3) failures = 0
        return true
    }
    fun success() { failures = 0; eligibleAt = 0L }
}
