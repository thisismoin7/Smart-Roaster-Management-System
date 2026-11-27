import { useEffect, useState } from 'react';
import { STATUS_TEXT, fmtDate, plural } from './util.js';

export default function Inspector({ s, L, insp, act, close }) {
  const [sug, setSug] = useState({ suggestions: [], candidates: [] });
  const [manual, setManual] = useState('');
  const gapNow = insp.type === 'pd' && L.proc[insp.pid] ? L.cov(insp.pid, insp.d).gap : false;

  // Suggestions are computed by the server against the current roster; refetch whenever it changes.
  useEffect(() => {
    if (insp.type !== 'pd' || !gapNow) { setSug({ suggestions: [], candidates: [] }); return undefined; }
    let live = true;
    act.suggest(insp.pid, insp.d).then((r) => { if (live && r) { setSug(r); setManual(r.candidates[0] ? r.candidates[0].empId : ''); } });
    return () => { live = false; };
  }, [insp.type, insp.pid, insp.d, gapNow, s]); // eslint-disable-line react-hooks/exhaustive-deps

  let inner = null;
  if (insp.type === 'pd' && L.proc[insp.pid]) {
    const p = L.proc[insp.pid], o = L.cov(insp.pid, insp.d);
    const covs = s.roster.covers.filter((x) => x.processId === insp.pid && x.date === insp.d);
    const iss = s.issues.find((x) => x.id === `gap|${insp.pid}|${insp.d}`);
    const assigned = s.empsOf[insp.pid] || [];
    inner = (
      <>
        <div><h2>{L.label(insp.pid)}</h2><div className="muted small">{fmtDate(insp.d)} · requires {o.req} · has {o.have}</div></div>
        <dl className="kv">
          {assigned.length ? assigned.map((e) => <div key={e} style={{ display: 'contents' }}><dt>{L.emp[e].name}</dt><dd>{STATUS_TEXT[L.status(e, insp.d)]}</dd></div>) : <><dt>Assigned</dt><dd>Nobody</dd></>}
        </dl>
        {covs.length > 0 && (
          <div><h3>Cover</h3>
            {covs.map((x) => (
              <div key={x.empId} className="acts" style={{ justifyContent: 'space-between' }}>
                <span>{L.emp[x.empId].name}{x.auto && <span className="muted small"> (auto)</span>}</span>
                <button className="btn sm" onClick={() => act.removeCover(x)}>Remove</button>
              </div>
            ))}
          </div>
        )}
        {o.gap ? (
          <>
            <div className="banner bad small">{iss ? iss.detail : ''}</div>
            <h3>Possible resolutions</h3>
            {sug.suggestions.length ? sug.suggestions.map((x, k) => (
              <div key={k} className="sug"><b>{x.label}</b><span className="n">{x.note}</span><div className="acts"><button className="btn sm primary" onClick={() => act.apply(x)}>Apply</button></div></div>
            )) : <div className="sug"><b>No automatic resolution</b><span className="n">Nobody who is working that day has the required skill. Options: move the absent person's leave, train a backup in this process, or lower the minimum for the day.</span></div>}
            {iss && iss.cause === 'leave' && <div className="small muted">Leave is an approved constraint. The system will not move it; ask the employee or manager to reschedule if no cover is possible.</div>}
            {sug.candidates.length > 0 && (
              <div className="form">
                <label>Choose a cover manually
                  <select value={manual} onChange={(ev) => setManual(ev.target.value)}>{sug.candidates.map((x) => <option key={x.empId} value={x.empId}>{x.name} · {x.label}</option>)}</select>
                </label>
                <button className="btn sm" onClick={() => act.apply({ type: 'cover', empId: manual, pid: insp.pid, date: insp.d })}>Assign</button>
              </div>
            )}
          </>
        ) : o.req > 0 ? <div className="pill ok" style={{ alignSelf: 'flex-start' }}>Coverage met</div>
          : <div className="small muted">{p.name} does not operate on this day ({s.presets[p.calendar] || 'custom calendar'}).</div>}
      </>
    );
  } else if (insp.type === 'cell' && L.emp[insp.e]) {
    const e = L.emp[insp.e], st = L.status(e.id, insp.d), covs = L.cvOf(e.id, insp.d);
    const own = (s.procsOf[e.id] || []).filter((p) => L.cov(p, insp.d).req > 0);
    const lbl = st === 'W' ? 'Mark as weekly off' : st === 'WO' ? 'Return to working' : 'Work this holiday';
    inner = (
      <>
        <div><h2>{e.name}</h2><div className="muted small">{fmtDate(insp.d)} · {STATUS_TEXT[st]}</div></div>
        <dl className="kv">
          <dt>Pod</dt><dd>{(L.pod[e.podId] || {}).name || 'None'}</dd>
          <dt>Own processes today</dt><dd>{own.length ? own.map((p) => <div key={p}>{L.label(p)}{L.cov(p, insp.d).gap ? ' (short)' : ''}</div>) : 'None operating'}</dd>
        </dl>
        {covs.length > 0 && (
          <div><h3>Covering</h3>
            {covs.map((x) => (
              <div key={x.processId} className="acts" style={{ justifyContent: 'space-between' }}>
                <span>{L.label(x.processId)}</span><button className="btn sm" onClick={() => act.removeCover(x)}>Remove</button>
              </div>
            ))}
          </div>
        )}
        {st === 'L' || st === 'CO'
          ? <div className="small muted">Approved {st === 'L' ? 'leave' : 'comp-off'} is a fixed constraint. Edit it in Setup, then Setup → Leave.</div>
          : <><div className="acts"><button className="btn primary" onClick={() => act.toggle(e.id, insp.d)}>{lbl}</button></div><div className="small muted">The roster is re-validated straight away and any new gap is reported.</div></>}
      </>
    );
  } else if (insp.type === 'day') {
    const g = s.gaps.filter((x) => x.date === insp.d);
    inner = (
      <>
        <div><h2>{fmtDate(insp.d)}</h2><div className="muted small">{plural(g.length, 'gap')}</div></div>
        {g.map((x) => <div key={x.pid} className="sug"><b>{L.label(x.pid)}</b><span className="n">has {x.have} of {x.req}</span><div className="acts"><button className="btn sm" onClick={() => act.openProc(x.pid, x.date, false)}>Open</button></div></div>)}
      </>
    );
  }
  if (!inner) return null;
  return (
    <aside className="card insp" aria-label="Inspector">
      <div className="hd"><h3>Inspector</h3><button className="btn sm" onClick={close}>Close</button></div>
      <div className="bd">{inner}</div>
    </aside>
  );
}
