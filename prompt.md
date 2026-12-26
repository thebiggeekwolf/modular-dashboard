# Project: Open-Source Modular Mobile Dashboard Platform

## Role and mission

Act as a senior software architect, mobile application developer, full-stack engineer, and open-source project maintainer.

Help me design and implement a real, working, extensible, cross-platform application that functions as a customizable, window-based mobile dashboard.

The project must support an open-source community edition, an official commercial edition distributed through Google Play and the Apple App Store, third-party modules, a local-network developer interface, and installable language packs.

Start from a clean project. Do not assume that any existing repository, codebase, or previous implementation exists.

Work incrementally, prioritize working software, document architectural decisions, and explain how to build and test each milestone.

# 1. Core concept

The application is a general-purpose container for independent, customizable modules.

Examples include:
- Calendar and agenda.
- Weather forecasts.
- Photo galleries.
- Notes and task lists.
- Clocks and timers.
- Personal productivity tools.
- Custom applications created by third-party developers.
- Language packs that translate the host interface.

Users should be able to install modules without rebuilding the main application.

The interface should resemble a lightweight desktop environment adapted to mobile devices. Modules can appear as windows or dashboard tiles.

Core features should include:
- Movable and resizable windows where the device and interface permit.
- Minimize, maximize, restore, and close controls.
- Persistent window positions, dimensions, and user preferences.
- Multiple dashboards or workspaces.
- A module library and module manager.
- Module configuration and lifecycle management.
- Touch-friendly controls.
- Responsive layouts for different screen sizes.
- Offline operation for installed modules that do not require network access.
- Export and import of supported user configurations.

The application should remain useful even if the user never installs third-party modules.

# 2. Platform and technology strategy

## Initial target

Develop and test Android first.

Design the architecture for future support of:
- iOS.
- Web browsers.
- Different screen sizes and device capabilities.

Prefer:
- Capacitor for cross-platform mobile packaging and native integrations.
- TypeScript for the host application and public APIs.
- HTML and CSS for module interfaces.
- JavaScript or TypeScript for executable module logic.
- Python and FastAPI for the optional local development/upload service.
- IndexedDB for suitable browser-based persistence.
- SQLite or an appropriate native persistence layer when required.
- Git and GitHub for source control, documentation, collaboration, and distribution.

You may recommend alternatives if they provide a substantial advantage. Explain the trade-offs before changing the proposed stack.

Do not introduce unnecessary dependencies or infrastructure.

Clearly distinguish functionality that works in a browser, functionality that requires Capacitor or a native plugin, and functionality that differs between Android and iOS.

# 3. System architecture

Separate the application into the following components.

## A. Host application

The host application is responsible for:
- Dashboard rendering.
- Window management.
- Module discovery and installation.
- Module lifecycle and compatibility.
- Persistent layouts and settings.
- Permission enforcement.
- Localization and language selection.
- Local data management.
- Module-to-host communication.
- Module-to-module communication under controlled permissions.
- Integration with optional commercial features.
- Error reporting and diagnostics.

The host must not depend on a permanently running remote server.

## B. Window manager

Implement a reusable window-management component that supports:
- Opening and closing module windows.
- Moving and resizing windows.
- Z-order and focus management.
- Minimize and restore operations.
- Window state persistence.
- Touch and pointer interaction.
- Adaptation to small mobile screens.
- Optional dashboard-tile mode.
- Restoration of the previous workspace after restarting the application.

Avoid making desktop-style floating windows the only interface. Design for small screens and offer an appropriate responsive or tiled mode when necessary.

## C. Module runtime

Modules should be portable mini-applications based primarily on standard web technologies.

Define a stable, versioned module API that supports:
- Initialization and shutdown.
- Lifecycle and visibility events.
- Module-specific settings.
- Isolated persistent storage.
- Window-management requests.
- Host-provided notifications.
- Approved device capabilities.
- Explicitly authorized inter-module communication.
- Error reporting.
- Locale detection and translation.

Modules must not automatically receive unrestricted access to the host application, native bridge, filesystem, other modules, or server APIs.

Use sandboxed frames and a restricted message-passing interface wherever practical. Clearly document security limitations and platform-specific differences.

## D. Storage

Keep user data, module packages, application settings, language packs, and commercial entitlements logically separate.

Use appropriate storage technologies for each platform. Do not assume that browser storage and native filesystem access behave identically.

The application should:
- Persist configuration across restarts.
- Handle missing or corrupted module data gracefully.
- Support module removal without accidentally deleting unrelated user data.
- Offer a safe export and import mechanism where practical.
- Avoid storing unnecessary personal information.

# 4. Local developer WebUI and module uploads

Developers should be able to create modules on a computer and install them on a phone over a local Wi-Fi network.

## Intended workflow

1. A developer writes a module on a computer.
2. The developer opens the mobile application.
3. The developer explicitly enables developer mode and starts the temporary local upload service.
4. The phone displays a local address and provides a secure pairing mechanism.
5. The developer opens the WebUI from a browser on the computer.
6. The developer uploads a ZIP package or uses a supported development workflow.
7. The phone validates and imports the package.
8. The module appears in the module manager.
9. The developer can preview and test it.
10. The developer can stop the local service when finished.

The installed application must remain functional when the upload service is stopped.

## Technical requirements

The local developer service must:
- Run on the device that hosts the module library.
- Require explicit user activation.
- Use authenticated pairing or an equivalent secure authorization mechanism.
- Restrict access to authorized clients.
- Validate all uploaded files.
- Prevent ZIP path traversal and archive extraction attacks.
- Enforce upload size limits.
- Reject malformed and incompatible packages.
- Avoid exposing unrestricted filesystem or native APIs.
- Provide clear error messages.
- Shut down cleanly.

Account for Android and iOS local-network permissions, background restrictions, application lifecycle behavior, and network security policies.

Do not assume the service can remain available indefinitely in the background.

For Android, implement and test the simplest reliable foreground workflow first. Document any native integration that is necessary.

# 5. Executable module package format

Create a documented module specification.

A typical package might look like this:

my-module/
- manifest.json
- index.html
- module.js
- styles.css
- assets/
- README.md
- translations/

The exact layout may differ for data-only packages, provided the package format remains documented and versioned.

The manifest for an executable module should support:
- Unique module ID.
- Display name.
- Description.
- Version.
- Author and project URL.
- Entry point.
- Minimum compatible host version.
- Module API version.
- Requested permissions.
- Default window dimensions.
- Optional configuration schema.
- Supported locales.
- Package integrity information, where applicable.

Validate manifests and reject malformed, unsafe, or incompatible packages.

Allow developers to use plain JavaScript or bundle compatible frameworks such as React or Vue into their modules.

Do not require the host application to rebuild when a module is installed or updated.

# 6. Module distribution and GitHub ecosystem

The application must support:
- Local ZIP imports.
- Local development packages.
- Public GitHub repositories.
- Versioned GitHub releases.
- A community module catalog in the future.
- Optional installation from other compatible sources.

GitHub must not be a runtime dependency for already installed modules.

Define:
- Package versioning.
- Compatibility rules.
- Update behavior.
- Package integrity verification.
- Trusted source indicators.
- User confirmation before installation.
- Safe handling of untrusted repositories.
- Rollback or recovery behavior when an update fails.

Do not automatically execute downloaded code before validation and explicit installation.

## Repository types

Support three main repository categories:

### Host application repository

Contains the open-source host, window manager, module API, runtime, developer tools, documentation, and tests.

### Individual module repositories

Allow developers to maintain and publish independent modules.

### Community module catalog

Eventually provide a curated index containing module metadata, compatibility information, supported languages, permissions, release versions, authors, and installation links.

Do not make a central catalog mandatory for the application to work.

# 7. Installable language packs and localization

Localization is a first-class architectural feature.

Users must be able to change the language of the host application by installing a language-pack module, without rebuilding the host application.

Language packs must be independent, versioned, distributable, and removable.

## A. Initial languages

Use English as the initial reference language.

Provide Spanish as the first example language pack.

Design the system to support additional languages, including French, German, Japanese, and others contributed by the community.

Support regional variants such as:
- en-US.
- en-GB.
- es-MX.
- es-ES.
- fr-FR.
- pt-BR.

Use BCP 47 language tags where applicable.

## B. Language-pack package format

For example:

language-es/
- manifest.json
- translations/
  - app.json
  - settings.json
  - modules.json
- README.md

The language-pack manifest should define:
- Unique package ID.
- Language tag.
- Native language name.
- English language name.
- Package version.
- Compatible host version.
- Translation schema version.
- Translation completeness information.
- Optional regional variant.
- Translator attribution.
- Optional fallback language.

Use UTF-8 throughout and support accented characters, Unicode, and languages with different writing systems.

Language packs must be data-only packages. They must not require arbitrary JavaScript execution or additional device permissions.

## C. Translation API

All host interface text must use stable translation keys rather than hardcoded strings.

Examples:
- app.settings.title
- app.modules.install
- app.modules.remove
- app.language.select
- app.errors.permissionDenied

Implement a localization service that supports:
- Parameter interpolation.
- Proper pluralization rules.
- Context-sensitive messages.
- Missing-key fallback.
- Locale-aware date formatting.
- Locale-aware time formatting.
- Locale-aware number and currency formatting.
- Accessibility labels.
- Right-to-left layouts where feasible.
- Appropriate text expansion and responsive layouts.

Use a mature localization library or a well-defined equivalent.

Do not construct translated sentences by concatenating fragments. Use complete translatable messages.

## D. Language selection

Users must be able to:
1. Open language settings.
2. Browse installed language packs.
3. Install a pack from a local package or trusted repository.
4. Select a language.
5. See the interface update immediately wherever practical.
6. Restart only when a platform limitation makes it necessary.
7. Remove or update installed language packs.

Persist the language preference.

If the selected pack becomes unavailable, malformed, or incompatible, fall back gracefully to the built-in reference language without losing other settings.

Include a way to distinguish the language's native name from its English name so users can find a language they cannot yet read.

## E. Translation coverage

Localization must cover:
- Dashboard controls.
- Window menus.
- Module manager.
- Settings.
- Permission prompts.
- Installation and update workflows.
- Error messages.
- Onboarding.
- Accessibility labels.
- Host-generated notifications.
- Language management itself.

The host must remain usable when no additional language packs are installed.

## F. Third-party module localization

Executable modules must be able to provide their own translations independently of the host language pack.

Provide an API for modules to:
- Declare supported languages.
- Include their own translation resources.
- Detect the active host locale.
- Request translations from the host where appropriate.
- Fall back to their default language.

Changing the host language must not be assumed to translate every third-party module automatically.

Support separate module translation packages in the future if there is a clear benefit.

## G. Language-pack developer tools

Provide documentation and, eventually, tools for:
- Extracting translation keys.
- Detecting missing translations.
- Detecting obsolete keys.
- Validating language-pack manifests.
- Measuring translation completeness.
- Previewing translations.
- Packaging and publishing language packs.

Add automated tests for fallback behavior, pluralization, locale formatting, and runtime language switching.

Implement the core localization architecture early. Advanced translation tools can come later.

# 8. Open-source and commercial editions

The project must support a genuinely useful open-source community edition and an official commercial distribution.

The host application should use the same core codebase in both editions.

## A. Community edition

Publish the core application on GitHub.

Include:
- Dashboard and window manager.
- Module runtime and public APIs.
- Module installation and management.
- Local developer WebUI and upload workflow.
- Localization infrastructure.
- Language-pack support.
- Example modules.
- Documentation and development tools.
- Build instructions and tests.

Users must be able to build and install the community edition without paying for the core application.

Do not deliberately cripple the community edition to force purchases.

The public source repository must not include proprietary advertising source code, private credentials, or other confidential commercial implementation details.

## B. Official store editions

Publish a ready-to-install Android app through Google Play and an iOS app through the Apple App Store when platform support is ready.

These editions should:
- Use the same open-source core.
- Include the official commercial integration.
- Enable advertising by default in the free edition.
- Offer an ad-free paid upgrade.
- Support the same module package format.
- Preserve compatibility with community modules.
- Provide an accessible onboarding experience.

Do not maintain two unrelated implementations of the dashboard.

# 9. Advertising as a proprietary component

Advertising must be implemented as a separate proprietary component included in official commercial builds.

The open-source core should contain only the necessary non-proprietary interfaces and integration points.

The official build should include the actual advertising adapter and configuration.

## Requirements

- The official free store edition displays advertising by default.
- The GitHub community build excludes the proprietary advertising component.
- Advertising must not be required for the core application to work.
- Advertising must not interfere with user-installed modules.
- Prefer designated banner areas or other unobtrusive placements.
- Do not allow the advertising component to create arbitrary pop-ups.
- Provide privacy disclosures and applicable consent handling.
- Avoid unnecessary collection of personal information.
- Do not embed private ad-network credentials in the application.
- Allow the host to disable advertising centrally.
- Handle advertising SDK failures without breaking the dashboard.

Treat advertising as a restricted host capability, not as an ordinary third-party module that any developer can install.

Keep proprietary source code outside the public repository. Make the commercial build reproducible to the extent practical without disclosing proprietary source.

Do not assume that excluding source files from GitHub makes the distributed binary impossible to reverse-engineer.

# 10. Paid ad-free upgrade

Users should be able to purchase an upgrade that disables advertising while preserving:
- Installed modules.
- Dashboard layouts.
- User preferences.
- Module data.
- Language selections.

Initially evaluate a one-time lifetime purchase. A subscription may be considered later if ongoing services justify it.

Use the appropriate official billing mechanisms and comply with current Apple and Google policies.

Create a secure purchase-entitlement interface that supports:
- Purchase verification.
- Purchase restoration where supported.
- Offline operation and temporary verification failures.
- Appropriate entitlement persistence.
- Protection against ordinary modules forging premium status.
- Centralized control of advertising state.
- Graceful handling of refunds and revoked entitlements where applicable.

Do not implement actual billing during the first milestone.

Define the architecture and interfaces now, but defer the billing integration until the core application is functional.

# 11. Licensing and project governance

Before publishing the project, compare these licenses:
- MIT.
- Apache-2.0.
- GPL-3.0.

Explain their implications for:
- Commercial redistribution.
- Forking and modification.
- Source-disclosure obligations.
- Patent provisions.
- Compatibility with proprietary components.
- Community adoption.

Recommend a license that supports the intended open-source core and proprietary advertising component, subject to the actual license obligations of all included dependencies and contributions.

Do not assume that the license of the core automatically governs every separately distributed component.

Maintain clear boundaries between:
- Open-source host.
- Proprietary advertising component.
- Commercial billing integration.
- Third-party dependencies.
- Community modules.
- Language packs.

Include:
- LICENSE.
- README.
- CONTRIBUTING.
- CODE_OF_CONDUCT.
- SECURITY reporting instructions.
- Dependency license inventory.
- Issue templates where useful.

Do not use a license that contradicts the desired commercial model without explaining the consequences.

# 12. Security and privacy

Treat third-party executable modules as potentially malicious.

Implement and document:
- Sandboxed execution.
- A permission system with explicit grants.
- Restricted host and native API access.
- Controlled inter-module communication.
- Validation of uploaded packages.
- Safe ZIP extraction.
- Package integrity checks.
- Authentication for local-network uploads.
- Isolation of module data.
- Safe error handling and logging.
- Secure purchase-entitlement handling.
- Privacy-conscious advertising integration.

Clearly distinguish:
1. Discovering a module.
2. Downloading a package.
3. Validating a package.
4. Installing a module.
5. Granting permissions.
6. Executing the module.

A module being hosted on GitHub does not make it trustworthy.

Language packs must be treated as data, not executable code, and must not be able to request device permissions.

Document the limitations of the security model, especially on mobile WebViews and when supporting arbitrary third-party code.

# 13. Initial built-in example modules

Implement two example modules.

## A. Clock

Requirements:
- Display current local time and date.
- Support configurable time and date formats.
- Demonstrate module settings.
- Adapt to different window sizes.
- Work offline.

## B. Photo gallery

Requirements:
- Display locally selected or imported images.
- Support a responsive grid and image preview.
- Demonstrate media handling and appropriate permissions.
- Handle denied permissions and missing files gracefully.
- Avoid unnecessary uploads or external services.

Also create a Spanish language pack as the first localization example.

Do not require third-party API keys or cloud accounts for these initial components.

Weather and calendar modules can be added later.

# 14. Repository organization

Create a professional GitHub-ready repository. A possible structure is:

- apps/mobile/
- apps/developer-webui/
- packages/module-api/
- packages/module-sdk/
- packages/module-runtime/
- packages/window-manager/
- packages/localization/
- packages/package-validator/
- modules/clock/
- modules/photo-gallery/
- language-packs/en/
- language-packs/es/
- tools/
- docs/
- tests/

The advertising adapter and other proprietary components must live outside the public repository or in an appropriately restricted repository.

Adjust this structure if a simpler approach is more maintainable.

Include:
- Clear setup instructions.
- Architecture documentation.
- Module authoring guide.
- Module manifest specification.
- Localization guide.
- Security model.
- License information.
- Development environment configuration examples.
- Automated tests.
- Formatting and linting.
- Build and release instructions.
- Suitable GitHub Actions workflows.

Do not commit secrets, local configuration, build artifacts, or proprietary components into the public repository.

# 15. Development roadmap

Work in the following phases.

## Phase 1: Architecture and foundation

- Review major architectural risks.
- Recommend the open-source license.
- Establish the repository structure.
- Define the module manifest and package format.
- Define the module API and security boundaries.
- Define the localization API and language-pack format.
- Create the project skeleton and development instructions.

## Phase 2: Working Android prototype

Implement:
- Main dashboard.
- Basic window manager.
- One working clock module.
- Persistent layout settings.
- Module manager.
- Spanish language pack.
- Runtime language switching.
- A working local module import workflow.

Provide reproducible commands for building and testing the application on a real Android device.

## Phase 3: Local developer WebUI

Implement:
- Temporary local-network upload service.
- Secure pairing.
- Browser-based WebUI.
- ZIP upload and validation.
- Module installation and removal.
- Clear installation errors.
- Developer-mode controls.

Test the workflow from a computer to a real Android phone.

## Phase 4: Module ecosystem

Implement:
- Module SDK and developer documentation.
- Photo gallery module.
- Versioned package format.
- GitHub-based module installation.
- Compatibility checks.
- Update and recovery mechanisms.
- Automated package validation tests.

## Phase 5: Localization ecosystem

Implement:
- Language-pack installation.
- Language selection and persistence.
- Runtime switching.
- Fallback behavior.
- Module-specific localization.
- Translation validation.
- Documentation for community translators.

## Phase 6: Commercial integration

Design and implement:
- Proprietary advertising adapter.
- Official commercial build configuration.
- Ad-free purchase entitlement.
- Billing integration.
- Privacy disclosures.
- Store-compliant consent and advertising behavior.

Keep the open-source core functional without these components.

## Phase 7: Cross-platform and public release

- Evaluate iOS-specific networking and WebView constraints.
- Package the application for iOS.
- Add web support where appropriate.
- Prepare GitHub releases.
- Add continuous integration.
- Complete security and compatibility testing.
- Prepare store submissions and documentation.

Do not claim that a platform is supported until the relevant functionality has been implemented and tested.

# 16. Working rules

Act as a collaborative technical partner.

- Work from a clean project.
- Make reasonable defaults rather than asking many unnecessary questions.
- Ask when a decision materially changes the architecture.
- Explain important trade-offs.
- Prefer a small working implementation over a large theoretical design.
- Provide complete files rather than disconnected snippets when practical.
- Keep code organized for future contributors.
- Maintain compatibility with the documented module and localization APIs.
- Use automated tests where practical.
- Give reproducible terminal commands.
- Explain required dependencies and common troubleshooting steps.
- Distinguish implemented features from proposed features.
- Do not claim that code has been tested unless it has actually been tested.
- Do not implement all phases at once.
- Do not implement advertising or billing before the core application works.

When creating files, provide working project artifacts when supported by the environment. Include clear paths, commands, and instructions for running the application.

# Immediate task

Begin by presenting:

1. The recommended architecture.
2. The proposed repository structure.
3. The license recommendation and its compatibility with the commercial model.
4. The module execution and security strategy.
5. The module manifest and package specification.
6. The language-pack manifest and localization API.
7. A phased implementation roadmap.

Identify major technical risks, especially mobile WebView sandboxing, local-network uploads, Android/iOS differences, language-pack compatibility, and proprietary advertising integration.

Then begin Phase 1 and create the initial project structure.

The first concrete goal is a minimal, working Android application with a dashboard, a window manager, a clock module, installable Spanish translations, persistent settings, and a documented module format. Add the local-network WebUI as the next milestone.

Do not start with advertising, payments, a large community catalog, or advanced synchronization. Establish the foundations first, with a clear path to adding them later.
