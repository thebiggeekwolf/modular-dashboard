const catalogRoot = document.querySelector("#catalog");
const catalogStatus = document.querySelector("#catalog-status");
const refreshButton = document.querySelector("#refresh-catalog");

function status(message, kind = "") {
  catalogStatus.textContent = message;
  catalogStatus.className = `status ${kind}`.trim();
}

async function loadCatalog() {
  refreshButton.disabled = true;
  catalogRoot.replaceChildren();
  status("Loading catalog…");
  try {
    const response = await fetch("/api/catalog", { headers: { Accept: "application/json" }, cache: "no-store" });
    if (!response.ok) throw new Error(`Catalog request returned HTTP ${response.status}.`);
    const result = await response.json();
    if (result?.ok !== true || !Array.isArray(result.modules)) throw new Error("The catalog response is invalid.");
    if (result.modules.length === 0) {
      status("No modules have been published yet.");
      return;
    }
    for (const module of result.modules) {
      const card = document.createElement("article");
      card.className = "module-card";
      const name = document.createElement("h3"); name.textContent = typeof module.name === "string" ? module.name : module.id;
      const meta = document.createElement("p"); meta.className = "meta"; meta.textContent = `v${module.version} · ${module.author || "Unknown author"}`;
      const description = document.createElement("p"); description.textContent = module.description || "No description provided.";
      const size = document.createElement("p"); size.className = "meta"; size.textContent = `${Math.ceil(Number(module.sizeBytes || 0) / 1024)} KiB · SHA-256 verified by the app`;
      const link = document.createElement("a"); link.className = "button secondary"; link.textContent = "Download ZIP";
      link.href = module.downloadPath;
      if (!link.href.startsWith(`${location.origin}/api/modules/`)) continue;
      card.append(name, meta, description, size, link);
      catalogRoot.append(card);
    }
    status(`Loaded ${catalogRoot.children.length} module(s).`);
  } catch (error) {
    status(error instanceof Error ? error.message : "Unable to load catalog.", "error");
  } finally {
    refreshButton.disabled = false;
  }
}
refreshButton.addEventListener("click", loadCatalog);
void loadCatalog();
