# NOVA Health Update 12 — Calendar & Analytics

Version 1.12.0, Android version code 23. Cumulative snapshot from Update 11.

## Implemented
- Authenticated calendar list endpoint `GET /api/health/calendar?month=YYYY-MM`.
- Create dated training session `POST /api/health/calendar`, validating title, date, start/end, sport and optional weekly repeat. Conflicts on the same day return 409 until `confirmConflict:true` is sent.
- Delete owned entry `DELETE /api/health/calendar/:id`. Workout records are independent and never deleted by calendar operations.
- Mobile calendar month navigation, entry creation and deletion, server errors and conflict confirmation.
- Mobile monthly activity analytics with sport filter, session count, distance, active days, minutes and daily distance list, computed from synchronized activity records.
- Monthly summary and calendar input tests.

## Explicit limitations
- Month calendar is a chronological list, not a graphical month grid. Existing Consistency screen retains its month grid.
- The mobile UI creates one-off sessions; backend accepts weekly recurrence but the UI does not expose it yet.
- No calendar push reminders, external export, Coach schedule sync, drag-and-drop, or PDF export.
- Analytics is local aggregation of synchronized records; it does not certify GPS or compute physiological recovery.
- Cross-device concurrent calendar insertions can race; conflict detection is not transactional.
- No APK compiled or on-device testing performed. Backend deployment is required for calendar endpoints.
