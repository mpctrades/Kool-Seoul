-- Order alerts belong to the shop account that placed the order, not only to the phone: the notification
-- centre shows them only while that account is signed in on the phone (src/notification-centre.ts).
-- Additions only: older app versions keep working unchanged.

-- The Shopify customer of an app order (order.customer.id); NULL = guest checkout.
ALTER TABLE orders ADD COLUMN IF NOT EXISTS customer_id bigint;

-- For order alerts: the account of their order, copied when the alert is created. NULL for every other
-- kind, for guest orders and for order alerts created before this migration (hidden in the centre).
ALTER TABLE notifications ADD COLUMN IF NOT EXISTS customer_id bigint;
