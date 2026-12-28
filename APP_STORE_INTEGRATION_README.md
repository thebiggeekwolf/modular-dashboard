# App Store integration — focused update

## Files to copy into the existing Modular Dashboard repository

- `apps/mobile/src/module-installer.ts` — replace the current file with the updated version in this package. It adds a configurable HTTPS store catalog and a download/install path that reuses the existing ZIP validation and permission workflow.
- `apps/mobile/src/app-store.css` — add this new file; `module-installer.ts` imports it.
- `cloudflare/app-store/` — new standalone Cloudflare Worker service, publisher UI, catalog page, D1 migration, and tests.

The package does not replace `apps/mobile/src/main.ts`, `apps/mobile/src/style.css`, the root `wrangler.jsonc`, or the existing developer web UI.

## Local checks

From `cloudflare/app-store`:

```bash
node --test tests/worker.test.mjs
node --check src/index.js
node --check public/store.js
node --check public/admin.js
```

From the repository root after copying files:

```bash
npm run --workspace=@moddash/mobile build
npm run --workspace=@moddash/mobile cap:sync
cd apps/mobile/android && ./gradlew assembleDebug
```

The App Store has a separate `wrangler.jsonc`; deploying it does not change the existing Cloudflare developer UI deployment. See `cloudflare/app-store/README.md` for Cloudflare resource creation, secret setup, and deployment steps.
