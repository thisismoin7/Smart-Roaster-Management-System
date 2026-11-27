import { useState } from 'react';

export default function Plans({ s, call, act, useBackups }) {
  const [rows, setRows] = useState(null);
  const [busy, setBusy] = useState(false);
  const compare = async () => { setBusy(true); const out = await call('GET', `/api/roster/compare?useBackups=${useBackups ? 1 : 0}`); setBusy(false); if (out) setRows(out); };
  const k = s.stats, cur = s.plans[s.roster.meta.plan] || 'edited';
  const cells = (x) => <><td className="num">{x.gaps}</td><td className="num">{x.covers}</td><td className="num">{x.prefs}</td><td className="num">{x.weekendSpread}</td><td className="num">{x.errors}</td></>;
  return (
    <div className="card">
      <div className="hd"><h2>Compare alternative roster plans</h2><button className="btn primary" onClick={compare}>{busy ? 'Working' : 'Generate and compare'}</button></div>
      <div className="bd small muted">Each plan runs the same constraints with different priorities. Coverage-first spreads weekly offs to protect thin brands; Preference-first honours preferred off days wherever coverage allows; Balanced sits between. Fewer gaps and covers is better. Weekend-off spread is the gap between the most and least weekend offs any one person gets, so lower is fairer.</div>
      <div className="tblwrap">
        <table className="tbl">
          <thead><tr><th>Plan</th><th>Open gaps</th><th>Backup covers used</th><th>Preferences missed</th><th>Weekend-off spread</th><th>Errors</th><th /></tr></thead>
          <tbody>
            <tr><td><b>Current roster</b> <span className="muted small">({cur})</span></td>{cells(k)}<td /></tr>
            {(rows || []).map((x) => <tr key={x.plan}><td><b>{x.label}</b></td>{cells(x.stats)}<td><button className="btn sm primary" onClick={() => act.generate(x.plan)}>Use this plan</button></td></tr>)}
          </tbody>
        </table>
      </div>
    </div>
  );
}
