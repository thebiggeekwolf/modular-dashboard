# Reminders website setup

The Safari web interface lives in `cloudflare/reminders-worker/public/` and is served by the existing `modular-dashboard-reminders-api` Worker. It uses the existing D1 database and preserves bearer-key authentication for the Android module.

Follow `cloudflare/reminders-worker/README.md` to apply the additive schema, configure `WEB_USERNAME`, `WEB_PASSWORD`, and `SESSION_SECRET` as Worker secrets, then deploy with Wrangler. Keep `REMINDERS_API_KEY` configured for the existing module.
