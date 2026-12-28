# Cloudflare Reminders migration update

This focused update is intended to be extracted at the root of the supplied Modular Dashboard repository, preserving the directory structure and overwriting the included files. It includes the Native HTTP v1 host bridge patch from the previous update because the supplied source snapshot predates that bridge, plus the new Worker/D1 backend, Reminders 1.0.0 module source and ZIP, tests, and updated documentation.

## Included changes

- `cloudflare/reminders-worker/`: authenticated Cloudflare Worker API and D1 schema.
- `modules/reminders/`: Reminders 1.0.0 using the native HTTP bridge and persistent host module storage for the endpoint.
- `modules/reminders-cloudflare-v1.0.0.zip`: installable module package.
- Native HTTP v1 bridge and network policy changes in `apps/mobile/` and `packages/module-api/`.
- Tests for the Worker API and native network policy.
- Deployment and Android acceptance instructions.

## Deploy the backend

Follow `cloudflare/reminders-worker/README.md`. You must create a D1 database, replace `REPLACE_WITH_D1_DATABASE_ID`, set the `REMINDERS_API_KEY` secret, and deploy the Worker. This package does not deploy anything to your Cloudflare account and contains no secret key.

## Build and install

From the repository root:

```bash
npm ci
npm run typecheck
npm run test:network-policy
npm run test:reminders-worker
npm run test:validator
python3 -m unittest discover -s tests -p 'test_*.py' -v
npm run android:sync
cd apps/mobile/android
./gradlew testDebugUnitTest assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

Install `modules/reminders-cloudflare-v1.0.0.zip` in the rebuilt app and grant `network:limited` and `storage:module` after reviewing the permissions. In Settings, enter the deployed Worker origin and the same key configured as the Worker secret. The key is not embedded in the ZIP and is not persisted by the module; re-enter it after reopening the module.

Automated tests passed while preparing this update. The full npm/Gradle build and live deployment/device acceptance have not been run here. Follow `docs/ANDROID_NATIVE_HTTP_TESTING.md` before relying on the deployment.
