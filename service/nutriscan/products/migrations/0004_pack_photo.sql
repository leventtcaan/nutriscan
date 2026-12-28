-- What the photos of a package add to its record (Ö-23): the words read from them and a small picture of its front.
-- Kept apart from product_label, which holds what a person typed: a text read by a machine has misread letters. It may
-- only add a warning. Derived from the source's photos, so a new run replaces the row.
CREATE TABLE products.pack_photo (
  product_id       bigint PRIMARY KEY REFERENCES products.product (id) ON DELETE CASCADE,
  ingredients_text text   CHECK (ingredients_text ~ '[^[:space:]]'),                -- NULL = no list was found on the photos
  statements       text[] NOT NULL DEFAULT '{}',                                    -- "Eser miktarda süt içerebilir."
  front_jpeg       bytea  CHECK (octet_length(front_jpeg) BETWEEN 1 AND 60000)      -- NULL = the source marks no front photo
);
