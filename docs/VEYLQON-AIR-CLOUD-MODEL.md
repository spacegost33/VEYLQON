# AIR 1.34.0: managed online bridge and the company model

**Status:** source integration, not an active cloud deployment. The existing
private gateway remains supported. No secret, new billing setting, model
download to R2, or endpoint activation is performed by this patch.

## Practical pilot

The production API can switch to the Cloudflare Workers AI OpenAI-compatible
REST endpoint, behind the existing authenticated VEYLQON model service.
Recommended initial pair:

| Purpose | Operator-selected model | Input / output per million tokens (USD) |
| --- | --- | --- |
| Everyday short answers | `@cf/zai-org/glm-4.7-flash` | 0.0605 / 0.40 |
| Complex agent requests and drafting | `@cf/qwen/qwen3.8-27b` | 0.45 / 3.20 |

These prices and model IDs were checked 2026-12-24 against the official
[GLM page](https://developers.cloudflare.com/workers-ai/models/glm-4.7-flash/),
[Qwen page](https://developers.cloudflare.com/workers-ai/models/qwen3.8-27b/)
and [pricing table](https://developers.cloudflare.com/workers-ai/platform/pricing/).
At 1,000 input and 300 output tokens per single call, the example cost before
free allowance is roughly USD 0.00018 / 0.00141 respectively. Multi-step
calls and longer context cost more. Workers Free currently includes 10,000
Neurons/day, actual throughput depends on model and usage. No paid upgrade is
required by this code, no promise that every request fits the free allowance.
The managed route has per-user and total request caps, not a hard dollar
budget. On the free Workers plan requests beyond allocation fail; verify the
account plan and usage before enabling. Do not auto-add credits.

The ordinary speech path continues to use low-latency on-device answers
where supported. Hosted responses use the existing SSE-to-NDJSON adapter;
the model is not authorized to execute arbitrary actions; agent drafts
must pass the typed validator and exact human approval. Model reasoning
metadata is not displayed or spoken. Background voice latency and model
quality must be measured on the actual installed phone and live endpoint.

## Activation, together with the owner

1. Review [Workers AI](https://developers.cloudflare.com/workers-ai/) and
   [REST compatibility](https://developers.cloudflare.com/workers-ai/configuration/open-ai-compatibility/).
   Confirm the Cloudflare account and Free plan (or separately approve costs).
2. Create a dedicated account-scoped API token for Workers AI inference
   following the [REST guide](https://developers.cloudflare.com/workers-ai/get-started/rest-api/).
   Use only required Workers AI permissions, not the Pages/Worker deploy
   token. Keep the token out of GitHub source, Android, screenshots and chats.
3. In the existing production Worker `veylqon-api` Settings → Variables and
   Secrets, store the following. Do not copy these into client variables.
   Set `VEYLQON_AIR_BACKEND` last:
   - `VEYLQON_AIR_CF_ACCOUNT_ID`: the account's 32-character hex ID
   - `VEYLQON_AIR_CF_TOKEN`: **encrypted secret**
   - `VEYLQON_AIR_CF_MODEL`: `@cf/zai-org/glm-4.7-flash`
   - `VEYLQON_AIR_CF_AGENT_MODEL`: `@cf/qwen/qwen3.8-27b`
   - `VEYLQON_AIR_CF_DAILY_REQUESTS`: `60` (global trial)
   - `VEYLQON_AIR_CF_USER_DAILY_REQUESTS`: `15` (per-user trial)
   - `VEYLQON_AIR_BACKEND`: `cloudflare`
4. Optional `VEYLQON_AIR_RESEARCH_ENABLED=true` enables explicit public
   encyclopedia lookup. It forwards the approved exact query (not account
   data) to Wikipedia, displays up to three plain-text excerpts and source
   links, and never sends article content to the model. Not a general web
   browsing engine or current-news service.
5. Test signed-in AIR provider status, then simple conversation, code draft,
   reviewed plan, and a research request. Check rate limits, latency,
   response accuracy, and Cloudflare usage. Verify no private data is
   automatically sent. Do not publish the app before device checks.
6. Rollback: remove `VEYLQON_AIR_BACKEND` or set it to `private` to use an
   already configured private gateway. Remove secrets for the managed bridge
   if no longer needed. No silent fallback or different provider on error.
   Python execution is disabled for the managed bridge; it requires the
   previously isolated, separately enabled private service.

## Our own model: storage is different from computing

Create a private Standard R2 bucket only after reviewing pricing and the
company's retention plan. R2 stores binary artifacts/datasets/checkpoints;
it does not train or serve inference. Use versioned immutable paths and a
checksum manifest, never public bucket access. Download/verify weights on
an actual GPU inference host; use the existing private HTTPS gateway
interface. Select an approved model version in server configuration after
offline held-out evaluation and live staging tests.

[R2 pricing](https://developers.cloudflare.com/r2/pricing/) includes 10
GB-month Standard storage free, shared with other bucket usage. Standard
storage for new pay-as-you-go subscriptions changes to USD 0.0185/GB-month
from 2027-01-01. Large quantized weights can exceed that quota; verify
published exact package sizes and storage lifetime first. Do not upload
weights merely because a large model exists.

The [Qwen4-35B-A3B model card](https://huggingface.co/Qwen/Qwen4-35B-A3B)
describes ~35B main plus embedding and MTP parameters. It is an open-weight
candidate for later fine-tuning using curated task examples (not a model
we trained from scratch). Verify license and serving framework compatibility
before choosing GPU resources. See VEYLQON-AI-TRAINING.md for independent
from-scratch research and the separate adaptation recipe. No private AIR
conversations are automatically added to a dataset. There is no automatic
self-modification or deployment.
