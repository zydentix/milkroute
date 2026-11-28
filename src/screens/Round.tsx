import { useMemo, useState } from 'react';
import { addDays, bottlesFor, priceOn, dayTotals, deliveryId, fmtDate, litresText, parseAddons, planFor, sortStops, today, type DayPlan } from '../../shared/logic';
import type { AddonLine, Customer, Delivery } from '../../shared/types';
import { save } from '../sync';
import { Empty, Header, Sheet, Stepper, useApp } from '../ui';
import PaymentSheet from './PaymentSheet';

interface Stop {
  c: Customer;
  plan: DayPlan;
  d: Delivery | undefined;
}

const MISS_REASONS = ['No one home', 'Gate locked', 'Customer said no', 'Ran out of milk', 'Other'];

export default function Round() {
  const { session, data } = useApp();
  const admin = session.role === 'admin';
  const [date, setDate] = useState(today());
  const [filter, setFilter] = useState<'todo' | 'all' | 'done'>('todo');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<Stop | null>(null);
  const [missFor, setMissFor] = useState<Stop | null>(null);
  const [reorder, setReorder] = useState(false);
  const [showPaused, setShowPaused] = useState(false);
  const bottleMl = session.vendor?.bottle_ml || 500;

  const { stops, paused } = useMemo(() => {
    const byId = new Map(data.deliveries.filter((d) => d.date === date).map((d) => [d.customer_id, d]));
    const stops: Stop[] = [];
    const paused: Stop[] = [];
    for (const c of sortStops(data.customers)) {
      const plan = planFor(c, date, data.changes, data.addons, data.productMap);
      if (!plan.active) continue;
      const s = { c, plan, d: byId.get(c.id) };
      (plan.paused && !s.d ? paused : stops).push(s);
    }
    return { stops, paused };
  }, [data, date]);

  const totals = useMemo(() => dayTotals(data.customers, date, data.changes, data.addons, data.productMap, bottleMl), [data, date, bottleMl]);
  const done = stops.filter((s) => s.d).length;

  const shown = stops.filter((s) => {
    if (filter === 'todo' && s.d) return false;
    if (filter === 'done' && !s.d) return false;
    if (q) {
      const t = q.toLowerCase();
      return s.c.name.toLowerCase().includes(t) || s.c.address.toLowerCase().includes(t) || s.c.area.toLowerCase().includes(t);
    }
    return true;
  });

  async function deliver(s: Stop, over?: Partial<Delivery>) {
    const row: Delivery = {
      id: deliveryId(s.c.id, date),
      customer_id: s.c.id,
      date,
      status: 'delivered',
      litres: s.plan.litres,
      milk_product_id: s.plan.milk_product_id,
      milk_name: s.plan.milk_name,
      rate_paise: s.plan.rate_paise,
      addons: JSON.stringify(s.plan.addons),
      bottles_out: bottlesFor(s.plan.litres, bottleMl),
      bottles_in: bottlesFor(s.plan.litres, bottleMl),
      note: '',
      by_user: session.user.id,
      at: Date.now(),
      deleted: 0,
      ...over,
    };
    await save('deliveries', row);
  }

  async function miss(s: Stop, reason: string) {
    await deliver(s, { status: 'missed', litres: 0, addons: '[]', bottles_out: 0, bottles_in: 0, note: reason });
    setMissFor(null);
  }

  async function move(s: Stop, dir: -1 | 1) {
    // Renumber this area's stops and swap the two.
    const area = stops.filter((x) => x.c.area === s.c.area).map((x) => x.c);
    const i = area.findIndex((c) => c.id === s.c.id);
    const j = i + dir;
    if (j < 0 || j >= area.length) return;
    [area[i], area[j]] = [area[j], area[i]];
    for (let k = 0; k < area.length; k++) if (area[k].route_order !== k + 1) await save('customers', { ...area[k], route_order: k + 1 });
  }

  let lastArea = '';
  const isToday = date === today();

  return (
    <div>
      <Header title={isToday ? 'Today’s round' : fmtDate(date)} sub={`${session.vendor?.name || ''} · ${fmtDate(date)}`} />
      <div className="pad">
        <div className="load card">
          <div className="load-main">
            <div>
              <div className="big-num">{litresText(totals.litres)}</div>
              <div className="muted">
                {totals.bottles} bottles · {totals.stops} stops
              </div>
            </div>
            <div className="progress-ring">
              <b>
                {done}/{stops.length}
              </b>
              <span>done</span>
            </div>
          </div>
          {(totals.milk.length > 1 || totals.addons.length > 0) && (
            <div className="addon-row">
              {totals.milk.length > 1 &&
                totals.milk.map((m) => (
                  <span key={m.name} className="pill pill-info">
                    {m.name} {litresText(m.litres)}
                  </span>
                ))}
              {totals.addons.map((a) => (
                <span key={a.name} className="pill">
                  {a.name} × {+a.qty.toFixed(2)}
                </span>
              ))}
            </div>
          )}
          <div className="bar">
            <div style={{ width: `${stops.length ? (done / stops.length) * 100 : 0}%` }} />
          </div>
        </div>

        <div className="row gap">
          <div className="seg">
            {(['todo', 'done', 'all'] as const).map((f) => (
              <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
                {f === 'todo' ? `To do (${stops.length - done})` : f === 'done' ? `Done (${done})` : 'All'}
              </button>
            ))}
          </div>
        </div>
        <div className="row gap">
          <input className="search" placeholder="Search name or street" value={q} onChange={(e) => setQ(e.target.value)} />
          {admin && (
            <button className={`btn small ${reorder ? 'primary' : ''}`} onClick={() => setReorder(!reorder)}>
              {reorder ? 'Done' : 'Reorder'}
            </button>
          )}
        </div>
        {admin && (
          <div className="row gap small-links">
            <button className="link" onClick={() => setDate(addDays(date, -1))}>
              ‹ Previous day
            </button>
            {!isToday && (
              <button className="link" onClick={() => setDate(today())}>
                Back to today
              </button>
            )}
          </div>
        )}

        {shown.length === 0 && (
          <Empty>{stops.length === 0 ? 'No deliveries for this day.' : filter === 'todo' ? 'All stops done. Great work! 🎉' : 'Nothing here.'}</Empty>
        )}

        {shown.map((s, idx) => {
          const head = s.c.area !== lastArea ? (lastArea = s.c.area) || 'No area' : null;
          const st = s.d?.status;
          const addons = s.d ? parseAddons(s.d) : s.plan.addons;
          const litres = s.d ? s.d.litres : s.plan.litres;
          return (
            <div key={s.c.id}>
              {head !== null && <div className="area-head">{head}</div>}
              <div className={`stop ${st || ''}`}>
                <button className="stop-body" onClick={() => setOpen(s)}>
                  <div className="stop-num">{stops.indexOf(s) + 1}</div>
                  <div className="stop-info">
                    <div className="stop-name">{s.c.name}</div>
                    <div className="muted">{s.c.address}</div>
                    <div className="stop-qty">
                      <b>{st === 'missed' ? 'Missed' : litresText(litres)}</b>
                      {data.milks.length > 1 && st !== 'missed' && <span className="muted"> {s.d?.milk_name || s.plan.milk_name}</span>}
                      {addons.map((a) => (
                        <span key={a.product_id} className="pill">
                          {a.name} × {a.qty}
                        </span>
                      ))}
                      {s.plan.changed && !s.d && <span className="pill pill-info">changed</span>}
                      {st === 'missed' && s.d?.note && <span className="muted"> · {s.d.note}</span>}
                    </div>
                    {s.c.notes && <div className="note">📝 {s.c.notes}</div>}
                  </div>
                </button>
                {reorder ? (
                  <div className="stop-actions">
                    <button className="sq" onClick={() => move(s, -1)} disabled={idx === 0} aria-label="Move up">
                      ▲
                    </button>
                    <button className="sq" onClick={() => move(s, 1)} aria-label="Move down">
                      ▼
                    </button>
                  </div>
                ) : st ? (
                  <div className="stop-actions">
                    <div className={`status ${st}`}>{st === 'delivered' ? '✓' : '✗'}</div>
                  </div>
                ) : (
                  <div className="stop-actions">
                    <button className="sq ok" onClick={() => deliver(s)} aria-label="Delivered">
                      ✓
                    </button>
                    <button className="sq bad" onClick={() => setMissFor(s)} aria-label="Not delivered">
                      ✗
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {paused.length > 0 && (
          <div className="paused">
            <button className="link" onClick={() => setShowPaused(!showPaused)}>
              {showPaused ? '▾' : '▸'} Paused today ({paused.length})
            </button>
            {showPaused &&
              paused.map((s) => (
                <div key={s.c.id} className="paused-row">
                  {s.c.name} <span className="muted">· {s.c.area}</span>
                </div>
              ))}
          </div>
        )}
      </div>

      {missFor && (
        <Sheet title={`Not delivered: ${missFor.c.name}`} onClose={() => setMissFor(null)}>
          <div className="choices">
            {MISS_REASONS.map((r) => (
              <button key={r} className="btn" onClick={() => miss(missFor, r)}>
                {r}
              </button>
            ))}
          </div>
        </Sheet>
      )}
      {open && <StopSheet stop={open} date={date} onClose={() => setOpen(null)} onSave={deliver} />}
    </div>
  );
}

function StopSheet({ stop, date, onClose, onSave }: { stop: Stop; date: string; onClose: () => void; onSave: (s: Stop, over: Partial<Delivery>) => Promise<void> }) {
  const { session, data } = useApp();
  const bottleMl = session.vendor?.bottle_ml || 500;
  const d = stop.d;
  const [litres, setLitres] = useState(d ? d.litres : stop.plan.litres);
  const [addons, setAddons] = useState<AddonLine[]>(() => {
    const base = d ? parseAddons(d) : stop.plan.addons;
    // offer every add-on so an extra can be given on the spot; keep planned extras (e.g. a second milk variant)
    const offered = data.products.map((p) => base.find((a) => a.product_id === p.id) || { product_id: p.id, name: p.name, qty: 0, price_paise: priceOn(p, date) });
    return [...offered, ...base.filter((a) => !offered.some((o) => o.product_id === a.product_id))];
  });
  const [out, setOut] = useState(d ? d.bottles_out : bottlesFor(stop.plan.litres, bottleMl));
  const [inn, setInn] = useState(d ? d.bottles_in : bottlesFor(stop.plan.litres, bottleMl));
  const [note, setNote] = useState(d?.note || '');
  const [pay, setPay] = useState(false);

  const held = useMemo(
    () => data.deliveries.filter((x) => x.customer_id === stop.c.id && x.date !== date).reduce((s, x) => s + x.bottles_out - x.bottles_in, 0),
    [data.deliveries, stop.c.id, date],
  );

  async function submit() {
    await onSave(stop, {
      status: 'delivered',
      litres,
      addons: JSON.stringify(addons.filter((a) => a.qty > 0)),
      bottles_out: out,
      bottles_in: inn,
      note,
      ...(d ? {} : { milk_product_id: stop.plan.milk_product_id, milk_name: stop.plan.milk_name, rate_paise: stop.plan.rate_paise }),
    });
    onClose();
  }
  async function clear() {
    if (!d) return onClose();
    await onSave(stop, { ...d, deleted: 1 });
    onClose();
  }

  if (pay) return <PaymentSheet customer={stop.c} onClose={() => setPay(false)} />;

  const mapUrl = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${stop.c.address}, ${stop.c.area}, Chennai`)}`;
  return (
    <Sheet title={stop.c.name} onClose={onClose}>
      <div className="muted">
        {stop.c.address}, {stop.c.area}
      </div>
      <div className="row gap wrap mt">
        {stop.c.phone && (
          <a className="btn small" href={`tel:${stop.c.phone}`}>
            📞 Call
          </a>
        )}
        <a className="btn small" href={mapUrl} target="_blank" rel="noreferrer">
          📍 Map
        </a>
        <button className="btn small" onClick={() => setPay(true)}>
          ₹ Collect payment
        </button>
      </div>
      {stop.c.notes && <div className="note mt">📝 {stop.c.notes}</div>}
      <div className="field-row">
        <span>{d?.milk_name || stop.plan.milk_name}</span>
        <Stepper value={litres} onChange={setLitres} step={0.5} unit="L" />
      </div>
      {addons.map((a, i) => (
        <div className="field-row" key={a.product_id}>
          <span>{a.name}</span>
          <Stepper value={a.qty} step={a.unit === 'L' ? 0.5 : 1} unit={a.unit} onChange={(n) => setAddons(addons.map((x, j) => (j === i ? { ...x, qty: n } : x)))} />
        </div>
      ))}
      <div className="field-row">
        <span>Bottles given</span>
        <Stepper value={out} onChange={setOut} />
      </div>
      <div className="field-row">
        <span>Empties collected</span>
        <Stepper value={inn} onChange={setInn} />
      </div>
      <div className="muted small">Bottles with customer after this: {held + out - inn}</div>
      <label className="mt">
        Note
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="optional" />
      </label>
      <button className="btn primary big mt" onClick={submit}>
        ✓ {d ? 'Save changes' : 'Mark delivered'}
      </button>
      {d && (
        <button className="btn ghost mt" onClick={clear}>
          Undo (mark as not done)
        </button>
      )}
    </Sheet>
  );
}
