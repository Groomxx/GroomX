# GroomX Testing Guide

## Automated baseline

Frontend:

```powershell
cd frontend
npm run lint
npx tsc --noEmit
```

Backend:

```powershell
cd backend
npm test
npx tsc --noEmit
```

Supabase:

```powershell
npx supabase migration list --linked
npx supabase db push --linked --dry-run
```

## Phase 1 baseline result

- Frontend lint passed.
- Frontend TypeScript passed.
- Backend: 18 tests passed.
- Backend TypeScript passed.
- Supabase remote migration list: aligned.
- Supabase dry run: up to date.

## Manual verification categories

- Customer registration/login/Google/session restore
- Partner registration/login/shop submission/dashboard
- Admin login/directory/application approval
- Shop schedule persistence and restart
- Booking slot, chair capacity, concurrency, expiry, and cancellation
- Push notification foreground/background/terminated states
- Notification read/delete/navigation behavior
- Private customer avatar upload and signed-URL reload
- Partner shop photo upload/update/removal
- Password recovery and deep-link behavior
- Android responsive layouts, themes, keyboard behavior, icon, and splash

Manual tests must use authorized development accounts and must not make real-money payments or alter production records without approval.
