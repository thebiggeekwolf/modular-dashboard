const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const MAX_BODY_BYTES = 16 * 1024;
const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SESSION_COOKIE = "md_reminders_session";
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const LOGIN_WINDOW_SECONDS = 15 * 60;
const LOGIN_MAX_ATTEMPTS = 8;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function corsHeaders(request) {
  // The existing module API uses a bearer key. CORS is not authentication.
  const origin = request.headers.get("Origin");
  return {
    "access-control-allow-origin": origin || "*",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "access-control-allow-headers": "Authorization, Content-Type, Accept",
    "access-control-max-age": "86400",
    "vary": "Origin",
  };
}

function normalizeReminder(row) {
  return {
    id: row.id,
    title: row.title,
    dueDate: row.due_date || "",
    notes: row.notes || "",
    done: row.done === 1 || row.done === true,
    updatedAt: row.updated_at,
  };
}

function validDate(value) {
  if (value === "") return true;
  if (typeof value !== "string" || !DATE_RE.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function validateReminder(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return "Reminder must be an object.";
  if (typeof value.id !== "string" || !ID_RE.test(value.id)) return "Invalid reminder id.";
  if (typeof value.title !== "string" || !value.title.trim() || value.title.trim().length > 180) return "Title must contain 1–180 characters.";
  if (typeof (value.dueDate ?? "") !== "string" || !validDate(value.dueDate ?? "")) return "Due date must be empty or a real YYYY-MM-DD date.";
  if (typeof (value.notes ?? "") !== "string" || (value.notes ?? "").length > 1200) return "Notes must be at most 1200 characters.";
  if (typeof value.done !== "boolean") return "Done must be a boolean.";
  return null;
}

function bytesToBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function base64UrlToBytes(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized + "=".repeat((4 - normalized.length % 4) % 4));
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function sha256(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
}
function constantTimeEqual(a, b) {
  if (a.length !== b.length) return false;
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0;
}
async function hmacKey(secret) {
  return crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}
async function signSession(payload, secret) {
  const body = bytesToBase64Url(new TextEncoder().encode(JSON.stringify(payload)));
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), new TextEncoder().encode(body)));
  return `${body}.${bytesToBase64Url(signature)}`;
}
async function verifySession(token, env) {
  if (!token || !env.SESSION_SECRET || token.length > 2048) return false;
  const parts = token.split(".");
  if (parts.length !== 2) return false;
  try {
    const signature = base64UrlToBytes(parts[1]);
    const valid = await crypto.subtle.verify("HMAC", await hmacKey(env.SESSION_SECRET), signature, new TextEncoder().encode(parts[0]));
    if (!valid) return false;
    const payload = JSON.parse(new TextDecoder().decode(base64UrlToBytes(parts[0])));
    return payload && payload.u === env.WEB_USERNAME && Number.isInteger(payload.exp) && payload.exp > Math.floor(Date.now() / 1000);
  } catch {
    return false;
  }
}
function getCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}
function sessionCookie(value, maxAge = SESSION_SECONDS) {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
function sameOrigin(request) {
  const origin = request.headers.get("Origin");
  return !!origin && origin === new URL(request.url).origin;
}
async function sessionAuthorized(request, env) {
  return verifySession(getCookie(request, SESSION_COOKIE), env);
}
async function authorized(request, env) {
  if (await sessionAuthorized(request, env)) return "session";
  const expected = typeof env.REMINDERS_API_KEY === "string" ? env.REMINDERS_API_KEY : "";
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer ([^\s]+)$/.exec(header);
  if (!expected || !match) return null;
  const [expectedHash, providedHash] = await Promise.all([sha256(expected), sha256(match[1])]);
  return constantTimeEqual(expectedHash, providedHash) && match[1].length === expected.length ? "apiKey" : null;
}
async function readJson(request) {
  const declaredLength = Number(request.headers.get("content-length") || 0);
  if (declaredLength > MAX_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > MAX_BODY_BYTES) throw Object.assign(new Error("Request body is too large."), { status: 413 });
  try {
    return JSON.parse(text);
  } catch {
    throw Object.assign(new Error("Request body must be valid JSON."), { status: 400 });
  }
}
async function listReminders(env) {
  const result = await env.DB.prepare(
    "SELECT id, title, due_date, notes, done, updated_at FROM reminders ORDER BY done ASC, CASE WHEN due_date = '' THEN 1 ELSE 0 END ASC, due_date ASC, title COLLATE NOCASE ASC"
  ).all();
  return (result.results || []).map(normalizeReminder);
}
async function handlePost(request, env) {
  const payload = await readJson(request);
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return json({ ok: false, error: "INVALID_REQUEST" }, 400);
  const action = payload.action;
  if (action === "create" || action === "update") {
    const reminder = payload.reminder;
    const validationError = validateReminder(reminder);
    if (validationError) return json({ ok: false, error: "VALIDATION_ERROR", message: validationError }, 400);
    const now = new Date().toISOString();
    const dueDate = reminder.dueDate || "";
    const notes = reminder.notes || "";
    if (action === "create") {
      const result = await env.DB.prepare(
        "INSERT INTO reminders (id, title, due_date, notes, done, updated_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
      ).bind(reminder.id, reminder.title.trim(), dueDate, notes, reminder.done ? 1 : 0, now, now).run();
      if (!result.success) return json({ ok: false, error: "DATABASE_ERROR" }, 500);
      return json({ ok: true, reminder: { ...reminder, title: reminder.title.trim(), dueDate, notes, updatedAt: now } }, 201);
    }
    const result = await env.DB.prepare(
      "UPDATE reminders SET title = ?, due_date = ?, notes = ?, done = ?, updated_at = ? WHERE id = ?"
    ).bind(reminder.title.trim(), dueDate, notes, reminder.done ? 1 : 0, now, reminder.id).run();
    if (!result.success) return json({ ok: false, error: "DATABASE_ERROR" }, 500);
    if (!result.meta || result.meta.changes === 0) return json({ ok: false, error: "NOT_FOUND" }, 404);
    return json({ ok: true, reminder: { ...reminder, title: reminder.title.trim(), dueDate, notes, updatedAt: now } });
  }
  if (action === "delete") {
    if (typeof payload.id !== "string" || !ID_RE.test(payload.id)) return json({ ok: false, error: "INVALID_ID" }, 400);
    const result = await env.DB.prepare("DELETE FROM reminders WHERE id = ?").bind(payload.id).run();
    if (!result.success) return json({ ok: false, error: "DATABASE_ERROR" }, 500);
    if (!result.meta || result.meta.changes === 0) return json({ ok: false, error: "NOT_FOUND" }, 404);
    return json({ ok: true, deleted: true, id: payload.id });
  }
  return json({ ok: false, error: "UNKNOWN_ACTION" }, 400);
}

async function login(request, env) {
  if (!sameOrigin(request)) return json({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
  if (!env.WEB_USERNAME || !env.WEB_PASSWORD || !env.SESSION_SECRET) return json({ ok: false, error: "WEB_LOGIN_NOT_CONFIGURED" }, 503);
  const now = Math.floor(Date.now() / 1000);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipHash = bytesToBase64Url(await sha256(`${env.SESSION_SECRET}:${ip}`));
  const record = await env.DB.prepare("SELECT window_started_at, attempts FROM web_login_attempts WHERE ip_hash = ?").bind(ipHash).first();
  if (record && now - record.window_started_at < LOGIN_WINDOW_SECONDS && record.attempts >= LOGIN_MAX_ATTEMPTS) {
    return json({ ok: false, error: "TOO_MANY_ATTEMPTS", message: "Too many login attempts. Please wait 15 minutes and try again." }, 429, { "retry-after": String(Math.max(1, LOGIN_WINDOW_SECONDS - (now - record.window_started_at))) });
  }
  let payload;
  try { payload = await readJson(request); } catch (error) {
    return json({ ok: false, error: error.status === 413 ? "BODY_TOO_LARGE" : "INVALID_JSON" }, error.status || 400);
  }
  const username = typeof payload?.username === "string" ? payload.username : "";
  const password = typeof payload?.password === "string" ? payload.password : "";
  const [expectedUser, providedUser, expectedPassword, providedPassword] = await Promise.all([
    sha256(env.WEB_USERNAME), sha256(username), sha256(env.WEB_PASSWORD), sha256(password),
  ]);
  const valid = constantTimeEqual(expectedUser, providedUser) && constantTimeEqual(expectedPassword, providedPassword) && username.length === env.WEB_USERNAME.length && password.length === env.WEB_PASSWORD.length;
  if (!valid) {
    if (record && now - record.window_started_at < LOGIN_WINDOW_SECONDS) {
      await env.DB.prepare("UPDATE web_login_attempts SET attempts = attempts + 1 WHERE ip_hash = ?").bind(ipHash).run();
    } else {
      await env.DB.prepare("INSERT INTO web_login_attempts (ip_hash, window_started_at, attempts) VALUES (?, ?, 1) ON CONFLICT(ip_hash) DO UPDATE SET window_started_at = excluded.window_started_at, attempts = 1").bind(ipHash, now).run();
    }
    return json({ ok: false, error: "INVALID_CREDENTIALS", message: "Incorrect username or password." }, 401);
  }
  await env.DB.prepare("DELETE FROM web_login_attempts WHERE ip_hash = ?").bind(ipHash).run();
  const token = await signSession({ u: env.WEB_USERNAME, exp: now + SESSION_SECONDS, n: crypto.randomUUID() }, env.SESSION_SECRET);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(token) });
}

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    const url = new URL(request.url);
    if (request.method === "OPTIONS" && url.pathname.startsWith("/api/")) return new Response(null, { status: 204, headers: cors });

    if (url.pathname === "/api/auth/login") {
      if (request.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
      if (!env.DB) return json({ ok: false, error: "SERVER_NOT_CONFIGURED" }, 503);
      try { return await login(request, env); }
      catch { return json({ ok: false, error: "INTERNAL_ERROR" }, 500); }
    }
    if (url.pathname === "/api/auth/session") {
      if (request.method !== "GET") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
      return json({ ok: true, authenticated: await sessionAuthorized(request, env) });
    }
    if (url.pathname === "/api/auth/logout") {
      if (request.method !== "POST") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405);
      if (!sameOrigin(request)) return json({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
      return json({ ok: true }, 200, { "set-cookie": sessionCookie("", 0) });
    }

    if (url.pathname === "/api/health" || url.pathname === "/api/reminders") {
      if (!env.DB) return json({ ok: false, error: "SERVER_NOT_CONFIGURED" }, 503, cors);
      const authType = await authorized(request, env);
      if (!authType) return json({ ok: false, error: "UNAUTHORIZED" }, 401, cors);
      if (authType === "session" && (request.method !== "GET" && !sameOrigin(request))) {
        return json({ ok: false, error: "ORIGIN_NOT_ALLOWED" }, 403);
      }
      try {
        if (url.pathname === "/api/health") {
          if (request.method !== "GET") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, cors);
          return json({ ok: true, service: "modular-dashboard-reminders", apiVersion: 1 }, 200, cors);
        }
        if (request.method === "GET") return json({ ok: true, reminders: await listReminders(env) }, 200, cors);
        if (request.method === "POST") {
          const response = await handlePost(request, env);
          const headers = new Headers(response.headers);
          for (const [key, value] of Object.entries(cors)) headers.set(key, value);
          return new Response(response.body, { status: response.status, headers });
        }
        return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, cors);
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : 500;
        return json({ ok: false, error: status === 400 ? "INVALID_JSON" : status === 413 ? "BODY_TOO_LARGE" : "INTERNAL_ERROR" }, status, cors);
      }
    }

    // Serve the Safari website from the same Worker origin as its API.
    if (url.pathname.startsWith("/api/")) return json({ ok: false, error: "NOT_FOUND" }, 404, cors);
    if (env.ASSETS) {
      const assetResponse = await env.ASSETS.fetch(request);
      const headers = new Headers(assetResponse.headers);
      headers.set("x-content-type-options", "nosniff");
      headers.set("referrer-policy", "no-referrer");
      headers.set("x-frame-options", "DENY");
      headers.set("permissions-policy", "camera=(), microphone=(), geolocation=()");
      headers.set("content-security-policy", "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; object-src 'none'; upgrade-insecure-requests");
      return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
    }
    return json({ ok: false, error: "NOT_FOUND" }, 404, cors);
  },
};
