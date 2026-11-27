import { useState } from 'react';

const FILTERS = [['all', 'All'], ['error', 'Errors'], ['warn', 'Warnings'], ['pref', 'Preferences']];
const ORDER = { error: 0, warn: 1, pref: 2 };

export default function Issues({ s, act }) {
  const [f, setF] = useState('all');
  const list = s.issues.filter((x) => f === 'all' || x.sev === f).sort((x, y) => ORDER[x.sev] - ORDER[y.sev] || (x.date || '').localeCompare(y.date || ''));
  return (
    <div className="card">
      <div className="hd">
        <div className="chips">
          {FILTERS.map(([k, l]) => <button key={k} className="chip" aria-pressed={f === k} onClick={() => setF(k)}>{l}{k !== 'all' ? ' ' + s.issues.filter((x) => x.sev === k).length : ''}</button>)}
        </div>
        <div className="acts">
          <button className="btn sm" onClick={act.resolve}>Resolve gaps with backups and shifts</button>
          <button className="btn sm" onClick={act.repair}>Repair roster</button>
        </div>
      </div>
      <div className="bd small muted">Errors are mandatory rules (client coverage, weekly rest, maximum consecutive days). Warnings are soft limits. Preferences never override coverage. Nothing is hidden: every unmet requirement appears here with the reason.</div>
      <div className="list">
        {list.slice(0, 250).map((x) => (
          <div key={x.id} className="item">
            <span className={`dot ${x.sev}`} />
            <div><div className="t">{x.title}</div><div className="d">{x.detail}</div></div>
            <div className="acts">
              {x.type === 'GAP' ? <button className="btn sm" onClick={() => act.openProc(x.pid, x.date, true)}>Resolve</button>
                : x.empId ? <button className="btn sm" onClick={() => act.openEmp(x.empId)}>Open schedule</button>
                : x.pid ? <button className="btn sm" onClick={() => act.openProc(x.pid, null, true)}>Open process</button> : null}
            </div>
          </div>
        ))}
        {!list.length && <div className="empty">No issues in this category</div>}
      </div>
      {list.length > 250 && <div className="bd small muted">Showing the first 250 of {list.length}.</div>}
    </div>
  );
}
