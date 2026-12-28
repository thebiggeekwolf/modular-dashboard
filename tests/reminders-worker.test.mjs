import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/reminders-worker/src/index.js';

class FakeD1 {
  constructor() { this.rows = new Map(); }
  prepare(sql) {
    const statement = { sql, values: [], bind(...values) { this.values = values; return this; } };
    statement.all = async () => ({ results: [...this.rows.values()].sort((a,b) => Number(a.done)-Number(b.done) || (a.due_date || '9999').localeCompare(b.due_date || '9999') || a.title.localeCompare(b.title)) });
    statement.run = async () => {
      const v = statement.values;
      if (sql.startsWith('INSERT INTO reminders')) {
        if (this.rows.has(v[0])) return { success:false, meta:{changes:0} };
        this.rows.set(v[0], { id:v[0], title:v[1], due_date:v[2], notes:v[3], done:v[4], updated_at:v[5], created_at:v[6] });
        return { success:true, meta:{changes:1} };
      }
      if (sql.startsWith('UPDATE reminders')) {
        const old = this.rows.get(v[5]);
        if (!old) return { success:true, meta:{changes:0} };
        this.rows.set(v[5], { ...old, title:v[0], due_date:v[1], notes:v[2], done:v[3], updated_at:v[4] });
        return { success:true, meta:{changes:1} };
      }
      if (sql.startsWith('DELETE FROM reminders')) {
        const existed = this.rows.delete(v[0]);
        return { success:true, meta:{changes:existed ? 1 : 0} };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    };
    return statement;
  }
}
const env = () => ({ DB:new FakeD1(), REMINDERS_API_KEY:'test-key-for-unit-tests-only' });
const req = (path, { method='GET', key='test-key-for-unit-tests-only', body, headers={} }={}) => new Request(`https://example.workers.dev${path}`, { method, headers:{ ...(key ? { Authorization:`Bearer ${key}` } : {}), ...headers, ...(body === undefined ? {} : { 'Content-Type':'application/json' }) }, body:body === undefined ? undefined : JSON.stringify(body) });
const data = async response => response.json();

test('requires bearer key for health and reminders', async () => {
  const response = await worker.fetch(req('/api/health',{key:''}), env());
  assert.equal(response.status,401);
  assert.equal((await data(response)).error,'UNAUTHORIZED');
});

test('health endpoint confirms configured service with correct key', async () => {
  const response = await worker.fetch(req('/api/health'), env());
  assert.equal(response.status,200);
  assert.equal((await data(response)).apiVersion,1);
});

test('creates, lists, updates and deletes an individual reminder', async () => {
  const e = env();
  const reminder = { id:'R-1', title:'Misa Las Piedras', dueDate:'2027-01-01', notes:'11:30 am', done:false, updatedAt:'' };
  const created = await worker.fetch(req('/api/reminders',{method:'POST',body:{action:'create',reminder}}),e);
  assert.equal(created.status,201);
  assert.equal((await data(created)).reminder.id,'R-1');
  const listed = await worker.fetch(req('/api/reminders'),e);
  assert.equal((await data(listed)).reminders.length,1);
  const updated = await worker.fetch(req('/api/reminders',{method:'POST',body:{action:'update',reminder:{...reminder,done:true}}}),e);
  assert.equal(updated.status,200);
  assert.equal((await data(await worker.fetch(req('/api/reminders'),e))).reminders[0].done,true);
  const deleted = await worker.fetch(req('/api/reminders',{method:'POST',body:{action:'delete',id:'R-1'}}),e);
  assert.equal((await data(deleted)).deleted,true);
  assert.equal((await data(await worker.fetch(req('/api/reminders'),e))).reminders.length,0);
});

test('rejects invalid dates and invalid methods', async () => {
  const e = env();
  const bad = await worker.fetch(req('/api/reminders',{method:'POST',body:{action:'create',reminder:{id:'R-2',title:'Bad date',dueDate:'2027-02-30',notes:'',done:false}}}),e);
  assert.equal(bad.status,400);
  const method = await worker.fetch(req('/api/reminders',{method:'PUT'}),e);
  assert.equal(method.status,405);
});

test('handles CORS preflight without exposing data', async () => {
  const response = await worker.fetch(new Request('https://example.workers.dev/api/reminders',{method:'OPTIONS',headers:{Origin:'https://dashboard.example'}}),env());
  assert.equal(response.status,204);
  assert.equal(response.headers.get('access-control-allow-origin'),'https://dashboard.example');
});
