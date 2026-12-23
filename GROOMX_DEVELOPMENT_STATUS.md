# GroomX Development Status

Last updated: 2026-12-16
Branch: `arjun-dev`
Current commit: `ddfb17e`
Working tree: contains uncommitted local changes; no commit or push made

## Development scope

This handover records the original investigation and subsequent local implementation work.
No production records, credentials, Render deployment, EAS configuration, or OTA update were
changed. This continuation applied one reviewed Supabase migration to add the existing
`notifications` table to `supabase_realtime`.

## Phase 4 status — 2026-12-23

### Landing notification popup

- The Discover-page notification bell now opens a modal on the current page instead of a dashboard.
- Customer and partner data are fetched through their role-specific authenticated APIs.
- Individual read, mark-all-read, delete, unread badge, timestamps, empty/loading/error states, and close behavior were implemented.
- The popup includes a 15-second open-panel refresh fallback and a Realtime Supabase notification subscription.
- Optimistic read/delete updates roll back on API failure.
- Added a direct Discover-page notification modal with mark-one, mark-all, delete, timestamps, unread styling, and 99+ badge formatting.
- Added polling while the popup is open and a cleaned-up Supabase notification Realtime subscription.
- Unauthenticated customer and partner notification routes were verified as HTTP 401.

## Phases 5-8 combined status — 2026-12-23

- Phase 5 notification centre remains implemented through the single Discover-page popup.
- Phase 6 profile-photo signed URL caching and cache invalidation were added.
- Phase 7 admin narrow-screen header wrapping and horizontal tabs were preserved/improved.
- Phase 8 shared password visibility controls were applied across customer and partner authentication/update fields.
- Frontend lint, frontend TypeScript, backend tests, backend TypeScript, and diff checks passed.
- Android and browser visual verification remains manual.

## Global Admin Search — 2026-12-23

- Added a debounced global search bar to the Admin Dashboard.
- Added secure `GET /admin/search` backend search across customers, partners, and businesses.
- Added grouped customer, partner, and business result cards.
- Reused existing partner/shop approval operations.
- Added reversible pending-shop rejection using existing `verification_status`.
- No customer permanent-delete/deactivate action was added because no existing account-status field was identified.
- Frontend lint, frontend/backend TypeScript, 24 backend tests, Expo web export, and unauthenticated route security passed.
- Authenticated search accuracy and mobile/desktop UI remain manual verification items.

## Phases 10-11 status — 2026-12-23

### Phase 10

- Added repository-root combined local development commands.
- Added local backend/Metro health check tooling.
- Added backend uptime to the health response.
- Preserved existing booking-expiry processing behavior.

### Phase 11

- Generated GroomX icon, adaptive foreground/background/monochrome, splash, and favicon assets from the supplied logo.
- Updated Expo app icon, splash, Android adaptive icon, and notification icon configuration.
- Asset dimensions and Expo configuration passed source verification.
- Native APK/AAB build and physical-device branding verification remain pending.

## Customer Review System — 2026-12-23

- Removed dummy review names, comments, static counts, and partner illustrative review UI.
- Added additive `shop_reviews` migration and RLS ownership policies.
- Added public review retrieval and authenticated customer submit/update/delete routes.
- Added dynamic customer-shop rating/count and own-review editing.
- Added read-only partner review visibility.
- Frontend lint, frontend/backend TypeScript, 26 backend tests, migration dry-run, and web export passed.
- Migration was not applied and no production data was changed.

### Dashboard notification cleanup — 2026-12-23

- Removed the customer dashboard notification bell, notification cards, mark-all control, and delete UI.
- Removed the customer dashboard notification fetch and Realtime subscription state.
- Removed the partner dashboard notification CTA, notification heading/list, and delete UI.
- Removed dashboard-specific notification fetch and management imports/functions.
- Preserved the Discover-page bell, popup, read/delete APIs, Realtime refresh, and partner notification tap routing.

### Admin navigation UI fix — 2026-12-23

- Identified and fixed stretched horizontal ScrollView tab layout.
- Added fixed 62px navigation viewport, 44px tab height, and 118px minimum tab width.
- Prevented tab text wrapping and active-state layout shifts.
- Added selected-tab automatic horizontal scrolling.
- Frontend lint and TypeScript passed.
- Android/browser screenshot verification remains manual.

### Admin directory-tab overlap fix — 2026-12-23

- Added a dedicated fixed-height navigation wrapper for Customers, Partners, Businesses, and all admin tabs.
- Added explicit bottom spacing and stacking isolation.
- Prevented directory content from covering or clipping the capsule navigation.
- Preserved active tab scrolling and existing tab dimensions/colors.
- Frontend lint, TypeScript, diff check, and Expo web export passed.

The notification source implementation is substantially complete locally:

- Mark-all-read and individual notification delete APIs were added for customer and partner accounts.
- Push-token logout deactivation was added.
- The authenticated Discover header now has a notification bell and unread badge.
- Customer and partner notification panels now support mark-all and delete actions.
- Booking-expired notification event support was added.
- Expo receipt handling and app-resume token registration remain intact.

Phase 4 is not complete until native Android delivery is live-tested. No Firebase project or
credential was created. No `google-services.json` exists in the repository. A native Android
build is required after Firebase/EAS credentials are approved and configured.

No migration was applied, no Git push occurred, no OTA update was published, and no Render or
production database change was made during this continuation.

## Application versions

- Expo: `~58.1.1`
- React: `19.3.0`
- React Native: `0.88.1`
- TypeScript: `~6.0.3`
- Supabase JavaScript: `^2.86.0`
- Android package: `com.groomx.app`
- Expo app version: `1.0.3`
- Android `versionCode`: `7`

## Architecture

- Frontend: Expo/React Native in `frontend`
- Backend: Node.js HTTP API in `backend/src`
- Database: Supabase PostgreSQL
- Authentication: role-specific backend sessions plus Supabase Auth
- Payments: Razorpay payment links/webhooks
- Customer source: `frontend/customer`
- Partner source: `frontend/partner`
- Admin source: `frontend/admin`
- Shared frontend utilities: `frontend/shared`

## Completed functionality

The following completed areas were left unchanged:

- Production OTA update configuration
- Partner Google registration and role routing
- About Us implementation
- Customer home Featured Highlights data and media rendering
- Customer, partner, and admin role separation
- Partner listing and verification flow
- Customer availability lookup and atomic booking reservation
- Razorpay payment and shop-approval flow

## Active priority status

| Priority | Feature | Status |
|---|---|---|
| 1 | Booking Slot Timing Error | Implemented; awaiting manual verification |
| 2 | Generic User-Facing Error Handling | Implemented; automated tests, lint, and type-check passed |
| 3 | Customer and Partner Profile Editing | Implemented; automated validation tests passed; awaiting authenticated app verification |
| 4 | Customer Profile Photo Upload | Implemented locally; Android verification remains |
| 5 | Password Reset and Google Account Password | Implemented locally; Supabase redirect configuration and manual verification remain |

## Customer dashboard Realtime and Android release readiness

### Root cause

The primary customer-dashboard crash was caused by the Realtime notification subscription
lifecycle. `subscribeGroomXNotifications()` acquired a Supabase channel by name from multiple
mounted callers (landing-page activity and the customer/partner dashboard). Supabase can reuse
the same channel object for a repeated channel name. A later caller then registered a
`postgres_changes` callback after that channel had already entered the subscribed state, causing
`cannot add postgres_changes callbacks after subscribe()`.

The existing `getCustomerNotifications()` API fetch remained independent and the dashboard
loading flags already used `finally`; the fix is focused on subscription ownership and React
remount safety rather than notification-schema or Storage changes.

### Fix implemented

- `frontend/shared/notifications.ts` now keeps one module-level subscription entry per
  `groomx-notifications-<recipientUserId>` channel.
- One `postgres_changes` callback is registered once, before the channel is subscribed.
- Additional customer or partner components share the existing channel and receive updates through
  a subscriber set instead of registering new channel callbacks.
- Each caller receives an unsubscribe function that removes only its subscriber.
- The channel is removed after a short grace period once the final subscriber is gone, preventing
  Strict Mode/remount cleanup and immediate remount navigation from racing.
- Channel status is handled for `SUBSCRIBED`, `CHANNEL_ERROR`, `TIMED_OUT`, and `CLOSED`.
  Realtime failures are warnings; notification data continues to load through the existing API.
- `frontend/customer/src/screens/AccountScreen.tsx` now refreshes booking, profile, and
  notification data independently and provides retry actions for failed requests.
  Realtime subscription does not block dashboard rendering.

Changed files:

- `frontend/shared/notifications.ts`
- `frontend/customer/src/screens/AccountScreen.tsx`
- `GROOMX_DEVELOPMENT_STATUS.md`

No notification-table schema, notification record, Storage object, customer/partner/admin data,
backend route, authentication, or existing customer profile-photo implementation was changed.

### Verification status

Passed locally:

- Frontend ESLint passed.
- Frontend `npx tsc --noEmit` passed.
- `git diff --check` passed.

Not yet passed: live Supabase `SUBSCRIBED` status, repeated dashboard navigation, 30-second
dashboard stability, controlled Realtime failure fallback, customer/partner unread notification
behavior, customer and partner login/logout regression, and Android installation testing. These
require a running app and authenticated test accounts.

The previously reported customer profile photo HTTP 200 behavior is retained. No profile-photo
retrieval or upload code was changed in this fix. Live re-verification remains manual.

### APK and AAB configuration

Android package: `com.groomx.app`
Current app version: `1.0.3`
Current Android `versionCode`: `7`

`frontend/eas.json` currently defines:

- `preview`: `distribution: internal`, `buildType: apk`
- `preview-apk`: `distribution: internal`, `environment: production`, `buildType: apk`
- `production`: `buildType: app-bundle`

The production environment API and Supabase values are configured in
`frontend/.env.production`; the API is set to the deployed Render URL, not localhost.
No remote EAS build was started and no secrets were added to source.

Commands:

```bash
cd frontend
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform android --profile production
```

The preview profile creates an installable APK. The production profile creates an AAB for Google
Play Console. The existing app version and versionCode were not changed.

## Priority 2: generic user-facing error handling

The shared frontend API helper in `frontend/shared/api.ts` maps network, HTTP, malformed-response,
and infrastructure failures to safe user-facing messages. Customer and partner API clients use
this helper; safe business validation messages and partner-pending status remain visible. API
diagnostics log operation, sanitized endpoint, HTTP status, error code, request ID when supplied,
timestamp, and a local stack without logging request bodies or server error text.

Changed files include:

- `frontend/shared/api.ts`
- `frontend/shared/googleAuth.ts`
- `frontend/customer/src/data/account.ts`
- `frontend/customer/src/data/marketplace.ts`
- `frontend/customer/src/data/slots.ts`
- Customer auth, account, discovery, and booking screens
- Partner API, partner screen, shop application form, and analytics component
- `backend/src/login.ts`
- `backend/src/server.ts`
- `frontend/shared/api.test.mjs`

Verification: 4 shared error-mapping tests passed; frontend lint and TypeScript check passed;
backend tests and TypeScript check passed. Admin API behavior was not changed.

## Priority 3: customer and partner profile editing

Added authenticated `PATCH /customer/account` and `PATCH /partner/account` endpoints for name
updates, plus `PATCH /partner/shops/:id` for a partner's own shop name, description, text address,
contact phone, and day-wise opening/closing hours. The backend derives account and owner IDs from
the existing signed session and checks shop ownership. Updates only touch whitelisted columns.

Email remains read-only because the app has no verification flow for changing it.
Partner verification status, shop verification status, ownership, map coordinates, services,
operating hours, pricing, booking capacity, and existing records are not editable through these
endpoints. No database migration was required or applied.

Changed files include:

- `backend/src/profileInputs.ts`
- `backend/src/profileInputs.test.ts`
- `backend/src/login.ts`
- `backend/src/partner.ts`
- `backend/src/server.ts`
- `backend/package.json`
- `frontend/customer/src/data/account.ts`
- `frontend/customer/src/screens/AccountScreen.tsx`
- `frontend/partner/lib/partner-api.ts`
- `frontend/partner/screens/PartnerScreen.tsx`

Verification: profile input tests passed as part of the 15-test backend suite; frontend lint and
TypeScript check passed; backend TypeScript check passed. Authenticated persistence and ownership
behavior remain awaiting manual verification because no test database or production records were
used.

## Priority 4: customer profile photo upload

Added gallery selection and camera capture using the existing Expo Image Picker dependency.
Selected images are checked for supported type and a 5 MB maximum, previewed, uploaded to the
private `customer-avatars` bucket, and saved as a customer-owned path. The app displays a signed
URL; replacing a photo removes the previous object only after the new path is confirmed.

The additive migration `supabase/migrations/20261216100000_customer_profile_photos.sql` creates
the nullable profile path, private bucket, and per-customer storage policies. Supabase CLI
inspection verified these are present in the linked production project. The backend validates
ownership before persisting a photo path. Expo permission copy is configured for gallery and
camera; the Android package manifest from Image Picker declares `CAMERA`. There is no generated
native Android manifest in this worktree to inspect.

Verification: frontend lint and TypeScript check passed; backend tests and TypeScript check passed.
Production schema, storage bucket, and policy presence were inspected read-only with Supabase CLI.
Gallery, camera, signed-URL reload, replacement, cleanup, and cross-customer isolation still need
authenticated Android verification.

## Priority 5: password recovery and Google account password

The forgot-password screen now requests a Supabase recovery email using an email address and a
generic success message. Recovery links target `auth/reset-password` and are handled on cold or
warm app links. The recovery screen and both customer and partner account dashboards support
setting a password for email sign-in.

The authenticated backend endpoint validates the Supabase access token, requires a confirmed
email mapped to exactly one customer or partner account, applies the existing strong-password
policy, and updates both the existing scrypt password hash and Supabase Auth password. The hash
write uses compare-and-swap and attempts rollback if the Supabase Auth update fails. The endpoint
is rate-limited; it does not accept a client-supplied account ID. No database migration or auth
configuration change was made.

Verification: password policy tests passed; frontend lint and TypeScript check passed; backend
tests and TypeScript check passed. Email delivery and deep-link recovery were not exercised
against a live Supabase project.

Before manual testing, add the app recovery redirect (for example
`groomx://auth/reset-password`) and the deployed web recovery path to the Supabase Auth redirect
allowlist. Verify the recovery email template uses Supabase's confirmation URL. On Android,
request a reset, open the email link on the same device, set a password, and verify email/password
login for customer and partner accounts; also verify Google sign-in still works. No app build,
OTA, backend deployment, or production setting was changed.

## Priority 1 investigation report: booking slot timing

### Implementation completed

Priority 1 centralizes India/Kolkata appointment-time conversion, day-specific operating-hours
selection, 15-minute slot generation, and slot-capacity overlap counting in
`backend/src/bookingTiming.ts`. Per the customer's clarification, the partner's closing time is
the latest allowed appointment start, independent of service duration. A service may therefore
finish after closing.

Changed files:

- `frontend/customer/src/screens/SlotsScreen.tsx`
- `backend/src/bookingTiming.ts`
- `backend/src/bookingTiming.test.ts`
- `backend/src/bookings.ts`
- `backend/package.json`
- `GROOMX_DEVELOPMENT_STATUS.md`

The booking grid is now a native bottom-sheet time selector with an internally scrollable list.
It refreshes availability when opened and every 15 seconds while expanded, displays the backend's
remaining chair count, and clears a selected slot if it becomes unavailable. The date selector,
service summary, and payment flow remain in place.

No database migration, live booking record, or production deployment was changed.

Verification: frontend lint and type-check pass. Backend tests pass (10 total), including inclusive
start boundaries, 18:00/21:00/22:00 closes, the supplied day-specific schedule, closed days,
service completion after closing, and overlapping versus adjacent bookings. Backend type-check
and `git diff --check` pass.

### Investigation result

The displayed slot grid is generated by the backend. The frontend does not independently calculate time slots:

- The frontend date choices are built in `frontend/customer/src/data/slots.ts`.
- The frontend requests `/availability` from `frontend/customer/src/data/slots.ts`.
- The backend availability calculation is in `backend/src/bookings.ts`.
- The backend uses the `partner_shops.opening_hours` JSON data.
- The backend uses a fixed 15-minute slot interval.
- The backend calculates appointment end times from the sum of selected service durations.
- Per the customer's clarification, the partner's closing time is the latest appointment start,
  even when the service duration means the appointment ends after closing.
- The backend also filters starts that are already in the past.
- The backend labels times in `Asia/Kolkata`.
- The frontend formats returned ISO timestamps in `Asia/Kolkata`.
- Capacity conflicts are calculated against confirmed and active held bookings.
- The reservation RPC rechecks the shop and slot before inserting the booking.

The final slot is calculated here:

- `backend/src/bookings.ts`: `slotStepMinutes = 15`
- `backend/src/bookings.ts`: `getAvailability(...)`
- `backend/src/bookingTiming.ts`: `getSlotStartMinutes(...)`, including the closing time when aligned to the 15-minute grid
- `backend/src/bookings.ts`: slot start loop at 15-minute intervals

The database reservation recheck is in:

- `backend/sql/booking-platform-approval.sql`
- `backend/sql/booking-system.sql`

No buffer time or break-period field is currently used in the availability calculation.

### Closing-time rule

The initial implementation treated shop closing as the appointment-end boundary, which made a
30-minute service's final start 9:30 PM for a 10:00 PM close. The customer clarified that closing
time is instead the latest bookable start. The backend now offers starts through 10:00 PM when
that time aligns with the shop's 15-minute slot grid. Service duration does not shorten that
booking window.

For a shop open 09:00–22:00, the final offered start is now 22:00 for both 30- and 45-minute
services. A 15-minute grid is anchored at opening time; if closing time is not on that grid, the
last offered start is the latest grid time before closing.

### Buffer and break periods

No buffer or break-period fields are currently consumed. Any 9:15 PM value should not be corrected by a hardcoded exception.

### Frontend/backend consistency

The frontend and backend agree on timezone intent:

- Frontend date choices use `Asia/Kolkata`.
- Backend opening-hour parsing uses local minutes.
- Backend ISO timestamps use explicit `+05:30`.
- Backend label formatting uses `Asia/Kolkata`.

There is no frontend fallback slot generator.

### Database dependencies

No database migration is required solely to investigate the issue.

Before implementation:

- Read the live shop row for its `opening_hours`, `services`, and `booking_capacity`.
- Read active/cancelled/expired booking records only as needed.
- Verify whether a timing migration or configuration field already exists.
- Do not expose or modify production data.

### Files changed

- `backend/src/bookings.ts`
- `backend/src/bookingTiming.ts`
- `backend/src/bookingTiming.test.ts`
- `backend/package.json`
- `GROOMX_DEVELOPMENT_STATUS.md`

### Risks

- Appointments starting at closing time may finish after the shop's listed closing time. The partner should be willing to serve those appointments.
- More late appointments may overlap with actual staff cleanup or unavailability after closing.
- Incorrect timezone handling could shift every slot by 5 hours 30 minutes.
- A frontend-only fix could disagree with backend reservation validation.
- Existing reservations must remain unchanged.

### Proposed solution

Slot starts are generated in one backend helper and remain subject to the existing current-time,
capacity, overlap, and atomic reservation checks. The frontend displays only backend-returned
available slots and re-fetches chair counts while the selector is open.

### Android manual verification

On the Android app, select the example shop and verify:

- For a 22:00 close, expand `Available Time` and confirm `10:00 pm` appears.
- For an 18:00 close, confirm `6:00 pm` appears; verify closed days have no options.
- Verify the dropdown scrolls and each option shows the returned chair count.
- Select a time, confirm the collapsed selector shows it, then complete the existing booking/payment flow.
- Open the selector and verify updated availability after another booking is created.

The app's default API points at the deployed backend unless `EXPO_PUBLIC_API_URL` overrides it.
The screenshot's 9:45 PM last slot matches the old duration-limited server response; local source
now includes closing time, but the deployed backend has not been updated from this workspace.

## Supabase and production safety

- Supabase CLI confirmed the linked production project as GroomX
  (`bujuppfjlzpxedmbsvvb`). Production schema, policies, avatar bucket, and notification tables were
  inspected with read-only queries.
- The customer-avatar and notification migrations were already applied remotely. This continuation
  applied `supabase/migrations/20261216130000_notification_realtime_publication.sql`; Supabase CLI
  migration history and a read-only publication query confirmed the migration and table membership.
- `pg_cron` and `pg_net` are available but not installed; no extension or scheduler was enabled.
- The local `backend/.env` password successfully authenticated Supabase CLI and was not printed.
  The tracked `backend/.env.example` contains a placeholder.
- No production application records, configuration secrets, backend deployment, or app release
  were changed. The single approved database migration updates only Realtime publication membership.

## Master continuation execution — 2026-12-16

Status: local implementation remains uncommitted; Render deployment and Android
delivery/verification remain.

### Password recovery
- Status: Implemented locally; awaiting manual Android verification.
- The recovery client now handles both Supabase PKCE `code` callbacks and Android hash-based `access_token` / `refresh_token` recovery sessions.
- The existing deep-link scheme is `groomx://auth/reset-password`, and the route is handled for cold and warm starts.
- Backend password updates remain protected by access-token validation, strong-password checks, and account mapping.
- Actual email delivery, redirect allowlist, SMTP, and physical Android link delivery remain awaiting Supabase configuration verification.

### Customer profile and photo upload
- Status: Implemented locally; Android verification remains.
- The account screen provides a visible avatar, initials fallback, and gallery/camera photo selection with preview and upload feedback.
- Profile photo paths remain stored in `customer-avatars`; the additive migration is in `supabase/migrations/20261216100000_customer_profile_photos.sql`.
- Live bucket and storage policy presence are verified; authenticated Android upload and
  signed-URL behavior remain pending.

### Partner profile and shop editing
- Status: Implemented locally; authenticated ownership verification remains.
- Partner personal names and shop name, description, full address, contact phone, and opening
  hours are editable through owned-shop endpoints.
- Day-wise opening and closing hours are now included in the partner shop update contract and UI.
- Partner shop cards and management previews display the existing public shop photo URLs as
  cropped image previews, with a storefront placeholder on missing or broken images; photo upload
  and storage records are unchanged.
- Protected verification, ownership, services, pricing, capacity, and map fields remain non-editable.

### Notifications
- Status: Implemented locally; Render deployment and Android verification remain.
- Added persistent `notifications` and `push_tokens` tables in `supabase/migrations/20261216120000_groomx_notifications.sql`.
- Added unique event keys, RLS policies, recipient/booking/read indexes, and backend notification creation for booking requested, confirmed, declined/cancelled, check-in, completion, and no-show events.
- Added Expo push-token registration and Expo Push API delivery. Customer and partner inboxes
  support read/unread state; selecting an inbox item navigates to its booking when available.
- Notification listing excludes expired items. Realtime refresh is wired locally, and the
  production notification table is now included in `supabase_realtime`.
- Native notification package and Android channel configuration are included in the frontend dependencies and app config.
- EAS credentials, physical Android push delivery, and notification tap behavior require manual
  verification.

### Customer booking cancellation
- Status: Implemented locally.
- Customer cancellation is restricted to pending or confirmed appointments, and updates the booking through an authorized backend endpoint.
- The partner receives a cancellation notification after a successful status update.

### Supabase verification
- Supabase CLI confirmed the linked project as GroomX (`bujuppfjlzpxedmbsvvb`) in production.
- Supabase CLI checks confirmed the customer photo and notification schema/policies are present.
  The notification realtime-publication migration is applied and verified.
- `pg_cron` and `pg_net` are available but not installed; no production extension or scheduler was
  changed.
- The local `backend/.env` password authenticated to Supabase CLI. No credential was printed; the
  tracked `backend/.env.example` contains only a placeholder.
- No production application records were changed; only the notification Realtime publication was
  updated.

### Production route diagnosis
- The earlier Render deployment on Node 24 failed during startup because Node's strip-only
  TypeScript runtime does not support a constructor parameter property in `backend/src/login.ts`.
  The property is now declared and assigned explicitly.
- Current safe, unauthenticated live probes returned 200 for `/`, 405 for GET `/auth/password`,
  and 401 for GET `/customer/account/photo` and `/partner/shops`. This confirms the service is
  responding and those protected/method-specific routes are present; it does not verify
  authenticated writes.
- Notification routes were not rechecked in this verification.
- The shared frontend previously converted 404 into a generic temporary-service error. Local
  changes now provide a password endpoint-specific message and sanitized 404 diagnostics.
- The Node 24 startup fix is present in the current repository state. No Render deployment was
  performed as part of this verification.

### Validation performed
- Backend tests: 15 passed.
- Shared API error tests: 5 passed.
- Backend TypeScript check: passed.
- Frontend TypeScript check: passed.
- Frontend Expo lint: passed.
- `git diff --check`: passed.

### Remaining manual requirements
1. If desired, verify password-reset and notification routes with an authenticated account; only
   safe unauthenticated/method probes were run here.
2. Add `groomx://auth/reset-password` and deployed web recovery URLs to the Supabase redirect allowlist.
3. Verify Supabase recovery email template and SMTP delivery.
4. Build and install a new Android AAB because native notification configuration changed.
5. Configure EAS/FCM credentials and verify foreground, background, closed-app, and tap behavior.
6. Exercise authenticated photo upload and partner shop-profile persistence on Android, and
   complete the login/navigation/background/restart/logout checks below.

## Phase 1 workflow verification

The customer-photo, partner-shop-edit, and partner-session flows were reviewed in code. Changes in
this phase include the customer photo-save button placement and landing-page avatar, partner
identity/dashboard navigation on the landing screen, partner-name propagation, partner-state
cleanup on role changes and logout, and corrected shop-edit helper copy.

- Customer photo upload: implementation is present for gallery/camera selection, preview, upload
  to the existing private `customer-avatars` bucket, updating the existing customer profile with
  the image path, signed-URL display, and deleting the previous image only after the replacement
  path is saved. The visible Save Photo action is now available when a photo is selected. The
  app root now resolves the saved image path for the landing-page account avatar and refreshes it
  when the account screen saves a replacement; a failed image load falls back to the default icon.
  Storage schema and ownership policies were inspected read-only; no authenticated upload or
  record write was performed.
- Partner shop editing: implementation is present for loading and editing the existing shop record,
  supported details/hours/closed days and shop photos. The frontend uses GET/PATCH APIs; backend
  updates are constrained by shop ID and the authenticated owner. Existing verification/approval
  fields are not part of the update. Supabase RLS/schema was inspected read-only; no authenticated
  shop update or persistence-after-restart test was performed.
- Partner persistence/navigation: native sessions use SecureStore and startup restoration returns
  the partner to the dashboard. The landing page displays the partner name and its account/menu
  control opens the dashboard; logout clears the partner session. The custom API token lifetime is
  24 hours. Physical-device background/restart/login/logout behavior was not tested.
- Automated checks: backend tests (15), shared API tests (5), backend and frontend TypeScript
  checks, Expo lint, and `git diff --check` passed.
- Android verification: not completed. Manual authenticated and device testing remains necessary;
  no location or map integration was started.
- No Supabase write, commit, push, deployment, OTA update, or AAB build was performed in this phase.

## Deferred features

The following remain deferred and unchanged:

- Customer and partner location picker
- Mobile number OTP authentication
- EAS OTA distribution enhancements
- General deployment improvements
- Broad deferred regression testing project

## Phase 2 execution update — 2026-12-17

This update supersedes earlier notes above that described overlapping-interval capacity,
unadjusted customer prices, 24-hour-only session restoration, and the absence of the new
booking-schema migration.

### Booking capacity and retry safety

- Capacity is now counted for the exact selected appointment start, independent of service
  duration. The existing shop-row lock still serializes reservations.
- Full future times are returned with zero capacity and disabled in the customer time picker.
  Availability refreshes while the picker is open and after booking conflicts.
- Booking creation includes a client-generated idempotency key. The backend returns the existing
  booking for retries and rejects key reuse with different booking details.
- Payment confirmation now takes the shop lock and rechecks the same start-time capacity before
  moving a paid request to approval. If capacity has been lost, the booking is moved into the
  existing refund-required flow; no real payment or refund was initiated during this work.

### Pricing

- A shared integer-paise helper calculates the 30% GroomX fee and customer total.
- Customer shop cards, service listings, booking summaries, payment breakdowns, and booking
  history show the full customer total. The partner’s original service price is still the amount
  due at the shop; partner-facing price data is unchanged.
- Razorpay link text and notes now show the original service price as the at-shop balance rather
  than subtracting the platform fee from it.

### Session and notification handling

- Added role-aware session restoration. The backend validates persisted Supabase access tokens
  and issues a new app session; startup and app resume/token refresh attempt renewal without
  deleting stored credentials on temporary failures.
- Landing-page customer summary loads unread notifications and active bookings; notification
  changes refresh it. Push taps open the relevant customer booking or partner shop booking list.
- Expo push tickets are inspected, permanently invalid device tokens are deactivated, and
  transient HTTP 429/5xx failures receive one retry. Persisted notifications remain the source of
  truth.

### Supabase and verification

- Applied `supabase/migrations/20261217100000_booking_slot_idempotency.sql` to the linked GroomX
  production database using Supabase CLI after explicit approval. It adds the nullable
  idempotency-key column/index and updates booking reservation/payment RPCs; it does not edit
  existing booking rows. CLI migration history lists it as applied, and `db push --dry-run`
  reports the remote database up to date.
- Backend tests: 18 passed; backend TypeScript check passed.
- Frontend Expo lint and TypeScript check passed.
- `git diff --check` passed.
- Not performed: Android device verification, real payment/refund testing, EAS build, app/backend
  deployment, OTA publication, commit, or push.
- Customer cancellation/refund policy remains unchanged because the requested policy for that
  case was not specified. Real-time capacity is refreshed by polling while the picker is open;
  no separate slot-change Realtime table was added.

### Customer avatar signed-URL follow-up — 2026-12-16

- The browser response body reports `NoSuchKey` for the avatar key captured in the screenshot.
- Git history shows the customer-photo helper first appeared in `947219f` with private-bucket
  signed-URL retrieval; `ddfb17e` added it to the landing-page avatar. Before that, the landing
  avatar was a static icon. The other successful GET images are public image URLs, not a previous
  GET implementation for this private customer avatar.
- Read-only Supabase CLI checks confirm the exact screenshot key matches the customer's current
  `profile_photo_path` and that the object exists in the private `customer-avatars` bucket. The
  associated Supabase Auth mapping and object owner match the customer. The object-name/folder
  checks pass, and the authenticated-only read policy and its execute grant are present.
- The Storage policy definitions do not explain the error. A `NoSuchKey` response despite the
  matching object can still occur if the app request lacks the customer's authenticated JWT or
  uses a different authenticated identity; the live browser request's JWT identity has not been
  verified. Do not make the bucket public as a workaround.
- `frontend/App.tsx` includes a guard against stale in-flight profile lookups after a photo-path
  change, but current production evidence does not establish that race as the cause of this error.
- To avoid depending on the browser's Supabase Auth token for private-photo reads, photo retrieval
  now calls authenticated `GET /customer/account/photo-url`. The backend derives the path from the
  signed-in customer's existing profile, validates ownership, and signs it with the server-only
  Supabase key. The browser then loads the returned signed URL with GET. This preserves the private
  bucket and does not expose the service key; the Storage SDK's signing operation itself remains a
  POST internally.
- Avatar retrieval remains independent of page rendering: failures are caught, and the landing
  page uses its default account icon. This Storage error alone does not explain a full white
  dashboard; the authenticated blank-screen runtime still needs separate console evidence.
- No avatar records, Storage objects, bucket settings, policies, or migrations were changed.
- Frontend Expo lint and TypeScript check, 18 backend tests, backend TypeScript check, and
  `git diff --check`: passed. The local web landing page rendered in a guest session; authenticated
  photo/restart behavior and Android verification remain pending.
- The frontend currently targets the Render backend. An unauthenticated probe of
  `/customer/account/photo-url` returned 404 because this local backend change has not been
  deployed. No deployment was performed; the user handles deployment separately.

## Local Android build and repository cleanup — 2026-12-16

The repository root is `C:\Users\Arjun Kumar\Documents\Projects\GroomX\GroomX`. The parent
`C:\Users\Arjun Kumar\Documents\Projects\GroomX` directory contains this repository and is not
itself a Git repository.

Build prerequisites checked:

- Node.js `v26.4.0`
- npm `12.0.2`
- Microsoft OpenJDK `17.0.21.1`
- Android SDK build tools/platforms 34, 36, and 37
- Android NDK `27.1.12297006`
- Android ADB `37.0.3`
- Sufficient disk space
- Expo native Android project generated locally because `frontend/android` was absent

Local Gradle build attempts were blocked by Windows CMake path handling in
`expo-updates`, where Ninja converted the repository path containing spaces and could not create
the expected object directory. The block occurred in
`:expo-updates:buildCMakeRelWithDebInfo[arm64-v8a]`; no APK or AAB was produced.

Signing review:

- App package: `com.groomx.app`
- App version name: `1.0.3`
- App version code: `7`
- EAS production credentials confirm an existing keystore:
  `Build Credentials zka-RW1xVJ (default)`
- No local upload keystore or credentials download was available through the non-interactive
  CLI session.
- The only local keystore found under the native project is the generated Android debug
  keystore. It was not used to produce Play Store release artifacts.
- The external requested output directory
  `C:\Users\Arjun Kumar\Documents\Projects\GroomX\App` was created, but no APK or AAB was copied
  there because Gradle produced neither artifact.

No application source, authentication, notification, booking, payment, profile-photo, backend,
database-schema, or migration file was changed for the build attempt. Expo prebuild generated the
native Android project and Expo updated only the native-run scripts in `frontend/package.json`;
those script changes were reverted. No release build configuration or signing configuration was
changed.

Repository cleanup and audit:

- Supabase migrations under `supabase/migrations/` remain untouched. No migration deletion or
  database operation was performed.
- Meaningful backend and frontend automated tests remain untouched.
- Markdown status and handoff documents remain untouched unless ambiguity or obsolescence was
  demonstrated.
- The Supabase CLI `.temp` cache and Gradle/Expo native build caches are generated artifacts.
- Frontend and backend dependencies, lock files, source, assets, environment examples,
  deployment configuration, and native project configuration were retained.
- Frontend lint and TypeScript validation passed before the native build attempts.

GitHub safety:

- No commit or push was performed.
- No Render deployment, OTA update, Google Play upload, database write, or destructive database
  operation was performed.

### Local Android build follow-up — successful

This section supersedes the earlier blocked-build result above.

The Windows CMake/Ninja failure had two related path causes: Android autolinking generated
absolute source paths from the long workspace path, and Ninja failed on the resulting nested
object paths (`Filename longer than 260 characters`, followed by nested-directory creation
failures). CMake's object-path limit also must not be set below its 128-character minimum.

The local build succeeded by using a temporary `G:` SUBST alias for the existing repository,
Node's `--preserve-symlinks` option so Gradle and codegen used one consistent short path, and
regenerating only the stale `frontend/android/build/generated/autolinking` metadata. Dependencies
were temporarily linked from a short path during compilation and restored afterward. No duplicate
repository was created. The generated app CMake configuration uses a 240-character object-path
limit.

Release signing was configured in the ignored, generated `frontend/android/app/build.gradle` to
read the existing `frontend/credentials.json` EAS keystore configuration. The existing
`credentials/android/keystore.jks` was used; no key was generated or replaced. Both credential
files remain Git-ignored. Credential passwords were not printed or present in the Gradle log.

Version code was kept at `7` in both Expo config and Android Gradle. The screenshots supplied by
the user show EAS production build `1.0.3 (6)` and Play Closed Testing release code `6`; the user
confirmed no other Play track has a higher code. Play Console was not independently queried.

Gradle completed successfully with `app:assembleRelease app:bundleRelease`. The signed outputs
were copied to the user-requested directory:

- `C:\Users\Arjun Kumar\Documents\Projects\GroomX\App\GroomX-release.apk`
  - 74,363,431 bytes
  - Package `com.groomx.app`, version `1.0.3`, versionCode `7`
  - APK signature verified with apksigner
  - SHA-256 file digest:
    `6B1165EF27EEA83BD89FFC11DDF664C3792D975A525EAB0CE31F892BB005DEFF`
- `C:\Users\Arjun Kumar\Documents\Projects\GroomX\App\GroomX-release.aab`
  - 41,084,020 bytes
  - Bundle manifest verified with bundletool: package `com.groomx.app`, version `1.0.3`,
    versionCode `7`
  - AAB JAR signature verified
  - SHA-256 file digest:
    `655F86FB6A442E7F873AFA1810A1A4CE055904453E7FD4BCD0443333DB1CE465`

Both artifact signing fingerprints match:
`566496641443069DCD0A1150663AB44AA6632E671F871E6BF6AF8677475385E6`.
The production frontend API URL is the Render endpoint, not localhost.

No application source, package manifest, version, backend, database schema, or migration was
changed for these builds. No EAS cloud build, commit, push, deployment, Play Console upload, or
database operation was performed. The temporary dependency relocation and drive alias were
removed; `frontend/node_modules` is restored. The generated Android project remains Git-ignored.

## Repository cleanup and Render readiness — 2026-12-17

The Git repository root is `C:\Users\Arjun Kumar\Documents\Projects\GroomX\GroomX`; the parent
`C:\Users\Arjun Kumar\Documents\Projects\GroomX` is a container with sibling `App` and `Remains`
folders. Verified cleanup items were moved, not deleted, to
`C:\Users\Arjun Kumar\Documents\Projects\GroomX\Remains\GroomX`, retaining their repository
relative paths:

- `frontend/dist` (generated Expo web export).
- `frontend/android/build`, `frontend/android/app/build`, `frontend/android/.gradle`,
  `frontend/android/.kotlin`, and `frontend/android/app/.cxx` (generated Gradle/CMake outputs,
  caches, and intermediates). Small caches recreated by validation were also archived under
  their respective archive folders in `validation-regenerated`.
- `.eas/GroomX-v4.aab`, verified as the superseded `com.groomx.app` version `1.0.1`, code `4`.
- `Assets/GroomX-feature-graphic (1).png`, an exact byte-for-byte duplicate of
  `Assets/GroomX-feature-graphic.png`.
- `PROJECT_STATUS.md`, an older overlapping status snapshot; preserved for review.

The external `App` folder and its two release files were not moved or modified. The generated
`frontend/android` project, Gradle wrapper/configuration, local credentials, `frontend/node_modules`,
`backend/node_modules`, and `supabase/.temp` were retained. Active `.cursor` rules, the EAS
production workflow, package lockfiles, application assets, and all source directories remain.
Other assets were retained because their store/listing purpose could not be ruled out.

### GitHub, credentials, and deployment

Root `.gitignore` now excludes `credentials.json` at any depth and local `.jks`, `.keystore`,
`.p12`, `.p8`, `.pem`, and `.key` files. Existing environment-file rules remain. The local
`backend/.env`, `frontend/.env`, `frontend/.env.production`, `frontend/credentials.json`, and
`frontend/credentials/android/keystore.jks` all remain present and are ignored by Git.

A local agent-checkpoint commit (`e402bc8`) contains a historical `frontend/credentials.json`
with populated keystore/key password fields. That commit is reachable only through a local
`refs/agents/...` checkpoint ref, not the `arjun-dev` or `origin/arjun-dev` branch refs. No
keystore file path was found in Git history. This does not establish whether the checkpoint was
ever shared externally; no credential values were printed and no credentials were rotated.
Treat the checkpoint as a local historical exposure and review sharing/retention accordingly.

No `render.yaml`, `render.yml`, or Dockerfile is checked in, and the Render dashboard settings
could not be verified from this repository. For the backend Render service, use root directory
`backend`, build command `npm ci`, and start command `npm start`; configure the required
`SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and
`RAZORPAY_WEBHOOK_SECRET` as Render environment variables (`PORT` is supplied by Render).
`backend/package.json` now loads `.env` only when present and declares Node `>=22.9.0`, preserving
local development while allowing dashboard-provided environment variables without a committed
`.env` file. `SUPABASE_DB_PASSWORD` remains in the sample but is not read by the backend
application at runtime.

### Supabase and documentation audit

All 13 files under `supabase/migrations/` remain unchanged. They cover booking/payment history,
privilege and trigger hardening, Google Auth identity linking, partner/shop identity and photo
policies, customer avatars, notifications and Realtime publication, and booking idempotency and
reservation RPCs. No production database operation was performed. `supabase/config.toml` is not
present; the local `.temp` CLI state was retained.

Kept the current `GROOMX_DEVELOPMENT_STATUS.md`, the database/Razorpay audit report,
`HANDOFF_PARTNER_FLOW.md`, `frontend/README.md`, and both customer/partner `AGENTS.md` files.
The `.cursor` rules are active project guidance, not obsolete Copilot notes.

### Validation

- Frontend `npm run lint` and `npx tsc --noEmit`: passed.
- Backend `npm test`: 18 passed; `npx tsc --noEmit` passed. The existing Node module-type
  performance warning was non-fatal.
- Expo config: `com.groomx.app`, version `1.0.3`, version code `7`.
- Android `:app:signingReport`: passed with the installed Android SDK; release signing resolves
  to the retained keystore and the previously recorded production certificate fingerprint.
- `git diff --check`: passed.
- `App\GroomX-release.apk` and `App\GroomX-release.aab` remain present with their previously
  verified package/version/signatures and unchanged SHA-256 digests:
  APK `6B1165EF27EEA83BD89FFC11DDF664C3792D975A525EAB0CE31F892BB005DEFF`;
  AAB `655F86FB6A442E7F873AFA1810A1A4CE055904453E7FD4BCD0443333DB1CE465`.

No commit, push, Render deployment, Play Console upload, or database write was performed.

## Location and native push audit — 2026-12-23

- Audit-only work was completed for Location and Native Android Push workstreams.
- Full audit: `docs/development/LOCATION_AND_PUSH_AUDIT.md`.
- Branch: `arjun-dev`
- Commit: `fd10382`
- Partner shop records already have validated latitude and longitude columns.
- Partner onboarding has foreground GPS and reverse geocoding but no interactive map, address
  search, movable pin, or shop-location edit flow.
- Customer location currently detects/reverse-geocodes a city for search text but does not save
  coordinates or perform nearby discovery.
- No customer location migration or nearby-distance query was found.
- Expo Location is installed; no React Native map package or forward geocoding package is
  installed.
- Recommended location implementation: OSM/native map with a separately approved geocoding
  provider, avoiding a paid Google Maps dependency initially.
- Existing notification infrastructure includes durable rows, push-token storage, Expo ticket and
  receipt handling, logout deactivation, Realtime, Android channel configuration, and tap routing.
- No `google-services.json` exists.
- Expo/EAS push credentials and native FCM configuration remain unverified.
- EAS CLI authenticated an existing owner account, but project credential inspection requires
  explicit account/project action and no native build or credential creation was performed.
- No implementation, migration, credential, build, OTA, Render deployment, Git push, or
  production database change was performed.
