package com.veylqon.ownervoice

/**
 * Development evaluation reference only. Wired only into an explicitly selected experimental build, never production.
 * Tiny public 2-speaker fixture is NOT calibration. Replay can pass. Reviewing model/data
 * license, real mic trial outcomes, sensitive-action controls are prerequisites to release.
 */
internal object OwnerVoiceResearchConfig {
    fun candidate(): ReviewedOwnerModels = ReviewedOwnerModels(
        speaker = TrustedAsset("air-owner/campplus.onnx","98daf9bcf1c8abf3db374fec4c27a5eda7c58705bb3f180d057b085a72a88bb5"),
        encoder = TrustedAsset("air-owner/tiny-encoder.int8.onnx","d24fb083ae3b1041fc24e97971d60e280c9342201fbb67b0ab428a8b4a51a434"),
        decoder = TrustedAsset("air-owner/tiny-decoder.int8.onnx","d2fece8dd42771f1df975c6c0445770d0c292bf7547c2cae04a6c0cc57540925"),
        tokens = TrustedAsset("air-owner/tiny-tokens.txt","b34b360dbb493e781e479794586d661700670d65564001f23024971d1f2fa126"),
        matchThreshold = 0.45,
        enrollmentConsistency = 0.35,
        calibrationId = "RESEARCH-ONLY-TWO-DEMO-SPEAKERS-UNCALIBRATED"
    )
}
