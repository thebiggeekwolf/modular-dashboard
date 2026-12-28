#!/usr/bin/env python3
"""Validate a Modular Dashboard module directory or ZIP without executing it.

Uses only the Python standard library. This is a preflight validator, not a
replacement for runtime sandboxing, permission enforcement, or safe installation.
"""
from __future__ import annotations

import argparse
import json
import re
import stat
import sys
import zipfile
from pathlib import Path, PurePosixPath
from typing import Any

MAX_FILES = 500
MAX_TOTAL_UNCOMPRESSED = 25 * 1024 * 1024
MAX_SINGLE_FILE = 10 * 1024 * 1024
MAX_MANIFEST = 64 * 1024
MAX_COMPRESSION_RATIO = 200
ALLOWED_PERMISSIONS = {
    "storage:module",
    "notifications",
    "media:read",
    "network:limited",
    "clipboard:read",
    "clipboard:write",
    "location:coarse",
    "location:precise",
    "calendar:read",
    "calendar:write",
    "account:google",
    "dashboard:layout",
    "dashboard:appearance",
}
REQUIRED_FIELDS = {
    "schemaVersion", "id", "name", "description", "version", "author",
    "entry", "minHostVersion", "moduleApiVersion", "permissions",
    "defaultDimensions", "locales",
}
OPTIONAL_FIELDS: set[str] = set()
SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$")
MODULE_ID = re.compile(r"^[a-z0-9]+(?:[.-][a-z0-9]+)+$")
LOCALE = re.compile(r"^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$")
ENTRY = re.compile(r"^[A-Za-z0-9._/-]+\.html$")


def network_permission_hostname(permission: str) -> str | None:
    """Return a valid hostname from network:<hostname>, otherwise None."""
    prefix = "network:"
    if not permission.startswith(prefix):
        return None
    hostname = permission[len(prefix):].lower()
    if not hostname or len(hostname) > 253 or hostname.endswith("."):
        return None
    # Reject IPv4-looking dotted-decimal addresses; permissions are DNS hostnames.
    if re.fullmatch(r"[0-9.]+", hostname):
        return None
    labels = hostname.split(".")
    if len(labels) < 2:
        return None
    label_pattern = re.compile(r"^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$")
    if any(len(label) > 63 or not label_pattern.fullmatch(label) for label in labels):
        return None
    return hostname


def is_supported_permission(permission: str) -> bool:
    return permission in ALLOWED_PERMISSIONS or network_permission_hostname(permission) is not None

class ValidationError(Exception):
    pass


def safe_zip_path(name: str) -> str:
    if not name or "\x00" in name or "\\" in name:
        raise ValidationError(f"Unsafe archive path: {name!r}")
    if name.startswith("/") or re.match(r"^[A-Za-z]:", name):
        raise ValidationError(f"Absolute or drive-qualified archive path: {name!r}")
    trimmed = name[:-1] if name.endswith("/") else name
    parts = trimmed.split("/")
    if any(part in ("", ".", "..") for part in parts):
        raise ValidationError(f"Path traversal or non-canonical path: {name!r}")
    return "/".join(parts)


def check_manifest(raw: bytes, files: set[str]) -> tuple[dict[str, Any], list[str]]:
    if len(raw) > MAX_MANIFEST:
        raise ValidationError(f"manifest.json exceeds {MAX_MANIFEST} bytes")
    try:
        manifest = json.loads(raw.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise ValidationError(f"manifest.json is not valid UTF-8 JSON: {exc}") from exc
    if not isinstance(manifest, dict):
        raise ValidationError("manifest.json must contain a JSON object")

    errors: list[str] = []
    missing = sorted(REQUIRED_FIELDS - manifest.keys())
    unknown = sorted(manifest.keys() - REQUIRED_FIELDS - OPTIONAL_FIELDS)
    if missing:
        errors.append("Missing required fields: " + ", ".join(missing))
    if unknown:
        errors.append("Unknown fields (schema v1 rejects these): " + ", ".join(unknown))

    def require_string(field: str, max_len: int, min_len: int = 1) -> str | None:
        value = manifest.get(field)
        if not isinstance(value, str) or not min_len <= len(value.strip()) <= max_len:
            errors.append(f"{field} must be a string of {min_len}–{max_len} characters")
            return None
        return value

    if manifest.get("schemaVersion") != 1 or isinstance(manifest.get("schemaVersion"), bool):
        errors.append("schemaVersion must be the integer 1")
    module_id = require_string("id", 160, 3)
    if module_id and not MODULE_ID.fullmatch(module_id):
        errors.append("id must use lowercase reverse-DNS-like segments, e.g. org.example.clock")
    require_string("name", 80)
    require_string("description", 500)
    author = require_string("author", 160)
    if author and author.strip().lower() in {"your name", "your name or organization", "todo", "change me"}:
        errors.append("author still contains a template placeholder")

    for field in ("version", "minHostVersion"):
        value = require_string(field, 100)
        if value and not SEMVER.fullmatch(value):
            errors.append(f"{field} must be a semantic version, e.g. 1.2.3")
    api_version = require_string("moduleApiVersion", 32)
    if api_version and not re.fullmatch(r"\d+\.\d+", api_version):
        errors.append("moduleApiVersion must use MAJOR.MINOR format, e.g. 1.0")

    entry = require_string("entry", 240)
    if entry:
        entry_parts = entry.split("/")
        if (not ENTRY.fullmatch(entry) or entry.startswith("/") or
                any(part in ("", ".", "..") for part in entry_parts)):
            errors.append("entry must be a safe relative path ending in .html")
        elif entry not in files:
            errors.append(f"entry file does not exist in package: {entry}")

    permissions = manifest.get("permissions")
    if not isinstance(permissions, list) or any(not isinstance(p, str) for p in permissions):
        errors.append("permissions must be an array of strings")
    else:
        if len(permissions) != len(set(permissions)):
            errors.append("permissions contains duplicate values")
        unknown_permissions = sorted(permission for permission in set(permissions) if not is_supported_permission(permission))
        if unknown_permissions:
            errors.append("Unsupported permissions: " + ", ".join(unknown_permissions))

    dims = manifest.get("defaultDimensions")
    if not isinstance(dims, dict):
        errors.append("defaultDimensions must be an object")
    else:
        if set(dims) - {"width", "height", "minWidth", "minHeight"}:
            errors.append("defaultDimensions contains unsupported fields")
        for field, minimum in (("width", 160), ("height", 120), ("minWidth", 160), ("minHeight", 120)):
            if field in ("width", "height") and field not in dims:
                errors.append(f"defaultDimensions.{field} is required")
            if field in dims:
                value = dims[field]
                if not isinstance(value, int) or isinstance(value, bool) or not minimum <= value <= 4096:
                    errors.append(f"defaultDimensions.{field} must be an integer from {minimum} to 4096")
        if all(isinstance(dims.get(k), int) and not isinstance(dims.get(k), bool) for k in ("width", "minWidth")):
            if dims["minWidth"] > dims["width"]:
                errors.append("defaultDimensions.minWidth cannot exceed width")
        if all(isinstance(dims.get(k), int) and not isinstance(dims.get(k), bool) for k in ("height", "minHeight")):
            if dims["minHeight"] > dims["height"]:
                errors.append("defaultDimensions.minHeight cannot exceed height")

    locales = manifest.get("locales")
    if not isinstance(locales, list) or not locales:
        errors.append("locales must be a non-empty array")
    elif any(not isinstance(locale, str) or not LOCALE.fullmatch(locale) for locale in locales):
        errors.append("each locale must be a BCP 47-style tag, e.g. en or es-MX")
    elif len(locales) != len(set(locales)):
        errors.append("locales contains duplicate values")

    if errors:
        raise ValidationError("\n  - " + "\n  - ".join(errors))

    warnings: list[str] = []
    if "README.md" not in files and "README.txt" not in files:
        warnings.append("No README.md found; consider documenting purpose, permissions and usage.")
    if "locales" in manifest and "en" not in manifest["locales"]:
        warnings.append("English (en) is not declared; provide a fallback or document supported locales.")
    return manifest, warnings


def validate_directory(path: Path) -> tuple[dict[str, Any], list[str]]:
    if not path.is_dir():
        raise ValidationError(f"Not a directory: {path}")
    files: dict[str, Path] = {}
    total = 0
    all_paths = sorted(path.rglob("*"))
    if len(all_paths) > MAX_FILES * 2:
        raise ValidationError("Directory contains too many filesystem entries")
    for item in all_paths:
        if item.is_symlink():
            raise ValidationError(f"Symbolic links are not allowed: {item.relative_to(path)}")
        if item.is_dir():
            continue
        if not item.is_file():
            raise ValidationError(f"Unsupported filesystem entry: {item.relative_to(path)}")
        rel = item.relative_to(path).as_posix()
        safe_zip_path(rel)
        size = item.stat().st_size
        if size > MAX_SINGLE_FILE:
            raise ValidationError(f"File exceeds {MAX_SINGLE_FILE} bytes: {rel}")
        total += size
        if total > MAX_TOTAL_UNCOMPRESSED:
            raise ValidationError(f"Module exceeds {MAX_TOTAL_UNCOMPRESSED} total bytes")
        files[rel] = item
    if len(files) > MAX_FILES:
        raise ValidationError(f"Module contains more than {MAX_FILES} files")
    if "manifest.json" not in files:
        raise ValidationError("manifest.json must be at the module root")
    raw = files["manifest.json"].read_bytes()
    return check_manifest(raw, set(files))


def validate_zip(path: Path) -> tuple[dict[str, Any], list[str]]:
    if not zipfile.is_zipfile(path):
        raise ValidationError(f"Not a valid ZIP archive: {path}")
    try:
        with zipfile.ZipFile(path, "r") as archive:
            infos = archive.infolist()
            file_infos = [info for info in infos if not info.is_dir()]
            if len(file_infos) > MAX_FILES:
                raise ValidationError(f"Archive contains more than {MAX_FILES} files")
            seen: set[str] = set()
            casefolded: set[str] = set()
            roots: set[str] = set()
            total = 0
            normalized_files: dict[str, zipfile.ZipInfo] = {}
            for info in infos:
                normalized = safe_zip_path(info.filename)
                if normalized in seen:
                    raise ValidationError(f"Duplicate archive path: {normalized}")
                seen.add(normalized)
                folded = normalized.casefold()
                if folded in casefolded:
                    raise ValidationError(f"Paths collide on case-insensitive filesystems: {normalized}")
                casefolded.add(folded)
                roots.add(normalized.split("/", 1)[0])
                mode = (info.external_attr >> 16) & 0xFFFF
                if stat.S_ISLNK(mode):
                    raise ValidationError(f"Symbolic links are not allowed: {info.filename}")
                if info.flag_bits & 0x1:
                    raise ValidationError(f"Encrypted ZIP entries are not supported: {info.filename}")
                if info.is_dir():
                    continue
                if info.file_size > MAX_SINGLE_FILE:
                    raise ValidationError(f"File exceeds {MAX_SINGLE_FILE} bytes: {normalized}")
                total += info.file_size
                if total > MAX_TOTAL_UNCOMPRESSED:
                    raise ValidationError(f"Archive expands beyond {MAX_TOTAL_UNCOMPRESSED} bytes")
                if info.file_size and info.compress_size == 0:
                    raise ValidationError(f"Invalid compressed size for: {normalized}")
                if info.compress_size and info.file_size / info.compress_size > MAX_COMPRESSION_RATIO:
                    raise ValidationError(f"Suspicious compression ratio for: {normalized}")
                normalized_files[normalized] = info
            if len(roots) != 1:
                raise ValidationError("ZIP must contain exactly one top-level module directory")
            root = next(iter(roots))
            if root in normalized_files:
                raise ValidationError("ZIP top-level entry must be a directory, not a file")
            prefix = root + "/"
            module_files: dict[str, zipfile.ZipInfo] = {}
            for name, info in normalized_files.items():
                if not name.startswith(prefix):
                    raise ValidationError("All files must be inside the top-level module directory")
                relative = name[len(prefix):]
                if not relative:
                    continue
                module_files[relative] = info
            if "manifest.json" not in module_files:
                raise ValidationError("manifest.json must be at the module root inside the top-level directory")
            manifest_info = module_files["manifest.json"]
            if manifest_info.file_size > MAX_MANIFEST:
                raise ValidationError(f"manifest.json exceeds {MAX_MANIFEST} bytes")
            try:
                raw = archive.read(manifest_info)
            except (RuntimeError, zipfile.BadZipFile, OSError) as exc:
                raise ValidationError(f"Could not read manifest.json: {exc}") from exc
            return check_manifest(raw, set(module_files))
    except zipfile.BadZipFile as exc:
        raise ValidationError(f"Invalid ZIP archive: {exc}") from exc


def main() -> int:
    parser = argparse.ArgumentParser(
        description="Preflight-check a Modular Dashboard module directory or ZIP. Does not extract or execute modules."
    )
    parser.add_argument("path", help="Path to a module directory or ZIP archive")
    args = parser.parse_args()
    path = Path(args.path).expanduser()
    try:
        if path.is_dir():
            manifest, warnings = validate_directory(path)
        elif path.is_file() and path.suffix.lower() == ".zip":
            manifest, warnings = validate_zip(path)
        else:
            raise ValidationError("Input must be an existing module directory or a .zip file")
    except (ValidationError, OSError) as exc:
        print(f"FAIL: {exc}", file=sys.stderr)
        return 1

    print(f"PASS: {manifest['name']} ({manifest['id']}) v{manifest['version']}")
    print(f"Entry: {manifest['entry']}")
    print(f"API: {manifest['moduleApiVersion']} | Locales: {', '.join(manifest['locales'])}")
    print(f"Permissions requested: {', '.join(manifest['permissions']) if manifest['permissions'] else 'none'}")
    for warning in warnings:
        print(f"WARN: {warning}")
    print("Note: validation does not execute code or prove a module is trustworthy.")
    return 0

if __name__ == "__main__":
    raise SystemExit(main())