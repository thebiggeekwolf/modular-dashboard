# Module package format (draft v0.1)

A module is a ZIP archive with exactly one top-level directory. The directory contains `manifest.json` and the entry HTML document. Example:

```text
my-clock/
  manifest.json
  index.html
  module.js
  style.css
  assets/
  README.md
```

The current draft manifest schema is in [`module-manifest.schema.json`](./module-manifest.schema.json). The executable preflight validator is [`tools/validate-module.py`](../tools/validate-module.py).

## Validate a module

Requires Python 3.10+ and no third-party Python packages:

```bash
npm run validate:module -- modules/clock
npm run validate:module -- /path/to/my-module.zip
npm run test:validator
```

The validator does not extract ZIPs or execute module code. It checks the manifest, entry file, archive paths, duplicate names, symlinks, permissions and size limits. A passing result is not a security certification and does not replace host-side enforcement.

## Manifest requirements

Required fields:

- `schemaVersion`: currently integer `1`.
- `id`: stable lowercase reverse-DNS-like ID, such as `org.example.clock`.
- `name`, `description`, `author`.
- `version` and `minHostVersion`: semantic versions.
- `entry`: safe relative path to an HTML file inside the package.
- `moduleApiVersion`: `MAJOR.MINOR` API version.
- `permissions`: unique list of supported permission identifiers.
- `defaultDimensions`: integer width/height and optional minimum dimensions.
- `locales`: non-empty list of BCP 47-style locale tags, such as `en` and `es-MX`.

Schema v1 rejects unknown fields. Additions that change this contract require a new schema version or an explicitly backward-compatible specification update.

## Security requirements for the host installer

- Canonicalize every path and reject absolute paths, `..` traversal, backslashes, symlinks and paths escaping the destination.
- Enforce compressed and uncompressed size limits, file-count limits and per-file limits before extraction.
- Reject duplicate paths, case-colliding paths, invalid UTF-8/JSON, unsupported API versions and unknown manifest fields.
- Validate permissions against the host's allowlist and record per-module user consent. The current prototype stores consent decisions only; it does not expose device, calendar, Google account, clipboard, storage or notification APIs to module code.
- Never treat a stored grant as authorization to bypass a future host API. Every privileged request must be checked against the current grant, and revocation must take effect immediately or stop the module.
- Never execute code during download, validation or installation.
- Install into app-managed storage and use a sandboxed runtime with explicit message passing.
- Do not trust a manifest's claimed identity or hash without verification against an independent trust source.

The validator is a developer preflight tool. The mobile host must repeat security-sensitive validation during installation; it must never trust a developer's local validation result.
