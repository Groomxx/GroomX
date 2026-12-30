# Global Admin Search

## Overview

- Added a debounced global search bar to the Admin Dashboard.
- Searches customers, partners, and businesses across names, emails, phone numbers, addresses, cities, IDs, and shop fields.
- Uses the existing admin session and backend admin authorization.
- No database migration or RLS change was required.

## Backend

- Added `GET /admin/search?q=...`.
- The route requires an admin session.
- Empty and overlong queries are rejected.
- Customer and partner exact UUID searches are supported.
- Customer and partner name/email/phone fields use partial case-insensitive matching.
- Business direct fields and owner relationships are searched.

## Actions

- Customer cards show details and open the Customer directory.
- Partner cards show verification state and support existing partner approval.
- Pending business cards support the existing shop approval operation and a reversible reject operation.
- Verified/rejected businesses open the Business directory.

## Testing

- Frontend lint passed.
- Frontend TypeScript passed.
- Backend TypeScript passed.
- Backend tests passed: 24 tests.
- Expo web export passed.
- Unauthenticated `GET /admin/search?q=Arjun` returned HTTP 401.
- No migration or production database change was applied.

## Manual verification

- Test customer, partner, email, phone, shop-name, city, and UUID searches with an authorized admin account.
- Verify account separation and approval/rejection persistence.
- Verify desktop/mobile layout and clear/loading/empty/error states.
