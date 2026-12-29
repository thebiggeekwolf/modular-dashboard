import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/reminders-worker/src/index.js';

class FakeD1 {
  constructor() { this.attempts = new Map(); this.reminders = new Map(); }
  prepare(sql) {
    const statement = { sql, values: [], bind(...values) { this.values = values; return this; } };
    statement.first = async () => {
      if (sql.includes('FROM web_login_attempts')) return this.attempts.get(statement.values[0]) || null;
      return null;
    };
    statement.all = async () => ({ results: [...this.reminders.values()] });
    statement.run = async () => {
      const v = statement.values;
      if (sql.startsWith('INSERT INTO web_login_attempts')) {
        this.attempts.set(v[0], { ip_hash: v[0], window_started_at: v[1], attempts: v[2] });
        return { success: true, meta: { changes: 1 } };
      }
      if (sql.startsWith('UPDATE web_login_attempts SET attempts')) {
        const row = this.attempts.get(v[0]);
        if (row) row.attempts += 1;
        return { success: true, meta: { changes: row ? 1 : 0 } };
      }
      if (sql.startsWith('DELETE FROM web_login_attempts')) {
        const existed = this.attempts.delete(v[0]);
        return { success: true, meta: { changes: existed ? 1 : 0 } };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    };
    return statement;
  }
}
const env = () => ({ DB: new FakeD1(), REMINDERS_API_KEY: 'existing-module-key', WEB_USERNAME: 'test-user', WEB_PASSWORD: 'a-long-test-password', SESSION_SECRET: 'test-session-secret-that-is-long-enough' });
const jsonRequest = (path, body, extra = {}) => new Request(`https://example.workers.dev${path}`, { method: 'POST', headers: { Origin: 'https://example.workers.dev', 'Content-Type': 'application/json', ...extra }, body: JSON.stringify(body) });
const parse = response => response.json();

test('website login issues a secure session cookie and session can access reminders', async () => {
  const e = env();
  const loginResponse = await worker.fetch(jsonRequest('/api/auth/login', { username: 'test-user', password: 'a-long-test-password' }), e);
  assert.equal(loginResponse.status, 200);
  const cookieHeader = loginResponse.headers.get('set-cookie');
  assert.match(cookieHeader, /HttpOnly/);
  assert.match(cookieHeader, /Secure/);
  assert.match(cookieHeader, /SameSite=Strict/);
  const cookie = cookieHeader.split(';')[0];
  const session = await worker.fetch(new Request('https://example.workers.dev/api/auth/session', { headers: { Cookie: cookie } }), e);
  assert.equal((await parse(session)).authenticated, true);
  const reminders = await worker.fetch(new Request('https://example.workers.dev/api/reminders', { headers: { Cookie: cookie } }), e);
  assert.equal(reminders.status, 200);
  assert.deepEqual((await parse(reminders)).reminders, []);
});

test('website login rejects incorrect credentials and cross-origin login', async () => {
  const e = env();
  const bad = await worker.fetch(jsonRequest('/api/auth/login', { username: 'test-user', password: 'wrong-password' }), e);
  assert.equal(bad.status, 401);
  const cross = await worker.fetch(jsonRequest('/api/auth/login', { username: 'test-user', password: 'a-long-test-password' }, { Origin: 'https://attacker.example' }), e);
  assert.equal(cross.status, 403);
});
