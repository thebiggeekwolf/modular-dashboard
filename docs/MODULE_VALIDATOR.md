# Module Validator CLI

The validator lets module authors catch common package errors before distributing a module.

## Requirements

- Python 3.10 or newer.
- No third-party Python dependencies.

## Usage

From the repository root:

```bash
npm run validate:module -- modules/clock
npm run validate:module -- /absolute/path/to/module-directory
npm run validate:module -- /absolute/path/to/module.zip
npm run test:validator
```

A ZIP must contain exactly one top-level module directory, with `manifest.json` at that directory's root. The validator inspects ZIP metadata and reads the manifest without extracting the archive or running its contents.

## Current checks

- Required manifest fields, known fields and data types.
- Module ID, semantic versions, API version, locale tags and permission allowlist.
- Entry-point path and existence.
- Window dimensions and locale/permission uniqueness.
- Unsafe paths, absolute paths, path traversal, duplicate/case-colliding entries and symlinks.
- Encrypted entries, excessive file counts, per-file size, total uncompressed size and suspicious compression ratios.

Limits in this draft: 500 files, 10 MiB per file, 25 MiB total uncompressed content, 64 KiB manifest and a maximum compression ratio of 200:1.

## Limitations

This is a preflight validator, not a malware scanner, code audit, signature verifier or sandbox. It does not prove that JavaScript is safe. A module can pass validation and still be malicious. The host must repeat validation, enforce permissions, isolate execution and restrict capabilities at runtime.

## Current clock prototype note

`modules/clock/` is the canonical module package for authoring and validation. During this prototype stage, the running mobile UI also has a bundled copy under `apps/mobile/public/modules/clock/`; the host has not yet been refactored to load packages directly from `modules/`. Keep these copies synchronized until the module loader milestone removes the duplication.
