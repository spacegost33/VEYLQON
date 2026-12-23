**Account email** · [Set up the Gmail API for VEYLQON](docs/GMAIL-SETUP.md) before opening registration.

# VEYLQON ecosystem — 1.33.0

Version `1.33.0` — release candidate. Independent Android apps: VEYLQON Health (workouts and local Health AIR) and VEYLQON AIR (global Silk assistant). See [the current release runbook](docs/VEYLQON-1.33.0-RELEASE.md). Production deployment and signed APK/device verification are separate release gates.

This repository is VEYLQON (formerly `spacegost33/nova-x-ecosystem`); preserve its existing history and deployments during the rename. It preserves the current deployment structure and database. See [main baseline release notes](docs/MAIN-BASELINE-1.md) for scope, known limitations and promotion steps. Earlier release history follows.

**Rebrand compatibility:** VEYLQON is the new public name. Existing account IDs, database names, package IDs, deep links, deployment endpoints and published release asset paths retain their previous technical identifiers until a separate migration. Historical release notes use the name NOVA-X.

## Developer + AI 1 — latest alpha

Version `1.0.0-developer-ai.1`. See [release notes and limitations](docs/DEVELOPER-AI-1.md). Retains Meet 1 and adds project-linked developer workspaces and external AI conversation tools.

## Cloud 1 — file workspace refinement

See [Cloud 1 release notes](docs/CLOUD-1.md). Version `1.0.0-cloud.1`. Retains Unified 1 and adds file organization, batch management, personal recent history and storage reporting.

## Unified 1 — integrated alpha update

See [release notes and limitations](docs/UNIFIED-1.md). This release retains Health 3 features, adds shared responsive workspaces and refines Cloud, Connect, Meet, Store, Developer and AI. Registration/email delivery configuration is unchanged.

# Finance 4 — final planned NOVA Money update

See [Finance 4 release notes](docs/FINANCE-4.md) for deployment, feature coverage and limitations. Version `1.0.0-finance.4`.

> **Finance 3 (1.0.0-finance.3)** — QR scanning and manual payment experience. See [release notes](docs/FINANCE-3.md). Live UPI, bank linking and NOVA Wallet remain disabled.

## Finance 2 update

See [Finance 2 release notes](docs/FINANCE-2.md) for financial planning and deployment.

# Finance 1 update

See [Finance 1 implementation and deployment](docs/FINANCE-1.md).

> **Learn 3 (1.0.0-learn.3)** — Resource Library, Learning Analytics, expanded catalog and dedicated Learn feature icons. See [release notes](docs/LEARN-3.md).

> **Learn 2 (1.0.0-learn.2)** — Exam Center, Practice Center, Assignments and Learning Paths. See [release notes](docs/LEARN-2.md).

> **Learn 1 (1.0.0-learn.1)** — Learning Hub, Course Explorer, My Learning and in-platform Classroom. See [release notes](docs/LEARN-1.md).

# Alpha.6 — Life OS final feature-refinement batch

See [Alpha.6 release and acceptance guide](docs/ALPHA-6-LIFE-OS.md). This is an alpha build, not a production-readiness certification.

# Alpha.5 update

See [Alpha.5 productivity, holidays and alerts](docs/ALPHA-5-PRODUCTIVITY.md) for deployment and notification testing.

# NOVA-X — Alpha.4 integrated life planning

See [Alpha.4 update and deployment guide](docs/ALPHA-4-LIFE-PLANNING.md) for Chronos, Habit Circuit, Mission Core and Knowledge Vault retirement. Previous sections document earlier baselines.

# NOVA-X — Alpha.3 Task Matrix refinement

See [Alpha.3 update and deployment guide](docs/ALPHA-3-TASK-MATRIX.md). The Alpha.2 super-app and account instructions below remain applicable.

# NOVA-X — Alpha.2 update

See [Alpha.2 deployment and verification guide](docs/ALPHA-2-UPDATE.md) for the current super-app UI, migration, account system and remaining limitations. The material below documents the original alpha.1 baseline.

# NOVA-X · Ecosystem development alpha

A clean-room, modular, web-first implementation of NOVA-X. Version `1.0.0-alpha.1` identifies this integrated source baseline, not a stable public release. Every product has its own frontend folder, and each has its own server-side schema or endpoint module. All products share one account and one origin. This source tree is a complete fresh repository, not an overlay for the old Expo/NestJS code.

## Start here

- [Deployment](docs/DEPLOYMENT.md): exact Render Blueprint settings, Neon connection, first account, rollback.
- [Architecture](docs/ARCHITECTURE.md): product map, routes, database, feature ownership, editing conventions.
- [Feature coverage](docs/FEATURE-COVERAGE.md): implemented functions, partial functions, integrations and deferred scope.
- [Acceptance checklist](docs/ACCEPTANCE.md): deployment, product and security checks.

## Stack

- Node.js 22.16+ (22.x or 24.x LTS recommended; tested on 22.16.0).
- Browser-native JavaScript ES modules, semantic HTML and responsive CSS. No frontend bundler required.
- PostgreSQL via `pg` in production; Node's SQLite adapter for local development/tests only.
- Same-origin HTTP JSON API, persistent hashed-cookie sessions, product-specific validation.
- Installable PWA shell, SVG Orbit emblem and SVG favicon, Oxanium/Inter font stack. PWA PNG icons rendered from the vector mark for platform compatibility.
- One product-adaptive sidebar; product switch changes the available module navigation.

## Commands

```sh
npm install
npm run build
npm start
```

Local optional development: copy `.env.example` to `.env` and run `npm run dev`. Without `DATABASE_URL`, development uses `nova.sqlite` (never used in production). The local development site is `http://localhost:3000`. `npm run build` validates source syntax and relative imports. It does not bundle or transpile the web modules.

```sh
npm test
```

The built-in test runner exercises domain algorithms and live HTTP endpoints with isolated SQLite databases. A lightweight DOM construction test exercises all product screen factories; it is NOT a real browser test. The optional PostgreSQL smoke test requires `TEST_DATABASE_URL` targeting a disposable test database, never your live database.

## Release status

This is a broad working alpha, not completion of every item in the master roadmap. Real money, paid marketplace checkout, licensed payment integrations, proprietary AI training, native health APIs, continuous background GPS/steps, wearable swimming and reliable closed-app reminders are not enabled. External AI, WebRTC calls, foreground sensor/camera functions, production PostgreSQL and PWA installation require live verification. Course discovery is a curated starter library and source directory, not a full internet crawler. Supplier records and margin calculations work; supplier order dispatch and courier tracking are not integrated. Read the coverage matrix before public use.

Production registration defaults to closed. Use a controlled test cohort and non-sensitive test data until security, privacy, moderation, load testing and service integrations are reviewed. No production credentials are included.

### Health 1
Activity recorder is independent of route changes in the signed-in app. Account-scoped local drafts recover paused and can be retried safely. See `docs/HEALTH-1.md` for limitations, coaching templates and the native background-tracking roadmap. No external AI API required.

### Health 2
Recovery-aware NOVA Quest, stable-cycle camera repetition counting, individual workout sets and routines, weekly training planner and rule-based coach scheduling. No new dependency or AI key. See `docs/HEALTH-2.md` for validation and limitations.

### Health 3
Nutrition labels and meal planning, hydration and sleep goals, measurement trends, wellness reporting and device readiness. See [HEALTH-3.md](docs/HEALTH-3.md). No external AI key or new SQL migration. Native background recording and device connections remain pending.

### Connect 1
Responsive messaging workspace, conversation preferences, replies, edits, reactions, public channels and blocked-account controls. See [Connect 1 release notes](docs/CONNECT-1.md). End-to-end encryption is not implemented.

### Store 1
Unified physical and digital catalog, category filtering, editable listings, wishlist and cart refinement, free download library, purchase-linked ratings and supplier margin estimates. See [Store 1 release notes](docs/STORE-1.md). Paid and physical checkout remain disabled.

### Meet 1
Private one-to-one meeting invitations, scheduled call rooms, audio/video mode, invitation acceptance, meeting history and revised media controls. See [Meet 1 release notes](docs/MEET-1.md) for migration and limitations. Legacy open rooms are closed during migration. Group calls, production-grade identity encryption and live device testing remain pending.

## Native Life OS mobile candidate

See [mobile setup and acceptance](apps/life-os-mobile/README.md) and [Mobile 1 backend notes](docs/MOBILE-1.md).
