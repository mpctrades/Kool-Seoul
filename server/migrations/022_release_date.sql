-- The release date of a pre-order (Shopify metafield custom.release_date), the date behind the website's "D-12" badge.
-- Null: the shop gives none, and the app shows no countdown.
ALTER TABLE kpop_products ADD COLUMN IF NOT EXISTS release_date date;
