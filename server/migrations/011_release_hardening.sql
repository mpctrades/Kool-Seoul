-- Before release: time zones PostgreSQL knows, push retries and receipts, short-lived webhook payloads.

-- "Do not disturb" uses the zone in SQL: a name only Intl knows ("AET") made every send fail.
UPDATE devices SET timezone = NULL WHERE timezone IS NOT NULL AND timezone NOT IN (SELECT name FROM pg_timezone_names);

-- A request to Expo that keeps failing is retried with a delay, then given up.
ALTER TABLE notifications
  ADD COLUMN attempts int NOT NULL DEFAULT 0,
  -- Expo receipt read (delivered to Google/Apple, or the reason it was not).
  ADD COLUMN receipt_checked_at timestamptz;
CREATE INDEX notifications_receipts ON notifications (sent_at)
  WHERE status = 'sent' AND ticket_id IS NOT NULL AND receipt_checked_at IS NULL;

-- Webhook payloads hold customer details (orders): emptied once processed, rows deleted after 30 days.
CREATE INDEX shopify_events_received ON shopify_events (received_at);
