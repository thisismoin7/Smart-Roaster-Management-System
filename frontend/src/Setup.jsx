import { useState } from 'react';
import { WD, WEEK, TYPES } from './util.js';

/* Text and number inputs commit on blur so typing does not fire a request per keystroke. */
function Field({ value, onCommit, type = 'text', ...rest }) {
  const [v, setV] = useState(null);
  return <input type={type} min={type === 'number' ? 0 : undefined} {...rest} value={v == null ? (value == null ? '' : value) : v}
    onChange={(ev) => setV(ev.target.value)} onBlur={() => { if (v != null && String(v) !== String(value == null ? '' : value)) onCommit(v); setV(null); }}
    onKeyDown={(ev) => { if (ev.key === 'Enter') ev.target.blur(); }} />;
}
const Pick = ({ value, options, blank, onChange, label }) => (
  <select aria-label={label} value={value || ''} onChange={(ev) => onChange(ev.target.value)}>
    {blank && <option value="">{blank}</option>}
    {options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
  </select>
);
const toggle = (arr, v) => ((arr || []).includes(v) ? arr.filter((x) => x !== v) : (arr || []).concat([v]));
function Days({ value, onChange }) {
  return <div className="chips">{WEEK.map((w) => <button key={w} className="chip" aria-pressed={(value || []).includes(w)} onClick={() => onChange(toggle(value, w))}>{WD[w][0]}{w === 0 || w === 6 ? WD[w][1] : ''}</button>)}</div>;
}

const SECTIONS = [['employees', 'Employees'], ['pods', 'Pods'], ['brands', 'Brands and processes'], ['assign', 'Assignments'], ['leave', 'Leave and holidays'], ['rules', 'Rules'], ['data', 'Data']];

export default function Setup({ s, L, call, say }) {
  const db = s.db;
  const [sec, setSec] = useState('employees');
  const patch = (coll, id, body) => call('PATCH', `/api/${coll}/${id}`, body);
  const del = (coll, id) => call('DELETE', `/api/${coll}/${id}`);
  const add = (coll, body) => call('POST', `/api/${coll}`, body || {});
  const [ab, setAb] = useState({ empId: db.employees[0] ? db.employees[0].id : '', date: s.month + '-10', type: 'L' });
  const [hol, setHol] = useState({ date: '', name: '' });
  const [json, setJson] = useState(() => JSON.stringify(db, null, 1));
  const podOpts = db.pods.map((p) => [p.id, p.name]);
  let body;

  if (sec === 'employees') {
    body = (
      <>
        <div className="tblwrap"><table className="tbl">
          <thead><tr><th>Name</th><th>Pod</th><th>Weekly offs</th><th>Preferred off</th><th>Skills</th><th>Floating</th><th /></tr></thead>
          <tbody>{db.employees.map((e) => (
            <tr key={e.id}>
              <td><Field value={e.name} onCommit={(v) => patch('employees', e.id, { name: v })} aria-label="Name" /></td>
              <td><Pick label="Pod" value={e.podId} options={podOpts} blank="No pod" onChange={(v) => patch('employees', e.id, { podId: v })} /></td>
              <td><Field type="number" value={e.weeklyOffs} onCommit={(v) => patch('employees', e.id, { weeklyOffs: v })} aria-label="Weekly offs" /></td>
              <td><Days value={e.preferredOff} onChange={(v) => patch('employees', e.id, { preferredOff: v })} /></td>
              <td><div className="chips">{TYPES.map((t) => <button key={t} className="chip" aria-pressed={(e.skills || []).includes(t)} onClick={() => patch('employees', e.id, { skills: toggle(e.skills, t) })}>{t}</button>)}</div></td>
              <td><input type="checkbox" checked={!!e.float} aria-label="Floating backup" onChange={(ev) => patch('employees', e.id, { float: ev.target.checked })} /></td>
              <td><button className="btn sm danger" onClick={() => del('employees', e.id)}>Remove</button></td>
            </tr>
          ))}</tbody>
        </table></div>
        <div className="bd"><button className="btn" onClick={() => add('employees')}>Add employee</button></div>
      </>
    );
  } else if (sec === 'pods') {
    body = (
      <>
        <div className="tblwrap"><table className="tbl">
          <thead><tr><th>Pod</th><th>Pod lead</th><th>People</th><th /></tr></thead>
          <tbody>{db.pods.map((p) => {
            const es = db.employees.filter((e) => e.podId === p.id);
            return (
              <tr key={p.id}>
                <td><Field value={p.name} onCommit={(v) => patch('pods', p.id, { name: v })} aria-label="Pod name" /></td>
                <td><Pick label="Pod lead" value={p.leadId} options={es.map((e) => [e.id, e.name])} blank="No lead" onChange={(v) => patch('pods', p.id, { leadId: v || null })} /></td>
                <td className="num">{es.length}</td>
                <td><button className="btn sm danger" onClick={() => del('pods', p.id)}>Remove</button></td>
              </tr>
            );
          })}</tbody>
        </table></div>
        <div className="bd"><button className="btn" onClick={() => add('pods')}>Add pod</button></div>
      </>
    );
  } else if (sec === 'brands') {
    const calOpts = Object.entries(s.presets).concat([['custom', 'Custom closed days']]);
    body = (
      <>
        {db.brands.map((b) => {
          const ps = db.processes.filter((p) => p.brandId === b.id);
          return (
            <div key={b.id} className="bd" style={{ borderBottom: '1px solid var(--line2)' }}>
              <div className="acts" style={{ marginBottom: 8 }}>
                <Field value={b.name} onCommit={(v) => patch('brands', b.id, { name: v })} aria-label="Brand name" />
                <button className="btn sm" onClick={() => add('processes', { brandId: b.id })}>Add process</button>
                <button className="btn sm danger" onClick={() => del('brands', b.id)}>Remove brand</button>
              </div>
              {ps.length ? (
                <div className="tblwrap"><table className="tbl">
                  <thead><tr><th>Process</th><th>Type</th><th>Operating calendar</th><th>Min staff</th><th>Day overrides</th><th /></tr></thead>
                  <tbody>{ps.map((p) => {
                    const setMin = (def, by) => patch('processes', p.id, { minStaff: { def, byWeekday: by } });
                    return (
                      <tr key={p.id}>
                        <td><Field value={p.name} onCommit={(v) => patch('processes', p.id, { name: v })} aria-label="Process name" /></td>
                        <td><Pick label="Type" value={p.type} options={TYPES.map((t) => [t, t])} onChange={(v) => patch('processes', p.id, { type: v })} /></td>
                        <td>
                          <Pick label="Calendar" value={p.calendar} options={calOpts} onChange={(v) => patch('processes', p.id, { calendar: v })} />
                          {p.calendar === 'custom' && (
                            <>
                              <div className="small muted">Closed on:</div>
                              <Days value={p.closedWeekdays} onChange={(v) => patch('processes', p.id, { closedWeekdays: v })} />
                              <label className="small"><input type="checkbox" checked={!!p.closedOnHolidays} onChange={(ev) => patch('processes', p.id, { closedOnHolidays: ev.target.checked })} /> Closed on public holidays</label>
                            </>
                          )}
                        </td>
                        <td><Field type="number" value={p.minStaff.def} onCommit={(v) => setMin(v, p.minStaff.byWeekday)} aria-label="Minimum staff" /></td>
                        <td><span className="wdrow">{WEEK.map((w) => (
                          <label key={w} className="small">{WD[w]}<Field type="number" value={(p.minStaff.byWeekday || {})[w]} onCommit={(v) => setMin(p.minStaff.def, { ...p.minStaff.byWeekday, [w]: v })} aria-label={`${WD[w]} minimum`} /></label>
                        ))}</span></td>
                        <td><button className="btn sm danger" onClick={() => del('processes', p.id)}>Remove</button></td>
                      </tr>
                    );
                  })}</tbody>
                </table></div>
              ) : <div className="small muted">No processes yet</div>}
            </div>
          );
        })}
        <div className="bd"><button className="btn" onClick={() => add('brands')}>Add brand</button></div>
      </>
    );
  } else if (sec === 'assign') {
    body = (
      <>
        <div className="bd small muted">Who handles which process. A process can have several people, and a person can handle many processes and brands.</div>
        <div className="tblwrap"><table className="tbl">
          <thead><tr><th>Brand · process</th><th>Assigned employees</th><th>Add</th></tr></thead>
          <tbody>{db.processes.map((p) => {
            const ids = s.empsOf[p.id] || [];
            return (
              <tr key={p.id}>
                <td>{L.label(p.id)}</td>
                <td><div className="chips">{ids.map((e) => <button key={e} className="chip" title={`Remove ${L.emp[e].name}`} onClick={() => call('DELETE', `/api/assignments/${e}/${p.id}`)}>{L.emp[e].name} ×</button>)}{!ids.length && <span className="muted small">Nobody</span>}</div></td>
                <td><select aria-label={`Add employee to ${L.label(p.id)}`} value="" onChange={(ev) => ev.target.value && call('POST', '/api/assignments', { empId: ev.target.value, processId: p.id })}>
                  <option value="">Add</option>{db.employees.filter((e) => !ids.includes(e.id)).map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
                </select></td>
              </tr>
            );
          })}</tbody>
        </table></div>
      </>
    );
  } else if (sec === 'leave') {
    body = (
      <div className="bd sect">
        <div className="form">
          <label>Employee<Pick value={ab.empId} options={db.employees.map((e) => [e.id, e.name])} onChange={(v) => setAb({ ...ab, empId: v })} /></label>
          <label>Date<input type="date" value={ab.date} onChange={(ev) => setAb({ ...ab, date: ev.target.value })} /></label>
          <label>Type<Pick value={ab.type} options={[['L', 'Leave'], ['CO', 'Comp-off']]} onChange={(v) => setAb({ ...ab, type: v })} /></label>
          <button className="btn" onClick={() => call('POST', '/api/absences', ab)}>Add absence</button>
        </div>
        <div className="tblwrap"><table className="tbl">
          <thead><tr><th>Employee</th><th>Date</th><th>Type</th><th /></tr></thead>
          <tbody>{db.absences.slice().sort((x, y) => x.date.localeCompare(y.date)).map((x) => (
            <tr key={x.id}><td>{(L.emp[x.empId] || {}).name || x.empId}</td><td className="num">{x.date}</td><td>{x.type === 'L' ? 'Leave' : 'Comp-off'}</td><td><button className="btn sm danger" onClick={() => call('DELETE', `/api/absences/${x.id}`)}>Remove</button></td></tr>
          ))}</tbody>
        </table></div>
        <h3>Public holidays</h3>
        <div className="form">
          <label>Date<input type="date" value={hol.date} onChange={(ev) => setHol({ ...hol, date: ev.target.value })} /></label>
          <label>Name<input type="text" placeholder="Holiday name" value={hol.name} onChange={(ev) => setHol({ ...hol, name: ev.target.value })} /></label>
          <button className="btn" onClick={async () => { if (await call('POST', '/api/holidays', hol)) setHol({ date: '', name: '' }); }}>Add holiday</button>
        </div>
        <div className="tblwrap"><table className="tbl"><tbody>{db.holidays.slice().sort((x, y) => x.date.localeCompare(y.date)).map((h) => (
          <tr key={h.date}><td className="num">{h.date}</td><td>{h.name}</td><td><button className="btn sm danger" onClick={() => call('DELETE', `/api/holidays/${h.date}`)}>Remove</button></td></tr>
        ))}</tbody></table></div>
      </div>
    );
  } else if (sec === 'rules') {
    const t = db.settings;
    const rule = (k, label) => <label>{label}<Field type="number" value={t[k]} onCommit={(v) => call('PATCH', '/api/settings', { [k]: v })} /></label>;
    body = (
      <>
        <div className="bd form">
          {rule('maxConsecutive', 'Maximum consecutive working days')}
          {rule('maxCoversPerDay', 'Maximum cover assignments per person per day')}
          {rule('maxProcessesPerDay', 'Maximum processes per person per day')}
          <label className="inl"><input type="checkbox" checked={!!t.holidayCountsAsRest} onChange={(ev) => call('PATCH', '/api/settings', { holidayCountsAsRest: ev.target.checked })} /> A public holiday off counts as that week's rest day</label>
        </div>
        <div className="bd small muted">A week needs at least the employee's configured number of rest days (weekly off, leave, comp-off or holiday off). Weeks with fewer than four days inside the month are not checked.</div>
      </>
    );
  } else {
    body = (
      <div className="bd sect">
        <div className="small muted">All data is JSON. Copy it to back it up, or paste a file here to load it. Loading replaces everything and clears every roster.</div>
        <textarea rows={10} value={json} onChange={(ev) => setJson(ev.target.value)} aria-label="Data JSON" />
        <div className="acts">
          <button className="btn" onClick={() => navigator.clipboard.writeText(json).then(() => say('Copied'), () => say('Select the text and copy it with Ctrl+C.'))}>Copy JSON</button>
          <button className="btn" onClick={() => { try { call('PUT', '/api/db', { db: JSON.parse(json) }); } catch (e) { say('That JSON could not be loaded: ' + e.message); } }}>Load pasted JSON</button>
          <button className="btn danger" onClick={() => window.confirm('Replace everything with the sample data?') && call('POST', '/api/reset').then(() => setJson(''))}>Reset to sample data</button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="hd">
        <h2>Setup</h2>
        <div className="seg" role="group" aria-label="Setup section">{SECTIONS.map(([k, l]) => <button key={k} aria-pressed={sec === k} onClick={() => { setSec(k); if (k === 'data') setJson(JSON.stringify(db, null, 1)); }}>{l}</button>)}</div>
      </div>
      {body}
    </div>
  );
}
