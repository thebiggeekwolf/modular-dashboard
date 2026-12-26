import "./style.css";
import { defaultLocale, normalizeLocale, translate, type Locale } from "@moddash/localization";
import {
  initModuleInstaller,
  listInstalledModuleSummaries,
  mountInstalledModule,
  type DashboardModuleSummary
} from "./module-installer";

const LANGUAGE_KEY = "moddash-language";
const SELECTED_KEY = "moddash-selected-modules";
const LAYOUT_KEY = "moddash-dashboard-layout";
const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root element");

type Layout = "focus" | "split" | "grid";
const layoutCapacity: Record<Layout, number> = { focus: 1, split: 2, grid: 4 };
const layoutLabels: Record<Locale, Record<Layout, string>> = {
  en: { focus: "Focus · 1 module", split: "Split · 2 modules", grid: "Grid · 4 modules" },
  es: { focus: "Enfoque · 1 módulo", split: "Dividido · 2 módulos", grid: "Cuadrícula · 4 módulos" }
};

function loadLocale(): Locale {
  try {
    const saved = localStorage.getItem(LANGUAGE_KEY);
    if (saved) return normalizeLocale(saved);
  } catch { /* Fall back to browser language. */ }
  return normalizeLocale(navigator.language) || defaultLocale;
}
function loadLayout(): Layout {
  try {
    const saved = localStorage.getItem(LAYOUT_KEY);
    if (saved === "focus" || saved === "split" || saved === "grid") return saved;
  } catch { /* Use default layout. */ }
  return "focus";
}
function loadSelected(): string[] {
  try {
    const saved = localStorage.getItem(SELECTED_KEY);
    if (saved) {
      const parsed: unknown = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.every((item) => typeof item === "string")) return [...new Set(parsed)];
    }
  } catch { /* Use default selection. */ }
  return ["builtin.clock"];
}
let locale: Locale = loadLocale();
let layout: Layout = loadLayout();
let selectedModules = loadSelected();
let availableModules: DashboardModuleSummary[] = [];

const copy = {
  en: {
    dashboard: "Dashboard", settings: "Settings", back: "Back to dashboard",
    selected: "Selected modules", noModules: "No modules selected",
    empty: "Open Settings to choose the modules for your workspace.",
    clock: "Clock", clockDescription: "Local time and date",
    settingsTitle: "Workspace settings", settingsIntro: "Choose what appears on your dashboard. The dashboard itself stays within one screen.",
    language: "Language", layout: "Dashboard layout", modules: "Modules to display",
    modulesHint: "Choose up to four modules. The layout determines how many can be visible at once.",
    visibleLimit: "This layout shows up to {count} modules. Additional selected modules remain selected but are not shown until you choose a larger layout.",
    install: "Install a module", footer: "Offline-first · Open source · Built for modules",
    loading: "Loading modules…", unavailable: "This module is no longer installed.",
    moduleCount: "{count} selected", noInstalled: "No additional modules installed yet. Install a ZIP package below.",
    openSettings: "Open settings", workspace: "Your workspace"
  },
  es: {
    dashboard: "Panel", settings: "Ajustes", back: "Volver al panel",
    selected: "Módulos seleccionados", noModules: "No hay módulos seleccionados",
    empty: "Abre Ajustes para elegir los módulos de tu espacio de trabajo.",
    clock: "Reloj", clockDescription: "Hora y fecha locales",
    settingsTitle: "Ajustes del espacio", settingsIntro: "Elige qué aparece en el panel. El panel permanece dentro de una sola pantalla.",
    language: "Idioma", layout: "Distribución del panel", modules: "Módulos visibles",
    modulesHint: "Elige hasta cuatro módulos. La distribución determina cuántos pueden verse a la vez.",
    visibleLimit: "Esta distribución muestra hasta {count} módulos. Los demás permanecen seleccionados, pero no aparecen hasta que elijas una distribución mayor.",
    install: "Instalar un módulo", footer: "Primero sin conexión · Código abierto · Diseñado para módulos",
    loading: "Cargando módulos…", unavailable: "Este módulo ya no está instalado.",
    moduleCount: "{count} seleccionados", noInstalled: "Aún no hay otros módulos instalados. Instala un paquete ZIP abajo.",
    openSettings: "Abrir ajustes", workspace: "Tu espacio"
  }
} as const;

function t(key: keyof typeof copy.en, values: Record<string, string | number> = {}): string {
  const template = copy[locale][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (_match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : `{${name}}`
  );
}
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  }[char] ?? char));
}
function persistSelection(): void {
  try { localStorage.setItem(SELECTED_KEY, JSON.stringify(selectedModules)); } catch { /* Session-only fallback. */ }
}
function isSettingsRoute(): boolean {
  return window.location.hash === "#settings";
}
function goToSettings(): void {
  window.location.hash = "settings";
}
function goToDashboard(): void {
  if (window.location.hash) history.replaceState(null, "", `${location.pathname}${location.search}`);
  render();
}
function getAvailableIds(): string[] {
  return ["builtin.clock", ...availableModules.map((module) => module.id)];
}
async function refreshAvailableModules(): Promise<void> {
  try { availableModules = await listInstalledModuleSummaries(); }
  catch { availableModules = []; }
  const validIds = new Set(["builtin.clock", ...availableModules.map((module) => module.id)]);
  const cleaned = selectedModules.filter((id) => validIds.has(id));
  if (cleaned.length !== selectedModules.length) {
    selectedModules = cleaned;
    persistSelection();
  }
}
function render(): void {
  if (isSettingsRoute()) renderSettings();
  else renderDashboard();
}
function renderDashboard(): void {
  const capacity = layoutCapacity[layout];
  const visibleIds = selectedModules.filter((id) => getAvailableIds().includes(id)).slice(0, capacity);
  const moduleMap = new Map(availableModules.map((module) => [module.id, module]));
  app!.innerHTML = `
    <main class="app-screen dashboard-screen">
      <header class="app-topbar">
        <a class="brand" href="#" aria-label="${escapeHtml(translate("app.name", locale))} home">
          <span class="brand-mark" aria-hidden="true">M</span>
          <span class="brand-copy"><span class="brand-name">${escapeHtml(translate("app.name", locale))}</span><span class="brand-tagline">${escapeHtml(t("workspace"))}</span></span>
        </a>
        <button class="settings-button" id="open-settings" type="button" aria-label="${escapeHtml(t("openSettings"))}">
          <span aria-hidden="true">⚙</span><span>${escapeHtml(t("settings"))}</span>
        </button>
      </header>
      <section class="dashboard-stage" aria-label="${escapeHtml(t("dashboard"))}">
        ${visibleIds.length ? `<div class="module-grid layout-${layout}">${visibleIds.map((id, index) => {
          if (id === "builtin.clock") {
            return `<article class="module-tile clock-tile" data-module-id="builtin.clock">
              <div class="tile-heading"><span class="tile-index">${String(index + 1).padStart(2, "0")}</span><div><h1>${escapeHtml(t("clock"))}</h1><p>${escapeHtml(t("clockDescription"))}</p></div><span class="tile-symbol" aria-hidden="true">◷</span></div>
              <iframe class="clock-module-frame" src="/modules/clock/index.html?lang=${locale}" title="${escapeHtml(t("clock"))}" sandbox="allow-scripts" loading="eager" referrerpolicy="no-referrer"></iframe>
            </article>`;
          }
          const module = moduleMap.get(id);
          if (!module) return "";
          return `<article class="module-tile installed-tile" data-module-id="${escapeHtml(id)}">
            <div class="tile-heading"><span class="tile-index">${String(index + 1).padStart(2, "0")}</span><div><h2>${escapeHtml(module.name)}</h2><p>${escapeHtml(module.description)}</p></div><span class="tile-symbol" aria-hidden="true">◈</span></div>
            <div class="dashboard-module-mount" data-mount-module="${escapeHtml(id)}"><p class="module-loading">${escapeHtml(t("loading"))}</p></div>
          </article>`;
        }).join("")}</div>` : `<div class="dashboard-empty"><span class="empty-symbol" aria-hidden="true">◫</span><h1>${escapeHtml(t("noModules"))}</h1><p>${escapeHtml(t("empty"))}</p><button class="primary-button" id="empty-open-settings" type="button">${escapeHtml(t("openSettings"))}</button></div>`}
      </section>
      <footer class="dashboard-footer"><span>${escapeHtml(t("footer"))}</span><span>v0.1.0</span></footer>
    </main>`;
  document.querySelector("#open-settings")?.addEventListener("click", goToSettings);
  document.querySelector("#empty-open-settings")?.addEventListener("click", goToSettings);
  for (const mount of app!.querySelectorAll<HTMLElement>("[data-mount-module]")) {
    const id = mount.dataset.mountModule;
    if (id) void mountInstalledModule(id, locale, mount).catch(() => {
      mount.textContent = t("unavailable");
    });
  }
}
function renderSettings(): void {
  app!.innerHTML = `
    <main class="app-screen settings-screen">
      <header class="app-topbar settings-topbar">
        <button class="back-button" id="back-dashboard" type="button"><span aria-hidden="true">←</span>${escapeHtml(t("back"))}</button>
        <span class="settings-page-label">${escapeHtml(t("settings"))}</span>
      </header>
      <section class="settings-content">
        <div class="settings-intro"><p class="eyebrow">WORKSPACE / CONFIGURATION</p><h1>${escapeHtml(t("settingsTitle"))}</h1><p>${escapeHtml(t("settingsIntro"))}</p></div>
        <section class="settings-panel" aria-labelledby="language-heading">
          <div class="settings-section-heading"><div><h2 id="language-heading">${escapeHtml(t("language"))}</h2><p>${locale === "es" ? "Elige el idioma de la interfaz." : "Choose the interface language."}</p></div></div>
          <select id="language-select" class="settings-select" aria-label="${escapeHtml(t("language"))}">
            <option value="en" ${locale === "en" ? "selected" : ""}>English</option>
            <option value="es" ${locale === "es" ? "selected" : ""}>Español</option>
          </select>
        </section>
        <section class="settings-panel" aria-labelledby="layout-heading">
          <div class="settings-section-heading"><div><h2 id="layout-heading">${escapeHtml(t("layout"))}</h2><p>${locale === "es" ? "Todos los módulos visibles se ajustan a la pantalla, sin desplazamiento en el panel." : "Visible modules fit the screen without scrolling on the dashboard."}</p></div></div>
          <select id="layout-select" class="settings-select" aria-label="${escapeHtml(t("layout"))}">
            ${(["focus", "split", "grid"] as Layout[]).map((option) => `<option value="${option}" ${layout === option ? "selected" : ""}>${escapeHtml(layoutLabels[locale][option])}</option>`).join("")}
          </select>
        </section>
        <section class="settings-panel" aria-labelledby="modules-heading">
          <div class="settings-section-heading"><div><h2 id="modules-heading">${escapeHtml(t("modules"))}</h2><p>${escapeHtml(t("modulesHint"))}</p></div><span id="selected-count" class="settings-count">${escapeHtml(t("moduleCount", { count: selectedModules.length }))}</span></div>
          <p class="settings-note">${escapeHtml(t("visibleLimit", { count: layoutCapacity[layout] }))}</p>
          <div id="module-choices" class="module-choices"><p class="module-loading">${escapeHtml(t("loading"))}</p></div>
        </section>
        <section class="settings-panel installer-panel" aria-labelledby="installer-heading">
          <div class="settings-section-heading"><div><h2 id="installer-heading">${escapeHtml(t("install"))}</h2><p>${locale === "es" ? "Importa paquetes ZIP de módulos validados." : "Import validated module ZIP packages."}</p></div></div>
          <div id="module-installer" class="module-manager"></div>
        </section>
      </section>
      <footer class="settings-footer">${escapeHtml(t("footer"))}</footer>
    </main>`;
  document.querySelector("#back-dashboard")?.addEventListener("click", goToDashboard);
  document.querySelector<HTMLSelectElement>("#language-select")?.addEventListener("change", (event) => {
    locale = normalizeLocale((event.currentTarget as HTMLSelectElement).value);
    try { localStorage.setItem(LANGUAGE_KEY, locale); } catch { /* Session-only fallback. */ }
    renderSettings();
  });
  document.querySelector<HTMLSelectElement>("#layout-select")?.addEventListener("change", (event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (value === "focus" || value === "split" || value === "grid") layout = value;
    try { localStorage.setItem(LAYOUT_KEY, layout); } catch { /* Session-only fallback. */ }
    renderSettings();
  });
  void renderModuleChoices();
  void initModuleInstaller(locale);
}
async function renderModuleChoices(): Promise<void> {
  await refreshAvailableModules();
  const root = document.querySelector<HTMLDivElement>("#module-choices");
  if (!root) return;
  const items = [
    { id: "builtin.clock", name: t("clock"), description: t("clockDescription") },
    ...availableModules.map((module) => ({ id: module.id, name: module.name, description: module.description }))
  ];
  root.replaceChildren();
  if (!items.length) {
    root.innerHTML = `<p class="module-empty-state">${escapeHtml(t("noInstalled"))}</p>`;
    return;
  }
  for (const item of items) {
    const label = document.createElement("label");
    label.className = "module-choice";
    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = selectedModules.includes(item.id);
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) {
        if (selectedModules.length >= 4 && !selectedModules.includes(item.id)) {
          checkbox.checked = false;
          window.alert(locale === "es" ? "Puedes seleccionar hasta cuatro módulos." : "You can select up to four modules.");
          return;
        }
        if (!selectedModules.includes(item.id)) selectedModules.push(item.id);
      } else {
        selectedModules = selectedModules.filter((id) => id !== item.id);
      }
      persistSelection();
      const count = document.querySelector("#selected-count");
      if (count) count.textContent = t("moduleCount", { count: selectedModules.length });
    });
    const text = document.createElement("span");
    text.className = "module-choice-copy";
    const name = document.createElement("strong");
    name.textContent = item.name;
    const description = document.createElement("small");
    description.textContent = item.description;
    text.append(name, description);
    label.append(checkbox, text);
    root.append(label);
  }
  if (availableModules.length === 0) {
    const note = document.createElement("p");
    note.className = "settings-note";
    note.textContent = t("noInstalled");
    root.append(note);
  }
}
window.addEventListener("hashchange", render);
window.addEventListener("moddash:modules-changed", () => {
  if (isSettingsRoute()) void renderModuleChoices();
});
render();
