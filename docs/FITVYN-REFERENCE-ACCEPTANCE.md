# Fitvyn Android redesign — reference coverage and acceptance

Source: user-provided 4-minute screen recording, reviewed at one-second intervals. The recording contains examples of other people's accounts, routes and activities. Those examples must never be seeded into Fitvyn or used in screenshots. The implementation uses existing VEYLQON identities, records, routes, consent filters and Fitvyn's own branding and copy.

| Reference interval | Intended workflow | Acceptance check |
| --- | --- | --- |
| 00–48s | Home, activity feed, weekly snapshot, goals and streak cards, profile, messages, search | Empty, loading and populated states; real account data, working feed interactions; separate profile/settings; no private feed or route exposure |
| 49–96s | Route discovery, filters, location permissions, route preview and saved routes | Location disabled and denied states recover; route filtering and map controls use actual available data; no synthetic paths or crowdsourced heatmaps |
| 97–122s | Workout, Start Run/Walk, sport selector | Start/pause/resume/end on supported GPS activities; distinct articulated run/walk animation and a rotating motivational save confirmation after actual persistence; non-GPS sport labels explicitly manual; no false GPS metrics |
| 123–156s | Groups, challenges, clubs and events | Join/leave real challenges and clubs; actual list and filter results; honest empty states and verified progress |
| 157–189s | You, progress, workout plans, activity history/search | Select past weeks and display only actual metrics; training generation gated server-side; searchable activity list, owned activity controls |
| 190–209s | Settings, membership, training plan choices, appearance/privacy and integrations | Real membership terms from server; coupon quote and free activation; only connected/integrated devices advertised; consent and settings preserved |
| 210–240s | Profile, tabs and statistics, routes, best efforts, trophies and weekly chart | Owner can edit public profile and privacy; permitted public data only for other profiles; no fabricated achievements or records |

## Admin and revenue acceptance
- The ordinary account does not see an admin entry. The initial Fitvyn administrator is provisioned using the controlled SQL bootstrap for an existing verified identity. No signup form can choose the administrator role.
- Access requires mandatory authenticator enrollment and password plus fresh authenticator code. MFA state belongs to the current authenticated session, expires, and locks when leaving the workspace. A new admin invitation requires independent fresh MFA; recipient must enroll a separate authenticator.
- Dashboard shows aggregate verified revenue and membership counts, offers and coupons, operator accounts and administrative event logs. It has no endpoints for inspecting private athlete data or editing other users' records. The normal social/profile APIs still enforce existing audience choices.
- Initial ₹10 membership amount and term are administrator-configurable. Discounts support fixed rupees or percentage, 100% free, first-time/all-eligible targeting, expiry and usage limits. Coupon redemption and entitlement are server verified. No payment is taken until a verified live payment integration is configured. Do not treat coupons as paid revenue, or simulated payments as real money.
- Real Android checks after signed install: location permissions, screen-off GPS, background notification, interrupted session restore, battery saver, clock/pace distance quality, account switching, back navigation, light/dark, all key tap paths. There is no physical-device success claim until these are tested. Verify original application ID and signing are unchanged before publishing.

This checklist describes required outcomes, not a claim that every feature or external provider has already passed validation. Review the final release notes and actual tests for implemented scope and remaining dependencies.
