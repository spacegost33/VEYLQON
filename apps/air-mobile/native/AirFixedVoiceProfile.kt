package com.veylqon.air

import java.util.Locale

/** A fixed style profile, not a voice identity or an Android speaker guarantee.
 *  Voice names and installation metadata are supplied by the local TTS engine.
 *  No name, prior selection or model output may select a different profile.
 */
internal object AirFixedVoiceProfile {
    const val ID = "air-crimson-tactical-v2"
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

    // A deliberate deep register, with a brisk short acknowledgment. Pitch
    // never changes between wake, preview and full replies for a given locale.
    fun style(language: Locale, quick: Boolean = false): Style = when (language.language) {
        "kn" -> Style(.72f, if (quick) .99f else .92f)
        "hi" -> Style(.68f, if (quick) .99f else .90f)
        else -> Style(.62f, if (quick) .99f else .90f)
    }

    // Original restrained radio-like voice coloration: remove rumble,
    // reinforce low mids, preserve articulation and soften high hiss.
    // A device may supply a different number of bands. Android expresses
    // center frequencies in millihertz and gain in millibels.
    fun bandGain(centerMilliHz: Int, minMilliBel: Int, maxMilliBel: Int): Short {
        if (minMilliBel > maxMilliBel) return 0
        val requested = when {
            centerMilliHz < 90_000 -> -250
            centerMilliHz < 450_000 -> 180
            centerMilliHz < 1_200_000 -> 80
            centerMilliHz < 4_500_000 -> 60
            else -> -180
        }
        return requested.coerceIn(minMilliBel, maxMilliBel).toShort()
    }
}
