# Admin Android candidate verification
Tested isolated copy of this source, no production service changes.
- Exact lock install: npm ci completed, 574 packages, postinstall pinned react-native-webview 13.16.0 native guard applied successfully.
- Node URL/security tests: 3/3 passed, including 18 screen routes plus directory root, explicit external schemes, credential/query URLs and normalization attempts.
- JDK17 standalone Java compile/run: 19 legal admin URLs accepted; 17 hostile/malformed URLs denied. Native dependency hardening validated on two consecutive applications to an isolated copy of the actual 13.16.0 package.
- Expo Android production JS export completed (588 modules, Hermes bytecode v96, 1,726,136 bytes). SHA-256: 2f8ad7622e014a3358b0a560f25db95fdf243b2937f2889510b1ddf65b5dc255.
- Expo Android --clean --no-install prebuild completed. Generated application ID com.veylqon.admin, code 1, version 1.0.0, label VEYLQON Admin. Parsed generated main manifest: INTERNET only; optional device permissions explicitly marked tools:node=remove; allowBackup=false and usesCleartextTraffic=false. Dependency manifest inspection found only INTERNET plus read/write storage already removed by app manifest.
- Local cloud workspace was storage-constrained, so installation/export/prebuild were completed in isolated temporary workspace. No production signing secrets, device, deployed backend credentials or actual APK assembly were used.
- Final merged manifest and release signature must pass the included GitHub Actions assertions. Native Gradle compilation, actual handset startup, remote admin login/MFA/authorization, and install-over remain unverified until the release workflow/device test. No production deployment or Git push performed.
