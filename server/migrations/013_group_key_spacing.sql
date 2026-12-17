-- One group per artist whatever the spaces and punctuation in the vendor ("Son Tae-jin" = "SON TAE JIN").
-- Same characters as KEY_NOISE in src/kpop.ts. Products and concerts are rewritten by the next sync anyway.
CREATE FUNCTION pg_temp.gk(k text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(nullif(regexp_replace(upper(btrim(k)), '[[:space:].\-_''’‘`"()\[\]/,:;!?·•*~+]', '', 'g'), ''), upper(btrim(k)))
$$;

UPDATE kpop_products SET group_key = pg_temp.gk(group_key) WHERE group_key <> pg_temp.gk(group_key);
UPDATE kpop_concerts SET group_key = pg_temp.gk(group_key) WHERE group_key <> pg_temp.gk(group_key);

-- Follows: a device that followed two spellings keeps one follow.
INSERT INTO kpop_follows (device_id, group_key, created_at)
  SELECT device_id, pg_temp.gk(group_key), min(created_at) FROM kpop_follows
  WHERE group_key <> pg_temp.gk(group_key) GROUP BY 1, 2
  ON CONFLICT DO NOTHING;
DELETE FROM kpop_follows WHERE group_key <> pg_temp.gk(group_key);
