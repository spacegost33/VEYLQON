# AIR study tutor — Learn Android and web

## Use
- Android: Home → Study with AIR, or Study → AIR tutor.
- Web: Learn → AIR study tutor, or Learning Hub → Study with AIR.
- Filter the saved question bank by subject and module. Unmastered questions appear first, then exact matching saved paper evidence and marks. These are revision priorities, not predictions of exam questions.
- Revise a saved answer one point at a time, view its saved source links and review up to five questions. MCQ results use the saved key; written answers are self-assessed. The quick recall is ephemeral and gives a weak-question recap; open the existing Practice studio to save a recorded session.
- Select Explain simply, Exam-ready answer, Quiz me or Review my answer. English, Kannada, Hindi and English + Kannada are available. Exam mode asks the model to match the selected marks, not to guarantee any score.
- Review the exact outbound prompt before sending it to the configured VEYLQON model. Optional follow-ups include only the displayed prior question/reply excerpts (up to 2,500 characters each). Selecting a saved question merely fills an editable visible draft; it never uploads a question bank, syllabus or source automatically. The existing authenticated, capped model route handles inference; no provider switching or new secrets.

## Boundaries
- Already loaded saved study records continue to work if a connection drops; they are not silently persisted for cold offline sign-in. An arbitrary new explanation requires a configured reachable model. No generated references, external browsing, grade guarantees or automated exam predictions are claimed. Saved answers are user-entered and must be checked against real material. Offline revision uses the saved text as-is; it cannot translate or invent missing answers.
- The current tutor is typed, including model-assisted teaching and conversational follow-ups. It does not add microphone permissions or claim to deliver voice tutoring.
- Existing Learn Android signing/versions and backend schema are unchanged in this source change. Physical signed APK testing and live configured model testing remain required.

## Verification
`node --test tests/learn-tutor.test.mjs tests/learn3.test.mjs tests/render.test.mjs`
`cd apps/learn-mobile && npm test`
`EXPO_OFFLINE=1 CI=1 npx expo export --platform android --output-dir /tmp/learn-tutor-bundle`
