-- Which product a products/* webhook is about: several updates of one product are read once, and products on a wishlist
-- go first (src/events.ts). Additions only: the previous server version keeps working.
ALTER TABLE shopify_events ADD COLUMN IF NOT EXISTS product_id bigint;
CREATE INDEX IF NOT EXISTS shopify_events_waiting_product ON shopify_events (product_id) WHERE processed_at IS NULL;

-- Updates given up after "too many requests" (bulk edits of 24-25 December) are done again, slowly. They are old, so they
-- only refresh what we know of the products: no alert, no news (LATE_HOURS in src/events.ts).
UPDATE shopify_events SET
  product_id = CASE WHEN topic LIKE 'products/%' THEN substring(payload->>'id' FROM '^[0-9]{1,18}$')::bigint END,
  attempts = 0, next_attempt_at = now()
WHERE processed_at IS NULL AND topic IN ('products/create', 'products/update', 'inventory_levels/update');
