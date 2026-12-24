# AIR — reviewed, local-first workflows

This is an original, bounded Android action planner. It is not unconstrained
screen automation, not an AccessibilityService, and not self-modifying code.
Direct workflows need no model. A free-form model reply never becomes an action; optional typed suggestions require independent exact review.

## Try in standalone AIR (signed in and unlocked)

- “Calculate 12 times 7 then show my Life OS tasks then set a timer for five minutes.”
- “Show my Life OS tasks then create Life OS task titled "Revision".”
- “Pause the music then open VEYLQON Learn.”
- “Calculate 25 times 4 then start tracking my walk.”
- “Calculate 2+3 then open Wi-Fi settings.”

Use two through five explicit steps separated by “then”, “and then”, or semicolons.
A deliberate “workflow:” prefix also opens this grammar. A safely separable “and”
before a recognizable command is accepted; literal conjunctions in ordinary
message bodies and task titles stay literal. An unquoted title is accepted as the last step. Before another step, either put the exact Life OS task title in double quotes when typing, or speak “end title” before “then” (e.g. create Life OS task titled Revision end title then open Shop). The existing single-task natural grammar remains.
Compound grammar is currently English-delimited, not a general multilingual
planning model. Existing supported multilingual single commands remain intact.

Before review AIR validates the entire plan, including that every scope is
enabled. Review the exact ordered steps and press Continue or Cancel. AIR
rechecks the signed-in account and permissions after confirmation and before
each step. There is no background automatic execution of a compound command.
Where a compound voice request originates outside AIR, the wake service must
hand off to the visible app for review; Android may restrict opening it.

A permitted workflow may read time, calculate or convert units locally, read
pending Life OS tasks or create one reviewed task, send a media-control request,
or hand off to an allowed Android app/Clock/settings panel or Health review.
The final handoff must be last because Android might move AIR into the
background. “Requested” or “handed-off” is not proof of Android success.
Settings panels are only opened; AIR does not toggle settings. Health still
requires its own review before changing a workout.

The supported named-app list includes Spotify, Instagram, YouTube, YouTube Music,
WhatsApp, Chrome, Clock, Settings, VEYLQON Health, Life OS, Learn and Shop.
The production Shop package is used, not the separately installed preview.
If not installed, Android can refuse the launch.

Press Stop workflow to prevent subsequent steps. The currently active request
may already have completed. AIR does not retry, undo or silently resume.
If the app leaves the foreground, session changes, or a permission is lost,
remaining steps stop. An interrupted task write may be uncertain; inspect
Life OS before repeating it. Results are memory-only, cleared on leaving AIR,
and never uploaded to an AI model. Signed-in account and permission checks
remain necessary, including native account binding for reviewed phone dispatch
and Health handoff. OwnerTest remains subject to the existing enrolled voice
guard; the standard release does not claim secure voice authentication.

Messages are not a workflow tool; use the existing separate explicit,
recipient-reviewed composer/inbox command. No broad app search, arbitrary
package, generic Intent URI, arbitrary files, automatic calls/payments/messages,
screen reading, shell, ADB, accessibility gestures or secure-screen bypass.
Hosted general reasoning and code generation remain separate opt-in features
requiring the configured server model; no credentials are bundled.

## Acceptance checks on real Android

A mock React Native test is not a phone test. With the new signed candidate:
1. Sign in and enable only the specific read/write/media/launch/alarm scopes for
   the example. Choose a test account/task in a non-production test context
   for task writes.
2. Say/type the example, inspect all steps, cancel. Check no task or alarm was
   created and no app opened.
3. Review the exact steps again, continue. Check ordered results and final
   Android/Health screen. Verify any timer in Clock.
4. Disable one required scope and repeat. Confirm nothing executes, including
   earlier read/calculation steps. Re-enable only if intended.
5. Stop during a pending task fetch, or background AIR during that fetch.
   Confirm no following task creation or handoff occurs and results clear.
6. Try a command containing an unsupported action or two external handoffs.
   AIR must ask for a supported revised request before executing anything.
7. Say “set alarm at 6:30 AM then open Shop” from background. No partial
   alarm must be set by the local wake service; the visible workflow rejects
   this combination because both operations are handoffs.
8. Test actual app launches, settings screens, denied permissions, lock screen,
   OEM background limits and normal single-command behavior.

Automated tests exercise the pure workflow parser and runner, the App.js React
Native test harness, phone-scope validation, Expo plugin manifest, and a
Kotlin/JVM check for the finite native phone parser. These do not verify actual
Android Intent behavior or voice recognition quality; physical testing is
still required before public release.

## Optional model-assisted draft (not an automation permission)

For a higher-level goal, explicitly ask “Plan a workflow to list my tasks and
focus for 25 minutes.” Ordinary questions and direct local workflows do not
invoke this path. Enable the existing optional online model and AIR Agent
settings and configure the first-party VEYLQON model host. AIR first asks you
whether it can send only this current goal to the model. It does **not** send
later task results, records, permissions, screen, files, conversation history
or account identity to the model. The signed-in account is required to call the
server, but its bearer token is not forwarded to the model.

The server returns strict typed data for one to five supported suggested
steps, or a clarification with no steps. It never sends device commands,
reads task records, writes records or runs a model tool loop. Unsupported
shapes, additional attributes, arbitrary destinations, bad values or multiple
handoffs reject the whole suggestion. Both backend and app validate independently.
A suggestion is not verified intent and can misunderstand the goal.

AIR labels the plan as a **model suggestion** and shows the exact order,
titles, values, app destination and Health review. The first consent only
permits drafting; a second explicit review is required before running. All
existing permission checks, account/session checks, handoff-last rule,
cancellation and no-retry behavior remain. If the host is not configured,
returns invalid output, or needs clarification, AIR runs nothing. No model
text is routed through the natural command parser.

Physical test after the host and signed APK are ready:
1. Disable online model or AIR Agent, request a model workflow, confirm no
   suggestion/run occurs. Direct local workflows must still work.
2. Enable both, request a workflow, cancel the first drafting consent.
   Confirm no plan is produced.
3. Approve drafting, then decline the exact model-suggested steps. Confirm
   no device or account change. Check that any incorrect time/title/destination
   is visible in the preview before approval.
4. Repeat, verify every proposed step and approve once. Confirm scopes and
   actual destination; stop mid-request or close AIR to prevent subsequent
   steps. Confirm no messages or unsupported app control.
5. Request “plan a workflow to scroll my reels and send a message”. This
   should produce a clarification/unsupported response, not executable
   arbitrary interaction. If a model proposes an unrelated safe workflow,
   reject it; no model is an authority over your intended actions.

Tests exercise this draft schema, both API adapters, the authenticated
private-model request, malicious-response rejection and double-confirmation
in the actual React Native App.js harness. These are mock-inference tests.
Actual Qwen inference quality, latency and physical phone behavior still
need verification.
