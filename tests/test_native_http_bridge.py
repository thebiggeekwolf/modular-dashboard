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

    @unittest.skipUnless((ROOT / "modules/reminders/module.js").is_file(), "Reminders module source is not included in this repository archive.")
    def test_reminders_uses_bridge_and_declares_cloudflare_permissions(self):
        module = (ROOT / "modules/reminders/module.js").read_text(encoding="utf-8")
        manifest = json.loads((ROOT / "modules/reminders/manifest.json").read_text(encoding="utf-8"))
        self.assertIn(".http.request(options)", module)
        self.assertNotIn("fetch(", module)
        self.assertIn("network:limited", manifest["permissions"])
        self.assertIn("storage:module", manifest["permissions"])
        self.assertEqual("1.0.0", manifest["version"])
        self.assertEqual("0.1", manifest["moduleApiVersion"])
        self.assertNotIn("script.google.com", module)
        self.assertNotIn('searchParams.set("key"', module)
        self.assertIn("Authorization:`Bearer ${state.key}`", module)
        api = (ROOT / "packages/module-api/src/index.ts").read_text(encoding="utf-8")
        self.assertIn("ModuleHttpRequestOptions", api)
        self.assertIn("protocolVersion: 1", (ROOT / "apps/mobile/src/module-installer.ts").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()
