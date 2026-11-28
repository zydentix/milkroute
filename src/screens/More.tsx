import { useState } from 'react';
import { fmtDate, rupees, toPaise, today, uid, addDays, parsePrices, priceOn } from '../../shared/logic';
import type { Product, Staff } from '../../shared/types';
import { db } from '../db';
import { API, api, save, syncNow } from '../sync';
import { Header, Sheet, lastSyncText, useApp, useSync } from '../ui';

export default function More() {
  const { session, data, logout } = useApp();
  const s = useSync();
  const admin = session.role === 'admin';
  const [sheet, setSheet] = useState<null | 'vendor' | 'items' | 'team' | 'payments'>(null);

  const [warnOut, setWarnOut] = useState(false);
  async function doLogout() {
    const pending = await db.outbox.count();
    if (pending && !session.demo && !warnOut) {
      setWarnOut(true);
      return;
    }
    logout();
  }

  return (
    <div>
      <Header title="More" sub={`${session.user.name} · ${session.role === 'admin' ? 'Owner' : 'Delivery'}`} />
      <div className="pad">
        <div className="card">
          <div className="line">
            <span>Business</span>
            <b>{session.vendor?.name}</b>
          </div>
          <div className="line">
            <span>Last sync</span>
            <span>
              {session.demo ? 'Demo, stays on this phone' : lastSyncText(s.lastSync)}
              {s.pending ? ` · ${s.pending} waiting` : ''}
            </span>
          </div>
          {s.error && <div className="err">{s.error}</div>}
          {!session.demo && (
            <button className="btn mt" onClick={() => void syncNow()} disabled={s.syncing}>
              {s.syncing ? 'Syncing…' : 'Sync now'}
            </button>
          )}
        </div>
        {admin && (
          <div className="menu">
            <button onClick={() => setSheet('payments')}>💰 Payments list</button>
            <button onClick={() => setSheet('items')}>🧈 Items and prices</button>
            <button onClick={() => setSheet('team')}>🛵 Delivery team and PINs</button>
            <button onClick={() => setSheet('vendor')}>🏪 Business details</button>
          </div>
        )}
        {warnOut && <div className="warn-box mt">{s.pending} entries are not sent yet. Get signal and tap Sync now first, or tap Sign out again to drop them.</div>}
        <SpeedCheck />
        <button className="btn ghost mt" onClick={doLogout}>
          Sign out
        </button>
        <div className="muted small center mt">MilkRoute by Zydentix · v0.1 · {data.customers.length} customers on this phone</div>
      </div>
      {sheet === 'vendor' && <VendorSheet onClose={() => setSheet(null)} />}
      {sheet === 'items' && <ItemsSheet onClose={() => setSheet(null)} />}
      {sheet === 'team' && <TeamSheet onClose={() => setSheet(null)} />}
      {sheet === 'payments' && <PaymentsList onClose={() => setSheet(null)} />}
    </div>
  );
}

function VendorSheet({ onClose }: { onClose: () => void }) {
  const { session, setSession, toast } = useApp();
  const v = session.vendor!;
  const [f, setF] = useState({ name: v.name, phone: v.phone, upi_id: v.upi_id, cutoff_hour: v.cutoff_hour, bottle_ml: v.bottle_ml });
  const [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      if (!session.demo) await api('vendor', f, 'PUT');
      setSession({ ...session, vendor: { ...v, ...f } });
      toast('Saved');
      onClose();
    } catch (e: any) {
      toast(navigator.onLine ? e.message : 'Needs internet to save');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Sheet title="Business details" onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Business name (shown on bills)
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
        </label>
        <label>
          Phone
          <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" />
        </label>
        <label>
          UPI ID (shown on bills)
          <input value={f.upi_id} onChange={(e) => setF({ ...f, upi_id: e.target.value })} placeholder="name@okaxis" autoCapitalize="none" />
        </label>
        <label>
          Last time for next-day changes
          <select value={f.cutoff_hour} onChange={(e) => setF({ ...f, cutoff_hour: Number(e.target.value) })}>
            {[18, 19, 20, 21, 22, 23].map((h) => (
              <option key={h} value={h}>
                {h - 12} PM
              </option>
            ))}
          </select>
        </label>
        <label>
          Bottle size
          <select value={f.bottle_ml} onChange={(e) => setF({ ...f, bottle_ml: Number(e.target.value) })}>
            <option value={250}>250 ml</option>
            <option value={500}>500 ml</option>
            <option value={1000}>1 litre</option>
          </select>
        </label>
        <button className="btn primary big mt" disabled={busy}>
          Save
        </button>
      </form>
    </Sheet>
  );
}

function ItemsSheet({ onClose }: { onClose: () => void }) {
  const { data } = useApp();
  const [edit, setEdit] = useState<Product | null>(null);
  const t = today();
  if (edit) return <ItemForm p={edit} onClose={() => setEdit(null)} />;
  const row = (p: Product) => {
    const next = parsePrices(p).find((x) => x.from > t);
    return (
      <button key={p.id} className="list-item" onClick={() => setEdit(p)}>
        <span>
          {p.name} <span className="muted">per {p.unit || 'item'}</span>
          {next && (
            <div className="muted small">
              {rupees(next.paise)} from {fmtDate(next.from)}
            </div>
          )}
        </span>
        <b>{rupees(priceOn(p, t))}</b>
      </button>
    );
  };
  return (
    <Sheet title="Items and prices" onClose={onClose}>
      <h3>Milk types</h3>
      {data.milks.map(row)}
      <button className="btn mt" onClick={() => setEdit({ id: uid(), kind: 'milk', name: '', unit: 'L', price_paise: 0, prices: '[]', sort: data.milks.length + 1 })}>
        + Add milk type
      </button>
      <h3 className="mt">Add-ons</h3>
      {data.products.map(row)}
      <button className="btn mt" onClick={() => setEdit({ id: uid(), kind: 'addon', name: '', unit: '', price_paise: 0, prices: '[]', sort: data.products.length + 1 })}>
        + Add item
      </button>
      <div className="muted small mt">A price change applies to deliveries from its date. Bills for earlier days keep the old price.</div>
    </Sheet>
  );
}

function ItemForm({ p, onClose }: { p: Product; onClose: () => void }) {
  const { data, toast } = useApp();
  const t = today();
  const milk = p.kind === 'milk';
  const isNew = !p.name;
  const [name, setName] = useState(p.name);
  const [unit, setUnit] = useState(p.unit);
  const [price, setPrice] = useState(String(priceOn(p, t) / 100));
  const [from, setFrom] = useState(t);
  const [arm, setArm] = useState(false);
  const pending = parsePrices(p).filter((x) => x.from > t);
  const users = milk ? data.customers.filter((c) => c.milk_product_id === p.id && (!c.end_date || c.end_date > t)).length : 0;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    const paise = toPaise(price);
    let row: Product = { ...p, name: name.trim(), unit: milk ? 'L' : unit.trim(), deleted: 0 };
    if (isNew) row = { ...row, price_paise: paise, prices: '[]' };
    else if (paise !== priceOn(p, from)) {
      // Record the new price from the chosen date; any later scheduled change is replaced.
      const kept = parsePrices(p).filter((x) => x.from < from);
      row = { ...row, prices: JSON.stringify([...kept, { from, paise }]) };
    }
    await save('products', row);
    toast(isNew ? 'Added' : from > t && paise !== priceOn(p, from) ? `New price from ${fmtDate(from)}` : 'Saved');
    onClose();
  }
  async function cancelPending() {
    await save('products', { ...p, prices: JSON.stringify(parsePrices(p).filter((x) => x.from <= t)) });
    toast('Scheduled price removed');
    onClose();
  }
  async function remove() {
    if (milk && users) return toast(`${users} customers take ${p.name}. Move them to another milk type first.`);
    if (!arm) return setArm(true);
    await save('products', { ...p, deleted: 1 });
    onClose();
  }
  return (
    <Sheet title={isNew ? (milk ? 'New milk type' : 'New item') : `Edit ${p.name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder={milk ? 'Cow milk, Buffalo milk, Toned…' : 'Curd'} autoFocus={isNew} required />
        </label>
        {!milk && (
          <label>
            Unit
            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="cup, pkt, 200g" />
          </label>
        )}
        <label>
          {milk ? 'Price per litre (₹)' : 'Price (₹)'}
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" required />
        </label>
        {!isNew && (
          <label>
            New price applies from
            <input type="date" value={from} min={t} onChange={(e) => setFrom(e.target.value)} />
          </label>
        )}
        {pending.map((x) => (
          <div className="warn-box" key={x.from}>
            {rupees(x.paise)} from {fmtDate(x.from)}{' '}
            <button type="button" className="link" onClick={cancelPending}>
              Cancel this change
            </button>
          </div>
        ))}
        {milk && !isNew && <div className="muted small">{users} customers take this milk. Customers with a special rate keep their own rate.</div>}
        <button className="btn primary big mt">Save</button>
        {!isNew && (
          <button type="button" className="btn ghost mt" onClick={remove}>
            {arm ? 'Tap again to remove' : 'Remove'}
          </button>
        )}
      </form>
    </Sheet>
  );
}


function TeamSheet({ onClose }: { onClose: () => void }) {
  const { session, setSession, toast } = useApp();
  const [edit, setEdit] = useState<Partial<Staff> | null>(null);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);

  async function reload() {
    const me = await api('me');
    setSession({ ...session, staff: me.staff });
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!edit) return;
    if (session.demo) return toast('Team changes need a real account');
    setBusy(true);
    try {
      await api('staff', { ...edit, pin: pin || undefined, active: edit.active ?? 1 });
      await reload();
      toast(pin ? `Saved. Tell them the PIN: ${pin}` : 'Saved');
      setEdit(null);
      setPin('');
    } catch (e: any) {
      toast(navigator.onLine ? e.message : 'Needs internet to save');
    } finally {
      setBusy(false);
    }
  }

  if (edit)
    return (
      <Sheet title={edit.id ? `Edit ${edit.name}` : 'Add delivery person'} onClose={() => setEdit(null)}>
        <form onSubmit={submit}>
          <label>
            Name
            <input value={edit.name || ''} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required />
          </label>
          <label>
            Phone (used to sign in)
            <input value={edit.phone || ''} onChange={(e) => setEdit({ ...edit, phone: e.target.value })} inputMode="tel" required />
          </label>
          <label>
            {edit.id ? 'New PIN (leave empty to keep)' : 'PIN (4 to 6 digits)'}
            <input value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))} inputMode="numeric" required={!edit.id} />
          </label>
          <label>
            Role
            <select value={edit.role || 'delivery'} onChange={(e) => setEdit({ ...edit, role: e.target.value as any })}>
              <option value="delivery">Delivery (round only)</option>
              <option value="admin">Owner / manager (everything)</option>
            </select>
          </label>
          {edit.id && edit.id !== session.user.id && (
            <label className="check">
              <input type="checkbox" checked={!!edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked ? 1 : 0 })} /> Can sign in
            </label>
          )}
          <button className="btn primary big mt" disabled={busy}>
            Save
          </button>
        </form>
      </Sheet>
    );

  return (
    <Sheet title="Team" onClose={onClose}>
      <div className="muted small">They sign in with business code <b>{session.vendor?.code}</b>, their phone and PIN.</div>
      {session.staff.map((u) => (
        <button key={u.id} className="list-item" onClick={() => setEdit(u)}>
          <span>
            {u.name} <span className="muted">· {u.phone}</span>
          </span>
          <span className={u.active ? 'muted' : 'bad-text'}>{u.active ? (u.role === 'admin' ? 'Owner' : 'Delivery') : 'Removed'}</span>
        </button>
      ))}
      <button className="btn mt" onClick={() => setEdit({ role: 'delivery', active: 1 })}>
        + Add delivery person
      </button>
    </Sheet>
  );
}

function PaymentsList({ onClose }: { onClose: () => void }) {
  const { data, toast } = useApp();
  const [days, setDays] = useState(30);
  const [arm, setArm] = useState<string | null>(null);
  const from = addDays(today(), -days);
  const names = new Map(data.customers.map((c) => [c.id, c.name]));
  const list = data.payments.filter((p) => p.date >= from).sort((a, b) => b.date.localeCompare(a.date) || b.created_at - a.created_at);
  const cash = list.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amount_paise, 0);
  const upi = list.filter((p) => p.method === 'upi').reduce((s, p) => s + p.amount_paise, 0);
  return (
    <Sheet title="Payments" onClose={onClose}>
      <div className="seg">
        {[7, 30, 90].map((d) => (
          <button key={d} className={days === d ? 'on' : ''} onClick={() => setDays(d)}>
            {d} days
          </button>
        ))}
      </div>
      <div className="card stats3 mt">
        <div>
          <div className="muted small">Cash</div>
          <b>{rupees(cash)}</b>
        </div>
        <div>
          <div className="muted small">UPI</div>
          <b>{rupees(upi)}</b>
        </div>
        <div>
          <div className="muted small">Total</div>
          <b>{rupees(cash + upi)}</b>
        </div>
      </div>
      {list.map((p) => (
        <div className="line" key={p.id}>
          <span>
            {fmtDate(p.date)} · {names.get(p.customer_id) || 'Customer'} <span className="muted">· {p.method === 'upi' ? 'UPI' : 'Cash'}</span>
          </span>
          <span>
            <b>{rupees(p.amount_paise)}</b>{' '}
            <button
              className="link bad-text small"
              onClick={() => {
                if (arm !== p.id) return setArm(p.id);
                void save('payments', { ...p, deleted: 1 }).then(() => toast('Deleted'));
              }}
            >
              {arm === p.id ? 'Tap to delete' : '✕'}
            </button>
          </span>
        </div>
      ))}
    </Sheet>
  );
}

function SpeedCheck() {
  const [out, setOut] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  async function run() {
    setBusy(true);
    const lines: string[] = [];
    try {
      const trips: number[] = [];
      let info: any = null;
      for (let i = 0; i < 3; i++) {
        const t0 = performance.now();
        const r = await fetch(`${API}/api/health?db=1&n=${Date.now()}`, { cache: 'no-store' });
        info = await r.json();
        trips.push(Math.round(performance.now() - t0));
      }
      const ms = (a: number[]) => a.join(', ') + ' ms';
      lines.push(`Server: ${info.colo || '?'} (${info.city || ''} ${info.country || ''})`);
      lines.push(`Phone to server and back: ${ms(trips)}`);
      lines.push(`Server to database: ${ms(info.db_ms)}`);
      const conn = (navigator as any).connection;
      if (conn?.effectiveType) lines.push(`Network: ${conn.effectiveType}${conn.rtt ? `, ~${conn.rtt} ms` : ''}`);
    } catch (e: any) {
      lines.push('Could not reach the server: ' + (e.message || e));
    }
    setOut(lines);
    setBusy(false);
  }
  return (
    <div className="card">
      <div className="line">
        <span>Speed check</span>
        <button className="btn small" onClick={run} disabled={busy}>
          {busy ? 'Checking…' : 'Run'}
        </button>
      </div>
      {out && <pre className="msg">{out.join('\n')}</pre>}
    </div>
  );
}
