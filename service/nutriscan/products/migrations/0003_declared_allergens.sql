-- The source's own "contains" and "may contain" fields, kept apart from the ingredient text because they are another
-- contributor's reading of the package. They can only take a product off the candidate list, never put one on it.
-- NULL = loaded before this step, so not known; '{}' = the source records none. A NULL label is never a candidate.
ALTER TABLE products.product_label
  ADD COLUMN declared_allergens text[],
  ADD COLUMN declared_traces    text[];

-- "SELECT *" in a view is fixed when the view is created, so the view has to be renewed to show the new columns.
CREATE OR REPLACE VIEW products.current_label AS
  SELECT DISTINCT ON (product_id) * FROM products.product_label ORDER BY product_id, source_version DESC, id DESC;
