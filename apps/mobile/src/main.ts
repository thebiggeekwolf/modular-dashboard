import "./style.css";
import { defaultLocale, normalizeLocale, translate, type Locale } from "@moddash/localization";
import {
  initModuleInstaller,
  listInstalledModuleSummaries,
  mountInstalledModule,
  type DashboardModuleSummary,
  type DashboardModuleRequestHandler
} from "./module-installer";

const LANGUAGE_KEY = "moddash-language";
const SELECTED_KEY = "moddash-selected-modules";
const LAYOUT_KEY = "moddash-dashboard-layout";
const ICON_KEY = "moddash-dashboard-icon";
const BACKGROUND_KEY = "moddash-dashboard-background";
const FONT_KEY = "moddash-dashboard-font";
const SHOW_MODULE_NAMES_KEY = "moddash-show-module-names";
const CUSTOM_LAYOUT_KEY = "moddash-custom-layout";
const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root element");

type Layout = "focus" | "split" | "split-vertical" | "triple" | "grid" | "six" | "eight" | "custom";
type DashboardFont = "system" | "serif" | "mono" | "rounded";
const MAX_SELECTED_MODULES = 8;
const layoutCapacity: Record<Layout, number> = {
  focus: 1, split: 2, "split-vertical": 2, triple: 3, grid: 4, six: 6, eight: 8, custom: 8
};
const layoutLabels: Record<Locale, Record<Layout, string>> = {
  en: {
    focus: "Focus · 1 module", split: "Split horizontal · 2 modules",
    "split-vertical": "Split vertical · 2 modules", triple: "Three columns · 3 modules",
    grid: "Grid · 4 modules", six: "Grid · 6 modules", eight: "Compact grid · 8 modules", custom: "Custom · arrange columns"
  },
  es: {
    focus: "Enfoque · 1 módulo", split: "División horizontal · 2 módulos",
    "split-vertical": "División vertical · 2 módulos", triple: "Tres columnas · 3 módulos",
    grid: "Cuadrícula · 4 módulos", six: "Cuadrícula · 6 módulos", eight: "Cuadrícula compacta · 8 módulos", custom: "Personalizada · organizar columnas"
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
type CustomDashboardLayout = { columns: string[][] };
function transposeRowsToColumns(rows: string[][]): string[][] {
  const width = Math.max(1, ...rows.map((row) => row.length));
  return Array.from({ length: width }, (_, columnIndex) => rows.map((row) => row[columnIndex]).filter((id): id is string => typeof id === "string"));
}
function loadCustomLayout(): CustomDashboardLayout | null {
  try {
    const raw = localStorage.getItem(CUSTOM_LAYOUT_KEY);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const record = value as { columns?: unknown; rows?: unknown };
    // Accept the previous row-based format and migrate it to columns in memory.
    const columns = Array.isArray(record.columns)
      ? record.columns
      : Array.isArray(record.rows) ? transposeRowsToColumns(record.rows as string[][]) : null;
    if (!columns || columns.length < 1 || columns.length > 4 || columns.some((column) => !Array.isArray(column) || column.some((id) => typeof id !== "string"))) return null;
    const clean = columns.map((column) => [...column] as string[]);
    const flattened = clean.flat();
    if (flattened.length > MAX_SELECTED_MODULES || new Set(flattened).size !== flattened.length) return null;
    return { columns: clean };
  } catch { return null; }
}
let customLayout: CustomDashboardLayout | null = loadCustomLayout();
if (customLayout) layout = "custom";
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
    modulesHint: "Choose up to eight modules. Custom layout lets you assign several modules to one column.",
    visibleLimit: "Preset displays up to {count} modules. Custom layout can arrange up to eight modules across columns.",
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
    modulesHint: "Elige hasta ocho módulos. La distribución personalizada permite apilar varios módulos en una columna.",
    visibleLimit: "La distribución predeterminada muestra hasta {count} módulos. La personalizada puede organizar hasta ocho en columnas.",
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
  if (customLayout) {
    const before = JSON.stringify(customLayout);
    customLayout.columns = customLayout.columns.map((column) => column.filter((id) => validIds.has(id)));
    const assigned = new Set(customLayout.columns.flat());
    for (const id of selectedModules) if (!assigned.has(id)) customLayout.columns[0].push(id);
    if (JSON.stringify(customLayout) !== before) persistCustomLayout();
  }
}
function render(): void {
  applyAppearance();
  if (isSettingsRoute()) renderSettings();
  else renderDashboard();
}
async function handleModuleDashboardRequest(_moduleId: string, method: string, payload: unknown): Promise<unknown> {
  const input = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  if (method === "modules.list") {
    // Refresh from persistent storage when a module asks for the list. The
    // requesting module can launch before the startup refresh has completed,
    // so relying only on `availableModules` can incorrectly return the clock.
    try {
      availableModules = await listInstalledModuleSummaries();
    } catch {
      // Keep the last known list if storage is temporarily unavailable.
    }
    return [{ id: "builtin.clock", name: t("clock"), description: t("clockDescription") }, ...availableModules.map((m) => ({ id: m.id, name: m.name, description: m.description }))];
  }
  if (method === "layout.get") return { columns: customLayout?.columns.map((column) => [...column]) ?? [selectedModules.slice(0, layoutCapacity[layout])], rows: customLayout ? transposeRowsToColumns(customLayout.columns) : [selectedModules.slice(0, layoutCapacity[layout])], mode: customLayout ? "custom" : "preset" };
  if (method === "layout.reset") {
    customLayout = null;
    try { localStorage.removeItem(CUSTOM_LAYOUT_KEY); localStorage.setItem(LAYOUT_KEY, "focus"); } catch { /* Session-only fallback. */ }
    layout = "focus";
    setTimeout(renderDashboard, 0);
    return { applied: true };
  }
  if (method === "layout.set") {
    const raw = input.layout as { columns?: unknown; rows?: unknown } | undefined;
    if (!raw) throw Object.assign(new Error("Layout is required."), { code: "INVALID_LAYOUT" });
    const validIds = new Set(getAvailableIds());
    let columns: unknown[];
    if (Array.isArray(raw.columns)) {
      columns = raw.columns;
    } else if (Array.isArray(raw.rows)) {
      columns = transposeRowsToColumns(raw.rows as string[][]);
    } else {
      throw Object.assign(new Error("Layout must contain columns."), { code: "INVALID_LAYOUT" });
    }
    if (columns.length < 1 || columns.length > 4) throw Object.assign(new Error("A custom layout must contain 1–4 columns."), { code: "INVALID_LAYOUT" });
    let total = 0;
    const cleanColumns = columns.map((column) => {
      if (!Array.isArray(column)) throw Object.assign(new Error("Each column must be a list of module IDs."), { code: "INVALID_LAYOUT" });
      total += column.length;
      if (total > MAX_SELECTED_MODULES) throw Object.assign(new Error("A custom layout may contain at most 8 modules."), { code: "INVALID_LAYOUT" });
      return column.map((id) => {
        if (typeof id !== "string" || !validIds.has(id)) throw Object.assign(new Error("Layout references a module that is not installed."), { code: "UNKNOWN_MODULE" });
        return id;
      });
    });
    const flattened = cleanColumns.flat();
    if (new Set(flattened).size !== flattened.length) throw Object.assign(new Error("A module can only appear once in the layout."), { code: "INVALID_LAYOUT" });
    customLayout = { columns: cleanColumns };
    selectedModules = [...flattened];
    layout = "custom";
    try { localStorage.setItem(CUSTOM_LAYOUT_KEY, JSON.stringify(customLayout)); localStorage.setItem(LAYOUT_KEY, "custom"); localStorage.setItem(SELECTED_KEY, JSON.stringify(selectedModules)); } catch { /* Current session still updates. */ }
    setTimeout(renderDashboard, 0);
    return { applied: true };
  }
  if (method === "appearance.get") return { background: dashboardBackground, font: dashboardFont, icon: dashboardIcon };
  if (method === "appearance.set") {
    const options = input.options && typeof input.options === "object" ? input.options as Record<string, unknown> : {};
    if (options.background !== undefined) {
      if (typeof options.background !== "string" || !/^#[0-9a-fA-F]{6}$/.test(options.background)) throw Object.assign(new Error("Background must be a six-digit hex color."), { code: "INVALID_APPEARANCE" });
      dashboardBackground = options.background;
    }
    if (options.font !== undefined) {
      if (options.font !== "system" && options.font !== "serif" && options.font !== "mono" && options.font !== "rounded") throw Object.assign(new Error("Unsupported dashboard font."), { code: "INVALID_APPEARANCE" });
      dashboardFont = options.font;
    }
    if (options.icon !== undefined) {
      if (typeof options.icon !== "string" || !Object.prototype.hasOwnProperty.call(dashboardIcons, options.icon)) throw Object.assign(new Error("Unsupported dashboard icon."), { code: "INVALID_APPEARANCE" });
      dashboardIcon = options.icon;
    }
    persistAppearance(); applyAppearance();
    const mark = document.querySelector<HTMLElement>(".brand-mark"); if (mark) mark.textContent = dashboardIcons[dashboardIcon];
    return { applied: true };
  }
  throw Object.assign(new Error(`Unsupported dashboard method: ${method}`), { code: "UNSUPPORTED_METHOD" });
}

function renderDashboard(): void {
  applyAppearance();
  const moduleMap = new Map(availableModules.map((module) => [module.id, module]));
  const columns = customLayout?.columns.map((column) => column.filter((id) => getAvailableIds().includes(id))) ?? [selectedModules.filter((id) => getAvailableIds().includes(id)).slice(0, layoutCapacity[layout])];
  const visibleIds = customLayout ? columns.flat() : columns[0];
  const renderTile = (id: string, index: number): string => {
    if (id === "builtin.clock") return `<article class="module-tile clock-tile" data-module-id="builtin.clock"><div class="tile-heading"><span class="tile-index">${String(index + 1).padStart(2, "0")}</span><div><h1>${escapeHtml(t("clock"))}</h1><p>${escapeHtml(t("clockDescription"))}</p></div><span class="tile-symbol" aria-hidden="true">◷</span></div><iframe class="clock-module-frame" src="/modules/clock/index.html?lang=${locale}" title="${escapeHtml(t("clock"))}" sandbox="allow-scripts" loading="eager" referrerpolicy="no-referrer"></iframe></article>`;
    const module = moduleMap.get(id);
    if (!module) return "";
    return `<article class="module-tile installed-tile" data-module-id="${escapeHtml(id)}"><div class="tile-heading"><span class="tile-index">${String(index + 1).padStart(2, "0")}</span><div><h2>${escapeHtml(module.name)}</h2><p>${escapeHtml(module.description)}</p></div><span class="tile-symbol" aria-hidden="true">◈</span></div><div class="dashboard-module-mount" data-mount-module="${escapeHtml(id)}"><p class="module-loading">${escapeHtml(t("loading"))}</p></div></article>`;
  };
  const content = visibleIds.length ? (customLayout
    ? `<div class="custom-module-layout" style="--custom-column-count:${columns.length}">${columns.map((column, ci) => `<div class="custom-layout-column" data-column-index="${ci}">${column.length ? column.map((id, ri) => renderTile(id, columns.slice(0, ci).reduce((n, c) => n + c.length, 0) + ri)).join("") : `<div class="custom-layout-empty-column">${locale === "es" ? "Columna vacía" : "Empty column"}</div>`}</div>`).join("")}</div>`
    : `<div class="module-grid layout-${layout}">${visibleIds.map(renderTile).join("")}</div>`)
    : `<div class="dashboard-empty"><span class="empty-symbol" aria-hidden="true">◫</span><h1>${escapeHtml(t("noModules"))}</h1><p>${escapeHtml(t("empty"))}</p><button class="primary-button" id="empty-open-settings" type="button">${escapeHtml(t("openSettings"))}</button></div>`;
  app!.innerHTML = `<main class="app-screen dashboard-screen${showModuleNames ? "" : " module-names-hidden"}"><header class="app-topbar"><a class="brand" href="#" aria-label="${escapeHtml(translate("app.name", locale))} home"><span class="brand-mark" aria-hidden="true">${escapeHtml(dashboardIcons[dashboardIcon])}</span><span class="brand-copy"><span class="brand-name">${escapeHtml(translate("app.name", locale))}</span><span class="brand-tagline">${escapeHtml(t("workspace"))}</span></span></a><button class="settings-button" id="open-settings" type="button" aria-label="${escapeHtml(t("openSettings"))}"><span aria-hidden="true">⚙</span><span>${escapeHtml(t("settings"))}</span></button></header><section class="dashboard-stage" aria-label="${escapeHtml(t("dashboard"))}">${content}</section><footer class="dashboard-footer"><span>${escapeHtml(t("footer"))}</span><span>v0.1.0</span></footer></main>`;
  document.querySelector("#open-settings")?.addEventListener("click", goToSettings);
  document.querySelector("#empty-open-settings")?.addEventListener("click", goToSettings);
  for (const mount of app!.querySelectorAll<HTMLElement>("[data-mount-module]")) {
    const id = mount.dataset.mountModule;
    if (id) void mountInstalledModule(id, locale, mount, handleModuleDashboardRequest).catch(() => { mount.textContent = t("unavailable"); });
  }
}
function persistCustomLayout(): void {
  try {
    if (customLayout) localStorage.setItem(CUSTOM_LAYOUT_KEY, JSON.stringify(customLayout));
    else localStorage.removeItem(CUSTOM_LAYOUT_KEY);
  } catch { /* Session-only fallback. */ }
}
function renderCustomLayoutEditor(): void {
  const root = document.querySelector<HTMLDivElement>("#custom-layout-editor");
  if (!root) return;
  root.hidden = layout !== "custom";
  if (layout !== "custom") { root.replaceChildren(); return; }
  if (!customLayout) customLayout = { columns: [selectedModules.slice()] };
  const validIds = new Set(getAvailableIds());
  customLayout.columns = customLayout.columns.map((column) => column.filter((id) => validIds.has(id)));
  if (!customLayout.columns.length) customLayout.columns = [[]];
  const assignedIds = new Set(customLayout.columns.flat());
  for (const id of selectedModules) {
    if (validIds.has(id) && !assignedIds.has(id)) customLayout.columns[0].push(id);
  }
  const moduleNames = new Map<string, string>([
    ["builtin.clock", t("clock")],
    ...availableModules.map((module) => [module.id, module.name] as [string, string])
  ]);
  const columnLabel = (index: number) => locale === "es" ? `Columna ${index + 1}` : `Column ${index + 1}`;
  root.innerHTML = `
    <div class="custom-layout-toolbar">
      <label class="setting-field"><span>${locale === "es" ? "Número de columnas" : "Number of columns"}</span>
        <select id="custom-column-count" class="settings-select" aria-label="${locale === "es" ? "Número de columnas" : "Number of columns"}">
          ${[1, 2, 3, 4].map((count) => `<option value="${count}" ${customLayout!.columns.length === count ? "selected" : ""}>${count}</option>`).join("")}
        </select>
      </label>
      <p class="settings-note">${locale === "es" ? "Asigna cada módulo a una columna. Puedes apilar varios módulos en la misma columna." : "Assign each module to a column. Multiple modules can be stacked in the same column."}</p>
    </div>
    <div class="custom-placement-list">
      ${selectedModules.map((id) => {
        const columnIndex = Math.max(0, customLayout!.columns.findIndex((column) => column.includes(id)));
        const column = customLayout!.columns[columnIndex] ?? [];
        const moduleIndex = column.indexOf(id);
        return `<div class="custom-placement-item" data-placement-id="${escapeHtml(id)}">
          <div class="custom-placement-name"><strong>${escapeHtml(moduleNames.get(id) ?? id)}</strong><small>${escapeHtml(columnLabel(columnIndex))}${moduleIndex >= 0 ? ` · ${moduleIndex + 1}` : ""}</small></div>
          <label class="custom-placement-select-label"><span class="sr-only">${locale === "es" ? "Columna" : "Column"}</span><select class="settings-select" data-assign-module="${escapeHtml(id)}" aria-label="${escapeHtml(locale === "es" ? `Columna para ${moduleNames.get(id) ?? id}` : `Column for ${moduleNames.get(id) ?? id}`)}">${customLayout!.columns.map((_items, index) => `<option value="${index}" ${columnIndex === index ? "selected" : ""}>${escapeHtml(columnLabel(index))}</option>`).join("")}</select></label>
          <div class="custom-placement-order"><button type="button" data-move-module="up" data-module-id="${escapeHtml(id)}" aria-label="${locale === "es" ? "Mover arriba" : "Move up"}" ${moduleIndex <= 0 ? "disabled" : ""}>↑</button><button type="button" data-move-module="down" data-module-id="${escapeHtml(id)}" aria-label="${locale === "es" ? "Mover abajo" : "Move down"}" ${moduleIndex < 0 || moduleIndex >= column.length - 1 ? "disabled" : ""}>↓</button></div>
        </div>`;
      }).join("") || `<p class="module-empty-state">${locale === "es" ? "Selecciona módulos arriba para organizarlos." : "Select modules above to arrange them."}</p>`}
    </div>`;
  root.querySelector<HTMLSelectElement>("#custom-column-count")?.addEventListener("change", (event) => {
    const nextCount = Number((event.currentTarget as HTMLSelectElement).value);
    if (!Number.isInteger(nextCount) || nextCount < 1 || nextCount > 4) return;
    while (customLayout!.columns.length < nextCount) customLayout!.columns.push([]);
    while (customLayout!.columns.length > nextCount) {
      const removed = customLayout!.columns.pop()!;
      customLayout!.columns[customLayout!.columns.length - 1].push(...removed);
    }
    // Keep all selected modules in the layout, including modules not yet assigned.
    const included = new Set(customLayout!.columns.flat());
    for (const id of selectedModules) if (!included.has(id)) customLayout!.columns[0].push(id);
    persistCustomLayout();
    void renderCustomLayoutEditor();
  });
  root.querySelectorAll<HTMLSelectElement>("[data-assign-module]").forEach((select) => {
    select.addEventListener("change", () => {
      const id = select.dataset.assignModule;
      const destination = Number(select.value);
      if (!id || !Number.isInteger(destination) || !customLayout || !customLayout.columns[destination]) return;
      customLayout.columns = customLayout.columns.map((column) => column.filter((item) => item !== id));
      customLayout.columns[destination].push(id);
      persistCustomLayout();
      void renderCustomLayoutEditor();
    });
  });
  root.querySelectorAll<HTMLButtonElement>("[data-move-module]").forEach((button) => {
    button.addEventListener("click", () => {
      const id = button.dataset.moduleId;
      const direction = button.dataset.moveModule;
      if (!id || !customLayout) return;
      const column = customLayout.columns.find((items) => items.includes(id));
      if (!column) return;
      const index = column.indexOf(id);
      const target = direction === "up" ? index - 1 : index + 1;
      if (target < 0 || target >= column.length) return;
      [column[index], column[target]] = [column[target], column[index]];
      persistCustomLayout();
      void renderCustomLayoutEditor();
    });
  });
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
          <div class="settings-section-heading"><div><h2 id="layout-heading">${escapeHtml(t("layout"))}</h2><p>${locale === "es" ? "Elige una distribución predeterminada o selecciona Personalizada para organizar módulos en columnas independientes. El panel permanece en una sola pantalla." : "Choose a preset or select Custom to arrange modules in independent columns. The dashboard stays within one screen."}</p></div></div>
          <select id="layout-select" class="settings-select" aria-label="${escapeHtml(t("layout"))}">
            ${(["focus", "split", "split-vertical", "triple", "grid", "six", "eight", "custom"] as Layout[]).map((option) => `<option value="${option}" ${layout === option ? "selected" : ""}>${escapeHtml(layoutLabels[locale][option])}</option>`).join("")}
          </select>
          <div id="custom-layout-editor" class="custom-layout-editor" ${layout === "custom" ? "" : "hidden"}></div>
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
    if (layout === "custom") {
      if (!customLayout) {
        const valid = selectedModules.filter((id) => getAvailableIds().includes(id)).slice(0, MAX_SELECTED_MODULES);
        const splitAt = Math.ceil(valid.length / 2);
        customLayout = valid.length > 1 ? { columns: [valid.slice(0, splitAt), valid.slice(splitAt)] } : { columns: [valid] };
      }
      persistCustomLayout();
    } else {
      customLayout = null;
      try { localStorage.removeItem(CUSTOM_LAYOUT_KEY); } catch { /* Ignore storage failure. */ }
    }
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
  void initModuleInstaller(locale, handleModuleDashboardRequest);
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
        if (customLayout && !customLayout.columns.some((column) => column.includes(item.id))) {
          const target = customLayout.columns.reduce((best, column, index, all) => column.length < all[best].length ? index : best, 0);
          customLayout.columns[target].push(item.id);
        }
      } else {
        selectedModules = selectedModules.filter((id) => id !== item.id);
        if (customLayout) customLayout.columns = customLayout.columns.map((column) => column.filter((id) => id !== item.id));
      }
      persistSelection();
      persistCustomLayout();
      const count = document.querySelector("#selected-count");
      if (count) count.textContent = t("moduleCount", { count: selectedModules.length });
      void renderCustomLayoutEditor();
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
  void renderCustomLayoutEditor();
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
