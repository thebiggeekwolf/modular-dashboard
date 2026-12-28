const MAX_PACKAGE_BYTES = 30 * 1024 * 1024;
const MODULE_ID_RE = /^[a-z0-9]+(?:[.-][a-z0-9]+)+$/;
const VERSION_RE = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/;
const SHA256_RE = /^[a-f0-9]{64}$/;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
      "access-control-allow-methods": "GET, POST, OPTIONS",
      "access-control-allow-headers": "Authorization, Content-Type, Accept",
      "access-control-max-age": "86400",
      ...extraHeaders
    }
  });
}

function constantTimeEqual(a, b) {
  const left = new TextEncoder().encode(a);
  const right = new TextEncoder().encode(b);
  let mismatch = left.length ^ right.length;
  const length = Math.max(left.length, right.length);
  for (let i = 0; i < length; i++) mismatch |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return mismatch === 0;
}

function validText(value, maxLength, required = false) {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  return (!required || trimmed.length > 0) && trimmed.length <= maxLength && !/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/.test(trimmed);
}

async function sha256Hex(bytes) {
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function isZipHeader(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b &&
    ((bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06) || (bytes[2] === 0x07 && bytes[3] === 0x08));
}

async function requireAdmin(request, env) {
  const configured = env.APP_STORE_ADMIN_TOKEN;
  if (typeof configured !== "string" || configured.length < 32) {
    return json({ ok: false, error: "ADMIN_NOT_CONFIGURED", message: "The store administrator token is not configured." }, 503);
  }
  const header = request.headers.get("authorization") ?? "";
  const match = /^Bearer ([^\s]+)$/.exec(header);
  if (!match || !constantTimeEqual(match[1], configured)) {
    return json({ ok: false, error: "UNAUTHORIZED", message: "Administrator authentication failed." }, 401, { "www-authenticate": "Bearer" });
  }
  return null;
}

async function handleCatalog(env) {
  const result = await env.APP_STORE_DB.prepare(`
    SELECT id, version, name, author, description, sha256, size_bytes AS sizeBytes, created_at AS createdAt
    FROM (
      SELECT id, version, name, author, description, sha256, size_bytes, created_at,
        ROW_NUMBER() OVER (PARTITION BY id ORDER BY created_at DESC) AS row_number
      FROM modules WHERE published = 1
    ) WHERE row_number = 1
    ORDER BY name COLLATE NOCASE ASC
  `).all();
  const modules = (result.results ?? []).map((item) => ({
    id: item.id,
    version: item.version,
    name: item.name,
    author: item.author,
    description: item.description,
    sha256: item.sha256,
    sizeBytes: item.sizeBytes,
    createdAt: item.createdAt,
    downloadPath: `/api/modules/${encodeURIComponent(item.id)}/${encodeURIComponent(item.version)}/download`
  }));
  return json({ ok: true, generatedAt: new Date().toISOString(), modules }, 200, { "cache-control": "public, max-age=60" });
}

async function handleDownload(request, env, id, version) {
  if (!MODULE_ID_RE.test(id) || !VERSION_RE.test(version)) return json({ ok: false, error: "NOT_FOUND" }, 404);
  const row = await env.APP_STORE_DB.prepare("SELECT object_key, sha256, size_bytes, name, version FROM modules WHERE id = ? AND version = ? AND published = 1")
    .bind(id, version).first();
  if (!row) return json({ ok: false, error: "NOT_FOUND", message: "Module package not found." }, 404);
  const object = await env.APP_STORE_BUCKET.get(row.object_key);
  if (!object) return json({ ok: false, error: "PACKAGE_MISSING", message: "Catalog entry exists but its package is missing." }, 503);
  const headers = new Headers();
  headers.set("content-type", "application/zip");
  headers.set("content-length", String(row.size_bytes));
  headers.set("content-disposition", `attachment; filename="${id}-${version}.zip"`);
  headers.set("cache-control", "public, max-age=300, immutable");
  headers.set("x-module-sha256", row.sha256);
  headers.set("access-control-allow-origin", "*");
  headers.set("access-control-expose-headers", "Content-Disposition, Content-Length, X-Module-SHA256");
  return new Response(object.body, { status: 200, headers });
}

async function handleUpload(request, env) {
  const authFailure = await requireAdmin(request, env);
  if (authFailure) return authFailure;
  const length = Number(request.headers.get("content-length") ?? "0");
  if (length > MAX_PACKAGE_BYTES + 1024 * 1024) return json({ ok: false, error: "TOO_LARGE", message: "Upload exceeds the 30 MiB package limit." }, 413);
  let form;
  try { form = await request.formData(); }
  catch { return json({ ok: false, error: "INVALID_MULTIPART", message: "Expected multipart form data." }, 400); }

  const id = typeof form.get("id") === "string" ? form.get("id").trim() : "";
  const version = typeof form.get("version") === "string" ? form.get("version").trim() : "";
  const name = typeof form.get("name") === "string" ? form.get("name").trim() : "";
  const author = typeof form.get("author") === "string" ? form.get("author").trim() : "";
  const description = typeof form.get("description") === "string" ? form.get("description").trim() : "";
  const file = form.get("package");
  if (!MODULE_ID_RE.test(id) || id.length > 160) return json({ ok: false, error: "INVALID_ID", message: "Module ID must use lowercase letters, digits, dots, or hyphens, with no leading or trailing separator." }, 400);
  if (!VERSION_RE.test(version)) return json({ ok: false, error: "INVALID_VERSION", message: "Version must look like 1.2.3, optionally with a prerelease suffix." }, 400);
  if (!validText(name, 100, true) || !validText(author, 100) || !validText(description, 1000)) return json({ ok: false, error: "INVALID_METADATA", message: "Module name, author, or description is invalid or too long." }, 400);
  if (!file || typeof file.arrayBuffer !== "function" || !file.name?.toLowerCase().endsWith(".zip")) return json({ ok: false, error: "INVALID_FILE", message: "Choose a ZIP package." }, 400);
  if (file.size <= 0 || file.size > MAX_PACKAGE_BYTES) return json({ ok: false, error: "TOO_LARGE", message: "Package must be between 1 byte and 30 MiB." }, 413);

  const bytes = await file.arrayBuffer();
  if (bytes.byteLength !== file.size || !isZipHeader(new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength)))) {
    return json({ ok: false, error: "INVALID_ZIP", message: "The upload does not look like a ZIP archive." }, 400);
  }
  const sha256 = await sha256Hex(bytes);
  const objectKey = `modules/${id}/${version}.zip`;
  const createdAt = new Date().toISOString();
  await env.APP_STORE_BUCKET.put(objectKey, bytes, {
    httpMetadata: { contentType: "application/zip", cacheControl: "public, max-age=300, immutable" },
    customMetadata: { moduleId: id, version, sha256 }
  });
  await env.APP_STORE_DB.prepare(`
    INSERT INTO modules (id, version, name, author, description, object_key, sha256, size_bytes, created_at, published)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
    ON CONFLICT(id, version) DO UPDATE SET
      name = excluded.name, author = excluded.author, description = excluded.description,
      object_key = excluded.object_key, sha256 = excluded.sha256, size_bytes = excluded.size_bytes,
      created_at = excluded.created_at, published = 1
  `).bind(id, version, name, author, description, objectKey, sha256, bytes.byteLength, createdAt).run();
  return json({ ok: true, module: { id, version, name, author, description, sizeBytes: bytes.byteLength, sha256, createdAt } }, 201);
}

function secureAssetResponse(response) {
  const headers = new Headers(response.headers);
  headers.set("x-content-type-options", "nosniff");
  headers.set("referrer-policy", "no-referrer");
  headers.set("x-frame-options", "DENY");
  headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
  headers.set("content-security-policy", "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.protocol !== "https:") return json({ ok: false, error: "HTTPS_REQUIRED", message: "The App Store API requires HTTPS." }, 400);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) {
      return new Response(null, { status: 204, headers: {
        "access-control-allow-origin": "*",
        "access-control-allow-methods": "GET, POST, OPTIONS",
        "access-control-allow-headers": "Authorization, Content-Type, Accept",
        "access-control-max-age": "86400"
      } });
    }
    try {
      if (url.pathname === "/api/health" && request.method === "GET") return json({ ok: true, service: "modular-dashboard-app-store" });
      if (url.pathname === "/api/catalog" && request.method === "GET") return await handleCatalog(env);
      if (url.pathname === "/api/admin/modules" && request.method === "POST") return await handleUpload(request, env);
      const download = /^\/api\/modules\/([^/]+)\/([^/]+)\/download$/.exec(url.pathname);
      if (download && request.method === "GET") {
        let id, version;
        try { id = decodeURIComponent(download[1]); version = decodeURIComponent(download[2]); }
        catch { return json({ ok: false, error: "INVALID_PATH" }, 400); }
        return await handleDownload(request, env, id, version);
      }
      if (url.pathname === "/admin" || url.pathname === "/admin/") {
        return secureAssetResponse(await env.ASSETS.fetch(new Request(new URL("/admin.html", request.url), { headers: request.headers })));
      }
      if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "NOT_FOUND" }, 404);
      return secureAssetResponse(await env.ASSETS.fetch(request));
    } catch {
      // Do not expose binding errors, SQL details, or package bytes in diagnostics.
      return json({ ok: false, error: "INTERNAL_ERROR", message: "The App Store could not complete the request." }, 500);
    }
  }
};
