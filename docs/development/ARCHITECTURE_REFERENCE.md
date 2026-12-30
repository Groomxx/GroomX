# GroomX Architecture Reference

## Dependency map

```text
Expo/React Native frontend
  |-- customer screens
  |-- partner screens
  |-- admin screens
  `-- shared API/auth/notification/session utilities
          |
          v
Node.js backend HTTP API
  |-- signup/login/session handlers
  |-- account/profile handlers
  |-- shop and schedule handlers
  |-- booking and Razorpay handlers
  |-- notification and push-token handlers
  `-- admin handlers
          |
          v
Supabase
  |-- PostgreSQL tables and RPC functions
  |-- Supabase Auth
  |-- Row Level Security
  `-- Storage buckets
```

## Frontend entry points

- `frontend/App.tsx` — app-level role routing and session restoration
- `frontend/customer/` — customer functionality
- `frontend/partner/` — partner functionality
- `frontend/admin/` — admin functionality
- `frontend/shared/` — API, identity, session, Supabase, notifications, and pricing utilities

## Backend entry points

- `backend/src/server.ts` — HTTP routing and request handling
- `backend/src/login.ts`, `signup.ts`, `googleAuth.ts` — identity and session flows
- `backend/src/partner.ts` — partner/shop operations
- `backend/src/bookings.ts` — availability and booking lifecycle
- `backend/src/notifications.ts` — durable notifications and Expo Push
- `backend/src/admin.ts` — protected admin operations

## Data flows

- Landing, customer, partner, and admin sessions are restored by frontend session utilities and backend session validation.
- Customer bookings call the backend, which validates shop data, availability, and ownership, then calls a database reservation RPC.
- Partner shop edits call the protected backend PATCH route and update the `partner_shops` row.
- Push notifications are inserted by backend booking logic and sent through Expo Push.
- Customer private avatars are signed by the backend.
- Partner shop photos use authenticated Storage operations and persisted photo paths.
