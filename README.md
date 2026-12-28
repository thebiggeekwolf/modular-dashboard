# Modular Dashboard

An offline-first, open-source dashboard host for mobile devices. The long-term goal is to let people arrange small, portable modules—such as clocks, galleries, notes and custom tools—inside a dashboard with clear permission and isolation boundaries.

**Status:** early scaffold. The current demo includes a responsive dashboard shell, an independently loaded clock prototype in a sandboxed iframe, and English/Spanish UI strings. The current Android prototype includes a ZIP installer, permission-mediated location and private module storage APIs, and a host-enforced Native HTTP v1 bridge for explicitly granted HTTPS hosts. The drag/resize window manager, photo gallery, local upload service, ads and billing are not implemented yet.

## Principles

- The dashboard must remain useful without a permanent remote server.
- GitHub is the source of truth for code and releases; Cloudflare is used for optional web deployments.
- Third-party modules are untrusted input. They must not receive unrestricted filesystem, network or native-bridge access.
- Language packs are data-only: no executable code, permissions or native capabilities.
- Downloaded packages are validated before installation and are never executed merely because they were downloaded.
- Advertising and billing are future build-time integrations, not part of the open-source core's first milestone.

## Requirements

- Linux, macOS or Windows
- Node.js 20.19+ (Node.js 22 LTS recommended)
- npm (included with Node.js)
- Git
- For Android builds: Android Studio and its Android SDK; Capacitor's Android setup guide is linked below.

## Quick start

```bash
git clone https://github.com/YOUR-ACCOUNT/modular-dashboard.git
cd modular-dashboard
npm install
npm run dev
```

If you have not created the GitHub repository yet, create an empty repository first or use the local setup instructions in [`docs/DEVELOPMENT.md`](docs/DEVELOPMENT.md).

Vite prints a local URL, normally `http://localhost:5173`. Open it in your browser.

## Workspace map

```text
apps/mobile/                 Capacitor-ready dashboard UI
apps/developer-webui/        Static developer portal for Cloudflare Pages
packages/module-api/         Public TypeScript contracts for modules
packages/localization/       Runtime locale lookup and fallback
modules/clock/               Example module package and manifest
language-packs/en/           Reference English language pack
language-packs/es/           Spanish language pack
 docs/                       Architecture, security and development notes
```

## Useful commands

```bash
npm run dev           # dashboard UI
npm run dev:webui     # developer portal locally
npm run typecheck     # TypeScript checks
npm run test:network-policy # Native HTTP URL/permission/correlation policy tests
npm run test:validator # Module package validator tests
npm run build         # build all workspaces
npm run build:mobile  # build the mobile web assets
npm run build:webui   # build the Cloudflare Pages portal
```

## Cloudflare Pages: developer portal

Create a Pages project connected to this GitHub repository. Configure:

- **Build command:** `npm run build:webui`
- **Build output directory:** `apps/developer-webui/dist`
- **Root directory:** `/` (repository root)
- **Node version:** 22 or another supported version matching local development

Commit `package-lock.json` after running `npm install`; Cloudflare can then use the lockfile for repeatable installs. The developer portal is currently informational only. It does **not** accept uploads or install modules.

## License

The core is licensed under MIT. Review third-party dependency licenses before distribution. Project names and logos are not automatically licensed as trademarks by the MIT license. Keep any future proprietary advertising adapter outside this public repository.
