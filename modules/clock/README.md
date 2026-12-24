# Clock module

The first independently loaded module prototype for Modular Dashboard.

## Current implementation

- Loads as a separate HTML document inside a sandboxed iframe in the host dashboard.
- Displays the device's local time and date.
- Supports English and Spanish through the `lang` query parameter.
- Does not request permissions, use network access, or communicate with the host.

## Important limitations

This is a development prototype, not the final package installer or full security boundary. The host currently points to a copy under `apps/mobile/public/modules/clock/` so Vite can serve and bundle it as a static asset. The manifest in this directory describes the intended portable package format; automated manifest validation, package installation, host API messaging, and stronger defense-in-depth checks are not implemented yet.

The iframe intentionally uses `sandbox="allow-scripts"` without `allow-same-origin`. Do not loosen these restrictions casually. Browser sandboxing is one layer of defense, not a guarantee that arbitrary third-party modules are safe.
