-- UC4 Kho và nguyên liệu: nhà cung cấp, nguyên liệu, hệ số quy đổi đơn vị.

CREATE SEQUENCE IF NOT EXISTS inventory_suppliers_code_seq;
CREATE SEQUENCE IF NOT EXISTS inventory_ingredients_code_seq;
CREATE SEQUENCE IF NOT EXISTS inventory_unit_conversions_code_seq;

CREATE TABLE IF NOT EXISTS inventory_suppliers (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    name text NOT NULL,
    phone text,
    address text,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_suppliers_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_suppliers_code_key UNIQUE (code),
    CONSTRAINT inventory_suppliers_code_check CHECK (btrim(code) <> ''),
    CONSTRAINT inventory_suppliers_name_check CHECK (btrim(name) <> '')
);

CREATE TABLE IF NOT EXISTS inventory_ingredients (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    name text NOT NULL,
    base_unit text NOT NULL,
    min_stock_level numeric(12, 3) NOT NULL DEFAULT 0,
    current_stock numeric(12, 3) NOT NULL DEFAULT 0,
    is_active boolean NOT NULL DEFAULT true,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_ingredients_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_ingredients_code_key UNIQUE (code),
    CONSTRAINT inventory_ingredients_code_check CHECK (btrim(code) <> ''),
    CONSTRAINT inventory_ingredients_name_check CHECK (btrim(name) <> ''),
    CONSTRAINT inventory_ingredients_base_unit_check CHECK (btrim(base_unit) <> ''),
    CONSTRAINT inventory_ingredients_min_stock_level_check
        CHECK (min_stock_level >= 0 AND min_stock_level <> 'NaN'::numeric),
    CONSTRAINT inventory_ingredients_current_stock_check CHECK (current_stock <> 'NaN'::numeric)
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_ingredients_name_unique
    ON inventory_ingredients (lower(btrim(name)));

-- 1 unit = factor × base_unit của nguyên liệu, ví dụ 1 thùng = 10 kg.
CREATE TABLE IF NOT EXISTS inventory_unit_conversions (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    ingredient_id bigint NOT NULL,
    unit text NOT NULL,
    factor numeric(14, 6) NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_unit_conversions_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_unit_conversions_code_key UNIQUE (code),
    CONSTRAINT inventory_unit_conversions_code_check CHECK (btrim(code) <> ''),
    CONSTRAINT inventory_unit_conversions_ingredient_id_fkey
        FOREIGN KEY (ingredient_id) REFERENCES inventory_ingredients (id),
    CONSTRAINT inventory_unit_conversions_unit_check CHECK (btrim(unit) <> ''),
    CONSTRAINT inventory_unit_conversions_factor_check CHECK (factor > 0 AND factor <> 'NaN'::numeric)
);

CREATE UNIQUE INDEX IF NOT EXISTS inventory_unit_conversions_ingredient_unit_unique
    ON inventory_unit_conversions (ingredient_id, lower(btrim(unit)));
