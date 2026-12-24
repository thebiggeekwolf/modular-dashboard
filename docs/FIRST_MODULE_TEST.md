# First module test: Clock

This milestone replaces the host-rendered clock with a separately loaded HTML module in a sandboxed iframe. It is still a prototype: module manifests are not yet validated and modules cannot be installed dynamically.

## Run on Linux

From the repository root:

```bash
npm install
npm run typecheck
npm run build:mobile
npm run dev
```

Open the local URL printed by Vite (usually `http://localhost:5173`).

## Verify

1. The clock tile displays the current local time and date.
2. The time updates every second.
3. Switch the host language between English and Spanish; the clock labels and date format should update too.
4. Refresh the page; the selected language should remain selected.
5. Open browser developer tools and inspect the clock iframe. Its `sandbox` attribute should be exactly `allow-scripts`; do not add `allow-same-origin`.
6. Try the layout at desktop and narrow/mobile widths.

## Current limitations

- The clock is loaded from a bundled static path, not installed from its manifest or a ZIP.
- No host-to-module messaging or permission API exists yet.
- The iframe sandbox is a prototype isolation layer, not a guarantee that arbitrary third-party code is safe.
- Automated build/typecheck results still need to be confirmed on the developer's machine because dependency installation did not complete in the generation environment.
