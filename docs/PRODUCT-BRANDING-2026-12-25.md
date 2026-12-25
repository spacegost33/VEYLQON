# Independent app names

The Android launcher labels and in-app headers now distinguish the products. The shared account, parent website, API origin, package IDs, schemes, Android signing credentials, storage keys, record types, and releases' canonical file names remain unchanged. The web marketplace displays the independent product names. The ecosystem PWA remains VEYLQON (it is the shared parent portal, not a separate native app).

| Product | Version | Android code | Existing package |
| --- | --- | ---: | --- |
| AIR | 1.37.2 | 13702 | `com.veylqon.air` |
| Livtide | 1.36.2 | 11 | `com.novax.lifeos` |
| Fitvyn | 1.36.2 | 52 | `com.novax.health` |
| Bookvyn | 1.36.2 | 13308 | `com.veylqon.shop` |
| Skilqon | 1.36.2 | 13602 | `com.veylqon.learn` |

AIR accepts the new product names while retaining legacy aliases. Voice, account, permission and device-command behavior has not been expanded. The signed Command Research APK remains private until voice/model licensing and device checks are complete. The Bookvyn preview remains a separate package and explicitly says Preview. Android CI verifies the visible application label as well as package/version and signature checks. No public release or database migration is performed by applying the patch. This update contains independent branding and the private AIR owner-voice setup improvement described below. Product-specific redesigns will be handled individually.

## Record my owner voice (AIR private Command Research)

Sign in, open Settings → Voice → Record my owner voice, or choose the owner voice step during initial setup. If the pinned files are missing, AIR first asks to download approximately 133 MB (Wi-Fi recommended, at least 170 MB free). The exact four model files come directly from their original GitHub and Hugging Face hosts, not from VEYLQON storage. User recordings never go to these hosts. Download may be cancelled; leaving the app or signing out cancels it. A failed download cannot replace an existing verified pack. Then separately approve recording, allow the microphone if needed, verify your Android device credential, speak the practice phrases and confirm the encrypted local voice template after the independent match. No practice commands run; no voice sample is saved or sent. Later enrollments reuse the verified local models. Optional repair re-downloads the same fixed model and disarms Command Mode.

Whisper export revision: `65176e2deb88badc814a94058666cadccc29b61c` from https://huggingface.co/csukuangfj/sherpa-onnx-whisper-tiny . Speaker model: https://github.com/k2-fsa/sherpa-onnx/releases/tag/speaker-recongition-models . The bytes match the existing research pack. Private developer research only; commercial deployment requires review of model terms and evaluation with consenting subjects. Voice matching is not secure authentication and replay/synthetic audio may pass. No permission, account, action or lock-screen boundary was relaxed.
