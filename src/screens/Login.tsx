import { useEffect, useState } from 'react';
import { clearAll, getMeta, setMeta } from '../db';
import { seedDemo } from '../demo';
import { setDemo, type Session } from '../session';
import { api } from '../sync';

export default function Login({ onDone }: { onDone: (s: Session) => void }) {
  const [code, setCode] = useState(localStorage.getItem('mr_code') || '');
  const [phone, setPhone] = useState(localStorage.getItem('mr_phone') || '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [unsent, setUnsent] = useState(0);
  const remembered = !!(localStorage.getItem('mr_code') && localStorage.getItem('mr_phone'));
  const [edit, setEdit] = useState(!remembered);

  useEffect(() => {
    // If the token expired with deliveries still unsent, they are kept and go out after sign-in.
    import('../db').then(({ db }) => db.outbox.count().then(setUnsent));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    if (!navigator.onLine) return setErr('No internet. Sign-in needs signal once; after that the app works offline.');
    setBusy(true);
    try {
      const prev = await getMeta<Session>('session');
      const { token } = await api('login', { code, phone, pin });
      await setMeta('token', token);
      const me = await api('me');
      // A different person or business on this phone: start clean.
      if (prev && (prev.user?.id !== me.user?.id || prev.vendor?.id !== me.vendor?.id)) {
        await clearAll();
        await setMeta('token', token);
      }
      localStorage.setItem('mr_code', code.trim().toLowerCase());
      localStorage.setItem('mr_phone', phone.trim());
      setDemo(false);
      onDone({ user: me.user, vendor: me.vendor, staff: me.staff, role: me.role, acting: me.acting });
    } catch (e: any) {
      setErr(e.message || 'Could not sign in');
      setPin('');
    } finally {
      setBusy(false);
    }
  }

  async function demo() {
    setBusy(true);
    await clearAll();
    setDemo(true);
    onDone(await seedDemo());
  }

  if (location.hash === '#setup') return <Setup />;

  if (import.meta.env.VITE_PREVIEW)
    return (
      <div className="login">
        <div className="brand">
          <div className="logo">🥛</div>
          <h1>MilkRoute</h1>
          <p>by Zydentix</p>
        </div>
        <div className="card">
          <p>This is a preview with sample customers. Everything you do stays on this phone.</p>
          <button className="btn primary big" onClick={demo} disabled={busy}>
            Open the app
          </button>
        </div>
      </div>
    );

  return (
    <div className="login">
      <div className="brand">
        <div className="logo">🥛</div>
        <h1>MilkRoute</h1>
        <p>by Zydentix</p>
      </div>
      <form onSubmit={submit} className="card">
        {edit ? (
          <>
            <label>
              Business code
              <input value={code} onChange={(e) => setCode(e.target.value)} autoCapitalize="none" autoComplete="organization" placeholder="e.g. srikrishna" required />
            </label>
            <label>
              Phone number
              <input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="10 digit mobile" required />
            </label>
          </>
        ) : (
          <div className="who">
            <div>
              <b>{phone}</b>
              <div className="muted">{code}</div>
            </div>
            <button type="button" className="link" onClick={() => setEdit(true)}>
              Change
            </button>
          </div>
        )}
        <label>
          PIN
          <input
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 6))}
            inputMode="numeric"
            type="password"
            autoComplete="current-password"
            placeholder="4 to 6 digits"
            className="pin"
            required
            autoFocus={!edit}
          />
        </label>
        {err && <div className="err">{err}</div>}
        {unsent > 0 && <div className="warn-box">{unsent} saved entries are waiting on this phone and will be sent after you sign in.</div>}
        <button className="btn primary big" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <button className="btn ghost" onClick={demo} disabled={busy}>
        Try with sample data
      </button>
    </div>
  );
}

/** One-time creation of the Zydentix super admin. The server refuses it once a super admin exists. */
function Setup() {
  const [f, setF] = useState({ key: '', name: '', phone: '', pin: '' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    try {
      await api('setup', { ...f, key: f.key.trim().toUpperCase() });
      localStorage.setItem('mr_code', 'admin');
      localStorage.setItem('mr_phone', f.phone.trim());
      setMsg('Done. Sign in with business code admin, your phone and PIN.');
    } catch (e: any) {
      setErr(e.message);
    }
  }
  return (
    <div className="login">
      <div className="brand">
        <div className="logo">🥛</div>
        <h1>MilkRoute setup</h1>
        <p>Create the Zydentix super admin (one time only)</p>
      </div>
      {msg ? (
        <div className="card">
          <p>{msg}</p>
          <a className="btn primary big" href="./" onClick={() => { location.hash = ''; }}>Go to sign in</a>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <label>Setup key<input value={f.key} onChange={set('key')} autoCapitalize="characters" required /></label>
          <label>Your name<input value={f.name} onChange={set('name')} required /></label>
          <label>Your phone<input value={f.phone} onChange={set('phone')} inputMode="tel" required /></label>
          <label>PIN (4 to 6 digits)<input value={f.pin} onChange={(e) => setF({ ...f, pin: e.target.value.replace(/\D/g, '').slice(0, 6) })} inputMode="numeric" type="password" required /></label>
          {err && <div className="err">{err}</div>}
          <button className="btn primary big">Create super admin</button>
        </form>
      )}
    </div>
  );
}
