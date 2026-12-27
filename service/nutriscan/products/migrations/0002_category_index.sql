-- GET /v1/alternatives starts from a category. The primary key (product_id, category) is sorted by product, so finding one
-- category meant reading the whole table. Measured before and after: docs/arastirma/urun-verisi.md.
CREATE INDEX product_category_by_category ON products.product_category (category, product_id);
