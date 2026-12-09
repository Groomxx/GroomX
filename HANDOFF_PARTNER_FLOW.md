# GroomX Partner Flow Repair — Copilot Handoff

Updated: 2026-12-09  
Repository: `Groomxx/GroomX`  
Workspace: `C:\Users\Arjun Kumar\Documents\Projects\GroomX\GroomX`

## Purpose and current status

This file summarizes the partner onboarding, approval, identity, login, and shop-photo work completed in the local working tree, and what remains before it can be considered live and fully verified.

The code remains local and uncommitted. The linked Supabase production project is GroomX (`bujuppfjlzpxedmbsvvb`). Production schema and migration history were inspected, and the migrations `20261209110000`, `20261209123000`, and `20261209140000` have been applied. The last migration only removed the bucket-wide Storage SELECT/list policy. It left the public bucket and owner-scoped upload, update, and delete policies in place.

Production still has one unverified partner account and no shop records or photo paths. The existing account was not deleted or changed by the Storage policy migration. The deployed Render API is behind this local code: `/partner/account` returned 404 during the live probe. No backend or frontend deployment has happened.

## Intended behavior

- Keep customer and admin behavior working while repairing partner onboarding.
- Resolve password and Google sign-in to the correct customer or partner profile.
- Let a new Google user choose Partner and complete the shop form without creating a partner account first. Create or reuse the partner account only when the shop application is submitted; prevent access to the partner dashboard while approval is pending.
- Keep partner approval (`partner_accounts.is_verified`) independent from shop approval (`partner_shops.verification_status`).
- Allow an admin to approve the partner account without implicitly approving any of their shops.
- Use the already-existing `shop-photos` Storage bucket. Accept JPEG/PNG/WebP, allow at most four photos per shop, and support managing photos after registration.
- Show a successful shop-submission confirmation, return the user to the landing experience, and require partner approval before dashboard access.
- Normalize account email/phone comparisons to prevent customer/partner/Auth identity collisions.
- Prevent accidental duplicate shop submissions, including retries after a network interruption.

## Work completed locally

### Identity and authentication

- Added backend and frontend identity normalization helpers.
- Signup/login handling now normalizes email casing/whitespace and common Indian phone prefixes.
- Added profile-resolution and account-linking behavior for Google and password login, including customer/partner role conflicts and pending partner handling.
- Added a database trigger in the migration to compare normalized email/phone identities across `auth.users`, `public.users`, and `public.partner_accounts`.
- Partner profile responses include verification/profile details needed by the app. Protected partner APIs check partner verification; onboarding-only APIs remain available where needed.
- Partner sessions restore on app refresh. The app verifies the Supabase Auth user matches the partner profile before permitting Storage uploads.

### Partner approval and shop onboarding

- Selecting Partner during Google onboarding does not create an account. Submitting the shop form validates and creates/reuses the partner account and shop together.
- After a shop is submitted, an unverified partner is routed to a pending-review state and cannot enter the dashboard.
- Verified partners can use the dashboard even when one or more shops are still pending shop review.
- Existing partner sessions require a loaded profile before submitting; the first Google shop submission uses its verified Auth session directly.
- Added an idempotency key to each shop submission and a unique `(owner_id, submission_key)` index in the migration. Retries with the same key return the existing shop rather than creating another one.
- Partner approval is separate from shop approval. The admin partner directory now has an approve action that updates the exact partner account's `is_verified` field.
- After a new Google partner submits a shop successfully, the app retains the partner session and shows the pending-review state.

### Shop photos

- Photo upload and management use the existing `shop-photos` bucket.
- The migration configures the bucket for public image viewing, a 10 MB per-file limit, and JPEG/PNG/WebP MIME types. It fails instead of creating a replacement bucket if `shop-photos` is absent.
- Object paths follow `partner-{partner-id}/shop-{shop-id}/{unique-file}`.
- Storage policies check the authenticated Supabase user, partner/shop ownership, and a four-object limit. Partner APIs persist photo references and the first public URL for existing listing consumers.
- The partner UI supports selecting, adding, removing, and reviewing shop photos, with upload progress and cleanup attempts after failures.
- Public image delivery remains enabled without granting bucket-wide object listing. The broad public SELECT policy was removed in production.
- Added image selection/validation helpers.

### Admin applications

- The verified Partner directory and verified Business directory exclude unapproved records.
- Pending shop applications include photo previews and shop-approval actions.
- Pending partner applications appear separately and can be approved independently of shop approval.

### Important files

Backend:

- `backend/src/identity.ts` — new shared backend normalization helpers.
- `backend/src/signup.ts`, `backend/src/login.ts`, `backend/src/googleAuth.ts` — signup and password/Google identity resolution.
- `backend/src/partner.ts`, `backend/src/server.ts` — partner profile/session checks, shop submission, photo APIs, and protected routes.
- `backend/src/admin.ts` — partner approval operation.

Frontend:

- `frontend/App.tsx` — Google role resolution, partner routing/session restore, and submission confirmation.
- `frontend/partner/screens/PartnerScreen.tsx` — partner onboarding, pending state, dashboard gating, shop/photo flows, and retry-safe submission.
- `frontend/partner/components/ShopApplicationForm.tsx` — shop form and photo UI.
- `frontend/partner/lib/partner-api.ts` — partner API, secure Storage upload, and photo cleanup.
- `frontend/partner/lib/shop-photos.ts` — new JPG/PNG selection and size/count validation.
- `frontend/admin/screens/AdminScreen.tsx`, `frontend/admin/lib/admin-api.ts` — pending application queues, photo previews, and independent partner/shop approval actions.
- `frontend/shared/identity.ts` — new frontend phone normalization helper.
- `frontend/customer/src/screens/AuthScreen.tsx`, `frontend/customer/src/data/account.ts`, `frontend/customer/src/screens/AccountScreen.tsx` — related customer auth/account integration.
- `frontend/shared/googleAuth.ts`, `frontend/app.config.js`, `frontend/package.json`, `frontend/package-lock.json` — Google/session and Expo image-picker configuration/dependency.

Database:

- `supabase/migrations/20261209110000_groomx_account_identity_and_shop_photos.sql` — partner verification default, identity trigger, shop photo references/idempotency index, existing bucket settings, and Storage ownership/capacity policies.
- `supabase/migrations/20261209123000_fix_partner_shop_photo_helper.sql` — hardened Storage helper.
- `supabase/migrations/20261209140000_remove_shop_photo_list_policy.sql` — removed bucket-wide public SELECT/list access.

## Validation completed

Passed:

- Backend: `npx tsc --noEmit`
- Frontend: `npx tsc --noEmit`
- Frontend: `npm run lint`
- Frontend: `npx expo export --platform web`
- Repository: `git diff --check`
- Production: migration dry-run showed only the Storage policy cleanup; applied migration and verified the bucket remains public with only owner-scoped INSERT/UPDATE/DELETE policies.
- Production: verified the existing partner account and shop counts remain unchanged (one unverified partner, zero shops, zero photo paths).

Not completed:

- Local Supabase/Docker Postgres is not running, so local database lint was not available.
- Live Auth, photo upload, admin approval, and complete end-to-end testing have not been run.
- No production backend/frontend code deployment has happened. Backend deployment is separate from the configured Expo builds; the local repository does not contain Render deployment configuration.

## Remaining work — recommended order

1. **Deploy the backend to the existing Render service.** The deployed API is currently missing routes present in this code, including `/partner/account`. Confirm Render service/repository/branch settings and deploy the backend before updating the frontend.
2. **Deploy the client only after the backend is live.** The image-picker plugin changes native configuration, so native Android builds require a new EAS build; web hosting is separately configured and not present in this repository.
3. **Review current identity collisions** before merging, deleting, or reassigning any existing profile. Existing production data must remain intact.
4. **Run end-to-end checks** with authorized test accounts:
   - Password and Google login for customer, approved partner, unverified partner without a shop, and unverified partner with a submitted shop.
   - New Google user role choice and existing Google profile resolution; ensure a customer/partner collision is reported instead of silently choosing a role.
   - Partner submission with zero photos and with one through four JPG/PNG photos; reject unsupported files, oversized files, and a fifth photo.
   - Double-click/retry shop submission and confirm only one shop is created.
   - Add/remove photos after registration, verify persisted URLs/references, check ownership denial, and confirm failed upload cleanup behavior.
   - Admin partner approval persists and enables partner access, while shop approval remains a separate action.
   - Refresh/browser restart restores the correct route; customer and admin flows continue to work.
8. **Test native upload behavior** as well as web export. The web bundle builds, but native image-picker and Storage upload runtime behavior has not been exercised.

## Notes for the next Copilot session

- Start by reading this handoff, checking `git status`, and reviewing the current diff. These changes are still uncommitted; preserve unrelated user changes.
- Keep the customer/admin experience unchanged except where shared identity/auth integration requires it.
- Do not claim production is repaired until the migration is safely applied and live flows are tested.
- Do not merge/delete existing duplicate accounts without investigating account ownership and dependent data.
- If Supabase access is still unavailable, continue with local/static review only and report the blocker clearly.
