# Android Native HTTP v1 verification

These tests separate deterministic policy/client tests from the final deployed-service acceptance test. Passing unit tests does **not** prove that a particular Apps Script deployment is configured correctly.

## Automated tests

From the repository root:

```bash
npm run test:network-policy
npm run test:validator
```

With Android Studio/SDK and the project's supported JDK installed:

```bash
cd apps/mobile/android
./gradlew testDebugUnitTest
```

The Node tests cover granted GET/POST options, missing/revoked grants, exact host matching, deceptive hostnames, non-HTTPS URLs, unauthorized ports, redirect-target policy, legacy permission behavior, unsafe headers, request correlation, and malformed JSON parsing. The JUnit tests use a fake `HttpURLConnection` to cover authorized GET/POST transport, exact-host denial, protocol/port denial, allowed and blocked redirects, timeout/offline errors, and HTTP error statuses without making live network calls.

## Manual Android acceptance test

1. Build and install the app:

   ```bash
   cd ~/modular-dashboard
   npm run typecheck
   npm run test:network-policy
   npm run test:validator
   npm run android:sync
   cd apps/mobile/android
   ./gradlew testDebugUnitTest assembleDebug
   adb install -r app/build/outputs/apk/debug/app-debug.apk
   ```

2. Install the updated `reminders-native-http-v0.2.0.zip` through the dashboard installer. In the consent prompt, grant both `network:script.google.com` and `network:script.googleusercontent.com`.
3. Open Reminders, configure the deployed Apps Script `/exec` endpoint and optional shared key, then Save and Refresh. Confirm the sample reminder list loads.
4. Add a temporary reminder, edit it, mark it complete, and delete it. Confirm every change succeeds and the deployed Google Doc changes as expected. Do not use a real access key in screen recordings or logs.
5. In module Permissions, revoke `network:script.googleusercontent.com` while retaining the script.google.com grant. Reopen/relaunch Reminders and confirm a redirect to the ungranted host fails with a permission/redirect diagnostic. Restore the grant and confirm synchronization works again.
6. Revoke `network:script.google.com` and confirm the initial request is denied before a native connection is opened. Restore the grant afterward.
7. If possible, use a test deployment that returns an HTTP error, malformed JSON, or a redirect to an ungranted HTTPS host. Confirm the module shows a safe diagnostic and never reports a failed write as successful.
8. Repeat GET and POST while airplane mode is enabled or network connectivity is interrupted. Confirm a timeout/network error appears and no shared key is printed.

## Limitations

The automated tests cannot verify the actual Apps Script deployment, its authorization model, Google-issued redirect URLs, document writes, or device WebView behavior. Those require the manual test on the target Android device. Native HTTP API v1 has no cancellation API; revocation blocks subsequent requests, but an in-flight request may complete.
