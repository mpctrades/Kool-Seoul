-- Customers (Shopify customer id). Devices are linked to a customer once the account link exists;
-- until then a device stands alone (customer_id NULL).
CREATE TABLE customers (
  id         bigint PRIMARY KEY,         -- Shopify customer id
  email      text,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE devices ADD COLUMN customer_id bigint REFERENCES customers (id) ON DELETE SET NULL;

-- Per-product settings and what each customer was last told (the rules compare with it).
ALTER TABLE wishlist_items
  ADD COLUMN vendor             text,
  ADD COLUMN variant_title      text,
  ADD COLUMN target_price       int,            -- cents: "tell me under €25"
  ADD COLUMN target_notified    boolean NOT NULL DEFAULT false,
  ADD COLUMN last_notified_price int,           -- price of the last price-drop alert: once per drop
  ADD COLUMN last_preorder      boolean NOT NULL DEFAULT false,
  ADD COLUMN last_on_sale       boolean NOT NULL DEFAULT false,
  ADD COLUMN known_variant_ids  bigint[] NOT NULL DEFAULT '{}',
  ADD COLUMN last_new_variant_at timestamptz;

-- Send log: why each notification was sent, when it may go out, and whether it was opened.
ALTER TABLE notifications
  ADD COLUMN reason     jsonb,            -- rule, Shopify event, before/after values, settings used
  ADD COLUMN send_after timestamptz,      -- held back (small restock: longest-waiting customers first)
  ADD COLUMN opened_at  timestamptz;      -- tapped in the system tray or the notification centre
DROP INDEX notifications_pending;
CREATE INDEX notifications_pending ON notifications (id) WHERE status = 'pending';

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder', 'kpop_preorder', 'kpop_concert_reminder',
  'target_price', 'preorder_arrived', 'new_variant', 'brand_promotion', 'wishlist_reminder'
));

-- A wishlisted product of a brand went on sale: one grouped "brand promotion" per device and brand.
CREATE TABLE pending_brand_promotions (
  device_id  uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  vendor     text NOT NULL,
  first_seen timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, vendor)
);

-- "Sends" for analysts: one row per notification with its reason and outcome.
CREATE VIEW sends AS
  SELECT n.id, n.device_id, d.customer_id, n.kind, n.title, n.body, n.reason, n.status, n.error,
         n.created_at, n.sent_at, n.read_at, n.opened_at
  FROM notifications n JOIN devices d ON d.id = n.device_id;
