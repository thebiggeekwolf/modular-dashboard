/** Pure, testable policy helpers shared by the module host and its unit tests. */
export function networkPermissionHostname(permission) {
  if (typeof permission !== "string" || !permission.startsWith("network:")) return null;
  const hostname = permission.slice("network:".length).toLowerCase();
  if (!hostname || hostname.length > 253 || hostname.endsWith(".")) return null;
  const labels = hostname.split(".");
  if (labels.length < 2 || labels.some((label) =>
    label.length < 1 || label.length > 63 ||
    !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/.test(label)
  )) return null;
  if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)) return null;
  return hostname;
}

export function deriveNetworkPolicy(declaredPermissions, grantedPermissions) {
  const declared = new Set(declaredPermissions);
  const granted = new Set(grantedPermissions);
  const effective = [...declared].filter((permission) => granted.has(permission));
  const allowAnyHttps = effective.includes("network:limited");
  const allowedHosts = [...new Set(effective.map(networkPermissionHostname).filter(Boolean))];
  return { allowAnyHttps, allowedHosts };
}

/** Validates an initial request URL or every redirect target. */
export function validateHttpsUrl(rawUrl, allowedHosts, allowAnyHttps = false) {
  if (typeof rawUrl !== "string" || rawUrl.length < 1 || rawUrl.length > 8192) {
    throw Object.assign(new Error("A valid request URL is required."), { code: "INVALID_URL" });
  }
  let url;
  try { url = new URL(rawUrl); }
  catch { throw Object.assign(new Error("The request URL is malformed."), { code: "INVALID_URL" }); }
  const hostname = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || !hostname || url.username || url.password || url.hash ||
      (url.port !== "" && url.port !== "443") || hostname.endsWith(".") ||
      hostname.startsWith("[") || /^(?:\d{1,3}\.){3}\d{1,3}$/.test(hostname)) {
    throw Object.assign(new Error("Only standard-port HTTPS URLs without credentials or fragments are allowed."), { code: "INVALID_URL" });
  }
  if (!allowAnyHttps && !allowedHosts.includes(hostname)) {
    throw Object.assign(new Error("This module has not been granted network access to that host."), { code: "PERMISSION_DENIED" });
  }
  return url;
}

export function sanitizeHttpRequest(input, policy) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw Object.assign(new Error("The HTTP request must be an object."), { code: "INVALID_REQUEST" });
  }
  const method = input.method === undefined ? "GET" : input.method;
  if (method !== "GET" && method !== "POST") {
    throw Object.assign(new Error("Only GET and POST are supported."), { code: "INVALID_METHOD" });
  }
  const url = validateHttpsUrl(input.url, policy.allowedHosts, policy.allowAnyHttps);
  const headers = {};
  const sourceHeaders = input.headers === undefined ? {} : input.headers;
  if (!sourceHeaders || typeof sourceHeaders !== "object" || Array.isArray(sourceHeaders)) {
    throw Object.assign(new Error("Request headers must be an object."), { code: "INVALID_HEADERS" });
  }
  const entries = Object.entries(sourceHeaders);
  if (entries.length > 32) throw Object.assign(new Error("Too many request headers."), { code: "INVALID_HEADERS" });
  const forbidden = new Set(["host", "connection", "content-length", "transfer-encoding", "proxy-authorization", "proxy-connection", "upgrade", "accept-encoding"]);
  for (const [name, value] of entries) {
    if (!/^[!#$%&'*+.^_`|~0-9A-Za-z-]{1,100}$/.test(name) || typeof value !== "string" || value.length > 8192 || /[\r\n\0]/.test(value) || forbidden.has(name.toLowerCase())) {
      throw Object.assign(new Error("A request header is invalid or not allowed."), { code: "INVALID_HEADERS" });
    }
    headers[name] = value;
  }
  let body;
  if (input.body !== undefined && input.body !== null) {
    if (typeof input.body !== "string" || new TextEncoder().encode(input.body).length > 1024 * 1024) {
      throw Object.assign(new Error("Request body must be text no larger than 1 MiB."), { code: "INVALID_BODY" });
    }
    if (method === "GET") throw Object.assign(new Error("GET requests cannot include a body."), { code: "INVALID_BODY" });
    body = input.body;
  }
  const requestedTimeout = Number(input.timeoutMs);
  const timeoutMs = Number.isFinite(requestedTimeout) && requestedTimeout > 0
    ? Math.min(Math.max(Math.floor(requestedTimeout), 1000), 30000) : 20000;
  const responseType = input.responseType === undefined ? "text" : input.responseType;
  if (responseType !== "text" && responseType !== "json") {
    throw Object.assign(new Error("responseType must be 'text' or 'json'."), { code: "INVALID_RESPONSE_TYPE" });
  }
  return { url: url.href, method, headers, ...(body !== undefined ? { body } : {}), timeoutMs, responseType };
}

/** Shared response-settlement logic used by the injected module bridge and concurrency tests. */
export function settleHttpResponse(pendingHttp, message) {
  const request = pendingHttp.get(message.requestId);
  if (!request) return false;
  pendingHttp.delete(message.requestId);
  clearTimeout(request.timeout);
  if (!message.ok) {
    request.reject(Object.assign(new Error(message.error || "HTTPS request failed."), { code: message.code || "NETWORK_ERROR" }));
    return true;
  }
  const response = message.data;
  if (request.responseType === "json" && response && response.ok === true) {
    try { response.data = JSON.parse(response.body); }
    catch {
      request.reject(Object.assign(new Error("The server returned invalid JSON."), { code: "INVALID_JSON" }));
      return true;
    }
  }
  request.resolve(response);
  return true;
}
