import { useMemo, useState } from 'react';
import { addDays, dayTotals, fmtDate, litresText, planFor, today } from '../../shared/logic';
import { Header, useApp } from '../ui';

export default function Tomorrow() {
  const { session, data } = useApp();
  const [offset, setOffset] = useState(1);
  const date = addDays(today(), offset);
  const bottleMl = session.vendor?.bottle_ml || 500;
  const t = useMemo(() => dayTotals(data.customers, date, data.changes, data.addons, data.productMap, bottleMl), [data, date, bottleMl]);
  const cutoff = session.vendor?.cutoff_hour ?? 22;
  const now = new Date();
  const locked = offset === 1 && now.getHours() >= cutoff;
  const byArea = useMemo(() => {
    const m = new Map<string, { litres: number; stops: number }>();
    for (const c of data.customers) {
      const p = planFor(c, date, data.changes, data.addons, data.productMap);
      if (!p.active || p.paused) continue;
      const k = c.area || 'No area';
      const a = m.get(k) || { litres: 0, stops: 0 };
      a.litres += p.litres;
      a.stops++;
      m.set(k, a);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [data, date]);

  return (
    <div>
      <Header title={offset === 1 ? 'Tomorrow' : fmtDate(date)} sub={fmtDate(date)} />
      <div className="pad">
        <div className="row gap small-links">
          {offset > 1 && (
            <button className="link" onClick={() => setOffset(offset - 1)}>
              ‹ Day before
            </button>
          )}
          <button className="link" onClick={() => setOffset(offset + 1)}>
            Next day ›
          </button>
        </div>
        <div className="card load">
          <div className="muted">Milk to collect</div>
          <div className="big-num">{litresText(t.litres)}</div>
          <div className="muted">
            {t.bottles} bottles · {t.stops} stops · {t.paused.length} paused
          </div>
          {offset === 1 && (
            <div className={`small mt ${locked ? 'ok-text' : 'muted'}`}>
              {locked ? `Changes closed at ${cutoff > 12 ? cutoff - 12 : cutoff} ${cutoff >= 12 ? 'PM' : 'AM'}. This is final.` : `Customers can change until ${cutoff > 12 ? cutoff - 12 : cutoff} ${cutoff >= 12 ? 'PM' : 'AM'} tonight.`}
            </div>
          )}
        </div>
        {t.milk.length > 1 && (
          <div className="card">
            <h3>Milk by type</h3>
            {t.milk.map((m) => (
              <div className="line" key={m.name}>
                <span>{m.name}</span>
                <b>{litresText(m.litres)}</b>
              </div>
            ))}
          </div>
        )}
        {t.addons.length > 0 && (
          <div className="card">
            <h3>Add-ons</h3>
            {t.addons.map((a) => (
              <div className="line" key={a.name}>
                <span>{a.name}</span>
                <b>{+a.qty.toFixed(2)}</b>
              </div>
            ))}
          </div>
        )}
        <div className="card">
          <h3>By area</h3>
          {byArea.map(([name, a]) => (
            <div className="line" key={name}>
              <span>
                {name} <span className="muted">· {a.stops} stops</span>
              </span>
              <b>{litresText(a.litres)}</b>
            </div>
          ))}
        </div>
        {t.changed.length > 0 && (
          <div className="card">
            <h3>Changed ({t.changed.length})</h3>
            {t.changed.map(({ c, litres }) => (
              <div className="line" key={c.id}>
                <span>{c.name}</span>
                <span>
                  <s className="muted">{litresText(c.litres)}</s> → <b>{litresText(litres)}</b>
                </span>
              </div>
            ))}
          </div>
        )}
        {t.paused.length > 0 && (
          <div className="card">
            <h3>Paused ({t.paused.length})</h3>
            {t.paused.map((c) => (
              <div className="line" key={c.id}>
                <span>{c.name}</span>
                <span className="muted">{c.area}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
