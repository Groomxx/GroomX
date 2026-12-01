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

2. Set `EXPO_PUBLIC_API_URL` in the EAS **preview** environment to the deployed
   backend's public HTTPS base URL. This value is included in the app bundle and
   must not contain credentials:

   ```sh
   npx eas-cli@latest env:set --environment preview --name EXPO_PUBLIC_API_URL --value https://your-api.example.com --visibility plaintext
   ```

3. To enable native Android maps in the standalone APK, enable **Maps SDK for
   Android** in Google Cloud and set `GOOGLE_MAPS_ANDROID_API_KEY` in the EAS
   **preview** environment. Restrict the key to Android app
   `com.groomx.app` and the SHA-1 fingerprint of the EAS Android signing
   certificate. The key is embedded in the APK, so it must be restricted:

   ```sh
   npx eas-cli@latest env:set --environment preview --name GOOGLE_MAPS_ANDROID_API_KEY --value your-restricted-key --visibility sensitive
   ```

   If this is the first EAS Android build and its signing-certificate SHA-1 is
   not available yet, build once without the Maps key, get the fingerprint
   from the project's EAS credentials, then set the restricted key and rebuild.
   Maps will not display in that first APK.

4. Build:

   ```sh
   npm run build:apk
   ```

   EAS prints a build page and download link when the build completes.

The same API URL and Maps key must be configured in the EAS **production**
environment for production builds. Production currently produces an Android
App Bundle (`.aab`) for Play Store submission; the preview profile is the APK
profile. Web hosting and backend deployment are separate and are not configured
by the Android build.

The app binary can be built without the Maps key, but map tiles will not work
in the standalone Android app. Real shop, login, and booking features also
require a reachable deployed backend; building the mobile app does not deploy
the backend or database.
