# AIR browser and connection-awareness extension
This candidate adds a Browser tab with three explicit operations. Opening an
approved HTTPS destination is validated by the authenticated VEYLQON API and
delegated to Android's normal browser. AIR does not observe that browser, submit
forms, follow its redirects, or collect its cookies. A page-reading or
link-discovery workflow is constructed for review, saved, and run through the
existing workflow approval gate. The existing Cloudflare Browser Run Markdown
endpoint is used for both; link discovery extracts up to ten distinct standard
Markdown links whose resolved URLs independently pass the existing strict
operator host allowlist. Results are only suggestions; the next webpage isn't
opened or read unless the user requests an operation. Public destination
validation works even without a Browser Run provider token; public page reading
and extraction require the existing token. Pages requiring authentication or
URL query strings are intentionally unsupported.

Network now refreshes automatically when returning to AIR from a provider
authorization browser. An active account's Check approved actions button
queries the actual existing provider account list, verifies exact owner and
account ID, then loads that toolkit's approved tool catalogue. This is
readiness evidence, not proof of an executed action. Existing per-action
review, exact arguments, connector scope, and credentials remain unchanged.

## Setup and tests
No new database migration, provider service or client credential is required.
Existing optional Browser Run token and Composio provider key must be configured
by the operator; actual external operations require live service access and user
approval. Use independent test credentials and test draft creation, not sending,
for live smoke checks. Automated SQLite workflow tests exercise mocked provider
responses and no unauthorized real requests. Native compilation does not
establish physical-device behavior. Original tutorial visual parity remains
unverified, and unrestricted authenticated browser automation is not provided.
