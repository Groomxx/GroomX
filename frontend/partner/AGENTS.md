This is the partner feature module used by the single Expo app rooted at `frontend`. Keep partner-specific screens, components, and APIs here; do not create a separate app configuration or package manifest.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `../package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Run app and package commands from the `frontend` folder. Use `bunx` instead of `npx` if the app uses bun (`frontend/bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation

- Partner screens are opened by the app shell in `frontend/App.tsx`. Keep partner navigation and screens in this module and use the existing app navigation pattern.

## Building with EAS

Use EAS to build, sign, and submit the single app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI from `frontend` as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `frontend/ios/` and `frontend/android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `frontend/app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
