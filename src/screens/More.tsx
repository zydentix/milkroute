import { useState } from 'react';
import { fmtDate, rupees, toPaise, today, uid, addDays } from '../../shared/logic';
import type { Product, Staff } from '../../shared/types';
import { db } from '../db';
import { api, save, syncNow } from '../sync';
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
  const { session, data, toast } = useApp();
  const [milkRate, setMilkRate] = useState(String((data.milk?.price_paise || 0) / 100));
  const [edit, setEdit] = useState<Product | null>(null);

  async function saveMilk() {
    const id = data.milk?.id || `milk-${session.vendor!.id}`;
    await save('products', { ...(data.milk || { id, name: 'Milk', unit: 'L', sort: 0 }), price_paise: toPaise(milkRate), deleted: 0 });
    toast('Milk rate saved. Existing customers keep their own rate; change it on each customer if needed.');
  }

  if (edit) return <ItemForm p={edit} onClose={() => setEdit(null)} />;
  return (
    <Sheet title="Items and prices" onClose={onClose}>
      <label>
        Milk rate for new customers (₹ per litre)
        <div className="row gap">
          <input value={milkRate} onChange={(e) => setMilkRate(e.target.value)} inputMode="decimal" />
          <button className="btn small" onClick={saveMilk}>
            Save
          </button>
        </div>
      </label>
      <h3 className="mt">Add-ons</h3>
      {data.products.map((p) => (
        <button key={p.id} className="list-item" onClick={() => setEdit(p)}>
          <span>
            {p.name} <span className="muted">per {p.unit || 'item'}</span>
          </span>
          <b>{rupees(p.price_paise)}</b>
        </button>
      ))}
      <button className="btn mt" onClick={() => setEdit({ id: uid(), name: '', unit: '', price_paise: 0, sort: data.products.length + 1 })}>
        + Add item
      </button>
      <div className="muted small mt">Price changes apply to new deliveries. Past bills keep the old price.</div>
    </Sheet>
  );
}

function ItemForm({ p, onClose }: { p: Product; onClose: () => void }) {
  const { toast } = useApp();
  const [name, setName] = useState(p.name);
  const [unit, setUnit] = useState(p.unit);
  const [price, setPrice] = useState(String(p.price_paise / 100));
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    await save('products', { ...p, name: name.trim(), unit: unit.trim(), price_paise: toPaise(price), deleted: 0 });
    toast('Saved');
    onClose();
  }
  return (
    <Sheet title={p.name ? `Edit ${p.name}` : 'New item'} onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Name
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Curd" autoFocus required />
        </label>
        <label>
          Unit
          <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="cup, pkt, 200g" />
        </label>
        <label>
          Price (₹)
          <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="decimal" />
        </label>
        <button className="btn primary big mt">Save</button>
        {p.name && (
          <button type="button" className="btn ghost mt" onClick={() => save('products', { ...p, deleted: 1 }).then(onClose)}>
            Remove item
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
