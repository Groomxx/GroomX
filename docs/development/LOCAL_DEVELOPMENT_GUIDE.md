# GroomX Local Development Guide

## Frontend

```powershell
cd frontend
npm ci
npx expo start
```

Use `npx expo start --android` to open a connected Android device/emulator when configured.

## Backend

```powershell
cd backend
npm ci
npm start
```

The backend listens on `PORT` or port `3000` and binds to `0.0.0.0`.

## Android physical device

Do not use `localhost` inside the device to reach the computer. Use the development computer's LAN address and configure `EXPO_PUBLIC_API_URL` separately for local development.

Keep local development pointed to a development database or other non-production environment. Do not accidentally point destructive tests at production Supabase.

## Required environment configuration

Configure only environment variable names in source files and documentation. Store values in ignored local environment files or secure deployment settings.

Backend:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `PORT` when supplied

Frontend:

- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

## Validation

Run frontend lint and TypeScript and backend tests and TypeScript before every phase report. A migration dry run is required before any database work.
