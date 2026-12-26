# Module Authoring Guide (Draft v0.1)

This guide defines the first public-facing rules for creating modules for Modular Dashboard. It is a **draft**: the package format and static iframe approach are the current prototype contract, while installation, permission enforcement, storage APIs, host messaging and a complete sandbox policy are not implemented yet.

The aim is that a module author can use ordinary HTML, CSS and JavaScript, package the files as a ZIP, and later install it without changing the host application.

## 1. What counts as a module?

A module is a small, self-contained web application displayed in a dashboard window. For the current prototype, it is loaded as an HTML document in a sandboxed iframe. The module must not assume it has direct access to the host application's JavaScript objects.

Good first modules include clocks, timers, calculators, notes, simple charts, local dashboards and media viewers. Modules must be useful at small window sizes and must not require a permanent internet connection unless that is clearly explained in their documentation.

## 2. Required package layout

Every distributable ZIP must contain exactly one top-level directory. That directory must contain `manifest.json` and the entry HTML file.

```text
my-module/
├── manifest.json       # Required metadata
├── index.html          # Required entry point unless manifest.entry says otherwise
├── module.js           # Recommended JavaScript entry
├── style.css           # Recommended stylesheet
├── assets/             # Optional local images, fonts, icons, etc.
└── README.md           # Required author and user documentation
```

Use relative paths for local files. Do not rely on files outside the package. Do not include `node_modules`, development caches, private keys, credentials, `.env` files, build logs, or unrelated files.

## 3. Manifest requirements

The manifest is UTF-8 JSON. It must be valid JSON without comments or trailing commas. See `module-manifest.schema.json` and `modules/template/manifest.json` for examples.

Required fields in draft schema version 1:

- `schemaVersion`: currently `1`.
- `id`: stable, globally unique reverse-DNS-style identifier, e.g. `org.example.focus-timer`. Use lowercase ASCII letters, digits, dots and hyphens; do not change it between releases.
- `name`: short human-readable name.
- `description`: concise explanation of what the module does.
- `version`: semantic version (`MAJOR.MINOR.PATCH`, e.g. `1.2.0`).
- `author`: person or organization responsible for the module.
- `entry`: relative path to the HTML entry point, normally `index.html`.
- `minHostVersion`: minimum compatible host version using semantic version format.
- `moduleApiVersion`: API contract the module targets; current draft is `0.1`.
- `permissions`: list of requested permission identifiers. Request only what is essential. An empty list is correct for self-contained modules.
- `defaultDimensions`: suggested starting width and height in CSS pixels; optional minimum width/height.
- `locales`: BCP 47 locale tags supported by the module, e.g. `en`, `es`, `pt-BR`.

A manifest is metadata, not proof that a module is safe or that its author is genuine. The host must validate fields and permission identifiers independently.

## 4. Module behavior and lifecycle

### Current prototype contract

- `entry` must resolve to a local HTML file inside the package.
- The page must render its own complete interface without access to the parent DOM.
- The module must tolerate being displayed in a constrained iframe and at its minimum dimensions.
- Keep scripts, styles, fonts and images inside the package. Do not load executable code from a CDN.
- Do not access `window.parent.document`, `window.top.document`, or attempt to escape the iframe.
- Do not depend on an undocumented `postMessage` protocol. Host-to-module communication is not a stable public API yet.

### Planned lifecycle contract

A future versioned host API may provide mount, pause/resume, cleanup, settings, storage and notification hooks. Do not implement against guessed APIs. Once the API is released, its version and migration rules will be documented separately.

## 5. Security and privacy rules

Treat every third-party module as untrusted, including modules from a public repository.

- Never ask users to paste passwords, access tokens, private keys or payment credentials into a module.
- Do not collect, transmit, sell or share personal data without a clear purpose, notice and explicit permission where required.
- Do not make network requests unless the module's purpose requires them and the user-facing documentation explains what is contacted and why.
- Do not use obfuscated code, hidden trackers, cryptomining, deceptive controls, forced navigation, or attempts to escape the sandbox.
- Do not dynamically download and execute JavaScript or WebAssembly.
- Do not use inline event-handler attributes such as `onclick`; attach event listeners from local scripts.
- Do not include executable code in a module's images, translation files or manifest.
- Never claim a requested permission is already granted. Permission prompts and enforcement must come from the host.

The current iframe is a useful isolation boundary, but it is not a complete security guarantee. Browser/WebView behavior, origin configuration and future host bridges matter. The host must not expose unrestricted native APIs to modules.

### Permission identifiers in the draft

Only request identifiers already recognized by the host specification. The initial draft list is:

- `storage:module`
- `notifications`
- `media:read`
- `network:limited`
- `clipboard:read`
- `clipboard:write`
- `location:coarse`
- `location:precise`
- `calendar:read`
- `calendar:write`
- `account:google`

The installer now records per-module consent decisions for these identifiers and exposes a permission-management control. **This is only the consent registry milestone:** location, calendar, Google OAuth, and the other privileged host APIs are not connected to modules yet. A saved grant does not provide data access. The future host API must check the current grant on every request and fail closed after revocation. Do not request a permission unless the module genuinely needs it. Unknown permission identifiers are rejected.

## 6. User interface and accessibility

- Make the layout responsive; use flexible sizing and avoid fixed layouts that overflow.
- Ensure controls are usable with touch, mouse and keyboard where applicable.
- Give buttons and form controls accessible names; preserve visible focus indicators.
- Use semantic HTML and sufficient contrast.
- Respect reduced-motion preferences and avoid flashing effects.
- Do not assume the dashboard's theme, fonts or global CSS will be available.
- Use the module's own styles, scoped to its document.
- Avoid pop-ups, unsolicited audio, deceptive ads and controls that imitate system dialogs.

## 7. Localization

- Declare supported locales in `manifest.json` using BCP 47 tags.
- Include English (`en`) as the fallback unless the module's audience and documentation justify another base locale.
- Keep translatable strings separate from logic where practical.
- Use `Intl.DateTimeFormat`, `Intl.NumberFormat` and related APIs instead of hard-coded date, number or currency formats.
- Do not assume changing the host language automatically translates a module. Until a stable localization API exists, the module must handle its own locale selection and fallback.
- If a translation is missing, fall back gracefully rather than displaying `undefined` or a blank control.

## 8. Performance and offline behavior

- Avoid unnecessary polling, animation loops and background timers.
- Clean up intervals, event listeners and observers when no longer needed or when the module is unloaded/reloaded.
- Keep the module functional offline if its purpose allows it.
- Clearly document any online-only features and external services.
- Do not bundle large libraries when a small amount of native browser code will suffice.

## 9. Package and release rules

Before sharing a module:

1. Validate `manifest.json` against the schema.
2. Check that the entry point and all referenced local files exist.
3. Test at the declared minimum dimensions and at a narrow mobile size.
4. Test every declared locale and the fallback behavior.
5. Check browser console output and network requests.
6. Confirm there are no secrets, personal data or unrelated build artifacts in the ZIP.
7. Include a README with purpose, version, author, supported locales, permissions, network use, known limitations and installation instructions.
8. ZIP the single module directory so the archive has one top-level folder.
9. Increment the semantic version for releases: patch for compatible fixes, minor for compatible features, major for breaking changes.

Do not claim a module is verified, signed or safe unless the corresponding process actually exists and has been performed.

## 10. Compatibility and rejection

A future installer should reject packages with malformed JSON, unsupported schema/API versions, unknown permissions, duplicate paths, path traversal, absolute paths, symlinks, oversized archives, missing entry files or paths escaping the module directory. It must validate archives before extracting or executing anything.

A module that targets an unsupported host/API version must not be loaded. A failed module should be isolated and removable without corrupting the dashboard or other modules.

## 11. Current limitations

As of draft v0.1, this project does not yet provide a production module installer, a secure ZIP extractor, enforceable capability permissions, a stable host messaging protocol, a module-specific persistent storage API, or a formal code-signing system. The clock iframe is a prototype, not evidence that these systems are complete.

## 12. Contributing

Keep modules independently understandable and easy to audit. Prefer readable source code, document dependencies and their licenses, and submit issues or pull requests to the project's public repository. The project license for the host does not automatically replace the license chosen by an independent module author.
