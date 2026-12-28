const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "cache-control": "no-store",
  "x-content-type-options": "nosniff",
};
const MAX_BODY_BYTES = 16 * 1024;
const ID_RE = /^[A-Za-z0-9._:-]{1,80}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...JSON_HEADERS, ...extraHeaders },
  });
}

function corsHeaders(request) {
  // The API uses an explicit bearer key, not cookies. CORS is not authentication.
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

async function authorized(request, env) {
  const expected = typeof env.REMINDERS_API_KEY === "string" ? env.REMINDERS_API_KEY : "";
  const header = request.headers.get("Authorization") || "";
  const match = /^Bearer ([^\s]+)$/.exec(header);
  if (!expected || !match) return false;
  const encoder = new TextEncoder();
  const [expectedHash, providedHash] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
    crypto.subtle.digest("SHA-256", encoder.encode(match[1])),
  ]);
  const a = new Uint8Array(expectedHash);
  const b = new Uint8Array(providedHash);
  let difference = 0;
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i];
  return difference === 0 && match[1].length === expected.length;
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

export default {
  async fetch(request, env) {
    const cors = corsHeaders(request);
    const url = new URL(request.url);
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
    if (url.pathname !== "/api/health" && url.pathname !== "/api/reminders") {
      return json({ ok: false, error: "NOT_FOUND" }, 404, cors);
    }
    if (!env.DB || typeof env.REMINDERS_API_KEY !== "string" || !env.REMINDERS_API_KEY) {
      return json({ ok: false, error: "SERVER_NOT_CONFIGURED" }, 503, cors);
    }
    if (!(await authorized(request, env))) return json({ ok: false, error: "UNAUTHORIZED" }, 401, cors);
    try {
      if (url.pathname === "/api/health") {
        if (request.method !== "GET") return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, cors);
        return json({ ok: true, service: "modular-dashboard-reminders", apiVersion: 1 }, 200, cors);
      }
      if (request.method === "GET") return json({ ok: true, reminders: await listReminders(env) }, 200, cors);
      if (request.method === "POST") return await handlePost(request, env).then(response => {
        const headers = new Headers(response.headers);
        for (const [key, value] of Object.entries(cors)) headers.set(key, value);
        return new Response(response.body, { status: response.status, headers });
      });
      return json({ ok: false, error: "METHOD_NOT_ALLOWED" }, 405, cors);
    } catch (error) {
      const status = Number.isInteger(error?.status) ? error.status : 500;
      return json({ ok: false, error: status === 400 ? "INVALID_JSON" : status === 413 ? "BODY_TOO_LARGE" : "INTERNAL_ERROR" }, status, cors);
    }
  },
};
