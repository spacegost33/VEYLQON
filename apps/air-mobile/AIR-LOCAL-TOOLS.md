# AIR 1.34.0 local helpers and public references

These additions are intentionally limited. AIR is an Android assistant, not an
unrestricted device automation service.

**Local (no model connection):**
- “What is 25 percent of 240?” → 60. Then “multiply that by two” → 120.
- "Add 20 to that", "subtract 5 from the result", "divide that by 2", "halve it"
  refer only to the immediately preceding local numeric arithmetic result, for
  up to 90 seconds. Another request, different account, leaving AIR, or sleeping
  clears that ephemeral context. Model replies, task results and device
  data cannot become an operand through this mechanism.
- “Convert 32 Fahrenheit to Celsius”, “what day is tomorrow” and “what date
  was yesterday” use deterministic local conversion or calendar arithmetic.
- Natural timer variations such as "could you set a five-minute timer" and
  "timer for five minutes" are accepted by both the finite app parser
  and the opted-in native wake grammar; ambiguity and compound commands
  still do not execute.
- “Check my battery” and “what is my media volume” request current Android
  readings, only with the new separate **Read phone status** AIR permission.
  Battery percentage and charging state come from Android's battery broadcast;
  media volume is current discrete stream level/max (not a measured sound
  pressure level). AIR must be signed in and visible, and the phone unlocked.
  Android may hand off a background voice request to AIR. No system permissions
  are added; AIR does not change these settings or send these readings to AI.

**Public knowledge (optional online):**
- “Research the water cycle” or “look up photosynthesis” opens an explicit
  query review. Only that confirmed query text and language go to our API; the
  API authenticates the account and performs a limited public Wikipedia lookup.
- No account history, records, files, passwords, device information or other
  data are attached. Obvious private lookup requests, contact information and
  secrets are rejected, but review the query yourself before proceeding.
- Up to three excerpts and verified-format article links from English,
  Kannada or Hindi Wikipedia are displayed. Excerpts are attributed to
  Wikipedia (CC BY-SA 4.0), may be incomplete/outdated, and are never interpreted
  as commands or passed to the model. Open the source link to verify the text.
- The endpoint is off unless enabled by the server operator. There is no broad
  web search, unrestricted browsing, publication or private account lookup.
  A separate per-query approval is always required.

Physical microphone performance, phone UI transitions, and device status values
must be tested on a signed Android build and real handset. The source tests
exercise parsing, scope checks, exact consent, API bounds and source validation;
they are not physical device tests.

### Additional original tools in 1.35.2

- Media volume percentage requests require the separate Media volume scope.
  AIR reads back the actual discrete stream level. May round to the nearest
  supported level; it does not change alarms, ringtone, notification or DND.
- Phone status includes free/total available RAM and internal storage (GiB).
- “Open website example.com” and “find a place on Maps” are explicit Android
  handoffs, not browser automation or location access by AIR.
- Private named notes and daily briefing operate locally under your active
  account; note writes and deletes require a visible confirmation. Notes are
  not copied into model history. Don't save passwords or tokens.
- An installed optional on-device model can propose a limited workflow on
  request, including when hosted model access is unavailable. It sees only
  the current goal; all output is schema-validated, then requires exact
  user review and enabled scopes before execution. This does not guarantee
  a small model knows how to plan correctly.
