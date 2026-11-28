import { useEffect, useState } from 'react';
import { toPaise } from '../../shared/logic';
import { clearAll, setMeta } from '../db';
import { api } from '../sync';
import { Header, Sheet, useApp } from '../ui';

interface VRow {
  id: string;
  name: string;
  code: string;
  phone: string;
  active: number;
  customers: number;
}

export default function Super() {
  const { session, setSession, logout, toast } = useApp();
  const [vendors, setVendors] = useState<VRow[]>([]);
  const [adding, setAdding] = useState(false);
  const [err, setErr] = useState('');

  const load = () =>
    api('super/vendors')
      .then((r) => setVendors(r.vendors))
      .catch((e) => setErr(e.message));
  useEffect(() => {
    void load();
  }, []);

  async function openVendor(v: VRow) {
    try {
      const { token } = await api('super/act', { id: v.id });
      const superToken = token;
      await clearAll();
      await setMeta('token', superToken);
      const me = await api('me');
      setSession({ user: me.user, vendor: me.vendor, staff: me.staff, role: 'admin', acting: true });
    } catch (e: any) {
      toast(e.message);
    }
  }

  return (
    <div className="app">
      <main>
        <Header title="All vendors" sub={`Super admin · ${session.user.name}`} right={<span />} />
        <div className="pad">
          {err && <div className="err">{err}</div>}
          {vendors.map((v) => (
            <button key={v.id} className="list-item" onClick={() => openVendor(v)}>
              <div>
                <div className="stop-name">{v.name}</div>
                <div className="muted">
                  code {v.code} · {v.phone}
                </div>
              </div>
              <div className={v.active ? '' : 'bad-text'}>{v.active ? `${v.customers} customers` : 'Off'}</div>
            </button>
          ))}
          <button className="btn primary mt" onClick={() => setAdding(true)}>
            + New vendor
          </button>
          <button className="btn ghost mt" onClick={logout}>
            Sign out
          </button>
        </div>
      </main>
      {adding && <NewVendor onClose={() => setAdding(false)} onDone={load} />}
    </div>
  );
}

function NewVendor({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { toast } = useApp();
  const [f, setF] = useState({ name: '', code: '', admin_name: '', admin_phone: '', admin_pin: '', milk_name: 'Cow milk', milk: '60' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api('super/vendors', { ...f, milk_price_paise: toPaise(f.milk) });
      toast(`Created. Owner signs in with code ${f.code.toLowerCase()}`);
      onDone();
      onClose();
    } catch (e: any) {
      toast(e.message);
    }
  }
  return (
    <Sheet title="New vendor" onClose={onClose}>
      <form onSubmit={submit}>
        <label>
          Business name
          <input value={f.name} onChange={set('name')} required />
        </label>
        <label>
          Business code (for sign-in)
          <input value={f.code} onChange={set('code')} placeholder="srikrishna" autoCapitalize="none" required />
        </label>
        <label>
          Owner name
          <input value={f.admin_name} onChange={set('admin_name')} required />
        </label>
        <label>
          Owner phone
          <input value={f.admin_phone} onChange={set('admin_phone')} inputMode="tel" required />
        </label>
        <label>
          Owner PIN
          <input value={f.admin_pin} onChange={set('admin_pin')} inputMode="numeric" required />
        </label>
        <label>
          First milk type (add more later in the app)
          <input value={f.milk_name} onChange={set('milk_name')} />
        </label>
        <label>
          Its price ₹/L
          <input value={f.milk} onChange={set('milk')} inputMode="decimal" />
        </label>
        <button className="btn primary big mt">Create vendor</button>
      </form>
    </Sheet>
  );
}
