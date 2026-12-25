# Private Python AIR hosted engine

This is an optional Python orchestration service, **not a deployed model**. Android continues to use the existing authenticated VEYLQON API and offline fallbacks. The API retains login, account/email checks, rate limits, consent, and the finite action schema. The Python Worker receives only the approved current text, language, bounded history and (when separately authorized) selected code draft/source. It receives no session tokens, user IDs, account lists, Android permissions, or access to the VEYLQON database.

- /answer: GLM-4.7-Flash via Workers AI, genuine SSE streamed back through the API's existing content-only and cancellation checks.
- /agent: Qwen3.8-27B via Workers AI and a bounded Python tool loop (only arithmetic and unit conversions, at most 2 tool steps and 3 inference calls). Draft code is never executed by this service.
- /plan: Qwen3.8-27B, exact validated proposal or clarification. No actions execute in Python; the existing API independently validates the result and Android must independently review the draft.
- Local deterministic actions, wake, and speech remain on Android. Python is the optional cloud reasoning layer. Native Android APIs remain required for phone controls. Existing approved isolated execution service remains distinct.
- No provider response or model-generated prompt is given unrestricted tool execution, network, filesystem, or deployment privileges.

## Test (no credentials or provider charges)

From the repository root:
```sh
PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s services/air-python -p 'test_*.py'
node --import ./tests/test-env.mjs --test tests/air-python-binding.test.mjs
```
The latter invokes the real Python orchestration core as a local process for the actual API route handlers with scripted model results. The runtime SDK is substituted in the Python Worker entrypoint unit tests. These are deterministic integration checks, not a live Cloudflare deployment, model-quality benchmark, phone test or billing guarantee.

## Enable later (owner-controlled, not required for APK builds)

Confirm the account model availability, quotas, pricing and Python Worker support first. A Python Worker does not host 27B weights in its memory; inference is served by Cloudflare Workers AI. Neither the model weights nor a training job are uploaded. GPU hosting/custom checkpoints and model training are separate infrastructure decisions.

1. On a supported workstation with uv, Node and a Cloudflare deployment login, open `services/air-python`. Run `uv run pywrangler dev` to validate runtime compatibility locally first. Do not expose any private endpoint or use real user data during testing.
2. Review the config: Worker name `veylqon-air-python`; **workers.dev, previews and public routes must remain off**. The account must support private service bindings. If selecting this implementation after verification, run `uv run pywrangler deploy` from this directory.
3. Add secrets in the Python Worker dashboard (or `uv run pywrangler secret put NAME`): `VEYLQON_AIR_CF_ACCOUNT_ID`, `VEYLQON_AIR_CF_TOKEN` (a narrowly scoped Workers AI token), and `VEYLQON_AIR_PYTHON_SECRET` (fresh 64-character lowercase hexadecimal value, same secret in the API Worker; generate securely, never commit).
4. Preserve the API Worker's existing managed Workers AI config for other endpoint compatibility. Add the same internal secret to **veylqon-api** and keep backend `VEYLQON_AIR_BACKEND=cloudflare`. Configure request caps using existing `VEYLQON_AIR_CF_DAILY_REQUESTS` and `VEYLQON_AIR_CF_USER_DAILY_REQUESTS`. They cap authenticated AIR request counts, not individual inference steps (one agent request can contain up to three calls). Use Cloudflare's billing limits independently.
5. Only once the private Python service exists, set GitHub Actions repository variable `VEYLQON_AIR_PYTHON_BINDING_ENABLED=true`. The production deployment workflow adds a service binding named `AIR_PYTHON` to `veylqon-air-python`. Run the normal production workflow once that change is explicitly approved; the deploy config otherwise remains unchanged.
6. Select the engine by setting API Worker variable `VEYLQON_AIR_AGENT_ENGINE=python`. This opt-in requires the internal secret, binding and Cloudflare backend. If any is missing it fails closed, without silently making a second external request. With this variable unset, the original JS provider routes work as before. To roll back, unset the engine variable, leaving the original managed provider config intact. No database migration is required.
7. Sign in using a test account; test a plain question (stream), advanced arithmetic/coding request, and an explicit workflow draft. Check that an unauthorized request receives 401, quota exhaustion receives 429, unsupported tool results are rejected and model errors trigger the Android offline fallback rather than pretending a device action occurred. Measure first spoken output on a real phone before rollout.

References: [Python Workers and pywrangler](https://developers.cloudflare.com/workers/languages/python/), [package setup](https://developers.cloudflare.com/workers/languages/python/packages/), [private service bindings](https://developers.cloudflare.com/workers/runtime-apis/bindings/service-bindings/http/), [Workers AI REST API](https://developers.cloudflare.com/workers-ai/get-started/rest-api/).

No deployment, secrets, provider requests or paid changes were performed as part of this patch. Cloudflare runtime packaging and provider model response compatibility need the above deployment rehearsal and the real authenticated test before enabling Python in production.

### Termux-friendly GitHub Actions preparation (1.36.1)

Once the combined source candidate is pushed, use the workflow **VEYLQON AIR Private Python Engine**. First dispatch the default dry run:

```sh
gh workflow run veylqon-air-python.yml --ref main
```

No credentials are used for the dry-run build. After the dry run succeeds, and only when ready to create the private Worker using existing deployment credentials:

```sh
gh workflow run veylqon-air-python.yml --ref main -f deploy_private=true
```

This does not configure secrets, enable the service binding, or select the Python engine in production. Follow the separate dashboard steps above. The workflow has not yet executed on a GitHub runner.

### Hosted inference troubleshooting (1.37.1 cloud-only hotfix)

The conversational GLM model requests its supported `chat_template_kwargs.enable_thinking=false`; the advanced Qwen model keeps low reasoning and the validated bounded tool loop. No token, prompt, intermediate reasoning, or provider response is logged. A private authenticated `/probe` checks the live Python Worker configuration and shared-secret match without issuing any inference request. The existing authenticated `/api/ai/air-agent/status` now returns `configured:true` only if that probe succeeds when Python is selected. This is **not** a model-inference quality or availability guarantee.

Keep `VEYLQON_AIR_AGENT_ENGINE` unset while deploying the backend and Python fix; the direct JS gateway remains available and both model IDs are unchanged. After both deployments succeed, test the fast and advanced routes. Set the engine to `python` and test again; if the actual probe fails or model calls fail, unset the engine to restore the direct gateway. Use the private Python Worker's real-time logs to find `AIR_PY auth_denied`, `AIR_PY provider_http` (numeric status), or `AIR_PY failure` (fixed stage/category). A 404 probe may indicate a mismatched shared secret, missing deployment, or incorrect route; check the matching two Worker secrets and the binding without sharing values. A successful probe only validates configuration format and secret match, not provider authentication. Keep Cloudflare plan Free and the trial quotas unchanged until measured usage is known. This update changes no Android source, storage, user data, package identity or signing.
