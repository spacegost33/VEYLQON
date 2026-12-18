# NOVA Health — Authentication & onboarding implementation (v1.18.0)

This source update adds a custom native authentication experience: launch logo + 10 rotating quotes, sign in, in-app registration, six-digit email verification, password recovery, and four-stage onboarding (sport, goal, level, optional permissions). It retains the existing recorder, local draft recovery and main application. The native registration uses the existing central NOVA-X users and sessions; accounts work across the ecosystem.

## Required Render backend environment

- `REGISTRATION_ENABLED=true`
- `GMAIL_SENDER`, `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN` — see [Gmail setup](GMAIL-SETUP.md)
- `APP_ORIGIN` — public NOVA-X web origin for password reset links
- `NODE_ENV=production`
- Existing PostgreSQL configuration unchanged

Deploy the updated server before installing this Android build. Six-digit codes are sent through the Gmail API, expire after 10 minutes, and permit at most five verification attempts per code. Resends have a 60-second minimum interval. The database migration creates `nx2_mobile_code_limits` automatically at server initialization. Existing email verification links remain valid for web users.

The sign-in screen intentionally does not offer Google or Apple login until a real provider integration is configured; those buttons would otherwise be misleading. No OAuth secrets are embedded in the app.

## Testing

1. Deploy backend, test Gmail delivery and enable registration.
2. Register a new user in the Android app with all required central-account fields (18+ age rule).
3. Check inbox for six-digit code; verify; confirm it cannot be reused.
4. Finish the four onboarding steps; force-close and reopen app, confirming returning users enter Home.
5. Sign out, sign back in using same NOVA-X identity, confirm onboarding is not repeated.
6. Test password reset and rate limiting; verify existing workout recovery still works.

## Limitations

This is a source-level implementation, not yet a visually verified installed APK. The exact generated concept image includes decorative artwork and platform-native controls that require on-device visual adjustment. Permission choices in onboarding are preferences; OS location permissions are still requested contextually by the existing recorder. Notifications are not enabled merely by selecting a preference. Existing central NOVA-X profile fields are required for registration.
