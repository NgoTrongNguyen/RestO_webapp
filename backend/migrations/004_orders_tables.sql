-- UC2: bàn ăn, đặt bàn, đơn hàng và chi tiết món.

CREATE TABLE dining_tables (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    seats integer NOT NULL CHECK (seats > 0),
    status text NOT NULL DEFAULT 'available'
        CHECK (status IN ('available', 'occupied', 'reserved', 'needs_cleaning'))
);

CREATE UNIQUE INDEX dining_tables_name_unique ON dining_tables (lower(btrim(name)));

CREATE TABLE reservations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_id bigint NOT NULL REFERENCES dining_tables (id),
    customer_name text NOT NULL CHECK (btrim(customer_name) <> ''),
    phone text NOT NULL CHECK (btrim(phone) <> ''),
    party_size integer NOT NULL CHECK (party_size > 0),
    arrival_time timestamptz NOT NULL,
    status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'seated', 'cancelled')),
    created_by uuid REFERENCES user_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now()
);

-- Mỗi bàn chỉ có tối đa một lượt đặt đang chờ khách.
CREATE UNIQUE INDEX reservations_one_active_per_table ON reservations (table_id) WHERE status = 'active';

CREATE TABLE orders (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    table_id bigint NOT NULL REFERENCES dining_tables (id),
    status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed', 'merged')),
    created_by uuid REFERENCES user_accounts (id),
    created_at timestamptz NOT NULL DEFAULT now(),
    closed_at timestamptz
);

-- Mỗi bàn chỉ có tối đa một đơn đang mở.
CREATE UNIQUE INDEX orders_one_open_per_table ON orders (table_id) WHERE status = 'open';

-- Tên món và đơn giá được chụp lại lúc gọi để đơn cũ không đổi khi menu thay đổi.
CREATE TABLE order_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id bigint NOT NULL REFERENCES orders (id),
    menu_item_id bigint REFERENCES menu_items (id) ON DELETE SET NULL,
    name text NOT NULL,
    unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
    quantity integer NOT NULL CHECK (quantity > 0),
    note text,
    status text NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft', 'waiting', 'preparing', 'ready', 'served', 'cancelled')),
    created_at timestamptz NOT NULL DEFAULT now(),
    sent_at timestamptz,
    served_at timestamptz,
    cancelled_at timestamptz,
    cancelled_by uuid REFERENCES user_accounts (id),
    cancelled_from text CHECK (cancelled_from IN ('waiting', 'preparing', 'ready')),
    cancel_reason text
);

CREATE INDEX order_items_order_id_idx ON order_items (order_id);
CREATE INDEX order_items_active_status_idx ON order_items (status)
    WHERE status IN ('waiting', 'preparing', 'ready');
