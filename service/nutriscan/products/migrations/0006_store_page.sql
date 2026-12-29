-- Ingredients as a shop prints them on its product pages. Apart from the Open Food Facts tables: no open licence, so the rows
-- are never published and can be dropped as a whole. A shop shows no barcode; a page that is certainly a product we know
-- carries that product's barcode, any other a number no till uses (14 digits, "99" and the shop's own code).
CREATE TABLE products.store_page (
  barcode          text PRIMARY KEY CHECK (barcode ~ '^[0-9]{8,14}$'),
  source           text NOT NULL CHECK (source <> ''),                                       -- data/kaynaklar.csv
  url              text NOT NULL CHECK (url ~ '^https://'),
  name             text NOT NULL CHECK (name <> ''),
  brand            text CHECK (brand <> ''),
  ingredients_text text NOT NULL CHECK (ingredients_text ~ '[^[:space:]]'),
  statements       text[] NOT NULL DEFAULT '{}',
  seen_on          date NOT NULL
);
