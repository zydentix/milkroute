import { useCallback, useEffect, useState } from 'react';
import { clearAll, getMeta, setMeta } from './db';
import { useData } from './data';
import { setDemo, type Session } from './session';
import { api, setAuthLostHandler, startSyncLoop, syncNow } from './sync';
import { AppCtx } from './ui';
import Login from './screens/Login';
import Round from './screens/Round';
import Tomorrow from './screens/Tomorrow';
import Customers from './screens/Customers';
import Bills from './screens/Bills';
import More from './screens/More';
import Super from './screens/Super';

type Tab = 'today' | 'tomorrow' | 'customers' | 'bills' | 'more';

let loopStarted = false;

export default function App() {
  const [session, setSessionState] = useState<Session | null | undefined>(undefined);
  const [tab, setTab] = useState<Tab>('today');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const data = useData();

  const setSession = useCallback((s: Session) => {
    setDemo(!!s.demo);
    setSessionState(s);
    void setMeta('session', s);
    if (!loopStarted) {
      loopStarted = true;
      startSyncLoop();
    } else void syncNow();
  }, []);

  const logout = useCallback(async () => {
    await clearAll();
    setDemo(false);
    setSessionState(null);
    setTab('today');
  }, []);

  const toast = useCallback((m: string) => {
    setToastMsg(m);
    setTimeout(() => setToastMsg((x) => (x === m ? null : x)), 2600);
  }, []);

  useEffect(() => {
    setAuthLostHandler(() => {
      toast('Signed out. Please sign in again.');
      // Keep unsent work on the phone: only drop the token, not the outbox.
      void setMeta('token', null).then(() => setSessionState(null));
    });
    (async () => {
      const s = await getMeta<Session>('session');
      const token = await getMeta<string>('token');
      if (s && token) {
        setSession(s);
        if (!s.demo && navigator.onLine) {
          // Refresh vendor settings and team quietly.
          api('me')
            .then((me) => setSession({ ...s, user: me.user, vendor: me.vendor, staff: me.staff, role: me.role, acting: me.acting }))
            .catch(() => {});
        }
      } else setSessionState(null);
    })();
  }, [setSession, toast]);

  if (session === undefined || (session && !data)) return <div className="splash">MilkRoute</div>;
  if (session === null) return <Login onDone={setSession} />;

  const ctx = { session, data: data!, setSession, logout, toast };
  const admin = session.role === 'admin';

  if (session.role === 'super')
    return (
      <AppCtx.Provider value={ctx}>
        <Super />
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </AppCtx.Provider>
    );

  const tabs: { id: Tab; label: string; icon: string }[] = admin
    ? [
        { id: 'today', label: 'Today', icon: '🛵' },
        { id: 'tomorrow', label: 'Tomorrow', icon: '📋' },
        { id: 'customers', label: 'Customers', icon: '👥' },
        { id: 'bills', label: 'Bills', icon: '🧾' },
        { id: 'more', label: 'More', icon: '⚙️' },
      ]
    : [
        { id: 'today', label: 'Today', icon: '🛵' },
        { id: 'tomorrow', label: 'Tomorrow', icon: '📋' },
        { id: 'more', label: 'More', icon: '⚙️' },
      ];

  return (
    <AppCtx.Provider value={ctx}>
      <div className="app">
        {session.acting && <div className="acting">Viewing {session.vendor?.name} as super admin</div>}
        <main>
          {tab === 'today' && <Round />}
          {tab === 'tomorrow' && <Tomorrow />}
          {tab === 'customers' && admin && <Customers />}
          {tab === 'bills' && admin && <Bills />}
          {tab === 'more' && <More />}
        </main>
        <nav className="tabs">
          {tabs.map((t) => (
            <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)}>
              <span className="ti">{t.icon}</span>
              <span>{t.label}</span>
            </button>
          ))}
        </nav>
        {toastMsg && <div className="toast">{toastMsg}</div>}
      </div>
    </AppCtx.Provider>
  );
}
