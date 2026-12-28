-- Packages no source knows, as a language model read them from a photo (Ö-28). Apart from the Open Food Facts tables:
-- another origin, another licence, and a text that may only add a warning. Product data only: not who asked, not when to
-- the hour, and no photo. A newer reading replaces an older one, so a recipe change or a wrong photo mends itself.
CREATE TABLE products.read_pack (
  barcode          text PRIMARY KEY CHECK (barcode ~ '^[0-9]{8,14}$'),
  name             text CHECK (name <> ''),
  brand            text CHECK (brand <> ''),
  ingredients_text text CHECK (ingredients_text ~ '[^[:space:]]'),                  -- NULL = only the front was seen
  complete         boolean NOT NULL DEFAULT false,
  statements       text[]  NOT NULL DEFAULT '{}',
  basis            text CHECK (basis IN ('per_100g', 'per_100ml')),
  energy_kcal      numeric CHECK (energy_kcal BETWEEN 0 AND 900),
  carbohydrate_g   numeric CHECK (carbohydrate_g BETWEEN 0 AND 100),
  sugars_g         numeric CHECK (sugars_g BETWEEN 0 AND 100),
  salt_g           numeric CHECK (salt_g BETWEEN 0 AND 100),
  sodium_g         numeric CHECK (sodium_g BETWEEN 0 AND 40),
  protein_g        numeric CHECK (protein_g BETWEEN 0 AND 100),
  fat_g            numeric CHECK (fat_g BETWEEN 0 AND 100),
  saturated_fat_g  numeric CHECK (saturated_fat_g BETWEEN 0 AND 100),
  read_on          date NOT NULL DEFAULT current_date
);
