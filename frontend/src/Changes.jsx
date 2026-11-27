import { useState } from 'react';
import { WD, WEEK, plural, monthLabel } from './util.js';

const procDefaults = (p) => ({ proc: p ? p.id : '', cal: p ? p.calendar : 'all365', def: p ? p.minStaff.def : 1, by: { ...((p && p.minStaff.byWeekday) || {}) } });

function Impact({ pv, onApply }) {
  const list = (arr) => <>{arr.slice(0, 8).map((x, i) => <div key={i} className="small">• {x.label}, {x.dateLabel} ({x.have}/{x.req})</div>)}{arr.length > 8 && <div className="small muted">and {arr.length - 8} more</div>}</>;
  return (
    <div className="bd sect">
      <div><b>{pv.text}</b></div>
      <div className={`banner ${pv.newGaps.length ? 'bad' : ''}`}><span><b>{plural(pv.newGaps.length, 'new coverage gap')}</b> if applied as it stands</span></div>
      {list(pv.newGaps)}
      <h3>Minimal repair (existing decisions kept)</h3>
      {pv.changes.length
        ? <div className="diff">{pv.changes.slice(0, 10).map((x, i) => <div key={i}>{x}</div>)}{pv.changes.length > 10 && <div className="muted">and {pv.changes.length - 10} more</div>}</div>
        : <div className="small muted">No roster changes needed.</div>}
      <div className={`banner ${pv.remaining.length ? 'bad' : ''}`}><span><b>{pv.remaining.length ? plural(pv.remaining.length, 'gap') + ' cannot be resolved automatically' : 'All new gaps resolved'}</b></span></div>
      {list(pv.remaining)}
      {pv.remaining.length > 0 && <div className="small muted">These need a manager decision: reschedule the absence, cross-train a backup, or relax the requirement.</div>}
      <div className="acts">
        <button className="btn primary" onClick={() => onApply(true)}>Apply and repair</button>
        <button className="btn" onClick={() => onApply(false)}>Apply and flag gaps only</button>
      </div>
    </div>
  );
}

export default function Changes({ s, L, call }) {
  const db = s.db;
  const [g, setG] = useState(() => ({ emp: db.employees[0] && db.employees[0].id, from: s.month + '-15', to: s.month + '-16', type: 'L', ...procDefaults(db.processes[0]) }));
  const [pv, setPv] = useState(null);
  const set = (k) => (ev) => setG({ ...g, [k]: ev.target.value });
  const p = L.proc[g.proc];
  const change = (kind) => (kind === 'avail'
    ? { kind, empId: g.emp, from: g.from, to: g.to, type: g.type }
    : { kind, processId: g.proc, calendar: g.cal, def: g.def, byWeekday: g.by });
  const check = async (kind) => { const out = await call('POST', '/api/changes/preview', { change: change(kind) }); if (out) setPv({ ...out, kind }); };
  const apply = async (repair) => { const out = await call('POST', '/api/changes/apply', { change: change(pv.kind), repair }); if (out) setPv(null); };

  return (
    <div className="two">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div className="card">
          <div className="hd"><h2>Employee availability changes</h2></div>
          <div className="bd sect">
            <div className="small muted">For a new leave request or a comp-off. Dates in other months are saved for that month's roster.</div>
            <div className="form">
              <label>Employee<select value={g.emp} onChange={set('emp')}>{db.employees.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}</select></label>
              <label>From<input type="date" value={g.from} onChange={set('from')} /></label>
              <label>To<input type="date" value={g.to} onChange={set('to')} /></label>
              <label>Type<select value={g.type} onChange={set('type')}><option value="L">Leave</option><option value="CO">Comp-off</option></select></label>
              <button className="btn" onClick={() => check('avail')}>Check impact</button>
            </div>
          </div>
        </div>
        <div className="card">
          <div className="hd"><h2>Brand requirement changes</h2></div>
          <div className="bd sect">
            <div className="small muted">Change a process calendar or minimum staffing. Currently: {p ? L.meta(p) : ''}</div>
            <div className="form">
              <label>Process
                <select value={g.proc} onChange={(ev) => setG({ ...g, ...procDefaults(L.proc[ev.target.value]) })}>{db.processes.map((x) => <option key={x.id} value={x.id}>{L.label(x.id)}</option>)}</select>
              </label>
              <label>Operating calendar<select value={g.cal} onChange={set('cal')}>{Object.entries(s.presets).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
              <label>Minimum staff<input type="number" min="0" value={g.def} onChange={set('def')} /></label>
              <label>Day overrides (blank = default)
                <span className="wdrow">{WEEK.map((w) => <label key={w}>{WD[w]}<input type="number" min="0" value={g.by[w] == null ? '' : g.by[w]} onChange={(ev) => setG({ ...g, by: { ...g.by, [w]: ev.target.value } })} /></label>)}</span>
              </label>
              <button className="btn" onClick={() => check('req')}>Check impact</button>
            </div>
          </div>
        </div>
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
        <div className="card">
          <div className="hd"><h2>Impact</h2></div>
          {pv ? <Impact pv={pv} onApply={apply} /> : <div className="empty">Choose a change and press <b>Check impact</b>. Nothing is saved until you apply it.</div>}
        </div>
        <div className="card">
          <div className="hd"><h2>Activity</h2></div>
          <div className="list">
            {s.log.map((x, i) => (
              <div key={i} className="item">
                <span className={`dot ${x.after ? 'warn' : ''}`} />
                <div><div className="t">{x.text}</div><div className="d">{new Date(x.t).toLocaleString()} · {monthLabel(x.month)}{x.after ? ' · after publish, pod leads would be notified' : ''}</div></div>
                <span />
              </div>
            ))}
            {!s.log.length && <div className="empty">No changes yet</div>}
          </div>
        </div>
      </div>
    </div>
  );
}
