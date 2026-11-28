import Dexie, { type Table } from 'dexie';
import type { Addon, Change, Customer, Delivery, Payment, Product, SyncTable } from '../shared/types';

export interface OutboxOp {
  seq?: number;
  t: SyncTable;
  row: any;
}
export interface Meta {
  key: string;
  value: any;
}

class MilkDB extends Dexie {
  customers!: Table<Customer, string>;
  products!: Table<Product, string>;
  changes!: Table<Change, string>;
  addons!: Table<Addon, string>;
  deliveries!: Table<Delivery, string>;
  payments!: Table<Payment, string>;
  outbox!: Table<OutboxOp, number>;
  meta!: Table<Meta, string>;
  constructor() {
    super('milkroute');
    this.version(1).stores({
      customers: 'id',
      products: 'id',
      changes: 'id, customer_id',
      addons: 'id, customer_id',
      deliveries: 'id, date, customer_id',
      payments: 'id, date, customer_id',
      outbox: '++seq',
      meta: 'key',
    });
  }
}

export const db = new MilkDB();

export async function getMeta<T = any>(key: string): Promise<T | undefined> {
  return (await db.meta.get(key))?.value;
}
export async function setMeta(key: string, value: any) {
  await db.meta.put({ key, value });
}

export async function clearAll() {
  await db.transaction('rw', [db.customers, db.products, db.changes, db.addons, db.deliveries, db.payments, db.outbox, db.meta], async () => {
    await Promise.all([db.customers.clear(), db.products.clear(), db.changes.clear(), db.addons.clear(), db.deliveries.clear(), db.payments.clear(), db.outbox.clear(), db.meta.clear()]);
  });
}
