package com.veylqon.air

import java.util.Locale

/** A fixed style profile, not a voice identity or an Android speaker guarantee.
 *  Voice names and installation metadata are supplied by the local TTS engine.
 *  No name, prior selection or model output may select a different profile.
 */
internal object AirFixedVoiceProfile {
    const val ID = "air-crimson-neural-v3"
    internal data class Candidate(
        val name: String,
        val locale: Locale,
        val network: Boolean,
        val missingData: Boolean,
        val quality: Int,
        val latency: Int
    )
    internal data class Style(val pitch: Float, val rate: Float)

    // Android voice identifiers generally do not encode gender. Only prefer
    // a gender if the engine explicitly includes a token in the name.
    private val male = Regex("(^|[^a-z])(?:male|masculine|man)(?=$|[^a-z])")
    private val female = Regex("(^|[^a-z])(?:female|feminine|woman)(?=$|[^a-z])")
    private fun genderPreference(name: String): Int {
        val normalized = name.lowercase(Locale.ROOT)
        if (female.containsMatchIn(normalized)) return -1
        if (male.containsMatchIn(normalized)) return 1
        return 0
    }

    fun ordered(voices: List<Candidate>, language: Locale): List<Candidate> =
        voices.asSequence()
            .filter { !it.network && !it.missingData && it.locale.language == language.language }
            .sortedWith(compareByDescending<Candidate> { genderPreference(it.name) }
                .thenByDescending { it.locale.country == language.country }
                .thenByDescending { it.quality }
                .thenBy { it.latency }
                .thenBy { it.name.lowercase(Locale.ROOT) }
                .thenBy { it.name })
            .toList()

    // A modest natural register for devices/languages without the dedicated
    // neural model. Avoid the former exaggerated pitch and EQ distortion.
    fun style(language: Locale, quick: Boolean = false): Style = when (language.language) {
        "kn", "hi" -> Style(1f, if (quick) 1f else .95f)
        else -> Style(.93f, if (quick) 1f else .94f)
    }
}
