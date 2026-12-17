-- K-pop product names in English and German ({"en": …, "de": …}); title stays the French one.
ALTER TABLE kpop_products ADD COLUMN titles jsonb NOT NULL DEFAULT '{}';
