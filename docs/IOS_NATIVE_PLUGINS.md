# iOS native plugin implementation

The iOS target now includes native counterparts for the three Android-only host plugins:

- `NativeZipPicker`: opens the iOS Files document picker, reads one selected ZIP, and returns `{ name, mimeType, size, data }` with Base64 data. It rejects empty archives and files larger than 30 MiB.
- `NativePermissions`: requests when-in-use location authorization, requests temporary full accuracy for `location:precise`, returns the same permission result fields as Android, returns location data using the same field names, and opens the app's Settings page.
- `NativeHttp`: allows only GET and POST over HTTPS on port 443, validates host permissions and request headers, re-validates every redirect, strips sensitive headers on cross-host redirects, caps request bodies at 1 MiB and responses at 2 MiB, and limits redirects to five.

`BridgeViewController.swift` explicitly registers these app-local plugins with Capacitor. `Info.plist` includes the when-in-use location disclosure and the temporary full-accuracy purpose string.

## Build and test

On Linux, run the JavaScript checks and sync the native project:

```bash
npm install
npm run typecheck
npm run build:mobile
npm run ios:sync
```

Native compilation, signing, and installation require macOS with Xcode (locally or through a macOS CI/build service).

On the iPhone 8 Plus, test:

1. Install a valid module ZIP from Files; cancel selection; try an empty or oversized file.
2. Grant approximate location and verify a coarse-only module receives rounded coordinates; then test precise permission separately.
3. Deny location access and use `openAppSettings` to return to Settings.
4. Make an HTTPS request to a permitted host; verify an unpermitted host is rejected.
5. Test same-host and cross-host redirects, a redirect to an unpermitted host, a large response, a timeout, and a normal non-2xx response.
6. Re-run the existing Android test flow to confirm no Android source files were changed.

Do not treat the iOS plugin work as device-tested until the Xcode build and the above tests have actually been run.
