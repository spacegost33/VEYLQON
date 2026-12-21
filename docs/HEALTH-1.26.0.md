# NOVA Health 1.26.0 — Motion & Profile

Cumulative source based on v1.25.0. Android version code 37. The backend, map configuration, privacy rules, release signing workflow and all existing product services are retained. No provider credentials have been added.

## Profile
New identity cover, compact avatar header, existing follow/message and edit/share actions, real visible activity statistics, own XP progress, grouped Training / Community & progress / Tools & privacy navigation, and activity archive tabs. Existing photo editing, activity visibility and route privacy remain server-controlled. XP only appears on the authenticated user's main profile, not on other profiles. No fabricated athlete values.

## Reference video: 11 motion patterns
1. Theme switching: tap-origin expanding/fading overlay on existing appearance switch; existing dark-only screens retain their established palettes.
2. Progress: reusable LiquidProgress for existing goals, XP and onboarding steps.
3. Skeleton transition: profile and initial feed placeholders, content reveal; not an exact same-bounds morph.
4. Input feedback: existing 12–128-character password policy and matching confirmation shown as users type during registration/reset; settings password changes show length. No new password complexity policy.
5. Elastic overscroll: bounded edge resistance and spring return on main scroll container, disabled for maps and workout recording; no change to GPS lifecycle.
6. Swipe actions: notification rows reveal explicit mark-read action; normal row navigation stays intact.
7. Hold confirmation: 1.2-second hold for feed/workout deletion; releasing early cancels, backgrounding cancels, accessibility confirmation action available. Existing server authorization and other sensitive deletion confirmations retained.
8. Floating toolbar: draft caption text selection exposes remove-selected-text action near input; native selection controls retained. Not a pixel-anchored toolbar at the selected glyphs.
9. Particle feedback: short decorative burst when an already-rendered post transitions from unliked to liked after backend refresh.
10. Selection stacking: overlapping initials and count when creating a group conversation; uses real selected members.
11. Empty-state transition: reusable animated empty views for feed, visible activity archive and message requests.

The components are reusable and are applied across relevant Android flows, not every single screen. Web styling is unchanged from 1.25.0. Motion respects the Android reduced-motion setting for the new effects; prior animations retain their existing behavior. Exact visual timing, layout, gestures, theme switch and reduced-motion behavior require device validation. No new native dependency introduced.

## Verification
- Mobile Node logic tests: 55 passed.
- Backend Node tests: 201 passed, 1 PostgreSQL test skipped.
- Server/web/test/script syntax check: 159 passed.
- Mobile JSX/source parsing: 30 files passed.
- Signed APK, Expo/Metro bundling, Android runtime and visual comparison not executed here.

## Device checklist
Open own and other athlete profiles, including private and cached profiles; test edit/save, all workspace routes and back navigation. Test onboarding progress, password feedback, appearance change, feed loading and like/unlike, hold cancellation and confirmation with disposable test data, notification swipe and normal tap, group selection, text selection, empty states, reduced motion, scroll boundaries, live recording, background recording and offline sync. Use a test account. Confirm all v1.25.0 security/release blockers before public launch.

Release tag: health-android-v1.26.0; asset: NOVA-Health-1.26.0.apk.
