import { useState } from 'react';
import { WD, WEEK, LABEL, STATUS_TEXT, monthLabel, plural, wdOf, fmtDate, isWeekend } from './util.js';

const VIEWS = [['company', 'Company'], ['pod', 'Pod'], ['brand', 'Brand'], ['process', 'Process'], ['employee', 'Employee']];

function Legend() {
  const sw = (bg, extra) => <i className="sw" style={bg ? { background: `var(${bg})` } : extra} />;
  return (
    <div className="legend">
      <span>{sw('--wo-bg')}Weekly off</span><span>{sw('--l-bg')}Leave</span><span>{sw('--co-bg')}Comp-off</span>
      <span>{sw('--h-bg')}Public holiday off</span><span>{sw('--cover-bg')}+n covering another process</span>
      <span>{sw('--bad-solid')}Process short of minimum</span>
      <span>{sw(null, { boxShadow: 'inset 0 0 0 2px var(--bad-solid)' })}Absence leaving a gap</span>
      <span>Click any cell to inspect or edit</span>
    </div>
  );
}

function Grid({ s, children }) {
  return (
    <div className="gridwrap">
      <table className="grid">
        <thead>
          <tr>
            <th className="rowh">{monthLabel(s.month)}</th>
            {s.days.map((d) => {
              const hol = s.holidays[d];
              return (
                <th key={d} className={`dh ${isWeekend(d) ? 'we' : ''} ${hol ? 'hol' : ''}`} title={fmtDate(d) + (hol ? ' · ' + hol : '')}>
                  <span>{WD[wdOf(d)][0]}</span><b>{+d.slice(8)}</b>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

const PodRow = ({ s, label, sub }) => (
  <tr className="pod"><th className="rowh" scope="rowgroup"><b>{label}</b><i>{sub}</i></th><td colSpan={s.days.length} /></tr>
);

function SumRow({ s, pick }) {
  return (
    <tr className="sum">
      <th className="rowh" scope="row"><b>Coverage gaps per day</b><i>Click a red day to list them</i></th>
      {s.days.map((d) => {
        const n = s.gaps.filter((g) => g.date === d).length;
        return <td key={d} className={`sumcell ${n ? 'bad' : 'zero'}`} onClick={n ? () => pick({ type: 'day', d }) : undefined} title={`${n ? plural(n, 'coverage gap') : 'No gaps'} on ${fmtDate(d)}`}>{n || '·'}</td>;
      })}
    </tr>
  );
}

function ProcRow({ s, L, pid, insp, pick }) {
  const p = L.proc[pid];
  return (
    <tr>
      <th className="rowh" scope="row"><b>{(L.brand[p.brandId] || {}).name}</b><i>{p.name} · {(s.empsOf[pid] || []).length} assigned</i></th>
      {s.days.map((d) => {
        const { req, have, gap } = L.cov(pid, d), we = isWeekend(d) ? 'we' : '';
        if (req === 0) return <td key={d} className={`pc closed ${we}`} title={`Closed on ${fmtDate(d)}`}>–</td>;
        const on = insp && insp.type === 'pd' && insp.pid === pid && insp.d === d ? ' sel' : '';
        return <td key={d} className={`pc ${gap ? 'gap' : have > req ? 'over' : 'ok'}${on}`} onClick={() => pick({ type: 'pd', pid, d })} title={`${L.label(pid)} · ${fmtDate(d)} · ${have} of ${req}`}>{have}/{req}</td>;
      })}
    </tr>
  );
}

function EmpRow({ s, L, e, meta, insp, pick }) {
  const isLead = s.db.pods.some((p) => p.leadId === e.id);
  const sub = meta != null ? meta : e.float ? 'Floating backup' : L.brandsOf(e.id).join(', ');
  return (
    <tr>
      <th className="rowh" scope="row"><b>{e.name}{isLead && <span className="muted small"> (lead)</span>}</b><i>{sub}</i></th>
      {s.days.map((d, i) => {
        const st = s.status[e.id][i], cv = L.cvOf(e.id, d);
        let cls = `cell c-${st}${isWeekend(d) ? ' we' : ''}`, txt = LABEL[st];
        if (st === 'W' && cv.length) { cls += ' cover'; txt = '+' + cv.length; }
        if (st !== 'W' && (s.procsOf[e.id] || []).some((p) => L.cov(p, d).gap)) cls += ' causes';
        if (insp && insp.type === 'cell' && insp.e === e.id && insp.d === d) cls += ' sel';
        const tip = `${e.name} · ${fmtDate(d)} · ${STATUS_TEXT[st]}${cv.length ? ' · covering ' + cv.map((x) => L.label(x.processId)).join(', ') : ''}`;
        return <td key={d} className={cls} title={tip} onClick={() => pick({ type: 'cell', e: e.id, d })}>{txt}</td>;
      })}
    </tr>
  );
}

function EmployeeView({ s, L, e, pick }) {
  if (!e) return <div className="empty">No employees yet. Add one in Setup.</div>;
  const first = (wdOf(s.days[0]) + 6) % 7;
  const sts = s.status[e.id];
  const count = (x) => sts.filter((v) => v === x).length;
  const wk = s.days.filter((d, i) => isWeekend(d) && sts[i] === 'WO').length;
  const covers = s.roster.covers.filter((x) => x.empId === e.id).length;
  const procs = s.procsOf[e.id] || [];
  return (
    <>
      <div className="bd two">
        <div className="cal">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <div key={d} className="dn">{d}</div>)}
          {Array.from({ length: first }, (_, i) => <div key={'b' + i} className="blank" />)}
          {s.days.map((d, i) => {
            const st = sts[i], cv = L.cvOf(e.id, d), hol = s.holidays[d];
            const own = procs.filter((p) => L.cov(p, d).req > 0).map((p) => L.proc[p].type);
            const txt = st === 'W' ? (cv.length ? 'Cover: ' + cv.map((x) => (L.brand[L.proc[x.processId].brandId] || {}).name).join(', ') : own.length ? own.join(' + ') : 'Working') : STATUS_TEXT[st].replace('on ', '').replace('off for the ', '');
            return (
              <div key={d} className={`day s-${st} ${cv.length ? 'cv' : ''}`} title={fmtDate(d)} onClick={() => pick({ type: 'cell', e: e.id, d })}>
                <b>{+d.slice(8)}</b>{hol && <span className="small"> {hol}</span>}<small>{txt}</small>
              </div>
            );
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <dl className="kv">
            <dt>Pod</dt><dd>{(L.pod[e.podId] || {}).name || 'None'}</dd>
            <dt>Working days</dt><dd className="num">{count('W')}</dd>
            <dt>Weekly offs</dt><dd className="num">{count('WO')} ({wk} on weekends)</dd>
            <dt>Leave / comp-off</dt><dd className="num">{count('L')} / {count('CO')}</dd>
            <dt>Holiday off</dt><dd className="num">{count('H')}</dd>
            <dt>Cover days</dt><dd className="num">{covers}</dd>
            <dt>Preferred off</dt><dd>{(e.preferredOff || []).map((x) => WD[x]).join(', ') || 'None'}</dd>
            <dt>Skills</dt><dd>{(e.skills || []).join(', ') || 'None'}</dd>
          </dl>
          <h3>Assigned processes</h3>
          {procs.length ? procs.map((p) => <div key={p} className="small"><b>{L.label(p)}</b><br /><span className="muted">{L.meta(L.proc[p])}</span></div>) : <div className="small muted">No assigned processes. Acts as a backup resource.</div>}
        </div>
      </div>
      <Legend />
    </>
  );
}

export default function Roster({ s, L, view, setView, sel, setSel, insp, pick }) {
  const [showProc, setShowProc] = useState(false);
  const db = s.db;
  const opts = { pod: db.pods.map((p) => [p.id, p.name]), brand: db.brands.map((b) => [b.id, b.name]), process: db.processes.map((p) => [p.id, L.label(p.id)]), employee: db.employees.map((e) => [e.id, e.name]) }[view];
  const cur = opts && (opts.some((o) => o[0] === sel[view]) ? sel[view] : opts[0] && opts[0][0]);
  const row = { s, L, insp, pick };
  const coverers = (pids) => new Set(s.roster.covers.filter((x) => pids.includes(x.processId)).map((x) => x.empId));

  let title = 'Company roster', body;
  if (view === 'company') {
    const nopod = db.employees.filter((e) => !L.pod[e.podId]);
    body = (
      <>
        <Grid s={s}>
          <SumRow s={s} pick={pick} />
          {showProc && <PodRow s={s} label="Process coverage" sub="have / required, every process" />}
          {showProc && db.processes.map((p) => <ProcRow key={p.id} {...row} pid={p.id} />)}
          {db.pods.map((pod) => {
            const es = db.employees.filter((e) => e.podId === pod.id);
            return [
              <PodRow key={pod.id} s={s} label={pod.name} sub={`Lead: ${(L.emp[pod.leadId] || {}).name || 'unassigned'} · ${es.length} ${es.length === 1 ? 'person' : 'people'}`} />,
              ...es.map((e) => <EmpRow key={e.id} {...row} e={e} />),
            ];
          })}
          {nopod.length > 0 && <PodRow s={s} label="No pod" sub="" />}
          {nopod.map((e) => <EmpRow key={e.id} {...row} e={e} />)}
        </Grid>
        <Legend />
      </>
    );
  } else if (view === 'employee') {
    title = 'Employee schedule';
    body = <EmployeeView s={s} L={L} e={L.emp[cur]} pick={pick} />;
  } else {
    let pids = [], emps = [], sub = '';
    if (view === 'pod') {
      const pod = L.pod[cur]; title = pod ? pod.name : 'Pod';
      emps = db.employees.filter((e) => e.podId === cur);
      pids = [...new Set(emps.flatMap((e) => s.procsOf[e.id] || []))];
      sub = pod ? `Lead: ${(L.emp[pod.leadId] || {}).name || 'unassigned'}` : '';
    } else if (view === 'brand') {
      title = (L.brand[cur] || {}).name || 'Brand';
      pids = db.processes.filter((p) => p.brandId === cur).map((p) => p.id);
      const set = new Set([...pids.flatMap((p) => s.empsOf[p] || []), ...coverers(pids)]);
      emps = db.employees.filter((e) => set.has(e.id));
    } else {
      title = cur ? L.label(cur) : 'Process'; pids = cur ? [cur] : [];
      const set = new Set([...(s.empsOf[cur] || []), ...coverers(pids)]);
      emps = db.employees.filter((e) => set.has(e.id));
    }
    const cvSet = coverers(pids);
    body = (
      <>
        <div className="bd" style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {sub && <div className="small muted">{sub}</div>}
          {pids.map((p) => <div key={p} className="small"><b>{L.label(p)}</b> <span className="muted">{L.meta(L.proc[p])}</span></div>)}
        </div>
        <Grid s={s}>
          <PodRow s={s} label="Process coverage" sub="have / required" />
          {pids.map((p) => <ProcRow key={p} {...row} pid={p} />)}
          <PodRow s={s} label="People" sub="assigned, or covering this month" />
          {emps.map((e) => {
            const mine = (s.procsOf[e.id] || []).filter((p) => pids.includes(p)).map((p) => L.proc[p].type);
            const meta = (mine.length ? mine.join(' + ') : '') + (cvSet.has(e.id) ? (mine.length ? ' · ' : '') + 'covers' : '');
            return <EmpRow key={e.id} {...row} e={e} meta={meta} />;
          })}
        </Grid>
        <Legend />
      </>
    );
  }

  return (
    <div className="card">
      <div className="hd">
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          <h2>{title}</h2>
          {opts && <select aria-label={`Choose ${view}`} value={cur || ''} onChange={(ev) => setSel({ ...sel, [view]: ev.target.value })}>{opts.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
        </div>
        <div style={{ display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap' }}>
          {view === 'company' && <label className="chip"><input type="checkbox" checked={showProc} onChange={(ev) => setShowProc(ev.target.checked)} /> Show process coverage</label>}
          <div className="seg" role="group" aria-label="Roster view">
            {VIEWS.map(([k, l]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{l}</button>)}
          </div>
        </div>
      </div>
      {body}
    </div>
  );
}
