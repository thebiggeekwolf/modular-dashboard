export type Locale = "en" | "es";
export type TranslationDictionary = Record<string, string>;

export const supportedLocales: readonly Locale[] = ["en", "es"];
export const defaultLocale: Locale = "en";

const dictionaries: Record<Locale, TranslationDictionary> = {
  en: {
    "app.name": "Modular Dashboard",
    "app.tagline": "Your space. Your tools.",
    "app.status": "Early prototype",
    "app.language": "Language",
    "app.clock.title": "Clock",
    "app.clock.description": "Local time and date",
    "app.clock.localTime": "Local time",
    "app.clock.today": "Today",
    "app.about.title": "Built to be modular",
    "app.about.body": "This early shell runs locally. Module installation, permissions and window management are still under development.",
    "app.footer": "Offline-first · Open source · Built for modules"
  },
  es: {
    "app.name": "Panel Modular",
    "app.tagline": "Tu espacio. Tus herramientas.",
    "app.status": "Prototipo inicial",
    "app.language": "Idioma",
    "app.clock.title": "Reloj",
    "app.clock.description": "Hora y fecha locales",
    "app.clock.localTime": "Hora local",
    "app.clock.today": "Hoy",
    "app.about.title": "Diseñado para ser modular",
    "app.about.body": "Esta versión inicial funciona localmente. La instalación de módulos, los permisos y la gestión de ventanas siguen en desarrollo.",
    "app.footer": "Primero sin conexión · Código abierto · Diseñado para módulos"
  }
};

export function normalizeLocale(input: string | null | undefined): Locale {
  if (!input) return defaultLocale;
  const lower = input.toLowerCase();
  if (lower === "es" || lower.startsWith("es-")) return "es";
  return "en";
}

export function translate(
  key: string,
  locale: Locale,
  values: Record<string, string | number> = {}
): string {
  const template = dictionaries[locale][key] ?? dictionaries[defaultLocale][key] ?? key;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(values, name) ? String(values[name]) : match
  );
}

export function getDictionary(locale: Locale): Readonly<TranslationDictionary> {
  return dictionaries[locale];
}
