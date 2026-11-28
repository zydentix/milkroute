// MilkRoute API, served as a Cloudflare Pages Function at /api/*.
// Multi-tenant rule: vendor_id always comes from the verified token, never from the request body.

import { hashPin, signToken, timingSafeEqual, validPin, verifyToken, type TokenPayload } from '../_lib/auth';

interface Env {
  DB: D1Database;
  JWT_SECRET: string;
  SETUP_KEY: string;
}

type Col = 's' | 'sn' | 'i' | 'r'; // string, nullable string, integer, real
const TABLES: Record<string, { cols: Record<string, Col>; write: string[]; read: string[] }> = {
  customers: {
    cols: { name: 's', phone: 's', area: 's', address: 's', route_order: 'i', litres: 'r', milk_product_id: 's', rate_paise: 'i', start_date: 's', end_date: 'sn', opening_due_paise: 'i', notes: 's', created_at: 'i', deleted: 'i' },
    write: ['admin'],
    read: ['admin', 'delivery'],
  },
  products: {
    cols: { kind: 's', name: 's', unit: 's', price_paise: 'i', prices: 's', sort: 'i', deleted: 'i' },
    write: ['admin'],
    read: ['admin', 'delivery'],
  },
  changes: {
    cols: { customer_id: 's', from_date: 's', to_date: 's', litres: 'r', note: 's', created_at: 'i', deleted: 'i' },
    write: ['admin'],
    read: ['admin', 'delivery'],
  },
  addons: {
    cols: { customer_id: 's', product_id: 's', from_date: 's', to_date: 's', qty: 'r', created_at: 'i', deleted: 'i' },
    write: ['admin'],
    read: ['admin', 'delivery'],
  },
  deliveries: {
    cols: { customer_id: 's', date: 's', status: 's', litres: 'r', milk_product_id: 's', milk_name: 's', rate_paise: 'i', addons: 's', bottles_out: 'i', bottles_in: 'i', note: 's', by_user: 's', at: 'i', deleted: 'i' },
    write: ['admin', 'delivery'],
    read: ['admin', 'delivery'],
  },
  payments: {
    cols: { customer_id: 's', date: 's', amount_paise: 'i', method: 's', note: 's', by_user: 's', created_at: 'i', deleted: 'i' },
    write: ['admin', 'delivery'],
    read: ['admin'],
  },
};

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function coerce(t: Col, v: unknown): unknown {
  switch (t) {
    case 's':
      return v == null ? '' : String(v).slice(0, 2000);
    case 'sn':
      return v == null || v === '' ? null : String(v).slice(0, 2000);
    case 'i':
      return Math.round(Number(v) || 0);
    case 'r':
      return Number(v) || 0;
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
const bad = (msg: string, status = 400) => json({ error: msg }, status);

let lastStamp = 0;
function stamp(): number {
  const n = Date.now();
  lastStamp = n > lastStamp ? n : lastStamp + 1;
  return lastStamp;
}

const TOKEN_DAYS = 90;

async function issue(env: Env, p: Omit<TokenPayload, 'exp'>) {
  return signToken({ ...p, exp: Date.now() + TOKEN_DAYS * 86400e3 }, env.JWT_SECRET);
}

async function auth(req: Request, env: Env): Promise<TokenPayload | null> {
  const h = req.headers.get('authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : '';
  if (!t) return null;
  const p = await verifyToken(t, env.JWT_SECRET);
  if (!p) return null;
  // Offboarded staff lose access straight away. One query for user + vendor.
  const r = await env.DB.prepare('SELECT u.active AS ua, v.active AS va FROM users u LEFT JOIN vendors v ON v.id = ? WHERE u.id = ?')
    .bind(p.vid, p.uid)
    .first<{ ua: number; va: number | null }>();
  if (!r || !r.ua) return null;
  if (p.vid && (r.va == null || (!r.va && !p.sup))) return null;
  return p;
}

function normPhone(p: unknown): string {
  const d = String(p || '').replace(/\D/g, '');
  return d.length > 10 ? d.slice(-10) : d;
}

const VENDOR_COLS = 'id, name, code, phone, upi_id, cutoff_hour, bottle_ml, active';
const STAFF_COLS = 'id, vendor_id, name, phone, role, active';

function meStatements(env: Env, uid: string, vid: string | null, admin: boolean): D1PreparedStatement[] {
  return [
    env.DB.prepare(`SELECT ${STAFF_COLS} FROM users WHERE id = ?`).bind(uid),
    env.DB.prepare(`SELECT ${VENDOR_COLS} FROM vendors WHERE id = ?`).bind(vid),
    env.DB.prepare(`SELECT ${STAFF_COLS} FROM users WHERE vendor_id = ? AND ? = 1 ORDER BY role, name`).bind(vid, admin ? 1 : 0),
  ];
}
function meFrom(r: D1Result[], role: string, acting: boolean) {
  return { user: r[0].results[0] ?? null, vendor: r[1].results[0] ?? null, staff: r[2].results, role, acting };
}

async function readBody(req: Request): Promise<any> {
  try {
    return await req.json();
  } catch {
    return {};
  }
}

export const onRequest: PagesFunction<Env> = async (ctx) => {
  const { request: req, env } = ctx;
  if (!env.JWT_SECRET || env.JWT_SECRET.length < 16) return bad('Server not configured (JWT_SECRET)', 500);
  const url = new URL(req.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/$/, '');
  const m = req.method;

  try {
    // ---------- public ----------
    if (path === 'health') {
      // Speed check: where the request landed and how long database steps take from there.
      const db: number[] = [];
      if (url.searchParams.get('db')) {
        for (let i = 0; i < 3; i++) {
          const t0 = Date.now();
          await env.DB.prepare('SELECT 1').first();
          db.push(Date.now() - t0);
        }
      }
      const cf = (req as any).cf || {};
      return json({ ok: true, colo: cf.colo || '', country: cf.country || '', city: cf.city || '', db_ms: db });
    }

    if (path === 'setup' && m === 'POST') {
      // One-time creation of the super admin (Syed).
      const b = await readBody(req);
      if (!env.SETUP_KEY || typeof b.key !== 'string' || !timingSafeEqual(b.key, env.SETUP_KEY)) return bad('Wrong setup key', 403);
      const exists = await env.DB.prepare("SELECT id FROM users WHERE role = 'super' LIMIT 1").first();
      if (exists) return bad('Already set up', 409);
      if (!validPin(b.pin)) return bad('PIN must be 4 to 6 digits');
      const phone = normPhone(b.phone);
      if (phone.length !== 10) return bad('Enter a 10 digit phone');
      const { hash, salt } = await hashPin(b.pin);
      const id = crypto.randomUUID();
      await env.DB.prepare('INSERT INTO users (id, vendor_id, name, phone, role, pin_hash, pin_salt, created_at) VALUES (?, NULL, ?, ?, ?, ?, ?, ?)')
        .bind(id, String(b.name || 'Super admin'), phone, 'super', hash, salt, Date.now())
        .run();
      return json({ ok: true });
    }

    if (path === 'login' && m === 'POST') {
      const b = await readBody(req);
      const code = String(b.code || '').trim().toLowerCase();
      const phone = normPhone(b.phone);
      if (!validPin(b.pin) || !phone) return bad('Check phone and PIN', 401);
      let user: any;
      if (code === 'admin') {
        user = await env.DB.prepare("SELECT * FROM users WHERE vendor_id IS NULL AND role = 'super' AND phone = ?").bind(phone).first();
      } else {
        // Vendor and user in one query.
        const rows = (
          await env.DB.prepare('SELECT v.id AS v_id, v.active AS v_active, u.* FROM vendors v LEFT JOIN users u ON u.vendor_id = v.id AND u.phone = ? WHERE v.code = ?')
            .bind(phone, code)
            .all<any>()
        ).results;
        const v = rows[0];
        if (!v || !v.v_active) return bad('Unknown business code', 401);
        user = v.id ? v : null;
      }
      if (!user || !user.active) return bad('Check phone and PIN', 401);
      if (user.locked_until > Date.now()) return bad('Too many wrong PINs. Try again in 15 minutes.', 429);
      const { hash } = await hashPin(b.pin, user.pin_salt);
      if (!timingSafeEqual(hash, user.pin_hash)) {
        const failed = user.failed + 1;
        const lock = failed >= 5 ? Date.now() + 15 * 60e3 : 0;
        await env.DB.prepare('UPDATE users SET failed = ?, locked_until = ? WHERE id = ?').bind(lock ? 0 : failed, lock, user.id).run();
        return bad('Check phone and PIN', 401);
      }
      const token = await issue(env, { uid: user.id, vid: user.vendor_id, role: user.role });
      // Send the profile with the token so the app needs no second request.
      const stmts = meStatements(env, user.id, user.vendor_id, user.role === 'admin');
      if (user.failed) stmts.push(env.DB.prepare('UPDATE users SET failed = 0, locked_until = 0 WHERE id = ?').bind(user.id));
      const r = await env.DB.batch(stmts);
      return json({ token, ...meFrom(r, user.role, false) });
    }

    // ---------- signed in ----------
    const me = await auth(req, env);
    if (!me) return bad('Please sign in again', 401);
    const isAdmin = me.role === 'admin';

    if (path === 'me' && m === 'GET') {
      const r = await env.DB.batch(meStatements(env, me.uid, me.vid, isAdmin));
      return json(meFrom(r, me.role, !!me.sup));
    }

    if (path === 'sync' && m === 'POST') {
      if (!me.vid || me.role === 'super') return bad('Pick a vendor first', 400);
      const b = await readBody(req);
      const ops: { t: string; row: any }[] = Array.isArray(b.ops) ? b.ops.slice(0, 500) : [];
      const rejected: string[] = [];
      const stmts: D1PreparedStatement[] = [];
      for (const op of ops) {
        const def = TABLES[op?.t];
        const row = op?.row;
        if (!def || !row || typeof row.id !== 'string' || row.id.length > 100) {
          rejected.push(String(row?.id));
          continue;
        }
        if (!def.write.includes(me.role)) {
          rejected.push(row.id);
          continue;
        }
        if (op.t === 'deliveries' && (!DATE.test(row.date) || !['delivered', 'missed'].includes(row.status))) {
          rejected.push(row.id);
          continue;
        }
        if (op.t === 'products' && !['milk', 'addon'].includes(row.kind)) row.kind = 'addon';
        if (op.t === 'payments' && (!DATE.test(row.date) || !['cash', 'upi'].includes(row.method))) {
          rejected.push(row.id);
          continue;
        }
        // Delivery staff may only add payments, not edit or delete old ones.
        const cols = Object.keys(def.cols);
        const vals = cols.map((c) => coerce(def.cols[c], row[c]));
        const names = ['id', 'vendor_id', ...cols, 'updated_at'];
        const ph = names.map(() => '?').join(', ');
        const conflict =
          op.t === 'payments' && !isAdmin
            ? 'ON CONFLICT(id) DO NOTHING'
            : `ON CONFLICT(id) DO UPDATE SET ${[...cols, 'updated_at'].map((c) => `${c} = excluded.${c}`).join(', ')} WHERE ${op.t}.vendor_id = excluded.vendor_id`;
        stmts.push(env.DB.prepare(`INSERT INTO ${op.t} (${names.join(', ')}) VALUES (${ph}) ${conflict}`).bind(row.id, me.vid, ...vals, stamp()));
      }
      // Writes and the pull go to the database in ONE round trip (a batch runs in order, so reads see the writes).
      // Pull everything changed since the cursor (with a small overlap; re-sending rows is harmless).
      const since = Math.max(0, Number(b.cursor) || 0) - 5000;
      const rows: Record<string, unknown[]> = {};
      let cursor = Number(b.cursor) || 0;
      const reads = Object.entries(TABLES).filter(([, d]) => d.read.includes(me.role));
      const all = await env.DB.batch([
        ...stmts,
        ...reads.map(([t]) => env.DB.prepare(`SELECT * FROM ${t} WHERE vendor_id = ? AND updated_at > ? ORDER BY updated_at LIMIT 5000`).bind(me.vid, since)),
      ]);
      const res = all.slice(stmts.length);
      reads.forEach(([t], i) => {
        const r = res[i].results as any[];
        rows[t] = r;
        for (const x of r) if (x.updated_at > cursor) cursor = x.updated_at;
      });
      const more = res.some((r) => r.results.length >= 5000);
      return json({ cursor, rows, rejected, more });
    }

    if (path === 'vendor' && m === 'PUT') {
      if (!isAdmin || !me.vid) return bad('Not allowed', 403);
      const b = await readBody(req);
      await env.DB.prepare('UPDATE vendors SET name = ?, phone = ?, upi_id = ?, cutoff_hour = ?, bottle_ml = ? WHERE id = ?')
        .bind(String(b.name || '').slice(0, 100) || 'My dairy', normPhone(b.phone), String(b.upi_id || '').slice(0, 100), Math.min(23, Math.max(0, Math.round(Number(b.cutoff_hour) || 22))), Math.max(100, Math.round(Number(b.bottle_ml) || 500)), me.vid)
        .run();
      return json({ ok: true });
    }

    if (path === 'staff' && m === 'POST') {
      // Add or edit a delivery person or another admin for this vendor.
      if (!isAdmin || !me.vid) return bad('Not allowed', 403);
      const b = await readBody(req);
      const phone = normPhone(b.phone);
      if (phone.length !== 10) return bad('Enter a 10 digit phone');
      const role = b.role === 'admin' ? 'admin' : 'delivery';
      if (b.pin && !validPin(b.pin)) return bad('PIN must be 4 to 6 digits');
      if (b.id) {
        const u = await env.DB.prepare('SELECT id FROM users WHERE id = ? AND vendor_id = ?').bind(b.id, me.vid).first();
        if (!u) return bad('Not found', 404);
        if (b.id === me.uid && (!b.active || role !== 'admin')) return bad('You cannot remove your own admin access');
        await env.DB.prepare('UPDATE users SET name = ?, phone = ?, role = ?, active = ? WHERE id = ?').bind(String(b.name || ''), phone, role, b.active ? 1 : 0, b.id).run();
        if (b.pin) {
          const { hash, salt } = await hashPin(b.pin);
          await env.DB.prepare('UPDATE users SET pin_hash = ?, pin_salt = ?, failed = 0, locked_until = 0 WHERE id = ?').bind(hash, salt, b.id).run();
        }
      } else {
        if (!b.pin) return bad('Set a PIN');
        const { hash, salt } = await hashPin(b.pin);
        await env.DB.prepare('INSERT INTO users (id, vendor_id, name, phone, role, pin_hash, pin_salt, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
          .bind(crypto.randomUUID(), me.vid, String(b.name || ''), phone, role, hash, salt, Date.now())
          .run();
      }
      return json({ ok: true });
    }

    // ---------- super admin ----------
    if (path.startsWith('super/')) {
      if (me.role !== 'super' && !me.sup) return bad('Not allowed', 403);
      const superUid = me.uid;
      if (path === 'super/vendors' && m === 'GET') {
        const r = await env.DB.prepare(
          `SELECT v.id, v.name, v.code, v.phone, v.active, v.created_at,
             (SELECT COUNT(*) FROM customers c WHERE c.vendor_id = v.id AND c.deleted = 0 AND (c.end_date IS NULL OR c.end_date > date('now'))) AS customers
           FROM vendors v ORDER BY v.created_at DESC`,
        ).all();
        return json({ vendors: r.results });
      }
      if (path === 'super/vendors' && m === 'POST') {
        const b = await readBody(req);
        const code = String(b.code || '').trim().toLowerCase();
        if (!/^[a-z0-9]{3,20}$/.test(code) || code === 'admin') return bad('Business code: 3 to 20 letters or numbers');
        const phone = normPhone(b.admin_phone);
        if (phone.length !== 10) return bad('Enter the owner’s 10 digit phone');
        if (!validPin(b.admin_pin)) return bad('PIN must be 4 to 6 digits');
        const taken = await env.DB.prepare('SELECT id FROM vendors WHERE code = ?').bind(code).first();
        if (taken) return bad('That business code is taken');
        const vid = crypto.randomUUID();
        const now = Date.now();
        const { hash, salt } = await hashPin(b.admin_pin);
        const milkPrice = Math.max(0, Math.round(Number(b.milk_price_paise) || 0));
        await env.DB.batch([
          env.DB.prepare('INSERT INTO vendors (id, name, code, phone, created_at) VALUES (?, ?, ?, ?, ?)').bind(vid, String(b.name || code), code, phone, now),
          env.DB.prepare("INSERT INTO users (id, vendor_id, name, phone, role, pin_hash, pin_salt, created_at) VALUES (?, ?, ?, ?, 'admin', ?, ?, ?)").bind(
            crypto.randomUUID(), vid, String(b.admin_name || 'Owner'), phone, hash, salt, now,
          ),
          env.DB.prepare("INSERT INTO products (id, vendor_id, kind, name, unit, price_paise, sort, updated_at) VALUES (?, ?, 'milk', ?, 'L', ?, 0, ?)").bind(`milk-${vid}`, vid, String(b.milk_name || 'Milk').slice(0, 60), milkPrice, stamp()),
        ]);
        return json({ ok: true, id: vid });
      }
      if (path === 'super/vendor-active' && m === 'POST') {
        const b = await readBody(req);
        await env.DB.prepare('UPDATE vendors SET active = ? WHERE id = ?').bind(b.active ? 1 : 0, String(b.id)).run();
        return json({ ok: true });
      }
      if (path === 'super/act' && m === 'POST') {
        // Super admin opens a vendor's books with admin rights (for support).
        if (me.role !== 'super') return bad('Not allowed', 403);
        const b = await readBody(req);
        const v = await env.DB.prepare('SELECT id FROM vendors WHERE id = ?').bind(String(b.id)).first<{ id: string }>();
        if (!v) return bad('Not found', 404);
        return json({ token: await issue(env, { uid: superUid, vid: v.id, role: 'admin', sup: 1 }) });
      }
    }

    return bad('Not found', 404);
  } catch (e: any) {
    console.error(e);
    const msg = String(e?.message || e);
    if (msg.includes('UNIQUE') && msg.includes('users')) return bad('That phone is already on the team');
    return bad('Something went wrong', 500);
  }
};
