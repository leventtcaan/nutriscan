-- Product store (Ö-16). Facts read from a package are kept apart from what our dictionary makes of them:
--   product          identity: one row per barcode
--   product_label    what a source said about the package at one time; append-only
--   label_reading    how the matching pipeline read that text; derived, rebuilt whenever the dictionary changes
--   product_concept  which concepts that reading found (many-to-many)
-- Holds product data only. The user's own label text, conditions and results are never stored (AGENTS.md red line 6).
-- The dictionary and the rules stay in data/*.csv; concept ids are therefore plain text here, without a foreign key.

CREATE TABLE products.product (
  id         bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  barcode    text NOT NULL UNIQUE CHECK (barcode ~ '^[0-9]{8,14}$'),
  name       text CHECK (name <> ''),
  brand      text CHECK (brand <> ''),
  record_version timestamptz NOT NULL                                               -- newest source record accepted; an older one changes nothing
);

CREATE TABLE products.product_category (
  product_id bigint NOT NULL REFERENCES products.product (id) ON DELETE CASCADE,
  category   text   NOT NULL CHECK (category ~ '^[a-z]{2,3}:[^[:space:]]+$'),       -- source taxonomy id, 'en:biscuits'
  PRIMARY KEY (product_id, category)
);

CREATE TABLE products.product_label (
  id               bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  product_id       bigint NOT NULL REFERENCES products.product (id) ON DELETE CASCADE,
  source           text   NOT NULL CHECK (source IN ('off-turkiye')),               -- kaynak_id in data/kaynaklar.csv
  source_version   timestamptz NOT NULL,                                            -- when the source last changed the record
  seen_on          date   NOT NULL,                                                 -- last photo of the package, else the record's creation
  loaded_at        timestamptz NOT NULL DEFAULT now(),
  ingredients_text text   CHECK (ingredients_text ~ '[^[:space:]]'),                -- NULL = not recorded, never ''
  ingredients_lang text   CHECK (ingredients_lang ~ '^[a-z]{2,3}$'),
  package_unit     text   CHECK (package_unit IN ('g', 'ml')),                      -- of the net quantity; NULL = not recorded
  -- Nutrition per 100 g or 100 ml: the source does not say which one.
  energy_kcal      numeric CHECK (energy_kcal BETWEEN 0 AND 900),
  carbohydrate_g   numeric CHECK (carbohydrate_g BETWEEN 0 AND 100),
  sugars_g         numeric CHECK (sugars_g BETWEEN 0 AND 100),
  salt_g           numeric CHECK (salt_g BETWEEN 0 AND 100),
  sodium_g         numeric CHECK (sodium_g BETWEEN 0 AND 40),
  protein_g        numeric CHECK (protein_g BETWEEN 0 AND 100),
  fat_g            numeric CHECK (fat_g BETWEEN 0 AND 100),
  saturated_fat_g  numeric CHECK (saturated_fat_g BETWEEN 0 AND 100),
  content_sha256   text   NOT NULL CHECK (content_sha256 ~ '^[0-9a-f]{64}$'),
  UNIQUE (product_id, source, source_version)                                       -- loading the same export twice adds nothing
);

CREATE FUNCTION products.reject_label_update() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'product_label is append-only: insert a new row instead' USING ERRCODE = 'restrict_violation';
END $$;
CREATE TRIGGER product_label_append_only BEFORE UPDATE ON products.product_label
  FOR EACH ROW EXECUTE FUNCTION products.reject_label_update();

CREATE VIEW products.current_label AS
  SELECT DISTINCT ON (product_id) * FROM products.product_label ORDER BY product_id, source_version DESC, id DESC;

CREATE TABLE products.label_reading (
  label_id       bigint PRIMARY KEY REFERENCES products.product_label (id) ON DELETE CASCADE,
  reader_version text    NOT NULL,                                                  -- hash of dictionary + matching code
  phrase_count   integer NOT NULL CHECK (phrase_count >= 0),
  unread_count   integer NOT NULL CHECK (unread_count BETWEEN 0 AND phrase_count),
  unread_phrases text[]  NOT NULL CHECK (cardinality(unread_phrases) = unread_count)
);

CREATE TABLE products.product_concept (
  label_id   bigint NOT NULL REFERENCES products.label_reading (label_id) ON DELETE CASCADE,
  concept_id text   NOT NULL CHECK (concept_id <> ''),
  relation   text   NOT NULL CHECK (relation IN ('contains', 'may_contain')),
  PRIMARY KEY (label_id, concept_id, relation)
);
