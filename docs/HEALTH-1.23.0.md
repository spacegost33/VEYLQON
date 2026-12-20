# NOVA Health 1.23.0 • Android 34

This source candidate uses Android versionCode 34 and the previous package name and signing workflow. Deploy server and mobile together. New tables are created by server startup. No new signing keys or Google Maps billing settings are needed.

## On-device checks before release

1. Upgrade the installed app using the same Android signing key. Check existing account and profile, then open Home, scroll, visit another tab, and return. Reload the app in airplane mode. Dashboard snapshots are per account for up to 24 hours. Media caching is limited to memory. Storage & downloads refreshes selected JSON data, excluding map tiles. Offline history omits GPS coordinates.
2. Record a known outdoor loop. Watch the GPS status, tap the bottom strip, verify elapsed time, current and average pace, then pull down at the top of the stats list. Pause and resume. Compare track and splits with the known loop. Repeat with the phone locked, internet off, and after a signal gap. Test on the actual device with its normal battery settings. A map tile outage must not prevent saving. The upper bound is 12,000 accepted fixes or 24 hours, whichever arrives first. Stop and save at the limit.
3. Save offline, start another workout, reconnect, open the queue and retry. Check one activity and one feed post per session. Retries run while the app is active. Clearing dashboard cache should leave pending workouts untouched. Do not clear Android app data or uninstall while uploads are pending.
4. Add a weekly calendar event and change its title. Check next month and local reminders. Reminders are approximate, scheduled on this device when saved. Reboot, logout and changing devices may require rescheduling.
5. Test sharing with two mutual NOVA accounts and a third unauthorized account. Use a prearranged test and inform the contact before testing SOS. The sender must keep the app foregrounded with GPS and internet. Recipients should open Profile → Live safety and check the timestamp. Check revoke, stop and expiry. Only the most recent position is shared. SOS creates an in-app notification only. No SMS, emergency dispatch or guaranteed delivery. Do not rely on this for emergencies.
6. Check device permissions on Android 14+. Health Connect integration reads the latest sample for each supported data type when requested. It does not write or continuously import workouts. Pair compatible Bluetooth LE heart rate monitors through Android, then select the sensor. GPX/TCX imports store unverified metadata only.
7. Test novahealth://analytics, novahealth://calendar, novahealth://record, novahealth://groups, novahealth://safety and novahealth://post/<uuid>. Confirm that denied posts remain inaccessible.
8. Test logout and switching accounts on the same device. Check private feed access, saved routes, calendar, profile and queue isolation.

## Distribution

Run NOVA Health Android APK from GitHub Actions on main. Download the artifact, extract the APK, test the signed upgrade and publish only after acceptance. The existing updater expects tag health-android-v1.23.0 with NOVA-Health-1.23.0.apk. Check the deployed release endpoint after publishing.
