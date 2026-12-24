# Module package format (draft v0.1)

A module is a ZIP archive with one top-level directory. Example:

```text
clock/
  manifest.json
  index.html
  module.js
  styles.css
  assets/
  README.md
```

## Manifest draft

See `modules/clock/manifest.json` for an example. Required fields include a stable reverse-DNS-like `id`, display name, semantic version, entry point, minimum host version, module API version, author, requested permissions and default dimensions.

## Security rules

- The ZIP extractor must canonicalize every path and reject absolute paths, `..` traversal, symlinks and paths escaping the destination.
- Set compressed and uncompressed size limits, file-count limits and per-file limits.
- Reject duplicate paths, invalid UTF-8/JSON, unknown mandatory manifest fields and unsupported API versions.
- Validate all permission declarations against an allowlist.
- Show requested permissions to the user before installation.
- Never execute code during download or validation.
- Keep installed packages in app-managed storage; do not trust a manifest's claimed identity or integrity metadata without verification.
- Do not treat a module's own signature/hash claim as proof of trust unless verified against an independently trusted key or release source.

This document is a draft, not yet a complete normative specification. No ZIP installer is implemented yet.
