CREATE TABLE menu_categories (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX menu_categories_name_unique ON menu_categories (lower(btrim(name)));

CREATE TABLE menu_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_id bigint NOT NULL REFERENCES menu_categories (id),
    name text NOT NULL CHECK (btrim(name) <> ''),
    price numeric(12, 2) NOT NULL CHECK (price > 0 AND price <> 'NaN'::numeric),
    image_url text,
    status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'sold_out', 'paused'))
);

CREATE UNIQUE INDEX menu_items_name_unique ON menu_items (lower(btrim(name)));
CREATE INDEX menu_items_category_id_idx ON menu_items (category_id);
