# Fitvyn Pulse — consumer motion and truthful feedback

The original 118 bundled Stitch consumer screen templates, visual assets, controls and layout slots remain intact. Pulse is an original VEYLQON enhancement for those layouts, not a copied visual asset. It adds no external dependency, network request, new permission, animation sound, sensor input or fake activity data.

- **First-load feedback:** after 180 ms of actual unresolved initialization, show a themed indeterminate orbit and “Loading this screen…” over the hidden prototype content. A fast cache hit never shows it; existing readiness removes it immediately. No pseudo-percentage or extra animation-imposed wait.
- **Tactile interaction:** a short touch-depth cue with old-WebView fallback. A confirmed user-initiated API/native mutation gets an unobtrusive, timed indicator. Pending is distinct from confirmed; errors and cancellations never show a success check. Background polling, reads and navigation are not save receipts. Android/system input handling and existing server semantics are unchanged.
- **Theme:** the native appearance store must confirm its write before a dark/light change. A supported WebView uses the actual view-transition snapshots with an expanding circle from the tapped control. Older WebViews use a concise fallback; reduced motion switches directly. Appearance settings send one native theme action and restore selection on failure; system choice comes from the native resolved result, not a guessed browser palette.
- **Original dimensional athlete:** native CSS perspective, nested shoulder/elbow and hip/knee pivots and shaded capsule-like volumes use Fitvyn's sage/forest palette in the authored home and saved-activity artwork slots. The running/walking cycle is bounded, and a saved receipt enables a single celebration. No measured gait or cadence is inferred. Existing artwork stays present as the accessible/static fallback and no layout, real distance/pace/time or map is changed.
- **Accessibility and power:** OS reduced-motion media preference and account setting both disable movement and reveal. Hidden pages pause motion; the decorative gait has a bounded iteration count, is not used in the live GPS recorder, and never blocks navigation or the recorder. Animation is mostly CSS transforms; model is not a full mesh-based 3D engine.

## Compiler

`scripts/fitvyn-stitch/build.cjs` bundles `motion.js` before `runtime.js` for consumer `common.runtime`. Its original `core` and `advanced` wiring are bundled afterward. Web admin uses `runtime.js` alone. Never hand-edit the original Stitch screen template to reproduce the motion script. Root must regenerate the source strings in `apps/health-mobile/src/stitch-generated/common.js` after merging any parallel wiring/runtime changes.

## Verification

```sh
FITVYN_JSDOM=/path/to/node_modules/jsdom node scripts/fitvyn-stitch/motion.test.cjs
```

This exercises the actual original screen 11, 51, and 112 DOM, runtime bridge, saved/failed/cancelled response, reduced-motion, no fake wait %, and exactly one settings theme write with a mocked native bridge; it does not measure on-device animation frames or actual GPU performance. The signed Android build still needs handset dark/light, reduced-motion, and activity-save verification (including offline sync pending). The view-transition feature detection intentionally falls back if unsupported.
