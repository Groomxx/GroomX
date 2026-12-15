# GroomX Project Status and Handover

Last updated: 2026-12-16

## 1. Project overview

GroomX is a salon/barbershop marketplace for:

- **Customers:** discover verified shops, view services and opening hours, create bookings, make or complete payments, and review booking history.
- **Partners:** register and submit shop applications, upload shop photos, manage submitted shops and bookings, view visit history, and review analytics.
- **Administrators:** review customer, partner, and shop directories, approve partner accounts, approve shops, and inspect dashboard summaries.

The project is an Expo/React Native application that can run on Android, iOS, and web. The product shares one frontend entry point across customer, partner, and admin experiences.

### Technology stack

| Area | Technology |
|---|---|
| Frontend | Expo, React 19, React Native 0.88, React Native Web |
| Language | TypeScript |
| Frontend auth/database | Supabase JS |
| Backend | Node.js HTTP server using built-in `node:http` |
| Backend language/runtime | TypeScript run by Node.js 26 with the experimental TypeScript type stripping flag |
| Database | Supabase/PostgreSQL |
| Authentication | Supabase Auth plus GroomX application session tokens |
| Payments | Razorpay payment links, HMAC webhook verification, Test Mode used for checks |
| Storage | Supabase Storage bucket `shop-photos` |
| OTA distribution | Expo Updates/EAS |
| Android distribution | Expo/EAS; `app.json` currently declares Expo version `1.0.3`, Android `versionCode` 7 |

### Architecture

```text
GroomX/
  frontend/  Expo/React Native application
  backend/   Node.js HTTP API
  supabase/  SQL migrations
  .cursor/   project assistant rules
```

- The frontend calls the configured backend API for application operations.
- The backend uses the Supabase service/secret key on the server and does not expose direct-table access to normal frontend roles.
- Supabase Auth handles Google sign-in and linked authentication identities.
- The PostgreSQL database stores customer accounts, partner accounts, shops, bookings, and application identity fields.
- Partner/shop approval and customer/partner authentication are separate concepts.

## 2. Folder structure

| Path | Purpose |
|---|---|
| `frontend/App.tsx` | Shared app shell, role routing, Google callback/session handling, OTA startup checks, navigation state |
| `frontend/customer/` | Customer screens, account/booking data functions, discovery and shop browsing |
| `frontend/partner/` | Partner dashboard, shop application, photo handling, analytics, partner API functions |
| `frontend/admin/` | Administrator screen and API functions |
| `frontend/shared/` | Supabase client, Google auth, API URL, session storage, identity helpers |
| `backend/src/server.ts` | HTTP routing, request validation, CORS, rate limiting, API endpoints |
| `backend/src/signup.ts`, `login.ts` | Customer/partner/admin credential registration and login |
| `backend/src/googleAuth.ts` | Google account resolution and profile linking |
| `backend/src/bookings.ts` | Booking availability, lifecycle, Razorpay, webhook and visit actions |
| `backend/src/partner.ts` | Partner account, shop and photo operations |
| `backend/src/admin.ts` | Admin directories and approval actions |
| `backend/src/analytics.ts` | Partner analytics calculations |
| `backend/src/security.test.ts` | Password verification test |
| `supabase/migrations/` | Applied and proposed database migrations |
| `frontend/app.json` | Expo product configuration, Android package/version, permissions and updates |
| `frontend/app.config.js` | Expo plugin additions for fonts and image picking |
| `frontend/eas.json` | EAS preview and production build profiles |

## 3. Current Git and Android state

Verified facts:

- Branch: `arjun-dev`
- Latest commit: `2fceb876d4218bc2327e366d79f0c84c1bb20a38`
- Latest commit subject: `version changed`
- The worktree was clean before this handover file was created.
- Expo app version: `1.0.3`
- Android package: `com.groomx.app`
- Android `versionCode`: `7`
- Commit `2fceb87` changes the Android app version information and is the commit referred to by the version-change request.

Recent relevant commits include login changes, OTA testing, final OTA checks, the About Us partner CTA fix, and Google/partner account fixes.

The repository is not at a detached commit and is tracking `origin/arjun-dev`.

## 4. Local development environment

### Required software

Verified from the environment or repository:

- Node.js `v26.4.0`
- npm `12.0.2`
- Expo SDK `58`
- React Native `0.88.1`
- Android Studio or a development device is needed only for native Android testing
- A macOS machine is required for local iOS builds
- Docker is not confirmed available for a local Supabase database

Do not assume a global Expo CLI is installed. Use the npm scripts or `npx` as declared by the project.

### Start the backend

```powershell
cd backend
npm ci
npm start
```

The backend uses `backend/.env` and defaults to port `3000`. The local root URL is:

```text
http://localhost:3000
```

`backend/.env` is not committed. Required variable names are documented in `backend/.env.example`:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `PORT` is optional; the code defaults to `3000`

Never copy secret values into source files or this document.

Run backend security tests:

```powershell
cd backend
npm test
```

The backend package also provides `npm run connect` for its connection check.

### Start the frontend

```powershell
cd frontend
npm ci
npm run web
```

The default Expo web URL depends on Expo output, commonly `http://localhost:8081/`. Use the exact URL printed by Expo if it differs.

Alternative frontend commands:

```powershell
npm start
npm run android
npm run ios
npm run web
```

The frontend communicates with the backend through `EXPO_PUBLIC_API_URL`. In source, the fallback is the deployed Render API; a local environment override is recommended for local development.

Frontend environment variable names:

- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`
- `EXPO_PUBLIC_SUPABASE_ANON_KEY` (fallback name supported by code)

Do not place a Supabase secret/service key in the frontend.

### Browser limitations

- Payment flows, Supabase OAuth redirects, secure storage, native image picking, device location, camera/gallery access, Android hardware back behavior, and physical OTA behavior cannot be fully validated in a browser.
- Web storage uses `localStorage`; Android uses Expo Secure Store.
- Google Sign-In callback behavior must be tested on web and native with the correct callback URL.
- Native shop-photo selection, location, and maps require Android/device testing.

## 5. Build and distribution investigation

P0 status: `[~]` partially investigated, not build-tested.

### Existing project state

- The Expo project is currently managed through Expo configuration.
- There is no checked-in `frontend/android/` native directory.
- There is no checked-in Gradle wrapper in the frontend project.
- `frontend/package.json` has `npm run build:apk`, which invokes an **EAS preview cloud APK build**.
- `frontend/eas.json` defines preview APK and production app-bundle profiles.

### Local Gradle workflow

This project may support a local Gradle build after generating a native Android directory with Expo prebuild, but that workflow is not currently checked in or locally verified.

Example candidate commands, **to be tested only when authorized**:

```powershell
cd frontend
npx expo prebuild --platform android
cd android
.\gradlew.bat assembleDebug
```

Before using them:

- Treat native-directory generation as a source/configuration change.
- Check whether Expo prebuild introduces expected native files and plugin configuration.
- Use a normal debug APK for local testing.
- Do not generate a release APK/AAB with production signing until explicitly authorized.
- Do not run `npm run build:apk` or any EAS build merely for normal local development.

## 6. Database and Supabase architecture

Database account model:

| Entity | Purpose |
|---|---|
| `users` | Customer accounts |
| `partner_accounts` | Partner/provider accounts |
| `partner_shops` | Shops owned by partners |
| `admin_accounts` | Administrator accounts |
| `bookings` | Appointments, payment state and visit lifecycle |

Current migrations include:

- Booking history and payment/visit columns.
- Booking status and access-control corrections.
- Account identity normalization and cross-role collision protection.
- Partner verification default.
- Partner shop photo arrays and submission idempotency.
- Existing `shop-photos` bucket configuration and ownership policies.

Existing `partner_shops` fields include `latitude` and `longitude`, and the shop application code requires a selected shop location. Customer-specific saved-address storage was not confirmed.

All direct production schema/auth/payment/OAuth changes require separate explicit authorization.

## 7. Completed features and verification state

| Feature | Implementation status | Verified status | Notes |
|---|---|---|---|
| Customer credential registration | [x] Implemented | [~] Static/build verification; live E2E not fully recorded | Password strength, normalization, account uniqueness and backend signup exist |
| Customer credential login | [x] Implemented | [~] Partially/live-confirmed in prior flows | Session restore exists; full role matrix should be retested |
| Customer Google login | [x] Implemented | [~] Code complete; live flow needs retest after account changes | Supabase PKCE and account resolution exist |
| Customer role selection | [x] Implemented | [~] Role flow implemented; live retest needed | New Google users choose customer or partner |
| Customer account display | [x] Implemented | [~] API/UI present; live profile E2E not fully documented | Shows name, email, phone, status and member date |
| Customer profile editing | [ ] Not started | [ ] Not verified | Read-only profile display exists; no confirmed update API/UI |
| Customer booking discovery and shop search | [x] Implemented | [~] Build/static verification | Requires reachable deployed backend for real data |
| Customer booking creation | [x] Implemented | [~] Test/partial | Slots and booking lifecycle exist; full slot edge cases remain pending |
| Booking history | [x] Implemented | [~] User-confirmed redirect/history, exact row not independently inspected | Payment/visit metadata support is implemented |
| Razorpay Test Mode payment | [x] Implemented | [~] Test Mode checkout reportedly successful | Live mode and cancelled/failed flows remain unverified |
| Razorpay webhook handling | [x] Implemented | [~] Signature and smoke checks passed; exact delivery log not independently inspected | Verify secret and subscriptions carefully |
| Pay-at-shop booking/payment state | [x] Implemented | [~] Code/database support present | Requires end-to-end partner/customer testing |
| Partner credential registration | [x] Implemented | [~] Implemented; live E2E incomplete | Password and role linking exist |
| Partner credential login | [x] Implemented | [~] Implemented; live matrix incomplete | Approval and shop state gate partner dashboard |
| Partner Google registration/onboarding | [x] Implemented | [~] Implemented; live/native E2E incomplete | New partner may submit shop before separate account approval |
| Partner account verification | [x] Implemented | [~] Admin action implemented; live approval needs retesting | Partner and shop approval remain separate |
| Partner shop application | [x] Implemented | [~] Code/build verified; live submission incomplete | Includes opening hours, services, capacity, location and terms |
| Partner shop-photo selection/upload | [x] Implemented | [~] Code and migrations present; native upload E2E incomplete | JPEG/PNG/WebP, max four photos, ownership policies |
| Partner shop management | [~] Partially implemented | [~] View/delete/photo flows exist; edit scope unverified | No full general profile/shop edit workflow confirmed |
| Partner analytics | [x] Implemented | [~] Build/static verification | Real-data accuracy requires end-to-end verification |
| Partner booking actions | [x] Implemented | [~] Partially/live unverified | Approve, reject, check-in, paid and no-show operations exist |
| Partner visit history | [x] Implemented | [~] Code present | Search/filter behavior needs native and live verification |
| Admin credential login | [x] Implemented | [~] Implemented; live access needs verification | Credential-only admin flow is expected |
| Admin dashboard and directories | [x] Implemented | [~] Code present | Real-data end-to-end verification pending |
| Admin partner/shop approval | [x] Implemented | [~] Implemented; live E2E incomplete | Independent approval actions |
| Session persistence | [x] Implemented | [~] Code and storage separation verified; browser/resume tests incomplete | Secure Store native; localStorage web |
| OTA startup update handling | [x] Implemented | [~] Crash guard present; final physical-device OTA test incomplete | Compatible Expo update channels remain configured |
| Customer profile photo | [ ] Not started | [ ] Not verified | Initials/avatar display only |
| Password recovery/reset | [!] Known placeholder | [ ] Not implemented | Forgot-password UI states that no server reset message is sent |
| Location picker/customer addresses | [!] Not started | [ ] Not verified | Partner shop coordinates exist; no confirmed customer saved-address model |
| Mobile OTP | [ ] Not started | [ ] Not verified | Requires Supabase SMS-provider investigation and paid-service approval |

## 8. Previously resolved issues

### Google authentication and role selection

- **Issue:** Google callbacks and existing profile roles could be resolved ambiguously or create the wrong account type.
- **Resolution:** Supabase PKCE resolution uses verified Auth identities, existing profile linking, customer/partner role state, account conflict reporting, and role-specific onboarding.
- **Status:** Implemented. Live end-to-end retesting is still required after account/provider changes.

### Become a Partner from About Us

- **Issue:** Partner Google onboarding from the About Us call-to-action needed to preserve the intended role and partner application flow.
- **Resolution:** Commit `f7711ea` updates Google/partner routing and callback intent state so partner intent is retained.
- **Status:** Implemented and should be retested in web and Android.

### Partner registration and verification

- **Issue:** Partner onboarding could be confused with separate partner-account and shop-verification states.
- **Resolution:** Partner account verification is stored on `partner_accounts.is_verified`; shop verification is stored separately on `partner_shops.verification_status`. Google partner onboarding can collect shop details before final account approval. Admin approval actions are independent.
- **Status:** Implemented; live approval/photo submission retesting remains pending.

### Supabase database trigger issues

- **Issue:** Cross-role email/phone/Auth identity collisions and partner verification/photo schema mismatch needed database protection.
- **Resolution:** Identity normalization and trigger migrations were added. Partner shop photo arrays, submission keys, and existing bucket constraints were migrated.
- **Status:** Migration files exist and production migration history was inspected/applied in earlier work, according to existing audit records. Reconfirm exact current production state before new schema work.

### Session persistence and app resume

- **Issue:** Sessions and Google callback state needed consistent restoration across web/native resumes.
- **Resolution:** Web uses `localStorage`; native uses Expo Secure Store. Customer and partner session keys are restored and loaded before dashboard routing.
- **Status:** Implemented, with browser/device retesting still needed.

### OTA update crash

- **Issue:** OTA/resume behavior could encounter web-only `window.addEventListener`/`window.removeEventListener` APIs on unsupported runtime contexts.
- **Resolution:** The AuthScreen web event handlers guard for `window` and the required event APIs before registering and removing `pageshow`.
- **Status:** Resolved in source. Physical Android OTA behavior remains to be tested.

### Razorpay and booking history

- **Issue:** Payment timestamps and visit fields could be missing or not displayed after successful checkout.
- **Resolution:** Additive migrations add missing fields; booking history includes Razorpay/payment details and successful checkout redirects to My Bookings.
- **Status:** Test Mode user-confirmed flow and signature checks pass; exact production delivery log remains partially unverified.

## 9. Known limitations and known issues

- `[!]` About Us screen performance and Android ANR are reported and require investigation.
- `[!]` Become a Partner → Continue with Google flow requires live/native retesting, especially callback and role preservation.
- `[!]` Forgot password is a placeholder, not a real Supabase recovery flow.
- `[!]` Customer and partner profile editing is not confirmed.
- `[!]` Customer photo upload/storage is not implemented.
- `[!]` Customer addresses and the location-picking workflow are not fully implemented.
- `[!]` Mobile OTP is unimplemented and may require paid Supabase/SMS-provider configuration.
- `[~]` The deployed backend may not be running the latest local backend code; earlier live `/partner/account` probing reported 404.
- `[~]` Native shop photo upload and Google flows need physical Android testing.
- `[~]` Booking-slot edge cases need a rules review.
- `[~]` Maps are described as temporarily disabled in existing README notes; shop coordinates can still be set using location permission.
- `[~]` Local Supabase/Docker database setup was not available during prior verification.
- `[~]` No native `android/` directory is checked in, so local Gradle behavior is unverified.

## 10. Remaining roadmap

Statuses use `[ ]` not started, `[~]` partial/needs verification, `[!]` active known issue, and `[x]` completed and verified.

### P0 — Current build and development workflow

- `[~]` Investigate local APK/AAB generation.
- `[~]` Determine whether the managed Expo project supports a generated local Gradle directory.
- `[~]` Document prerequisites and exact candidate Gradle commands.
- `[ ]` Test local build workflow only after explicit authorization.
- `[ ]` Confirm no EAS quota or production configuration is consumed during normal local development.

**Highest-priority pending task:** P0 build workflow investigation and verification. Do not run a build without user approval.

### P1 — About Us performance and partner Google registration

- `[!]` Measure the About Us screen delay and reproduce Android ANR.
- `[!]` Trace the Become a Partner → Continue with Google callback and role persistence.
- `[ ]` Re-test normal customer/partner credential login and existing-profile role selection.

### P2 — Booking slot timing

- `[!]` Review shop opening hours, service duration, booking intervals and buffers.
- `[!]` Add closing-time validation for the last slot.
- `[ ]` Verify conflicting/capacity bookings and date rollover.

### P3 — Customer and partner profile editing

- `[ ]` Inspect and approve the existing profile data model.
- `[ ]` Add customer profile editing.
- `[ ]` Add partner profile editing.
- `[ ]` Protect ownership and admin-controlled verification fields.

### P4 — Customer profile photo

- `[ ]` Add camera/gallery selection.
- `[ ]` Add preview and confirmation.
- `[ ]` Upload through secure Supabase Storage.
- `[ ]` Preserve the previous photo if upload fails.

### P5 — Password reset and password management

- `[ ]` Implement Supabase password recovery.
- `[ ]` Support Google-authenticated users setting a password securely.
- `[ ]` Handle expired, invalid and malformed recovery links.
- `[ ]` Remove the forgotten-password placeholder.

### P6 — Location picker for Customer and Partner

- `[ ]` Reuse existing shop `latitude`/`longitude` fields.
- `[ ]` Add current-location detection.
- `[ ]` Add manual address search.
- `[ ]` Add map interaction and adjustable pin.
- `[ ]` Add reverse geocoding and address confirmation.
- `[ ]` Store customer addresses and partner shop locations separately.
- `[ ]` Inspect whether a customer-address table/fields are needed before schema changes.

### P7 — Mobile OTP

- `[ ]` Investigate Supabase Phone Auth and Indian SMS provider availability/cost.
- `[ ]` Confirm India coverage and recurring/one-time pricing.
- `[ ]` Do not enable or fund paid services without approval.

## 11. Strict development rules

Future sessions must follow these rules:

1. Work locally first and make changes in the existing repository.
2. Do one task at a time.
3. Investigate existing implementation and Git history before changing it.
4. Explain the proposed root-cause fix briefly before implementation.
5. Implement only the approved task.
6. Run the smallest relevant tests, lint and web build.
7. Report changed files and results.
8. Wait for user approval and user testing.
9. Do not start the next roadmap task automatically.
10. Reuse existing components and database structures.
11. Do not add duplicate implementations or unrelated dependencies.
12. Do not refactor unrelated UI or behavior.

### Production restrictions

Without explicit user permission, do not:

- Change Render configuration or deploy to Render.
- Change Expo/EAS production configuration or channels.
- Publish OTA updates.
- Create production APK/AAB builds.
- Change Supabase production schema or authentication settings.
- Change production database records or migration state.
- Change Google Cloud OAuth settings.
- Push commits or push branches to GitHub.
- Upgrade paid subscriptions or enable paid SMS/payment services.
- Modify or print production environment secret values.

The intended workflow is:

```text
Local coding -> Local browser/device testing -> User approval
-> User pushes GitHub -> APK/AAB build -> Android testing
-> Production release decision
```

## 12. Testing checklist

### Static/local checks

- [ ] Frontend starts with `npm run web`.
- [ ] Frontend TypeScript passes.
- [ ] Frontend lint passes.
- [ ] Expo web export succeeds.
- [ ] Backend starts on port `3000`.
- [ ] Backend password/security test passes.
- [ ] Backend TypeScript check passes.
- [ ] Git diff contains only the approved files.

### Customer

- [ ] Credential registration and login.
- [ ] Google login with new account.
- [ ] Existing customer Google account.
- [ ] Cross-role conflict handling.
- [ ] Shop discovery and filtering.
- [ ] Service selection and opening slots.
- [ ] Closing-time/last-slot validation.
- [ ] Pay-at-shop and Razorpay booking flows.
- [ ] Booking history and status transitions.
- [ ] Session restore after refresh/background/resume.

### Partner

- [ ] Credential registration/login.
- [ ] Google partner onboarding.
- [ ] Shop submission and idempotent retry.
- [ ] Shop photo upload with zero, one and four photos.
- [ ] Reject unsupported/oversized/fifth photo.
- [ ] Pending and verified partner routing.
- [ ] Shop and partner independent approval.
- [ ] Bookings, check-in, paid, no-show and visit history.
- [ ] Analytics against real data.
- [ ] Session restore and logout.

### Admin

- [ ] Credential login.
- [ ] Dashboard summaries.
- [ ] Customer, partner and business directories.
- [ ] Partner approval.
- [ ] Shop approval.

### Android native

- [ ] Cold start.
- [ ] About Us navigation and ANR checks.
- [ ] Google OAuth callback.
- [ ] Secure session persistence.
- [ ] Camera/gallery selection.
- [ ] Device location and shop coordinates.
- [ ] OTA startup/update behavior.
- [ ] Payment redirect and booking history.

## 13. Existing documentation and migration files

- `frontend/README.md` — app run, Google redirects, OTA and cloud build overview.
- `HANDOFF_PARTNER_FLOW.md` — prior partner Google, shop photo and approval handoff.
- `GROOMX_DATABASE_AND_RAZORPAY_AUDIT_REPORT.md` — Supabase schema, migration and Razorpay audit.
- `supabase/migrations/` — database migration history.
- `frontend/customer/AGENTS.md` and `frontend/partner/AGENTS.md` — area-specific repository instructions.

Existing documents can contain historical production observations. Verify against actual source/Git state before relying on a deployment step.

## 14. Verification gaps

The following could not be fully verified during this handover inspection:

- Exact current deployed Render backend revision.
- Exact production Supabase migration state beyond existing migration/audit evidence.
- Complete live customer/partner/admin role matrix.
- Physical Android About Us ANR reproduction and fix.
- Native OTA update behavior on a freshly installed APK.
- Physical camera/gallery and location behavior.
- Exact local Gradle prebuild/build behavior.
- Full customer/partner profile-editing absence/partial implementation beyond source searches.
- OTP provider cost and India availability.

## 15. Next recommended task

Start with **P0: build-workflow investigation**.

Do not run EAS or production builds. Determine the exact generated local Android/Gradle workflow, prerequisites and debug APK commands, and validate them only if the user authorizes a build. Stop after P0 results and wait for approval before moving to P1.
