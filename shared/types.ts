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
  milk_product_id: string; // milk variant
  rate_paise: number; // special rate per litre; 0 = use the variant's price
  start_date: string;
  end_date: string | null; // offboarded from this date (no deliveries on/after)
  opening_due_paise: number; // dues (+) or advance (-) when onboarded
  notes: string;
  created_at?: number;
}

export interface PriceChange {
  from: string; // YYYY-MM-DD
  paise: number;
}

export interface Product extends Synced {
  kind: 'milk' | 'addon';
  name: string;
  unit: string; // 'L' for milk; 'pkt', 'cup', 'kg'... for add-ons
  price_paise: number; // price before any dated change
  prices: string; // JSON PriceChange[]: new price from a date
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
  unit?: string; // 'L' when the add-on is an extra milk variant
}

export interface Delivery extends Synced {
  customer_id: string;
  date: string;
  status: 'delivered' | 'missed';
  litres: number;
  milk_product_id: string;
  milk_name: string;
  rate_paise: number; // price per litre on that day (kept, so later price changes do not alter old bills)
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
