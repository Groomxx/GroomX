# GroomX API Reference

## Public routes

- `GET /` — backend health response
- `GET /shops` — verified public shops
- `GET /availability` — shop availability
- `POST /signup` — customer signup
- `POST /login` — customer login
- `POST /partner/signup` — partner signup
- `POST /partner/login` — partner login
- `POST /admin/login` — admin login
- `POST /auth/google/resolve`
- `POST /auth/google/register`
- `POST /webhooks/razorpay`

## Protected customer routes

- `GET/PATCH /customer/account`
- `GET/PATCH /customer/account/photo`
- `GET /customer/account/photo-url`
- `GET/PATCH /customer/notifications`
- `GET/POST /bookings`
- `POST /bookings/:id/cancel`
- `POST /auth/password`
- `POST /auth/session/restore`

## Protected partner routes

- `GET/PATCH /partner/account`
- `GET/POST /partner/shops`
- `GET/PATCH/DELETE /partner/shops/:id`
- `GET/PATCH/DELETE /partner/shops/:id/photos`
- `POST /partner/google/shops`
- `GET/PATCH /partner/bookings`
- `GET /partner/visit-history`
- `GET /partner/analytics`
- `GET/PATCH /partner/notifications`

## Protected admin routes

- `GET /admin/dashboard`
- `GET /admin/customers`
- `GET /admin/partners`
- `GET /admin/businesses`
- `GET /admin/shops`
- `GET /admin/partner-applications`
- `POST /admin/partners/:id/approve`
- `POST /admin/shops/:id/approve`

## Shared device route

- `POST /push-tokens`

Authentication is supplied with bearer Supabase/app session tokens as appropriate for each route. `404` and method-specific responses must not be interpreted as successful data operations.
