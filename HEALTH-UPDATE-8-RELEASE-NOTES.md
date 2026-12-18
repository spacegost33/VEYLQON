# NOVA Health Update 8 — Clubs foundation

- Authenticated club creation, public discovery, membership requests, owner approval/rejection, leave and soft-delete.
- Enforces a maximum of three active memberships and a founding requirement of 15 accepted members within 14 days.
- Club events with owner-only creation and public/member visibility checks.
- Expiry is checked at server startup and on club API requests; a scheduled cleanup job is still recommended for guaranteed wall-clock expiry.
- Existing workout records are never deleted by club deletion.
- Mobile Groups screen connects to the new API; requests and events are not push-notified.

## Not implemented in this update

Club posts, group chat, global leaderboards, external event registration, admin promotion, abuse moderation and background scheduled expiry worker. Production device build and multi-user concurrency tests remain pending.

## Deployment

Deploy the updated server before testing Groups. Existing DATABASE_URL is used; additive tables are created at server startup. No new environment variable is required.
