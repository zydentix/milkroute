import type { Addon, AddonLine, Change, Customer, Delivery, Payment, PriceChange, Product, Vendor } from './types';

// ---------- dates ----------
export function ymd(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s: string, n: number): string {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export function today(): string {
  return ymd(new Date());
}
export function monthOf(s: string): string {
  return s.slice(0, 7);
}
export function monthRange(month: string): [string, string] {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(y, m, 0).getDate();
  return [`${month}-01`, `${month}-${String(last).padStart(2, '0')}`];
}
export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return ymd(d).slice(0, 7);
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function fmtDate(s: string): string {
  const d = parseYmd(s);
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`;
}
export function fmtMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  const full = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return `${full[m - 1]} ${y}`;
}

// ---------- money ----------
export function rupees(paise: number): string {
  const neg = paise < 0;
  const abs = Math.abs(Math.round(paise));
  const r = Math.floor(abs / 100);
  const p = abs % 100;
  // Indian grouping: 1,23,456
  const s = String(r);
  let out = s.length > 3 ? s.slice(-3) : s;
  let rest = s.length > 3 ? s.slice(0, -3) : '';
  while (rest.length > 2) {
    out = rest.slice(-2) + ',' + out;
    rest = rest.slice(0, -2);
  }
  if (rest) out = rest + ',' + out;
  return `${neg ? '-' : ''}₹${out}${p ? '.' + String(p).padStart(2, '0') : ''}`;
}
export function toPaise(rupeeText: string | number): number {
  const n = typeof rupeeText === 'number' ? rupeeText : parseFloat(String(rupeeText).replace(/[₹,\s]/g, ''));
  return Number.isFinite(n) ? Math.round(n * 100) : 0;
}
export function litresText(l: number): string {
  return `${+l.toFixed(2)} L`;
}

// ---------- plan for a day ----------
export interface DayPlan {
  active: boolean; // customer is on the books for this date
  paused: boolean;
  changed: boolean; // differs from default
  litres: number;
  milk_product_id: string;
  milk_name: string;
  rate_paise: number; // per litre on this date
  addons: AddonLine[];
}

export function parsePrices(p: Pick<Product, 'prices'>): PriceChange[] {
  try {
    const v = JSON.parse(p.prices || '[]');
    return Array.isArray(v) ? v.filter((x) => x && typeof x.from === 'string').sort((a, b) => a.from.localeCompare(b.from)) : [];
  } catch {
    return [];
  }
}

/** Price of a product on a date: the latest dated change on or before it, else the base price. */
export function priceOn(p: Pick<Product, 'price_paise' | 'prices'>, date: string): number {
  let price = p.price_paise;
  for (const ch of parsePrices(p)) if (ch.from <= date) price = ch.paise;
  return price;
}

/** The customer's milk variant and their rate per litre on a date (special rate wins). */
export function milkFor(c: Customer, date: string, products: Map<string, Product>): { id: string; name: string; rate_paise: number } {
  let p = products.get(c.milk_product_id);
  if (!p || p.deleted) p = [...products.values()].find((x) => x.kind === 'milk' && !x.deleted);
  const name = p?.name || 'Milk';
  const rate = c.rate_paise > 0 ? c.rate_paise : p ? priceOn(p, date) : 0;
  return { id: p?.id || '', name, rate_paise: rate };
}

export function isActiveOn(c: Customer, date: string): boolean {
  if (c.deleted) return false;
  if (c.start_date && date < c.start_date) return false;
  if (c.end_date && date >= c.end_date) return false;
  return true;
}

export function planFor(
  c: Customer,
  date: string,
  changes: Change[],
  addons: Addon[],
  products: Map<string, Product>,
): DayPlan {
  const milk = milkFor(c, date, products);
  const base = { milk_product_id: milk.id, milk_name: milk.name, rate_paise: milk.rate_paise };
  if (!isActiveOn(c, date)) return { active: false, paused: false, changed: false, litres: 0, addons: [], ...base };
  let litres = c.litres;
  let latest = -1;
  let note = false;
  for (const ch of changes) {
    if (ch.deleted || ch.customer_id !== c.id) continue;
    if (ch.from_date <= date && date <= ch.to_date && ch.created_at > latest) {
      latest = ch.created_at;
      litres = ch.litres;
      note = true;
    }
  }
  const paused = litres <= 0;
  const lines = new Map<string, AddonLine>();
  if (!paused) {
    for (const a of addons) {
      if (a.deleted || a.customer_id !== c.id || a.qty <= 0) continue;
      if (a.from_date <= date && date <= a.to_date) {
        const p = products.get(a.product_id);
        if (!p || p.deleted) continue;
        const prev = lines.get(a.product_id);
        if (prev) prev.qty += a.qty;
        else lines.set(a.product_id, { product_id: p.id, name: p.name, qty: a.qty, price_paise: priceOn(p, date), ...(p.kind === 'milk' ? { unit: 'L' } : {}) });
      }
    }
  }
  return {
    active: true,
    paused,
    changed: note && litres !== c.litres,
    litres: paused ? 0 : litres,
    addons: [...lines.values()],
    ...base,
  };
}

export function bottlesFor(litres: number, bottleMl: number): number {
  if (litres <= 0) return 0;
  return Math.ceil((litres * 1000) / (bottleMl || 500) - 1e-9);
}

export function sortStops<T extends Pick<Customer, 'area' | 'route_order' | 'name'>>(list: T[]): T[] {
  return [...list].sort(
    (a, b) =>
      (a.area || '').localeCompare(b.area || '') ||
      (a.route_order || 0) - (b.route_order || 0) ||
      a.name.localeCompare(b.name),
  );
}

export function deliveryId(customerId: string, date: string): string {
  return `${customerId}_${date}`;
}

export function parseAddons(d: Pick<Delivery, 'addons'>): AddonLine[] {
  try {
    const v = JSON.parse(d.addons || '[]');
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

export function deliveryCharge(d: Delivery): number {
  if (d.deleted || d.status !== 'delivered') return 0;
  let t = Math.round(d.litres * d.rate_paise);
  for (const a of parseAddons(d)) t += Math.round(a.qty * a.price_paise);
  return t;
}

// ---------- totals for a day ----------
export interface DayTotals {
  litres: number;
  bottles: number;
  stops: number;
  addons: { name: string; qty: number }[];
  milk: { name: string; litres: number }[]; // litres per milk variant (incl. extra variants given as add-ons)
  paused: Customer[];
  changed: { c: Customer; litres: number }[];
}

export function dayTotals(
  customers: Customer[],
  date: string,
  changes: Change[],
  addons: Addon[],
  products: Map<string, Product>,
  bottleMl: number,
): DayTotals {
  const t: DayTotals = { litres: 0, bottles: 0, stops: 0, addons: [], milk: [], paused: [], changed: [] };
  const add = new Map<string, number>();
  const milk = new Map<string, number>();
  for (const c of customers) {
    const p = planFor(c, date, changes, addons, products);
    if (!p.active) continue;
    if (p.paused) {
      t.paused.push(c);
      continue;
    }
    t.stops++;
    t.litres += p.litres;
    t.bottles += bottlesFor(p.litres, bottleMl);
    if (p.litres > 0) milk.set(p.milk_name, (milk.get(p.milk_name) || 0) + p.litres);
    if (p.changed) t.changed.push({ c, litres: p.litres });
    for (const a of p.addons) {
      if (products.get(a.product_id)?.kind === 'milk') {
        milk.set(a.name, (milk.get(a.name) || 0) + a.qty);
        t.litres += a.qty;
        t.bottles += bottlesFor(a.qty, bottleMl);
      } else add.set(a.name, (add.get(a.name) || 0) + a.qty);
    }
  }
  t.addons = [...add.entries()].map(([name, qty]) => ({ name, qty }));
  t.milk = [...milk.entries()].map(([name, litres]) => ({ name, litres })).sort((a, b) => b.litres - a.litres);
  return t;
}

// ---------- bills ----------
export interface BillLine {
  label: string;
  qty: number;
  unit: string;
  rate_paise: number;
  amount_paise: number;
  milk?: boolean;
}

export interface Bill {
  customer: Customer;
  from: string;
  to: string;
  opening_paise: number; // due before period (+ due, - advance)
  lines: BillLine[];
  charges_paise: number;
  days_delivered: number;
  days_missed: number;
  payments: Payment[];
  paid_paise: number;
  closing_paise: number; // due after period
}

function dueBefore(c: Customer, date: string, deliveries: Delivery[], payments: Payment[]): number {
  let due = c.opening_due_paise || 0;
  for (const d of deliveries) if (d.customer_id === c.id && d.date < date) due += deliveryCharge(d);
  for (const p of payments) if (!p.deleted && p.customer_id === c.id && p.date < date) due -= p.amount_paise;
  return due;
}

export function billFor(c: Customer, from: string, to: string, deliveries: Delivery[], payments: Payment[]): Bill {
  const lines = new Map<string, BillLine>();
  let charges = 0;
  let delivered = 0;
  let missed = 0;
  for (const d of deliveries) {
    if (d.deleted || d.customer_id !== c.id || d.date < from || d.date > to) continue;
    if (d.status === 'missed') {
      missed++;
      continue;
    }
    delivered++;
    if (d.litres > 0) {
      const name = d.milk_name || 'Milk';
      const k = `milk:${d.milk_product_id || name}:${d.rate_paise}`;
      const l = lines.get(k) || { label: name, qty: 0, unit: 'L', rate_paise: d.rate_paise, amount_paise: 0, milk: true };
      l.qty += d.litres;
      lines.set(k, l);
    }
    for (const a of parseAddons(d)) {
      const k = `${a.product_id}:${a.price_paise}`;
      const l = lines.get(k) || { label: a.name, qty: 0, unit: a.unit === 'L' ? 'L' : '', rate_paise: a.price_paise, amount_paise: 0, milk: a.unit === 'L' };
      l.qty += a.qty;
      lines.set(k, l);
    }
    charges += deliveryCharge(d);
  }
  const out = [...lines.values()].map((l) => ({ ...l, qty: +l.qty.toFixed(3), amount_paise: Math.round(l.qty * l.rate_paise) }));
  // keep line totals consistent with charges (rounding per delivery vs per line can differ by paise)
  const sum = out.reduce((s, l) => s + l.amount_paise, 0);
  if (out.length && sum !== charges) out[out.length - 1].amount_paise += charges - sum;
  const rank = (l: BillLine) => (l.milk ? 0 : 1);
  out.sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label) || a.rate_paise - b.rate_paise);
  const pays = payments
    .filter((p) => !p.deleted && p.customer_id === c.id && p.date >= from && p.date <= to)
    .sort((a, b) => a.date.localeCompare(b.date) || a.created_at - b.created_at);
  const paid = pays.reduce((s, p) => s + p.amount_paise, 0);
  const opening = dueBefore(c, from, deliveries, payments);
  return {
    customer: c,
    from,
    to,
    opening_paise: opening,
    lines: out,
    charges_paise: charges,
    days_delivered: delivered,
    days_missed: missed,
    payments: pays,
    paid_paise: paid,
    closing_paise: opening + charges - paid,
  };
}

/** Current balance due (+) or advance (-) including everything up to and including `date`. */
export function balanceAsOf(c: Customer, date: string, deliveries: Delivery[], payments: Payment[]): number {
  return dueBefore(c, addDays(date, 1), deliveries, payments);
}

function dueLabel(paise: number): string {
  if (paise > 0) return `${rupees(paise)} due`;
  if (paise < 0) return `${rupees(-paise)} advance`;
  return '₹0 (settled)';
}

function lineText(l: BillLine): string {
  const q = +l.qty.toFixed(2);
  return `${l.label}: ${q}${l.unit ? ' ' + l.unit : ''} × ${rupees(l.rate_paise)} = ${rupees(l.amount_paise)}`;
}

export function billMessage(b: Bill, v: Pick<Vendor, 'name' | 'upi_id' | 'phone'>, monthLabel: string): string {
  const out: string[] = [];
  out.push(`*${v.name}*`);
  out.push(`Milk bill for ${monthLabel}`);
  out.push(`Customer: ${b.customer.name}`);
  out.push('');
  if (b.opening_paise !== 0) out.push(`Previous balance: ${dueLabel(b.opening_paise)}`);
  if (b.lines.length) for (const l of b.lines) out.push(lineText(l));
  else out.push('No deliveries this month');
  out.push(`Days delivered: ${b.days_delivered}`);
  out.push(`*This month: ${rupees(b.charges_paise)}*`);
  if (b.payments.length) {
    out.push('');
    out.push('Payments received:');
    for (const p of b.payments) out.push(`${fmtDate(p.date)}: ${rupees(p.amount_paise)} (${p.method === 'upi' ? 'UPI' : 'Cash'})`);
  }
  out.push('');
  if (b.closing_paise > 0) out.push(`*Amount to pay: ${rupees(b.closing_paise)}*`);
  else if (b.closing_paise < 0) out.push(`*Advance with us: ${rupees(-b.closing_paise)}*`);
  else out.push('*Fully paid. Thank you!*');
  if (b.closing_paise > 0 && v.upi_id) out.push(`Pay by UPI: ${v.upi_id}`);
  out.push('');
  out.push('Thank you 🙏');
  return out.join('\n');
}

export function receiptMessage(
  c: Customer,
  p: Payment,
  deliveries: Delivery[],
  payments: Payment[],
  v: Pick<Vendor, 'name' | 'upi_id'>,
): string {
  // Breakdown for the month of the payment up to the payment date.
  const [from] = monthRange(monthOf(p.date));
  const others = payments.filter((x) => x.id !== p.id);
  const b = billFor(c, from, p.date, deliveries, others);
  const before = b.closing_paise;
  const after = before - p.amount_paise;
  const out: string[] = [];
  out.push(`*${v.name}*`);
  out.push(`Payment receipt`);
  out.push(`Customer: ${c.name}`);
  out.push(`Date: ${fmtDate(p.date)}`);
  out.push('');
  out.push(`${fmtMonth(monthOf(p.date))} so far:`);
  if (b.opening_paise !== 0) out.push(`Previous balance: ${dueLabel(b.opening_paise)}`);
  for (const l of b.lines) out.push(lineText(l));
  out.push(`Total used: ${rupees(b.charges_paise)}`);
  for (const x of b.payments) out.push(`Paid ${fmtDate(x.date)}: ${rupees(x.amount_paise)} (${x.method === 'upi' ? 'UPI' : 'Cash'})`);
  out.push(`Balance before this payment: ${dueLabel(before)}`);
  out.push('');
  out.push(`*Received: ${rupees(p.amount_paise)} by ${p.method === 'upi' ? 'UPI' : 'Cash'}*`);
  if (after > 0) out.push(`*Remaining due: ${rupees(after)}*`);
  else if (after < 0) out.push(`*Advance: ${rupees(-after)}*`);
  else out.push('*Fully paid. Thank you!*');
  out.push('');
  out.push('Thank you 🙏');
  return out.join('\n');
}

export function waPhone(phone: string): string {
  let d = (phone || '').replace(/\D/g, '');
  if (d.length === 10) d = '91' + d;
  if (d.length === 11 && d.startsWith('0')) d = '91' + d.slice(1);
  return d;
}

export function waLink(phone: string, text: string): string {
  const p = waPhone(phone);
  return `https://wa.me/${p}?text=${encodeURIComponent(text)}`;
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  return 'id-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
}
