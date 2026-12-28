# Modular Dashboard App Store (Cloudflare Worker + R2 + D1)

This is a focused, separately deployable store service. The public catalog and package downloads are read-only. Publishing a package requires the `APP_STORE_ADMIN_TOKEN` Worker secret. The token is entered into `/admin` at upload time and is not stored in browser local storage.

## Features

- HTTPS catalog API at `GET /api/catalog`.
- HTTPS package downloads at `GET /api/modules/:id/:version/download`.
- Authenticated uploads at `POST /api/admin/modules`.
- ZIP objects stored in R2; metadata and SHA-256 hashes stored in D1.
- Maximum package size 30 MiB.
- Static public catalog at `/` and upload UI at `/admin`.
- Mobile installer downloads a catalog entry, verifies SHA-256, then runs the existing ZIP parser, manifest validation, permission-consent flow, and installation logic.

## Important validation boundary

The Worker checks metadata, size, ZIP signature, and hash; it does not execute module code and does not fully unpack/validate the archive. The Modular Dashboard app performs its existing full ZIP and manifest validation before installing. Enter the exact ID/version/name that match the package manifest. Never treat store publication as a security certification.

## Deploy

Run commands from this directory (`cloudflare/app-store`) or pass `--config cloudflare/app-store/wrangler.jsonc` from the repository root.

1. Log in to Cloudflare:

   ```bash
   npx wrangler login
   ```

2. Create the R2 bucket:

   ```bash
   npx wrangler r2 bucket create modular-dashboard-app-store
   ```

3. Create the D1 database:

   ```bash
   npx wrangler d1 create modular-dashboard-app-store
   ```

   Copy the returned database ID into `wrangler.jsonc`, replacing the 32-zero placeholder in `database_id`. Do this before running migrations or deploying.

4. Apply the schema remotely:

   ```bash
   npx wrangler d1 migrations apply modular-dashboard-app-store --remote
   ```

5. Generate a strong upload token (keep it private) and store it as a Worker secret:

   ```bash
   openssl rand -hex 32
   npx wrangler secret put APP_STORE_ADMIN_TOKEN
   ```

   Paste the generated token when Wrangler prompts for the secret. Do not commit it or put it into frontend code.

6. Run the tests and deploy:

   ```bash
   node --test tests/worker.test.mjs
   npx wrangler deploy
   ```

   If running from the repository root, use `npx wrangler deploy --config cloudflare/app-store/wrangler.jsonc` and the same `--config` option on D1 commands.

7. Open the `workers.dev` URL printed by Wrangler. `/` is the catalog; `/admin` is the publisher UI. Keep the admin token private.

## Publish a module

1. Build the module using the repository's normal packaging convention (one top-level module directory and `manifest.json` at the module root as required by the current validator).
2. Open `/admin` and enter the `APP_STORE_ADMIN_TOKEN` secret.
3. Enter the exact manifest ID and version plus display metadata.
4. Select the `.zip` package and publish it.
5. Verify that the module appears at `/` and in `GET /api/catalog`.

Re-uploading the same module ID and version replaces that package. Use a new version for normal releases.

## Connect the Android app

1. Deploy this Worker and copy its HTTPS origin, for example `https://modular-dashboard-app-store.<your-subdomain>.workers.dev`.
2. Build/install the updated Android app containing `apps/mobile/src/module-installer.ts` and `apps/mobile/src/app-store.css`.
3. In the module installer area, enter that origin into **Store URL** and tap **Load catalog**.
4. Select **Download and install**. The app checks the package hash, then validates the ZIP and asks the same permission-consent questions as manual installation.

The URL must be an HTTPS origin with no path, query, or fragment. Catalog/download CORS is public read-only; publishing requires the separate admin secret. The app does not need the admin token.

## API contract

`GET /api/catalog` returns `{ "ok": true, "modules": [{ "id", "version", "name", "author", "description", "sha256", "sizeBytes", "createdAt", "downloadPath" }] }`. One latest-uploaded version is returned per module ID.

`POST /api/admin/modules` accepts `multipart/form-data` fields `id`, `version`, `name`, `author`, `description`, and `package`, plus `Authorization: Bearer <APP_STORE_ADMIN_TOKEN>`.

`GET /api/modules/:id/:version/download` streams the ZIP with `X-Module-SHA256` and `Content-Disposition` headers. The mobile app independently computes SHA-256 and refuses a mismatch.

## Tests

```bash
node --test tests/worker.test.mjs
```

These tests use mocked D1 and R2 bindings. Before relying on production, manually deploy and test upload, catalog listing, package download, and installation on a physical Android device.
