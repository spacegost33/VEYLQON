# AIR local model host — practical open-weight model candidate

AIR's instant wake, time, motion and other existing deterministic/permission-
scoped commands do not need a large language model. Connect conversational
questions, code drafts and the bounded Agent route through a **company-owned
inference host**. Do not change any Android credentials or distribute model
weights with the APK. No model is downloaded or started by the Android app.

## Model choice (December 24, 2026)

* The recent [Qwen4-35B-A3B release](https://huggingface.co/Qwen/Qwen4-35B-A3B)
  is Apache-2.0 licensed, but the [Ollama package](https://ollama.com/library/qwen4)
  is approximately 37 GB before context/cache overhead. This is a future
  larger-host candidate, not suitable for a low-end phone.
* Start with [Qwen3.5-4B](https://huggingface.co/Qwen/Qwen3.5-4B), Apache-2.0,
  a practical open-weight model supporting reasoning, code and structured
  output. The gateway requests concise non-thinking output to limit voice
  latency; reasoning capability does not imply reliable or unrestricted actions.
  This candidate uses **text input only**, with no vision encoder/projector.
* The reproducible 4-bit GGUF from
  [llama.cpp's ggml-org conversion](https://huggingface.co/ggml-org/Qwen3.5-4B-GGUF/tree/8d43d974efc48399cb58957ad49c8b26bf5a109c)
  pins upstream Qwen revision
  `851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a`. Weight file
  `Qwen3.5-4B-Q4_K_M.gguf`: 3,032,091,584 bytes, SHA-256
  `217002fa8008ef4fc6d548353a3aebef055a96e6ff8e0e2c0953ef8254a89c14`.
  See the original [Apache license](https://huggingface.co/Qwen/Qwen3.5-4B/blob/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE).
* The pinned official
  [llama.cpp b13681 CPU x86_64 Linux release](https://github.com/ggml-org/llama.cpp/releases/tag/b13681)
  is 24,819,567 bytes compressed; SHA-256
  `1d016eb3f2836426cbc9460136f80ae291d3780bd240757db7f193b89773ed47`.
  llama.cpp is MIT-licensed. The model and runtime are not redistributed by
  this source patch. Preserve upstream licensing/attribution if redistributed.

A dedicated 8–12 GiB RAM Linux machine is a sensible initial test target for
this small CPU runtime, with context capped to 8,192 tokens and one request at
a time. Leave RAM/disk for the operating system, runtime and KV cache. This
is an estimate, not a promise; model software and CPU instruction support
vary. Start with at least 4 GB free disk for the download plus spare space.
No GPU, VPS purchase or hosted endpoint is included in this patch. A phone or
an intermittent development computer cannot be assumed to provide an
always-on service. Android local model packs and vision are separate work.

## Actual development-host evidence (not deployment)

The Qwen3.5-4B weight file and b13681 CPU runtime were downloaded once and
verified against the pinned hashes. On a development VM with 9.7 GiB RAM,
no GPU and shared CPU workload, the runner bound to private loopback and
completed an authenticated synthetic structured JSON request
(`{"status":"ok"}`, 23.65 s, stop finish). The authenticated AIR gateway
also completed two tiny streamed replies (`OK`) with explicit DONE:
first visible text 16.00 s / 11.57 s, total 19.08 s / 13.27 s. A slightly
longer sky question had first visible text after 20.72 s and was genuinely
interrupted at 30.09 s (partial text, no DONE). Full ordinary AIR streaming
with its normal prompt timed out at 8.03 s. Cold runner readiness was
observed after roughly 16 to 30 seconds.

The optional Qwen3.5-0.8B model was also downloaded and verified.
Its runner was ready after roughly 8 seconds. Real authenticated minimal
gateway reply first visible text/complete: 1.49 s / 5.30 s (the model
replied with a greeting rather than following the requested literal
"OK"). The **actual ordinary AIR route** completed its two synthetic
quick-answer tests with first visible text/total 2.94 s / 11.40 s and
4.61 s / 21.51 s, respectively. It explained blue-sky scattering correctly
but used misleading wording about chemical reactions in a solar-panel
answer. This is transport and latency evidence only, not accuracy or
coding validation. The second request was close to the 22-second limit.
No actual speech timing or production-host connection was measured.
A separate real AIR 1.33.5 model-workflow draft probe with the 0.8B
runner and an explicit synthetic timer goal safely returned HTTP 502
after 30.11 seconds; no plan was accepted and no action ran.
The schema/approval flow passes mock-provider integration tests, but
model-driven planning needs a stronger host and real quality validation.

This proves the local model and authenticated transport can work, **not
that a low-end CPU meets AIR's latency budgets**. No deadline was relaxed.
For satisfactory hosted voice interactions, compare smaller weights or use
a faster dedicated inference host (ideally suitable GPU acceleration), test
again, and retain instant deterministic/local acknowledgement. Do not treat
measured transport-only results as a real phone or public deployment test.

## Option A — reproducible local llama.cpp host

On a **private operator-owned Linux x86_64 machine**, with Node 22.16+
(less than 25), curl, GNU core utilities and the checked-out VEYLQON source:

```sh
cd /path/to/VEYLQON
bash services/air-model/setup-local-llamacpp.sh
```

The setup downloads one pinned GGUF, its original license and the official CPU runtime into
`$HOME/.local/share/veylqon-air/model-host` (override by passing a private
absolute directory). It checks exact sizes and SHA-256 hashes before use,
supports resumable downloads, will not overwrite mismatching existing files,
and refuses storage inside the checkout. It starts no service. A download
may take considerable time; use a suitable network and private disk.

Create a **separate local runner API key**, outside the repo; keep permissions
private. This key must differ from the gateway-to-Worker secret below.

```bash
export AIR_HOME="$HOME/.local/share/veylqon-air/model-host"
umask 077
if [ ! -e "$AIR_HOME/llama.key" ]; then
  node -e 'console.log(require("node:crypto").randomBytes(32).toString("hex"))' > "$AIR_HOME/llama.key"
fi
chmod 600 "$AIR_HOME/llama.key"
```

Terminal 1 (private loopback runner only):

```bash
export AIR_HOME="$HOME/.local/share/veylqon-air/model-host"
export LD_LIBRARY_PATH="$AIR_HOME/llama-b13681${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
"$AIR_HOME/llama-b13681/llama-server" \
  --model "$AIR_HOME/Qwen3.5-4B-Q4_K_M.gguf" \
  --alias qwen3.5-4b-q4 --host 127.0.0.1 --port 8081 \
  --threads 4 --threads-batch 4 --n-gpu-layers 0 --ctx-size 8192 --parallel 1 \
  --jinja --reasoning-format deepseek --no-ui --no-slots \
  --no-cache-prompt --no-cache-idle-slots --log-disable \
  --api-key-file "$AIR_HOME/llama.key"
```

The pinned runner must accept all of these flags. Do not enable tunnel,
router/download, disk-cache, unrestricted local media, prompt-log or public
listener options. If a different runtime does not support these controls,
do not strip them to get the command working. Use the pinned compatible
runtime or review the changed runtime's security settings first. Keep this
dedicated host patched and retest the operator-installed runtime before
upgrading it. Use loopback only; ensure neither port is forwarded by a router.

Terminal 2 (authenticated AIR gateway):

```bash
cd /path/to/VEYLQON
export AIR_HOME="$HOME/.local/share/veylqon-air/model-host"
export VEYLQON_AIR_LOCAL_BACKEND=llamacpp
export VEYLQON_AIR_MODEL=qwen3.5-4b-q4
unset VEYLQON_AIR_AGENT_MODEL
export VEYLQON_AIR_LLAMA_API_KEY="$(cat "$AIR_HOME/llama.key")"
read -rsp 'Separate strong AIR gateway key (32+ chars): ' VEYLQON_AIR_API_KEY; echo
export VEYLQON_AIR_API_KEY
PORT=8788 node services/air-model/server.mjs
```

Use a private secret manager for the persistent service configuration. Do not
pass keys in command-line arguments, save them in Git, reuse the same key for
both layers, or send keys in chat. Do not log prompts. The llama.cpp driver
takes only one installed model name; adding other model selections requires
a reviewed operator configuration. Requests cannot select a new backend or
destination. The upstream runner is fixed at
`http://127.0.0.1:8081/v1/chat/completions`, authenticated separately, and
never accepts client-selected URLs, files, tools or inference settings. Normal
answer streaming and structured JSON use bounded generation; any incomplete,
malformed or oversized reply fails rather than inventing success. Parsed
reasoning fields and raw known reasoning markers are not spoken. This does
not guarantee the model will obey every instruction or be factually correct.

## Smoke test before connecting AIR

Open a third terminal in the same source checkout, enter the gateway key
privately, then run the included synthetic prompt smoke test:

```bash
read -rsp 'Gateway key: ' VEYLQON_AIR_API_KEY; echo
export VEYLQON_AIR_API_KEY VEYLQON_AIR_MODEL=qwen3.5-4b-q4
node services/air-model/smoke-local-model.mjs
```

It checks actual authenticated streaming, first **visible response text**
latency, complete answer, and structured JSON. It deliberately uses only
synthetic prompts. First-text timing includes local HTTP and model processing
on the host, but excludes Android speech, network, microphone and TTS. The
model server should be running first; measured cold/warm behavior depends on
the hardware and whether weights are already loaded. Timeout or refusal is
not evidence that the model is ready. Verify the actual AIR device and user
permissions before release. The existing API/Android deadlines remain; do
not claim a particular speed or strong reasoning accuracy on every device.

## Optional smaller quick-answer baseline

For CPU-only testing, the same driver can run one smaller pinned model
instead: [Qwen3.5-0.8B Q4_0](https://huggingface.co/ggml-org/Qwen3.5-0.8B-GGUF/tree/1c0b5292de5ccd62235595d1557c0d70d46c3d9d),
Apache-2.0, quantized from upstream Qwen revision
`2fc06364715b967f1860aea9cf38778875588b17`. Weight file
`Qwen3.5-0.8B-Q4_0.gguf`: 563,036,064 bytes, SHA-256
`57d1997790d1744fba5b40a7317df71ea5e2acee28c47e78f0cce39c0703f8cf`.
It is a quick-answer/transport baseline, **not** a replacement for a
larger reasoning/coding model.

Run `bash services/air-model/setup-local-llamacpp.sh --small` to install
only that model and reuse the pinned runtime. Stop the 4B runner and
gateway before switching. In the command above replace the model path with
`$AIR_HOME/Qwen3.5-0.8B-Q4_0.gguf` and alias with
`qwen3.5-0.8b-q4`; set `VEYLQON_AIR_MODEL=qwen3.5-0.8b-q4` in both
gateway and test terminal. Keep all loopback and privacy flags, deadlines
and the same private key separation. Run
`node services/air-model/smoke-local-model.mjs --quick-only` to check
ordinary conversation; it deliberately skips the code-draft stage. Testing
success would not establish general reasoning or coding accuracy. Only one
runner may bind the fixed private port at a time.

## Option B — existing Ollama host

The gateway defaults to its existing Ollama driver if
`VEYLQON_AIR_LOCAL_BACKEND` is unset. On a compatible always-on host, use
the official Ollama runtime in local-only mode, bind it to `127.0.0.1:11434`,
and install the [official 4-bit Ollama tag](https://ollama.com/library/qwen3.5:4b-q4_K_M):

```bash
ollama pull qwen3.5:4b-q4_K_M
export VEYLQON_AIR_MODEL=qwen3.5:4b-q4_K_M
unset VEYLQON_AIR_AGENT_MODEL VEYLQON_AIR_LLAMA_API_KEY
export VEYLQON_AIR_LOCAL_BACKEND=ollama
# Set the existing separate gateway secret privately.
PORT=8788 node services/air-model/server.mjs
```

The Ollama tag is a mutable runtime catalog tag, not the GGUF hash above.
Verify the installed model manifest and record exact digest if pinning an
Ollama deployment. Use the checksum-pinned option A for repeatability. The
same smoke test accepts the operator-selected model name. Ollama's vision
support is not enabled by AIR's text-only gateway.

## Connect the hosted service to deployed AIR — only after operator readiness

1. Keep both inference runner and gateway loopback-only. Provide a genuinely
   stable **HTTPS** endpoint for the authenticated gateway at 127.0.0.1:8788,
   not the model runner. This needs a reliable host plus a reviewed TLS
   reverse proxy/tunnel and access controls. Never expose a raw llama.cpp or
   Ollama server or temporary unsigned endpoint to users. No public production
   endpoint was provisioned by this patch.
2. On the intended VEYLQON Worker environment set the existing variables
   `VEYLQON_AIR_MODEL_ORIGIN` (exact HTTPS origin), `VEYLQON_AIR_MODEL`
   (same alias), and secret `VEYLQON_AIR_API_KEY` (same gateway key). Omit
   advanced model variable on both ends for single-model llama.cpp. Keep the
   internal runner key local to the host. It must never be embedded in Worker
   config, APK, client request, Git or production logs.
3. Test on the intended account/environment with explicit cloud/Agent
   permissions. Ordinary unconfigured AIR stays local and will report hosted
   model unavailable. Follow the real-device and timeout checklist in
   [AIR Agent](VEYLQON-AIR-AGENT.md). Device wake behavior, general answer
   accuracy, voice latency and optional owner speaker research remain distinct
   acceptance tests. Model output cannot unlock, execute arbitrary phone
   actions or rewrite AIR's code. A company code draft is always reviewed
   and released under existing signing/approval controls.

This setup does not select, pay for or keep any external hosting service active.
