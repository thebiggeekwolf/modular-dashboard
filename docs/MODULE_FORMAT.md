# Module package format (draft v0.1)

A module is a ZIP archive with exactly one top-level directory. The directory contains `manifest.json`, the HTML entry point and all local resources. See [MODULE_AUTHORING_GUIDE.md](./MODULE_AUTHORING_GUIDE.md), [module-manifest.schema.json](./module-manifest.schema.json), and [`modules/template`](../modules/template/).

## Manifest

Draft schema version 1. Required fields are `schemaVersion`, `id`, `name`, `description`, `version`, `author`, `entry`, `minHostVersion`, `moduleApiVersion`, `permissions`, `defaultDimensions` and `locales`. The JSON Schema in `module-manifest.schema.json` defines their current shape.

## Current execution model

The current prototype loads a module's local HTML entry point inside a sandboxed iframe. The module owns its document and styles. It must not access the parent DOM or rely on undocumented host messaging. The public lifecycle and TypeScript API remain drafts and are not a substitute for the current standalone HTML contract.

## Security requirements for a future installer

- Canonicalize every ZIP path and reject absolute paths, `..` traversal, symlinks and paths escaping the destination.
- Enforce compressed/uncompressed archive limits, per-file limits and file-count limits.
- Reject duplicate paths, malformed UTF-8/JSON, unsupported schema/API versions, invalid manifests and unknown permissions.
- Validate all permission declarations against an allowlist and request user approval before granting supported capabilities.
- Never execute code during download or validation.
- Keep installed packages in app-managed storage; do not trust a manifest's claimed identity or integrity metadata without verification.
- Do not treat a module's own signature/hash claim as proof of trust unless verified against an independently trusted key or release source.

This document is a draft, not a claim that a ZIP installer, full sandbox, permission system, signing mechanism or host messaging API has already been implemented.
