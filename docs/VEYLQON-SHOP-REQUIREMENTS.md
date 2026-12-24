# VEYLQON Shop: hybrid commerce product requirements — first development build

## Product decision
VEYLQON is a marketplace, **not a courier/driver service**. The first catalogue combines:
* VEYLQON's own supplier-direct (dropshipping) items. Future authorized supplier APIs dispatch directly to the customer's confirmed delivery address.
* Approved small local retailers selling products and arranging delivery to customers themselves. Search is by a manually entered Indian PIN code or exact shop locality; no automatic GPS collection.
* Existing digital products. Existing free digital checkout, account-isolated file access and verified-download reviews remain working.

The first development build has the catalogue and retailer approval system, not fake checkout/shipment claims. No payment or physical order is created. Bare catalogue prices are not payment requests.

## First-slice requirements implemented
| Role | Workflow |
|---|---|
| Buyer | Sign in to the VEYLQON account; browse or explicitly search PIN/locality, view seller name, fulfillment type, quantity, catalog price; wishlist/cart, free digital checkout and order library. |
| Local retailer | Submit shop name, locality, store PIN and 1–20 service PINs. Optional business address is an already-public commercial shop only; explicitly confirm, never import the user's residence/account address. Admin manually reviews application before physical listing publication. Update stock and pricing, archive/reactivate listings; updated profile must be re-reviewed. |
| VEYLQON operator | Existing restricted admin account is allowed to publish supplier-direct catalogue items. Sourcing records remain private and manual. No supplier is contacted or paid automatically. |
| Admin | Review pending/approved/rejected/suspended applications with manual verification check. Rejection/suspension needs a note visible to the retailer; stale review revisions cannot approve changed information. No bank, identity-document, residence or customer address collection in this slice. |
| Android preview | Dedicated VEYLQON Shop app, authenticated HTTPS session, email verification gate, secure session storage, Discover/Wishlist/Cart/Orders/Seller/Profile, no location/contacts/mic/accessibility permissions. Buyer free digital item acquisition is functional; downloading the file opens the secure web digital library (sign in separately). |

PIN matches either declared shop location or an explicitly declared retailer delivery PIN. Locality is an exact normalized text match, not a radius calculation or guarantee of real-time delivery. Admin approval indicates the human administrator reviewed the details, not an automated legal, payment or identity verification. An optional storefront address must be manually verified as an already-public commercial address before approval. Do not collect an undisclosed or home address.

Legacy physical or dropship listings are retained and hidden from public buyers until their owner explicitly reactivates them under the new retailer/operator rules. Existing digital listing records, order histories, carts and wishlist entries remain intact; unavailable items stay removable. A catalogue-only item cannot create a physical sale. No existing package or signing identity is changed; the coordinated candidate increments existing app versions without overwriting public releases.

## Future commercial system requirements (not enabled)
Before accepting physical or paid digital orders:
1. **Seller onboarding:** choose actual business verification process and required consent, rules for prohibited items, seller agreement including prices/fees/taxes, customer support, returns, cancellation and refund responsibilities; protect private verification documents and only collect after lawful requirements are confirmed.
2. **Payments:** select an actual supported gateway; server-side authoritative total calculation and checkout idempotency, verified authenticated callbacks/webhooks, order state machine, reconciliation, payout/refund support and audit logs. Never trust client-provided payment status or prices. No gateway credential is embedded in Android/web.
3. **Order confirmation and privacy:** buyer enters delivery address only at checkout with consent; separate purchase and fulfillment records per seller, stock reservation and immutable line snapshots. Share only the recipient details necessary for the confirmed order with the assigned, authorized retailer or supplier. Do not publish addresses in catalogue or analytics or expose one seller's orders to another. Provide deletion/export/retention policy appropriate to actual obligations.
4. **Retailer fulfillment:** retailer handles the delivery arrangement and supplies truthful dispatch/completion information. No VEYLQON driver dispatch, driver fleet, invented GPS tracking or automatic "delivered" status. Buyer cancellation/return/refund and dispute-resolution flow must be designed before money moves.
5. **Supplier-direct:** integrate authorized supplier APIs after selection and commercial agreement; map product/SKU/variant and stock, supplier quotes, destination eligibility, supplier order API idempotency, signed webhooks and tracking status originating from supplier. Retry only known idempotent operations. No fictitious stock or shipping event.
6. **Product detail:** real seller-uploaded images with moderation, variants, optional SKU and quantity/cart, stock races/expiry, search/pagination at larger scale, product lifecycle and abuse reports, customer support.
7. **AIR:** discover/compare products, find approved nearby retailers and read account-scoped order status. No paid order or external communication without explicit user confirmation and actual validated integration. No automatic payment; only permitted address/fulfillment access.
8. **Release:** complete end-to-end payment sandbox + actual partner fulfillment tests, return/refund tests, security/privacy review and real phone tests; do not publish production APK until authorized and verified.

### Intended order states
Draft cart → merchant-reviewed quote → authorized payment pending → payment confirmed → authorized assignment to the actual seller/supplier → seller/supplier reported fulfillment → buyer acknowledgement or verified completion; explicit cancellation, return requested, refund pending/refunded and dispute states. This is a **future design**, not a live state engine in this slice.

## Technical migration and deployment
* Stable service and route ID: `store`; displayed name: VEYLQON Shop. Native IDs: `com.veylqon.shop.preview` (test) and `com.veylqon.shop` (future signed production). Version 1.33.4, versionCode 13304. The preview package is distinct and must not be published as the production app.
* API additions: `GET/POST /api/store/seller-profile`, `GET /api/store/admin/sellers`, `PATCH /api/store/admin/sellers/:owner`, `GET /api/store/listings?pin=...&locality=...`, `GET /api/store/saved`, `GET /api/store/digital-files`. Existing cart/order/review/listing route IDs remain stable.
* SQLite/Node autoMigrate creates additive `nx2_shop_sellers` and `nx2_listings.fulfillment`. Cloudflare Worker uses restricted PostgreSQL and does not run schema DDL. **Run `worker/migrations/veylqon-shop-v1334.sql` against the intended VEYLQON database as the owner before deploying code.** Replace the role placeholder with the existing restricted production/beta Hyperdrive login for that database only. Do not grant ownership or credentials to the Worker. Back up first; SQL is additive/idempotent. Verify the table and column with the owner and confirm Worker access after running. Do not run against a different product's or the legacy NOVA database.
* Web entry routing: in the combined patch permit Shop operation sections alongside the existing hub rather than remapping Shop routes to overview-only; marketplace can show "Coming soon" while no reviewed public APK exists. Existing public app downloads unchanged.
* No state mutation, customer contact, supplier order or publication occurs by applying the local candidate alone.

## Release checks
App build via GitHub Actions workflow `VEYLQON Shop Android APK`, no EAS. Initially dispatch preview, verify backend migration before any signed-in phone calls. Test seller application, admin review, local search, stock edit, cart, wishlist, order/free download, account revocation, no sensitive permissions, and attempted forbidden physical checkout. Production workflow requires dedicated permanent Shop signing key and exact expected certificate SHA-256. Keep preview artifact private during development; only publish production artifact named `VEYLQON-Shop-1.33.4.apk` under `shop-android-v1.33.4` after actual testing/launch approval and registry integration.
