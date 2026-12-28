# Modular Dashboard: Persistent Storage Guidelines for Module Authors

## 1. When to request storage

Add `"storage:module"` to the `permissions` array in the root `manifest.json` when a module must retain settings, user-created data, or application state between launches. Do not request it if the module is intentionally stateless.

```json
{
  "permissions": ["storage:module"]
}
```

This is a fragment: merge the permission into the module's existing manifest and preserve its other required fields and permissions. The user must grant the permission during installation or permission management.

## 2. Use the host storage API

Use `window.modularDashboard.storage`. Do not rely on `localStorage`, direct IndexedDB access, or an undocumented messaging channel inside the sandboxed iframe.

```js
const storage = window.modularDashboard.storage;

async function loadSettings() {
  try {
    const saved = await storage.get("settings");
    if (saved && saved.schemaVersion === 1) {
      return saved;
    }
    return { schemaVersion: 1, theme: "system" };
  } catch (error) {
    console.error("Could not load module settings", error);
    return { schemaVersion: 1, theme: "system" };
  }
}

async function saveSettings(settings) {
  try {
    await storage.set("settings", {
      schemaVersion: 1,
      ...settings
    });
    return true; // Only report success after the awaited write succeeds.
  } catch (error) {
    console.error("Could not save module settings", error);
    return false;
  }
}
```

### Methods

| Method | Result |
|---|---|
| `await storage.get(key)` | Stored JSON value; `undefined` if missing |
| `await storage.set(key, value)` | Resolves to `true` after saving |
| `await storage.remove(key)` | Resolves to `true` |
| `await storage.keys()` | Sorted array of keys belonging to this module |
| `await storage.clear()` | Number of keys removed from this module's storage |

All methods are asynchronous. Always `await` writes and handle errors. Never show “Saved” before `set()` resolves successfully.

## 3. Limits and data format

- Keys must be non-empty strings, up to 200 characters.
- Values must be JSON-serializable; do not store `undefined`.
- Each value is limited to 256 KiB.
- Each module is limited to 1,000 keys and 5 MiB of serialized data.
- Use `null` when an explicit null value is needed; `undefined` means the key was not found.
- Add a `schemaVersion` field to persistent objects and validate loaded data before using it.
- Use stable keys such as `settings`, `state:v1`, or `cache:forecast`.

## 4. Persistence, isolation, and deletion

The host stores module data in IndexedDB, in a separate store from the installed ZIP package. Data is namespaced by the module's stable manifest ID and key. One module cannot use this API to read another module's records.

Data survives ordinary app/process restarts and module updates that retain the same module ID. It is removed when the module is uninstalled. It may also be lost if the user clears app storage or browser/site data, uninstalls the Android app, uses private browsing, or the platform evicts site storage. Web and Android storage are separate and do not sync automatically.

This is persistent structured data, not arbitrary file access. It does not let a module read or write any path on the phone's filesystem. If a module needs documents, photos, or exported files, request a separate host capability rather than bypassing the sandbox.

## 5. Required implementation checklist

- [ ] Declare `storage:module` only when persistence is needed.
- [ ] Load data asynchronously during initialization and handle missing or malformed data.
- [ ] Validate schema versions and migrate old records where necessary.
- [ ] Await every write and show success only after it completes.
- [ ] Handle permission denial, quota limits, and storage errors with clear messages.
- [ ] Keep data in the module's own namespace; do not change the manifest ID casually.
- [ ] Do not store secrets or unnecessary sensitive information.
- [ ] Provide a reset action where appropriate and explain that uninstalling the module deletes its data.
- [ ] Test persistence after closing and restarting the app, updating the module, and uninstalling it.
