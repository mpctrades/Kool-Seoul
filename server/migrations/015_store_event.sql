-- A shop-wide offer shown on the website's announcement bar (Black Friday, a code for everything…),
-- told once to everyone who said yes to new arrivals and deals (src/store-news.ts, checkBanner).
ALTER TABLE notifications DROP CONSTRAINT notifications_kind_check;
ALTER TABLE notifications ADD CONSTRAINT notifications_kind_check CHECK (kind IN (
  'back_in_stock', 'price_drop', 'almost_sold_out', 'kpop_release', 'kpop_concert', 'order_update', 'promotion',
  'cart_reminder', 'kpop_preorder', 'kpop_concert_reminder',
  'target_price', 'preorder_arrived', 'new_variant', 'brand_promotion', 'wishlist_reminder',
  'kpop_preorder_last_day', 'kpop_group_restock', 'preorder_shipped', 'manual',
  'new_arrival', 'store_sale', 'store_restock', 'store_article', 'store_event'
));
