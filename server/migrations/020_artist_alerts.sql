-- Alert settings of each followed artist ({"releases": false, …}; a missing key is on) and the currency of K-pop
-- prices. Additions only, with defaults: older app versions and the previous server version keep working unchanged.
ALTER TABLE kpop_follows ADD COLUMN IF NOT EXISTS alerts jsonb NOT NULL DEFAULT '{}';
ALTER TABLE kpop_products ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD';
