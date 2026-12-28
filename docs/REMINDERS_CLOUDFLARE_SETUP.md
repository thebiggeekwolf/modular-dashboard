# Reminders backend migration: Google Apps Script to Cloudflare

The Reminders 1.0.0 module uses a Cloudflare Worker API and D1 instead of Google Docs / Apps Script. The backend source lives in `cloudflare/reminders-worker/`.

Follow `cloudflare/reminders-worker/README.md` to create D1, apply `schema.sql`, set the `REMINDERS_API_KEY` Worker secret, and deploy. Install `modules/reminders-cloudflare-v1.0.0.zip`, grant `network:limited` and `storage:module`, then configure the Worker origin and key in the module.

The API uses authenticated `GET /api/reminders` and `POST /api/reminders` actions `create`, `update`, and `delete`. It stores one reminder per D1 row, avoiding whole-list replacement conflicts. The key is never included in the URL or package. The module stores only the endpoint persistently; the key remains in memory and must be re-entered after reopening.

The legacy Apps Script files are no longer part of the Reminders module release. The original Google Docs data is not automatically imported; migrate existing reminders by creating them in the new module or by a separately reviewed one-time import. Do not delete the original Google Doc until the new backend has been verified.
