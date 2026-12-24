# My Module (template)

A minimal bilingual starter module for Modular Dashboard.

## Before publishing

1. Replace `org.example.my-module` with an identifier you control. Keep it stable across releases.
2. Update the name, description, author, version, minimum host version, dimensions and supported locales in `manifest.json`.
3. Implement your feature in `module.js`, `index.html` and `style.css`.
4. Remove unused permissions; the default should be an empty array.
5. Document any network access, data handling, dependencies and known limitations here.
6. Validate the manifest and test at the declared minimum dimensions.
7. Package the `template` directory as one top-level folder in a ZIP.

## Current limitations

This is a standalone iframe-compatible example, not a proof that installation, host messaging, permission enforcement or persistent module storage are implemented. Do not depend on undocumented host APIs.

## Local test

The module can be served with any static HTTP server. For example, from the repository root, use a local static server configured to serve this directory. Then open `index.html?lang=es` to test Spanish text. Avoid opening the file directly if the browser blocks local assets under `file://`.
