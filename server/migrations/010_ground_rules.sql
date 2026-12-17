-- Ground rules (cap, grouping, priorities, no duplicates), measure, staff portal.

-- Phone country (delivery time decides when the concert reminder goes out).
ALTER TABLE devices ADD COLUMN country text;

-- K-pop: pre-order closing date (tag "preorder-end:YYYY-MM-DD"), best-seller (lightstick or tag "best-seller").
ALTER TABLE kpop_products
  ADD COLUMN preorder_end date,
  ADD COLUMN best_seller boolean NOT NULL DEFAULT false,
  ADD COLUMN last_day_notified boolean NOT NULL DEFAULT false;

-- Concert reminder: one per concert and device, sent at the lead time that fits the device's country.
CREATE TABLE concert_reminders (
  concert_id text NOT NULL REFERENCES kpop_concerts (id) ON DELETE CASCADE,
  device_id  uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  sent_at    timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (concert_id, device_id)
);

-- Orders: pre-order lines get their own "shipped" message; bought products are no longer talked about.
ALTER TABLE orders ADD COLUMN product_ids bigint[] NOT NULL DEFAULT '{}';
ALTER TABLE orders ADD COLUMN preorder_titles text[] NOT NULL DEFAULT '{}';
ALTER TABLE wishlist_items ADD COLUMN bought_at timestamptz;

-- Send log: grouping and the purchase that followed.
ALTER TABLE notifications
  ADD COLUMN grouped_into bigint REFERENCES notifications (id) ON DELETE SET NULL,
  ADD COLUMN purchase_order_id bigint;
ALTER TABLE notifications DROP CONSTRAINT notifications_status_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_status_check
  CHECK (status IN ('pending', 'sent', 'failed', 'skipped', 'grouped'));
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder', 'kpop_preorder', 'kpop_concert_reminder',
  'target_price', 'preorder_arrived', 'new_variant', 'brand_promotion', 'wishlist_reminder',
  'kpop_preorder_last_day', 'kpop_group_restock', 'preorder_shipped', 'manual'
));
CREATE INDEX notifications_device_sent ON notifications (device_id, sent_at DESC) WHERE status = 'sent';

-- Staff portal: master switch, and manual messages approved before sending.
CREATE TABLE app_settings (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO app_settings (key, value) VALUES ('sending_paused', 'false');

CREATE TABLE manual_messages (
  id          bigserial PRIMARY KEY,
  segment     jsonb NOT NULL,          -- {"type":"group","key":"STRAY KIDS"} | {"type":"all"} | product | brand
  family      text NOT NULL CHECK (family IN ('kpop', 'deals')),
  texts       jsonb NOT NULL,          -- {"fr":{"title","body"},"en":{…},"de":{…}}
  path        text,
  status      text NOT NULL DEFAULT 'awaiting_approval' CHECK (status IN ('awaiting_approval', 'approved', 'rejected')),
  created_by  text NOT NULL,
  approved_by text,
  audience    int,
  created_at  timestamptz NOT NULL DEFAULT now(),
  decided_at  timestamptz
);

DROP VIEW sends;
CREATE VIEW sends AS
  SELECT n.id, n.device_id, d.customer_id, n.kind, n.title, n.body, n.reason, n.status, n.error,
         n.created_at, n.sent_at, n.read_at, n.opened_at, n.grouped_into, n.purchase_order_id
  FROM notifications n JOIN devices d ON d.id = n.device_id;
