# Security policy and threat model

## Threat model

A module can be buggy, compromised or intentionally malicious. It may attempt to read other modules' data, impersonate the host, exfiltrate user data, abuse device capabilities or exploit package extraction.

## Required controls before third-party module installation ships

1. Validate ZIP structure, paths, sizes, file counts, manifest schema and API compatibility.
2. Keep module code isolated from host code and other modules.
3. Use explicit permission grants and deny by default. A saved consent decision is not sufficient by itself; expose privileged capabilities only through a narrow host-mediated API that checks current grants at request time.
4. Expose only narrow, documented APIs through validated message passing. Native HTTP v1 is brokered by the host and the iframe cannot invoke the Capacitor plugin directly.
5. For every native HTTP request, re-read the installed module and permission registry; intersect current manifest declarations and current grants. Bind identity to the iframe instance on the host side; never accept a module ID from a message payload.
6. Permit only HTTPS on the default port, exact granted hostnames, bounded request/response sizes and timeouts. Disable automatic redirects and validate each redirect destination before opening it. Do not forward credentials/custom headers across hosts.
7. Do not pass secrets, unrestricted filesystem access or raw native bridge objects to modules.
8. Make permissions visible and revocable; explain that revocation blocks subsequent network requests, while an already in-flight request may finish.
9. Keep a clear uninstall path and define what happens to module data.
10. Test malformed packages, forged iframe messages, concurrent request correlation and redirect escapes.
11. Avoid loading remote executable code into installed modules by default.
12. Keep the host usable when online catalogs, ads or other optional services fail.

## Local upload service (future)

The service should be opt-in and temporary, bind only to the intended local interface, require a high-entropy session token, use short expiry and size limits, and stop when the user ends the session. Do not assume Wi-Fi means a trusted network. Avoid unauthenticated uploads and do not expose installation controls directly to the network; uploaded packages must still go through normal validation and user confirmation.

## Reporting a vulnerability

Until a dedicated security contact is configured, do not publish exploit details for an unpatched issue. Open a private security advisory through GitHub if enabled for the repository, or contact the maintainers privately.

## Native HTTP v1 implementation notes

- `NativeHttpPlugin` is registered by the trusted Android `MainActivity`; the module iframe never receives a Capacitor object. The host's iframe-bound `postMessage` broker is the only supported route to the plugin.
- A request is authorized against the current installed module record and `module-permissions` record on every call. The host derives the allowed host set itself; the iframe cannot supply its own module identity or permission list.
- `NativeHttpClient` disables automatic redirects, revalidates every target URL, and limits redirects to five. The initial request and every redirect must use HTTPS on the default port. A redirect to an ungranted host fails with `REDIRECT_DENIED`.
- The old `network:limited` permission remains broad for backward compatibility and must be explicitly declared and granted. Do not use it for new modules when exact host grants suffice.
- The native HTTP plugin does not log URLs, headers, bodies or response bodies. Module code must also avoid logging secrets, especially query-string keys and authorization headers.
- API v1 has no cancellation method. Revocation prevents new requests; a request already in progress can finish.
