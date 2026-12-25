package com.veylqon.air

import java.util.Locale

fun main() {
    val english = Locale.forLanguageTag("en-IN")
    val hindi = Locale.forLanguageTag("hi-IN")
    val kannada = Locale.forLanguageTag("kn-IN")
    fun candidate(name: String, locale: Locale = english, network: Boolean = false,
                  missing: Boolean = false, quality: Int = 300, latency: Int = 300) =
        AirFixedVoiceProfile.Candidate(name, locale, network, missing, quality, latency)
    val exactMale = candidate("engine-male-local")
    val explicitFemale = candidate("engine-female-local", quality = 500)
    val otherDialectMale = candidate("en-us-male-local", Locale.US)
    val wrongLanguageMale = candidate("hi-male-local", hindi)
    val unmarked = candidate("engine-neutral-local")
    val notInstalled = candidate("engine-male-missing", missing = true)
    val network = candidate("engine-male-online", network = true)
    val voiceList = listOf(explicitFemale, unmarked, wrongLanguageMale, otherDialectMale, exactMale, notInstalled, network)
    val ordered=AirFixedVoiceProfile.ordered(voiceList,english)
    check(ordered==listOf(exactMale,otherDialectMale,unmarked,explicitFemale))
    check(AirFixedVoiceProfile.ordered(voiceList.reversed(),english)==ordered)
    check(AirFixedVoiceProfile.ordered(listOf(network,notInstalled,wrongLanguageMale),english).isEmpty())
    check(AirFixedVoiceProfile.ordered(listOf(explicitFemale),english).single()==explicitFemale)
    check(AirFixedVoiceProfile.ordered(listOf(explicitFemale,unmarked),english).first()==unmarked)
    val opaqueVoices=listOf(candidate("z-opaque"),candidate("a-opaque"))
    check(AirFixedVoiceProfile.ordered(opaqueVoices,english).first().name=="a-opaque")
    // Exact dialect and quality matter after gender preference; prefer quicker voice on a quality tie.
    val highQuality=candidate("high-quality",quality=400,latency=200)
    val quick=candidate("quick",quality=300,latency=100)
    check(AirFixedVoiceProfile.ordered(listOf(unmarked,quick,highQuality),english).first()==highQuality)
    check(AirFixedVoiceProfile.ordered(listOf(unmarked,quick),english).first()==quick)
    check(AirFixedVoiceProfile.ordered(listOf(wrongLanguageMale),hindi).single()==wrongLanguageMale)
    for(locale in listOf(english,hindi,kannada)){
        val fixed=AirFixedVoiceProfile.style(locale)
        check(fixed.pitch in .92f..1f && fixed.rate in .93f..1f)
        val quick=AirFixedVoiceProfile.style(locale,true)
        check(quick.pitch==fixed.pitch && quick.rate>=fixed.rate && quick.rate<=1f)
        check(fixed==AirFixedVoiceProfile.style(locale))
    }
    check(AirFixedVoiceProfile.ID=="air-crimson-neural-v3")
    check(AirFixedVoiceProfile.style(english).pitch < AirFixedVoiceProfile.style(hindi).pitch)
    println("AirFixedVoiceProfile: natural offline fallback, deterministic selection and brisk wake assertions passed")
}
