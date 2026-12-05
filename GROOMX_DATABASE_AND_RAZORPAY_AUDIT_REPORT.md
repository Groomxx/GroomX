# GroomX Database and Razorpay Audit Report

## 1. Project Overview

GroomX is an Expo/React Native application with a Node.js HTTP backend and Supabase/PostgREST database. Customers and partners authenticate through separate application account tables, while bookings and shops preserve the existing relationships.

## 2. Supabase CLI and Remote Database Inspection

- Supabase CLI: available through `npx supabase`; inspected version `3.5.0`.
- Remote database: inspected directly through the configured Supabase service key and PostgREST.
- Supabase project reference: `bujuppfjlzpxedmbsvvb`.
- CLI project linking: linked to the active GroomX production project.
- CLI authentication: PAT access verified; subsequent CLI migration commands used environment-based authentication.
- Local Docker status: unavailable, so `supabase db dump` could not run.
- Direct read-only PostgreSQL pooler access was used for catalog inspection.
- All three migrations are applied and match remote migration history.
- Full columns, constraints, indexes, RLS state/policies, table grants, relevant function grants, triggers, and booking RPC metadata were inspected directly.
- During initial CLI troubleshooting, failed commands echoed credentials passed as arguments. The database password was rotated before further database inspection; rotate any PAT used in those failed invocations if it has not already been replaced.

## 3. Five-Table Database Audit

### `users`

- Purpose: Customer accounts.
- Columns: `id uuid` PK default `gen_random_uuid()`; `email text` unique; `password_hash text`; `is_verified boolean` default false; `created_at timestamptz` default `now()`; `phone text` unique; `first_name text`; nullable `second_name text`; `last_name text`. All except `second_name` are not null.
- Constraints/indexes: primary key on `id`; unique indexes on `email` and `phone`.
- Relationships: referenced by `bookings.customer_id`.
- RLS/grants: RLS enabled, not forced, no policies; after migration, no `anon`/`authenticated` table privileges, full table privileges retained for `service_role`.
- Assessment: Appropriate for the Customer application role.

### `partner_accounts`

- Purpose: Partner accounts for shop owners/providers.
- Columns and constraints match `users`: UUID primary key, unique email and phone, password hash, verification flag, created timestamp, first/second/last name.
- Relationships: referenced by `partner_shops.owner_id` and `bookings.marked_no_show_by`.
- RLS/grants: RLS enabled, not forced, no policies; `service_role` only after migration.
- Assessment: Appropriate.

### `partner_shops`

- Purpose: Business/shop entity owned by a Partner account.
- Columns: `id uuid` PK; `owner_id uuid`; `name text`; `description text` default empty; `phone`, `address`, `area`, `city`, `state`, `postal_code`, `category` text; `price_from integer`; nullable `photo_url text`; `latitude`, `longitude double precision`; `services`, `opening_hours jsonb` default empty arrays; `verification_status text` default pending; `created_at timestamptz` default now; `booking_capacity integer` default 1; nullable `terms_accepted_at timestamptz` and `terms_version text`. All except photo/terms fields are not null.
- Constraints: owner FK -> `partner_accounts.id` with cascade delete; postal code is six digits; category and verification status are enumerated by text checks; price nonnegative; coordinates range checked; services/opening hours must be JSON arrays; capacity 1–50.
- Indexes: primary key; `owner_id`; public search index `(verification_status, state, city, category)`.
- RLS/grants: RLS enabled, not forced, no policies; `service_role` only after migration.
- Assessment: Appropriate; a shop is distinct from the authenticated Partner user.

### `admin_accounts`

- Purpose: Existing administrator accounts.
- Columns and constraints match the customer/partner account shape, with unique email/phone and UUID primary key.
- RLS/grants: RLS enabled, not forced, no policies; `service_role` only after migration.
- No admin redesign was performed.

### `bookings`

- Purpose: Customer appointments, shop associations, service snapshots, payment state, and Razorpay references.
- Columns: `id uuid` PK; `shop_id`, `customer_id uuid`; customer name/phone/email `text`; `starts_at`, `ends_at`, nullable `expires_at`, `created_at`, and `paid_at` `timestamptz`; `services jsonb`; `total_price`, `platform_fee_paise integer`; `payment_method`, `payment_status`, `booking_status`, `platform_fee_status text`; nullable `razorpay_payment_link_id`, `payment_url`, `razorpay_payment_id`, `razorpay_refund_id text`; nullable `actual_arrival_at`, `completed_at`, `marked_no_show_at timestamptz`; nullable `marked_no_show_by uuid`.
- Foreign keys confirmed:
  - `shop_id` -> `partner_shops.id`
  - `customer_id` -> `users.id`
  - `marked_no_show_by` -> `partner_accounts.id`
- Indexes: primary key; customer/time; shop/time; shop/status/expiry/capacity; paid timestamp; completed timestamp; visit history; unique payment-link constraint; partial unique Razorpay payment ID.
- Booking status constraint includes `pending_payment`, `pending_approval`, `confirmed`, `checked_in`, `cancelled`, `completed`, `no_show`, `expired`, and `payment_conflict`.
- Payment method and status constraints, nonnegative amount checks, positive appointment duration check, and JSON-array services check were inspected.
- RLS/grants: RLS enabled, not forced, no policies; `service_role` only after migration.
- Confirmed remote count: 24 bookings.
- No customer or shop foreign-key orphans were found.
- Status distribution:
  - Completed: 1
  - Cancelled: 5
  - Confirmed: 3
  - Expired: 15
- All 24 records use `pay_at_shop`.
- Added `paid_at`, `actual_arrival_at`, `completed_at`, `marked_no_show_at`, and `marked_no_show_by` with the applied additive migration.
- Post-migration REST queries read all new columns and the existing 24 booking records.
- Existing non-null Razorpay payment-link IDs were unique before the unique partial index was applied. No Razorpay payment IDs existed at migration time.
- Existing Razorpay link uniqueness was already enforced by a unique constraint, so the redundant partial index introduced in migration 1 was removed in migration 2.
- The original booking-status constraint omitted `checked_in` and `no_show`; migration 2 extended it to match application visit workflows.
- All five tables have RLS enabled, none have policies, and direct table privileges are now restricted to `service_role`. Before migration 2, `anon` and `authenticated` had unintended non-read privileges on `users`, including `TRUNCATE`; these were revoked.
- Booking reservation/payment/approval/refund RPCs are `SECURITY DEFINER`, not executable by `anon` or `authenticated`, and executable by `service_role`. The paid-at trigger function is now similarly restricted.
- The public `get_shop_review_summary` function remains available to `anon` and `authenticated` for its public review-summary purpose.
- A rollback-only service-role transaction verified that the paid-at trigger populates `paid_at`, `checked_in` and `no_show` transitions succeed, and the booking count remains 24.

## 4. User Architecture

GroomX has two primary application user types:

1. Customer -> `users`
2. Partner -> `partner_accounts`

Partner, shopkeeper, barber, salon owner, and service provider are represented through `partner_accounts` plus `partner_shops`. No separate shopkeeper/barber partner tables were found or introduced.

## 5. Customer History Investigation

- Customer identity is the `users.id` session ID.
- `bookings.customer_id` is linked consistently to that ID.
- The customer history API filters bookings by authenticated customer ID.
- Observed distribution: 22, 2, and 0 bookings across the three customer records.
- Customer profile and shop lookup data are available through existing relationships.
- Missing `paid_at` was a confirmed schema/application mismatch; it is now fixed remotely. Historical paid rows were not assigned invented payment timestamps.

## 6. Proposed or Implemented Database Changes

### Implemented remotely

- `supabase/migrations/20261205094821_groomx_booking_history_additive.sql` was applied to the linked production project.
- Added `paid_at`, visit-history timestamps, and `marked_no_show_by`.
- Added the partner-account foreign key for `marked_no_show_by`.
- Added booking lookup/history indexes and a partial unique index for Razorpay payment IDs.
- Added the trigger that populates `paid_at` when a payment becomes paid.
- `supabase/migrations/20261205100800_groomx_status_and_table_privileges.sql` extended the booking status constraint, removed the redundant Razorpay link index, and revoked direct `anon`/`authenticated` table privileges while retaining service-role access.
- `supabase/migrations/20261205101200_restrict_paid_at_trigger_function.sql` restricted execution of the trigger function to the service role.
- Migration history confirms all three versions locally and remotely.
- No existing booking rows were deleted or rewritten; all 24 remain readable.

### Applied migration files

- `20261205094821_groomx_booking_history_additive.sql`: adds payment/visit timestamp columns, partner FK, supporting indexes, and paid timestamp trigger.
- `20261205100800_groomx_status_and_table_privileges.sql`: extends booking states, removes a redundant link index, revokes direct client table privileges, and re-grants backend service role.
- `20261205101200_restrict_paid_at_trigger_function.sql`: restricts paid timestamp trigger function execution.
- All three migrations are applied remotely and verified in remote migration history.

## 7. Razorpay Integration Audit

- Existing implementation creates Razorpay payment links.
- The backend associates each link with `bookings.id` through `reference_id`.
- The link ID is stored in `razorpay_payment_link_id`.
- Webhook verification uses HMAC-SHA256 with `RAZORPAY_WEBHOOK_SECRET`.
- Initial configuration reused the Razorpay Key ID as the webhook secret. The user has since configured a distinct secret locally and on Render; a validly signed dummy request reached booking lookup on Render, while an invalid signature received HTTP 401.
- The backend rejects a webhook secret that matches the Key ID before creating a payment link.
- The application calls an RPC for webhook persistence.
- Duplicate protection depends on booking status and unique/conditional payment identifiers.
- When webhook-updated booking data shows a verified payment, the existing booking screen now routes the customer to the existing booking-history screen.
- Read-only Razorpay Test Mode API request returned HTTP 200, confirming the configured API key pair.
- The deployed Render webhook returned the expected unmatched-booking response for a validly signed dummy event and HTTP 401 for an invalid signature. No payment or booking was created by these checks.
- Database RPC tests, inside rolled-back transactions, verified payment timestamp persistence, duplicate delivery idempotency, partner approval to confirmed status, and a failed verification remaining in conflict/refund-required state.

## 8. Root Cause Analysis

Confirmed:

- Before migration, the database lacked application-required payment/visit columns referenced by local SQL and application code. The additive migration has been applied.
- Customer history query logic is consistent with the existing customer ID model.
- The payment-link flow depended on an external webhook, with no automatic transition to customer history after the updated payment state appeared. An existing-screen redirect is now implemented.
- The original webhook-secret mismatch was corrected and the deployed signature validator was smoke-tested. The user has now completed a successful Test Mode checkout, reports being redirected to My Bookings, and confirms the booking record changed in Supabase; the specific row and Razorpay webhook delivery log were not independently inspected.

Potential:

- Existing `pending_payment`, `pending_approval`, and expired bookings indicate lifecycle gaps that require end-to-end webhook testing.

## 9. Files Modified

- `backend/src/bookings.ts`: customer history now requests payment timestamp and payment reference when available, with a fallback for databases where `paid_at` has not yet been added.
- `frontend/customer/src/data/slots.ts`: customer booking type includes paid timestamp and Razorpay payment reference.
- `frontend/customer/src/screens/AccountScreen.tsx`: existing booking card displays a Razorpay payment reference and payment timestamp when present.
- `frontend/customer/src/screens/SlotsScreen.tsx`: polling detects server-verified payment state and invokes the existing booking-history navigation.
- `frontend/App.tsx`: routes payment-settled customers to their existing account/booking screen.
- `supabase/migrations/20261205094821_groomx_booking_history_additive.sql`: applied additive schema migration.
- `supabase/migrations/20261205100800_groomx_status_and_table_privileges.sql`: applied booking-status and access-control corrections.
- `supabase/migrations/20261205101200_restrict_paid_at_trigger_function.sql`: applied trigger-function grant correction.
- `GROOMX_DATABASE_AND_RAZORPAY_AUDIT_REPORT.md`: project audit report.
- `backend/.env.example` has separate concurrent user edits for Supabase CLI/database credential placeholders; these edits were not made by this audit.

## 10. Testing Results

| Test Case | Status | Remarks |
|---|---|---|
| Remote Supabase schema inspection | Pass | Direct PostgreSQL catalog inspection covered the five tables, constraints, indexes, RLS, grants, triggers, and relevant functions. |
| Database schema consistency | Pass | Required columns and visit statuses match application usage; redundant index removed. |
| User architecture audit | Pass | Customer, Partner, Shop, and Admin records use separate appropriate account/business structures. |
| Customer history retrieval | Pass (user-confirmed) | User reports the successful checkout redirected to the My Bookings section; exact displayed row was not independently inspected. |
| Razorpay order creation | Pass (Test Mode) | User completed the app's Test Mode checkout; no live payment was made. |
| Payment signature verification | Pass | Render accepted valid HMAC and rejected invalid HMAC; no actual Razorpay delivery was used. |
| Payment persistence | Pass (user-confirmed E2E) | User reports the Supabase booking record changed after the successful Test Mode checkout; the specific row was not independently queried. |
| Booking confirmation | Pass (RPC test) | Payment moved to partner approval, then partner approval confirmed it; test row was rolled back. |
| Customer association | Pass | No booking orphans found. |
| Failed payment handling | Pass (RPC test) | Mismatched payment was not confirmed and entered conflict/refund-required state in a rolled-back transaction. |
| Duplicate callback handling | Pass (RPC test) | Repeated same-payment callback returned the existing pending-approval state without another booking. |
| Webhook handling | Partial | Successful Test Mode checkout and database update were reported by the user; Razorpay dashboard delivery logs and exact event were not independently inspected. |
| Customer redirection | Pass (user-confirmed) | Successful checkout returned the customer to the My Bookings section. |
| Existing application build | Partial | Frontend TypeScript and Expo lint passed; backend TypeScript passed with Node types and dependency declarations skipped. Full Expo/native production build was not run. |
| Live-mode configuration inspection | Partial | Live credentials were not exercised; payment checks were limited to Test Mode configuration. |

## 11. Remaining Issues and Approval Requirements

- Test a failed or cancelled checkout in Test Mode if that behavior also needs end-to-end validation.
- Verify the three webhook subscriptions include `payment_link.paid`, `refund.processed`, and `refund.failed`.
- Supabase schema dump requires Docker; the direct PostgreSQL catalog audit was completed without it.
- Do not initiate real-money transactions.

## 12. Final Summary

- The existing Customer/Partner/Shop architecture is sufficient and was preserved.
- Customer booking references are consistent, and the 24 existing bookings remain intact.
- Missing payment/visit metadata columns were added remotely through backward-compatible migrations.
- Booking status constraints now include the visit states used by the app, and direct end-user table privileges have been revoked.
- Customer booking history now includes the Razorpay payment reference and payment timestamp when available, with a fallback for older/unmigrated environments.
- The successful Test Mode checkout, My Bookings redirect, and database update were confirmed by the user. The exact database row and Razorpay webhook delivery event were not independently inspected; failed/cancelled checkout and Live Mode remain untested.
- Test Mode and Live Mode have not been independently exercised.
