import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../src/index.js';

class FakeDB {
  constructor() { this.rows = new Map(); }
  prepare(sql) {
    const db = this;
    let args = [];
    return {
      bind(...values) { args = values; return this; },
      async all() {
        const rows = [...db.rows.values()].filter((row) => row.published === 1);
        const latest = new Map();
        for (const row of rows) {
          const old = latest.get(row.id);
          if (!old || row.created_at > old.created_at) latest.set(row.id, row);
        }
        return { results: [...latest.values()].map((row) => ({
          id: row.id, version: row.version, name: row.name, author: row.author,
          description: row.description, sha256: row.sha256, sizeBytes: row.size_bytes,
          createdAt: row.created_at
        })) };
      },
      async first() { return db.rows.get(`${args[0]}@${args[1]}`) ?? null; },
      async run() {
        const [id, version, name, author, description, object_key, sha256, size_bytes, created_at] = args;
        db.rows.set(`${id}@${version}`, { id, version, name, author, description, object_key, sha256, size_bytes, created_at, published: 1 });
        return { success: true };
      }
    };
  }
}
class FakeR2 {
  constructor() { this.objects = new Map(); }
  async put(key, value, options) { this.objects.set(key, { bytes: new Uint8Array(value), options }); }
  async get(key) {
    const item = this.objects.get(key);
    if (!item) return null;
    return { body: new Blob([item.bytes]).stream() };
  }
}
function env(token = 'x'.repeat(40)) { return { APP_STORE_DB: new FakeDB(), APP_STORE_BUCKET: new FakeR2(), ASSETS: { fetch: async () => new Response('asset') }, APP_STORE_ADMIN_TOKEN: token }; }
function req(path, options = {}) { return new Request(`https://store.test${path}`, options); }
function formRequest(token, { id = 'example.weather', version = '1.0.0', name = 'Example Weather', author = 'Test', description = 'Weather module', bytes = [0x50, 0x4b, 0x03, 0x04] } = {}) {
  const form = new FormData();
  form.set('id', id); form.set('version', version); form.set('name', name); form.set('author', author); form.set('description', description);
  form.set('package', new Blob([new Uint8Array(bytes)], { type: 'application/zip' }), `${id}.zip`);
  return req('/api/admin/modules', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: form });
}

test('health endpoint is public', async () => {
  const response = await worker.fetch(req('/api/health'), env());
  assert.equal(response.status, 200);
  assert.equal((await response.json()).ok, true);
});

test('catalog is public and empty initially', async () => {
  const response = await worker.fetch(req('/api/catalog'), env());
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).modules, []);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
});

test('upload requires administrator authentication', async () => {
  const e = env();
  const response = await worker.fetch(formRequest('wrong-token'), e);
  assert.equal(response.status, 401);
  assert.equal(e.APP_STORE_DB.rows.size, 0);
});

test('upload publishes metadata and download verifies integrity metadata', async () => {
  const e = env();
  const response = await worker.fetch(formRequest(e.APP_STORE_ADMIN_TOKEN), e);
  assert.equal(response.status, 201);
  const published = await response.json();
  assert.equal(published.module.id, 'example.weather');
  assert.match(published.module.sha256, /^[a-f0-9]{64}$/);

  const catalogResponse = await worker.fetch(req('/api/catalog'), e);
  const catalog = await catalogResponse.json();
  assert.equal(catalog.modules.length, 1);
  assert.equal(catalog.modules[0].downloadPath, '/api/modules/example.weather/1.0.0/download');

  const download = await worker.fetch(req(catalog.modules[0].downloadPath), e);
  assert.equal(download.status, 200);
  assert.equal(download.headers.get('content-type'), 'application/zip');
  assert.equal(download.headers.get('x-module-sha256'), published.module.sha256);
  assert.deepEqual([...new Uint8Array(await download.arrayBuffer())], [0x50, 0x4b, 0x03, 0x04]);
});

test('upload rejects unsafe identifiers, invalid versions, and non-ZIP data', async () => {
  const e = env();
  assert.equal((await worker.fetch(formRequest(e.APP_STORE_ADMIN_TOKEN, { id: '../escape' }), e)).status, 400);
  assert.equal((await worker.fetch(formRequest(e.APP_STORE_ADMIN_TOKEN, { version: 'latest' }), e)).status, 400);
  assert.equal((await worker.fetch(formRequest(e.APP_STORE_ADMIN_TOKEN, { bytes: [0x41, 0x42, 0x43, 0x44] }), e)).status, 400);
});

test('download rejects unknown packages and malformed paths', async () => {
  const e = env();
  assert.equal((await worker.fetch(req('/api/modules/unknown.module/1.0.0/download'), e)).status, 404);
  assert.equal((await worker.fetch(req('/api/modules/../x/1.0.0/download'), e)).status, 404);
});

test('publishing fails closed if the administrator token is not configured', async () => {
  const e = env('');
  const response = await worker.fetch(formRequest('x'.repeat(40)), e);
  assert.equal(response.status, 503);
  assert.equal(e.APP_STORE_DB.rows.size, 0);
});

test('API rejects plain HTTP and protects the publisher page with security headers', async () => {
  const e = env();
  const insecure = await worker.fetch(new Request('http://store.test/api/catalog'), e);
  assert.equal(insecure.status, 400);
  const admin = await worker.fetch(req('/admin'), e);
  assert.equal(admin.status, 200);
  assert.match(admin.headers.get('content-security-policy') ?? '', /connect-src 'self'/);
  assert.equal(admin.headers.get('x-frame-options'), 'DENY');
});
