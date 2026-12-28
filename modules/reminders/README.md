# Reminders module 1.0.0

Reminders stores records in a Cloudflare D1 database through an authenticated Cloudflare Worker API. It no longer depends on Google Docs or Google Apps Script.

## Configure

1. Deploy the backend using `cloudflare/reminders-worker/README.md` in the Modular Dashboard repository.
2. Install this module ZIP in Modular Dashboard.
3. Grant `network:limited` and `storage:module` when prompted.
4. Open Settings, enter the HTTPS Worker origin (for example, `https://your-worker.your-subdomain.workers.dev`) and the API key you configured with `wrangler secret put REMINDERS_API_KEY`.
5. Select **Test connection**, then **Save settings**. The module loads reminders after the connection succeeds.

## Data and key handling

- The Worker endpoint is saved in the dashboard's isolated module storage.
- The API key is kept in memory only and is not written to module storage, localStorage, a URL, or the module ZIP. Re-enter it after reopening the module.
- The Worker uses a bearer authorization header over HTTPS. It rejects requests without the correct key.
- Reminders persist in D1 independently of the device and module installation.
- The current backend uses one shared key for the whole reminders database. Treat it as a personal/private deployment; do not publish or share the key.
- `network:limited` is a broad HTTPS permission. Grant it only if you trust the module code.

## Reminder fields

`id`, `title` (up to 180 characters), `dueDate` (empty or `YYYY-MM-DD`), `notes` (up to 1200 characters), `done` (boolean), and `updatedAt` (ISO timestamp).

## Troubleshooting

- **401:** the entered key does not match the Cloudflare Worker secret.
- **404:** the URL is wrong or the Worker is not deployed with the API routes.
- **503:** the D1 binding or Worker secret has not been configured.
- **Network permission denied:** grant `network:limited` in the module's permission settings.
- **Settings won't persist:** grant `storage:module` and confirm the host app includes the module storage bridge.
- The key is deliberately not persisted; reopen Settings and enter it again after launching the module.
