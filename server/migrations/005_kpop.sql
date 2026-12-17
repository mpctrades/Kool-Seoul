-- K-pop catalog, read from the K-pop collection (Storefront API, public product data).
-- A group is the product's vendor (brand), normalised: group_key = upper(trim(vendor)).
CREATE TABLE kpop_products (
  handle       text PRIMARY KEY,
  product_id   bigint NOT NULL,
  group_key    text NOT NULL,
  vendor       text NOT NULL,
  title        text NOT NULL,
  product_type text NOT NULL DEFAULT '',
  tags         text[] NOT NULL DEFAULT '{}',
  image        text,
  price        int NOT NULL,           -- cents, cheapest variant
  available    boolean NOT NULL,
  published_at timestamptz,
  first_seen   timestamptz NOT NULL DEFAULT now(),
  last_seen    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX kpop_products_group ON kpop_products (group_key, published_at DESC);

-- Groups each install follows.
CREATE TABLE kpop_follows (
  device_id  uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  group_key  text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, group_key)
);
CREATE INDEX kpop_follows_group ON kpop_follows (group_key);

-- Concerts, entered by the team as Shopify metaobjects (type mpc_concert) and synced here.
CREATE TABLE kpop_concerts (
  id                text PRIMARY KEY,   -- metaobject handle
  group_key         text NOT NULL,
  title             text NOT NULL,
  city              text NOT NULL,
  country           text NOT NULL DEFAULT '',
  venue             text NOT NULL DEFAULT '',
  starts_at         timestamptz NOT NULL,
  ticket_url        text,
  lightstick_handle text,
  created_at        timestamptz NOT NULL DEFAULT now(),
  announced_at      timestamptz,        -- push "concert announced" sent to followers
  reminded_at       timestamptz         -- push "concert in 3 days" sent
);
CREATE INDEX kpop_concerts_group ON kpop_concerts (group_key, starts_at);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder', 'kpop_preorder', 'kpop_concert_reminder'
));
