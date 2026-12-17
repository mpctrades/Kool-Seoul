-- "Almost sold out": told once per wishlist item until the stock goes back up.
ALTER TABLE wishlist_items ADD COLUMN low_stock_notified boolean NOT NULL DEFAULT false;
