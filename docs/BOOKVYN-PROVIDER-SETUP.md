# Direct provider integration checkpoint

## Paytm PG / sandbox only
Implemented in `server/products/store/paytm-sandbox.mjs` against official Paytm documentation reviewed 2026-12-25. It is intentionally not accessible through the public Bookvyn routes and cannot set production `ready=true`.

- Initiate UPI-only INR payments using Paytm's staging transaction endpoint.
- Verify both response signatures and the signed transaction status endpoint; verify merchant ID, Bookvyn order ID, exact amount, UPI method, transaction ID, and result success.
- Verify signed form callback attributes and re-query order status; callback alone never verifies a payment. The JSON webhook receiver is not exposed or implemented; verify its exact signed-byte format and production routing with Paytm before enabling.
- Actual gateway fees are not in the documented status response; `fee:null` explicitly blocks final profit accounting until actual settlement reconciliation. No fee estimate is treated as actual fee; no refunds initiated by this adapter.
- Never configure production credentials, or log merchant key, signature, callback data, transaction token, or PII.

A dedicated test process can import the official `paytmchecksum` package after the operator reviews and installs it directly from the official distribution. Pass it as the `checksum` argument; do not substitute the synthetic HMAC test double. The staging adapter requires these server-only variables (values obtained from the merchant dashboard, never pasted into chat or mobile source):

```text
BOOKVYN_PAYTM_MODE=sandbox
BOOKVYN_PAYTM_TEST_MID=<staging MID>
BOOKVYN_PAYTM_TEST_KEY=<staging merchant key>
BOOKVYN_PAYTM_TEST_CALLBACK=<merchant-controlled HTTPS callback for staging>
```

Example for a dedicated developer test harness (not a production route; no transaction was sent during this candidate build):

```js
import PaytmChecksum from 'paytmchecksum';
import {createPaytmSandbox} from './server/products/store/paytm-sandbox.mjs';
const sandbox = createPaytmSandbox({env:process.env,checksum:PaytmChecksum});
if (!sandbox.sandboxReady) throw new Error('Sandbox disabled');
// Review the intended staging transaction before manually calling sandbox.initiate().
```

Official references:
- [Initiate transaction](https://www.paytmpayments.com/docs/api/initiate-transaction-api/)
- [Transaction status](https://www.paytmpayments.com/docs/api/v3/transaction-status-api/)
- [Checksum](https://www.paytmpayments.com/docs/checksum/)
- [Official checksum repository](https://github.com/paytm/Paytm_Node_Checksum)
- [Payment callback](https://www.paytmpayments.com/docs/payment-status/)
- [Merchant API settings](https://dashboard.paytmpayments.com/next/apikeys)

No sandbox merchant account/credentials or provider-side call were available. Mocked response shapes are documented contracts, not a real payment or proof of a successful vendor sandbox transaction.

## Qikink
[Qikink's start guide](https://qikink.com/help/getting-started/how-do-i-get-started/) confirms Open API support for custom websites. [Qikink's order guide](https://qikink.com/help/orders/place-your-sample-order/) documents the operational fields and prepaid orders. The public API documentation found at qa-server-v2 describes internal authentication and signup, not the seller custom integration contract. Third-party blog examples are not a verified merchant contract. No URL, authentication header, stock/PIN response, order-creation or callback format is invented. Qikink connector remains disabled.

Next: obtain the official merchant Custom API documentation and sandbox credentials through [Qikink dashboard](https://dashboard.qikink.com/), review SKU/variant, shipping/PIN quote availability, actual costs, idempotency, order tracking and cancellation. Do not ship a production order as a test. Note verified tracking is not universally available: [Qikink shipping guide](https://qikink.com/shipping/) states India Post lacks end-to-end tracking; such orders need appropriate manual proof/reconciliation before rewards are credited.

## Deployment gates
Both adapters remain disabled for ordinary customer checkout. Bookvyn requires real sandbox verification, payment initiation UI, server webhook routing/reconciliation, actual payment fee data, provider order dispatch and supplier stock/PIN validation before accepting any new order or payment. Keep secrets in server-managed bindings only.
