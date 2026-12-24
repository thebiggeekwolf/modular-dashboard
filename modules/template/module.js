(() => {
  "use strict";

  // This is a standalone module example. Do not access the parent document or
  // assume undocumented host APIs exist. Add host integration only after a
  // versioned public API is released.

  const params = new URLSearchParams(window.location.search);
  const requestedLocale = params.get("lang") || navigator.language || "en";
  const locale = requestedLocale.toLowerCase().startsWith("es") ? "es" : "en";

  const messages = {
    en: {
      eyebrow: "MODULE TEMPLATE",
      title: "My Module",
      description: "Replace this starter content with your module's purpose.",
      button: "Try the example",
      ready: "Ready.",
      clicked: "The example works. Replace this action with your module's feature."
    },
    es: {
      eyebrow: "PLANTILLA DE MÓDULO",
      title: "Mi módulo",
      description: "Sustituye este contenido inicial por el propósito de tu módulo.",
      button: "Probar ejemplo",
      ready: "Listo.",
      clicked: "El ejemplo funciona. Sustituye esta acción por la función de tu módulo."
    }
  };

  const t = messages[locale];
  document.documentElement.lang = locale;
  document.getElementById("module-eyebrow").textContent = t.eyebrow;
  document.getElementById("module-title").textContent = t.title;
  document.getElementById("module-description").textContent = t.description;
  document.getElementById("example-button").textContent = t.button;
  const status = document.getElementById("module-status");
  status.textContent = t.ready;

  document.getElementById("example-button").addEventListener("click", () => {
    status.textContent = t.clicked;
  });
})();
