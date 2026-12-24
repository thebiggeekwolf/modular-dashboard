# Module ZIP installer prototype

This prototype adds a browser-based ZIP import flow to the dashboard. It is intended for development and testing, not as a security certification or production app-store installer.

## Try it locally

From the repository root:

```bash
npm install
npm run typecheck
npm run build:mobile
npm run dev
```

Open the local URL printed by Vite. The installer appears below the existing dashboard widgets.

Create a ZIP package for the clock module. On Linux, from the repository root:

```bash
cd modules
zip -r "$HOME/clock-module.zip" clock
cd ..
```

The archive must contain exactly one top-level directory, for example `clock/manifest.json`, `clock/index.html`, `clock/module.js`, and `clock/style.css`. In the dashboard, choose `clock-module.zip`, select **Validate and install**, then select **Launch**.

The installed package is stored in IndexedDB for that browser origin. Refreshing the page should preserve it. Removing the browser's site data will remove installed modules.

## Current behavior

- Reads ZIP central-directory metadata before processing files.
- Rejects ZIP64, multi-disk and encrypted archives, unsupported compression methods, symbolic links, traversal paths, duplicate/case-colliding paths, malformed headers, overlapping entries, CRC mismatches and excessive sizes/compression ratios.
- Requires one top-level module directory and a valid schema-v1 `manifest.json`.
- Supports module API `0.1` and host minimum-version checks.
- Does not execute code while importing or validating a package.
- Stores module files in IndexedDB and launches only after the user presses **Launch**.
- Rebuilds the entry document with local scripts/styles/resources inlined, a restrictive Content Security Policy, and an iframe using `sandbox="allow-scripts"` without `allow-same-origin`.
- Blocks external scripts/styles and removes unsupported external asset references.
- Does not yet grant any host permissions. Packages must declare `"permissions": []`.
- Allows reinstalling an existing module ID only after confirmation; uninstall is also supported.

## Known limitations

- This is a browser prototype. IndexedDB is scoped to the current origin and is not yet the native Android/iOS storage adapter.
- The current renderer is designed for simple self-contained HTML/CSS/classic JavaScript modules. It does not support ES module imports, external network resources, workers, iframes, arbitrary external links, or the future host API bridge.
- The module iframe is isolated from the host DOM, but this is not a formal security boundary against every possible browser/WebView exploit. Keep the WebView current and do not treat third-party packages as trusted.
- The installer currently supports ZIP methods “stored” and “deflate”; ZIP64 and encrypted ZIPs are rejected.
- The host repeats some checks, but the Python validator and browser installer are separate implementations. They must be kept aligned as the package specification evolves.
- Module signatures, trusted publishers, update verification, native file-system installation, permission prompts, storage quotas and recovery/rollback are not implemented yet.

## Test checklist

1. Install the clock ZIP and launch it.
2. Refresh the dashboard and confirm the installed module remains listed.
3. Uninstall it and confirm it disappears.
4. Reinstall the same ID and confirm replacement requires consent.
5. Try a ZIP with a missing manifest, an unknown manifest field, a non-empty permissions list, or a `../` path; it should be rejected.
6. Try the interface at a narrow viewport and check browser developer tools for errors.
