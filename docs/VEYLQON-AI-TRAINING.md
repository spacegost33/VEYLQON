# VEYLQON AI training research — AIR 1.34.0 development

There are two distinct tracks. **Our own model** starts from randomly initialized weights; it is not Qwen or any other pretrained model. **AIR's temporary intelligence bridge** can use high-quality existing models and later fine-tune a reviewed base. Building an assistant with tool use, account permissions, current information, reliable speech and memory is separate from language-model training. A model's text cannot itself authorize device actions, send external communications, change source, spend money or approve a release.

## Track A: real from-scratch CPU research prototype

`services/veylqon-ai-training` contains a trainable miniature GPT-like decoder: learned byte-pair tokenizer (UTF-8 bytes + 64 learned merges by default, fit only on the training split), learned token and position embeddings, one pre-layernorm causal attention block, residual connections, a tanh feedforward block, final normalization, an untied vocabulary head, cross-entropy and Adam with gradient clipping. All parameter matrices are initialized from seeded random values, with zero initial biases. NumPy implements forward and analytic backward passes without importing a pretrained neural model, Torch, GPU libraries or weights. The prototype context defaults to 48 tokens and the attention block has one head. This intentionally modest architecture is suitable for learning how the training pipeline works, not for serving AIR's general questions.

The bundled corpus is authored synthetic CC0-1.0 material with explicit source and license metadata per record. It includes 40 training and 14 separate validation text-dialogue examples; see the [provenance notice](../services/veylqon-ai-training/CORPUS-NOTICE.md). Tokenizer fitting and random training batches see only the training split. The held-out split tests distinct prompts from similar task genres, not independent frontier-level capability. No actual customer data, raw private chat, audio or telemetry is collected. The validator checks required metadata, license, text bounds, unique IDs and disjoint normalized prompts. This is an artificial teaching corpus, not a production-scale corpus.

Run locally from a clean source checkout on an operator Linux computer (Python 3.12 and pinned NumPy in a private virtual environment). Termux may require a compatible packaged NumPy build and a different installation procedure; the mobile shell was not tested. Use a Linux environment if the pinned NumPy wheel is unavailable on Android. Do not put weights, credentials, environments or training datasets containing private data inside the repository.

```bash
ROOT="$PWD"   # from VEYLQON repository root
python -m venv "$HOME/.venvs/veylqon-ai-research"
source "$HOME/.venvs/veylqon-ai-research/bin/activate"
python -m pip install -r "$ROOT/services/veylqon-ai-training/requirements.txt"
cd "$ROOT/services/veylqon-ai-training"
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python -m unittest -v test_training
umask 077
RUN="$HOME/.local/share/veylqon-ai/runs/research-$(date -u +%Y%m%dT%H%M%S)"
OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 python train.py --output "$RUN" --steps 300
```

`train.py` creates a new private output directory only (refuses an existing path or checkout path). It saves `weights.npz`, `optimizer.npz`, `tokenizer.json`, `metrics.json` and `manifest.json`. The manifest records architecture, version `veylqon-ai-research-v0`, initialization, hyperparameters, dataset hash, split counts and individual SHA-256 digests. Optimization state is retained for reproducibility research; automatic resume is **not** implemented in this version. A loader verifies file digests, weight shape/dtype, tokenizer and finite numeric values without pickle. A digest detects accidental or unauthorized byte changes only if the expected manifest is itself trusted; it is not a signature. Keep artifacts and manifests in private operator storage and never load unreviewed downloaded checkpoints.

### Actual smoke-test result (CPU, development VM)

One 300-update run with default width 32, hidden size 64, context 48, batch 6, 64 fitted merges and seed 1340 learned on **30,754 parameters** and **86,400 sampled next-token targets** (not 86,400 distinct tokens). Held-out set consists of 1,002 token predictions; training corpus has 2,868 evaluated next-token targets. Full evaluated loss/accuracy, not just one sampled training batch:

| Metric | Random initialization | After 300 updates |
|---|---:|---:|
| Held-out mean NLL | 5.7772 | 3.2151 |
| Held-out perplexity | 322.85 | 24.91 |
| Held-out next-token accuracy | 0.20% | 18.76% |
| Training mean NLL | 5.7777 | 2.6869 |
| Training perplexity | 323.01 | 14.69 |

A second seeded 300-update run under the same runtime reproduced all five checkpoint files byte-for-byte. The first run’s manifest SHA-256 is `af6027a3c01adb2034800c6d33913c4bf67ad4ee6e1998dd9b117124c104e3a0`. These genuine empirical results prove loss reduction in a tiny neural training run. **They do not show correct conversations, reasoning, coding, tool calling, robust multilingual support or safe phone control.** A few dozen synthetic examples are not a substitute for broad training data; even a good next-token perplexity is not an evaluation of general reasoning. Eight independent focused tests passed: disjoint corpus and provenance validation, unicode tokenization/round-trip, deterministic merge fitting, finite-difference gradient agreement over every parameter tensor, causal masking, actual training/checkpoint reload, tampered checkpoint rejection, research API authorization/bounds, and assistant-only labeling safeguards (some tests cover several properties). No GPU or hosted model was provisioned. No checkpoint is shipped with the Android APK or patch.

### Research-only API — not production AIR

An optional loopback server exposes a narrow nonstreaming research subset of chat completions at `127.0.0.1:8082`. It requires both a separately set `VEYLQON_RESEARCH_KEY` bearer secret and `X-VEYLQON-Research: true`. It serves one fixed model version and one bounded user prompt; unsupported model names, tool calls, structured actions, excessive input/output, streaming and unapproved requests are rejected. It cannot execute commands or write external data. It never logs prompts or credentials. It rejects a prompt longer than the tiny model's context and returns the honest stop/length status. This deliberate opt-in prevents accidentally plugging the miniature model into normal AIR traffic. Do not deploy this basic stdlib research server on a public-facing host. Example with the checkpoint created above, in a private terminal:

```bash
read -rsp 'Private research key, 32+ chars: ' VEYLQON_RESEARCH_KEY; echo
export VEYLQON_RESEARCH_KEY
OPENBLAS_NUM_THREADS=1 python research_api.py --checkpoint "$RUN" --research-only
```

From another terminal, enter the same key privately and use a synthetic prompt:

```bash
read -rsp 'Private research key: ' VEYLQON_RESEARCH_KEY; echo
export VEYLQON_RESEARCH_KEY
python - <<'PYCODE'
import json, os, urllib.request
body = {"model":"veylqon-ai-research-v0","messages":[{"role":"user","content":"Hello"}],"max_tokens":12}
headers = {"Authorization":"Bearer "+os.environ["VEYLQON_RESEARCH_KEY"],
           "X-VEYLQON-Research":"true", "Content-Type":"application/json"}
request = urllib.request.Request("http://127.0.0.1:8082/v1/chat/completions", data=json.dumps(body).encode(), headers=headers)
with urllib.request.urlopen(request, timeout=15) as response:
    print(response.read().decode())
PYCODE
unset VEYLQON_RESEARCH_KEY
```

The output is experimental text and can be nonsensical. Never use it for actual device commands. Stop the server when done. `test_training.py` actually exercised the HTTP listener and a generated reply plus rejected unauthorized/unsupported requests; that is not an Android end-to-end test.

## Track B: customize a licensed pretrained bridge

For immediate use while developing our own model, choose managed inference or a dedicated inference server. Current model candidates include managed [Cloudflare Qwen 3.8 27B](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/) and faster [GLM-4.7-Flash](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/) for ordinary conversation and tools. Evaluate tool-call accuracy, Kannada/Hindi/mixed-language understanding, coding, refusal/misunderstanding rates and p95 first-visible-text latency before choosing. API integration and hosting are separate from model storage or training. The [Qwen4-35B-A3B](https://huggingface.co/Qwen/Qwen4-35B-A3B) open-weight candidate is a much larger future training/hosting option and includes additional embedding/MTP weights; do not estimate total storage or hardware only from its 35B name. It has not been fine-tuned or benchmarked by this patch.

A bounded GPU **LoRA candidate recipe** is supplied for the existing Apache-2.0 [Qwen3.5-4B base](https://huggingface.co/Qwen/Qwen3.5-4B/blob/851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a/LICENSE), separate from the from-scratch model. It reuses the curated corpus above but trains only on assistant response labels; it requires exact prefix/template agreement, a known pinned original upstream safetensors snapshot, no custom remote model code, offline model loading, and one operator-selected GPU. The current script targets text attention Q/V projection LoRA adapters and verifies all trainable weights are adapter weights. It retains the base untouched. It produces before/after validation NLL and sample outputs, candidate adapter, source weight hashes, tokenizer, license and manifest; nothing is auto-published or merged. The optional `--qlora` uses NF4 and requires compatible bitsandbytes. This is a candidate recipe; the development CPU lacked CUDA and these GPU dependencies, so only corpus validation and mock tokenizer masking tests ran, not actual Qwen fine-tuning. Do not report that an adapter exists yet.

Prepare the host only after choosing budget/compute. Indicative starting point: one compatible 24-GB CUDA GPU for short-context bf16 LoRA on 4B; try a roughly 12–16 GB GPU for short-context QLoRA only after confirming compatibility, and monitor memory. Context length, vision/base components, implementation and optimizer memory can increase requirements; these are sizing hypotheses, not guaranteed fit. The script applies explicit memory/runtime checks rather than silently falling back to CPU/cloud. More capable 27B+ or Qwen4-class models need materially more storage and GPU memory, potentially multi-GPU or a dedicated training service. Do not adapt the script by swapping an arbitrary model ID: confirm tokenizer/architecture/LoRA target support in the chosen hardware and dependency versions first. See [Qwen model docs](https://huggingface.co/docs/transformers/en/model_doc/qwen3_5) and [PEFT quantized training](https://huggingface.co/docs/peft/developer_guides/quantization).

On a **private GPU host**, after installing a compatible CUDA PyTorch build in a separate environment using its official [installation guide](https://pytorch.org/get-started/locally/):

```bash
ROOT="$PWD" # VEYLQON checkout
python -m venv "$HOME/.venvs/veylqon-ai-gpu" --system-site-packages
source "$HOME/.venvs/veylqon-ai-gpu/bin/activate"
# First ensure torch exists and recognizes the chosen CUDA GPU in this venv.
python -c 'import torch; print(torch.__version__, torch.cuda.is_available())'
python -m pip install -r "$ROOT/services/veylqon-ai-training/requirements-finetune.txt"
cd "$ROOT/services/veylqon-ai-training"
python finetune.py               # no download or model training
umask 077
# Requires substantial private disk and a network connection. This is not the existing GGUF file.
BASE=$(hf download Qwen/Qwen3.5-4B --revision 851bf6e806efd8d0a36b00ddf55e13ccb7b8cd0a)
OUT="$HOME/.local/share/veylqon-ai/runs/qwen-adapter-$(date -u +%Y%m%dT%H%M%S)"
python finetune.py --train --base "$BASE" --output "$OUT" --steps 16
```

The above candidate dependency set and actual Qwen GPU load/train must be verified on the chosen CUDA host before scaling; no GPU was used locally. If the exact template prefix, compatible dependency set or safe adapter target checks fail, investigate and fix those rather than removing the guards. Prior to any real release increase dataset diversity and size, independently evaluate both the base and candidate on a held-out set not used for training or tuning, test adversarial prompts and tool approvals, and check language correctness with native speakers. Reject any candidate that worsens factuality, unauthorized actions, robustness or latency. Store the candidate's complete provenance and manual sign-off. Never train on private user messages or raw voice recordings without specific consent and privacy review.

## Long-term owned model and Cloudflare storage

An actual large from-scratch pretraining program needs vastly more resources than this prototype. For dense transformer rough sizing, training compute is often approximated as `6 × parameters × training tokens` FLOPs; at 1B parameters and 20B tokens, that is roughly 1.2e20 FLOPs excluding many overheads. This is not a budget quote or a universal recipe for MoE/multimodal models. Scale experiments incrementally, record actual profiler/throughput, hardware memory and data cost, and decide if the language quality improves enough to justify GPU expenditure. Do not conflate the toy's 86,400 sampled targets with billions of unique curated training tokens. Production training also needs a scalable framework, resumable distributed checkpoints, dataset deduplication and decontamination, audit and safety evaluation, model cards, operator-access control and license provenance; these are separate scale-up work, not implemented by the tiny NumPy prototype.

Use a **private** Cloudflare R2 bucket only for storage of company-authorized model weights, licensed datasets, verified checkpoints, evaluation reports and immutable candidate/approved manifests. R2 does not perform GPU training or inference. Use compute through an approved managed inference or dedicated private GPU host; [Workers AI LoRA](https://developers.cloudflare.com/workers-ai/features/fine-tunes/loras/) currently supports only selected models/adapter layouts, so confirm exact compatibility rather than uploading arbitrary adapters. A practical registry convention is `models/<model-id>/<immutable-version>/...`, together with dataset/source revision, SHA256, license, tests, evaluation and the separate human review record. Keep the active deployment selection under a reviewed server/admin configuration, never an automatic training job. Store no credentials in object keys, artifacts or Git. Verify downloads against a trusted manifest and leave bucket public access disabled. See [R2 pricing](https://developers.cloudflare.com/r2/pricing/) and [Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/) before any resource provisioning.

No R2 bucket, GPU host, paid plan, trained Qwen adapter or live production model setting was created or modified by this task. Tonight's operator-led configuration must select the inference backend and budget, authorize storage access separately, run synthetic latency/quality tests, connect the reviewed backend to VEYLQON's authenticated API, then test real devices. AIR's existing offline commands and permission boundaries remain independent of inference. A trained model improves one component; it does not by itself make AIR an unrestricted or full ChatGPT-equivalent agent.
