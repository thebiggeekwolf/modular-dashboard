# Android Native HTTP v1 verification

These tests separate deterministic policy/client tests from final live-service acceptance. Passing unit tests does **not** prove that a deployed Worker, D1 binding, secret, or Android permission grant is configured correctly.

## Automated tests

From the repository root:

```bash
npm run test:network-policy
npm run test:reminders-worker
npm run test:validator
python3 -m unittest discover -s tests -p 'test_*.py' -v
```

With Android Studio/SDK and the project's supported JDK installed:

```bash
cd apps/mobile/android
./gradlew testDebugUnitTest
```

The Node tests cover native network policy, permission enforcement, and the Worker API's bearer-key check, health endpoint, CRUD actions, validation, and CORS preflight. The JUnit tests use a fake `HttpURLConnection` to cover native transport and redirects without making live network calls.

## Manual Android acceptance test

1. Configure and deploy the backend by following `cloudflare/reminders-worker/README.md`. Keep the API key private.
2. Build and install the app:

   ```bash
   npm run typecheck
   npm run test:network-policy
   npm run test:reminders-worker
   npm run test:validator
   npm run android:sync
   cd apps/mobile/android
   ./gradlew testDebugUnitTest assembleDebug
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

3. Install `modules/reminders-cloudflare-v1.0.0.zip`. Grant `network:limited` and `storage:module` only after reviewing the module code and accepting those permissions.
4. Open Reminders Settings. Paste the deployed Worker origin (without `/api/...`) and the API key configured as `REMINDERS_API_KEY`. Select **Test connection**, then **Save settings**.
5. Confirm the list loads. Create, edit, complete, and delete a temporary reminder; refresh and reopen the module to verify the data persists in D1. The endpoint should persist locally; the API key must be re-entered when the module is reopened.
6. Revoke `network:limited` and confirm requests are denied. Restore the grant and confirm requests work again. Revoke `storage:module` and confirm the module cannot persist settings.
7. Test an incorrect key and an incorrect Worker origin. Confirm the module displays a safe failure and never reports a failed write as successful. Do not use a real access key in screen recordings or logs.
8. Repeat a GET and POST while offline. Confirm a timeout/network error appears and no key is printed.

## Limitations

Automated tests use a fake D1 implementation and cannot verify the deployed Cloudflare account, live D1 binding, Worker secret, or Android WebView behavior. Those require manual testing on the target device. The module currently uses the broad `network:limited` permission because the deployed Worker hostname is configurable; a hostname-specific permission would be preferable once the endpoint has a fixed domain. Native HTTP API v1 has no cancellation API, so revocation blocks subsequent requests but an in-flight request may complete.
