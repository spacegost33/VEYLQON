# Standalone AIR: VEYLQON Health inbox messaging (beta)

This separate feature is available to the signed-in, verified VEYLQON account. Open AIR settings, connect your account, then enable **VEYLQON inbox messages**. The grant is tied to that account and revoked on disconnect. It is separate from Android SMS drafts, model/cloud answers, and phone Accessibility controls.

Say **“send VEYLQON message to @rohan saying I'll arrive at six.”** Or use the exact displayed name. AIR searches the existing VEYLQON Health social people endpoint using the authenticated account. It only prepares a draft when the visible result is an exact verified username or a single exact visible display name from a search result that is not capped. If there are multiple, fuzzy, capped, hidden or missing results, no message is sent; AIR asks for the exact @username. It may show possible names and handles for you to choose and dictate again.

On-screen confirmation shows the recipient's name, @username and exact message text. Select **Send message** to authorize one authenticated POST to the existing Health inbox conversation endpoint. Cancel or backgrounding AIR before confirmation prevents sending. Direct messaging still requires mutual following or an accepted message request and respects blocks; AIR does not send an automatic request to bypass a forbidden conversation. Recipient names and message bodies stay in temporary memory during review; no draft/recipient history is persisted or shared with the AI model. The sent message is recorded by the normal VEYLQON Health inbox according to its existing policies.

The message ticket is single-use. AIR does not repeat or fall back to another send request on timeout, missing/invalid acknowledgement, connection interruption or server rejection. If delivery cannot be confirmed, check the Health inbox before manually starting a new request.

This uses the existing authenticated API and no extra service secrets. Tests use mock authenticated HTTP requests only; authenticated beta phone testing remains required. This does not add third-party Instagram/WhatsApp DM automation or general accessibility-based sending.

## API

- GET /api/health/social/people?q= (existing user-visible search; no contact lists).
- POST /api/health/inbox/threads/:id with exact JSON body text. Server is responsible for account authentication, mutual following/accepted message request and block checks.
