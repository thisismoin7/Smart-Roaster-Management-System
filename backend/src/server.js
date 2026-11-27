'use strict';
/* Rosterline API. Plain node:http, no dependencies. All scheduling decisions come from engine.js;
 * this file only validates input, persists state to one JSON file, and returns a view model.
 * shortcut: single JSON file store, fine for one team; swap load/save for a database past ~100 employees. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const E = require('./engine');
const S = require('./seed');

const PORT = process.env.PORT || 3001;
const FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'store.json');
const DIST = path.join(__dirname, '..', '..', 'frontend', 'dist');

let st; // { db, rosters: {month: roster}, published: {month: snapshot}, log: [] }
const uid = (p) => p + '_' + Math.random().toString(36).slice(2, 8);
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function save() {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE + '.tmp', JSON.stringify(st));
  fs.renameSync(FILE + '.tmp', FILE);
}
function reset() {
  const db = S.make();
  st = { db, rosters: { [S.month]: E.generate(db, S.month).roster }, published: {}, log: [] };
  save();
}
function load() {
  try { st = JSON.parse(fs.readFileSync(FILE, 'utf8')); if (!st.db) throw new Error('empty'); } catch (e) { reset(); }
}
function log(text, month) {
  st.log.unshift({ t: Date.now(), text, month, after: !!st.published[month] });
  st.log = st.log.slice(0, 60);
}

class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const bad = (msg, status) => { throw new HttpError(status || 400, msg); };
const need = (cond, msg, status) => { if (!cond) bad(msg, status); };
const isMonth = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(m || '');
const isDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !isNaN(Date.parse(d));
const find = (coll, id) => st.db[coll].find((x) => x.id === id);

/* ---------- view model: everything the UI needs, nothing it must compute itself ---------- */
function view(month) {
  const db = st.db, r = st.rosters[month] || null;
  const c = E.buildCtx(db, month);
  const pub = st.published[month] || null;
  const out = {
    month, db, days: c.days, holidays: Object.fromEntries(c.hol), procsOf: c.procsOf, empsOf: c.empsOf,
    plans: Object.fromEntries(Object.entries(E.PLANS).map(([k, v]) => [k, v.label])),
    presets: Object.fromEntries(Object.entries(E.PRESETS).map(([k, v]) => [k, v.label])),
    log: st.log.slice(0, 12), roster: null, published: null,
  };
  if (!r) return out;
  const a = E.analyze(db, r);
  out.roster = { meta: r.meta, covers: r.covers };
  out.status = Object.fromEntries(db.employees.map((e) => [e.id, c.days.map((d) => E.status(c, r, e.id, d))]));
  out.cov = Object.fromEntries(db.processes.map((p) => [p.id, c.days.map((d) => [a.cov[p.id][d].req, a.cov[p.id][d].have])]));
  out.issues = a.issues; out.gaps = a.gaps; out.stats = a.stats;
  if (pub) {
    const changes = Object.keys(r.wo).filter((k) => !pub.wo[k]).length + Object.keys(pub.wo).filter((k) => !r.wo[k]).length + Math.abs(r.covers.length - pub.covers);
    out.published = { at: pub.at, openErrors: pub.openErrors, changesSince: changes };
  }
  return out;
}
const rosterOf = (month) => { const r = st.rosters[month]; need(r, `No roster for ${month}. Generate one first.`, 404); return r; };
const gapKeys = (month) => new Set(E.analyze(st.db, rosterOf(month)).gaps.map((g) => g.pid + '|' + g.date));
/* Describes the effect of an action on coverage, returned with the view so the UI can toast it. */
function impactNote(month, before) {
  const now = gapKeys(month);
  const added = [...now].filter((k) => !before.has(k)).length, fixed = [...before].filter((k) => !now.has(k)).length;
  return added ? `${plural(added, 'new gap')} created.` : fixed ? `${plural(fixed, 'gap')} resolved.` : 'No coverage impact.';
}
const reply = (month, note) => Object.assign(view(month), note ? { note } : {});

/* ---------- setup CRUD (generic over the four entity collections) ---------- */
const FIELDS = {
  employees: ['name', 'podId', 'weeklyOffs', 'preferredOff', 'skills', 'float'],
  pods: ['name', 'leadId'],
  brands: ['name'],
  processes: ['name', 'type', 'calendar', 'closedWeekdays', 'closedOnHolidays', 'minStaff'],
};
const DEFAULTS = {
  employees: () => ({ id: uid('e'), name: 'New employee', podId: (st.db.pods[0] || {}).id || '', weeklyOffs: 1, preferredOff: [], skills: ['CS'], float: false }),
  pods: () => ({ id: uid('pod'), name: 'New pod', leadId: null }),
  brands: () => ({ id: uid('b'), name: 'New brand' }),
  processes: (b) => ({ id: uid('p'), brandId: b.brandId, name: 'New process', type: 'CS', calendar: 'ex_holidays', closedWeekdays: [], closedOnHolidays: true, minStaff: { def: 1, byWeekday: {} } }),
};
function clean(coll, patch) {
  const o = {};
  FIELDS[coll].forEach((f) => { if (patch[f] !== undefined) o[f] = patch[f]; });
  if (o.weeklyOffs !== undefined) o.weeklyOffs = Math.max(0, Math.min(7, Number(o.weeklyOffs) || 0));
  if (o.name !== undefined) o.name = String(o.name).slice(0, 80);
  if (o.minStaff) {
    o.minStaff = { def: Math.max(0, Number(o.minStaff.def) || 0), byWeekday: Object.fromEntries(Object.entries(o.minStaff.byWeekday || {}).filter(([k, v]) => /^[0-6]$/.test(k) && v !== '' && v != null).map(([k, v]) => [k, Math.max(0, Number(v) || 0)])) };
  }
  if (o.calendar !== undefined) need(E.PRESETS[o.calendar] || o.calendar === 'custom', 'Unknown calendar');
  return o;
}
function remove(coll, id) {
  const db = st.db;
  db[coll] = db[coll].filter((q) => q.id !== id);
  if (coll === 'employees') { db.assignments = db.assignments.filter((x) => x.empId !== id); db.absences = db.absences.filter((x) => x.empId !== id); db.pods.forEach((p) => { if (p.leadId === id) p.leadId = null; }); }
  if (coll === 'processes') db.assignments = db.assignments.filter((x) => x.processId !== id);
  if (coll === 'brands') { const ps = db.processes.filter((p) => p.brandId === id).map((p) => p.id); db.processes = db.processes.filter((p) => p.brandId !== id); db.assignments = db.assignments.filter((x) => !ps.includes(x.processId)); }
  if (coll === 'pods') db.employees.forEach((e) => { if (e.podId === id) e.podId = ''; });
}

/* ---------- what-if changes ---------- */
function dateRange(from, to) {
  need(isDate(from) && isDate(to) && from <= to, 'Pick a valid date range.');
  const out = []; let d = new Date(from + 'T00:00:00Z');
  for (let n = 0; d <= new Date(to + 'T00:00:00Z') && n < 62; n++) { out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 86400000); }
  return out;
}
function mutator(ch) {
  need(ch && ch.kind, 'Missing change');
  if (ch.kind === 'avail') {
    const e = find('employees', ch.empId); need(e, 'Unknown employee');
    need(ch.type === 'L' || ch.type === 'CO', 'Type must be L or CO');
    const dates = dateRange(ch.from, ch.to);
    return { text: `${e.name}: ${ch.type === 'L' ? 'leave' : 'comp-off'} ${ch.from} to ${ch.to}`, fn: (db) => dates.forEach((x) => { db.absences = db.absences.filter((q) => !(q.empId === e.id && q.date === x)); db.absences.push({ id: uid('a'), empId: e.id, date: x, type: ch.type }); }) };
  }
  if (ch.kind === 'req') {
    const p = find('processes', ch.processId); need(p, 'Unknown process');
    const o = clean('processes', { calendar: ch.calendar, minStaff: { def: ch.def, byWeekday: ch.byWeekday } });
    return { text: `Requirement change on ${p.name} (${(find('brands', p.brandId) || {}).name || ''})`, fn: (db) => {
      const q = db.processes.find((x) => x.id === p.id);
      q.calendar = o.calendar; q.closedOnHolidays = E.PRESETS[o.calendar] ? E.PRESETS[o.calendar].ch : q.closedOnHolidays; q.minStaff = o.minStaff;
    } };
  }
  return bad('Unknown change kind');
}
function previewChange(month, ch) {
  const m = mutator(ch), r = rosterOf(month);
  const before = E.analyze(st.db, r);
  const d2 = E.clone(st.db), r2 = E.clone(r);
  m.fn(d2);
  const mid = E.analyze(d2, r2);
  const key = (x) => x.pid + '|' + x.date;
  const had = new Set(before.gaps.map(key));
  const r3 = E.clone(r2);
  const changes = E.repair(d2, r3);
  const fin = E.analyze(d2, r3);
  const row = (an) => (x) => ({ label: E.procLabel(an.c, x.pid), date: x.date, dateLabel: E.fmtDate(x.date), have: x.have, req: x.req });
  return {
    text: m.text,
    newGaps: mid.gaps.filter((x) => !had.has(key(x))).map(row(mid)),
    changes: changes.map((x) => x.text),
    remaining: fin.gaps.filter((x) => !had.has(key(x))).map(row(fin)),
  };
}

/* ---------- routes ---------- */
const routes = [];
const route = (method, pattern, fn) => routes.push({ method, re: new RegExp('^' + pattern.replace(/:(\w+)/g, '(?<$1>[^/]+)') + '$'), fn });
const M = (ctx) => { const m = ctx.q.get('month') || ctx.body.month || S.month; need(isMonth(m), 'month must be YYYY-MM'); return m; };

route('GET', '/api/state', (c) => view(M(c)));
route('POST', '/api/reset', (c) => { reset(); return reply(M(c), 'Sample data restored.'); });
route('PUT', '/api/db', (c) => {
  const o = c.body.db;
  need(o && ['employees', 'processes', 'brands', 'pods', 'assignments'].every((k) => Array.isArray(o[k])), 'JSON must contain employees, processes, brands, pods and assignments arrays.');
  o.holidays = o.holidays || []; o.absences = o.absences || []; o.settings = o.settings || {};
  st = { db: o, rosters: {}, published: {}, log: [] }; save();
  return reply(M(c), 'Data loaded. Generate a roster to continue.');
});
route('PATCH', '/api/settings', (c) => {
  const t = st.db.settings;
  ['maxConsecutive', 'maxCoversPerDay', 'maxProcessesPerDay'].forEach((k) => { if (c.body[k] !== undefined) t[k] = Math.max(k === 'maxCoversPerDay' ? 0 : 1, Number(c.body[k]) || 0); });
  if (c.body.holidayCountsAsRest !== undefined) t.holidayCountsAsRest = !!c.body.holidayCountsAsRest;
  return reply(M(c));
});
for (const coll of Object.keys(FIELDS)) {
  route('POST', `/api/${coll}`, (c) => {
    const o = DEFAULTS[coll](c.body);
    if (coll === 'processes') need(find('brands', c.body.brandId), 'Unknown brand');
    Object.assign(o, clean(coll, c.body));
    st.db[coll].push(o);
    if (coll === 'brands') st.db.processes.push(Object.assign(DEFAULTS.processes({ brandId: o.id }), { name: 'Customer Support' }));
    return reply(M(c));
  });
  route('PATCH', `/api/${coll}/:id`, (c) => { const o = find(coll, c.p.id); need(o, 'Not found', 404); Object.assign(o, clean(coll, c.body)); return reply(M(c)); });
  route('DELETE', `/api/${coll}/:id`, (c) => { need(find(coll, c.p.id), 'Not found', 404); remove(coll, c.p.id); return reply(M(c), 'Removed. Use Repair on the roster to re-balance.'); });
}
route('POST', '/api/assignments', (c) => {
  need(find('employees', c.body.empId) && find('processes', c.body.processId), 'Unknown employee or process');
  if (!st.db.assignments.some((x) => x.empId === c.body.empId && x.processId === c.body.processId)) st.db.assignments.push({ empId: c.body.empId, processId: c.body.processId });
  return reply(M(c));
});
route('DELETE', '/api/assignments/:empId/:processId', (c) => { st.db.assignments = st.db.assignments.filter((x) => !(x.empId === c.p.empId && x.processId === c.p.processId)); return reply(M(c)); });
route('POST', '/api/absences', (c) => {
  const { empId, date, type } = c.body;
  need(find('employees', empId), 'Unknown employee'); need(isDate(date), 'Pick a date'); need(type === 'L' || type === 'CO', 'Type must be L or CO');
  st.db.absences = st.db.absences.filter((x) => !(x.empId === empId && x.date === date));
  st.db.absences.push({ id: uid('a'), empId, date, type });
  return reply(M(c), 'Added. Review the roster banner, then Repair if needed.');
});
route('DELETE', '/api/absences/:id', (c) => { st.db.absences = st.db.absences.filter((x) => x.id !== c.p.id); return reply(M(c)); });
route('POST', '/api/holidays', (c) => {
  const { date, name } = c.body; need(isDate(date) && String(name || '').trim(), 'Enter a date and a name.');
  st.db.holidays = st.db.holidays.filter((h) => h.date !== date); st.db.holidays.push({ date, name: String(name).trim().slice(0, 80) });
  return reply(M(c));
});
route('DELETE', '/api/holidays/:date', (c) => { st.db.holidays = st.db.holidays.filter((h) => h.date !== c.p.date); return reply(M(c)); });

route('POST', '/api/roster/generate', (c) => {
  const month = M(c), plan = c.body.plan || 'balanced';
  need(E.PLANS[plan], 'Unknown plan');
  const res = E.generate(st.db, month, { plan, useBackups: c.body.useBackups !== false });
  st.rosters[month] = res.roster; delete st.published[month];
  const gaps = E.analyze(st.db, res.roster).gaps.length;
  log(`Generated ${month} (${E.PLANS[plan].label})`, month);
  return reply(month, `Generated ${month}: ${Object.keys(res.roster.wo).length} weekly offs, ${res.log.length} backup or shift decisions, ${plural(gaps, 'gap')} left for you.`);
});
route('POST', '/api/roster/resolve', (c) => {
  const month = M(c), r = rosterOf(month), b = gapKeys(month);
  const l = E.resolveAll(st.db, r); log(`Resolved gaps with backups: ${l.length} decisions`, month);
  return reply(month, `Applied ${plural(l.length, 'decision')}. ${impactNote(month, b)}`);
});
route('POST', '/api/roster/repair', (c) => {
  const month = M(c), r = rosterOf(month), b = gapKeys(month);
  const ch = E.repair(st.db, r); log(`Repaired roster: ${ch.length} changes`, month);
  return reply(month, `Repair made ${plural(ch.length, 'change')}. ${impactNote(month, b)}`);
});
route('POST', '/api/roster/toggle', (c) => {
  const month = M(c), r = rosterOf(month), b = gapKeys(month), { empId, date } = c.body;
  need(find('employees', empId) && isDate(date), 'Unknown employee or date');
  const res = E.toggleCell(st.db, r, empId, date);
  if (!res.ok) return reply(month, res.msg);
  log(`Manual edit: ${find('employees', empId).name} on ${E.fmtDate(date)}`, month);
  return reply(month, `Updated. ${impactNote(month, b)}`);
});
route('POST', '/api/roster/suggestions', (c) => {
  const month = M(c), r = E.clone(rosterOf(month)), { processId, date } = c.body;
  need(find('processes', processId) && isDate(date), 'Unknown process or date');
  const cx = E.buildCtx(st.db, month);
  const o = E.analyze(st.db, r).cov[processId][date];
  const suggestions = o.gap ? E.suggestFor(st.db, r, cx, { pid: processId, date, req: o.req, have: o.have }) : [];
  const candidates = o.gap ? E.coverCandidates(st.db, r, cx, processId, date).map((x) => ({ empId: x.emp.id, name: x.emp.name, label: x.label })) : [];
  return { suggestions, candidates };
});
route('POST', '/api/roster/apply', (c) => {
  const month = M(c), r = rosterOf(month), b = gapKeys(month), s = c.body.suggestion || {};
  need(s.type === 'shift' || s.type === 'cover', 'Unknown suggestion');
  need(find('employees', s.empId) && find('processes', s.pid) && isDate(s.date), 'Invalid suggestion');
  if (s.type === 'shift') need(isDate(s.from) && isDate(s.to), 'Invalid suggestion');
  E.applySuggestion(r, s, false);
  log(s.label || `Manual cover: ${find('employees', s.empId).name} on ${E.fmtDate(s.date)}`, month);
  return reply(month, `Applied. ${impactNote(month, b)}`);
});
route('POST', '/api/roster/cover/remove', (c) => {
  const month = M(c), r = rosterOf(month), b = gapKeys(month), { empId, processId, date } = c.body;
  r.covers = r.covers.filter((x) => !(x.empId === empId && x.processId === processId && x.date === date));
  return reply(month, `Cover removed. ${impactNote(month, b)}`);
});
route('POST', '/api/roster/publish', (c) => {
  const month = M(c), r = rosterOf(month), errors = E.analyze(st.db, r).stats.errors;
  need(!errors || c.body.acknowledge, `${plural(errors, 'error')} still open. Acknowledge them to publish.`, 409);
  st.published[month] = { at: Date.now(), wo: Object.assign({}, r.wo), covers: r.covers.length, openErrors: errors };
  log(`Published ${month}${errors ? ' with ' + plural(errors, 'acknowledged open error') : ''}`, month);
  return reply(month, 'Published. Later changes will be tracked and flagged for notification.');
});
route('POST', '/api/changes/preview', (c) => previewChange(M(c), c.body.change));
route('POST', '/api/changes/apply', (c) => {
  const month = M(c), r = rosterOf(month), m = mutator(c.body.change), b = gapKeys(month);
  m.fn(st.db);
  if (c.body.repair) E.repair(st.db, r);
  log(m.text + (c.body.repair ? ' (applied with repair)' : ' (applied, gaps flagged)'), month);
  return reply(month, `Change applied. ${impactNote(month, b)}`);
});
route('GET', '/api/roster/compare', (c) => {
  const month = M(c), useBackups = c.q.get('useBackups') !== '0';
  return Object.keys(E.PLANS).map((plan) => ({ plan, label: E.PLANS[plan].label, stats: E.analyze(st.db, E.generate(st.db, month, { plan, useBackups }).roster).stats }));
});
route('GET', '/api/roster/csv', (c) => ({ csv: E.csv(st.db, rosterOf(M(c))) }));

/* ---------- http plumbing ---------- */
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png', '.ico': 'image/x-icon' };
function serveStatic(req, res) {
  if (!fs.existsSync(DIST)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Frontend not built. Run npm run build in /frontend, or use the Vite dev server.'); }
  let f = path.join(DIST, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}
function handle(req, res) {
  const url = new URL(req.url, 'http://x');
  res.setHeader('Access-Control-Allow-Origin', process.env.ALLOW_ORIGIN || '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  if (!url.pathname.startsWith('/api/')) return serveStatic(req, res);
  let raw = '';
  req.on('data', (d) => { raw += d; if (raw.length > 4e6) req.destroy(); });
  req.on('end', () => {
    try {
      let body = {};
      if (raw) { try { body = JSON.parse(raw); } catch (e) { bad('Body must be JSON'); } }
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = r.re.exec(url.pathname);
        if (!m) continue;
        const out = r.fn({ p: m.groups || {}, q: url.searchParams, body });
        if (req.method !== 'GET') save();
        if (url.pathname === '/api/roster/csv' && url.searchParams.get('download')) {
          res.writeHead(200, { 'Content-Type': 'text/csv', 'Content-Disposition': `attachment; filename="roster-${url.searchParams.get('month')}.csv"` });
          return res.end(out.csv);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        return res.end(JSON.stringify(out));
      }
      bad('Not found', 404);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: status === 500 ? 'Server error' : e.message }));
    }
  });
}

load();
if (require.main === module) http.createServer(handle).listen(PORT, () => console.log(`Rosterline API on http://localhost:${PORT}`));
module.exports = { handle, view, reset, get state() { return st; } };
