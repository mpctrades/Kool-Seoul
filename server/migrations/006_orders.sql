-- Orders placed from the app, for order tracking. Linked to the install by the cart token the app
-- reported (carts.token = order.cart_token); a logged-in customer link comes with the theme change.
CREATE TABLE orders (
  id               bigint PRIMARY KEY,   -- Shopify order id
  device_id        uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  name             text NOT NULL,        -- "#1234"
  status_url       text,                 -- Shopify order status page
  total            int NOT NULL,         -- cents
  currency         text NOT NULL,
  item_count       int NOT NULL,
  first_title      text,
  image            text,
  cancelled_at     timestamptz,
  created_at       timestamptz NOT NULL
);
CREATE INDEX orders_device ON orders (device_id, created_at DESC);

-- Parcels (Shopify fulfillments) and their delivery status.
CREATE TABLE shipments (
  id               bigint PRIMARY KEY,   -- Shopify fulfillment id
  order_id         bigint NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  shipment_status  text,                 -- in_transit, out_for_delivery, delivered, failure, attempted_delivery…
  tracking_company text,
  tracking_number  text,
  tracking_url     text,
  created_at       timestamptz NOT NULL,
  updated_at       timestamptz NOT NULL,
  notified_status  text                  -- last status a push was sent for (each step once)
);
CREATE INDEX shipments_order ON shipments (order_id);

-- Every cart token an install used, with its last picture: after checkout the app reports a new empty
-- cart, so the order (which carries the old token) is matched here, not against the current cart.
CREATE TABLE cart_tokens (
  token     text PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices (id) ON DELETE CASCADE,
  image     text,
  seen_at   timestamptz NOT NULL DEFAULT now()
);
