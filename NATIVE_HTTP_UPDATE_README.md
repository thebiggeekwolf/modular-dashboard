# Modular Dashboard Native HTTP v1 — focused update

This package is a targeted patch for the source snapshot supplied for this task. Extract it at the repository root and preserve the directory structure, overwriting the listed files. It intentionally does not replace `apps/mobile/src/main.ts` or `apps/mobile/src/style.css`, so dashboard layout and appearance customizations are preserved.

## What changed

- Adds the host-mediated `window.modularDashboard.http.request()` API v1 over the existing iframe `postMessage` bridge.
- Adds a small Android `NativeHttpPlugin` and a native `HttpURLConnection` client; no third-party HTTP dependency is added. The existing Android `INTERNET` permission is sufficient.
- Re-reads the installed module and permission records for every request; computes host grants in the host runtime, never from a module-supplied ID.
- Allows only GET/POST, HTTPS on the default port, exact granted DNS hosts, bounded headers/bodies/responses/timeouts, and manually validated redirects. `network:limited` remains a backward-compatible explicitly granted broad HTTPS exception.
- Adds policy, request-correlation, malformed-JSON and native-client tests, and updates API/security/authoring documentation.
- Updates Reminders to version 0.2.0 and migrates its Apps Script GET/POST calls to the native bridge while preserving its endpoint/key settings and reminder payload contract.

## Commands to run locally

```bash
npm install
npm run typecheck
npm run test:network-policy
npm run test:validator
python3 -m unittest discover -s tests -p 'test_native_http_bridge.py'
python3 tools/validate-module.py modules/reminders-native-http-v0.2.0.zip
npm run android:sync
cd apps/mobile/android
./gradlew testDebugUnitTest assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

The Native HTTP API remains module API `0.1` compatible; its message protocol is version `1`. No new npm dependency is required.

## Reminders acceptance test

1. Install `modules/reminders-native-http-v0.2.0.zip` in the rebuilt Android app.
2. Grant both `network:script.google.com` and `network:script.googleusercontent.com` when prompted.
3. Configure the deployed `/exec` URL and optional shared key in Reminders.
4. Confirm GET loads reminders; add, edit, complete, and delete a temporary reminder; verify POST writes reach the Google Doc.
5. Revoke one host permission and verify requests/redirects are denied. Restore it and repeat the test.

The automated tests passed in the preparation environment, but a full npm production build, Gradle build, Android installation, and live Apps Script GET/POST could not be run here because external package/Gradle hosts were unreachable. Do not treat the live integration as accepted until the device procedure above passes.
