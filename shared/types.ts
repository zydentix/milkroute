// Shared row types. Money is always in paise (integer). Dates are 'YYYY-MM-DD'.

export type Role = 'super' | 'admin' | 'delivery';

export interface Vendor {
  id: string;
  name: string;
  code: string;
  phone: string;
  upi_id: string;
  cutoff_hour: number; // changes for tomorrow allowed until this hour (24h), default 22
  bottle_ml: number; // size of one bottle, default 500
  active: number;
}

export interface Staff {
  id: string;
  vendor_id: string | null;
  name: string;
  phone: string;
  role: Role;
  active: number;
}

interface Synced {
  id: string;
  vendor_id?: string;
  updated_at?: number;
  deleted?: number;
}

export interface Customer extends Synced {
  name: string;
  phone: string;
  area: string;
  address: string;
  route_order: number;
  litres: number; // default daily litres
  rate_paise: number; // per litre
  start_date: string;
  end_date: string | null; // offboarded from this date (no deliveries on/after)
  opening_due_paise: number; // dues (+) or advance (-) when onboarded
  notes: string;
  created_at?: number;
}

export interface Product extends Synced {
  name: string;
  unit: string; // 'pkt', 'cup', 'kg'...
  price_paise: number;
  sort: number;
}

/** A change to the milk quantity for a date range. litres = 0 means pause. */
export interface Change extends Synced {
  customer_id: string;
  from_date: string;
  to_date: string;
  litres: number;
  note: string;
  created_at: number;
}

/** Add-on (curd, butter...) for a date range, qty per day. */
export interface Addon extends Synced {
  customer_id: string;
  product_id: string;
  from_date: string;
  to_date: string;
  qty: number;
  created_at: number;
}

export interface AddonLine {
  product_id: string;
  name: string;
  qty: number;
  price_paise: number;
}

export interface Delivery extends Synced {
  customer_id: string;
  date: string;
  status: 'delivered' | 'missed';
  litres: number;
  rate_paise: number;
  addons: string; // JSON AddonLine[]
  bottles_out: number;
  bottles_in: number;
  note: string;
  by_user: string;
  at: number;
}

export interface Payment extends Synced {
  customer_id: string;
  date: string;
  amount_paise: number;
  method: 'cash' | 'upi';
  note: string;
  by_user: string;
  created_at: number;
}

export const SYNC_TABLES = ['customers', 'products', 'changes', 'addons', 'deliveries', 'payments'] as const;
export type SyncTable = (typeof SYNC_TABLES)[number];
