# AIR 2.4.1 upgrade — remaining reference workflow improvements
Apply only on the already pushed AIR 2.4 main commit
3359dabbd73b1d7d55de080913a7980757f0cdcc. No new migration required.
The original signer and com.veylqon.air package are unchanged. Version 20401.
Review AIR-DIALOGUE-AND-HEADSET.md and AIR-BROWSER-CONNECTOR-EXTENSION.md
for specifics. AIR now has bounded local conversation context, opt-in cloud
text context, streamed typed answers, experimental wired-headset voice
interruption, and a dedicated reviewed public browser workspace. Connection
return refresh and account readiness check are enabled. The existing 2.4
workflow approvals, optional provider configuration, quota, scopes and licenses
remain applicable.

Physical handset checks are mandatory: headset speech recognition during
neural audio is not guaranteed; ordinary speaker mode remains turn-based.
Live third-party OAuth/actions need real user-consented accounts and supplied
operator keys. Browser opens reviewed public pages in Android's browser;
it cannot take over arbitrary sites, sign in as a user, bypass challenges,
read private cookies, or automatically click forms. No claim of fully duplex
audio or exact tutorial visual parity.
