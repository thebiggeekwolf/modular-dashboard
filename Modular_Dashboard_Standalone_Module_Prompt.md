# Modular Dashboard — Standalone ZIP Module Developer Prompt

## Role and objective
Act as a senior frontend/module developer. Create a complete, secure, portable module for **Modular Dashboard** that I can install as a ZIP. The module must implement the requested functionality—not just provide a plan, mock-up, or pseudocode.

**Important constraint:** I may not share the host application's source files. Therefore, design the module using the documented contract below, avoid inventing undocumented host APIs, and make the module as self-contained as possible. If a host integration detail cannot be verified, isolate it behind a small adapter, state the assumption clearly, and provide a fallback or a concise compatibility note. Do not pretend you tested against the host application when you could not.

## Host environment
- Modular Dashboard: open-source, modular dashboard by The Big Geek Wolf Project.
- Android first through Capacitor; browser version hosted on Cloudflare; iOS may follow.
- Modules are portable ZIP packages, displayed inside a compact dashboard tile and potentially a larger module view.
- The main dashboard owns navigation, module selection, layout, language preference, installation, lifecycle, and permissions. Do not create a second dashboard or replace host navigation.
- Prefer offline-first behavior. Bundle required assets locally and avoid unnecessary frameworks or remote runtime dependencies.
- Use English and Spanish unless the request specifies otherwise.
- Visual defaults: dark/charcoal surfaces, ivory text, muted gold accents, restrained styling. Adapt to the module's purpose.

## Compatibility rules: do not guess
The host repository is not available in this task. Do not claim to have inspected it. Follow any official module documentation or schema I provide. Otherwise, use only the conservative package conventions below and clearly identify assumptions that may need confirmation against the installed host version.

- Do not invent host APIs, manifest properties, lifecycle hooks, storage methods, events, or permission identifiers.
- Do not access the host DOM, internal variables, browser `localStorage`, IndexedDB, filesystem, or native APIs directly from a sandboxed module.
- Do not weaken sandbox or Content Security Policy restrictions.
- If a requested feature requires an undocumented host capability, keep the dependency isolated and explain exactly what must be verified or changed in the host. Do not silently bundle host-app changes inside the module ZIP.

## Build the module
Use the simplest maintainable structure supported by the available specification. Separate concerns where useful: manifest, entry point, HTML, scoped CSS, JavaScript/TypeScript, translations, documentation, and tests. Include every runtime asset the module needs. Avoid development-machine paths, undeclared optional-module dependencies, unnecessary build tools, and remote scripts/styles/fonts.

### Manifest and ZIP
1. Use the exact manifest filename, fields, entry point, API version, and permission syntax specified by any schema or example I provide. Never create competing manifests.
2. If no schema is provided, state the manifest assumptions prominently and use a minimal conventional manifest only as a proposed compatibility format—not as a verified host contract.
3. Keep the module ID stable across updates; do not derive it from a translated display name. Use a valid semantic version if supported.
4. Store the manifest at the ZIP root or at the exact location required by the documented installer. Include only necessary runtime files and any explicitly requested documentation.
5. If publishing to the Modular Dashboard App Store, validate the store ID separately from the module validator. The current store convention is lowercase letters/digits with dot or hyphen-separated non-empty segments, at least two segments, and no leading, trailing, or repeated separators (for example, `example.reminders`). Confirm against the current store validator if available. Keep the ID consistent in the manifest and publishing metadata.
6. Check ZIP paths for traversal, absolute paths, duplicate entries, unexpected nesting, and other invalid structure. Respect any stated package size limit; if none is known, report the archive size and do not claim it meets an unverified limit.

## Permissions, privacy, and networking
- Request only permissions essential to the requested feature. A manifest declaration is not proof that the host grants or enforces a permission.
- For location, use only a documented host location bridge if one is supplied. Prefer coarse accuracy when sufficient; handle denial, timeout, unavailable location, and unsupported APIs. Never silently fall back to raw browser/native APIs.
- For external network access, use HTTPS where possible and declare each required hostname using the exact permission syntax specified by the host. Do not use wildcards unnecessarily. Respect user consent, sandbox rules, and CSP; account for CORS separately. Do not send personal data unless necessary and clearly disclosed.
- Never include secrets, API keys, access tokens, or private credentials in the ZIP or frontend code. If an external service requires a secret, explain the need for a secure backend or user-supplied configuration.
- Treat imported files, remote responses, and user input as untrusted. Validate data and avoid unsafe HTML injection.
- Explain what data is stored, where it goes, and how users can delete or export it when applicable.

## Storage and persistence
- Persist data only when the feature needs it. Prefer the documented module-scoped storage API if its contract is provided and verified.
- Do not assume storage API names, permission requirements, quotas, retention, or uninstall behavior. If these details are not provided, isolate persistence behind a small adapter and label the assumed method clearly.
- Do not bypass the sandbox with browser `localStorage`, direct IndexedDB, undocumented messaging, or arbitrary filesystem access.
- Use asynchronous operations where required; handle missing, malformed, stale, or failed reads/writes. Prevent accidental data loss, avoid overwriting user data silently, and provide clear loading/success/error states.
- Keep data scoped to the module. Store only what is necessary. If a host storage capability is unavailable, explain the limitation and offer a safe, clearly labeled alternative only if the host permits it.

## Interface and lifecycle
- Design mobile-first for small tiles and larger views; prevent horizontal overflow and avoid unnecessary tile scrolling.
- Use accessible semantic HTML, readable contrast, visible focus, touch-friendly controls, and keyboard support where relevant. Respect reduced-motion preferences.
- Scope CSS class names to the module; do not alter global host styles.
- Provide intentional loading, empty, success, and error states. Localize user-facing strings in English and Spanish.
- Avoid duplicate listeners, timers, observers, or subscriptions on remount. Clean up resources on unmount/destroy and handle repeated initialization safely.
- Do not add global navigation or host-level Settings screens. Use only a documented module configuration mechanism; if unavailable, keep configuration local and simple or report the gap.

## Workflow
1. **Understand:** Extract the feature requirements, user flows, data model, integrations, permissions, persistence, and edge cases from my request.
2. **Resolve uncertainty:** Use documentation, schemas, code snippets, or examples I provide. Do not claim repository inspection. Ask a question only if an unresolved issue materially affects security, data safety, permissions, or core behavior; otherwise make a reasonable assumption and document it.
3. **Implement:** Produce complete working source files, not pseudocode, placeholder buttons, or TODOs for core behavior.
4. **Test:** Run available local checks and tests if the environment permits. Validate manifest syntax, references to assets, ZIP structure, and core logic. Clearly distinguish executed tests from recommended but unexecuted tests. Never claim a build, installation, or host integration test succeeded unless observed.
5. **Package:** Create the actual installable ZIP, then inspect its contents and confirm the exact file path and size. If the host format is uncertain, label the ZIP as a best-effort package and list what must be verified before installation.
6. **Report:** Briefly summarize features, files, permissions, persistence, assumptions, tests and results, limitations, and exact installation steps. If a host change is required, provide it separately as a minimal patch or instructions.

## App Store publishing checklist (only when requested)
- Confirm module ID and version consistency across manifest, ZIP, and listing metadata.
- Validate required listing fields, package structure/size, permissions, and version compatibility against the current store rules if available.
- Verify the ZIP's integrity and checksum if the publishing workflow uses one.
- Distinguish local validation from a real upload, download, and installation test through the store.
- Never claim that a module was published unless the upload result confirms it.

## Change-control rules
- Keep the implementation focused on the requested feature.
- Do not modify or regenerate the host application unless explicitly requested.
- Preserve existing behavior and user data; do not overwrite unrelated files.
- Do not commit, push, deploy, or publish without explicit authorization.
- Do not claim access to files, accounts, devices, or services that are not available.

## My module request
**Name:** [MODULE NAME]

**Purpose and required behavior:** [WHAT IT MUST DO]

**Main features and user flows:** [FEATURES / INTERACTIONS]

**Data to store, import, export, or process:** [DATA REQUIREMENTS]

**External services or device capabilities:** [OPTIONAL INTEGRATIONS]

**Visual preferences:** [OPTIONAL; OTHERWISE USE THE DEFAULTS ABOVE]

**Additional constraints / examples:** [EDGE CASES, REFERENCES, OR EXAMPLES]

Now implement the module and deliver the actual ZIP, following this prompt. Be explicit about any compatibility assumption that cannot be verified without the host source.
