# Reminders API — Cloudflare Worker + D1

This is the remote backend for the Modular Dashboard Reminders module. The Worker exposes an authenticated HTTPS API; D1 stores reminders as individual records rather than replacing a shared JSON document.

## Requirements

- A Cloudflare account with Workers and D1 enabled.
- Wrangler available through the repository's root npm dependencies.
- A long random API key. The key is stored as a Cloudflare Worker secret and typed into Reminders Settings on the device. It is not included in the module ZIP or source repository.

## Deploy from the repository root

1. Create a D1 database:

   ```sh
   npx wrangler d1 create modular-dashboard-reminders
   ```

2. Copy the returned database ID into `cloudflare/reminders-worker/wrangler.jsonc`, replacing `REPLACE_WITH_D1_DATABASE_ID`.

3. Create the table in the remote database:

   ```sh
   npx wrangler d1 execute modular-dashboard-reminders --remote --file=cloudflare/reminders-worker/schema.sql --config cloudflare/reminders-worker/wrangler.jsonc
   ```

4. Generate a strong random key on Linux/macOS, for example:

   ```sh
   openssl rand -hex 32
   ```

   Keep it private. Set it as a Worker secret (the command prompts for the value):

   ```sh
   npx wrangler secret put REMINDERS_API_KEY --config cloudflare/reminders-worker/wrangler.jsonc
   ```

5. Deploy the Worker:

   ```sh
   npx wrangler deploy --config cloudflare/reminders-worker/wrangler.jsonc
   ```

6. Copy the resulting HTTPS origin, such as `https://modular-dashboard-reminders-api.<your-subdomain>.workers.dev`.

7. Install the Reminders ZIP, grant its `network:limited` and `storage:module` permissions, open Reminders Settings, paste the Worker origin and the same API key, then choose **Test connection**. Save settings to retain the endpoint on this device.

## API contract

All API endpoints except CORS preflight require `Authorization: Bearer <key>`. The key is never accepted from query parameters. Responses are JSON and include `ok: true` on success.

- `GET /api/health` — authenticated connection test.
- `GET /api/reminders` — returns `{ "ok": true, "reminders": [...] }`.
- `POST /api/reminders` with `{ "action": "create", "reminder": {...} }` — create a record.
- `POST /api/reminders` with `{ "action": "update", "reminder": {...} }` — update an existing record.
- `POST /api/reminders` with `{ "action": "delete", "id": "..." }` — delete one record.

Reminder fields: `id`, `title`, `dueDate` (empty string or valid `YYYY-MM-DD`), `notes`, `done`, `updatedAt`. The server validates the data and sets authoritative timestamps. The API currently supports one shared key and does not implement user accounts or per-user data separation. Anyone holding the key can manage all reminders, so do not share it or publish it.

## Security notes

- Keep `REMINDERS_API_KEY` in Cloudflare Worker secrets. Never commit it to `wrangler.jsonc`, GitHub, the module ZIP, or logs.
- The module keeps the entered key in memory only; it must be re-entered when the module is reopened. The Worker endpoint is saved in the host's module storage.
- The module currently requests the dashboard's broad `network:limited` permission because the Worker hostname is selected at deployment time. This permits HTTPS requests beyond this Worker, so only grant it to modules you trust. A later release can use a fixed custom domain and a hostname-specific permission.
- CORS is configured for browser compatibility, but CORS is not authentication. The bearer key is the access control.
- Rotate the key by setting a new Worker secret and replacing the key in the module settings. Requests with the old key will stop working.
