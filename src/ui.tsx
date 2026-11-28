import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from './session';
import type { Data } from './data';
import { onSync, syncNow, type SyncState } from './sync';

export interface Ctx {
  session: Session;
  data: Data;
  setSession: (s: Session) => void;
  logout: () => void;
  toast: (msg: string) => void;
}
export const AppCtx = createContext<Ctx>(null as any);
export const useApp = () => useContext(AppCtx);

export function useSync(): SyncState {
  const [s, setS] = useState<SyncState>({ online: true, syncing: false, pending: 0, lastSync: null, error: null });
  useEffect(() => {
    const off = onSync(setS);
    return () => {
      off();
    };
  }, []);
  return s;
}

function ago(t: number | null): string {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
}

export function SyncChip() {
  const s = useSync();
  const { session } = useApp();
  if (session.demo) return <span className="chip chip-warn">Demo</span>;
  let cls = 'chip-ok';
  let text = 'Synced';
  if (!s.online) {
    cls = 'chip-warn';
    text = s.pending ? `Offline · ${s.pending} to send` : 'Offline';
  } else if (s.syncing) {
    cls = 'chip-info';
    text = 'Syncing…';
  } else if (s.error) {
    cls = 'chip-bad';
    text = 'Sync problem';
  } else if (s.pending) {
    cls = 'chip-warn';
    text = `${s.pending} to send`;
  }
  return (
    <button className={`chip ${cls}`} onClick={() => void syncNow()} title={`Last sync ${ago(s.lastSync)}${s.error ? ' · ' + s.error : ''}`}>
      {text}
    </button>
  );
}

export function lastSyncText(t: number | null) {
  return ago(t);
}

export function Header({ title, sub, right, onBack }: { title: string; sub?: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <header className="top">
      {onBack && (
        <button className="back" onClick={onBack} aria-label="Back">
          ‹
        </button>
      )}
      <div className="top-title">
        <h1>{title}</h1>
        {sub && <div className="top-sub">{sub}</div>}
      </div>
      <div className="top-right">{right ?? <SyncChip />}</div>
    </header>
  );
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className="sheet" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="x" onClick={onClose} aria-label="Close">
            ×
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

export function Stepper({ value, onChange, step = 1, min = 0, unit }: { value: number; onChange: (n: number) => void; step?: number; min?: number; unit?: string }) {
  const fix = (n: number) => +Math.max(min, n).toFixed(2);
  return (
    <div className="stepper">
      <button type="button" onClick={() => onChange(fix(value - step))} aria-label="Less">
        −
      </button>
      <span>
        {+value.toFixed(2)}
        {unit ? ` ${unit}` : ''}
      </span>
      <button type="button" onClick={() => onChange(fix(value + step))} aria-label="More">
        +
      </button>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
