# GroomX Development Changelog

## 2026-12-23

### Phases 5-8 combined implementation

- Confirmed the landing-page notification centre uses existing Supabase notification APIs.
- Added signed profile-photo URL caching and cache invalidation.
- Added force-cache hints for profile images.
- Improved narrow-screen admin heading/header wrapping.
- Added a shared password visibility component to customer, partner, and recovery password fields.

### Admin navigation tab sizing fix

- Fixed horizontal tab stretch/overlap behavior.
- Stabilized tab height and minimum width.
- Added selected-tab scroll positioning.

### Admin directory tab overlap fix

- Added a dedicated navigation wrapper with fixed height and stacking isolation.
- Added bottom spacing before directory content.
- Preserved all five tab dimensions and horizontal scrolling.

### Global Admin Search

- Added secure cross-category admin search backend and UI.
- Added grouped customer, partner, and business cards.
- Reused partner/shop approvals and added reversible shop rejection.

### Phases 10-11

- Added root combined and health-check local development scripts.
- Added backend uptime to the health endpoint.
- Generated Expo Android branding assets from the supplied GroomX logo.
- Updated icon, adaptive icon, splash, favicon, and notification icon configuration.

### Phase 4 — Reliable Push Notifications

- Added mark-all-read and individual archive/delete APIs for customer and partner notifications.
- Added notification bell and unread badge to the authenticated Discover header.
- Added customer/partner mark-all and delete controls.
- Added push-token deactivation during logout.
- Added booking-expired notification event support.

- Added high-priority Expo Push message fields.
- Added Expo push receipt polling and invalid-device token cleanup.
- Re-registered customer and partner push tokens on app resume.
- Added optional `GOOGLE_SERVICES_JSON` Expo Android configuration.
- Documented Android FCM credential files as ignored secrets.
- Backend tests, backend/frontend type checks, frontend lint, Expo config, and diff checks passed.
- No live Android push delivery or native credential verification was performed.

### Phase 3 — Fix Booking Availability and Chair Capacity

- Replaced exact-start-only availability capacity counting with interval overlap counting.
- Prevented proposed bookings from extending past a shop's closing time.
- Added an additive migration that locks the shop row and rejects overlapping overcapacity bookings.
- Included checked-in bookings in active availability.
- Added immediate customer-slot refresh through Supabase booking Realtime changes.
- Added the `bookings` table to the pending migration's Realtime publication block.
- Added an overlapping-duration unit test.
- Backend tests, lint, TypeScript, and migration dry-run completed.
- The migration was not applied and live concurrency was not tested.

### Phase 2 — Fix Partner Shop Schedule Persistence

- Replaced the failing generic shop-profile request guard with shared payload validation for `phone` and `openingHours`.
- Added exact schedule field and open/closed time validation.
- Updated partner shop edit drafts to canonical Monday-to-Sunday order.
- Cleared opening and closing times when a weekday is closed.
- Added backend normalization so closed weekdays persist with null time values.
- Added browser-payload, closed-Sunday, stale-time, and invalid-range regression tests.
- Updated the save flow to re-fetch the shop after a successful PATCH.
- Passed backend tests, backend TypeScript, frontend lint, frontend TypeScript, and `git diff --check`.
- No database migration or production change was applied.

### Phase 1 — Complete Project Audit and Baseline

- Inspected branch `arjun-dev`, aligned at commit `be16900`, with a clean working tree.
- Added the initial `docs/development/` continuity documentation set.
- Completed source audit of frontend roles, backend routing, Supabase migrations, booking logic, notification logic, and Expo configuration.
- Verified 13 local migrations match 13 remote migrations.
- Verified frontend lint, frontend TypeScript, backend tests, backend TypeScript, and Supabase migration dry-run status.
- Made no application, database, deployment, or Git history changes.

## 2026-12-30

### Production OTA runtime compatibility

- Published Android production OTA group `7892b9a7-0b6d-4120-b91e-71c6d7ef6397` targets runtime `1.0.4`.
- The latest finished Play Store Android build found in EAS is version/runtime `1.0.3` (version code 6), so it cannot receive the `1.0.4` update.
- Compared current dependencies with the latest existing runtime `1.0.3` OTA source; Expo, React Native, and native module dependencies match.
- Published current Android frontend bundle as production OTA group `2d47a7e5-43cc-4284-86be-b431532d3a6c` for runtime `1.0.3`, without creating a new AAB.
- Temporarily set `frontend/app.json` runtime version to `1.0.3` for the publish, then restored the `appVersion` policy. No lasting runtime configuration change remains.
- The OTA export and EAS publish succeeded. Physical-device receipt and UI behavior still need confirmation by reopening the app on a compatible production install.
