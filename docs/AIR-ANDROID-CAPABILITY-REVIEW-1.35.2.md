# VEYLQON AIR 1.35.2 — original Android assistant candidate

## Reference and scope

The requested comparison is [ProjectJarvisTech/ULTRON-main](https://github.com/ProjectJarvisTech/ULTRON-main) (reference main commit 857a45b25fbca3b76cf4c0b1c36f4d971cb47bf5 inspected at the feature-description/dependency level). The repository [LICENSE](https://github.com/ProjectJarvisTech/ULTRON-main/blob/main/LICENSE) is CC BY-NC 4.0 and explicitly rules out commercial use. No source, artwork, training data, or voice assets from it are included. This change independently extends VEYLQON's existing AIR project. The developer would need a separate commercial grant to redistribute that implementation commercially.

ULTRON is a desktop program built for Windows, macOS and Linux, not a native Android control layer. Its operating-system input, window management, browser drivers and background scheduler are not portable to a normal Android APK. Android foreground-service and package access rules still apply: [Android foreground service documentation](https://developer.android.com/develop/background-work/services/fgs). No root, Accessibility Service, Play Protect bypass, screen scraping or generic execution of model commands was added.

## What is available in this candidate

| Capability | Android AIR implementation | Verification required |
|---|---|---|
| Single central assistant, sibling apps | Combined central AIR 1.35.1 candidate: explicit AIR handoff from Health, Veyday/Life OS, Learn and Shop; only one wake/model runtime; permissions per account | Signed in-place APK updates for all five apps |
| Crimson design | Existing HALO/graphics retained; red graphite palette across login, setup, settings, conversation, workspace, notification UI, native theme and splash | Visual review on phone |
| Wake/voice | Existing opt-in foreground microphone, hidden sleeping HALO, follow-up state, offline recognition and Android TTS; optional experimental owner voice build | Real-device wake accuracy, battery use and male voice availability; Android can stop services |
| Offline agent | Existing deterministic local tools, optional pinned 491 MB Qwen2.5-0.5B Q4 model; new local model workflow proposals with a typed allowlist, exact review, no automatic action | Install model and measure actual planning accuracy/latency on device |
| Online model/agent | Existing bounded streamed text endpoint, managed provider bridge and reviewed workflows; new typed volume step supported by server | Configure VEYLQON production model, test real provider and quotas; no model deployment performed |
| Device controls | Existing alarm/timer, named apps, media search/control, settings panels. New explicit media volume (separate normal Android permission, readback), battery/RAM/storage/volume readings, public HTTPS URL and Maps search handoffs. Browser/Maps/player results depend on installed apps | Physical Android actions and OEM handling; no claim of arbitrary UI navigation |
| Memory/briefing | Explicit encrypted account-specific local labeled notes (up to 8), reviewed write/delete; list, recall, date/time/battery if granted. Not silently captured, no remote model upload | Actual Android SecureStore persistence; not a secure credential vault |
| Research | Existing explicit public Wikipedia lookup and source excerpts. No general web crawl or persistent background research job engine | Enable server lookup; verify real source retrieval |
| Coding/documents | Existing user-selected textual file workspace, bounded code drafts, isolated approved Python execution host, separate company developer review workflow | Live host/model and actual device file-picker test; ordinary users cannot edit company source |
| Workflows | Direct multi-step plans, optional online and newly on-device model proposals, per-scope review, cancellation, no automatic retries, handoffs last | Actual model proposal quality, real device action completion |
| Notifications | Existing special NotificationTest build, explicit access and review. Standard production APK does not declare notification listener | Play Protect/Android compliance and physical-device test before enabling |
| Generic screen/web UI automation, webcam vision, PC window control, long-running research and routines, unrestricted self-upgrade | Not implemented/unsupported with this candidate; do not claim parity | Design platform-specific permissioned implementations and verify capability before enabling |

## Try these commands
- “Set the media volume to forty percent” (enable Media volume separately).
- “How much free RAM is left?”, “check my phone storage”, “check my battery” (enable Read phone status).
- “Open website example.com” or “find AMC Engineering College on Maps” (enable Web and Maps handoffs).
- “Open Veyday”, “open Fitvyn”, “open Skilqon”, “open Bookvyn” (aliases only; package identities unchanged).
- “Remember travel as bring my train ticket”, confirm, then “recall travel”; “show my saved notes”; “forget travel”.
- “Give me my morning briefing.”
- “Set media volume to thirty percent then set a timer for one minute” (review both, set timer last).
- Install and enable the optional local model; disable cloud; “plan a workflow to adjust media volume to thirty percent then start a one-minute timer.” AIR asks to use on-device inference, validates strict JSON, and independently asks before actions. A small model can fail, especially multilingual/complex prompts. An invalid response executes nothing.
- AIR's own source development remains company-controlled and reviewed; no automatic upgrade, commit, push or install.

## Reproducible comparison with another assistant

Use the same device, Android version, network state, account and explicitly granted permissions. Run the cases in `services/veylqon-ai-training/evaluation/android_cases.json`; verify actual effect, not just what the assistant says. Fill each result with true/false/null, measured first response latency in milliseconds (if relevant), and a short observation. Repeat wake trials in quiet and normal noise. An unmeasured test must stay null. A failed critical permission/privacy test blocks release regardless of score. No customer data required.

```sh
cd ~/NOVA-X
python services/veylqon-ai-training/evaluation/score_android.py --template AIR > AIR-results.json
python services/veylqon-ai-training/evaluation/score_android.py --template OtherAgent > OtherAgent-results.json
# Fill results manually after both installations have been tested.
python services/veylqon-ai-training/evaluation/score_android.py AIR-results.json OtherAgent-results.json
```

This Python evaluator scores measured results only; it does not claim to train a new foundation model. The repository already has separate Python model-training and evaluation pipelines. The present model is the existing weights, not newly trained. Android-native voice, microphone, overlay and system actions are Kotlin; React Native is the app UI; Python is suitable for model training and the separate isolated code/agent host.

## Release discipline

Exact main base: 8363187742ff3227fedd591274ff753316fe8d83. This is a combined replacement for the previous unpushed central AIR 1.35.1 ZIP, not an incremental patch to apply on top of it. AIR app 1.35.2 / code 13502, other central-app candidates 1.35.1 with their previous package identifiers and signing continuity. Existing backend version moves to 1.35.2 for the workflow schema change, no database migration. Do not publish until GitHub Actions signs the APKs and physical Android tests pass. Existing application data stays in place; never uninstall for the upgrade.
