'use strict';
const test = require('node:test');
const assert = require('node:assert');
const os = require('os');
const path = require('path');
process.env.DATA_FILE = path.join(os.tmpdir(), `rosterline-${process.pid}.json`);
const http = require('http');
const { handle } = require('../src/server');

let base, srv;
test.before(() => new Promise((ok) => { srv = http.createServer(handle).listen(0, () => { base = `http://localhost:${srv.address().port}`; ok(); }); }));
test.after(() => srv.close());
const call = async (method, url, body) => {
  const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, body: await r.json() };
};
const M = '2026-12';

test('sample data has 30+ employees and ~80% single-resource brands', async () => {
  const { body } = await call('GET', `/api/state?month=${M}`);
  assert.ok(body.db.employees.length >= 30);
  const single = body.db.brands.filter((b) => new Set(body.db.assignments.filter((a) => body.db.processes.find((p) => p.id === a.processId).brandId === b.id).map((a) => a.empId)).size === 1).length;
  assert.ok(single / body.db.brands.length >= 0.75, `single-resource share ${single}/${body.db.brands.length}`);
});

test('every employee has their weekly off and no one exceeds the consecutive-day limit', async () => {
  const { body } = await call('POST', '/api/roster/generate', { month: M, plan: 'balanced' });
  assert.equal(body.issues.filter((i) => i.type === 'WEEKLY_OFF' || i.type === 'STREAK').length, 0);
});

test('leave on a sole-resource 365-day brand is flagged, previewed and resolvable by a backup', async () => {
  const state = (await call('GET', `/api/state?month=${M}`)).body;
  const lumora = state.db.employees.find((e) => e.name === 'Aditi Rao'); // sole owner of Lumora CS (365d), already on leave 10-11 Dec
  const bhavna = state.db.employees.find((e) => e.name === 'Bhavna Shah'); // sole owner of Glowbar CS (365d)
  const glow = state.db.processes.find((p) => p.name === 'Customer Support' && state.empsOf[p.id].length === 1 && state.empsOf[p.id][0] === bhavna.id && p.calendar === 'all365');
  const day = state.days.find((d, i) => state.status[bhavna.id][i] === 'W' && !state.roster.covers.some((x) => x.processId === glow.id && x.date === d));
  const change = { kind: 'avail', empId: bhavna.id, from: day, to: day, type: 'L' };
  const pv = (await call('POST', '/api/changes/preview', { month: M, change })).body;
  assert.ok(pv.newGaps.length > 0, 'leave should open a gap');
  assert.ok(pv.remaining.length < pv.newGaps.length, 'repair should resolve at least some via backups');
  const before = state.stats.gaps;
  const applied = (await call('POST', '/api/changes/apply', { month: M, change, repair: false })).body;
  assert.ok(applied.stats.gaps > before, 'gap flagged after apply without repair');
  assert.ok(lumora);
});

test('publish needs acknowledgement while errors are open', async () => {
  const { body: s } = await call('GET', `/api/state?month=${M}`);
  if (s.stats.errors === 0) return;
  assert.equal((await call('POST', '/api/roster/publish', { month: M })).status, 409);
  assert.equal((await call('POST', '/api/roster/publish', { month: M, acknowledge: true })).status, 200);
});

test('rejects bad input', async () => {
  assert.equal((await call('GET', '/api/state?month=nope')).status, 400);
  assert.equal((await call('POST', '/api/absences', { empId: 'x', date: '2026-12-01', type: 'L', month: M })).status, 400);
});
