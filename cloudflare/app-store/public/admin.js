const form = document.querySelector("#publish-form");
const button = document.querySelector("#publish-button");
const statusNode = document.querySelector("#publish-status");
const tokenInput = document.querySelector("#admin-token");

function setStatus(message, kind = "") {
  statusNode.textContent = message;
  statusNode.className = `status ${kind}`.trim();
}

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const token = tokenInput.value;
  const file = document.querySelector("#module-package").files?.[0];
  if (!token || token.length < 32) { setStatus("Enter the administrator token.", "error"); return; }
  if (!file) { setStatus("Choose a ZIP package.", "error"); return; }
  if (file.size < 1 || file.size > 30 * 1024 * 1024) { setStatus("The package must be smaller than or equal to 30 MiB.", "error"); return; }
  const data = new FormData();
  for (const id of ["module-id", "module-version", "module-name", "module-author", "module-description"]) {
    const input = document.getElementById(id);
    data.set(({ "module-id": "id", "module-version": "version", "module-name": "name", "module-author": "author", "module-description": "description" })[id], input.value.trim());
  }
  data.set("package", file, file.name);
  button.disabled = true;
  setStatus("Uploading package and publishing catalog entry…");
  try {
    const response = await fetch("/api/admin/modules", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
      body: data,
      cache: "no-store"
    });
    const result = await response.json().catch(() => null);
    if (!response.ok || result?.ok !== true) {
      const message = result?.message || result?.error || `Upload failed with HTTP ${response.status}.`;
      throw new Error(message);
    }
    setStatus(`Published ${result.module.name} v${result.module.version}. SHA-256: ${result.module.sha256}`, "success");
    document.querySelector("#module-package").value = "";
  } catch (error) {
    setStatus(error instanceof Error ? error.message : "Upload failed.", "error");
  } finally {
    button.disabled = false;
  }
});
