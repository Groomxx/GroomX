# GroomX Known Issues

## Confirmed by baseline or Phase 2

- Notification deletion API/UI behavior is not part of the current identified notification implementation.
- Production backend deployment state is not represented by checked-in infrastructure configuration.
- Live Android push delivery and tap navigation remain unverified.
- Partner schedule persistence implementation needs authenticated Android app restart verification.
- Authenticated profile, shop edit, avatar, and partner-session flows need Android verification.
- Password reset redirect allowlist and email template delivery remain manual configuration concerns.
- Admin responsive layout and theme behavior require visual verification.
- Location picker and password visibility implementations are not confirmed as complete baseline features.

## High-risk areas

- Authentication and session restoration
- Supabase RLS and account ownership
- Booking concurrency and payment callbacks
- Push-token ownership
- Private Storage signed URLs
- Native Android notification configuration
- OTA and native build boundaries

## Not confirmed

- Exact live booking concurrency behavior
- Live notification delivery in foreground/background/terminated states
- Live shop schedule database persistence
- Live overlapping-duration booking capacity
- Live database trigger concurrency protection
- Live Android foreground, background, and terminated push delivery
- Matching Firebase `google-services.json` and EAS FCM credentials
- Live local backend from a physical Android device
- Cross-screen theme contrast
- Admin layout on narrow screens
