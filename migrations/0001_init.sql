-- MilkRoute phase 1 schema (Cloudflare D1 / SQLite).
-- Every vendor-owned row carries vendor_id; the API always filters and stamps it from the login token.
-- updated_at is server time in ms, used as the sync cursor. Rows are soft-deleted (deleted = 1).

CREATE TABLE vendors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE,          -- short login code, lower case
  phone TEXT NOT NULL DEFAULT '',
  upi_id TEXT NOT NULL DEFAULT '',
  cutoff_hour INTEGER NOT NULL DEFAULT 22,
  bottle_ml INTEGER NOT NULL DEFAULT 500,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  vendor_id TEXT REFERENCES vendors(id),   -- NULL for super admin
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('super','admin','delivery')),
  pin_hash TEXT NOT NULL,
  pin_salt TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  failed INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX users_vendor_phone ON users(IFNULL(vendor_id, ''), phone);

CREATE TABLE customers (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  route_order INTEGER NOT NULL DEFAULT 0,
  litres REAL NOT NULL DEFAULT 0,
  rate_paise INTEGER NOT NULL DEFAULT 0,
  start_date TEXT NOT NULL,
  end_date TEXT,
  opening_due_paise INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX customers_sync ON customers(vendor_id, updated_at);

CREATE TABLE products (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  name TEXT NOT NULL,
  unit TEXT NOT NULL DEFAULT '',
  price_paise INTEGER NOT NULL DEFAULT 0,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX products_sync ON products(vendor_id, updated_at);

CREATE TABLE changes (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  customer_id TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  litres REAL NOT NULL,            -- 0 = pause
  note TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX changes_sync ON changes(vendor_id, updated_at);

CREATE TABLE addons (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  customer_id TEXT NOT NULL,
  product_id TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  qty REAL NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX addons_sync ON addons(vendor_id, updated_at);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,             -- customer_id + '_' + date, so one row per stop per day
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  customer_id TEXT NOT NULL,
  date TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('delivered','missed')),
  litres REAL NOT NULL DEFAULT 0,
  rate_paise INTEGER NOT NULL DEFAULT 0,
  addons TEXT NOT NULL DEFAULT '[]', -- JSON [{product_id,name,qty,price_paise}] priced at delivery time
  bottles_out INTEGER NOT NULL DEFAULT 0,
  bottles_in INTEGER NOT NULL DEFAULT 0,
  note TEXT NOT NULL DEFAULT '',
  by_user TEXT NOT NULL DEFAULT '',
  at INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX deliveries_sync ON deliveries(vendor_id, updated_at);
CREATE INDEX deliveries_date ON deliveries(vendor_id, date);

CREATE TABLE payments (
  id TEXT PRIMARY KEY,
  vendor_id TEXT NOT NULL REFERENCES vendors(id),
  customer_id TEXT NOT NULL,
  date TEXT NOT NULL,
  amount_paise INTEGER NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('cash','upi')),
  note TEXT NOT NULL DEFAULT '',
  by_user TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX payments_sync ON payments(vendor_id, updated_at);
