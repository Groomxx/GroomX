# GroomX Location and Native Push Audit

Date: 2026-12-23

## Scope

This is an audit-only handover. No location implementation, push credential creation, database migration, native build, OTA update, Render deployment, or Git operation was performed.

## Workstream A — Location

### Existing implementation

- Partner shop records already have `latitude` and `longitude` columns with database-range checks.
- Partner shop creation validates coordinates between -90/90 and -180/180.
- Partner onboarding calls `expo-location` foreground permission and device GPS.
- Partner onboarding reverse-geocodes coordinates to address fields.
- Customer Discover has a current-location button that reverse-geocodes to a detected city and search text.
- Customer discovered shop objects already carry shop latitude and longitude.

### Missing or incomplete

- No customer location table or user-column migration was found.
- Customer location is not saved or persisted.
- Customer location only populates search text; it does not save coordinates or affect nearby filtering.
- Partner shop onboarding has GPS detection but no interactive map, movable pin, or manual address search.
- Existing partner shop editing does not whitelist or update `latitude` or `longitude`.
- Partner shop location cannot currently be corrected after registration through the profile update API.
- No map package is installed.
- No forward-address search/geocoding implementation exists.
- No nearby-distance query or Haversine search exists.
- Existing location permissions are foreground-only.

### Provider recommendation

Use OpenStreetMap-based mapping where possible:

- No paid Google Maps API key or billing dependency.
- Expo compatibility requires a React Native map package and a native build.
- Address search and reverse geocoding need an external geocoding provider or OSM/Nominatim integration.
- OSM usage must follow its usage policy and needs a clear request-rate strategy.
- Expo Go/OTA may not provide a custom native map module; a native APK/AAB is required after dependency installation.
- Google Maps can be considered later if its billing/key management is approved, but it is not required for the first implementation.

### Required additive location data

No duplicate shop location columns are needed. Reuse `partner_shops.latitude` and `partner_shops.longitude`.

Customer location requires an explicit design decision:

- Preferred: add nullable `latitude` and `longitude` fields to `users`.
- Alternative: add a customer-locations table for history or multiple saved locations.
- The first implementation should use one saved current location per customer.

The migration must remain additive and preserve existing records.

## Workstream B — Native Android Push

### Existing implementation

- Backend creates durable `notifications` rows with role, booking ID, event key, title, message, and data.
- Backend sends Expo Push messages through Expo Push Service.
- Expo ticket and receipt validation exists.
- Invalid `DeviceNotRegistered` tokens are deactivated.
- Push tokens are stored in `push_tokens` and resolved to the authenticated customer/partner account.
- Customer and partner push-token registration occurs on login and app resume.
- Logout deactivation exists for customer and partner flows.
- Android notification channel and foreground notification handler configuration exist.
- Notification tap routing uses booking and role data.
- The notification centre UI and Supabase Realtime subscription are implemented.

### Missing pieces

- No `google-services.json` file exists in the repository.
- Firebase/FCM native credentials are not configured or verified.
- EAS CLI reports the app project as not configured for interactive project info in the current session, despite a project ID appearing in app configuration.
- No native APK/AAB build was created or verified.
- Real foreground, background, terminated, locked-screen, denied-permission, and notification-tap delivery remain untested.
- App resume token registration exists, but logout and account-switch behavior require physical-device verification.
- Booking notification coverage must be verified end-to-end because different payment and approval states produce different events.

### Firebase and build requirements

Firebase/FCM requires:

- A Firebase project with `com.groomx.app` registered.
- An Android `google-services.json` file for native build configuration.
- Matching EAS Android credentials and FCM V1 configuration.
- An explicit native APK/AAB build after credentials and native notification configuration are applied.
- OTA updates alone cannot add native Firebase configuration.

Public configuration:

- Android package, Expo project ID, and `google-services.json` project identifiers.

Private configuration:

- Firebase service account credential JSON and private key fields.
- These must stay outside Git and frontend environment variables.

### Architecture recommendation

Keep the existing architecture:

Supabase notification rows -> trusted backend -> Expo Push -> FCM -> Android device.

Do not migrate records or UI state to Firebase.

### API/account requirements needing approval

Before implementation or native testing:

- Firebase project access for the GroomX owner.
- Google/Firebase account approval.
- EAS owner/account approval for the existing Expo project.
- A native build approval.
- A separate development Supabase project is still preferred for location tests.
- No paid Google Maps dependency is recommended initially.

## Recommended implementation order

1. Implement the location data model and customer/partner ownership APIs.
2. Add the OSM/native map package and native Android build.
3. Implement manual search/geocoding and movable map pin.
4. Test location locally and on a physical Android device.
5. Stop for manual location approval.
6. Only after location approval, configure Firebase/EAS credentials.
7. Create the required native Android test build.
8. Test push states on physical customer and partner devices.

## Current blockers

- Location map/native module dependency is not installed.
- Customer location persistence has no schema fields.
- Partner editing does not update shop coordinates.
- Native push Firebase credentials are absent.
- EAS project credentials require external owner action and cannot be generated without approval.

## Git and deployment

- Git branch: `arjun-dev`
- Current local commit: `fd10382`
- The worktree contains the previously uncommitted review feature work and this audit documentation.
- No push or remote history operation was performed.
- No implementation, credential, migration, build, deployment, OTA, or production write was performed during this audit.
