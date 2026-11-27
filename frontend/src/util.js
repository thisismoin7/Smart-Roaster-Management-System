export const WD = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const WEEK = [1, 2, 3, 4, 5, 6, 0]; // Monday-first order for pickers
export const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const STATUS_TEXT = { W: 'working', WO: 'on weekly off', L: 'on approved leave', CO: 'on comp-off', H: 'off for the public holiday' };
export const LABEL = { W: '', WO: 'OFF', L: 'L', CO: 'CO', H: 'PH' };
export const TYPES = ['CS', 'ACC', 'NDR', 'RET'];

export const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
export const monthLabel = (m) => { const [y, mm] = m.split('-').map(Number); return `${MONTHS[mm - 1]} ${y}`; };
export const wdOf = (d) => new Date(d + 'T00:00:00Z').getUTCDay();
export const fmtDate = (d) => `${WD[wdOf(d)]} ${+d.slice(8)} ${MON[+d.slice(5, 7) - 1]}`;
export const isWeekend = (d) => { const w = wdOf(d); return w === 0 || w === 6; };

/* Lookup tables derived once per server state. The server does all scheduling; this only indexes it. */
export function lookup(s) {
  const by = (a) => Object.fromEntries(a.map((x) => [x.id, x]));
  const emp = by(s.db.employees), proc = by(s.db.processes), brand = by(s.db.brands), pod = by(s.db.pods);
  const idx = Object.fromEntries(s.days.map((d, i) => [d, i]));
  const cv = {};
  ((s.roster && s.roster.covers) || []).forEach((x) => { (cv[x.empId + '|' + x.date] = cv[x.empId + '|' + x.date] || []).push(x); });
  const label = (pid) => (proc[pid] ? `${(brand[proc[pid].brandId] || {}).name || '?'} · ${proc[pid].name}` : pid);
  const cov = (pid, d) => { const [req, have] = s.cov[pid][idx[d]]; return { req, have, gap: req > 0 && have < req }; };
  const status = (e, d) => s.status[e][idx[d]];
  const brandsOf = (e) => [...new Set((s.procsOf[e] || []).map((p) => (brand[proc[p].brandId] || {}).name).filter(Boolean))];
  const meta = (p) => {
    const m = p.minStaff || { def: 1 };
    const ov = Object.keys(m.byWeekday || {}).filter((k) => m.byWeekday[k] !== '' && m.byWeekday[k] != null).map((k) => `${WD[k]} ${m.byWeekday[k]}`);
    const cal = s.presets[p.calendar] || 'Custom: closed ' + ((p.closedWeekdays || []).map((x) => WD[x]).join(', ') || 'no weekdays') + (p.closedOnHolidays ? ' and holidays' : '');
    return `${cal} · min ${m.def}${ov.length ? ` (${ov.join(', ')})` : ''}`;
  };
  return { emp, proc, brand, pod, idx, cvOf: (e, d) => cv[e + '|' + d] || [], label, cov, status, brandsOf, meta };
}
