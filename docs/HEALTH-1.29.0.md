# NOVA Health 1.29.0 — optional offline Coach
Release candidate: health-android-v1.29.0 / NOVA-Health-1.29.0.apk / Android version code 40.

## Scope
- Builds on 1.28.0's cloud AI Coach, plans, calendar and server-managed chat history; no server configuration or API-key changes.
- AI Coach > Offline AI & model packs; or cloud chat > Switch to Offline Coach. Choose Lite (Qwen2.5 0.5B Instruct, ~491 MB, recommended ≥3 GB RAM) or Standard (Qwen2.5 1.5B Instruct, ~1.12 GB, recommended ≥6 GB RAM). Both Q4_K_M GGUF, Apache 2.0 model weights. Runtime: llama.rn 0.13.0, MIT.
- Files download directly from the public Qwen Hugging Face repository on explicit consent; no weights in the APK. Uses temporary files, SHA-256 verified against upstream file metadata using streamed Kotlin hashing, and same-directory rename. No arbitrary URL or user-imported models. Interrupted downloads restart, rather than resume; abandoned partial files are removed on entering the model manager.
- Local history in app-private SQLite, per account, maximum 50 conversations / latest 100 turns per conversation. Sign-out or rejected session removes local history; models remain installed. Native Android backup disabled as in earlier release. Local chat is not synchronized and does not use server AI.
- CPU inference, bounded context and output, optional only-seven-day training totals, releases the model context after each response, one operation at a time, cancellation and background/unmount cleanup. Memory checks are recommendations, not guarantees.
- Experimental general fitness chat only; prompt and simple keyword guardrails are not clinical safety certification. No autonomous training-plan changes, no diagnosis, medication or weight-loss advice. Persistent cloud coach remains separate.
- Android build targets arm64-v8a only in this candidate. Existing 32-bit-only phones cannot upgrade; do not promote this as a universal release. iOS and x86 emulators are not tested/supported by this candidate. No custom training or fine-tuned weights yet. Inference is free of per-request AI API fees; downloads use the user's connection and inference uses phone RAM, storage, CPU, and battery. Model quality/speed can vary substantially.

## Manual release gate
1. Run GitHub Actions > NOVA Health Android APK > Run workflow. Confirm native artifact check, mobile test suite, Expo prebuild and signed APK finish.
2. Install as an upgrade on an ARM64 device; verify sign-in, feed, workout recording and cloud Coach history/plans still work. Verify low-memory/storage states.
3. Navigate to AI Coach > Offline AI & model packs. Download Lite over Wi-Fi; test cancel/retry; verify package progress and installed state, navigate away/reopen.
4. Open Lite chat and send a simple general fitness question. Turn on airplane mode and ask a new question; confirm reply without internet. Reopen history after app restart; create/delete conversations. Test sign-out and another account to confirm history isolation. Test memory and battery impact.
5. Test Standard on a suitable phone if supported. If any checks fail, do not release; retain the previous APK as the public release. Only publish the exact tag and APK name after these gates pass.
6. Model license / sources: https://huggingface.co/Qwen/Qwen2.5-0.5B-Instruct-GGUF and https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF; engine https://github.com/mybigday/llama.rn.
