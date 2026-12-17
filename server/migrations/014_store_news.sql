-- Website news for every customer who said yes to "new arrivals and deals" (src/store-news.ts):
-- new products, products marked down, best sellers back in stock, new blog posts.

-- What the shop looked like the last time a product was seen: a change is news only against this.
CREATE TABLE store_products (
  product_id bigint PRIMARY KEY,
  available boolean NOT NULL,
  on_sale boolean NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- One row per piece of news (told once: UNIQUE). Waits a few minutes so a batch of products
-- added or marked down together is told in one message; announced_at is set when it is queued.
CREATE TABLE store_news (
  id bigserial PRIMARY KEY,
  kind text NOT NULL,
  ref text NOT NULL,
  product_id bigint,
  handle text,
  path text NOT NULL,
  title jsonb NOT NULL, -- per language: {"fr": "...", "en": "...", "de": "..."}
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  announced_at timestamptz,
  UNIQUE (kind, ref)
);
CREATE INDEX store_news_pending ON store_news (kind, created_at) WHERE announced_at IS NULL;

-- Blog posts already known (the first check only records them, nothing is sent).
CREATE TABLE store_articles (
  url text PRIMARY KEY,
  published_at timestamptz,
  seen_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder', 'kpop_preorder', 'kpop_concert_reminder',
  'target_price', 'preorder_arrived', 'new_variant', 'brand_promotion', 'wishlist_reminder',
  'kpop_preorder_last_day', 'kpop_group_restock', 'preorder_shipped', 'manual',
  'new_arrival', 'store_sale', 'store_restock', 'store_article'
));
