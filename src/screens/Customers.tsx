import { useMemo, useState } from 'react';
import {
  addDays, balanceAsOf, milkFor, priceOn, billFor, billMessage, fmtDate, fmtMonth, litresText, monthOf, monthRange, planFor, rupees, sortStops, toPaise, today, uid, waLink,
} from '../../shared/logic';
import type { Addon, Change, Customer } from '../../shared/types';
import { save } from '../sync';
import { Empty, Header, Sheet, Stepper, useApp } from '../ui';
import PaymentSheet from './PaymentSheet';

export default function Customers() {
  const { data } = useApp();
  const [q, setQ] = useState('');
  const [area, setArea] = useState('');
  const [showOld, setShowOld] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const t = today();

  const areas = useMemo(() => [...new Set(data.customers.map((c) => c.area).filter(Boolean))].sort(), [data.customers]);
  const balances = useMemo(() => {
    const m = new Map<string, number>();
    for (const c of data.customers) m.set(c.id, balanceAsOf(c, t, data.deliveries, data.payments));
    return m;
  }, [data, t]);

  const list = sortStops(data.customers).filter((c) => {
    const gone = !!c.end_date && c.end_date <= t;
    if (gone !== showOld) return false;
    if (area && c.area !== area) return false;
    if (q) {
      const s = q.toLowerCase();
      return c.name.toLowerCase().includes(s) || c.phone.includes(s) || c.address.toLowerCase().includes(s);
    }
    return true;
  });

  const open = openId ? data.customers.find((c) => c.id === openId) : null;
  if (open) return <CustomerDetail c={open} onBack={() => setOpenId(null)} />;

  const activeCount = data.customers.filter((c) => !c.end_date || c.end_date > t).length;
  return (
    <div>
      <Header title="Customers" sub={`${activeCount} active`} />
      <div className="pad">
        <div className="row gap">
          <input className="search" placeholder="Search name, phone, street" value={q} onChange={(e) => setQ(e.target.value)} />
          <button className="btn primary small" onClick={() => setAdding(true)}>
            + Add
          </button>
        </div>
        <div className="chips-scroll">
          <button className={`pill-btn ${!area ? 'on' : ''}`} onClick={() => setArea('')}>
            All areas
          </button>
          {areas.map((a) => (
            <button key={a} className={`pill-btn ${area === a ? 'on' : ''}`} onClick={() => setArea(a)}>
              {a}
            </button>
          ))}
        </div>
        {list.length === 0 && <Empty>{showOld ? 'No stopped customers.' : 'No customers yet. Tap + Add.'}</Empty>}
        {list.map((c) => {
          const b = balances.get(c.id) || 0;
          const p = planFor(c, t, data.changes, data.addons, data.productMap);
          return (
            <button key={c.id} className="list-item" onClick={() => setOpenId(c.id)}>
              <div>
                <div className="stop-name">{c.name}</div>
                <div className="muted">
                  {c.area} · {litresText(c.litres)}/day{p.paused ? ' · paused today' : ''}
                </div>
              </div>
              <div className={`amt ${b > 0 ? 'due' : b < 0 ? 'adv' : ''}`}>{b > 0 ? rupees(b) : b < 0 ? `+${rupees(-b)}` : '₹0'}</div>
            </button>
          );
        })}
        <button className="link mt" onClick={() => setShowOld(!showOld)}>
          {showOld ? 'Show active customers' : 'Show stopped customers'}
        </button>
      </div>
      {adding && <CustomerForm onClose={() => setAdding(false)} onSaved={(id) => setOpenId(id)} />}
    </div>
  );
}

function CustomerForm({ c, onClose, onSaved }: { c?: Customer; onClose: () => void; onSaved?: (id: string) => void }) {
  const { data, toast } = useApp();
  const [f, setF] = useState({
    milk: c?.milk_product_id && data.productMap.has(c.milk_product_id) ? c.milk_product_id : data.milk?.id || '',
    special: !!c && c.rate_paise > 0,
    name: c?.name || '',
    phone: c?.phone || '',
    area: c?.area || '',
    address: c?.address || '',
    litres: c?.litres ?? 1,
    rate: c && c.rate_paise > 0 ? String(c.rate_paise / 100) : '',
    start_date: c?.start_date || addDays(today(), 1),
    opening: c ? String(c.opening_due_paise / 100) : '0',
    notes: c?.notes || '',
  });
  const areas = useMemo(() => [...new Set(data.customers.map((x) => x.area).filter(Boolean))].sort(), [data.customers]);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.name.trim()) return toast('Enter a name');
    if (!f.milk) return toast('Add a milk type first in More → Items and prices');
    if (f.special && toPaise(f.rate) <= 0) return toast('Enter the special rate');
    const id = c?.id || uid();
    const maxOrder = Math.max(0, ...data.customers.filter((x) => x.area === f.area.trim()).map((x) => x.route_order || 0));
    const row: Customer = {
      ...(c || { route_order: maxOrder + 1, end_date: null, created_at: Date.now() }),
      id,
      name: f.name.trim(),
      phone: f.phone.replace(/\D/g, '').slice(-10),
      area: f.area.trim(),
      address: f.address.trim(),
      litres: Number(f.litres) || 0,
      milk_product_id: f.milk,
      rate_paise: f.special ? toPaise(f.rate) : 0,
      start_date: f.start_date,
      opening_due_paise: toPaise(f.opening),
      notes: f.notes.trim(),
      deleted: 0,
    } as Customer;
    await save('customers', row);
    toast(c ? 'Saved' : 'Customer added');
    onClose();
    onSaved?.(id);
  }

  return (
    <Sheet title={c ? 'Edit customer' : 'New customer'} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input value={f.name} onChange={set('name')} required autoFocus={!c} />
        </label>
        <label>
          WhatsApp number
          <input value={f.phone} onChange={set('phone')} inputMode="tel" placeholder="10 digit mobile" />
        </label>
        <label>
          Area
          <input value={f.area} onChange={set('area')} list="areas" placeholder="e.g. Anna Nagar" />
          <datalist id="areas">
            {areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </label>
        <label>
          Address
          <input value={f.address} onChange={set('address')} placeholder="Door no, street" />
        </label>
        <div className="field-row">
          <span>Milk per day</span>
          <Stepper value={Number(f.litres)} onChange={(n) => setF({ ...f, litres: n })} step={0.5} unit="L" />
        </div>
        <label>Milk type</label>
        <div className="chips-scroll">
          {data.milks.map((m) => (
            <button type="button" key={m.id} className={`pill-btn ${f.milk === m.id ? 'on' : ''}`} onClick={() => setF({ ...f, milk: m.id })}>
              {m.name} · {rupees(priceOn(m, today()))}/L
            </button>
          ))}
        </div>
        <label className="check">
          <input type="checkbox" checked={f.special} onChange={(e) => setF({ ...f, special: e.target.checked })} /> Special rate for this customer
        </label>
        {f.special && (
          <label>
            Special rate per litre (₹)
            <input value={f.rate} onChange={set('rate')} inputMode="decimal" placeholder="e.g. 58" />
          </label>
        )}
        <label>
          Start date
          <input type="date" value={f.start_date} onChange={set('start_date')} />
        </label>
        <label>
          Old balance (₹) <span className="muted small">due as plus, advance as minus</span>
          <input value={f.opening} onChange={set('opening')} inputMode="decimal" />
        </label>
        <label>
          Note for delivery
          <input value={f.notes} onChange={set('notes')} placeholder="e.g. leave at gate" />
        </label>
        <button className="btn primary big mt">{c ? 'Save' : 'Add customer'}</button>
      </form>
    </Sheet>
  );
}

function rangeText(from: string, to: string): string {
  if (to >= '9999') return `From ${fmtDate(from)} onwards`;
  return to === from ? fmtDate(from) : `${fmtDate(from)} – ${fmtDate(to)}`;
}

function cutoffWarning(from: string, cutoffHour: number): string | null {
  const t = today();
  if (from < addDays(t, 1)) return 'This changes today or a past day. Today’s round may already be done.';
  if (from === addDays(t, 1) && new Date().getHours() >= cutoffHour) return 'After tonight’s cutoff. Tomorrow’s milk may already be collected.';
  return null;
}

function CustomerDetail({ c, onBack }: { c: Customer; onBack: () => void }) {
  const { session, data, toast } = useApp();
  const t = today();
  const [sheet, setSheet] = useState<null | 'edit' | 'change' | 'addon' | 'pay' | 'stop' | 'bill'>(null);
  const balance = balanceAsOf(c, t, data.deliveries, data.payments);
  const plan = planFor(c, addDays(t, 1), data.changes, data.addons, data.productMap);
  const bottlesHeld = data.deliveries.filter((d) => d.customer_id === c.id).reduce((s, d) => s + d.bottles_out - d.bottles_in, 0);
  const upcomingChanges = data.changes.filter((x) => x.customer_id === c.id && x.to_date >= t).sort((a, b) => a.from_date.localeCompare(b.from_date));
  const upcomingAddons = data.addons.filter((x) => x.customer_id === c.id && x.to_date >= t).sort((a, b) => a.from_date.localeCompare(b.from_date));
  const pays = data.payments.filter((p) => p.customer_id === c.id).sort((a, b) => b.date.localeCompare(a.date) || b.created_at - a.created_at).slice(0, 10);
  const recent = data.deliveries.filter((d) => d.customer_id === c.id && d.date >= addDays(t, -13)).sort((a, b) => b.date.localeCompare(a.date));
  const stopped = !!c.end_date && c.end_date <= t;

  return (
    <div>
      <Header title={c.name} sub={`${c.area}${c.phone ? ' · ' + c.phone : ''}`} onBack={onBack} />
      <div className="pad">
        <div className="card">
          <div className="line">
            <span>{balance > 0 ? 'Due' : balance < 0 ? 'Advance' : 'Balance'}</span>
            <b className={balance > 0 ? 'bad-text' : balance < 0 ? 'ok-text' : ''}>{rupees(Math.abs(balance))}</b>
          </div>
          <div className="line">
            <span>Daily milk</span>
            <b>
              {litresText(c.litres)} {milkFor(c, t, data.productMap).name} × {rupees(milkFor(c, t, data.productMap).rate_paise)}
              {c.rate_paise > 0 ? ' (special)' : ''}
            </b>
          </div>
          <div className="line">
            <span>Tomorrow</span>
            <b>
              {plan.active ? (plan.paused ? 'Paused' : litresText(plan.litres)) : 'Not active'}
              {plan.addons.map((a) => ` + ${a.name} ${a.qty}`).join('')}
            </b>
          </div>
          <div className="line">
            <span>Bottles with customer</span>
            <b>{bottlesHeld}</b>
          </div>
          {stopped && <div className="warn-box mt">Stopped from {fmtDate(c.end_date!)}</div>}
          {c.end_date && !stopped && <div className="warn-box mt">Stopping from {fmtDate(c.end_date)}</div>}
        </div>

        <div className="grid2">
          <button className="btn" onClick={() => setSheet('change')}>
            Pause / change milk
          </button>
          <button className="btn" onClick={() => setSheet('addon')}>
            ➕ Add curd, butter…
          </button>
          <button className="btn" onClick={() => setSheet('pay')}>
            ₹ Record payment
          </button>
          <button className="btn" onClick={() => setSheet('bill')}>
            🧾 This month’s bill
          </button>
        </div>

        <div className="card">
          <h3>Coming up</h3>
          {upcomingChanges.length + upcomingAddons.length === 0 && <div className="muted">No changes. Normal delivery every day.</div>}
          {upcomingChanges.map((x) => (
            <div className="line" key={x.id}>
              <span>
                {rangeText(x.from_date, x.to_date)}: <b>{x.litres > 0 ? litresText(x.litres) : 'Pause'}</b>
                {x.note && <span className="muted"> · {x.note}</span>}
              </span>
              <button className="link bad-text" onClick={() => save('changes', { ...x, deleted: 1 }).then(() => toast('Removed'))}>
                Remove
              </button>
            </div>
          ))}
          {upcomingAddons.map((x) => (
            <div className="line" key={x.id}>
              <span>
                {rangeText(x.from_date, x.to_date)}: <b>{data.productMap.get(x.product_id)?.name || 'Item'} × {x.qty}</b>
              </span>
              <button className="link bad-text" onClick={() => save('addons', { ...x, deleted: 1 }).then(() => toast('Removed'))}>
                Remove
              </button>
            </div>
          ))}
        </div>

        <div className="card">
          <h3>Last 2 weeks</h3>
          {recent.length === 0 && <div className="muted">No deliveries yet.</div>}
          <div className="days">
            {recent.map((d) => (
              <span key={d.id} className={`day ${d.status}`} title={d.note}>
                {fmtDate(d.date)}
                <b>{d.status === 'missed' ? '✗' : litresText(d.litres)}</b>
              </span>
            ))}
          </div>
        </div>

        <div className="card">
          <h3>Payments</h3>
          {pays.length === 0 && <div className="muted">No payments yet.</div>}
          {pays.map((p) => (
            <div className="line" key={p.id}>
              <span>
                {fmtDate(p.date)} <span className="muted">· {p.method === 'upi' ? 'UPI' : 'Cash'}</span>
              </span>
              <b>{rupees(p.amount_paise)}</b>
            </div>
          ))}
        </div>

        <div className="row gap wrap">
          <button className="btn" onClick={() => setSheet('edit')}>
            ✏️ Edit details
          </button>
          {c.phone && (
            <a className="btn" href={`tel:${c.phone}`}>
              📞 Call
            </a>
          )}
          {stopped || c.end_date ? (
            <button className="btn" onClick={() => save('customers', { ...c, end_date: null }).then(() => toast('Restarted'))}>
              ▶ Restart delivery
            </button>
          ) : (
            <button className="btn bad" onClick={() => setSheet('stop')}>
              Stop customer
            </button>
          )}
        </div>
      </div>

      {sheet === 'edit' && <CustomerForm c={c} onClose={() => setSheet(null)} />}
      {sheet === 'change' && <ChangeSheet c={c} cutoff={session.vendor?.cutoff_hour ?? 22} onClose={() => setSheet(null)} />}
      {sheet === 'addon' && <AddonSheet c={c} cutoff={session.vendor?.cutoff_hour ?? 22} onClose={() => setSheet(null)} />}
      {sheet === 'pay' && <PaymentSheet customer={c} onClose={() => setSheet(null)} />}
      {sheet === 'stop' && <StopCustomerSheet c={c} onClose={() => setSheet(null)} />}
      {sheet === 'bill' && <MonthToDateBill c={c} onClose={() => setSheet(null)} />}
    </div>
  );
}

function ChangeSheet({ c, cutoff, onClose }: { c: Customer; cutoff: number; onClose: () => void }) {
  const { toast } = useApp();
  const tm = addDays(today(), 1);
  const [kind, setKind] = useState<'pause' | 'qty'>('pause');
  const [from, setFrom] = useState(tm);
  const [to, setTo] = useState(tm);
  const [litres, setLitres] = useState(c.litres + 0.5);
  const [note, setNote] = useState('');
  const [always, setAlways] = useState(false);
  const warn = cutoffWarning(from, cutoff);

  async function submit() {
    if (kind === 'qty' && always) {
      // Permanent change: start a change from `from` and update the default after that day via a far end date.
      const row: Change = { id: uid(), customer_id: c.id, from_date: from, to_date: '9999-12-31', litres, note: note || 'New daily quantity', created_at: Date.now(), deleted: 0 };
      await save('changes', row);
    } else {
      if (to < from) return toast('End date is before start date');
      const row: Change = { id: uid(), customer_id: c.id, from_date: from, to_date: to, litres: kind === 'pause' ? 0 : litres, note, created_at: Date.now(), deleted: 0 };
      await save('changes', row);
    }
    toast('Saved');
    onClose();
  }

  return (
    <Sheet title="Pause or change milk" onClose={onClose}>
      <div className="seg">
        <button className={kind === 'pause' ? 'on' : ''} onClick={() => setKind('pause')}>
          Pause
        </button>
        <button className={kind === 'qty' ? 'on' : ''} onClick={() => setKind('qty')}>
          More / less milk
        </button>
      </div>
      {kind === 'qty' && (
        <div className="field-row">
          <span>Milk per day</span>
          <Stepper value={litres} onChange={setLitres} step={0.5} unit="L" />
        </div>
      )}
      <div className="row gap wrap mt">
        <button className="pill-btn" onClick={() => { setFrom(tm); setTo(tm); }}>
          Tomorrow only
        </button>
        <button className="pill-btn" onClick={() => { setFrom(tm); setTo(addDays(tm, 2)); }}>
          3 days
        </button>
        <button className="pill-btn" onClick={() => { setFrom(tm); setTo(addDays(tm, 6)); }}>
          1 week
        </button>
      </div>
      <label className="mt">
        From
        <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
      </label>
      {!(kind === 'qty' && always) && (
        <label>
          To (including)
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        </label>
      )}
      {kind === 'qty' && (
        <label className="check">
          <input type="checkbox" checked={always} onChange={(e) => setAlways(e.target.checked)} /> From this date onwards (new daily amount)
        </label>
      )}
      <label>
        Note
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. travelling" />
      </label>
      {warn && <div className="warn-box">{warn}</div>}
      <button className="btn primary big mt" onClick={submit}>
        Save
      </button>
    </Sheet>
  );
}

function AddonSheet({ c, cutoff, onClose }: { c: Customer; cutoff: number; onClose: () => void }) {
  const { data, toast } = useApp();
  const tm = addDays(today(), 1);
  const choices = [...data.products, ...data.milks.filter((m) => m.id !== c.milk_product_id)];
  const [pid, setPid] = useState(choices[0]?.id || '');
  const isMilkPick = data.productMap.get(pid)?.kind === 'milk';
  const [qty, setQty] = useState(1);
  const [from, setFrom] = useState(tm);
  const [to, setTo] = useState(tm);
  const warn = cutoffWarning(from, cutoff);
  if (!choices.length) {
    return (
      <Sheet title="Add-ons" onClose={onClose}>
        <Empty>No add-on items yet. Add curd, butter and prices in More → Items and prices.</Empty>
      </Sheet>
    );
  }
  async function submit() {
    if (to < from) return toast('End date is before start date');
    const row: Addon = { id: uid(), customer_id: c.id, product_id: pid, from_date: from, to_date: to, qty, created_at: Date.now(), deleted: 0 };
    await save('addons', row);
    toast('Saved');
    onClose();
  }
  return (
    <Sheet title="Add curd, butter…" onClose={onClose}>
      <div className="chips-scroll">
        {choices.map((p) => (
          <button key={p.id} className={`pill-btn ${pid === p.id ? 'on' : ''}`} onClick={() => { setPid(p.id); setQty(p.kind === 'milk' ? 0.5 : 1); }}>
            {p.name} · {rupees(priceOn(p, from))}
            {p.kind === 'milk' ? '/L' : ''}
          </button>
        ))}
      </div>
      <div className="field-row">
        <span>Quantity per day</span>
        <Stepper value={qty} onChange={setQty} step={isMilkPick ? 0.5 : 1} unit={isMilkPick ? 'L' : undefined} />
      </div>
      <div className="row gap wrap">
        <button className="pill-btn" onClick={() => { setFrom(tm); setTo(tm); }}>
          Tomorrow only
        </button>
        <button className="pill-btn" onClick={() => { setFrom(tm); setTo('9999-12-31'); }}>
          Every day
        </button>
      </div>
      <label className="mt">
        From
        <input type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value); }} />
      </label>
      <label>
        To (including)
        {to === '9999-12-31' ? (
          <div className="muted">
            Every day until removed{' '}
            <button className="link" onClick={() => setTo(from)}>
              set an end
            </button>
          </div>
        ) : (
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} />
        )}
      </label>
      {warn && <div className="warn-box">{warn}</div>}
      <button className="btn primary big mt" onClick={submit}>
        Save
      </button>
    </Sheet>
  );
}

function StopCustomerSheet({ c, onClose }: { c: Customer; onClose: () => void }) {
  const { toast } = useApp();
  const [from, setFrom] = useState(addDays(today(), 1));
  async function submit() {
    await save('customers', { ...c, end_date: from });
    toast(`${c.name} stops from ${fmtDate(from)}`);
    onClose();
  }
  return (
    <Sheet title={`Stop ${c.name}`} onClose={onClose}>
      <p>No more deliveries from this date. Their history and balance stay, so you can still send the final bill.</p>
      <label>
        Last delivery is the day before
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
      </label>
      <button className="btn bad big mt" onClick={submit}>
        Stop from {fmtDate(from)}
      </button>
    </Sheet>
  );
}

function MonthToDateBill({ c, onClose }: { c: Customer; onClose: () => void }) {
  const { session, data } = useApp();
  const t = today();
  const month = monthOf(t);
  const [from] = monthRange(month);
  const b = billFor(c, from, t, data.deliveries, data.payments);
  const msg = billMessage(b, session.vendor!, `${fmtMonth(month)} (till ${fmtDate(t)})`);
  return (
    <Sheet title="Bill so far this month" onClose={onClose}>
      <pre className="msg">{msg}</pre>
      {c.phone && (
        <a className="btn wa big" href={waLink(c.phone, msg)} target="_blank" rel="noreferrer">
          Share on WhatsApp
        </a>
      )}
    </Sheet>
  );
}
