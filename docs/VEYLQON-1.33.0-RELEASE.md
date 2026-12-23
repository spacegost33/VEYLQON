# VEYLQON 1.33.0 candidate — direct main release procedure

This release keeps the two existing branches and history. The repository name
changes to `spacegost33/VEYLQON`; existing installed Health application
identity `com.novax.health`, scheme `novahealth`, signing key, session
storage and database identifiers must **not** be changed, because changing
those would break upgrades or existing accounts/recordings. The standalone
AIR app has the distinct package `com.veylqon.air` and scheme
`veylqonair`. Old GitHub release URLs/legacy APK names are supported during
the migration. Existing VEYLQON production Pages/Worker URLs remain unchanged.
Do not rename Neon, Hyperdrive, secrets, legacy Render, or delete old resources.

## Features and accuracy
- Health-only AIR wake (foreground Health), separate standalone AIR app.
  The apps share the approved Silk sprites, not a real-time 3D rendering
  engine. Standalone needs explicit Android microphone/notification/overlay
  permissions. The separate signature-protected Health foreground notification
  parks standalone's wake microphone while Health is visible. Both apps use
  the same trusted release signing identity. If apps are signed differently,
  do not expect the lifecycle park to work; enable only one wake listener.
- Pinned offline wake model with verified keywords Hey AIR, Hello AIR,
  Hi AIR, Wake up AIR, and optional Wake up alone. Detection on physical
  devices still needs testing; no continuous transcript storage. Voice after
  wake uses on-device Android recognition if available. Standalone can opt in
  to Android speech fallback; the selected service may use network.
- Local prompt acknowledgment and deterministic controls; respectful voice,
  VEYLQON pronounced Vayl-kon. Pick and preview an installed male voice.
  Android voice availability and labels vary. Text/model answer streaming
  uses sentence playback; latency depends on the configured model and network.
- Optional phone controls: alarms/timers, known app launches, media buttons,
  explicit one-shot Instagram/YouTube swipe (separate accessibility consent),
  reviewed SMS drafts via system composer, and authenticated VEYLQON inbox sending only after an account-bound opt-in, exact recipient match and explicit Send confirmation. Android is not unrestricted;
  third-party DMs, unconfirmed sending, arbitrary app screen reading, whole phone
  automation and locked-screen execution are not provided. Health commands
  open a specific review, requiring Health's own workout permission.
- Existing GPS foreground recording uses real measured distance, elapsed and
  average pace in the notification; startup/recovery preserves draft and
  accepted fixes. No second tracker. GPS and device-specific interruption
  behavior must be tested.
- Optional first-party streaming gateway and LoRA training starter:
  training examples/validation and integration tested; trained model weights,
  live model hosting and its latency are not supplied. Configure your own
  server after choosing compute/storage, never put credentials in the APK.
- Both release APKs support ARM64 Android. Large optional model packs are
  not preloaded; 32-bit/older Android versions or phones without an offline
  speech model may be unsupported. No claim that every device works.

## Repository rename and direct main push from Termux

The main branch was an ancestor of the installed Silk test commit:
main `539f4c9bd1605bd375b1a95652cf1befde74cc95`, beta
`86699a0520cd27f20514e4865fa413cfc8bad09f`. No beta push is required.
First prepare the exact v1.33 patch locally on main; if either commit changed,
stop for a fresh verification. No force push, reset or deletion.

```bash
pkg install git gh unzip
gh auth status
# If not authenticated: gh auth login --hostname github.com --web --git-protocol https
cd ~/NOVA-X
(
  set -e
  test -z "$(git status --porcelain)"
  git fetch origin main beta
  test "$(git rev-parse origin/main)" = 539f4c9bd1605bd375b1a95652cf1befde74cc95
  test "$(git rev-parse origin/beta)" = 86699a0520cd27f20514e4865fa413cfc8bad09f
  git switch main
  git merge --ff-only origin/main
  test "$(git rev-parse HEAD)" = 539f4c9bd1605bd375b1a95652cf1befde74cc95
  git merge --ff-only origin/beta
  test "$(git rev-parse HEAD)" = 86699a0520cd27f20514e4865fa413cfc8bad09f
  PATCH=$(mktemp)
  trap 'rm -f "$PATCH"' EXIT
  unzip -p "$HOME/storage/downloads/VEYLQON-1.33.0-Production.zip" VEYLQON-1.33.0-Production/VEYLQON-1.33.0.patch > "$PATCH"
  git apply --check --whitespace=error "$PATCH"
  git apply "$PATCH"
  git diff --check
  git add -A
  git commit -m 'Release VEYLQON 1.33.0 with standalone AIR and Health improvements'
)
```

Then rename GitHub repository from Termux (interactive owner confirmation).
The repository identifier remains the same; never create a separate
repository or reuse the old name.

```bash
cd ~/NOVA-X
(
  set -e
  test "$(git branch --show-current)" = main
  test -z "$(git status --porcelain)"
  OLD=spacegost33/nova-x-ecosystem
  NEW=spacegost33/VEYLQON
  ID=$(gh api "repos/$OLD" --jq .id)
  test "$ID" = 1486645432
  gh repo rename VEYLQON --repo "$OLD"
  test "$(gh api "repos/$NEW" --jq .id)" = "$ID"
  git remote set-url origin "https://github.com/$NEW.git"
  git fetch origin main beta
  test "$(git rev-parse origin/main)" = 539f4c9bd1605bd375b1a95652cf1befde74cc95
  git merge-base --is-ancestor origin/main HEAD
  git push origin main
)
```

If desired, rename the local folder as well **after** the successful push;
this moves the existing checkout, not a new clone:

```bash
cd "$HOME"
test ! -e "$HOME/VEYLQON" && mv "$HOME/NOVA-X" "$HOME/VEYLQON"
cd "$HOME/VEYLQON"
git remote -v
git status
```

## Build and production deploy gates

The new production workflow is manual. The old legacy production workflow is
not the one to dispatch. Launch both signed APK builds and a production dry run
from **main**; wait until all three and CI succeed. Do not silently fallback
to a prior signing key if a signing secret is missing.

```bash
gh workflow run nova-health-android.yml --repo spacegost33/VEYLQON --ref main -f air_wake=true
gh workflow run veylqon-air-android.yml --repo spacegost33/VEYLQON --ref main
gh workflow run veylqon-production-cloudflare.yml --repo spacegost33/VEYLQON --ref main -f deploy=false
gh run list --repo spacegost33/VEYLQON --branch main --limit 12
```

Use `gh run watch <run-id> --exit-status --repo spacegost33/VEYLQON` for each
exact run; do not use old beta APKs. Check the exact head SHA of all artifacts.
Download APKs from those runs (`gh run download <run-id> --repo ... --name
veylqon-health-production-signed-apk` and `veylqon-air-production-signed-apk`)
and install as an update to Health and a separate AIR app. Physical-device
testing remains essential even when automated tests/compilation pass.

Only after successful builds and installation/wake/GPS/permission checks,
deploy new VEYLQON production backend:

```bash
gh workflow run veylqon-production-cloudflare.yml --repo spacegost33/VEYLQON --ref main -f deploy=true
gh run list --repo spacegost33/VEYLQON --branch main --limit 5
```

Verify `https://veylqon.pages.dev`, production Worker `/ready`, login,
existing sessions, email OTP and Health data, and new AIR model endpoint.
Production Cloudflare uses existing configured secrets and isolated
production Hyperdrive; the old NOVA-X site/API remains online. If legacy
Git integration fails after rename, inspect/reconnect its repository
access rather than creating/deleting Pages projects. Check GitHub Actions
and existing release links. No DNS changes.

For public release after phone validation, use tags
`health-android-v1.33.0` and `air-android-v1.33.0`, assets
`VEYLQON-Health-1.33.0.apk` and `VEYLQON-AIR-1.33.0.apk`.
Keep a byte-identical `NOVA-Health-1.33.0.apk` alias for older installed
updaters. Draft release first; do not publish incomplete or unsigned assets.

Official CLI references:
https://cli.github.com/manual/gh_repo_rename
https://cli.github.com/manual/gh_workflow_run
