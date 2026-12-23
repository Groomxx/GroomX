# Phase 5 — In-App Notification Centre

## Phase overview

- Phase number: 5
- Phase name: In-App Notification Centre
- Date: 2026-12-23
- Completion status: Implemented locally; physical Android verification pending

## Implementation

The notification bell and popup on the Discover page are the only notification entry point.

The popup provides:

- Customer- or partner-owned notification history
- Timestamp and read/unread state
- Individual mark-read
- Mark-all-read
- Individual archive/delete
- Booking navigation
- Empty, loading, and error states
- Light/dark theme styling
- 99+ unread badge behavior

## Persistence and security

Existing `notifications` table fields remain in use:

- `recipient_user_id`
- `recipient_role`
- `is_read`
- `read_at`
- `archived_at`
- `booking_id`

Role-specific backend routes continue to derive account ownership from the authenticated session. RLS remains enabled.

## Verification

- Frontend lint passed.
- Frontend TypeScript passed.
- Backend tests passed.
- Backend TypeScript passed.
- Unauthenticated customer and partner notification routes return 401.
