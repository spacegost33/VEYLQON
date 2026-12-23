# VEYLQON AIR model layers — beta

## What works without a new server

The bundled **AIR-Intent-2** is our supervised multilingual command model. Its 525 hand-authored synthetic examples (524 unique) cover 13 supported commands and a rejecting class, in English, Kannada, Hindi and transliteration/mixed text. The deterministic trainer `node scripts/train-air-intent.mjs` produces Unicode word/character feature weights and 56 language/action centroids. A shared multilingual explicit-action and target guard rejects negation, future/conditional requests, conflicting phases, unsupported workout/media targets, unrelated navigation and mismatched local/hosted model suggestions. It supplies deterministic evidence for clearly recognized commands and checks learned similarity/margin when appropriate. Semantic-only results have no fabricated numeric confidence. All inferred actions still need user confirmation and the recorder permission gate. It is not a general-purpose LLM and these figures are training counts, not a real-world accuracy claim.

The Android app runs this model locally without internet, keys, or downloading a model; Android recognition itself may need connectivity unless local speech recognition is installed. Existing optional Offline Coach GGUF packs are also used for richer local questions when installed and when RAM permits. Those packs are open-weight Qwen models, not models trained from scratch by VEYLQON. Model weights are downloaded only with user approval and verified by checksum. Model output is a suggestion; the app's permission gates, confirmation UI and actual recorder control state remain authoritative.

The same AIR-Intent-2 is bundled in the authenticated Cloudflare Worker route `POST /api/ai/air-intent` on beta; no new cloud compute or model account is required. The request still needs consent and authorization. Without a larger model configured, uncertain/general questions produce a clear limitation/clarification. It does not silently call Gemini. Existing separate, non-AIR AI workspace integrations remain unchanged.

## Accuracy evaluation (text only, not physical-device speech accuracy)

The fixed initial 254-utterance synthetic challenge measured actual exact/time/model routing in beta 541674f: 95/177 supported requests correct, 6 wrong action matches, and 10/77 unsupported requests incorrectly accepted. We authored it independently of training, then used it to improve the guard; it is now a regression set, not an untouched holdout.

A subsequent 111-utterance check initially returned 62/68 supported requests correctly, 2 wrong matches and 3/43 unsupported false accepts. A further 62-utterance check initially returned 33/34 correct, no wrong matches and 1/28 unsupported false accept. These uncovered residual phase/ownership/future wording problems and are now regression fixtures. After those corrections all 279 supported and 148 unsupported utterances in the three regression sets behaved as intended.

A separate, fresh 30-utterance synthetic spot-check authored after the last guard correction returned 14/14 correct supported requests, 0 wrong actions and 0/16 unsupported false accepts. It was not used for model training or tuning. Total regression and fresh spot-check phrases do not exactly overlap the training corpus. These small authored tests are not an accuracy claim for arbitrary user speech or accents; a real device multilingual ASR and action/permission test remains essential.

The app can also respond locally to greetings, identity/capability questions, gratitude, and exact current clock/date questions. It does not claim to know live weather, account data or arbitrary facts without a suitable model or tool.

## General reasoning model on your own hardware (optional)

A general-purpose model can run behind a first-party gateway on a computer or VPS with enough RAM, disk, and inference speed. This is self-hosted open-weight inference, not newly trained proprietary foundation weights. The optional gateway does not need an AI provider API key or transmit prompts to Gemini. It does require an always-on accessible host; free Cloudflare Workers cannot run a 1.5B model directly. Test a model on your actual hardware first; latency, architecture, memory, and multilingual quality are not guaranteed. No paid service is enabled by this patch.

1. Install [Ollama](https://docs.ollama.com/) on the chosen inference host. Keep it on loopback, disable Ollama cloud features, and install a local model, e.g. `qwen2.5:1.5b` (not a cloud model). Configure `OLLAMA_NO_CLOUD=1` for the local service before starting it. Run `ollama pull qwen2.5:1.5b`.
2. Clone the tested beta repository on that same host. In a shell (do not share secrets), configure:
   ~~~sh
   export VEYLQON_AIR_MODEL=qwen2.5:1.5b
   read -rsp 'Set a strong AIR gateway secret (32+ characters): ' VEYLQON_AIR_API_KEY; echo
   export VEYLQON_AIR_API_KEY
   node services/air-model/server.mjs
   ~~~
   The gateway listens on 127.0.0.1:8788. It validates bearer authentication, model, bounded input, concurrent inference and timeout. It forwards only to local Ollama. It does not log conversation contents. Never expose port 11434 directly.
3. Set up a stable HTTPS reverse proxy/tunnel for port 8788 only, e.g. a dedicated hostname via an existing domain and [Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/). Do not rely on temporary public tunnel addresses for production. A permanent custom hostname and reliable host may require infrastructure beyond your present free services. Keep access to the raw model port private. The gateway bearer secures its only route.
4. Test the authenticated gateway through that public HTTPS hostname:
   ~~~sh
   read -rp 'Gateway HTTPS origin: ' AIR_URL
   curl --fail -sS "$AIR_URL/v1/chat/completions" -H "Authorization: Bearer $VEYLQON_AIR_API_KEY" -H 'Content-Type: application/json' --data '{"model":"qwen2.5:1.5b","messages":[{"role":"system","content":"Answer briefly."},{"role":"user","content":"Say hello."}],"max_tokens":64}'
   unset AIR_URL
   ~~~
   Confirm an actual text reply, and verify that requests without bearer auth fail. Never paste secret values or headers into chat.
5. In **Cloudflare Workers & Pages → veylqon-beta-api → Settings → Variables and Secrets** configure only beta:
   - Text `VEYLQON_AIR_MODEL_ORIGIN`: exact HTTPS gateway origin (no path/query).
   - Text `VEYLQON_AIR_MODEL`: exact local model name used above.
   - Secret `VEYLQON_AIR_API_KEY`: same gateway secret, masked.
   These must not use NOVA or production variables. The provider is `veylqon`; discovery shows `chatAvailable:true` only when all configuration values are structurally valid. Confirm actual runtime connectivity and replies separately.
6. Verify AIR commands and ordinary questions in English/Kannada/Hindi/mixed input, wrong commands and negatives, denial/revocation, network failures, and coach messages. Test beta APK on actual ARM64 device. Test consent and confirm candidate actions. No online LLM request occurs without user authorization.

To disconnect generative inference, remove the three beta settings. The bundled AIR-Intent-2 stays available on device and server. Do not switch main until device and privacy tests pass.
