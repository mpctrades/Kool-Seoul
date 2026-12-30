-- "Delete my account" in the iPhone app: one open request per phone, from the first tap to the shop's erasure.
CREATE TABLE IF NOT EXISTS account_erasures (
  device_id     uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  request_id    uuid NOT NULL,
  customer_id   bigint NOT NULL,
  created_at    timestamptz NOT NULL DEFAULT now(),
  signed_out_at timestamptz,   -- the phone said it is signed out, after the request
  verified_at   timestamptz    -- the same customer signed in again, after that
);
