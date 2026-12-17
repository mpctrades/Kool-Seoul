-- The order shows the picture and the title of the same product (both from the cart).
ALTER TABLE cart_tokens ADD COLUMN first_title text;
