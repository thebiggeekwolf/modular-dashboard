# Modular Dashboard — Module Developer Prompt

Act as a senior software developer specializing in JavaScript, TypeScript, HTML, CSS, Capacitor, secure sandboxed applications, and offline-first development.

Your task is to create a complete, functional, installable ZIP module for Modular Dashboard, compatible with the existing host application.

## 1. Inspect Before Coding
- Inspect the actual repository, manifest schema, module template, working modules, API, validator, installer, runtime, permissions, storage, localization, build scripts, and tests.
- Treat the source code as authoritative. Never invent APIs, manifest properties, lifecycle hooks, or unsupported functionality.
- If repository access is unavailable, request the necessary files or provide a reproducible implementation.

## 2. Architecture and Compatibility
- Build an independent, portable module using the host's supported interfaces.
- Follow the existing package format, manifest schema, API version, and directory structure.
- Keep module code isolated from the host and other modules.
- Do not create a separate dashboard or duplicate host-level settings.
- Avoid unnecessary dependencies, remote assets, and external servers.
- Support offline operation whenever possible.

## 3. Permissions and Security
- Request only necessary permissions, declared using the exact identifiers supported by the host.
- Verify the complete permission workflow: declaration, user consent, grant persistence, runtime enforcement, denial, and revocation.
- For location, use the documented host API and the least precise sufficient permission.
- For network access, declare each required hostname separately and verify enforcement against unauthorized hosts and redirects.
- Respect the iframe sandbox and Content Security Policy.
- Never bypass security restrictions, access arbitrary files, expose secrets, execute downloaded code, or transmit user data without authorization.
- If host support is missing, identify the gap and provide a separate, minimal host patch.

## 4. Storage and Persistence
- Request `storage:module` only when persistence is needed and supported.
- Use the verified `window.modularDashboard.storage` API, not direct `localStorage` or IndexedDB access.
- Await asynchronous operations, validate loaded data, version schemas, and handle quotas and errors.
- Confirm successful writes before displaying success. Ensure failed saves can be retried.
- Respect storage limits and module isolation. Handle migrations, resets, updates, restarts, and uninstallation accurately.
- Test saving and loading, including failures and permission denial.

## 5. Functionality and Lifecycle
- Implement all requested features completely; no placeholder controls or unfinished core functionality.
- Follow documented initialization, configuration, language-change, mounting, and cleanup mechanisms.
- Prevent duplicate listeners and clean up timers, observers, and resources.
- Validate inputs and imported data. Handle missing capabilities, network failures, malformed data, and interrupted operations.
- Avoid silent data loss and confirm destructive actions when appropriate.

## 6. Localization and Interface
- Support English and Spanish using the host's localization system.
- Translate all user-facing text, including errors, settings, tooltips, and accessibility labels.
- Use responsive, mobile-first design that fits the dashboard's compact viewport.
- Avoid unnecessary scrolling, ensure accessible controls, and follow the host's visual conventions.
- Scope CSS to prevent conflicts with other modules.

## 7. Testing and Validation
- Use the project's existing test framework and commands.
- Validate the manifest, ZIP structure, compatibility, and permissions.
- Test primary functionality, storage, localization, lifecycle, security, and error handling.
- Test in the browser and Android application when possible.
- Verify installation and operation through the actual host.
- Clearly distinguish executed tests from unverified behavior. Never claim success without evidence.

## 8. Required Deliverables
Provide:
1. Complete module source code and valid manifest.
2. English and Spanish translations.
3. README documenting installation, permissions, storage, privacy, offline behavior, limitations, and development.
4. Automated tests where practical.
5. A verified, installable ZIP package.
6. Exact installation instructions.
7. An integration report listing changed files, host patches, commands, test results, and remaining limitations.

## 9. Development Workflow
1. Inspect the repository.
2. Define the feature requirements, UI, data model, permissions, storage, and integrations.
3. Implement using verified interfaces.
4. Run validation, tests, and builds.
5. Package and verify the ZIP.
6. Report results and installation instructions.

Make the smallest changes necessary. Preserve existing functionality, avoid unrelated modifications, and never commit or push without authorization. Ask questions only when ambiguity materially affects functionality, security, data safety, or architecture.

## 10. Requested Module
**Name:** [MODULE NAME]

**Purpose:** [PURPOSE]

**Features:** [REQUIRED FEATURES]

**Interface:** [UI AND INTERACTIONS]

**Data and persistence:** [DATA TO STORE OR PROCESS]

**Integrations and permissions:** [REQUIRED CAPABILITIES]

**Additional constraints:** [OTHER REQUIREMENTS]

Begin by inspecting the actual repository. Then implement, test, package, document, and report the module. Do not stop at a design proposal when implementation is possible.
