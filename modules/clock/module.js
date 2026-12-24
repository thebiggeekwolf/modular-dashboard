(() => {
  "use strict";

  const translations = {
    en: { label: "LOCAL TIME", today: "Today" },
    es: { label: "HORA LOCAL", today: "Hoy" }
  };

  const params = new URLSearchParams(window.location.search);
  const requestedLocale = (params.get("lang") || document.documentElement.lang || navigator.language || "en").toLowerCase();
  const locale = requestedLocale.startsWith("es") ? "es" : "en";
  const strings = translations[locale];
  document.documentElement.lang = locale;
  document.getElementById("clock-label").textContent = strings.label;
  document.getElementById("today-label").textContent = strings.today;

  const timeElement = document.getElementById("clock-time");
  const dateElement = document.getElementById("clock-date");
  const shortDateElement = document.getElementById("clock-short-date");

  function updateClock() {
    const now = new Date();
    timeElement.dateTime = now.toISOString();
    timeElement.textContent = new Intl.DateTimeFormat(locale, {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(now);
    dateElement.textContent = new Intl.DateTimeFormat(locale, {
      weekday: "long",
      month: "long",
      day: "numeric",
      year: "numeric"
    }).format(now);
    shortDateElement.textContent = new Intl.DateTimeFormat(locale, {
      month: "short",
      day: "numeric"
    }).format(now);
  }

  updateClock();
  window.setInterval(updateClock, 1000);
})();
