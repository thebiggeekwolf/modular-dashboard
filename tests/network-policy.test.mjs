import test from "node:test";
import assert from "node:assert/strict";
import { deriveNetworkPolicy, networkPermissionHostname, sanitizeHttpRequest, settleHttpResponse, validateHttpsUrl } from "../apps/mobile/src/network-policy.js";

const declared = ["network:script.google.com", "network:script.googleusercontent.com"];
const granted = [...declared];

test("authorized GET request is accepted for an exactly granted host", () => {
  const policy = deriveNetworkPolicy(declared, granted);
  const request = sanitizeHttpRequest({ url: "https://script.google.com/macros/s/deployment/exec?action=list", method: "GET", headers: { Accept: "application/json" } }, policy);
  assert.equal(new URL(request.url).hostname, "script.google.com");
  assert.equal(request.method, "GET");
});

test("authorized JSON POST request is accepted and bounded", () => {
  const policy = deriveNetworkPolicy(declared, granted);
  const body = JSON.stringify({ action: "replace", reminders: [{ id: "R-001", title: "Test" }] });
  const request = sanitizeHttpRequest({ url: "https://script.google.com/macros/s/deployment/exec", method: "POST", headers: { "Content-Type": "application/json" }, body, timeoutMs: 90000 }, policy);
  assert.equal(request.body, body);
  assert.equal(request.timeoutMs, 30000);
});

test("missing or revoked host permission denies a request", () => {
  const policy = deriveNetworkPolicy(declared, ["network:script.google.com"]);
  assert.throws(() => validateHttpsUrl("https://script.googleusercontent.com/result", policy.allowedHosts, policy.allowAnyHttps), { code: "PERMISSION_DENIED" });
  assert.throws(() => validateHttpsUrl("https://script.google.com/exec", [], false), { code: "PERMISSION_DENIED" });
});

test("exact host matching rejects misleading names, ports, and protocols", () => {
  const policy = deriveNetworkPolicy(declared, granted);
  for (const url of [
    "https://script.google.com.evil.example/exec",
    "https://evilscript.google.com/exec",
    "https://script.google.com:8443/exec",
    "http://script.google.com/exec",
    "https://user@script.google.com/exec",
    "https://script.google.com./exec"
  ]) assert.throws(() => validateHttpsUrl(url, policy.allowedHosts, policy.allowAnyHttps), undefined, url);
  assert.equal(networkPermissionHostname("network:script.google.com"), "script.google.com");
  assert.equal(networkPermissionHostname("network:https://script.google.com"), null);
});

test("redirect destinations are checked with the same exact-host policy", () => {
  const policy = deriveNetworkPolicy(declared, granted);
  assert.equal(validateHttpsUrl("https://script.googleusercontent.com/macros/echo?user_content_key=opaque", policy.allowedHosts, false).hostname, "script.googleusercontent.com");
  assert.throws(() => validateHttpsUrl("https://evil.example/redirect", policy.allowedHosts, false), { code: "PERMISSION_DENIED" });
});

test("legacy network:limited is broad only when both declared and granted", () => {
  assert.equal(deriveNetworkPolicy(["network:limited"], []).allowAnyHttps, false);
  const policy = deriveNetworkPolicy(["network:limited"], ["network:limited"]);
  assert.equal(policy.allowAnyHttps, true);
  assert.equal(validateHttpsUrl("https://api.example.org/path", policy.allowedHosts, policy.allowAnyHttps).hostname, "api.example.org");
});

test("malformed request options and unsafe headers are rejected", () => {
  const policy = deriveNetworkPolicy(declared, granted);
  assert.throws(() => sanitizeHttpRequest({ url: "https://script.google.com/", method: "DELETE" }, policy), { code: "INVALID_METHOD" });
  assert.throws(() => sanitizeHttpRequest({ url: "https://script.google.com/", method: "GET", body: "x" }, policy), { code: "INVALID_BODY" });
  assert.throws(() => sanitizeHttpRequest({ url: "https://script.google.com/", headers: { Host: "evil.example" } }, policy), { code: "INVALID_HEADERS" });
  assert.throws(() => sanitizeHttpRequest({ url: "https://script.google.com/", headers: { "Accept-Encoding": "gzip" } }, policy), { code: "INVALID_HEADERS" });
});


test("concurrent requests correlate responses by unique request ID", async () => {
  const pending = new Map();
  const received = [];
  const request = (id) => new Promise((resolve, reject) => pending.set(id, { resolve, reject, timeout: setTimeout(() => {}, 10000), responseType: "text" }));
  const first = request("req-1").then(value => received.push(["req-1", value.body]));
  const second = request("req-2").then(value => received.push(["req-2", value.body]));
  settleHttpResponse(pending, { requestId: "req-2", ok: true, data: { status: 200, ok: true, body: "second" } });
  settleHttpResponse(pending, { requestId: "req-1", ok: true, data: { status: 200, ok: true, body: "first" } });
  await Promise.all([first, second]);
  assert.deepEqual(received, [["req-2", "second"], ["req-1", "first"]]);
});

test("JSON response parsing rejects malformed JSON without losing request correlation", async () => {
  const pending = new Map();
  const promise = new Promise((resolve, reject) => pending.set("json-1", { resolve, reject, timeout: setTimeout(() => {}, 10000), responseType: "json" }));
  settleHttpResponse(pending, { requestId: "json-1", ok: true, data: { status: 200, ok: true, body: "{bad json" } });
  await assert.rejects(promise, { code: "INVALID_JSON" });
  assert.equal(pending.has("json-1"), false);
});
