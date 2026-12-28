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
const ICON_KEY = "moddash-dashboard-icon";
const BACKGROUND_KEY = "moddash-dashboard-background";
const FONT_KEY = "moddash-dashboard-font";
const SHOW_MODULE_NAMES_KEY = "moddash-show-module-names";
const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root element");

type Layout = "focus" | "split" | "split-vertical" | "triple" | "grid" | "six" | "eight";
type DashboardFont = "system" | "serif" | "mono" | "rounded";
const MAX_SELECTED_MODULES = 8;
const layoutCapacity: Record<Layout, number> = {
  focus: 1, split: 2, "split-vertical": 2, triple: 3, grid: 4, six: 6, eight: 8
};
const layoutLabels: Record<Locale, Record<Layout, string>> = {
  en: {
    focus: "Focus · 1 module", split: "Split horizontal · 2 modules",
    "split-vertical": "Split vertical · 2 modules", triple: "Three columns · 3 modules",
    grid: "Grid · 4 modules", six: "Grid · 6 modules", eight: "Compact grid · 8 modules"
  },
  es: {
    focus: "Enfoque · 1 módulo", split: "División horizontal · 2 módulos",
    "split-vertical": "División vertical · 2 módulos", triple: "Tres columnas · 3 módulos",
    grid: "Cuadrícula · 4 módulos", six: "Cuadrícula · 6 módulos", eight: "Cuadrícula compacta · 8 módulos"
  }
};
const dashboardIcons: Record<string, string> = {
  monogram: "M", grid: "▦", diamond: "◇", star: "✦", sun: "☼", moon: "☾", bolt: "ϟ", wolf: "🐺"
};
const dashboardFonts: Record<DashboardFont, string> = {
  system: 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
  serif: 'Georgia, "Times New Roman", serif',
  mono: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  rounded: 'ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif'
};
const backgroundPresets = ["#151513", "#101827", "#18221c", "#24151b", "#20202a", "#f2efe8"];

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
    if (saved && Object.prototype.hasOwnProperty.call(layoutCapacity, saved)) return saved as Layout;
  } catch { /* Use default layout. */ }
  return "focus";
}
function loadDashboardIcon(): string {
  try {
    const saved = localStorage.getItem(ICON_KEY);
    if (saved && Object.prototype.hasOwnProperty.call(dashboardIcons, saved)) return saved;
  } catch { /* Use default icon. */ }
  return "monogram";
}
function loadBackground(): string {
  try {
    const saved = localStorage.getItem(BACKGROUND_KEY);
    if (saved && /^#[0-9a-fA-F]{6}$/.test(saved)) return saved;
  } catch { /* Use default background. */ }
  return "#151513";
}
function loadDashboardFont(): DashboardFont {
  try {
    const saved = localStorage.getItem(FONT_KEY);
    if (saved === "system" || saved === "serif" || saved === "mono" || saved === "rounded") return saved;
  } catch { /* Use default font. */ }
  return "system";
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
let dashboardIcon = loadDashboardIcon();
let dashboardBackground = loadBackground();
let dashboardFont = loadDashboardFont();
function loadShowModuleNames(): boolean {
  try {
    const saved = localStorage.getItem(SHOW_MODULE_NAMES_KEY);
    if (saved === "true") return true;
    if (saved === "false") return false;
  } catch { /* Default to showing names. */ }
  return true;
}
let showModuleNames = loadShowModuleNames();
let availableModules: DashboardModuleSummary[] = [];

const copy = {
  en: {
    dashboard: "Dashboard", settings: "Settings", back: "Back to dashboard",
    selected: "Selected modules", noModules: "No modules selected",
    empty: "Open Settings to choose the modules for your workspace.",
    clock: "Clock", clockDescription: "Local time and date",
    settingsTitle: "Workspace settings", settingsIntro: "Choose what appears on your dashboard. The dashboard itself stays within one screen.",
    language: "Language", layout: "Dashboard layout", modules: "Modules to display",
    modulesHint: "Choose up to eight modules. The layout determines how many can be visible at once.",
    visibleLimit: "This layout displays up to {count} modules. Other selected modules remain saved but are hidden until you choose a larger layout.",
    appearance: "Appearance", appearanceHint: "Customize the dashboard without changing the modules themselves.",
    showModuleNames: "Show module names", showModuleNamesHint: "Turn this off to use the full tile for module contents.",
    icon: "Dashboard icon", background: "Background color", font: "Font",
    fontSystem: "System", fontSerif: "Serif", fontMono: "Monospace", fontRounded: "Rounded",
    layoutLimit: "You can select up to {count} modules.",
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
    modulesHint: "Elige hasta ocho módulos. La distribución determina cuántos pueden verse a la vez.",
    visibleLimit: "Esta distribución muestra hasta {count} módulos. Los demás permanecen guardados, pero ocultos hasta que elijas una distribución mayor.",
    appearance: "Apariencia", appearanceHint: "Personaliza el panel sin modificar los módulos.",
    showModuleNames: "Mostrar nombres de módulos", showModuleNamesHint: "Desactívalo para usar todo el espacio de cada panel para el contenido.",
    icon: "Icono del panel", background: "Color de fondo", font: "Tipografía",
    fontSystem: "Sistema", fontSerif: "Serif", fontMono: "Monoespaciada", fontRounded: "Redondeada",
    layoutLimit: "Puedes seleccionar hasta {count} módulos.",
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
function persistAppearance(): void {
  try {
    localStorage.setItem(ICON_KEY, dashboardIcon);
    localStorage.setItem(BACKGROUND_KEY, dashboardBackground);
    localStorage.setItem(FONT_KEY, dashboardFont);
  } catch { /* Keep the current appearance for this session. */ }
}
function applyAppearance(): void {
  const hex = dashboardBackground.slice(1);
  const red = Number.parseInt(hex.slice(0, 2), 16);
  const green = Number.parseInt(hex.slice(2, 4), 16);
  const blue = Number.parseInt(hex.slice(4, 6), 16);
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  document.documentElement.style.setProperty("--dashboard-background", dashboardBackground);
  document.documentElement.style.setProperty("--dashboard-foreground", luminance > 0.58 ? "#171610" : "#f0ede4");
  document.documentElement.style.setProperty("--dashboard-font", dashboardFonts[dashboardFont]);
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
  applyAppearance();
  if (isSettingsRoute()) renderSettings();
  else renderDashboard();
}
function renderDashboard(): void {
  applyAppearance();
  const capacity = layoutCapacity[layout];
  const visibleIds = selectedModules.filter((id) => getAvailableIds().includes(id)).slice(0, capacity);
  const moduleMap = new Map(availableModules.map((module) => [module.id, module]));
  app!.innerHTML = `
    <main class="app-screen dashboard-screen${showModuleNames ? "" : " module-names-hidden"}">
      <header class="app-topbar">
        <a class="brand" href="#" aria-label="${escapeHtml(translate("app.name", locale))} home">
          <span class="brand-mark" aria-hidden="true">${escapeHtml(dashboardIcons[dashboardIcon])}</span>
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
        <section class="settings-panel" aria-labelledby="appearance-heading">
          <div class="settings-section-heading"><div><h2 id="appearance-heading">${escapeHtml(t("appearance"))}</h2><p>${escapeHtml(t("appearanceHint"))}</p></div></div>
          <div class="appearance-controls">
            <label class="setting-field module-name-setting">
              <span>${escapeHtml(t("showModuleNames"))}</span>
              <span class="setting-toggle-row">
                <input id="show-module-names-toggle" type="checkbox" ${showModuleNames ? "checked" : ""} />
                <small>${escapeHtml(t("showModuleNamesHint"))}</small>
              </span>
            </label>
            <label class="setting-field"><span>${escapeHtml(t("icon"))}</span>
              <select id="dashboard-icon-select" class="settings-select" aria-label="${escapeHtml(t("icon"))}">
                ${Object.entries(dashboardIcons).map(([key, value]) => `<option value="${key}" ${dashboardIcon === key ? "selected" : ""}>${escapeHtml(value)} · ${escapeHtml(({monogram: "M", grid: "Grid", diamond: "Diamond", star: "Star", sun: "Sun", moon: "Moon", bolt: "Bolt", wolf: "Wolf"} as Record<string, string>)[key])}</option>`).join("")}
              </select>
            </label>
            <div class="setting-field"><span>${escapeHtml(t("background"))}</span>
              <div class="color-control"><input id="dashboard-background-input" type="color" value="${escapeHtml(dashboardBackground)}" aria-label="${escapeHtml(t("background"))}" /><code id="dashboard-background-value">${escapeHtml(dashboardBackground.toUpperCase())}</code></div>
              <div class="color-presets">${backgroundPresets.map((color) => `<button type="button" class="color-swatch${dashboardBackground.toLowerCase() === color ? " is-active" : ""}" data-background="${color}" style="--swatch:${color}" aria-label="${escapeHtml(color)}" title="${escapeHtml(color)}"></button>`).join("")}</div>
            </div>
            <label class="setting-field"><span>${escapeHtml(t("font"))}</span>
              <select id="dashboard-font-select" class="settings-select" aria-label="${escapeHtml(t("font"))}">
                <option value="system" ${dashboardFont === "system" ? "selected" : ""}>${escapeHtml(t("fontSystem"))}</option>
                <option value="serif" ${dashboardFont === "serif" ? "selected" : ""}>${escapeHtml(t("fontSerif"))}</option>
                <option value="mono" ${dashboardFont === "mono" ? "selected" : ""}>${escapeHtml(t("fontMono"))}</option>
                <option value="rounded" ${dashboardFont === "rounded" ? "selected" : ""}>${escapeHtml(t("fontRounded"))}</option>
              </select>
            </label>
          </div>
        </section>
        <section class="settings-panel" aria-labelledby="layout-heading">
          <div class="settings-section-heading"><div><h2 id="layout-heading">${escapeHtml(t("layout"))}</h2><p>${locale === "es" ? "Elige cuántos módulos caben en el panel. La distribución se adapta a la pantalla." : "Choose how many modules fit on the dashboard. The layout adapts to the screen."}</p></div></div>
          <select id="layout-select" class="settings-select" aria-label="${escapeHtml(t("layout"))}">
            ${(["focus", "split", "split-vertical", "triple", "grid", "six", "eight"] as Layout[]).map((option) => `<option value="${option}" ${layout === option ? "selected" : ""}>${escapeHtml(layoutLabels[locale][option])}</option>`).join("")}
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
    if (value && Object.prototype.hasOwnProperty.call(layoutCapacity, value)) layout = value as Layout;
    try { localStorage.setItem(LAYOUT_KEY, layout); } catch { /* Session-only fallback. */ }
    renderSettings();
  });
  document.querySelector<HTMLInputElement>("#show-module-names-toggle")?.addEventListener("change", (event) => {
    showModuleNames = (event.currentTarget as HTMLInputElement).checked;
    try { localStorage.setItem(SHOW_MODULE_NAMES_KEY, String(showModuleNames)); } catch { /* Keep this preference for the current session. */ }
  });
  document.querySelector<HTMLSelectElement>("#dashboard-icon-select")?.addEventListener("change", (event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (Object.prototype.hasOwnProperty.call(dashboardIcons, value)) dashboardIcon = value;
    persistAppearance();
    renderSettings();
  });
  document.querySelector<HTMLInputElement>("#dashboard-background-input")?.addEventListener("input", (event) => {
    const value = (event.currentTarget as HTMLInputElement).value;
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      dashboardBackground = value;
      applyAppearance();
      const valueLabel = document.querySelector<HTMLElement>("#dashboard-background-value");
      if (valueLabel) valueLabel.textContent = value.toUpperCase();
      document.querySelectorAll<HTMLButtonElement>("[data-background]").forEach((button) => {
        button.classList.toggle("is-active", button.dataset.background?.toLowerCase() === value.toLowerCase());
      });
      persistAppearance();
    }
  });
  document.querySelectorAll<HTMLButtonElement>("[data-background]").forEach((button) => {
    button.addEventListener("click", () => {
      const value = button.dataset.background;
      if (!value || !/^#[0-9a-fA-F]{6}$/.test(value)) return;
      dashboardBackground = value;
      const input = document.querySelector<HTMLInputElement>("#dashboard-background-input");
      if (input) input.value = value;
      const valueLabel = document.querySelector<HTMLElement>("#dashboard-background-value");
      if (valueLabel) valueLabel.textContent = value.toUpperCase();
      document.querySelectorAll<HTMLButtonElement>("[data-background]").forEach((swatch) => swatch.classList.toggle("is-active", swatch === button));
      applyAppearance();
      persistAppearance();
    });
  });
  document.querySelector<HTMLSelectElement>("#dashboard-font-select")?.addEventListener("change", (event) => {
    const value = (event.currentTarget as HTMLSelectElement).value;
    if (value === "system" || value === "serif" || value === "mono" || value === "rounded") dashboardFont = value;
    applyAppearance();
    persistAppearance();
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
        if (selectedModules.length >= MAX_SELECTED_MODULES && !selectedModules.includes(item.id)) {
          checkbox.checked = false;
          window.alert(locale === "es" ? `Puedes seleccionar hasta ${MAX_SELECTED_MODULES} módulos.` : `You can select up to ${MAX_SELECTED_MODULES} modules.`);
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
  else {
    void refreshAvailableModules().then(() => {
      if (!isSettingsRoute()) renderDashboard();
    });
  }
});

// Load installed module IDs during startup, not only when Settings is opened.
// Otherwise selected third-party modules are filtered out on the first dashboard
// render because availableModules is still empty.
render();
void refreshAvailableModules().then(() => {
  if (!isSettingsRoute()) renderDashboard();
});
