import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class NativeHttpBridgeIntegrationTests(unittest.TestCase):
    def test_host_binds_requests_to_the_originating_iframe_and_does_not_accept_module_identity(self):
        source = (ROOT / "apps/mobile/src/module-installer.ts").read_text(encoding="utf-8")
        self.assertIn("if (event.source !== frame.contentWindow) return;", source)
        self.assertIn("currentNetworkPolicy(modulePackage)", source)
        self.assertNotIn("message.moduleId", source)
        self.assertIn("activeHttpRequestIds", source)

    def test_native_http_is_registered_but_not_exposed_as_an_iframe_object(self):
        activity = (ROOT / "apps/mobile/android/app/src/main/java/org/modulardashboard/app/MainActivity.java").read_text(encoding="utf-8")
        plugin = (ROOT / "apps/mobile/android/app/src/main/java/org/modulardashboard/app/NativeHttpPlugin.java").read_text(encoding="utf-8")
        self.assertIn("registerPlugin(NativeHttpPlugin.class)", activity)
        self.assertIn('@CapacitorPlugin(name = "NativeHttp")', plugin)
        self.assertIn("NativeHttp.request", (ROOT / "apps/mobile/src/module-installer.ts").read_text(encoding="utf-8"))

    def test_native_client_disables_automatic_redirects_and_checks_each_target(self):
        source = (ROOT / "apps/mobile/android/app/src/main/java/org/modulardashboard/app/NativeHttpClient.java").read_text(encoding="utf-8")
        self.assertIn("setInstanceFollowRedirects(false)", source)
        self.assertIn("validateUrl(target.toString()", source)
        self.assertIn('"REDIRECT_DENIED"', source)
        self.assertIn("MAX_REDIRECTS = 5", source)

    def test_reminders_uses_bridge_and_declares_both_hosts(self):
        module = (ROOT / "modules/reminders/module.js").read_text(encoding="utf-8")
        manifest = json.loads((ROOT / "modules/reminders/manifest.json").read_text(encoding="utf-8"))
        self.assertIn("window.modularDashboard.http.request", module)
        self.assertNotIn("fetch(", module)
        self.assertIn("network:script.google.com", manifest["permissions"])
        self.assertIn("network:script.googleusercontent.com", manifest["permissions"])
        self.assertEqual("0.2.0", manifest["version"])
        self.assertEqual("0.1", manifest["moduleApiVersion"])
        api = (ROOT / "packages/module-api/src/index.ts").read_text(encoding="utf-8")
        self.assertIn("ModuleHttpRequestOptions", api)
        self.assertIn("protocolVersion: 1", (ROOT / "apps/mobile/src/module-installer.ts").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
