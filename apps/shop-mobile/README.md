# VEYLQON Shop Android development candidate

Uses the existing VEYLQON accounts and Shop APIs. No EAS dependency, GPS, background agent, SMS, camera, contacts, payment or delivery permission. Nearby discovery uses manually supplied PIN/locality. Local retailers arrange their own delivery; supplier-direct dropship automation is planned only after partner integration. Free digital checkout is functional; the secure digital file opens through the web account/library.

## Build and test
- `npm ci`
- `npm test`
- `npx expo export --platform android`
- `npx expo prebuild --platform android --clean --no-install`

The GitHub Actions workflow `veylqon-shop-android.yml` runs on main and supports:
- `preview` (default): separate `com.veylqon.shop.preview` development package, standalone release-mode JS bundle and Android debug signer. Artifact is **not** a production release. A later preview may require uninstalling an old preview if its debug certificate changed; no production package is affected.
- `production`: only with dedicated permanent signer credentials and expected SHA-256; package `com.veylqon.shop`, version 1.35.1 / 13305. Artifact `VEYLQON-Shop-1.35.1.apk` is not automatically published. Preserve the same signer for updates.

Before running the app against a Cloudflare API, apply the additive Shop PostgreSQL migration. See [product requirements and migration](../../docs/VEYLQON-SHOP-REQUIREMENTS.md).

For a future production build configure these repository secrets privately:
- `VEYLQON_SHOP_ANDROID_KEYSTORE_BASE64`
- `VEYLQON_SHOP_ANDROID_KEYSTORE_PASSWORD`
- `VEYLQON_SHOP_ANDROID_KEY_ALIAS`
- `VEYLQON_SHOP_ANDROID_KEY_PASSWORD`

Set repository variable `VEYLQON_SHOP_SIGNER_SHA256` to the certificate SHA-256 for the dedicated Shop key. Never commit the keystore, password, or Base64 credentials; keep a secure encrypted backup. The workflow verifies the exact package, version and approved signer and fails if Shop unexpectedly requests sensitive permissions.

No production build, public APK registry entry, provider payment or customer-address collection is enabled by this code alone.
