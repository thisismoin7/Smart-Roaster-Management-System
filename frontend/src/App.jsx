import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from './api.js';
import { lookup, monthLabel, plural } from './util.js';
import Roster from './Roster.jsx';
import Inspector from './Inspector.jsx';
import Issues from './Issues.jsx';
import Changes from './Changes.jsx';
import Plans from './Plans.jsx';
import Setup from './Setup.jsx';
import Export from './Export.jsx';

const TABS = [['roster', 'Roster'], ['issues', 'Issues'], ['changes', 'Changes'], ['plans', 'Plans'], ['setup', 'Setup'], ['export', 'Export']];

function Kpis({ k }) {
  const kpi = (cls, l, v) => <div className={`kpi ${cls}`}><span className="l">{l}</span><span className="v">{v}</span></div>;
  return (
    <div className="kpis">
      {kpi(k.pct >= 99.9 ? 'good' : 'bad', 'Coverage met', k.pct.toFixed(1) + '%')}
      {kpi(k.gaps ? 'bad' : 'good', 'Coverage gaps', k.gaps)}
      {kpi(k.errors ? 'bad' : 'good', 'Errors', k.errors)}
      {kpi(k.warns ? 'warn' : '', 'Warnings', k.warns)}
      {kpi('', 'Preferences missed', k.prefs)}
      {kpi('', 'Backup covers', k.covers)}
    </div>
  );
}

export default function App() {
  const [month, setMonth] = useState('2026-12');
  const [s, setS] = useState(null);
  const [fatal, setFatal] = useState('');
  const [tab, setTab] = useState('roster');
  const [view, setView] = useState('company');
  const [sel, setSel] = useState({});
  const [insp, setInsp] = useState(null);
  const [toast, setToast] = useState('');
  const [confirm, setConfirm] = useState('');
  const [plan, setPlan] = useState('balanced');
  const [useBackups, setUseBackups] = useState(true);
  const timers = useRef({});

  const say = useCallback((m) => { setToast(m); clearTimeout(timers.current.toast); timers.current.toast = setTimeout(() => setToast(''), 4500); }, []);
  const ask = (key) => { setConfirm(key); clearTimeout(timers.current.confirm); timers.current.confirm = setTimeout(() => setConfirm(''), 4000); };

  // One call path for every request: view-model responses replace state, anything else is returned to the caller.
  const call = useCallback(async (method, path, body) => {
    try {
      const out = await api(method, path, month, body);
      if (out && out.days) { setS(out); if (out.note) say(out.note); }
      return out;
    } catch (e) { say(e.message); return null; }
  }, [month, say]);

  useEffect(() => {
    let live = true;
    setInsp(null);
    api('GET', '/api/state', month).then((o) => { if (live) { setS(o); setFatal(''); } }).catch((e) => live && setFatal(e.message));
    return () => { live = false; };
  }, [month]);

  const L = useMemo(() => (s ? lookup(s) : null), [s]);
  if (fatal) return <div className="wrap"><div className="card"><div className="empty"><h2>Cannot reach the Rosterline API</h2><p>{fatal}</p><p className="small muted">Start it with <code>npm start</code> in /backend.</p></div></div></div>;
  if (!s) return <div className="wrap"><div className="empty">Loading</div></div>;

  const r = s.roster, k = s.stats;
  const act = {
    generate: (p) => { if (r && !p && confirm !== 'gen') return ask('gen'); setConfirm(''); setInsp(null); return call('POST', '/api/roster/generate', { plan: p || plan, useBackups }); },
    resolve: () => call('POST', '/api/roster/resolve'),
    repair: () => call('POST', '/api/roster/repair'),
    toggle: (empId, date) => call('POST', '/api/roster/toggle', { empId, date }),
    apply: (suggestion) => call('POST', '/api/roster/apply', { suggestion }),
    removeCover: (x) => call('POST', '/api/roster/cover/remove', { empId: x.empId, processId: x.processId, date: x.date }),
    suggest: (processId, date) => api('POST', '/api/roster/suggestions', month, { processId, date }).catch(() => null),
    openProc: (pid, d, go) => { if (go) { setView('process'); setSel((v) => ({ ...v, process: pid })); setTab('roster'); } if (d) setInsp({ type: 'pd', pid, d }); },
    openEmp: (id) => { setView('employee'); setSel((v) => ({ ...v, employee: id })); setTab('roster'); setInsp(null); },
    publish: () => {
      if (k.errors && confirm !== 'pub') return ask('pub');
      setConfirm('');
      return call('POST', '/api/roster/publish', { acknowledge: true });
    },
  };
  const pick = (i) => { setInsp(i); if (tab === 'issues') setTab('roster'); };
  const pub = s.published;
  const status = !r ? null : !pub ? <span className="pill">Draft</span>
    : pub.changesSince ? <span className="pill warn">Published · {plural(pub.changesSince, 'change')} since</span> : <span className="pill ok">Published</span>;

  let content;
  if (!r && tab !== 'setup') {
    content = <div className="card"><div className="empty"><h2>No roster for {monthLabel(month)} yet</h2><p>Generate one from the current employees, brand calendars, leave and holidays.</p><button className="btn primary" onClick={() => act.generate()}>Generate roster</button></div></div>;
  } else if (tab === 'setup') content = <Setup s={s} L={L} call={call} say={say} />;
  else if (tab === 'roster') content = <Roster s={s} L={L} view={view} setView={(v) => { setView(v); setInsp(null); }} sel={sel} setSel={setSel} insp={insp} pick={pick} />;
  else if (tab === 'issues') content = <Issues s={s} act={act} />;
  else if (tab === 'changes') content = <Changes key={month} s={s} L={L} call={call} />;
  else if (tab === 'plans') content = <Plans s={s} call={call} act={act} useBackups={useBackups} />;
  else content = <Export s={s} call={call} say={say} />;
  const showInsp = r && insp && (tab === 'roster' || tab === 'issues');

  return (
    <>
      <div className="wrap">
        <div className="top">
          <div className="logo"><b>Rosterline</b><span>{plural(s.db.employees.length, 'employee')} · {plural(s.db.brands.length, 'brand')} · {plural(s.db.pods.length, 'pod')}</span></div>
          <div className="controls">
            <input type="month" value={month} aria-label="Month" onChange={(ev) => ev.target.value && setMonth(ev.target.value)} />
            <label className="chip"><input type="checkbox" checked={useBackups} onChange={(ev) => setUseBackups(ev.target.checked)} /> Auto-assign backups</label>
            <select aria-label="Plan" value={plan} onChange={(ev) => setPlan(ev.target.value)}>{Object.entries(s.plans).map(([p, l]) => <option key={p} value={p}>{l}</option>)}</select>
            <button className="btn primary" onClick={() => act.generate()}>{confirm === 'gen' ? 'Replace current roster?' : r ? 'Regenerate' : 'Generate roster'}</button>
            {r && <button className={`btn ${confirm === 'pub' ? 'danger' : ''}`} onClick={act.publish} title={k.errors ? 'Open errors are listed in Issues. Publishing records them as acknowledged.' : 'Publish this roster'}>{confirm === 'pub' ? `Publish with ${plural(k.errors, 'open error')}?` : 'Publish'}</button>}
            {status}
          </div>
        </div>
        {r && <Kpis k={k} />}
        {r && (k.errors > 0
          ? <div className="banner bad"><span><b>{plural(k.errors, 'error')}</b> still open. Publishing will ask you to acknowledge them.</span><span className="acts"><button className="btn sm" onClick={act.resolve}>Resolve with backups and shifts</button><button className="btn sm" onClick={() => setTab('issues')}>Review issues</button></span></div>
          : <div className="banner ok"><span><b>No blocking issues.</b> Every required process meets its minimum on every operating day.</span></div>)}
        <nav className="tabs" aria-label="Sections">
          {TABS.map(([t, l]) => <button key={t} aria-current={tab === t} onClick={() => { setTab(t); setInsp(null); }}>{l}{t === 'issues' && r && k.errors ? <span className="count">{k.errors}</span> : null}</button>)}
        </nav>
        <div className={`main ${showInsp ? 'has-insp' : ''}`}>
          <div style={{ minWidth: 0 }}>{content}</div>
          {showInsp && <Inspector s={s} L={L} insp={insp} act={act} close={() => setInsp(null)} />}
        </div>
      </div>
      {toast && <div className="toast" role="status">{toast}</div>}
    </>
  );
}
