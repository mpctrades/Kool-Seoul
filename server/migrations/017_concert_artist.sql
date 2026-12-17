-- Concerts also come from the website's Kpop Calendar page (ids "web:…"): the artist's name as the site writes it,
-- for groups the shop has no product of yet (their name cannot come from a product vendor).
ALTER TABLE kpop_concerts ADD COLUMN IF NOT EXISTS artist text;
