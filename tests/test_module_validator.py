import json
import subprocess
import sys
import tempfile
import unittest
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VALIDATOR = ROOT / "tools" / "validate-module.py"
BASE_MANIFEST = {
    "schemaVersion": 1,
    "id": "org.example.test-module",
    "name": "Test Module",
    "description": "A module used by validator tests.",
    "version": "1.0.0",
    "author": "Test Authors",
    "entry": "index.html",
    "minHostVersion": "0.1.0",
    "moduleApiVersion": "0.1",
    "permissions": [],
    "defaultDimensions": {"width": 320, "height": 240},
    "locales": ["en", "es"],
}

class ValidatorTests(unittest.TestCase):
    def make_module(self, root: Path, manifest=None):
        root.mkdir(parents=True, exist_ok=True)
        (root / "manifest.json").write_text(json.dumps(manifest or BASE_MANIFEST), encoding="utf-8")
        (root / "index.html").write_text("<!doctype html><title>Test</title>", encoding="utf-8")
        (root / "README.md").write_text("Test module", encoding="utf-8")

    def run_validator(self, target):
        return subprocess.run([sys.executable, str(VALIDATOR), str(target)], text=True, capture_output=True)

    def test_valid_directory(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = Path(tmp) / "module"
            self.make_module(module)
            result = self.run_validator(module)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            self.assertIn("PASS: Test Module", result.stdout)

    def test_valid_zip_with_one_root(self):
        with tempfile.TemporaryDirectory() as tmp:
            tmp_path = Path(tmp)
            module = tmp_path / "module"
            self.make_module(module)
            archive_path = tmp_path / "module.zip"
            with zipfile.ZipFile(archive_path, "w") as archive:
                for item in module.iterdir():
                    archive.write(item, f"module/{item.name}")
            result = self.run_validator(archive_path)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)

    def test_accepts_declared_location_and_calendar_permissions(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = Path(tmp) / "module"
            manifest = dict(BASE_MANIFEST, permissions=["location:coarse", "calendar:read"])
            self.make_module(module, manifest)
            result = self.run_validator(module)
            self.assertEqual(result.returncode, 0, result.stderr + result.stdout)
            self.assertIn("location:coarse", result.stdout)
            self.assertIn("calendar:read", result.stdout)

    def test_rejects_unknown_permission(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = Path(tmp) / "module"
            manifest = dict(BASE_MANIFEST, permissions=["location:everything"])
            self.make_module(module, manifest)
            result = self.run_validator(module)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Unsupported permissions", result.stderr)

    def test_rejects_unknown_manifest_field(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = Path(tmp) / "module"
            bad = dict(BASE_MANIFEST, unexpectedField=True)
            self.make_module(module, bad)
            result = self.run_validator(module)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Unknown fields", result.stderr)

    def test_rejects_zip_path_traversal(self):
        with tempfile.TemporaryDirectory() as tmp:
            archive_path = Path(tmp) / "evil.zip"
            with zipfile.ZipFile(archive_path, "w") as archive:
                archive.writestr("module/manifest.json", json.dumps(BASE_MANIFEST))
                archive.writestr("module/index.html", "<title>x</title>")
                archive.writestr("module/../../outside.txt", "bad")
            result = self.run_validator(archive_path)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("Path traversal", result.stderr)

    def test_rejects_missing_entry(self):
        with tempfile.TemporaryDirectory() as tmp:
            module = Path(tmp) / "module"
            module.mkdir()
            (module / "manifest.json").write_text(json.dumps(BASE_MANIFEST), encoding="utf-8")
            result = self.run_validator(module)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("entry file does not exist", result.stderr)

if __name__ == "__main__":
    unittest.main()
