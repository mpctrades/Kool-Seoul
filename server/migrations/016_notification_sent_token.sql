-- The push token each message was sent to: a receipt error (DeviceNotRegistered)
-- then clears that token only, never a newer one the phone registered since.
ALTER TABLE notifications ADD COLUMN sent_token text;

-- Orphan customer ids (their install deleted its data or was purged): erased.
DELETE FROM customers c WHERE NOT EXISTS (SELECT 1 FROM devices d WHERE d.customer_id = c.id);
