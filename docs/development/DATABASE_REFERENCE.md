# GroomX Database Reference

## Primary account and business tables

| Table | Purpose |
|---|---|
| `users` | Customer accounts |
| `partner_accounts` | Partner accounts |
| `admin_accounts` | Protected admin accounts |
| `partner_shops` | Partner-owned shop records |
| `bookings` | Booking, payment, approval, and visit state |
| `notifications` | Durable in-app notifications |
| `push_tokens` | Device push-token registration |

The actual partner account table is `partner_accounts`, not a singular `partners_account` name.

## Booking-related fields

The baseline source and migrations reference:

- `starts_at`
- `ends_at`
- `expires_at`
- `paid_at`
- `actual_arrival_at`
- `completed_at`
- `marked_no_show_at`
- `marked_no_show_by`
- `idempotency_key`
- `booking_status`
- `payment_status`
- `platform_fee_status`

## Booking RPC

The source calls `reserve_groomx_booking` for atomic booking reservation. A migration also adds payment/approval RPC behavior. The live migration set is aligned.

## Storage

- `customer-avatars`: private customer-owned avatar objects
- `shop-photos`: partner-owned shop image objects

Private buckets must remain protected. Storage access is also covered by policies and backend ownership checks.

## Migration status

Thirteen migrations are present and all match remote migration history. A `db push --dry-run` confirmed the remote database is up to date. No schema write was performed during Phase 1.

## Phase 3 interval capacity migration

An additive migration `20261223120000_booking_interval_capacity.sql` is present but not applied.

It adds a before-insert/update trigger that:

- Locks the verified shop row.
- Counts active overlapping intervals rather than exact starts.
- Releases capacity for cancelled and expired rows because those statuses are excluded.
- Raises `SLOT_UNAVAILABLE` for overcapacity intervals.

No production migration or record write was performed.
