-- Per-variant wishlist (contract §3): a customer can track shade 21 AND shade 23
-- of the same product. The key becomes (device, product, variant); existing rows
-- already satisfy it (the old key was stricter).
ALTER TABLE wishlist_items DROP CONSTRAINT wishlist_items_pkey;
ALTER TABLE wishlist_items ADD PRIMARY KEY (device_id, product_id, variant_id);
