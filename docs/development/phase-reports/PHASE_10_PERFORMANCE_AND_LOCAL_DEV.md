# Phase 10 — Performance and Local Development

## Overview

- Phase number: 10
- Name: Performance and Local Development
- Date: 2026-12-23
- Status: Implemented locally; visual/device performance remains manual

## Implementation

- Added repository-root npm development commands.
- Added combined backend + frontend watch startup for the Windows environment.
- Added backend and frontend LAN/emulator selectors.
- Added a local health/status script for port 3000 and Metro port 8081.
- Added backend health uptime information.
- Preserved the existing 10-second booking-expiry interval and `.unref()` behavior.
- Added signed profile-photo caching and request deduplication in earlier local work.

## Local commands

- `npm run dev`
- `npm run dev:backend`
- `npm run dev:frontend`
- `npm run dev:emulator`
- `npm run dev:lan`
- `npm run check:local`
- `npm run branding`

## Verification

- Backend tests passed.
- Frontend lint passed.
- Frontend/backend TypeScript passed.
- Local backend health returned HTTP 200.
- Metro status returned HTTP 200.
- No migration or production deployment was performed.
