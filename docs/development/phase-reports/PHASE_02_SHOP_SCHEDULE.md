# Phase 2 — Fix Partner Shop Schedule Persistence

## A. Phase overview

- Phase number: 2
- Phase name: Fix Partner Shop Schedule Persistence
- Objective: ensure partner Open/Closed weekday changes are accepted, normalized, persisted, and reloaded correctly
- Date: 2026-12-23
- Completion status: Blocked from completion; local source compatibility fixed, live Render PATCH and authenticated Supabase persistence remain unverified

## B. Initial problem

A partner could switch a weekday to Closed in Edit Shop Details, but the schedule update did not persist.

## C. Root cause

The browser evidence showed that `PATCH /partner/shops/:id` reached Render and returned HTTP 400 with `{"error":"The form contains invalid fields."}` before the shop update could occur. The earlier repository guard allowed only name, description, address, area, city, state, and postal code, excluding `phone` and `openingHours`. This is confirmed as the local source mismatch that caused the generic outer-validation 400. The deployed backend still cannot be confirmed updated because no deployment was performed.

Closed-day values were also able to retain stale time values in the normalized payload. The frontend and backend now make the closed state explicit by clearing time values.

## D. Files modified

### Modified source files

- `backend/src/server.ts`
  - Routes shop profile PATCH requests through the shared profile body guard and parser.
- `backend/src/profileInputs.ts`
  - Added a shared outer body guard for the exact browser payload shape.
  - Normalizes every closed weekday to `opensAt: null` and `closesAt: null`.
  - Returns field-specific errors for invalid weekday structure, opening time, closing time, and invalid ranges.
- `backend/src/profileInputs.test.ts`
  - Added browser-payload, closed-Sunday, stale-time, and invalid-range regression tests.
- `frontend/partner/screens/PartnerScreen.tsx`
  - Initializes the edit draft in canonical Monday-to-Sunday order.
  - Uses existing shop hours when available and safe defaults for missing hours.
  - Clears time values when a weekday is toggled Closed.
  - Restores safe default times when a weekday is reopened.
  - Re-fetches the shop list after a successful PATCH and only reports success after the server confirmed persistence.

### New files

- `docs/development/phase-reports/PHASE_02_SHOP_SCHEDULE.md`

### Database migrations

- None. Existing `partner_shops.opening_hours` JSON data is used unchanged and without destructive schema changes.

### Dependencies

- No new dependencies.

## E. Technical implementation

The frontend sends `openingHours` with all seven weekdays in canonical order. Each entry contains `day`, `open`, `opensAt`, and `closesAt`.

The backend now:

1. Accepts the complete shop profile JSON shape.
2. Parses and validates all seven weekday entries.
3. Validates open-day time format and opening-before-closing range.
4. Normalizes closed entries to null times.
5. Updates only whitelisted shop fields through the authenticated owner-scoped Supabase query.
6. Returns the reloaded shop row in the successful response.

The frontend replaces the matching shop in local state with the server-returned row and only closes the edit UI after the PATCH succeeds. Booking availability already checks `open` and valid operating times through `getOperatingWindowForDay`, so a closed day has no operating window.

## F. Testing performed

Passed:

- Backend `npm test`: 20 tests passed, including exact browser-payload, closed-Sunday, stale-time, and invalid-range cases.
- Backend `npx tsc --noEmit`: passed.
- Frontend `npm run lint`: passed.
- Frontend `npx tsc --noEmit`: passed.
- `git diff --check`: passed.

Not yet manually verified:

- Authenticated Sunday-to-Closed save in the Android app.
- App restart and reload of the saved schedule.
- Multiple weekday changes saved together.
- Closed-day slots remaining unavailable to customers.
- Supabase update rejection producing an error instead of false success UI.

## G. Known limitations

No database migration or live authenticated update was performed in this phase. The HTTP and normalization fixes are implemented and unit/type/lint checked, but persistence and Android rendering still require a running authenticated app and authorized test account.

## H. Rollback instructions

There is no database migration to reverse.

To revert source behavior:

1. Restore `backend/src/server.ts`, `backend/src/profileInputs.ts`, `backend/src/profileInputs.test.ts`, and `frontend/partner/screens/PartnerScreen.tsx` to their pre-Phase-2 Git state.
2. Run frontend lint/type checks and backend tests.
3. Do not delete or rewrite existing `opening_hours` records.

## I. Next steps

- Begin Phase 3 only after explicit owner approval.
- Perform the Phase 2 Android manual verification before any further phase.
- If manual verification reveals a remaining issue, fix and retest Phase 2 rather than continuing silently.

## J. Resume instructions

Read `docs/development/GROOMX_MASTER_HANDBOOK.md`, `docs/development/CURRENT_PROJECT_STATUS.md`, `docs/development/DEVELOPMENT_CHANGELOG.md`, and this report. Phase 2 implementation is complete, but live Android verification is pending. Check `git status`, preserve uncommitted source and documentation changes, and do not continue to Phase 3 until the owner approves. Reproduce Sunday-to-Closed save with an authenticated partner and verify app restart persistence before proceeding.
