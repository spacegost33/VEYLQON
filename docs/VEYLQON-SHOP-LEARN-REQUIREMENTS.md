# VEYLQON Shop and Learn — product requirements

**Status:** Development requirements. Neither new app is a released product until signed APK, production API and end-to-end checks have passed. Existing Life OS, Health, and AIR remain independently released.

## Product principles
- One VEYLQON identity, separate native applications and web workspaces.
- Keep existing identifiers and data; changes to public names must not reset user records.
- No placeholder purchase, shipping, academic certificate, or AI capability claims.
- Use verified backend state, show offline/error/empty states, keep the primary screen lightweight for modest Android handsets.
- AIR can surface relevant information and prepare actions scoped to each product. Do not give a model unrestricted account, purchasing, file, or messaging access.

## Shop — approved hybrid business model
VEYLQON sells products sourced by dropshipping; independent small retailers can list and sell products to people nearby. The supplier or retailer fulfills delivery to the customer's requested address. VEYLQON is the marketplace, not a courier or driver fleet.

| Role | Requirements |
| --- | --- |
| Buyer | Discover products by category, search, price, seller and delivery coverage; explicitly enter PIN/locality to find nearby retailers; review product, price, stock, photos, variants, seller identity and delivery/return terms; save items, check cart, review total, pay through a real gateway when enabled, receive an order record and status, request cancellation/return/support. |
| Retailer | Account-linked seller onboarding; business/store name and verification; explicitly published commercial address or service locality, PIN coverage and delivery terms; listing and inventory management; confirmed order queue, own fulfillment, update actual status/tracking if available; return/support and sales history. |
| VEYLQON operator | Approved supplier catalog, correct supplier SKU and stock/price synchronization; order routing and dispatch directly from supplier to buyer after confirmation; audit delivery events and failed supplier orders; handle support and settlement with real provider records. |
| Marketplace admin | Review seller applications and disclosures; moderate listings, block fraud, resolve disputes, manage verified payment/refund/settlement status, and retain an audit history. |

### Scope and sequencing
1. Establish verified seller identity, controlled onboarding, catalog ownership, delivery coverage, local discovery, honest inventory and fulfillment responsibility. Keep free digital downloads working. Do not collect customer delivery addresses for an unavailable checkout.
2. Add product images/variants, cart quantities, final totals, confirmed physical orders, shipping addresses and seller/supplier order dispatch when the authorized payment and fulfillment infrastructure is ready.
3. Integrate the actual dropship suppliers and payment provider. Use server-side confirmation/verification, idempotency, inventory reservation and real supplier status; do not mark a payment or delivery successful based on a browser response or model message.
4. Expand returns, verified reviews, refund support, settlement, seller analytics and opt-in alerts. No seller payment payout or order fulfillment is simulated as live.

### Privacy and acceptance
- Nearby search takes user-entered location; no compulsory background location. Public seller info must be consented business location/service area, not a personal home address.
- Customer address is private and disclosed only to the authorized fulfilling party after real order confirmation; other sellers cannot see it.
- An unapproved seller cannot list physical goods or access another party's private records. An approved seller cannot edit another seller's inventory.
- A mismatched delivery PIN, invalid stock, unavailable product or unconfigured provider cannot turn into a real paid order.
- Automated supplier routing needs verified supplier credentials, terms and integration tests. Existing seller-managed delivery has no VEYLQON delivery fee/fleet assumption.
- Shop public marketplace card says Coming soon until a real, verified signed release is published.

## Learn — initial student-first product, extensible to general courses
Start with students who need a clear plan for exams and practice (including VTU-compatible university/semester/subject workflows); also support independent study and professional skills through curated courses. User can choose a syllabus and see progress rather than being forced into a specific institution.

| Area | Requirements |
| --- | --- |
| Onboarding/dashboard | Learner type, optional institution, program, semester, preferred language, interests, daily goal, study dashboard with actual course and practice progress. |
| Course explorer/classroom | Curated official source links, description, subject and level; enroll/save to My Learning; resume lessons, personal notes, bookmarks and completion history. Respect provider terms and content ownership. |
| Exam Center | Add subjects with university/scheme/branch/semester/code and source; list modules, dates, verified past papers, question banks, marks and source; no claim of guaranteed exam questions. |
| Practice | MCQ and written self-review, per-question answer/explanation, flashcards, mock/timed sessions when available, measured performance, review weak topics and progress. |
| Planner / resources | Assignment deadlines and optional Life OS link; learning roadmap/target; resource library, source links and personal notes. |
| AIR tutor | User-controlled AI consent; explanations in supported languages, practice questions and study plans; source links and candid uncertainty. No submission, grade or fabricated citations. |
| Content admin | Review course sources, publishing rights, corrections, abuse reporting and content visibility. |

### Acceptance
- Sign in with the existing VEYLQON account; preserve account scope and remove user data from view immediately at sign-out. Handle session expiry.
- Create/edit real Learn records; progress persists and reopens on another signed-in client.
- Practice scores reflect actual answers or clearly labeled self-assessment; flashcards and course completion use true records.
- Offline experience labels unsynced or cached state; do not claim a saved server change when it failed.
- No separate Android package identity migration for existing apps. Learn app uses its own stable package signer and GitHub Actions build.
- Show Coming soon until APK is signed, install-tested, and publicly released with live API checks.

## Shared release gates
1. Review user flows and test positive/negative account authorization cases against the application/API, then build signed APKs using GitHub Actions, unique stable package IDs and correct version codes.
2. Test install, sign-in, OTP where required, network failure, low-end performance, real API operations and sign-out on physical Android.
3. Verify the published release registry and marketplace names/links. No prior app data or production credentials overwritten. Keep paid and unverified integrations disabled.
