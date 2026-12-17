-- Alert settings: one switch per family. Only the customer's choices are stored ('{}' = defaults, see src/preferences.ts).
ALTER TABLE devices ADD COLUMN alert_prefs jsonb NOT NULL DEFAULT '{}';
-- IANA time zone of the phone, for "do not disturb" (22:00 to 08:00 local time).
ALTER TABLE devices ADD COLUMN timezone text;

-- Notification centre: read state, and families not tied to a product (K-pop, orders, deals).
ALTER TABLE notifications ADD COLUMN read_at timestamptz;
ALTER TABLE notifications ALTER COLUMN product_id DROP NOT NULL;
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion'
));
