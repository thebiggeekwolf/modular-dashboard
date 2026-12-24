import "./style.css";
import { defaultLocale, normalizeLocale, translate, type Locale } from "@moddash/localization";
import { initModuleInstaller } from "./module-installer";

const STORAGE_KEY = "moddash-language";
const app = document.querySelector<HTMLDivElement>("#app");
if (!app) throw new Error("Missing #app root element");

function loadLocale(): Locale {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) return normalizeLocale(saved);
  } catch {
    // Storage can be unavailable in restricted browsing contexts; fall back safely.
  }
  return normalizeLocale(navigator.language) || defaultLocale;
}

let locale: Locale = loadLocale();

function render(): void {

  app!.innerHTML = `
    <main class="dashboard-shell">
      <header class="topbar">
        <a class="brand" href="#" aria-label="${translate("app.name", locale)} home">
          <span class="brand-mark" aria-hidden="true">M</span>
          <span class="brand-copy">
            <span class="brand-name">${translate("app.name", locale)}</span>
            <span class="brand-tagline">${translate("app.tagline", locale)}</span>
          </span>
        </a>
        <div class="topbar-actions">
          <span class="status-pill"><span class="status-dot"></span>${translate("app.status", locale)}</span>
          <label class="language-picker">
            <span>${translate("app.language", locale)}</span>
            <select id="language-select" aria-label="${translate("app.language", locale)}">
              <option value="en" ${locale === "en" ? "selected" : ""}>English</option>
              <option value="es" ${locale === "es" ? "selected" : ""}>Español</option>
            </select>
          </label>
        </div>
      </header>

      <section class="welcome" aria-labelledby="welcome-title">
        <p class="eyebrow">PERSONAL WORKSPACE / 001</p>
        <h1 id="welcome-title">${translate("app.tagline", locale)}</h1>
        <p class="welcome-copy">${translate("app.about.body", locale)}</p>
      </section>

      <section class="widget-grid" aria-label="Dashboard widgets">
        <article class="widget clock-widget" aria-labelledby="clock-title">
          <div class="widget-heading">
            <div>
              <p class="eyebrow">01 / TIME</p>
              <h2 id="clock-title">${translate("app.clock.title", locale)}</h2>
              <p class="widget-description">${translate("app.clock.description", locale)}</p>
            </div>
            <span class="widget-symbol" aria-hidden="true">◷</span>
          </div>
          <iframe
            class="module-frame clock-module-frame"
            src="/modules/clock/index.html?lang=${locale}"
            title="${translate("app.clock.title", locale)} module"
            sandbox="allow-scripts"
            loading="eager"
            referrerpolicy="no-referrer"
          ></iframe>
        </article>

        <article class="widget about-widget" aria-labelledby="about-title">
          <div class="widget-heading">
            <div>
              <p class="eyebrow">02 / FOUNDATION</p>
              <h2 id="about-title">${translate("app.about.title", locale)}</h2>
            </div>
            <span class="widget-symbol" aria-hidden="true">⌘</span>
          </div>
          <div class="feature-list">
            <div class="feature-row"><span class="feature-number">01</span><span>Offline-first by design</span><span class="feature-state">CORE</span></div>
            <div class="feature-row"><span class="feature-number">02</span><span>Permission-aware modules</span><span class="feature-state planned">PLANNED</span></div>
            <div class="feature-row"><span class="feature-number">03</span><span>Portable module packages</span><span class="feature-state planned">PLANNED</span></div>
          </div>
          <p class="about-note">The clock runs as a separately loaded sandboxed iframe prototype; package installation and the full module API are still planned.</p>
        </article>
      </section>

      <section id="module-installer" class="module-manager widget" aria-labelledby="module-manager-title"></section>

      <footer class="footer"><span>${translate("app.footer", locale)}</span><span>v0.1.0 · MODULE INSTALLER PROTOTYPE</span></footer>
    </main>
  `;

  const selector = document.querySelector<HTMLSelectElement>("#language-select");
  selector?.addEventListener("change", () => {
    locale = normalizeLocale(selector.value);
    try { localStorage.setItem(STORAGE_KEY, locale); } catch { /* Session-only fallback. */ }
    render();
  });

  void initModuleInstaller(locale);
}

render();
