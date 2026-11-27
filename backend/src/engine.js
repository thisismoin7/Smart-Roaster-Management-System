/* Rosterline scheduling engine.
 * Pure functions over plain JSON: no DOM, no storage. Works in the browser (global `Engine`) and Node.
 *
 * Data model (db):
 *   settings    {maxConsecutive, holidayCountsAsRest, maxCoversPerDay, maxProcessesPerDay}
 *   holidays    [{date, name}]
 *   pods        [{id, name, leadId}]
 *   employees   [{id, name, podId, weeklyOffs, preferredOff:[0-6], skills:[type], float}]
 *   brands      [{id, name}]
 *   processes   [{id, brandId, name, type, calendar, closedWeekdays, closedOnHolidays, minStaff:{def, byWeekday}}]
 *   assignments [{empId, processId}]            (many-to-many: the single source of "who handles what")
 *   absences    [{id, empId, date, type:'L'|'CO'}]
 *
 * Roster: {month, wo:{"emp|date":1}, work:{"emp|date":1}, covers:[{empId, processId, date, auto}], meta}
 *   Only deviations are stored. Everything else (leave, comp-off, holiday-off, working) is derived, so a
 *   change to the underlying data re-derives the roster instead of invalidating it.
 */
(function (root) {
  'use strict';

  const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const PRESETS = {
    all365: { cw: [], ch: false, label: '365 days (Sundays and holidays included)' },
    ex_holidays: { cw: [], ch: true, label: 'Every day except public holidays' },
    ex_sun_holidays: { cw: [0], ch: true, label: 'Closed Sundays and public holidays' },
  };
  const PLANS = {
    balanced: { label: 'Balanced', spread: 5, global: 1, pref: 8, idle: 3, tight: 10 },
    coverage: { label: 'Coverage first', spread: 9, global: 2, pref: 0, idle: 3, tight: 25 },
    preference: { label: 'Preference first', spread: 2, global: 0.5, pref: 30, idle: 3, tight: 5 },
  };

  const pad = (n) => String(n).padStart(2, '0');
  const parse = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
  const weekday = (s) => parse(s).getUTCDay();
  const fmtDate = (s) => { const d = parse(s); return `${WD[d.getUTCDay()]} ${d.getUTCDate()} ${MON[d.getUTCMonth()]}`; };
  const monthDays = (month) => {
    const [y, m] = month.split('-').map(Number);
    const n = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return Array.from({ length: n }, (_, i) => `${y}-${pad(m)}-${pad(i + 1)}`);
  };
  const weeksOf = (days) => {
    const w = []; let cur = [];
    days.forEach((d) => { if (cur.length && weekday(d) === 1) { w.push(cur); cur = []; } cur.push(d); });
    if (cur.length) w.push(cur);
    return w;
  };
  const hash = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h += s.charCodeAt(i); return h; };
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const DEFAULT_SETTINGS = { maxConsecutive: 6, holidayCountsAsRest: true, maxCoversPerDay: 2, maxProcessesPerDay: 4 };

  /* ---------- calendars ---------- */
  function calSpec(p) {
    if (p.calendar === 'custom') return { cw: p.closedWeekdays || [], ch: !!p.closedOnHolidays };
    return PRESETS[p.calendar] || PRESETS.all365;
  }
  function operates(p, date, hol) {
    const s = calSpec(p);
    if (s.cw.includes(weekday(date))) return false;
    if (s.ch && hol.has(date)) return false;
    return true;
  }
  function required(p, date) {
    const m = p.minStaff || { def: 1 };
    const wd = weekday(date);
    const by = m.byWeekday || {};
    const v = by[wd] !== undefined && by[wd] !== '' && by[wd] !== null ? by[wd] : m.def;
    return Math.max(0, Number(v) || 0);
  }

  /* ---------- context ---------- */
  function buildCtx(db, month) {
    const settings = Object.assign({}, DEFAULT_SETTINGS, db.settings || {});
    const days = monthDays(month);
    const idx = {}; days.forEach((d, i) => (idx[d] = i));
    const hol = new Map((db.holidays || []).map((h) => [h.date, h.name]));
    const empById = {}, procById = {}, brandById = {}, podById = {};
    db.employees.forEach((e) => (empById[e.id] = e));
    db.processes.forEach((p) => (procById[p.id] = p));
    db.brands.forEach((b) => (brandById[b.id] = b));
    db.pods.forEach((p) => (podById[p.id] = p));
    const abs = {};
    (db.absences || []).forEach((a) => { (abs[a.empId] = abs[a.empId] || {})[a.date] = a.type; });
    const procsOf = {}, empsOf = {};
    const seen = new Set();
    db.assignments.forEach((a) => {
      const k = a.empId + '|' + a.processId;
      if (!empById[a.empId] || !procById[a.processId] || seen.has(k)) return;
      seen.add(k);
      (procsOf[a.empId] = procsOf[a.empId] || []).push(a.processId);
      (empsOf[a.processId] = empsOf[a.processId] || []).push(a.empId);
    });
    const op = {}, req = {};
    db.processes.forEach((p) => {
      op[p.id] = {}; req[p.id] = {};
      days.forEach((d) => { const o = operates(p, d, hol); op[p.id][d] = o; req[p.id][d] = o ? required(p, d) : 0; });
    });
    const need = {};
    db.employees.forEach((e) => {
      need[e.id] = {};
      days.forEach((d) => { need[e.id][d] = !!e.float || (procsOf[e.id] || []).some((p) => op[p][d]); });
    });
    return { settings, month, days, idx, hol, empById, procById, brandById, podById, abs, procsOf, empsOf, op, req, need, weeks: weeksOf(days) };
  }

  function status(c, r, e, d) {
    const a = c.abs[e] && c.abs[e][d];
    if (a) return a;
    const k = e + '|' + d;
    if (r.wo[k]) return 'WO';
    if (c.hol.has(d) && !c.need[e][d] && !r.work[k]) return 'H';
    return 'W';
  }
  const isRest = (c, s) => s === 'WO' || s === 'L' || s === 'CO' || (s === 'H' && c.settings.holidayCountsAsRest);
  const procLabel = (c, pid) => { const p = c.procById[pid]; return p ? `${(c.brandById[p.brandId] || {}).name || '?'} · ${p.name}` : pid; };
  const STATUS_TEXT = { W: 'working', WO: 'on weekly off', L: 'on approved leave', CO: 'on comp-off', H: 'off for the public holiday' };

  /* ---------- analysis & validation ---------- */
  function analyze(db, roster) {
    const c = buildCtx(db, roster.month);
    const covIdx = {};
    roster.covers.forEach((x) => { (covIdx[x.processId + '|' + x.date] = covIdx[x.processId + '|' + x.date] || []).push(x); });
    const cov = {}, gaps = [];
    db.processes.forEach((p) => {
      cov[p.id] = {};
      c.days.forEach((d) => {
        const rq = c.req[p.id][d];
        const working = (c.empsOf[p.id] || []).filter((e) => status(c, roster, e, d) === 'W');
        const covers = (covIdx[p.id + '|' + d] || [])
          .filter((x) => c.empById[x.empId] && status(c, roster, x.empId, d) === 'W' && !working.includes(x.empId))
          .map((x) => x.empId);
        const have = working.length + covers.length;
        const o = { req: rq, working, covers, have, gap: rq > 0 && have < rq };
        cov[p.id][d] = o;
        if (o.gap) gaps.push({ pid: p.id, date: d, req: rq, have });
      });
    });
    gaps.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.pid < b.pid ? -1 : 1));

    const issues = [];
    const add = (i) => issues.push(i);

    // coverage gaps (mandatory)
    gaps.forEach((g) => {
      const p = c.procById[g.pid];
      const ex = explainGap(c, roster, db, g, cov[g.pid][g.date]);
      add({
        id: `gap|${g.pid}|${g.date}`, sev: 'error', type: 'GAP', pid: g.pid, brandId: p.brandId, date: g.date,
        title: `${procLabel(c, g.pid)} is short on ${fmtDate(g.date)}`,
        detail: ex.text, cause: ex.cause,
      });
    });

    // configuration problems
    db.processes.forEach((p) => {
      const n = (c.empsOf[p.id] || []).length;
      const maxReq = Math.max(0, ...c.days.map((d) => c.req[p.id][d]));
      if (maxReq > 0 && n === 0) {
        add({ id: `cfg|none|${p.id}`, sev: 'error', type: 'UNSTAFFED', pid: p.id, brandId: p.brandId,
          title: `${procLabel(c, p.id)} has no assigned employee`,
          detail: 'The process has a coverage requirement but nobody is assigned to it. Assign an employee in Setup.' });
      } else if (n > 0 && maxReq > n) {
        add({ id: `cfg|thin|${p.id}`, sev: 'error', type: 'UNDERSTAFFED', pid: p.id, brandId: p.brandId,
          title: `${procLabel(c, p.id)} needs ${maxReq} people on some days but only ${n} ${n === 1 ? 'is' : 'are'} assigned`,
          detail: 'Even with nobody off, the minimum cannot be met from assigned staff. Add an assignment or lower the minimum.' });
      }
    });

    // per-employee rules
    const idxCovers = {};
    roster.covers.forEach((x) => { (idxCovers[x.empId + '|' + x.date] = idxCovers[x.empId + '|' + x.date] || []).push(x); });
    db.employees.forEach((e) => {
      // invalid / unskilled covers
      roster.covers.filter((x) => x.empId === e.id).forEach((x) => {
        const s = status(c, roster, e.id, x.date);
        const p = c.procById[x.processId];
        if (!p) return;
        if (s !== 'W') {
          add({ id: `cover|${e.id}|${x.processId}|${x.date}`, sev: 'error', type: 'COVER_INVALID', empId: e.id, pid: x.processId, date: x.date,
            title: `${e.name} is assigned as cover on ${fmtDate(x.date)} but is ${STATUS_TEXT[s]}`,
            detail: `Cover for ${procLabel(c, x.processId)} is not valid. Remove it or pick another person.` });
        } else if (!(e.skills || []).includes(p.type) && !(c.procsOf[e.id] || []).some((q) => c.procById[q].type === p.type)) {
          add({ id: `cover|skill|${e.id}|${x.processId}|${x.date}`, sev: 'warn', type: 'COVER_SKILL', empId: e.id, pid: x.processId, date: x.date,
            title: `${e.name} covers ${p.type} on ${fmtDate(x.date)} without ${p.type} skills`, detail: 'Add the skill in Setup if the person is trained for this process.' });
        }
      });
      // workload
      c.days.forEach((d) => {
        if (status(c, roster, e.id, d) !== 'W') return;
        const own = (c.procsOf[e.id] || []).filter((p) => c.op[p][d]).length;
        const cv = (idxCovers[e.id + '|' + d] || []).length;
        if (own + cv > c.settings.maxProcessesPerDay) {
          add({ id: `load|${e.id}|${d}`, sev: 'warn', type: 'OVERLOAD', empId: e.id, date: d,
            title: `${e.name} handles ${own + cv} processes on ${fmtDate(d)}`,
            detail: `The limit is ${c.settings.maxProcessesPerDay} processes per person per day (${own} own, ${cv} cover).` });
        }
      });
      // weekly rest
      c.weeks.forEach((wk) => {
        if (wk.length < 4) return;
        const rest = wk.filter((d) => isRest(c, status(c, roster, e.id, d))).length;
        const needN = e.weeklyOffs === undefined ? 1 : e.weeklyOffs;
        if (rest < needN) {
          add({ id: `rest|${e.id}|${wk[0]}`, sev: 'error', type: 'WEEKLY_OFF', empId: e.id, date: wk[0],
            title: `${e.name} has no weekly off in the week of ${fmtDate(wk[0])}`,
            detail: `${rest} rest day(s) found, ${needN} required. Assign a weekly off or use Repair.` });
        }
      });
      // consecutive days
      let run = 0, reported = false;
      c.days.forEach((d) => {
        if (status(c, roster, e.id, d) === 'W') { run++; if (run > c.settings.maxConsecutive && !reported) {
          reported = true;
          add({ id: `streak|${e.id}|${d}`, sev: 'error', type: 'STREAK', empId: e.id, date: d,
            title: `${e.name} works more than ${c.settings.maxConsecutive} days in a row (reaching ${fmtDate(d)})`,
            detail: 'Break the run with a weekly off or leave.' }); } } else { run = 0; reported = false; }
      });
      // preferences
      const pref = e.preferredOff || [];
      if (pref.length) {
        const miss = c.days.filter((d) => roster.wo[e.id + '|' + d] && !pref.includes(weekday(d)));
        const hit = c.days.filter((d) => roster.wo[e.id + '|' + d] && pref.includes(weekday(d))).length;
        if (miss.length && hit === 0) {
          add({ id: `pref|${e.id}`, sev: 'pref', type: 'PREFERENCE', empId: e.id,
            title: `${e.name}'s preferred weekly off (${pref.map((x) => WD[x]).join(', ')}) is not used`,
            detail: `Weekly offs fall on ${miss.map(fmtDate).join(', ')}. This is a preference, so coverage took priority.` });
        }
      }
    });

    // stats
    let slots = 0, ok = 0;
    db.processes.forEach((p) => c.days.forEach((d) => { const o = cov[p.id][d]; if (o.req > 0) { slots++; if (!o.gap) ok++; } }));
    const wkend = db.employees.filter((e) => !e.float).map((e) => c.days.filter((d) => [0, 6].includes(weekday(d)) && (roster.wo[e.id + '|' + d])).length);
    const stats = {
      slots, ok, pct: slots ? (ok / slots) * 100 : 100,
      gaps: gaps.length,
      errors: issues.filter((i) => i.sev === 'error').length,
      warns: issues.filter((i) => i.sev === 'warn').length,
      prefs: issues.filter((i) => i.sev === 'pref').length,
      covers: roster.covers.length,
      weekendSpread: wkend.length ? Math.max(...wkend) - Math.min(...wkend) : 0,
    };
    return { c, cov, gaps, issues, stats };
  }

  function explainGap(c, roster, db, g, o) {
    const p = c.procById[g.pid];
    const assigned = c.empsOf[g.pid] || [];
    if (!assigned.length) return { cause: 'unassigned', text: `${procLabel(c, g.pid)} must run on ${fmtDate(g.date)} (needs ${g.req}) and nobody is assigned to it.` };
    const parts = assigned.map((e) => `${c.empById[e].name} is ${STATUS_TEXT[status(c, roster, e, g.date)]}`);
    const sts = assigned.map((e) => status(c, roster, e, g.date));
    const cause = sts.includes('L') || sts.includes('CO') ? 'leave' : sts.includes('WO') ? 'weekly_off' : sts.includes('H') ? 'holiday' : 'thin';
    let text = `${procLabel(c, g.pid)} needs ${g.req} on ${fmtDate(g.date)} and has ${g.have}. ${parts.join('; ')}.`;
    if (assigned.length < g.req) text += ` Only ${assigned.length} ${assigned.length === 1 ? 'person is' : 'people are'} assigned, so the minimum cannot be met without cover.`;
    if (o && o.covers.length) text += ` Cover already assigned: ${o.covers.map((x) => c.empById[x].name).join(', ')}.`;
    return { cause, text };
  }

  /* ---------- suggestions ---------- */
  function covRole(c, e, p) {
    const brandMates = (c.procsOf[e.id] || []).some((q) => c.procById[q].brandId === p.brandId);
    const sameBrandProc = (c.empsOf[p.id] || []).includes(e.id);
    const podMatch = e.podId && (c.empById[(c.empsOf[p.id] || [])[0]] || {}).podId === e.podId;
    const pod = (c.podById[e.podId] || {}).name || 'no pod';
    if (sameBrandProc) return { rank: -1, label: 'assigned' };
    if (brandMates) return { rank: 0, label: `same brand, ${pod}` };
    if (e.float && podMatch) return { rank: 1, label: `floating backup, ${pod}` };
    if (podMatch) return { rank: 2, label: `same pod, ${pod}` };
    if (e.float) return { rank: 3, label: `floating backup, ${pod}` };
    return { rank: 4, label: `other pod, ${pod}` };
  }

  function coverCandidates(db, roster, c, pid, date) {
    const p = c.procById[pid];
    const out = [];
    db.employees.forEach((e) => {
      if ((c.empsOf[pid] || []).includes(e.id)) return;
      if (status(c, roster, e.id, date) !== 'W') return;
      const skilled = (e.skills || []).includes(p.type) || (c.procsOf[e.id] || []).some((q) => c.procById[q].type === p.type);
      if (!skilled) return;
      const covs = roster.covers.filter((x) => x.empId === e.id && x.date === date);
      if (covs.length >= c.settings.maxCoversPerDay) return;
      if (covs.some((x) => x.processId === pid)) return;
      const own = (c.procsOf[e.id] || []).filter((q) => c.op[q][date]).length;
      if (own + covs.length + 1 > c.settings.maxProcessesPerDay) return;
      const role = covRole(c, e, p);
      out.push({ emp: e, rank: role.rank, label: role.label, load: own + covs.length, covs: covs.length });
    });
    out.sort((a, b) => a.rank - b.rank || a.covs - b.covs || a.load - b.load || (a.emp.name < b.emp.name ? -1 : 1));
    return out;
  }

  function streakOk(c, roster, e) {
    let run = 0;
    for (const d of c.days) { if (status(c, roster, e, d) === 'W') { run++; if (run > c.settings.maxConsecutive) return false; } else run = 0; }
    return true;
  }

  function wouldGap(c, roster, e, d, ignorePid) {
    // would emp `e` being unavailable on d leave any of their processes short?
    for (const p of c.procsOf[e] || []) {
      if (!c.op[p][d] || p === ignorePid) continue;
      const others = (c.empsOf[p] || []).filter((o) => o !== e && status(c, roster, o, d) === 'W').length;
      const cv = roster.covers.filter((x) => x.processId === p && x.date === d && x.empId !== e && status(c, roster, x.empId, d) === 'W').length;
      if (others + cv < c.req[p][d]) return true;
    }
    return false;
  }

  function suggestFor(db, roster, c, g) {
    const out = [];
    const p = c.procById[g.pid];
    const week = c.weeks.find((w) => w.includes(g.date)) || [];
    (c.empsOf[g.pid] || []).forEach((eid) => {
      if (status(c, roster, eid, g.date) !== 'WO') return;
      const e = c.empById[eid];
      const options = [];
      week.forEach((d2) => {
        if (d2 === g.date || status(c, roster, eid, d2) !== 'W') return;
        if (roster.covers.some((x) => x.empId === eid && x.date === d2)) return;
        if (wouldGap(c, roster, eid, d2, null)) return;
        const k1 = eid + '|' + g.date, k2 = eid + '|' + d2;
        delete roster.wo[k1]; roster.wo[k2] = 1;
        const ok = streakOk(c, roster, eid);
        delete roster.wo[k2]; roster.wo[k1] = 1;
        if (!ok) return;
        const pref = (e.preferredOff || []).includes(weekday(d2)) ? -1 : 0;
        options.push({ d2, pref });
      });
      options.sort((a, b) => a.pref - b.pref || (a.d2 < b.d2 ? -1 : 1));
      if (options[0]) {
        const t = options[0].d2;
        out.push({ type: 'shift', empId: eid, from: g.date, to: t, pid: g.pid, date: g.date,
          label: `Move ${e.name}'s weekly off from ${fmtDate(g.date)} to ${fmtDate(t)}`,
          note: `${e.name} then works ${fmtDate(g.date)}. No new gap is created on ${fmtDate(t)}.` });
      }
    });
    coverCandidates(db, roster, c, g.pid, g.date).slice(0, 5).forEach((cd) => {
      out.push({ type: 'cover', empId: cd.emp.id, pid: g.pid, date: g.date,
        label: `Assign ${cd.emp.name} to cover ${procLabel(c, g.pid)} on ${fmtDate(g.date)}`,
        note: `${cd.emp.name} is working that day (${cd.label}) and has ${p.type} skills.` });
    });
    return out;
  }

  function applySuggestion(roster, s, auto) {
    if (s.type === 'shift') {
      delete roster.wo[s.empId + '|' + s.from];
      roster.wo[s.empId + '|' + s.to] = 1;
    } else if (s.type === 'cover') {
      if (!roster.covers.some((x) => x.empId === s.empId && x.processId === s.pid && x.date === s.date))
        roster.covers.push({ empId: s.empId, processId: s.pid, date: s.date, auto: !!auto });
    }
  }

  /* ---------- generation ---------- */
  function dayCost(c, roster, e, d, w, podOff, allOff) {
    let cost = 0, anyOp = false;
    (c.procsOf[e.id] || []).forEach((p) => {
      if (!c.op[p][d]) return;
      anyOp = true;
      const rq = c.req[p][d];
      const others = (c.empsOf[p] || []).filter((o) => o !== e.id && status(c, roster, o, d) === 'W').length;
      const slack = others - rq;
      if (slack < 0) cost += 1000 * -slack; else if (slack === 0) cost += w.tight;
    });
    if (!anyOp) cost -= w.idle;
    if ((e.preferredOff || []).includes(weekday(d))) cost -= w.pref;
    cost += w.spread * (podOff[e.podId + '|' + d] || 0) + w.global * (allOff[d] || 0);
    cost += ((c.idx[d] + hash(e.id)) % 7) * 0.01;
    return cost;
  }

  function fillOffs(db, roster, w, onlyEmp) {
    const c = buildCtx(db, roster.month);
    const podOff = {}, allOff = {};
    Object.keys(roster.wo).forEach((k) => {
      const [eid, d] = k.split('|'); const e = c.empById[eid]; if (!e) return;
      podOff[e.podId + '|' + d] = (podOff[e.podId + '|' + d] || 0) + 1; allOff[d] = (allOff[d] || 0) + 1;
    });
    const peers = (e) => Math.max(0, ...(c.procsOf[e.id] || []).map((p) => (c.empsOf[p] || []).length));
    const order = db.employees.slice().sort((a, b) => (a.float ? 1 : 0) - (b.float ? 1 : 0) || peers(b) - peers(a) || (a.id < b.id ? -1 : 1));
    const added = [];
    order.forEach((e) => {
      if (onlyEmp && onlyEmp !== e.id) return;
      const base = e.weeklyOffs === undefined ? 1 : e.weeklyOffs;
      c.weeks.forEach((wk) => {
        const rest = () => wk.filter((d) => isRest(c, status(c, roster, e.id, d))).length;
        const needN = wk.length >= 4 ? Math.max(0, base - rest()) : 0;
        for (let k = 0; k < needN; k++) {
          const start = c.idx[wk[0]];
          let i = start - 1;
          while (i >= 0 && status(c, roster, e.id, c.days[i]) === 'W') i--;
          const limit = i + c.settings.maxConsecutive + 1;
          let cand = wk.filter((d) => status(c, roster, e.id, d) === 'W');
          if (!cand.length) break;
          const within = cand.filter((d) => c.idx[d] <= limit);
          if (within.length) cand = within;
          let best = null, bc = Infinity;
          cand.forEach((d) => { const v = dayCost(c, roster, e, d, w, podOff, allOff); if (v < bc) { bc = v; best = d; } });
          roster.wo[e.id + '|' + best] = 1;
          podOff[e.podId + '|' + best] = (podOff[e.podId + '|' + best] || 0) + 1; allOff[best] = (allOff[best] || 0) + 1;
          added.push({ empId: e.id, date: best });
        }
      });
      // A leave or holiday can satisfy the weekly rest yet still leave a run longer than the limit.
      // Split any such run with an extra weekly off, chosen by the same cost function.
      for (let guard = 0; guard < 20; guard++) {
        let run = 0, runStart = -1, viol = -1;
        for (let i = 0; i < c.days.length; i++) {
          if (status(c, roster, e.id, c.days[i]) === 'W') { if (run === 0) runStart = i; run++; if (run > c.settings.maxConsecutive) { viol = runStart; break; } } else run = 0;
        }
        if (viol < 0) break;
        const cand = [];
        for (let j = viol; j <= viol + c.settings.maxConsecutive && j < c.days.length; j++) if (status(c, roster, e.id, c.days[j]) === 'W') cand.push(c.days[j]);
        let best = null, bc = Infinity;
        cand.forEach((d) => { const v = dayCost(c, roster, e, d, w, podOff, allOff); if (v < bc) { bc = v; best = d; } });
        if (!best) break;
        roster.wo[e.id + '|' + best] = 1;
        podOff[e.podId + '|' + best] = (podOff[e.podId + '|' + best] || 0) + 1; allOff[best] = (allOff[best] || 0) + 1;
        added.push({ empId: e.id, date: best });
      }
    });
    return added;
  }

  function resolveAll(db, roster, opts) {
    opts = opts || {};
    const log = [];
    for (let guard = 0; guard < 800; guard++) {
      const a = analyze(db, roster);
      let done = false;
      for (const g of a.gaps) {
        const s = suggestFor(db, roster, a.c, g)[0];
        if (s) { applySuggestion(roster, s, true); log.push(s); done = true; break; }
      }
      if (!done) break;
    }
    // drop automatic covers that are no longer needed
    const a0 = analyze(db, roster);
    roster.covers.slice().forEach((x) => {
      if (!x.auto) return;
      const o = a0.cov[x.processId] && a0.cov[x.processId][x.date];
      if (o && o.have > o.req && o.covers.includes(x.empId)) {
        roster.covers.splice(roster.covers.indexOf(x), 1);
        a0.cov[x.processId][x.date].have--; a0.cov[x.processId][x.date].covers = o.covers.filter((q) => q !== x.empId);
      }
    });
    return log;
  }

  function emptyRoster(month) {
    return { month, wo: {}, work: {}, covers: [], meta: { plan: 'balanced', generatedAt: Date.now(), published: false } };
  }

  function generate(db, month, opts) {
    opts = opts || {};
    const plan = opts.plan || 'balanced';
    const roster = emptyRoster(month);
    roster.meta.plan = plan;
    fillOffs(db, roster, PLANS[plan]);
    const log = opts.useBackups === false ? [] : resolveAll(db, roster);
    return { roster, log };
  }

  /* Minimal-change repair after data or availability changed: keep every existing decision,
     fix only what the change broke. */
  function repair(db, roster, opts) {
    opts = opts || {};
    const changes = [];
    let a = analyze(db, roster);
    roster.covers.slice().forEach((x) => {
      const s = status(a.c, roster, x.empId, x.date);
      if (s !== 'W' || !a.c.procById[x.processId]) {
        roster.covers.splice(roster.covers.indexOf(x), 1);
        changes.push({ type: 'cover-removed', text: `Removed cover: ${(a.c.empById[x.empId] || {}).name || x.empId} on ${fmtDate(x.date)} is no longer available` });
      }
    });
    fillOffs(db, roster, PLANS[(roster.meta && roster.meta.plan) || 'balanced']).forEach((x) => {
      changes.push({ type: 'off-added', text: `Added weekly off: ${a.c.empById[x.empId].name} on ${fmtDate(x.date)}` });
    });
    // clear weekly offs that no longer exist for removed employees
    Object.keys(roster.wo).forEach((k) => { if (!a.c.empById[k.split('|')[0]]) delete roster.wo[k]; });
    if (opts.useBackups !== false) resolveAll(db, roster).forEach((s) => changes.push({ type: s.type, text: s.label }));
    return changes;
  }

  function toggleCell(db, roster, empId, date) {
    const c = buildCtx(db, roster.month);
    const s = status(c, roster, empId, date);
    const k = empId + '|' + date;
    if (s === 'L' || s === 'CO') return { ok: false, msg: `${c.empById[empId].name} has an approved ${s === 'L' ? 'leave' : 'comp-off'} on this day. Remove it in Setup or Changes.` };
    if (s === 'W') { delete roster.work[k]; roster.wo[k] = 1; }
    else if (s === 'WO') { delete roster.wo[k]; }
    else if (s === 'H') { roster.work[k] = 1; }
    return { ok: true };
  }

  function csv(db, roster) {
    const a = analyze(db, roster);
    const c = a.c;
    const head = ['Employee', 'Pod', 'Brands / processes'].concat(c.days);
    const rows = [head];
    db.employees.forEach((e) => {
      const brands = (c.procsOf[e.id] || []).map((p) => procLabel(c, p)).join(' | ');
      rows.push([e.name, (c.podById[e.podId] || {}).name || '', brands].concat(c.days.map((d) => {
        const s = status(c, roster, e.id, d);
        const cv = roster.covers.filter((x) => x.empId === e.id && x.date === d);
        return cv.length ? `${s} (cover: ${cv.map((x) => procLabel(c, x.processId)).join(', ')})` : s;
      })));
    });
    return rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  }

  root.Engine = {
    WD, MON, PRESETS, PLANS, DEFAULT_SETTINGS, fmtDate, weekday, monthDays, weeksOf, clone, calSpec, buildCtx, status, analyze,
    suggestFor, coverCandidates, applySuggestion, generate, repair, resolveAll, fillOffs, emptyRoster, toggleCell, csv, procLabel, STATUS_TEXT,
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.Engine;
})(typeof window !== 'undefined' ? window : globalThis);

