# Phase 3 — Fix Booking Availability and Chair Capacity

## A. Phase overview

- Phase number: 3
- Phase name: Fix Booking Availability and Chair Capacity
- Objective: calculate chair availability independently per time interval and prevent overlapping overbooking atomically
- Date: 2026-12-23
- Completion status: Implemented locally; migration is pending and live concurrency verification is not complete

## B. Initial problem

Booking availability counted only bookings that started exactly at the candidate slot. This could allow an overlapping service interval to consume a chair twice or report incorrect remaining capacity.

The existing atomic reservation RPC also checked exact `starts_at` values in its capacity count. A database trigger was needed to enforce real interval overlap for every active booking insert or status transition.

## C. Root cause

Availability used exact-start matching:

`existing.starts_at === candidate.startsAt`

It did not consider `existing.starts_at < candidate.endsAt` and `existing.endsAt > candidate.startsAt`.

The same limitation existed in the existing RPC count logic for some payment/approval transitions. The fix is interval overlap plus a shop-row lock serialized by a before-insert/update database trigger.

Additional runtime gaps found after the migration review:

- `getAvailability()` omitted `checked_in` bookings.
- The slot screen relied on 15-second polling and did not have an immediate booking-table Realtime subscription.
- The linked production migration history showed `20261223120000_booking_interval_capacity.sql` as not applied; the local migration source alone cannot fix production capacity.

## D. Files modified

### Modified files

- `backend/src/bookingTiming.ts`
  - Added `getRemainingCapacityForInterval`.
  - Uses half-open interval overlap rules.
- `backend/src/bookings.ts`
  - Availability now calculates the complete proposed interval.
  - Candidate starts are excluded if their service would end after shop closing.
- `backend/src/bookingTiming.test.ts`
  - Added overlapping-duration capacity coverage.
  - Added active, cancelled, and expired status coverage.
- `backend/src/bookings.ts`
  - Availability now includes `checked_in` reservations.
- `frontend/customer/src/screens/SlotsScreen.tsx`
  - Added immediate Supabase Realtime refresh for booking changes affecting the selected shop.

### New files

- `supabase/migrations/20261223120000_booking_interval_capacity.sql`
- The migration now publishes `public.bookings` to `supabase_realtime` when it is not already published.
- `docs/development/phase-reports/PHASE_03_BOOKING_AVAILABILITY.md`

No existing tables or data are deleted.

## E. Technical implementation

### Availability

For each 15-minute slot start, the backend calculates the selected services' total duration, proposed end time, and remaining chairs using:

- Existing interval starts before the proposed interval ends.
- Existing interval ends after the proposed interval starts.
- Adjacent intervals do not overlap.

Slots that end after the operating close time are not offered.

Closed and missing weekday entries already produce no operating window.

### Atomic concurrency

Additive migration `20261223120000_booking_interval_capacity.sql` creates:

- A defensive `ends_at` column check in a trigger.
- A shop-ownership lock by selecting `partner_shops.booking_capacity ... for update`.
- An interval-overlap count across confirmed, pending, checked-in, and unexpired approval/payment bookings.
- A trigger before booking insert or relevant status/time updates.

The trigger raises `SLOT_UNAVAILABLE` before a conflicting active row is committed.

## F. Testing performed

Passed:

- Backend tests: 21 passed.
- Backend TypeScript: passed.
- Frontend lint: passed.
- Frontend TypeScript: passed.
- `git diff --check`: passed.
- Supabase migration dry run identified only `20261223120000_booking_interval_capacity.sql`.

Not yet performed:

- Applying the migration locally or to production.
- Simultaneous booking concurrency test.
- Live cancellation and expiry capacity release test.
- Live closed-day test.
- Android manual slot verification.

## G. Known limitations

The migration was not applied. Docker/Podman was unavailable for a local Supabase/PostgreSQL runtime, so database trigger execution was not live-tested.

Existing exact-start capacity checks remain in other SQL functions, but the new trigger provides the final database-level overlap and concurrency guard for insert/status transitions.

## H. Rollback instructions

Before the migration is applied, no database rollback is required.

If the migration is later applied and requires rollback:

1. Use an approved forward migration to drop only `enforce_groomx_booking_capacity` and its trigger.
2. Do not drop the `bookings` table or `ends_at` column.
3. Restore source files only through repository review.
4. Re-run backend/frontend tests.

## I. Next steps

- Phase 3 remains not completed until the migration is applied to an isolated development database and concurrency is live-tested.
- Phase 4 onward must wait for explicit owner approval.

## J. Resume instructions

Read this report, `docs/development/DATABASE_REFERENCE.md`, and `backend/src/bookingTiming.ts`. A separate development Supabase runtime is required before applying the migration. After approval, apply the migration to a development database, test adjacent and overlapping intervals, cancellation and expiry release, and closed weekdays. Do not apply or test against production records without explicit approval.
