-- Last cart seen in the app's WebView, for the cart reminder (one gentle push 24 h after the last change).
CREATE TABLE carts (
  device_id   uuid PRIMARY KEY REFERENCES devices (id) ON DELETE CASCADE,
  token       text NOT NULL,
  item_count  int NOT NULL,
  total       int NOT NULL, -- cents
  first_title text,
  image       text,
  updated_at  timestamptz NOT NULL DEFAULT now(), -- last change of the cart's content
  reminded_at timestamptz                         -- reset by each change
);
CREATE INDEX carts_due ON carts (updated_at) WHERE item_count > 0 AND reminded_at IS NULL;

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder'
));
