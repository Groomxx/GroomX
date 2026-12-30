# GroomX Local Development Guide

## Architecture

- Frontend: Expo/React Native in `frontend`
- Backend: Node.js HTTP server in `backend/src/server.ts`
- Database: Supabase
- Backend local port: `3000`
- Expo Metro local port: `8081`
- Expo web port depends on Expo CLI and commonly uses `8081` or its next available port
- Production remains on the existing Render URL and is not modified by local scripts

The local environment uses the existing production Supabase project until a separate development Supabase project is created. Do not run destructive tests against production data.

## Start terminals

Combined local development from the repository root:

```powershell
npm run dev
npm run dev:backend
npm run dev:frontend
npm run dev:emulator
npm run dev:lan
npm run check:local
npm run branding
```

Terminal 1, backend with automatic restart:

```powershell
cd backend
npm ci
npm run dev
```

Terminal 2, Expo for an Android emulator:

```powershell
cd frontend
npm ci
npm run android:local
```

Terminal 2, Expo for a physical Android device:

```powershell
cd frontend
npm run android:lan
```

Physical-device mode detects the laptop LAN IPv4 address and sets `EXPO_PUBLIC_API_URL` to `http://<laptop-LAN-IP>:3000`.

General Expo development:

```powershell
cd frontend
npm run dev
npm run dev:lan
npm run dev:emulator
```

Stop servers with `Ctrl+C` in each terminal.

## Backend scripts

- `npm start`: normal local/backend start
- `npm run dev`: Node automatic restart using `--watch`
- `npm run dev:network`: same watch mode, explicitly intended for LAN testing

The backend binds to `0.0.0.0:3000` and is reachable from the laptop and devices on the same network.

Health check:

```powershell
Invoke-RestMethod http://localhost:3000/
```

## Supabase safety

No local Supabase container is currently running. Docker/Podman was not available during setup, and the CLI is linked to the GroomX production project.

Preferred setup:

1. Create or select a separate Supabase development project.
2. Copy migrations into the new project only after review.
3. Use development project values in ignored local environment files.
4. Do not alter or delete production records.

If a separate project is unavailable, use read-only or authorized test accounts and treat all backend writes as production writes.

Environment names only:

Backend:

- `SUPABASE_URL`
- `SUPABASE_SECRET_KEY`
- `RAZORPAY_KEY_ID`
- `RAZORPAY_KEY_SECRET`
- `RAZORPAY_WEBHOOK_SECRET`
- `PORT`

Frontend:

- `EXPO_PUBLIC_API_URL`
- `EXPO_PUBLIC_SUPABASE_URL`
- `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`

Store values in ignored `.env`, `.env.development`, or deployment settings.

## Frontend environment modes

`frontend/.env.development` is the emulator default and points to `http://10.0.2.2:3000`.

`.env.production` remains the production API and Supabase configuration.

Physical-device scripts set the API dynamically and do not edit `.env.production`.

To switch manually in PowerShell:

```powershell
$env:EXPO_PUBLIC_API_URL = "http://<laptop-LAN-IP>:3000"
npx expo start
```

To use Render explicitly:

```powershell
$env:EXPO_PUBLIC_API_URL = "https://groomx-6lyg.onrender.com"
npx expo start
```

Do not use this manual Render mode for local backend testing.

## Android emulator

- Android emulator maps host `localhost:3000` to `10.0.2.2:3000`.
- The emulator script uses that address automatically.
- Start Windows Subsystem for Android or Android Studio Emulator before opening Expo.

## Physical Android device

1. Connect the phone and laptop to the same Wi-Fi network.
2. Allow Node.js through Windows Private-network firewall on TCP port `3000`.
3. Start the backend.
4. Run `npm run android:lan`.
5. Open the Metro app QR connection.
6. Verify the backend health endpoint from the phone browser at `http://<laptop-LAN-IP>:3000/`.

Do not use `localhost` inside a physical phone.

## Verify local routing

In the frontend Metro terminal or browser developer tools, confirm API requests use:

- Emulator: `http://10.0.2.2:3000`
- Physical device: `http://<laptop-LAN-IP>:3000`

They must not use the Render hostname during local testing.

The backend startup log and `/` health response confirm the listener is local.

## Troubleshooting

- `ECONNREFUSED`: verify the backend is running and port `3000` is available.
- Physical phone cannot connect: verify both devices share a network and Windows Private firewall permits Node.js.
- Expo still requests Render: restart Expo after changing environment variables.
- Android emulator still requests localhost: use `npm run android:local`; do not use `localhost` directly.
- Backend credentials missing: configure names listed above in ignored `backend/.env`.
- Docker/Podman missing: local Supabase containers cannot start until a container runtime is installed.

## Validation

Before reporting a change:

```powershell
cd backend
npm test
npx tsc --noEmit

cd ../frontend
npm run lint
npx tsc --noEmit
```

## Verified local setup

On 2026-12-23, the following local checks passed:

- Backend watch mode started from `backend` with `npm run dev`.
- `GET http://localhost:3000/` returned the GroomX running response.
- `GET http://localhost:3000/shops` returned the existing public shop data from the backend.
- The backend listened on `0.0.0.0:3000`.
- A source change in `backend/src/server.ts` triggered Node `--watch` automatic restart.
- Expo started on Metro port `8081`.
- `GET http://localhost:8081/status` returned HTTP 200.
- Physical-device LAN mode detected the laptop Wi-Fi adapter and selected the correct LAN API address.
- Backend tests: 20 passed.
- Backend TypeScript check passed.
- Frontend lint passed.
- Frontend TypeScript check passed.

Remaining manual steps:

- Connect a physical Android device or emulator and open the Expo app.
- Confirm login, profile, and shop data use the local backend URL.
- Confirm there is no separate development Supabase project by default.
- A separate Supabase project, Docker Desktop, or Podman is required for local Supabase containers.
- No Render deployment, GitHub push, OTA publication, production build, or production database write was performed.
