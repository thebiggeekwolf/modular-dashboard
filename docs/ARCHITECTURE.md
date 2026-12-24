# Architecture (initial proposal)

## Components

- **Host application:** Capacitor shell and local dashboard UI.
- **Module API:** versioned contracts describing module identity, lifecycle and declared capabilities.
- **Module runtime:** future component responsible for validating and loading modules behind a narrow interface.
- **Window manager:** future component for moving, resizing, focusing and persisting dashboard windows.
- **Localization:** data-only language packs, locale selection and fallback to English.
- **Package validator:** future ZIP/manifest validator. It must reject path traversal, duplicate/conflicting paths, oversized archives, malformed manifests and unsupported API versions.
- **Developer portal:** static documentation and tooling landing page hosted on Cloudflare Pages.

## Module lifecycle (planned)

`validate package -> inspect manifest -> request user approval for permissions -> install into app-managed storage -> create isolated module context -> start -> suspend/resume -> stop -> uninstall`

Downloading a package must never automatically install or execute it.

## Isolation requirements

Treat every third-party module as potentially malicious. Prefer a sandboxed web frame with a restrictive Content Security Policy and a validated message protocol. Never expose raw native bridge objects, arbitrary filesystem paths, secrets or unrestricted host functions to module code. Validate every message's shape, sender, capability and size. A WebView/iframe sandbox reduces risk but is not a perfect security boundary; native plugin permissions and platform restrictions still matter.

## Offline behavior

The host, installed modules, settings, layout and language packs should work offline whenever their feature does not inherently require network access. GitHub and Cloudflare are optional sources for discovery, updates and documentation, not runtime dependencies.

## Localization

- BCP 47 locale identifiers (`en`, `es`, `es-MX`, etc.).
- English is the reference/fallback locale.
- Host language packs contain data only—no JavaScript, HTML templates or permissions.
- Modules are responsible for their own translations or explicitly compatible translation packs.
- Missing strings fall back to English and are detectable in development.

## Commercial extensions (future)

Advertising and billing are out of scope for the first milestone. If added, the proprietary advertising adapter must be integrated at build time from a separate restricted source. The public core should expose only a narrow interface; no private ad credentials may be embedded in client binaries. Store billing must use platform-compliant purchase APIs and support restore/entitlement verification.
