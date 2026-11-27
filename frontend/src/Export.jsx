import { useEffect, useState } from 'react';
import { monthLabel } from './util.js';
import { csvUrl } from './api.js';

export default function Export({ s, call, say }) {
  const [csv, setCsv] = useState('');
  useEffect(() => { call('GET', '/api/roster/csv').then((o) => o && setCsv(o.csv)); }, [s]); // eslint-disable-line react-hooks/exhaustive-deps
  const copy = () => navigator.clipboard.writeText(csv).then(() => say('Copied'), () => say('Select the text and copy it with Ctrl+C.'));
  return (
    <div className="card">
      <div className="hd"><h2>Export {monthLabel(s.month)}</h2><div className="acts"><button className="btn primary" onClick={copy}>Copy CSV</button><a className="btn" href={csvUrl(s.month)}>Download CSV</a></div></div>
      <div className="bd sect">
        <div className="small muted">Open in Excel or Google Sheets. Each cell shows W (working), WO, L, CO, H, plus any cover assignment.</div>
        <textarea rows={14} readOnly value={csv} aria-label="Roster CSV" />
      </div>
    </div>
  );
}
