import { describe, expect, it } from 'vitest';
import { billFor, billMessage, bottlesFor, dayTotals, deliveryId, planFor, receiptMessage, rupees, waPhone, addDays, monthRange, prevMonth } from './logic';
import type { Addon, Change, Customer, Delivery, Payment, Product } from './types';

const c: Customer = {
  id: 'c1', name: 'Priya', phone: '98400 12345', area: 'Anna Nagar', address: '5, 2nd Ave', route_order: 1, litres: 1, milk_product_id: 'm-cow', rate_paise: 0,
  start_date: '2026-11-01', end_date: null, opening_due_paise: 0, notes: '',
};
const curd: Product = { id: 'p-curd', kind: 'addon', name: 'Curd', unit: 'cup', price_paise: 3000, prices: '[]', sort: 1 };
const cow: Product = { id: 'm-cow', kind: 'milk', name: 'Cow milk', unit: 'L', price_paise: 6000, prices: JSON.stringify([{ from: '2026-12-10', paise: 6200 }]), sort: 0 };
const buf: Product = { id: 'm-buf', kind: 'milk', name: 'Buffalo milk', unit: 'L', price_paise: 7000, prices: '[]', sort: 1 };
const products = new Map([[curd.id, curd], [cow.id, cow], [buf.id, buf]]);
const ch = (from: string, to: string, litres: number, at: number): Change => ({ id: `ch${at}`, customer_id: 'c1', from_date: from, to_date: to, litres, note: '', created_at: at });
const del = (date: string, litres: number, addons: any[] = [], status: 'delivered' | 'missed' = 'delivered'): Delivery => ({
  id: deliveryId('c1', date), customer_id: 'c1', date, status, litres, milk_product_id: 'm-cow', milk_name: 'Cow milk', rate_paise: 6000, addons: JSON.stringify(addons), bottles_out: 2, bottles_in: 2, note: '', by_user: 'u', at: 0,
});
const pay = (date: string, rs: number, method: 'cash' | 'upi' = 'cash'): Payment => ({ id: `p-${date}-${rs}`, customer_id: 'c1', date, amount_paise: rs * 100, method, note: '', by_user: 'u', created_at: 1 });

describe('money and phones', () => {
  it('formats rupees Indian style', () => {
    expect(rupees(186000)).toBe('₹1,860');
    expect(rupees(12345678)).toBe('₹1,23,456.78');
    expect(rupees(-5000)).toBe('-₹50');
  });
  it('normalises WhatsApp numbers', () => {
    expect(waPhone('98400 12345')).toBe('919840012345');
    expect(waPhone('+91 98400-12345')).toBe('919840012345');
    expect(waPhone('09840012345')).toBe('919840012345');
  });
  it('date helpers', () => {
    expect(addDays('2026-11-30', 1)).toBe('2026-12-01');
    expect(monthRange('2027-02')).toEqual(['2027-02-01', '2027-02-28']);
    expect(prevMonth('2027-01')).toBe('2026-12');
  });
});

describe('daily plan', () => {
  it('uses default, latest change wins, pause skips add-ons', () => {
    const changes = [ch('2026-12-01', '2026-12-03', 0, 1), ch('2026-12-02', '2026-12-02', 2, 2)];
    const addons: Addon[] = [{ id: 'a', customer_id: 'c1', product_id: 'p-curd', from_date: '2026-12-01', to_date: '2026-12-05', qty: 1, created_at: 1 }];
    expect(planFor(c, '2026-11-30', changes, addons, products)).toMatchObject({ litres: 1, paused: false, addons: [] });
    expect(planFor(c, '2026-12-01', changes, addons, products)).toMatchObject({ litres: 0, paused: true, addons: [] });
    expect(planFor(c, '2026-12-02', changes, addons, products)).toMatchObject({ litres: 2, changed: true });
    expect(planFor(c, '2026-12-02', changes, addons, products).addons[0]).toMatchObject({ name: 'Curd', qty: 1 });
    expect(planFor(c, '2026-12-04', changes, addons, products)).toMatchObject({ litres: 1, changed: false });
  });
  it('respects start and stop dates', () => {
    const stopped = { ...c, end_date: '2026-12-10' };
    expect(planFor(stopped, '2026-12-09', [], [], products).active).toBe(true);
    expect(planFor(stopped, '2026-12-10', [], [], products).active).toBe(false);
    expect(planFor(c, '2026-10-31', [], [], products).active).toBe(false);
  });
  it('totals for tomorrow', () => {
    const c2 = { ...c, id: 'c2', litres: 1.5 };
    const t = dayTotals([c, c2], '2026-12-01', [ch('2026-12-01', '2026-12-01', 0, 1)], [], products, 500);
    expect(t).toMatchObject({ litres: 1.5, bottles: 3, stops: 1 });
    expect(t.paused.map((x) => x.id)).toEqual(['c1']);
  });
  it('bottles', () => {
    expect(bottlesFor(1.5, 500)).toBe(3);
    expect(bottlesFor(0.75, 500)).toBe(2);
    expect(bottlesFor(1, 1000)).toBe(1);
  });
});

describe('bills', () => {
  const deliveries = [
    del('2026-11-28', 1),
    del('2026-11-30', 1),
    del('2026-12-01', 1),
    del('2026-12-02', 2, [{ product_id: 'p-curd', name: 'Curd', qty: 1, price_paise: 3000 }]),
    del('2026-12-03', 0, [], 'missed'),
  ];
  const payments = [pay('2026-11-29', 50), pay('2026-12-02', 100, 'upi')];
  it('computes opening, lines, payments and closing', () => {
    const b = billFor(c, '2026-12-01', '2026-12-31', deliveries, payments);
    expect(b.opening_paise).toBe(12000 - 5000); // Nov: 2 L delivered, 50 paid
    expect(b.lines).toEqual([
      { label: 'Cow milk', qty: 3, unit: 'L', rate_paise: 6000, amount_paise: 18000, milk: true },
      { label: 'Curd', qty: 1, unit: '', rate_paise: 3000, amount_paise: 3000, milk: false },
    ]);
    expect(b.charges_paise).toBe(21000);
    expect(b.days_delivered).toBe(2);
    expect(b.days_missed).toBe(1);
    expect(b.paid_paise).toBe(10000);
    expect(b.closing_paise).toBe(7000 + 21000 - 10000);
    const msg = billMessage(b, { name: 'Sri Krishna Dairy', upi_id: 'skd@upi', phone: '' }, 'December 2026');
    expect(msg).toContain('Cow milk: 3 L × ₹60 = ₹180');
    expect(msg).toContain('Previous balance: ₹70 due');
    expect(msg).toContain('*Amount to pay: ₹180*');
    expect(msg).toContain('Pay by UPI: skd@upi');
  });
  it('splits milk lines when the rate changes mid-month', () => {
    const d = [del('2026-12-01', 1), { ...del('2026-12-02', 1), rate_paise: 6500 }];
    const b = billFor(c, '2026-12-01', '2026-12-31', d, []);
    expect(b.lines.map((l) => [l.qty, l.rate_paise])).toEqual([[1, 6000], [1, 6500]]);
    expect(b.charges_paise).toBe(12500);
  });
  it('receipt shows breakdown, balance before and after', () => {
    const p = pay('2026-12-02', 100, 'upi');
    const msg = receiptMessage(c, p, deliveries, payments, { name: 'Sri Krishna Dairy', upi_id: '' });
    expect(msg).toContain('Previous balance: ₹70 due');
    expect(msg).toContain('Total used: ₹210');
    expect(msg).toContain('Balance before this payment: ₹280 due');
    expect(msg).toContain('*Received: ₹100 by UPI*');
    expect(msg).toContain('*Remaining due: ₹180*');
  });
  it('advance is shown when overpaid', () => {
    const b = billFor({ ...c, opening_due_paise: -50000 }, '2026-12-01', '2026-12-31', [del('2026-12-01', 1)], []);
    expect(b.closing_paise).toBe(-44000);
    expect(billMessage(b, { name: 'X', upi_id: 'u@upi', phone: '' }, 'Dec')).toContain('Advance with us: ₹440');
  });
});

describe('milk variants and prices', () => {
  it('uses the variant price, dated price changes and special rates', () => {
    expect(planFor(c, '2026-12-09', [], [], products)).toMatchObject({ milk_name: 'Cow milk', rate_paise: 6000 });
    expect(planFor(c, '2026-12-10', [], [], products)).toMatchObject({ rate_paise: 6200 });
    expect(planFor({ ...c, milk_product_id: 'm-buf' }, '2026-12-10', [], [], products)).toMatchObject({ milk_name: 'Buffalo milk', rate_paise: 7000 });
    expect(planFor({ ...c, rate_paise: 5500 }, '2026-12-10', [], [], products).rate_paise).toBe(5500);
  });
  it('totals litres per variant, including an extra variant given as add-on', () => {
    const c2 = { ...c, id: 'c2', milk_product_id: 'm-buf', litres: 2 };
    const extra: Addon[] = [{ id: 'x', customer_id: 'c1', product_id: 'm-buf', from_date: '2026-12-01', to_date: '2026-12-01', qty: 0.5, created_at: 1 }];
    const t = dayTotals([c, c2], '2026-12-01', [], extra, products, 500);
    expect(t.milk).toEqual([{ name: 'Buffalo milk', litres: 2.5 }, { name: 'Cow milk', litres: 1 }]);
    expect(t.litres).toBe(3.5);
    expect(t.addons).toEqual([]);
  });
  it('old bills keep the price of the day after a price change', () => {
    const d = [del('2026-12-09', 1), { ...del('2026-12-10', 1), rate_paise: 6200 }, { ...del('2026-12-11', 1), milk_product_id: 'm-buf', milk_name: 'Buffalo milk', rate_paise: 7000 }];
    const b = billFor(c, '2026-12-01', '2026-12-31', d, []);
    expect(b.lines.map((l) => `${l.label} ${l.qty}x${l.rate_paise}`)).toEqual(['Buffalo milk 1x7000', 'Cow milk 1x6000', 'Cow milk 1x6200']);
    expect(b.charges_paise).toBe(19200);
  });
});
