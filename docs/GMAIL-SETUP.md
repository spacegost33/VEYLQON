# Set up Gmail for NOVA-X account email

NOVA-X uses a single Gmail mailbox for Android verification codes, web verification links and password resets. Only the mailbox owner grants Google access. Users can register with any supported email provider. The backend uses Google's HTTPS API and the send-only scope. No Google password, app password, domain purchase or Android credentials are needed.

## Install the full source ZIP in Termux

Use this block only if you have not yet overlaid the update. It checks the current branch, working tree and source commit before extracting. If it stops, inspect its message before continuing. No push occurs here.

```sh
(
  set -e
  cd ~/NOVA-X
  zipfile="$HOME/storage/downloads/NOVA-X-Gmail-API.zip"
  test -f "$zipfile" || { echo "ZIP missing from Downloads"; exit 1; }
  test "$(git branch --show-current)" = main || { echo "Switch to main first"; exit 1; }
  test -z "$(git status --porcelain)" || { echo "Local changes found. Stopping."; exit 1; }
  git pull --ff-only origin main
  test "$(git rev-parse HEAD)" = 335ec0bd3f5868176a64f378431accfbb6c11cbf || { echo "Different version. Stopping."; exit 1; }
  unzip -tq "$zipfile"
  unzip -oq "$zipfile" -d "$HOME"
  git status --short
  git diff --check
)
```

## 1. Prepare the support mailbox

Use your NOVA-X support Gmail account in [Google Cloud](https://console.cloud.google.com/). Enable [two-step verification](https://myaccount.google.com/security) for that account and check your recovery options.

1. Create or select a dedicated project named **NOVA-X Mail**. Confirm that the project selector still shows it at each step.
2. Open [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) and select **Enable**.
3. Open [Google Auth Platform](https://console.cloud.google.com/auth/overview). Select **Get started** if prompted. Set the app name to **NOVA-X Mail**, choose the support mailbox as the support and contact email, and select **External** for a personal Gmail account. Review Google's terms before accepting them.
4. Under **Audience**, while testing add the support mailbox under **Test users**. Recipients do not need to be test users.
5. Under **Data Access → Add or remove scopes**, select and save only `https://www.googleapis.com/auth/gmail.send`. It allows sending without inbox reading.
6. Under **Clients → Create client → Desktop app**, name the command-line client **NOVA-X Mail Setup**. Download the client JSON while it is available. This client is used by the setup script on your device. Do not select Android or put the credentials in the APK.

**Before public launch**, review [Google's sensitive scope requirements](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification). External projects in Testing get Gmail refresh tokens that [expire after seven days](https://developers.google.com/identity/protocols/oauth2#expiration). Move the relevant project to **In production** when ready, meet any Google verification requirements, and authorize again with `--replace` to obtain a fresh token. Publishing the OAuth project is separate from releasing an APK. Only approve your own project and intended scope.

## 2. Authorize in Termux

Keep credentials outside the repository. Save the downloaded JSON as `nova-gmail.json` in Android Downloads. If Termux lacks shared storage access, run `termux-setup-storage` once and grant access. Use Node 22.16 or a current Node 24 release. Replace `your.sender@gmail.com` below with your actual support address.

```sh
(
  set -e
  cd ~/NOVA-X
  mkdir -p -m 700 ~/.config/nova-x
  mv -i ~/storage/downloads/nova-gmail.json ~/.config/nova-x/client.json
  chmod 600 ~/.config/nova-x/client.json
  node scripts/setup-gmail.mjs your.sender@gmail.com ~/.config/nova-x/client.json
)
```

Keep Termux running. Chrome should open automatically. If needed, open the printed link in your regular browser on the same phone within five minutes. Verify the selected account, project and send-only access. The script uses a random local port on 127.0.0.1, a state check and PKCE. After Google redirects back, return to Termux and wait for the success message. The script stores four values in `~/.config/nova-x/gmail.env` with owner-only access. It does not print the refresh token.

Send a real test only to your own mailbox when ready.

```sh
node scripts/setup-gmail.mjs --test
```

Check the sender and the **NOVA-X Gmail API test** message in Gmail, including **Sent** and **All Mail**. If the sender differs from your support address, authorize the correct account with `--replace`. This first test checks Gmail from Termux. It does not test Render.

## 3. Deploy the code yourself

Run the following from the project after checking the changes. The ZIP is based on GitHub main at `335ec0bd3f5868176a64f378431accfbb6c11cbf`. It contains all files tracked there. Don't overwrite new work if your project has moved on.

```sh
cd ~/NOVA-X
git status --short
git diff --stat
npm run build && npm test
```

The checks use Node with its built-in SQLite module. A missing disposable PostgreSQL URL skips one optional test. If your Termux build lacks that module, GitHub CI can run these checks on Linux. When you have reviewed the 17 source, configuration, documentation and test changes, use the following block. This is the only step that pushes code. Keep Google credentials out of Git.

```sh
(
  set -e
  cd ~/NOVA-X
  git add -- .env.example .gitignore README.md package.json render.yaml
  git add -- docs/ALPHA-2-UPDATE.md docs/DEPLOYMENT.md docs/NOVA-HEALTH-AUTH-IMPLEMENTATION.md docs/GMAIL-SETUP.md
  git add -- scripts/setup-gmail.mjs server/core/auth.js server/core/gmail.js server/core/identity.js
  git add -- tests/gmail-fixture.mjs tests/gmail.test.mjs tests/identity.test.mjs tests/test-env.mjs
  git diff --cached --check
  git diff --cached --stat
  git commit -m "feat(auth): send NOVA-X verification and recovery mail through Gmail API"
  git push origin main
)
```

If Git rejects the push, fetch and inspect the remote changes. Avoid force pushing. The Android workflow is manual. Wait for the backend deployment and mail checks before starting that workflow.

## 4. Configure the Render web service

In [Render](https://dashboard.render.com/) select **nova-x-ecosystem → Environment → Edit**. Leave your existing database, admin and other service credentials unchanged. Keep registration closed initially. Confirm the latest Gmail backend commit is deployed.

On a private screen, display your four settings only when you are ready to paste them into Render.

```sh
cat ~/.config/nova-x/gmail.env
```

Use **Add variable → Import from .env** for these four lines, or enter each value separately. Avoid screen sharing, screenshots, clipboard history and chat. These settings belong only on the web service, never in a public file, Expo, the mobile application or a GitHub workflow.

| Key | Value |
| --- | --- |
| `GMAIL_SENDER` | Exact Gmail address you authorized |
| `GMAIL_CLIENT_ID` | Generated setting |
| `GMAIL_CLIENT_SECRET` | Generated setting |
| `GMAIL_REFRESH_TOKEN` | Generated setting |
| `APP_ORIGIN` | `https://nova-x-ecosystem.onrender.com` if that is still your public web origin, with no trailing slash or path |
| `NODE_ENV` | `production` |
| `REGISTRATION_ENABLED` | `false` during setup |

Save and deploy. If auto-deploy is disabled, manually deploy the latest GitHub commit. The blueprint leaves the registration switch under dashboard control. Use a private browsing window to open [session status](https://nova-x-ecosystem.onrender.com/api/session). Expect `emailDelivery: true` and `registration: false`. The email flag checks configuration only.

## 5. Check actual delivery from Render

1. On the website, use **Forgot password** once for an existing NOVA-X test account you own. Check that the email reaches that inbox and the link opens the correct website. You need not change your password. The page intentionally gives the same response for unknown accounts. If you have no existing account, use a controlled sign-up during the next step to test.
2. After you confirm delivery and are ready for public sign-ups, set `REGISTRATION_ENABLED=true` and select **Save and deploy**. This switch opens sign-up across the ecosystem. Check that both session flags are true.
3. Register a new test user with a different email address you control. Web registration sends a verification link. NOVA Health v1.18.0 sends a six-digit code valid for ten minutes, with five attempts and a 60-second resend interval. If sending failed after account creation, sign in with the same account and request a fresh code. Do not register it twice.
4. Verify the code in the app. Sign out and back in, then test the same identity on the website. Close registration again if delivery fails. This backend change alone needs no Android rebuild. An older installed app still needs the v1.18.0 APK for the new registration interface.

## Troubleshooting

- **Access blocked**. Check the selected project and account, OAuth audience, test users and consent status. Do not approve a different project or grant mailbox read access.
- **Invalid client or grant**. Reauthorize with the command below. Replace the four private values in Render and redeploy. A refresh token can be revoked or expire even outside Testing.
- **API disabled or insufficient permissions**. Enable Gmail API in the same project as the OAuth client and authorize the send scope.
- **Too many requests**. Wait before retrying. Review [Gmail sending limits](https://support.google.com/mail/answer/22839) before opening a large rollout. The API does not remove mailbox limits.
- **No mail**. Check Gmail Sent, the recipient's spam folder, and the sanitized Gmail API errors in Render logs. A successful API response does not guarantee inbox placement.
- **Credential exposure**. Revoke the app's access from [Google Account connections](https://myaccount.google.com/connections), rotate exposed credentials and reauthorize. Keep the JSON and token file private. Clear any copies left in shared Downloads.

```sh
cd ~/NOVA-X
node scripts/setup-gmail.mjs your.sender@gmail.com ~/.config/nova-x/client.json --replace
node scripts/setup-gmail.mjs --test
```

References include [Google's desktop authorization flow](https://developers.google.com/identity/protocols/oauth2/native-app), [OAuth consent configuration](https://developers.google.com/workspace/guides/configure-oauth-consent), [Gmail API sending](https://developers.google.com/workspace/gmail/api/guides/sending) and [Render environment settings](https://render.com/docs/configure-environment-variables).
