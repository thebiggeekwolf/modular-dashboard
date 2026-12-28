# Native HTTP v1 implementation report

## Design

- No third-party HTTP dependency was added. Android's existing `INTERNET` permission and Java `HttpURLConnection` are used through a new host-only Capacitor plugin.
- Modules call `window.modularDashboard.http.request()` through protocol version 1 of the existing `postMessage` bridge. The module iframe still uses `sandbox="allow-scripts"` and receives no Capacitor object.
- Host authorization is tied to the iframe's captured installed-module record, not a `moduleId` supplied by the module. Each request re-reads the installed module and `module-permissions` records and intersects declared and granted permissions.
- Host and native code both validate HTTPS URLs, exact DNS hosts, default port, request method, header/body bounds and timeout. Native redirects are not automatic: each of at most five redirect targets is validated before opening a connection. Cross-host redirects do not receive credentials or arbitrary custom headers.
- Legacy `network:limited` remains an explicit broad HTTPS permission for compatibility. New modules should use hostname-specific permissions.
- API manifest compatibility remains `moduleApiVersion: "0.1"`; the native HTTP message protocol is version 1. Cancellation is not supported in API v1.

## Changed/added files

- `apps/mobile/src/module-installer.ts`
- `apps/mobile/src/network-policy.js` (new)
- `apps/mobile/src/network-policy.d.ts` (new)
- `apps/mobile/android/app/src/main/java/org/modulardashboard/app/MainActivity.java`
- `apps/mobile/android/app/src/main/java/org/modulardashboard/app/NativeHttpPlugin.java` (new)
- `apps/mobile/android/app/src/main/java/org/modulardashboard/app/NativeHttpClient.java` (new)
- `apps/mobile/android/app/src/test/java/org/modulardashboard/app/NativeHttpClientTest.java` (new)
- `packages/module-api/src/index.ts`
- `docs/MODULE_AUTHORING_GUIDE.md`
- `docs/SECURITY.md`
- `docs/ANDROID_NATIVE_HTTP_TESTING.md` (new)
- `README.md`
- `package.json`
- `tests/network-policy.test.mjs` (new)
- `tests/test_native_http_bridge.py` (new)
- `modules/reminders/manifest.json`
- `modules/reminders/module.js`
- `modules/reminders/README.md`
- `modules/reminders-native-http-v0.2.0.zip` (new release package)
- `NATIVE_HTTP_UPDATE_README.md` (new)

The focused ZIP also includes unchanged Reminders HTML, CSS, Apps Script source and contract documentation so the module package remains complete. Dashboard `main.ts` and `style.css` are intentionally not replaced.

## Dependencies and Android configuration

No npm or Gradle dependency was added. The repository already declares Android `INTERNET` permission. The new plugin is registered in `MainActivity`.

## Checks run in this preparation environment

- `node --check modules/reminders/module.js` — passed.
- `node --test tests/network-policy.test.mjs` — 9 passed.
- `npm run test:validator` — 11 passed.
- `python3 -m unittest discover -s tests -p 'test_native_http_bridge.py' -v` — 4 passed.
- `python3 tools/validate-module.py modules/reminders` and validation of the release ZIP — passed; both hostname-specific permissions are present.
- TypeScript strict checks of the mobile source and public module API — passed using temporary local type stubs for Capacitor because npm dependencies were not fully installable in this environment. These are not a substitute for the full workspace production build.
- Native HTTP client tests — 8 passed using a local test harness; the client and plugin source syntax compiled against temporary API stubs. The real Gradle/Capacitor build was not available here.

## Not yet verified (required acceptance)

`npm ci` timed out while reaching package hosts, and `./gradlew testDebugUnitTest --no-daemon` could not download Gradle because `services.gradle.org` was unreachable (`UnknownHostException`). Consequently, the full production build and real Android Gradle test task have not run. No Android device was available here to run the deployed Apps Script endpoint. The successful live GET, POST write, Google Docs update, and on-device permission-revocation checks remain required; follow `docs/ANDROID_NATIVE_HTTP_TESTING.md` before treating the integration as accepted.
