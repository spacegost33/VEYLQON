# VEYLQON AIR Company Dev (owner-only development tool)

Company Dev is a separate **local development CLI**, not part of AIR's public
APK, account API, model gateway, worker, or website. It is an original
implementation. Ordinary AIR users can still request code drafts in the
personal assistant, but have no access to this developer workflow. No voice
command, account claim, model response or app session can alter the company
repository through the public service.

## What works in this candidate

* A natural-language feature request and a separately selected set of existing
  AIR source files are sent to a configured company-controlled local model.
* The model returns strictly bounded, complete text replacements as JSON. It
  cannot choose tools or invoke a command. The CLI generates the canonical
  unified Git patch itself, checks the patch in a second temporary checkout,
  compares the resulting file bytes against the proposal, and shows the
  complete diff. Malformed, partial, oversized, duplicate, unselected,
  binary/control-character and no-change outputs are rejected.
* Authentication uses the owner-operated local GitHub CLI. Every operation
  except help/scope queries the authenticated GitHub login, the original
  repository's owner and admin permission, and the current main commit with
  read-only GitHub API calls. The initial company owner is the fixed
  `spacegost33` login; the exact repository is `spacegost33/VEYLQON`. The
  checkout must have that origin, be clean on main, and exactly match current
  remote main. No customer account, admin flag from the model, or ordinary
  VEYLQON account can satisfy this check. This is a local OS/owner trust
  boundary, not a privilege sandbox against someone who already controls the
  owner's machine, account, GitHub token, or the CLI itself.
* The exact proposal SHA-256 covers its request, model, owner, repository,
  base commit, inference runtime, chosen files, replacements, summary, and diff hash. The bundle
  and diff are saved in owner-only local files outside the checkout, and
  reconstructed and checked again on review, test and export. If remote main
  advances or the bundle changes, the proposal is stale and must be recreated.
* After review and explicit approval using the **full digest**, fixed syntax
  checks and existing regression tests run on a new isolated snapshot. The
  trusted test inputs come from the base commit, not the model. Test execution
  is only available on the dedicated Linux configuration below. A successful
  test receipt is bound to the proposal and commit. A **separate explicit
  approval** is necessary to export the same approved patch.
* Export creates a private patch artifact, never edits the actual checkout.
  Applying, committing, pushing, publishing and deploying remain independent
  owner-managed steps. There is no hidden auto-updater or self-healing source
  process.

The initial allowlist is intentionally only
`apps/air-mobile/src/agent-tools.mjs` and
`apps/air-mobile/src/air-natural.mjs`. These are useful AIR language/math/tool
logic surfaces with existing regression tests. The workflow cannot create
files, change tests, CI, signing, dependencies, native Android permissions,
identity, the owner list, approval policy, its own CLI source, server deployment
or configuration. Features outside this scope need ordinary reviewed human
development of a larger allowlist and test plan. It does not train or modify
foundation-model weights, install a new APK, or autonomously rewrite the
agent. Natural-language feature quality depends on a real configured model.
A local owner can always bypass a local helper manually; this workflow is a
guarded aid to code review, not a replacement for GitHub branch protection.

## Before using it

On a trusted, company-operated development computer, obtain the current main
checkout and have Node 22.16+ (up to 24), Git, and GitHub CLI installed.
Authenticate privately with the owner account (`gh auth login`). Do not
paste tokens into the feature request, selected sources, chat or terminal
commands. Review each selected file for secrets first.

Install and run a suitable local Ollama coding model on trusted compute.
Keep the model endpoint bound to loopback and disable Ollama cloud features
with `OLLAMA_NO_CLOUD=1` in the model service environment. The CLI only calls
the fixed local HTTP route `127.0.0.1:11434/api/chat` (an operator may specify
another local port via `VEYLQON_AIR_DEV_OLLAMA_PORT`). It rejects cloud-tagged
model names, arbitrary hosts and redirects. Ollama receives no credential header; the
optional llama.cpp runtime receives only its separate internal local Bearer
header (never in model messages or proposal files). The model never receives
the GitHub token, Git config, working
directory, private checkout data, user accounts, or other files. The operator
must control the model service; the CLI cannot establish whether an
untrusted process bound to that local socket proxies requests elsewhere.
Do not expose this Ollama endpoint publicly. A model like a locally installed
`qwen2.5-coder:7b` is an example, not already downloaded or hosted. Smaller
models may not be capable of generating complete, valid source replacements.

## Owner commands

These commands are deliberately separate. Use the same trusted clean current
main checkout throughout. Do not enable the feature for public app users.

    node scripts/air-company-dev.mjs scope

To create a draft, select the actual file needed and enter a short request.
The explicit flag consents to sending only those tracked sources and the
request to the local model. It is not approval to run or apply anything:

    node scripts/air-company-dev.mjs propose \
      --model qwen2.5-coder:7b \
      --file apps/air-mobile/src/air-natural.mjs \
      --request "Improve how AIR clarifies ambiguous jogging phrases without starting recording." \
      --send-selected-source

Alternatively, reuse the same **operator-owned private llama.cpp runner**
already used by the AIR model host; no duplicate weights or second runtime
installation needed. The explicit `--runtime llamacpp` selects fixed
`http://127.0.0.1:8081/v1/chat/completions` (only local port override
`VEYLQON_AIR_DEV_LLAMA_PORT` is accepted) and the configured
`qwen3.5-4b-q4` alias. It sends strict JSON generation parameters, accepts
only completed text responses, rejects tool calls, and does not include
model reasoning output in the proposal. The dedicated internal runner key
is different from the public AIR gateway key and must never leave the
company-controlled host. If not already loaded in a private shell, enter it
without echo and unset it after making the proposal:

    read -rsp 'Private local llama.cpp runner bearer: ' VEYLQON_AIR_LLAMA_API_KEY; echo
    export VEYLQON_AIR_LLAMA_API_KEY
    node scripts/air-company-dev.mjs propose \
      --runtime llamacpp --model qwen3.5-4b-q4 \
      --file apps/air-mobile/src/air-natural.mjs \
      --request "Improve how AIR clarifies ambiguous jogging phrases without starting recording." \
      --send-selected-source
    unset VEYLQON_AIR_LLAMA_API_KEY

Run this on the same trusted company host as the local model (or with a
separately configured secure local port-forward to the company-owned model).
See the model-host documentation for setup. Ollama remains the default when
`--runtime` is omitted. The runtime and model name are bound to the exact
proposal digest. An older draft created under a different policy version
must be recreated. The 4B model's coding quality and context budget can
limit valid proposals; selecting one small file is sensible. A truncated or
invalid response fails safely instead of creating a partial patch. No
model-training or foundation-model quality guarantee is implied.

If valid, the output contains a full proposal SHA-256 and complete diff.
Inspect it closely: look for hidden behavior, unintended network access,
account writes, permission bypass, weakened checks and incorrect source.
Never approve a patch based on its model-generated summary alone. Store the
full proposal ID as a local shell variable; do not substitute an arbitrary
different digest:

    read -r PROPOSAL_ID
    node scripts/air-company-dev.mjs review "$PROPOSAL_ID"

The review output includes selected paths, exact changed paths, patch SHA-256,
complete diff, fixed test scope, successful receipt status and export status.
A proposal with an invalid receipt or modified exported patch is rejected.
The CLI rechecks the authenticated clean remote main after test and again
before export.

The following two commands each require the full exact ID to signify
approval. Run them separately, after checking the diff. A user voice command
or model output cannot run them.

    node scripts/air-company-dev.mjs test "$PROPOSAL_ID" --approve "$PROPOSAL_ID"

This tests only the reviewed candidate. If it fails, review the diagnostic,
create a new proposal or make a normal human-reviewed fix. There is no
automatic retry. On a successful focused test, review once more; then:

    node scripts/air-company-dev.mjs review "$PROPOSAL_ID"
    node scripts/air-company-dev.mjs export "$PROPOSAL_ID" --approve "$PROPOSAL_ID"

Export prints the exact private `approved.patch` path and hash plus
manual Git commands. Apply only after an independent human review in the
same clean checkout and check that the current main still matches the
displayed base. Nothing is automatically applied. Use normal full root
and mobile source tests and signed CI workflows; inspect the diff and
release candidates on devices, then decide separately whether to push or
deploy. Keep draft/approved patches out of Git and don't send them to customers.

## Dedicated test host and limits

The draft/review path is usable from a trusted computer with Node/Git/gh and
the local model. **Executing candidate code is deliberately unavailable on
a platform without the required dedicated non-root Linux isolation.** In
particular, Termux is not supported for the isolated test stage; use a
proper company-controlled Linux development host, not a user's Android
phone or the production Worker. Install system util-linux (`unshare`,
`prlimit`) and bubblewrap; use a patched x64/arm64 Linux host allowing
unprivileged user/network namespaces and a compatible Node runtime. Do not
weaken host security to make the probe pass.

The test snapshot contains only the fixed tracked AIR/Health source inputs,
three fixed existing test files, and their package manifests. No original
working tree, credentials, Git metadata, home, host filesystem, node_modules
or network-accessible package installer is mounted. The selected diff is
applied to this temporary snapshot, never the real checkout. The launch uses
outer user/network isolation, inner isolated PID/IPC/UTS and user namespaces,
no capabilities, disabled nested user namespaces, private process view,
read-only system runtime/roots and snapshot, a 4 MiB temporary RAM area, and
cleared environment. Node's permission mode additionally denies writing,
child process, worker and native-addon access. A real pre-execution probe
checks UID/capabilities, absence of private paths, empty network namespace,
restricted permissions, and kernel CPU/address-space limits. No sandbox
failure enables an unconstrained fallback.

Tests are limited to 12 CPU seconds, 25 wall-clock seconds per fixed process,
2 GiB virtual address space (Node's heap is limited to 128 MiB), 256 processes/
threads for the local user limit, 128 file descriptors, 1 MiB file size,
no core dumps and bounded stdout/stderr. These are local defense-in-depth
controls, not a multi-tenant service or protection against all kernel/runtime
bugs. Do not run untrusted code on a production or credential-bearing machine.
The approved snapshot receives only the fixed existing AIR tests
(`air-natural`, `standalone`, `phone-controls`) plus syntax checks. At least the original 12 tests must pass; the receipt stores
the actual complete passing count, with no skipped/cancelled tests. It is
not full Android/Metro/Gradle, API or security validation. A malicious
candidate can manipulate its process output; passing tests is no proof of
trustworthiness. Always review the actual patch and run the existing full
CI and real device validation before release.

No sandbox, model generation, authentication, ownership, or review capability
is claimed from a public user's voice. Local owner credentials and configured
company compute are prerequisites. The CLI does not contain any service
token, private signing key, production data, or automatically updated model.

## Test the workflow itself

The root test suite includes a mock-provider and mock-owner-identity
integration test of the actual CLI entry point. To run focused checks:

    node --test tests/air-company-dev.test.mjs

On a suitable isolated Linux host, additionally run the real namespace test
with a benign candidate and an intentional attempted private-path write:

    AIR_COMPANY_SANDBOX_TEST=1 node --test tests/air-company-dev.test.mjs

The mock executable and provider exist only in a disposable test directory;
there is no authentication or test bypass flag in the actual CLI. These
tests do not access an actual GitHub owner account or download/model-train
anything. Real owner authentication and model quality must be confirmed on
the owner's trusted development setup.
