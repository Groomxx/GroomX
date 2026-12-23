# GroomX Development Changelog

## 2026-12-23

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
