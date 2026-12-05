# GroomX app

The customer, partner, and admin experiences share one Expo app. It targets
Android, iOS, and web; the backend is a separate project in `../backend`.

## Run the app

From this directory:

```sh
npm ci
npm start
```

Open the QR code in Expo Go, or use `npm run android`, `npm run ios`, or
`npm run web`. Android and iOS device builds require their respective
development setup; local iOS builds require macOS.

An iOS cloud build can be started with
`npx eas-cli@latest build --platform ios --profile production` (an Apple
Developer account is required for distribution).

## Build an Android APK

The preview EAS profile creates an installable APK in the cloud, so Android
Studio is not needed to build it:

1. Sign in to the Expo account that owns this project:

   ```sh
   npx eas-cli@latest login
   ```

2. The app defaults to GroomX's deployed Render API. To use a different backend,
   set `EXPO_PUBLIC_API_URL` in the EAS **preview** environment before building.
   This value is included in the app bundle and must not contain credentials:

   ```sh
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_API_URL --value https://your-api.example.com --visibility plaintext
   ```

3. Build:

   ```sh
   npm run build:apk
   ```

   EAS prints a build page and download link when the build completes.

Set the same override in the EAS **production** environment only if production
should use a different API URL. Production currently produces an Android App
Bundle (`.aab`) for Play Store submission; the preview profile is the APK
profile. Web hosting and backend deployment are separate and are not configured
by the Android build.

## Expo Updates

The preview and production EAS builds use separate update channels. Updates are
checked and downloaded when the app starts; a downloaded update is applied on a
subsequent normal app launch, not by forcing a reload during an active session.
The embedded app bundle remains available if an update cannot be loaded.

Build and install an internal Android preview before publishing preview updates:

```sh
npx eas-cli@latest build --platform android --profile preview
npx eas-cli@latest update --channel preview --environment preview --message "Describe the preview"
```

Test the installed preview APK on a physical Android device: open the app with
network access, then fully close and reopen it to load the downloaded update.
The EAS `preview` environment must have the intended `EXPO_PUBLIC_API_URL`.

For production, build and submit the OTA-enabled AAB to Google Play first:

```sh
npx eas-cli@latest build --platform android --profile production
npx eas-cli@latest update --channel production --environment production --message "Describe the update"
```

The EAS version source is local: increment `android.versionCode` for each
Android store build, and change `expo.version` when a native change needs a new
runtime version.

Only JavaScript and compatible bundled asset changes can use OTA. Changes to
native dependencies, native app configuration (such as permissions or plugin
configuration), or other native code require a new Android build and Play Store
submission. Verify preview behavior before publishing any production update.

Embedded maps are temporarily disabled while the Android startup issue is
investigated. Partner shop coordinates can still be set using the phone's
location permission. Real shop, login, and booking features also require a
reachable deployed backend; building the mobile app does not deploy the backend
or database.
