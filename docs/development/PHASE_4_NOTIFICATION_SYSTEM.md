# Phase 4 — Complete Notification System

## Audit findings

- Supabase `notifications` and `push_tokens` tables already existed.
- The backend created durable notification rows and sent Expo Push.
- Notification event logic existed for new, approved, declined, cancelled, completed, and no-show bookings.
- Realtime notification subscriptions and push-tap routing existed.
- Marking individual notifications read existed.
- Mark-all-read, individual delete, and logout push-token deactivation were missing.
- The customer and partner notification panels existed but did not expose delete or mark-all consistently.
- The Discover header had a theme control labeled with a bell-style area, but no notification bell/badge.
- No Android `google-services.json` or iOS Firebase configuration exists in the repository.

## Root causes

1. Phase 4 infrastructure was present, but the inbox was incomplete.
2. Push receipt validation and token lifecycle were only partially reliable.
3. No native Firebase Android credentials were present.
4. Multiple customer/partner screens needed consistent mark-all/delete actions.
5. The notification bell and unread badge were not present in the logged-in Discover header.

## Implemented

### Backend

- Added mark-all-read for customer and partner notifications.
- Added owner-scoped individual notification archive/delete.
- Added authenticated push-token deactivation for logout.
- Added booking-expired notification event support.

## Dashboard cleanup

- The customer dashboard no longer renders notification controls or notification cards.
- The partner dashboard no longer renders the Notifications CTA or notification listing.
- Dashboard-specific notification fetch/state/subscription code was removed.
- Discover remains the sole notification entry point.

## Landing-page notification popup

- The notification bell opens a modal directly over the Discover landing page.
- It is shown only for authenticated customer or partner accounts.
- The same popup supports read-one, read-all, delete, timestamps, unread styling, empty state, loading, and retry.
- Mark-read and delete update optimistically and roll back if the API fails.
- Read/delete operations use the existing notification backend and Supabase `is_read`, `read_at`, and `archived_at` fields.
- The popup polls only while open and subscribes to the existing Supabase notification Realtime channel.
- Notification taps close the popup and open the related booking destination.
- Preserved `event_key` uniqueness and server-generated notification rows.
- Preserved existing notification RLS and role checks.

### Frontend

- Added customer mark-all, delete, and 99+ unread badge behavior.
- Added partner mark-all, delete, date display, and inbox actions.
- Added a notification bell to the authenticated customer/partner Discover header.
- Added partner unread-count loading and app-resume refresh.
- Added push-token deactivation during customer and partner logout.
- Preserved existing notification tap routing to booking details.

## Firebase decision

Expo Push can remain the service used by the backend. Expo sends Android pushes through Firebase Cloud Messaging transport for standalone native Android builds.

Required for real Android delivery:

- A Firebase project linked to Android package `com.groomx.app`.
- `google-services.json` for the Android app.
- Matching EAS Android credentials/FCM configuration.
- An installable native Android build.

`google-services.json` must remain private and is ignored from Git. It does not require Firebase Authentication or a separate Firebase database.

An Expo OTA update cannot replace missing native Firebase configuration. A new APK/AAB build is required after native credential/configuration changes.

## Database and migrations

- No notification-table migration was required for mark-all/delete because `archived_at`, `is_read`, and `read_at` already existed.
- Individual delete uses the existing `archived_at` archive field.
- Existing notification RLS remains enabled.
- No production notification records or push tokens were deleted.

## Testing

Passed:

- Backend tests.
- Backend TypeScript.
- Frontend lint.
- Frontend TypeScript.
- Expo public configuration.
- Diff whitespace check.
- Badge 0/1/99/100 regression test passed.
- Unauthenticated customer notification route returned HTTP 401.
- Unauthenticated partner notification route returned HTTP 401.

Not verified:

- Live Expo ticket/receipt delivery.
- Physical Android foreground/background/terminated push delivery.
- Notification sound.
- Tap cold-start navigation.
- Firebase credentials and EAS native build.

## Remaining manual steps

1. Obtain approval to create/configure Firebase for `com.groomx.app`.
2. Add `google-services.json` to the secure local build environment.
3. Configure matching EAS credentials.
4. Build a native APK explicitly approved for testing.
5. Test customer and partner login/token registration.
6. Test booking, approval, rejection, expiration, foreground, background, and terminated states.
7. Verify mark-read, mark-all, delete, unread count, and notification taps.

No Render deployment, GitHub push, OTA update, native build, credential creation, or production database change was performed in source implementation.
