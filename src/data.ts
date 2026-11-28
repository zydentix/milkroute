import { useLiveQuery } from 'dexie-react-hooks';
import { db } from './db';
import type { Addon, Change, Customer, Delivery, Payment, Product } from '../shared/types';

export interface Data {
  customers: Customer[]; // not deleted
  products: Product[]; // not deleted, add-ons only (milk excluded)
  milk: Product | undefined;
  productMap: Map<string, Product>;
  changes: Change[];
  addons: Addon[];
  deliveries: Delivery[];
  payments: Payment[];
}

export const isMilk = (p: Product) => p.id.startsWith('milk-');

export function useData(): Data | undefined {
  return useLiveQuery(async () => {
    const [customers, products, changes, addons, deliveries, payments] = await Promise.all([
      db.customers.toArray(),
      db.products.toArray(),
      db.changes.toArray(),
      db.addons.toArray(),
      db.deliveries.toArray(),
      db.payments.toArray(),
    ]);
    const live = products.filter((p) => !p.deleted);
    return {
      customers: customers.filter((c) => !c.deleted),
      products: live.filter((p) => !isMilk(p)).sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)),
      milk: live.find(isMilk),
      productMap: new Map(live.map((p) => [p.id, p])),
      changes: changes.filter((c) => !c.deleted),
      addons: addons.filter((a) => !a.deleted),
      deliveries: deliveries.filter((d) => !d.deleted),
      payments: payments.filter((p) => !p.deleted),
    };
  }, []);
}
