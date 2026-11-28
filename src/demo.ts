// Sample data so the app can be tried on a phone without a server. Nothing leaves the phone.
import { db, setMeta } from './db';
import { addDays, deliveryId, today, bottlesFor } from '../shared/logic';
import type { Customer, Delivery, Payment, Product } from '../shared/types';
import type { Session } from './session';

const NAMES = [
  'Lakshmi Narayanan', 'Priya Raman', 'Arun Kumar', 'Meena Sundaram', 'Karthik Rajan', 'Divya Subramanian', 'Senthil Murugan', 'Anitha Krishnan',
  'Rajesh Venkatesan', 'Kavitha Balaji', 'Suresh Babu', 'Revathi Ganesan', 'Vignesh Selvam', 'Deepa Ravi', 'Mohan Das', 'Shalini Prakash',
  'Ganesh Iyer', 'Bhavani Shankar', 'Prakash Natarajan', 'Uma Mahesh', 'Ramesh Pillai', 'Nithya Anand', 'Sathish Kannan', 'Janani Vasudevan',
];
const AREAS = [
  { area: 'Anna Nagar', streets: ['2nd Ave', '5th Main Rd', 'Shanthi Colony'] },
  { area: 'Kilpauk', streets: ['Ormes Rd', 'Taylors Rd'] },
  { area: 'Shenoy Nagar', streets: ['Pulla Ave', 'West St'] },
];

export async function seedDemo(): Promise<Session> {
  const vid = 'demo-vendor';
  const t = today();
  const now = Date.now();
  const milk: Product = { id: 'milk-demo', vendor_id: vid, kind: 'milk', name: 'Cow milk', unit: 'L', price_paise: 6000, prices: JSON.stringify([{ from: addDays(t, 3), paise: 6200 }]), sort: 0 };
  const buffalo: Product = { id: 'milk-buffalo', vendor_id: vid, kind: 'milk', name: 'Buffalo milk', unit: 'L', price_paise: 7000, prices: '[]', sort: 1 };
  const curd: Product = { id: 'p-curd', vendor_id: vid, kind: 'addon', name: 'Curd', unit: 'cup', price_paise: 3000, prices: '[]', sort: 1 };
  const butter: Product = { id: 'p-butter', vendor_id: vid, kind: 'addon', name: 'Butter', unit: 'pkt', price_paise: 5500, prices: '[]', sort: 2 };
  const ghee: Product = { id: 'p-ghee', vendor_id: vid, kind: 'addon', name: 'Ghee 200g', unit: 'jar', price_paise: 16000, prices: '[]', sort: 3 };
  const customers: Customer[] = NAMES.map((name, i) => {
    const a = AREAS[i % AREAS.length];
    return {
      id: `c-${i + 1}`,
      vendor_id: vid,
      name,
      phone: `98400${String(10000 + i * 137).slice(-5)}`,
      area: a.area,
      address: `${(i * 7) % 40 + 1}, ${a.streets[i % a.streets.length]}`,
      route_order: Math.floor(i / AREAS.length) + 1,
      litres: [1, 0.5, 1.5, 1, 2, 0.5][i % 6],
      milk_product_id: i % 4 === 2 ? buffalo.id : milk.id,
      rate_paise: i === 7 ? 5800 : 0,
      start_date: addDays(t, -90),
      end_date: null,
      opening_due_paise: 0,
      notes: i === 3 ? 'Ring bell twice' : '',
      created_at: now,
    };
  });
  // last month and this month delivered, a few missed days
  const deliveries: Delivery[] = [];
  const start = addDays(t, -45);
  for (let d = start; d < t; d = addDays(d, 1)) {
    customers.forEach((c, i) => {
      const missed = (i * 31 + d.charCodeAt(9)) % 23 === 0;
      const m = c.milk_product_id === buffalo.id ? buffalo : milk;
      const addons = i % 5 === 0 ? [{ product_id: curd.id, name: curd.name, qty: 1, price_paise: curd.price_paise }] : [];
      deliveries.push({
        id: deliveryId(c.id, d),
        vendor_id: vid,
        customer_id: c.id,
        date: d,
        status: missed ? 'missed' : 'delivered',
        litres: missed ? 0 : c.litres,
        milk_product_id: m.id,
        milk_name: m.name,
        rate_paise: c.rate_paise || m.price_paise,
        addons: JSON.stringify(missed ? [] : addons),
        bottles_out: missed ? 0 : bottlesFor(c.litres, 500),
        bottles_in: missed ? 0 : bottlesFor(c.litres, 500),
        note: missed ? 'No one home' : '',
        by_user: 'demo-delivery',
        at: now,
      });
    });
  }
  const payments: Payment[] = customers
    .filter((_, i) => i % 3 !== 1)
    .map((c, i) => ({
      id: `pay-${c.id}`,
      vendor_id: vid,
      customer_id: c.id,
      date: addDays(t, -20 - (i % 5)),
      amount_paise: Math.round(c.litres * (c.milk_product_id === buffalo.id ? 7000 : 6000) * 30),
      method: i % 2 ? 'upi' : 'cash',
      note: '',
      by_user: 'demo-admin',
      created_at: now,
    }));
  await db.transaction('rw', [db.customers, db.products, db.changes, db.addons, db.deliveries, db.payments], async () => {
    await db.products.bulkPut([milk, buffalo, curd, butter, ghee]);
    await db.customers.bulkPut(customers);
    await db.deliveries.bulkPut(deliveries);
    await db.payments.bulkPut(payments);
    await db.changes.bulkPut([
      { id: 'ch-1', vendor_id: vid, customer_id: 'c-2', from_date: addDays(t, 1), to_date: addDays(t, 3), litres: 0, note: 'Out of town', created_at: now },
      { id: 'ch-2', vendor_id: vid, customer_id: 'c-5', from_date: t, to_date: addDays(t, 1), litres: 3, note: 'Guests at home', created_at: now },
    ]);
    await db.addons.bulkPut([
      { id: 'ad-1', vendor_id: vid, customer_id: 'c-4', product_id: butter.id, from_date: addDays(t, 1), to_date: addDays(t, 1), qty: 1, created_at: now },
    ]);
  });
  const session: Session = {
    user: { id: 'demo-admin', vendor_id: vid, name: 'Demo owner', phone: '9840000000', role: 'admin', active: 1 },
    vendor: { id: vid, name: 'Sri Krishna Dairy (demo)', code: 'demo', phone: '9840000000', upi_id: 'srikrishnadairy@upi', cutoff_hour: 22, bottle_ml: 500, active: 1 },
    staff: [
      { id: 'demo-admin', vendor_id: vid, name: 'Demo owner', phone: '9840000000', role: 'admin', active: 1 },
      { id: 'demo-delivery', vendor_id: vid, name: 'Murugan', phone: '9840011111', role: 'delivery', active: 1 },
    ],
    role: 'admin',
    acting: false,
    demo: true,
  };
  await setMeta('session', session);
  await setMeta('token', 'demo');
  return session;
}
