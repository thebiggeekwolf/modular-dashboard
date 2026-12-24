import "./style.css";
import { defaultLocale, normalizeLocale, translate, type Locale } from "@moddash/localization";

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
let clockInterval: number | undefined;

function render(): void {
  if (clockInterval !== undefined) window.clearInterval(clockInterval);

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
          <p class="clock-label">${translate("app.clock.localTime", locale)}</p>
          <time class="clock-time" id="clock-time">--:--</time>
          <p class="clock-date" id="clock-date">—</p>
          <div class="widget-rule"></div>
          <p class="widget-footnote">${translate("app.clock.today", locale)} <span id="clock-short-date"></span></p>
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
          <p class="about-note">The clock is a demonstration widget, not yet a separately sandboxed module.</p>
        </article>
      </section>

      <footer class="footer"><span>${translate("app.footer", locale)}</span><span>v0.1.0 · FOUNDATION</span></footer>
    </main>
  `;

  const selector = document.querySelector<HTMLSelectElement>("#language-select");
  selector?.addEventListener("change", () => {
    locale = normalizeLocale(selector.value);
    try { localStorage.setItem(STORAGE_KEY, locale); } catch { /* Session-only fallback. */ }
    render();
  });
  updateClock();
  clockInterval = window.setInterval(updateClock, 1000);
}

function updateClock(): void {
  const now = new Date();
  const time = document.querySelector<HTMLTimeElement>("#clock-time");
  const date = document.querySelector<HTMLParagraphElement>("#clock-date");
  const shortDate = document.querySelector<HTMLSpanElement>("#clock-short-date");
  if (time) {
    time.dateTime = now.toISOString();
    time.textContent = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", hour12: false }).format(now);
  }
  if (date) date.textContent = new Intl.DateTimeFormat(locale, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(now);
  if (shortDate) shortDate.textContent = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(now);
}

render();
