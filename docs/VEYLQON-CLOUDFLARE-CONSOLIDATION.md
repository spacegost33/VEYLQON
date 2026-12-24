# Cloudflare consolidation and VEYLQON AI

Status: architecture assessment and empty-schema rehearsal only. Production still
uses the existing Neon PostgreSQL database through Hyperdrive. No changes to live
databases, billing, credentials, R2 or model activation are performed here.

## Recommended architecture
- Pages: existing VEYLQON website and marketplace.
- Workers: existing authenticated API, strict tool contracts, streaming gateway.
- Workers AI: managed GPU inference first, with account Free-plan confirmation and
  limited requests. Existing instructions in VEYLQON-AIR-CLOUD-MODEL.md.
- Device: deterministic local commands, offline speech where Android supports it,
  and a separately verified lightweight local model when the owner opts in.
- R2: private object storage for checked model artifacts, large media and datasets;
  use private/versioned keys, not a public bucket. R2 does not execute or train models.
- D1: potential native SQL database migration, not a drop-in Postgres replacement.
  If maintaining full transaction semantics is the priority, keep Hyperdrive /
  PostgreSQL until the D1 conversion is proven. Cloudflare-billed PlanetScale
  PostgreSQL is another option but is pay-as-you-go, not a free native D1 service.

## Actual database audit (1.34.1 baseline)
The Worker imports pg, requires HYPERDRIVE and runs interactive transactions
using BEGIN/COMMIT/ROLLBACK. There are dozens of transaction callbacks across
authentication, records, messaging, shop, club/activity/social, notifications,
and other products. Some use FOR UPDATE and read-then-write business logic.
The production rate limiter uses Postgres schema nova_edge, timestamp/interval
syntax and atomic upsert. The Worker readiness check and scheduled jobs are
also explicitly PostgreSQL-specific. Replacing the connection string or
removing these transactions is not a safe migration.

D1 uses SQLite and supplies atomic batch operations, but its binding rejects
manual SQL transaction controls. See [SQL statements](https://developers.cloudflare.com/d1/sql-api/sql-statements/)
and [D1 batch](https://developers.cloudflare.com/d1/worker-api/d1-database/).
Re-express each transaction as an atomic conditional statement or an atomic
batch with constraints, test races/rollbacks, and keep the auth isolation and
rate limits. D1 Free per-database limit is 500 MB; aggregate free storage
5 GB, 5M rows read/day and 100k rows written/day. The individual row/string/BLOB
limit is 2 MB; database file/media content needs explicit sizing and eventual
R2 separation. See [limits](https://developers.cloudflare.com/d1/platform/limits/)
and [pricing](https://developers.cloudflare.com/d1/platform/pricing/).

A fresh schema rehearsal ran locally:
```sh
env -u DATABASE_URL NODE_ENV=test node scripts/rehearse-cloudflare-d1-schema.mjs > veylqon-d1-rehearsal.sql
```
It starts an in-memory SQLite database, initializes all existing product schemas,
generates empty CREATE statements and verifies them in another fresh in-memory
database with foreign keys enabled. Baseline result: 88 tables including the
proposed D1-compatible rate limit table. It never connects to production,
exports data, activates D1, or changes a cloud resource. **Do not deploy this
SQL as the live migration.** A correct D1 runtime and all transaction changes
are still required.

Cutover gates:
1. Build D1-only staging Worker and provision an isolated empty D1 database
   after owner confirms plan/cost. No existing binding changed.
2. Convert transaction paths and readiness/limiter/cron logic; test against real
   local D1 runtime and isolated staging.
3. Verify account login/OTP, session invalidation, privacy, permissions,
   workout revisions and deduplication, Shop seller/order transactions,
   marketplace downloads, notifications, and cross-account rejection.
4. Confirm production data counts and retention with the owner, transfer only
   authorized records if needed, verify checksums, and pause writes during
   actual cutover. Do not assume that no users means no data to preserve.
5. Switch only once acceptance tests pass. Preserve rollback to the old
   PostgreSQL binding until new production operation is verified.

## Model hosting and training are separate

Workers AI provides a curated inference catalog and a shared 10,000 Neurons/day
free allowance. Some heavy models are paid-plan-only; free access to any specific
model is not guaranteed, and provider capacity or quota can cause errors.
Use the fast everyday and stronger complex-agent pair already implemented,
verify the plan in the dashboard and run controlled latency tests first.
[Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)
and [paid model restrictions](https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/).

The owner's desired approximately 37 GB model may be stored in R2 with explicit
billing approval (only 10 GB-month Standard included free across the account;
[pricing](https://developers.cloudflare.com/r2/pricing/)). It is not sufficient
to upload weights: the exact revision, license, quantization, GPU VRAM, serving
runtime, prompt format and held-out model performance must be checked.
For genuinely VEYLQON-owned adaptation, train a separately versioned LoRA on
curated examples, evaluate against untouched cases, and choose deployment.
Workers AI [LoRA adapters](https://developers.cloudflare.com/workers-ai/features/fine-tunes/loras/)
support a limited catalog, compatible unquantized bases and small adapters; they
do not accept arbitrary merged 37 GB model weights as a free model endpoint.
A custom model requires separate approved hosting/GPU service or a supported
adapter deployment. No claim of completed fine-tuning or training on user data.

Company code changes are proposed, reviewed, tested and exported via the
company-only workflow; installing a model or accepting a patch never grants
production deployment or self-modification authority.
