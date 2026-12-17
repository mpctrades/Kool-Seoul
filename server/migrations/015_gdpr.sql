-- GDPR paper trail: every mandatory compliance webhook is recorded here with what
-- the server did (shopify_events payloads are emptied after processing, so this
-- table is the durable record staff can show).
CREATE TABLE gdpr_requests (
  id          bigserial PRIMARY KEY,
  topic       text NOT NULL,          -- customers/data_request, customers/redact, shop/redact
  customer_id bigint,
  email       text,
  orders      bigint[] NOT NULL DEFAULT '{}',
  note        text NOT NULL,          -- what was done / what staff must still do
  received_at timestamptz NOT NULL DEFAULT now()
);
