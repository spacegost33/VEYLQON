# VEYLQON AIR and Learn 1.35.0 candidate

Single integrated release candidate, not a live release. Source base:
`a7b18e96229606fd82b542b89d2b6d22e5b68954` (AIR 1.34.1).
Android AIR retains com.veylqon.air; Learn retains com.veylqon.learn.
Both use versionName 1.35.0 / versionCode 13500. The other Android apps
remain on their independent prior versions and retain signing identities.

## Acceptance matrix

Try these after installing the signed standard AIR APK, logging in, and
enabling only the appropriate permissions.

| Area | Try | Expected / limitation |
| --- | --- | --- |
| Wake | “Hey AIR”, “Hello AIR”, “Hi AIR”, “Wake up AIR” | Crimson HALO appears while awake, prompt acknowledgment, listening cue; no mic tap needed when armed. Acoustic accuracy and background OEM behavior need real-phone evaluation. Short bare wake words remain optional, less reliable. |
| Follow-up | Wait until listening, ask time, then a second question; say “go to sleep” | Bounded multi-turn session; wake rearmed after sleep. Mic-busy and stale handoff recovery; same-breath wake and command not guaranteed. |
| Local actions | “Set a timer for two minutes”, “Wake me up at six thirty”, then “AM” | Android Clock handoff; verify actual alarm/timer in Clock. |
| Apps | “Open Instagram”, “Open VEYLQON Health” | Named app opens if available and OS accepts request. Recording via Health review remains limited to permitted integration, not arbitrary screen control. |
| Browser | “Open Chrome and search for VTU CSE syllabus”, “search the web for chess practice” | Separate Web search consent; opens fixed Google search with literal query in requested browser. No page reading, arbitrary clicks or autonomous tab control. Queries leave device because the user requested a search. |
| Music | “Open Spotify and play song Example Title”, “next song” | Existing authorized installed player handles request where it supports Android media search. AIR does not download or supply songs. Verify actual playback. |
| Offline | Disable data after setup; ask local time, calculation and a supported phone command | Local actions and existing live signed-in state remain separate from cloud. If model unavailable, local response or next step rather than endless generic failures. A cold offline restart only permits separately opted-in text mode until re-authenticated; no biometric/account actions. |
| Local model | Use optional model setup, verify storage/RAM, accept download | Pinned Lite model downloaded to private storage only after consent and checksum verification. It is small and limited, not a frontier model. Generated text cannot authorize actions. |
| Online | With company configured cloud model and consent, ask a complex reasoning/coding question | Stream responses where supported. Actual model quality and first-text latency require live endpoint and device tests. |
| Workspace | Choose one source file, request explanation or a replacement draft | Review exact file and prompt before sending; check full before/after and accept, then separately export. Isolated Python execution, when separately configured, is reviewed. |
| Company changes | Admin requests a feature; inspect patch, tests, hash and export | Existing separate Linux CLI; no automatic source apply, commit, signing or release. |
| Notifications | Separate notification test variant ONLY, on a policy-reviewed test distribution | Opt-in OS notification listener; named app only, no reading sensitive message bodies, no cloud upload. Direct reply only when app supplies a compatible notification action, exact conversation and text shown, explicit tap Send. Default standard APK deliberately excludes listener to avoid known Play Protect block. |
| Learn | Select module/subject; choose marks and language; practice saved question, reveal answer, revisit weak topics | Saved content/practice while session data is loaded; exact optional model prompt reviewed before online tutor use. No invented citations, no guaranteed exam score. |

Not implemented: unrestricted third-party UI navigation/scrolling, access to
every installed app's internal screens, bypassing Android lock or Play Protect,
autonomous messaging, arbitrary shell/remote access, full human-level reasoning,
automatic self-modifying production agent, or cloud training of arbitrary huge
weights.

Cloudflare: see VEYLQON-CLOUDFLARE-CONSOLIDATION.md and
VEYLQON-AIR-CLOUD-MODEL.md. The existing production PostgreSQL / Hyperdrive
stays in use. This candidate needs no production database migration. D1
rehearsal is separate, and managed AI configuration must be done with the
company owner before online model testing. Do not publish standard or research
variants as a public release until the corresponding device and policy tests
are complete.
