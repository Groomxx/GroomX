# GroomX Master Development Handbook

## 1. Project overview

GroomX is an Expo/React Native Android application for customers, partners, and administrators. It provides role-specific authentication, partner shop onboarding and management, booking and visit workflows, payments, notifications, profile photos, shop photos, and an admin application/customer/partner directory.

The repository is an existing application. Future work must preserve current functionality and use incremental, verified changes.

## 2. Architecture

- Frontend: Expo, React Native, and TypeScript in `frontend/`
- Customer screens: `frontend/customer/`
- Partner screens: `frontend/partner/`
- Admin screens: `frontend/admin/`
- Shared frontend code: `frontend/shared/`
- Backend: Node.js HTTP API in `backend/src/`
- Database and Auth: Supabase PostgreSQL and Supabase Auth
- Storage: Supabase Storage
- Production backend: Render
- Payments: Razorpay payment links and webhooks
- Android package: `com.groomx.app`
- Current Expo app version: `1.0.3`
- Current Android version code: `7`

The frontend normally calls the backend through `EXPO_PUBLIC_API_URL`. Some authenticated Supabase operations use the configured Expo Supabase client. Secrets must remain server-side or in ignored local environment files.

## 3. Database architecture

Primary tables observed or referenced by source and migrations:

- `users` — customer profiles
- `partner_accounts` — partner identities
- `partner_shops` — partner business records
- `admin_accounts` — protected administrator identities
- `bookings` — appointments and payment state
- `notifications` — durable in-app notification records
- `push_tokens` — Expo push-token records

Customer, partner, and admin identities are separate account tables. Partner shops belong to `partner_accounts` through `owner_id`.

Existing migrations cover booking history, booking status, account identity linking, partner/shop photos, customer avatars, notifications, Realtime publication, and booking idempotency/capacity RPC support.

All migrations are recorded as local and remote for the linked production project as of the Phase 1 audit. The remote database passed a dry-run with no pending migrations.

## 4. Authentication and sessions

The application uses role-specific backend sessions and Supabase Auth.

- Customer and partner password flows use backend account resolution.
- Google Auth resolution distinguishes customer and partner roles and rejects cross-role conflicts.
- The backend issues app session tokens.
- Frontend session restoration is implemented for startup and app resume.
- Protected APIs derive account ownership from the authenticated session.
- Admin authentication remains separate and must not be exposed through normal registration.

## 5. Booking architecture

Availability is generated in the backend from:

- Verified shop status
- Day-specific `opening_hours`
- Shop `booking_capacity`
- Selected service duration
- Existing confirmed or active held bookings
- India/Kolkata timezone

A PostgreSQL RPC reserves bookings atomically and checks slot availability. Idempotency keys support retries. Booking expiry is refreshed by the backend and a 10-second timer.

The baseline audit found that exact-start capacity logic is implemented in source, not shared-duration interval counting. This must be verified against the live RPC and Phase 3 acceptance requirements before phase approval.

## 6. Notifications

The notification system combines:

- Durable `notifications` rows
- `push_tokens`
- Backend Expo Push delivery
- Supabase Realtime subscription for notification changes
- Frontend foreground notification handling

Notification creation is triggered from backend booking flows. Push delivery failures do not fail the underlying booking operation.

Baseline implementation gaps remain: notification deletion is not identified in the backend API, notification tap navigation needs cold-start verification, and Android delivery has not been manually verified.

## 7. Image storage

- Customer avatars: private `customer-avatars` bucket
- Partner/shop photos: existing `shop-photos` bucket

Customer photo retrieval uses a backend-signed URL. Partner shop photo uploads are owner-scoped and limited by existing application and Storage policies.

Do not make private buckets public to solve loading or signed-URL failures.

## 8. Local development

Backend commands:

```powershell
cd backend
npm ci
npm test
npx tsc --noEmit
npm start
```

Frontend commands:

```powershell
cd frontend
npm ci
npm run lint
npx tsc --noEmit
npx expo start
```

Android devices must use the development computer's LAN address, not `localhost`, for a local backend. Environment-specific API and Supabase values must be configured locally.

## 9. Environment variable names

Backend names include:

- `PORT`
- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`

Frontend names include:

- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Never document values or commit credentials.

## 10. Supabase migrations

Use additive, backward-compatible migrations. Inspect migrations and remote migration history before changes.

Read-only status command:

```powershell
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

Do not apply migrations in a baseline or later implementation phase unless explicitly approved by the project owner.

## 11. Android builds

The app uses native notification, image-picker, location, and Expo Updates configuration. JavaScript-only OTA updates do not change the launcher icon or some native permissions/configuration. Native build and Play signing remain separate concerns.

## 12. Completed and remaining work

The repository has substantial implemented functionality, but implementation status is not the same as manual verification. Phase 1 found no pending migration, clean Git state, passing frontend/backend automated checks, and several verification blockers that require Android or authenticated testing.

Phase 1 was completed. The Phase 2 source fix adds `phone` and `openingHours` to the shared partner shop PATCH validation, canonicalizes weekday drafts, normalizes closed-day times to null, and re-fetches saved shop data after PATCH success. The browser-proven live Render 400 remains unverified against a deployed fix, and Phase 2 remains blocked until authenticated PATCH and app-restart persistence verification pass.

Phase 3 now has local interval-overlap availability logic and an additive database trigger migration. It is not completed until the migration is applied to an isolated development database and live overlap, cancellation, expiry, and Android tests pass.

Phase 4 source hardening is complete. Expo Push tickets and receipts are now processed, invalid tokens are deactivated, and push registration refreshes on app resume. Native Android FCM delivery remains unverified because no `google-services.json` is present in the repository.

Phase 3 onward must proceed only one phase at a time and only after owner approval.
