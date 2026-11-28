-- Milk variants (cow, buffalo, toned...) with their own price, and price changes from a date.
ALTER TABLE products ADD COLUMN kind TEXT NOT NULL DEFAULT 'addon';      -- 'milk' | 'addon'
ALTER TABLE products ADD COLUMN prices TEXT NOT NULL DEFAULT '[]';       -- JSON [{from:'YYYY-MM-DD', paise}] scheduled/past price changes
UPDATE products SET kind = 'milk' WHERE id LIKE 'milk-%';

ALTER TABLE customers ADD COLUMN milk_product_id TEXT NOT NULL DEFAULT ''; -- the customer's milk variant
UPDATE customers SET milk_product_id = 'milk-' || vendor_id WHERE milk_product_id = '';
-- Customers on the standard price follow the variant price (0 = no special rate).
UPDATE customers SET rate_paise = 0 WHERE rate_paise = (SELECT p.price_paise FROM products p WHERE p.id = customers.milk_product_id);

ALTER TABLE deliveries ADD COLUMN milk_product_id TEXT NOT NULL DEFAULT '';
ALTER TABLE deliveries ADD COLUMN milk_name TEXT NOT NULL DEFAULT '';
