// Offline-first: every change is written to the phone first, queued in the outbox,
// and pushed to the server whenever there is signal. The server sends back everything new.

import { db, getMeta, setMeta } from './db';
import type { SyncTable } from '../shared/types';
import { SYNC_TABLES } from '../shared/types';
import { isDemo } from './session';

type Listener = (s: SyncState) => void;
export interface SyncState {
  online: boolean;
  syncing: boolean;
  pending: number;
  lastSync: number | null;
  error: string | null;
}

let state: SyncState = { online: navigator.onLine, syncing: false, pending: 0, lastSync: null, error: null };
const listeners = new Set<Listener>();
export function onSync(l: Listener) {
  listeners.add(l);
  l(state);
  return () => listeners.delete(l);
}
function set(p: Partial<SyncState>) {
  state = { ...state, ...p };
  listeners.forEach((l) => l(state));
}

export const API = (import.meta.env.VITE_API_BASE as string | undefined) || '';

export class AuthError extends Error {}

export async function api(path: string, body?: unknown, method = body ? "POST" : "GET"): Promise<any> {
  const token = await getMeta<string>('token');
  const res = await fetch(`${API}/api/${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data: any = await res.json().catch(() => ({}));
  if (res.status === 401 && path !== 'login') throw new AuthError(data.error || 'Please sign in again');
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/** Save a row on the phone and queue it for the server. */
export async function save(t: SyncTable, row: any) {
  const r = { ...row, updated_at: Date.now() };
  await db.transaction('rw', [db.table(t), db.outbox], async () => {
    await db.table(t).put(r);
    await db.outbox.add({ t, row: r });
  });
  refreshPending();
  schedule(300);
}

async function refreshPending() {
  set({ pending: await db.outbox.count() });
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule(ms: number) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => void syncNow(), ms);
}

let running: Promise<void> | null = null;
let onAuthLost: (() => void) | null = null;
export function setAuthLostHandler(fn: () => void) {
  onAuthLost = fn;
}

export function syncNow(): Promise<void> {
  if (running) return running;
  running = doSync().finally(() => {
    running = null;
  });
  return running;
}

async function doSync() {
  if (isDemo()) {
    await db.outbox.clear();
    set({ pending: 0, lastSync: Date.now(), error: null });
    return;
  }
  if (!(await getMeta('token'))) return;
  if (!navigator.onLine) {
    set({ online: false });
    await refreshPending();
    return;
  }
  set({ syncing: true, error: null });
  try {
    for (let round = 0; round < 20; round++) {
      const ops = await db.outbox.orderBy('seq').limit(300).toArray();
      const cursor = (await getMeta<number>('cursor')) || 0;
      const res = await api('sync', { cursor, ops: ops.map(({ t, row }) => ({ t, row })) });
      const sentSeqs = ops.map((o) => o.seq!);
      await db.transaction('rw', [db.outbox, db.meta, ...SYNC_TABLES.map((t) => db.table(t))], async () => {
        await db.outbox.bulkDelete(sentSeqs);
        // Do not overwrite rows the user changed again while this sync was in flight.
        const stillPending = new Set((await db.outbox.toArray()).map((o) => o.row.id));
        for (const t of SYNC_TABLES) {
          const rows = (res.rows?.[t] || []).filter((r: any) => !stillPending.has(r.id));
          if (rows.length) await db.table(t).bulkPut(rows);
        }
        await setMeta('cursor', res.cursor || cursor);
      });
      const left = await db.outbox.count();
      if (!left && !res.more) break;
    }
    set({ syncing: false, online: true, lastSync: Date.now() });
    await setMeta('lastSync', Date.now());
  } catch (e: any) {
    if (e instanceof AuthError) {
      set({ syncing: false, error: e.message });
      onAuthLost?.();
    } else {
      set({ syncing: false, error: navigator.onLine ? e.message || 'Sync failed' : null, online: navigator.onLine });
    }
  }
  await refreshPending();
}

export function startSyncLoop() {
  window.addEventListener('online', () => {
    set({ online: true });
    schedule(500);
  });
  window.addEventListener('offline', () => set({ online: false }));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') schedule(200);
  });
  setInterval(() => void syncNow(), 60_000);
  getMeta<number>('lastSync').then((t) => set({ lastSync: t || null }));
  refreshPending();
  schedule(100);
}
