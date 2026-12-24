# Android device testing and Cloudflare Workers deployment

This guide covers two separate targets:

- `apps/mobile`: the dashboard's web bundle, intended to run inside Capacitor on Android.
- `apps/developer-webui`: the static developer portal, deployed to Cloudflare Workers Static Assets.

The mobile app is not deployed to Cloudflare. Cloudflare serves the web portal only.

## 1. Check local prerequisites

Use Node.js 22 LTS (the repository requires Node.js 20.19 or newer), npm, Git, Android Studio, and an Android SDK. In Android Studio's SDK Manager, install an Android SDK platform and the Android SDK Build-Tools recommended by the installed Android Studio version. Enable USB debugging on the test phone.

From the repository root:

```bash
node --version
npm --version
npm ci
npm run typecheck
npm run build:mobile
npm run build:webui
```

## 2. Test in the phone browser first (optional smoke test)

This checks the responsive web UI but is not a substitute for a native Capacitor test.

Start Vite:

```bash
npm run dev
```

In another terminal, find the Linux computer's LAN address:

```bash
hostname -I
```

On the phone, connected to the same trusted Wi-Fi network, open `http://COMPUTER_LAN_IP:5173`. Do not expose the development server to a public or untrusted network. The Vite server is for development only.

## 3. Create and run the Android project

The repository's scripts build the mobile bundle and invoke Capacitor from `apps/mobile`:

```bash
npm run android:add
npm run android:sync
npm run android:open
```

Run `android:add` only the first time, if `apps/mobile/android/` does not exist. If it already exists, skip `android:add` and run `npm run android:sync`.

In Android Studio:

1. Wait for Gradle sync to finish.
2. Enable Developer options and USB debugging on the phone.
3. Connect the phone by USB and approve the debugging authorization prompt.
4. Select the phone in the device selector and press Run.

Alternatively, with USB debugging enabled and Android platform tools installed, run:

```bash
npm run android:sync
cd apps/mobile && npx cap run android
```

If the CLI does not find the device, check `adb devices` and confirm the phone shows as `device`, not `unauthorized`.

## 4. Phone acceptance checklist

- App installs and launches without a blank screen or crash.
- Dashboard renders at the phone's portrait width and can scroll if needed.
- Clock updates and date formatting are correct.
- English/Spanish selection works and remains selected after closing/reopening the app.
- Select the clock ZIP through the installer, install it, launch it, then close/reopen the app and check persistence.
- Uninstall and reinstall the module.
- Try a malformed ZIP and a module with non-empty permissions; both should be rejected.
- Use Android Studio Logcat to inspect runtime errors if the WebView behaves differently from desktop Chrome.

Do not treat these prototype checks as a security certification. Validate the package format and sandbox on-device before testing untrusted third-party modules.

## 5. Cloudflare Workers Static Assets configuration

The repository root contains `wrangler.jsonc`, which points to the developer portal's output directory: `apps/developer-webui/dist`.

Install Wrangler as a root development dependency so both local commands and Cloudflare Builds use the repository's locked version:

```bash
npm install --save-dev wrangler
```

This updates both `package.json` and `package-lock.json`. Commit both files.

Test the build locally:

```bash
npm run build:webui
npx wrangler deploy --dry-run
```

If `--dry-run` reports that the assets directory is missing, run the build first and confirm `apps/developer-webui/dist/index.html` exists.

### Cloudflare Workers Builds settings

Connect the GitHub repository `thebiggeekwolf/modular-dashboard` to Workers Builds, then set:

- Production branch: `main`
- Root directory: repository root (leave blank if blank means root)
- Build command: `npm run build:webui`
- Deploy command: `npx wrangler deploy`
- Preview command: keep Cloudflare's default initially
- Framework preset: `None`
- Variables/secrets: none required for this static portal

Cloudflare should install dependencies using the root lockfile, run the build command, and then deploy the static assets using the root `wrangler.jsonc`.

Do not configure the Worker to publish `apps/mobile/dist`; that directory is for the mobile app bundle and is not the developer portal.

## 6. Commit and push

After adding the configuration and installing Wrangler:

```bash
git add wrangler.jsonc docs/DEVICE_AND_CLOUDFLARE_TESTING.md package.json package-lock.json
git commit -m "build: configure Android testing and Cloudflare static deployment"
git push
```

If Wrangler's dry run or the Cloudflare build fails, share the complete error output before changing the deployment configuration.
