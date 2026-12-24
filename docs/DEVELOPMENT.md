# Development setup

## 1. Install prerequisites on Linux

Use your distribution's package manager to install Git and a current Node.js release. Node.js 22 LTS is recommended; the repository requires Node.js 20.19 or newer.

Verify:

```bash
node --version
npm --version
git --version
```

## 2. Create the GitHub repository

Create a **public, empty** repository named `modular-dashboard` on GitHub. Do not initialize it with a README, license or `.gitignore`, because those files are already present locally.

From the project directory, install dependencies first so the lockfile is included in the initial commit:

```bash
npm install
npm run typecheck
npm run build
```

Then initialize and push the repository:

```bash
git init
git add .
git commit -m "chore: initialize modular dashboard workspace"
git branch -M main
git remote add origin https://github.com/YOUR-ACCOUNT/modular-dashboard.git
git push -u origin main
```

Replace `YOUR-ACCOUNT` with your GitHub username or organization. Commit `package-lock.json`; CI and Cloudflare use it for repeatable installs.

## 4. Typecheck and build

```bash
npm run typecheck
npm run build
```

## 5. Android (later in the setup)

The Capacitor configuration is prepared, but the Android native project is intentionally not generated or committed in the initial scaffold. After the web build is working, install Android Studio and the Android SDK, then run:

```bash
npm run android:add
npm run android:sync
npm run android:open
```

Follow the official Capacitor Android requirements before running these commands: https://capacitorjs.com/docs/android

## 6. Cloudflare Pages

Deploy only the static developer portal initially. See the root README for build settings. The phone app itself should not depend on the portal being online.
