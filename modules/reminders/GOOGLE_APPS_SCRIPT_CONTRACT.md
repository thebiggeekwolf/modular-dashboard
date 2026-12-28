# Google Apps Script bridge — target-specific implementation

The package includes `Code.gs` implementing this contract for the fixed target document ID `1-23I55FWWwhLe_0v2NG1TQY0oQkPHrjKHndrU-8-H2c`. The owner must review the target document, set `REMINDERS_SHARED_KEY` in Script Properties, authorize the script, and deploy it as a web app before the module can connect.

1. Pin the document ID in server-side script configuration; never accept an arbitrary document ID from the client.
2. Restrict deployment access as much as practical. If using a shared key, store it in Script Properties and compare it server-side. A key sent by a client module is visible to anyone who can inspect the module/runtime, so do not treat it as strong authentication.
3. GET `action=list`: read only the section between `<!-- REMINDERS:START -->` and `<!-- REMINDERS:END -->`, parse each record, and return `{ok:true, reminders:[...]}`.
4. POST `action=replace`: validate the complete list (maximum 500 records, unique bounded IDs, title <=180 chars, notes <=1200 chars, valid date and boolean `done`), acquire a `LockService` lock, reread the latest document, replace only the marked section, preserve all text outside the markers, release the lock, and return the persisted list as JSON.
5. Reject malformed input and unauthorized requests. Never evaluate client-provided code. Do not silently create a missing marker section without a deliberate initialization path.
6. Test CORS and redirects from the actual Android WebView. Google Apps Script ContentService commonly redirects responses; if browser fetch cannot read the response due to CORS, use an authenticated backend/proxy with explicit CORS rather than weakening the module sandbox.

## Record format

`- [ ] | id=R-001 | due=2027-01-15 | title=Pay rent | notes=Transfer before noon`

Completed records start `- [x]`. Escape backslashes as `\\` and literal pipes as `\|` in field values. The bridge must use a parser/serializer that handles these escapes consistently.


Security note: a shared key entered into a client-side module is not a strong secret. Restrict deployment access wherever practical and do not use this arrangement for sensitive data or a public distribution. The script refuses requests until the key property is configured.
