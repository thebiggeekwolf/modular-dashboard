# Security policy and threat model

## Threat model

A module can be buggy, compromised or intentionally malicious. It may attempt to read other modules' data, impersonate the host, exfiltrate user data, abuse device capabilities or exploit package extraction.

## Required controls before third-party module installation ships

1. Validate ZIP structure, paths, sizes, file counts, manifest schema and API compatibility.
2. Keep module code isolated from host code and other modules.
3. Use explicit permission grants and deny by default. The current prototype can persist user consent decisions, but must not expose privileged data until a mediated host API exists.
4. Expose only narrow, documented APIs through validated message passing.
5. Do not pass secrets, unrestricted filesystem access or raw native bridge objects to modules.
6. Make permissions visible and revocable; explain that revocation may require stopping a module.
7. Keep a clear uninstall path and define what happens to module data.
8. Test malformed packages and adversarial messages.
9. Avoid loading remote executable code into installed modules by default.
10. Keep the host usable when online catalogs, ads or other optional services fail.

## Local upload service (future)

The service should be opt-in and temporary, bind only to the intended local interface, require a high-entropy session token, use short expiry and size limits, and stop when the user ends the session. Do not assume Wi-Fi means a trusted network. Avoid unauthenticated uploads and do not expose installation controls directly to the network; uploaded packages must still go through normal validation and user confirmation.

## Reporting a vulnerability

Until a dedicated security contact is configured, do not publish exploit details for an unpatched issue. Open a private security advisory through GitHub if enabled for the repository, or contact the maintainers privately.
