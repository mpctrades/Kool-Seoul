-- Kool Seoul: the app speaks English (default) and Japanese, not French/German/English.
ALTER TABLE devices DROP CONSTRAINT IF EXISTS devices_language_check;
UPDATE devices SET language = 'en' WHERE language NOT IN ('en', 'ja');
ALTER TABLE devices ALTER COLUMN language SET DEFAULT 'en';
ALTER TABLE devices ADD CONSTRAINT devices_language_check CHECK (language IN ('en', 'ja'));
