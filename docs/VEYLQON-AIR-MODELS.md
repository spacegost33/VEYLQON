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

## v1.33: quick spoken replies and first-party streaming

AIR first answers greetings, identity and gratitude locally, using a respectful
style (English: “Hello, sir”). Wake acknowledgement is short (“Yes, sir”) and
requires no network inference. The display keeps the exact spelling VEYLQON;
the `airSpeechText()` speech-only helper maps it to “Vayl-kon”. Male voice is
selected separately by Android TTS; this language model cannot produce voice
and can't guarantee the voice inventory installed on each phone.

The standalone and Health clients may use the shared portable
`apps/health-mobile/src/air-stream.mjs` helper after local command routing has
declined a question and the user has explicitly allowed sending its text:
`streamAirAnswer({fetcher, origin, token, text, language, signal, onStart,
onDelta, onSentence})`. Pass a streaming-capable Expo fetcher on Android. Receive
a complete sentence as soon as it is available, queue it for speech in order,
and cancel that queue on sign-out, dismissal or microphone interruption. This
is distinct from the guarded intent parser: model-generated text is **never**
an action. Never speak an unverified device-action success.

API: authenticated, verified account, same rate limits as existing AIR routes,
`POST /api/ai/air-answer-stream`, request JSON
`{"provider":"veylqon","consent":true,"language":"auto","text":"Why is the sky blue?"}`.
Language can be en/kn/hi/auto. By default only the current question is sent. In 1.33.3, explicit contextual-model consent permits up to three completed hosted model turns in `history` with `historyConsent:true`. A Health client sets `scope:health`. Do not automatically send raw audio, screen content, account records, local-model turns or executed commands. Response is
`application/x-ndjson`: one start event (language); one or more delta events
(text); then done, or a generic error frame. Unknown event shapes, oversize
responses and interrupted streams fail closed. A missing service returns 503
before streaming; permissioned local answers still work without that service.
Device-time/date and recognized commands stay in their guarded local paths.
The server sends no raw model thinking or instructions to the client.

The first-party gateway now accepts `stream:true` for text-only requests and
translates Ollama's local NDJSON stream to the OpenAI-compatible SSE protocol.
Structured intent requests remain non-streaming. All existing HTTPS origin,
bearer secret, fixed model and concurrency gates remain. A general reply is
bounded to 256 generated tokens and 1,800 text characters. The server aborts if
no content arrives within 8 seconds, or if the turn runs longer than 22 seconds.
A model keeps warm for five minutes after a request. On cold or slow CPU-only
hardware AIR reports a limitation rather than waiting indefinitely. Do not
enable third-party AI fallbacks without explicit consent.

Measure on the actual target phone and host, with 20+ calls per language on
both warm and cold runs: wake-to-acknowledgement, speech recognition final result
to first reply token, first reply sentence spoken, complete reply, failures and
memory/GPS interruptions. Target sub-second local acknowledgement and a first
spoken answer within a few seconds for simple queries, not a guaranteed latency.
Keep the small deterministic command model on low-end devices; large local
language model packs remain optional and must respect device memory checks.

## Optional operator-owned personality fine-tuning

The open-weight [Qwen2.5-1.5B-Instruct model card](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct)
lists Apache-2.0 licensing. Preserve its license and attribution with derivative
weights and record the exact base revision. [PEFT LoRA documentation](https://huggingface.co/docs/peft/package_reference/lora)
describes adapter training and merging. [Ollama FAQ](https://docs.ollama.com/faq)
describes keeping a model warm and disabling cloud features. Fine-tuning changes
the response style and behavior; it does not grant Android permissions or
guarantee lower latency. A 1.5B model needs several GB of model storage and much
more memory for training. Use personally controlled, suitable training hardware;
do not buy compute or upload user conversations for this project without
permission.

The starter kit under `services/air-model/training/` contains 24 authored
synthetic multilingual personality/boundary examples and seven separate
validation examples, not account records or recorded conversations. It is a
small proof of concept, not production training data. Expand with many varied,
consented/synthetic examples and independent held-out safety, language and
quality questions. Validate now without downloads:

```sh
python3 services/air-model/training/train_lora.py --validate-only
```

If the operator has suitable hardware, create a private Python environment,
review/install a compatible PyTorch build for that device, install the optional
training requirements, and obtain the model revision SHA from its model card
Files and versions. Do not commit weights, local model output directories or
private training data. Choose a fresh output directory:

```sh
python3 -m venv .air-train-venv
source .air-train-venv/bin/activate
pip install -r services/air-model/training/requirements.txt
read -rp 'Reviewed Qwen model full revision SHA: ' REV
python services/air-model/training/train_lora.py --revision "$REV" --output air-lora-candidate --merge
unset REV
```

This optional script masks prompt tokens, trains only LoRA layers, holds out
validation examples, saves the candidate adapter and baseline/after loss, and
optionally merges into a new directory. The run has **not** been performed here:
only dataset and code validation were possible. Training dependency compatibility,
GPU memory, training runtime, evaluation quality and merged-weight import require
operator verification. A lower validation loss is not proof of safe speech.
Do a blind baseline-vs-candidate comparison on previously unseen questions,
English/Kannada/Hindi and mixed phrasing, refusals/uncertainty, and commands that
must not generate false action success.

After evaluation, convert the reviewed merged weights using an architecture-
compatible [llama.cpp GGUF converter](https://github.com/ggml-org/llama.cpp)
from a pinned reviewed revision and quantize if supported by your host. Create
an Ollama model from the GGUF path, using a local Modelfile (verify its chat
template and tokenizer with actual prompts before use):

```
FROM ./air-approved.gguf
PARAMETER temperature 0.2
```

```sh
ollama create veylqon-air-beta -f Modelfile
ollama run veylqon-air-beta "Hello, AIR"
```

After the requested direct main release has passed the local benchmark and production dry-run, explicitly configure the gateway model and the VEYLQON AIR variables to this exact name
if the result beats the baseline on quality and latency; retain the previous model
for rollback. Never redirect arbitrary prompt-selected model names. No foundation
model was trained or deployed by this patch. The free command model works
independently, with no new paid service.


## Android 1.33.3: contextual model conversations (main release candidate)

- Health first uses the fast command parser, then an installed Qwen Lite
  (491 MB) or Standard (1.12 GB) model for unanswered questions. It sends a
  brief acknowledgement before slow on-device inference. Models are optional
  and checked for available RAM, SHA-256 integrity and active app state.
- Recent local model question/answer pairs are held only in RAM and cleared
  when the voice session ends, the screen closes or the account changes.
  Text-only model output cannot execute actions. Structured model proposals
  need a permitted current request and explicit confirmation.
- Health can optionally enable **Hosted VEYLQON reasoning** from AIR
  Permissions. Standalone AIR has **Allow cloud model text** and a separate
  conversation-context switch. Only completed hosted model turns are included
  in the short history; local-model conversation, inbox drafts, and device
  actions are not included automatically.
- A hosted model is not bundled or deployed by this patch. Use the existing
  authenticated gateway setup above on your own suitable always-on host, not
  a free Pages or Worker runtime. In production set the same three
  `VEYLQON_AIR_*` values in the **veylqon-api** Worker, not beta, only
  after the gateway actually works. Keep the raw Ollama port private.
  Deploy the updated main Worker with the existing production workflow before
  using the new contextual endpoint. Model weights and API keys never belong
  in the Android APK or repository. No Gemini fallback is enabled.
- The Qwen model is a small open-weight language model, not a human brain.
  Actual answer quality, accented speech, latency and memory usage must be
  measured on the phone/model host before a public release. The local pack
  and hosted service are alternative execution paths, not a newly trained
  proprietary foundation model.
