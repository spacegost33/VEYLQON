# NOVA Health Update 9 — v1.9.0

Cumulative source based on Update 8, with no previous project files intentionally removed.

## Implemented
- Authenticated athlete profile API: GET/PUT /api/health/athletes/me.
- Public athlete discovery: GET /api/health/athletes/search?q=.
- Privacy-aware athlete profile lookup: GET /api/health/athletes/:id.
- Visibility: Public, Followers, Only Me; independent optional level visibility.
- Blocking prevents profile discovery and direct profile access.
- Mobile athlete profile editor and public athlete search from You tab.
- Additive SQLite/Postgres table migration for athlete profile fields.
- Input validation tests; no new environment variables.

## Not complete
- Verified PR processing, server-issued XP ledger, badges, comprehensive athlete analytics, circuit search, activity privacy, and media profiles remain pending.
- Existing locally calculated XP/badges are not server verified.
- Android native build and live deployment are unverified.

## Tests
Run `node --test --test-concurrency=1 tests/*.test.mjs` from repository root; SQLite integration tests may contend for shared DB when run concurrently.
Run `npm test` in apps/health-mobile.

Do not release until backend and Android integration tests pass.
