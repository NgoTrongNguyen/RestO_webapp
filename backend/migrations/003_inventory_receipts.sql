-- UC4 Kho và nguyên liệu: phiếu nhập, lô hàng, lịch sử kho và nhật ký thao tác.
-- Không xóa dữ liệu nghiệp vụ: phiếu nhập bị hủy giữ nguyên, hệ số quy đổi chuyển sang ngừng dùng.

ALTER TABLE inventory_unit_conversions
    ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE SEQUENCE IF NOT EXISTS inventory_receipts_code_seq;
CREATE SEQUENCE IF NOT EXISTS inventory_batches_code_seq;
CREATE SEQUENCE IF NOT EXISTS inventory_stock_movements_code_seq;
CREATE SEQUENCE IF NOT EXISTS inventory_change_logs_code_seq;

CREATE TABLE IF NOT EXISTS inventory_receipts (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    supplier_id bigint NOT NULL,
    received_at timestamptz NOT NULL DEFAULT now(),
    total_amount numeric(14, 2) NOT NULL,
    status text NOT NULL DEFAULT 'active',
    note text,
    created_by_staff_id bigint,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_receipts_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_receipts_code_key UNIQUE (code),
    CONSTRAINT inventory_receipts_supplier_id_fkey
        FOREIGN KEY (supplier_id) REFERENCES inventory_suppliers (id),
    CONSTRAINT inventory_receipts_total_amount_check
        CHECK (total_amount > 0 AND total_amount <> 'NaN'::numeric),
    CONSTRAINT inventory_receipts_status_check CHECK (status IN ('active', 'cancelled'))
);

CREATE INDEX IF NOT EXISTS inventory_receipts_supplier_id_idx ON inventory_receipts (supplier_id);
CREATE INDEX IF NOT EXISTS inventory_receipts_received_at_idx ON inventory_receipts (received_at);

-- Một dòng phiếu nhập, lưu đúng như người nhập; sửa thì ghi nhật ký trong inventory_change_logs.
CREATE TABLE IF NOT EXISTS inventory_receipt_details (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    receipt_id bigint NOT NULL,
    line_no integer NOT NULL,
    ingredient_id bigint NOT NULL,
    input_unit text NOT NULL,
    input_quantity numeric(12, 3) NOT NULL,
    conversion_factor numeric(14, 6) NOT NULL,
    quantity numeric(12, 3) NOT NULL,
    line_amount numeric(14, 2) NOT NULL,
    manufacture_date date NOT NULL,
    expiry_date date NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_receipt_details_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_receipt_details_code_key UNIQUE (code),
    CONSTRAINT inventory_receipt_details_receipt_line_key UNIQUE (receipt_id, line_no),
    CONSTRAINT inventory_receipt_details_receipt_id_fkey
        FOREIGN KEY (receipt_id) REFERENCES inventory_receipts (id),
    CONSTRAINT inventory_receipt_details_ingredient_id_fkey
        FOREIGN KEY (ingredient_id) REFERENCES inventory_ingredients (id),
    CONSTRAINT inventory_receipt_details_line_no_check CHECK (line_no > 0),
    CONSTRAINT inventory_receipt_details_input_unit_check CHECK (btrim(input_unit) <> ''),
    CONSTRAINT inventory_receipt_details_input_quantity_check
        CHECK (input_quantity > 0 AND input_quantity <> 'NaN'::numeric),
    CONSTRAINT inventory_receipt_details_conversion_factor_check
        CHECK (conversion_factor > 0 AND conversion_factor <> 'NaN'::numeric),
    CONSTRAINT inventory_receipt_details_quantity_check
        CHECK (quantity > 0 AND quantity <> 'NaN'::numeric),
    CONSTRAINT inventory_receipt_details_line_amount_check
        CHECK (line_amount > 0 AND line_amount <> 'NaN'::numeric),
    CONSTRAINT inventory_receipt_details_dates_check CHECK (manufacture_date < expiry_date)
);

CREATE INDEX IF NOT EXISTS inventory_receipt_details_ingredient_id_idx
    ON inventory_receipt_details (ingredient_id);

-- Mỗi dòng phiếu tạo đúng một lô. NSX, HSD và giá tiền đọc từ dòng phiếu.
CREATE TABLE IF NOT EXISTS inventory_batches (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    receipt_detail_id bigint NOT NULL,
    ingredient_id bigint NOT NULL,
    received_at timestamptz NOT NULL,
    initial_quantity numeric(12, 3) NOT NULL,
    remaining_quantity numeric(12, 3) NOT NULL,
    status text NOT NULL DEFAULT 'in_stock',
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_batches_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_batches_code_key UNIQUE (code),
    CONSTRAINT inventory_batches_receipt_detail_id_key UNIQUE (receipt_detail_id),
    CONSTRAINT inventory_batches_receipt_detail_id_fkey
        FOREIGN KEY (receipt_detail_id) REFERENCES inventory_receipt_details (id),
    CONSTRAINT inventory_batches_ingredient_id_fkey
        FOREIGN KEY (ingredient_id) REFERENCES inventory_ingredients (id),
    CONSTRAINT inventory_batches_initial_quantity_check
        CHECK (initial_quantity > 0 AND initial_quantity <> 'NaN'::numeric),
    CONSTRAINT inventory_batches_remaining_quantity_check
        CHECK (remaining_quantity >= 0 AND remaining_quantity <= initial_quantity),
    CONSTRAINT inventory_batches_status_check
        CHECK (status IN ('in_stock', 'depleted', 'disposal_pending', 'disposed', 'cancelled'))
);

-- Thứ tự xuất FIFO: lô nhập trước của cùng nguyên liệu xuất trước.
CREATE INDEX IF NOT EXISTS inventory_batches_fifo_idx
    ON inventory_batches (ingredient_id, received_at, id)
    WHERE status = 'in_stock';

CREATE TABLE IF NOT EXISTS inventory_stock_movements (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    ingredient_id bigint NOT NULL,
    batch_id bigint,
    movement_type text NOT NULL,
    quantity_change numeric(12, 3) NOT NULL,
    reason text,
    source_type text,
    source_ref text,
    staff_id bigint,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_stock_movements_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_stock_movements_code_key UNIQUE (code),
    CONSTRAINT inventory_stock_movements_ingredient_id_fkey
        FOREIGN KEY (ingredient_id) REFERENCES inventory_ingredients (id),
    CONSTRAINT inventory_stock_movements_batch_id_fkey
        FOREIGN KEY (batch_id) REFERENCES inventory_batches (id),
    CONSTRAINT inventory_stock_movements_type_check CHECK (movement_type IN (
        'receipt', 'receipt_edit', 'receipt_cancel', 'fifo_export',
        'disposal', 'manual_export', 'supplier_return', 'audit_adjustment'
    )),
    CONSTRAINT inventory_stock_movements_quantity_change_check
        CHECK (quantity_change <> 0 AND quantity_change <> 'NaN'::numeric)
);

CREATE INDEX IF NOT EXISTS inventory_stock_movements_ingredient_idx
    ON inventory_stock_movements (ingredient_id, occurred_at);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_batch_id_idx
    ON inventory_stock_movements (batch_id);
CREATE INDEX IF NOT EXISTS inventory_stock_movements_source_idx
    ON inventory_stock_movements (source_type, source_ref);

-- Nhật ký mọi thao tác của UC4 (ChangeLog). Chỉ thêm, không sửa.
CREATE TABLE IF NOT EXISTS inventory_change_logs (
    id bigint GENERATED ALWAYS AS IDENTITY,
    code text NOT NULL,
    entity_type text NOT NULL,
    entity_id bigint NOT NULL,
    entity_code text,
    action text NOT NULL,
    changes jsonb NOT NULL DEFAULT '{}'::jsonb,
    reason text,
    staff_id bigint,
    occurred_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT inventory_change_logs_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_change_logs_code_key UNIQUE (code),
    CONSTRAINT inventory_change_logs_entity_type_check CHECK (btrim(entity_type) <> ''),
    CONSTRAINT inventory_change_logs_action_check CHECK (action IN (
        'create', 'update', 'activate', 'deactivate', 'cancel',
        'request_disposal', 'approve_disposal', 'reject_disposal', 'complete_disposal',
        'setting_change', 'purge'
    ))
);

CREATE INDEX IF NOT EXISTS inventory_change_logs_entity_idx
    ON inventory_change_logs (entity_type, entity_id, occurred_at);
CREATE INDEX IF NOT EXISTS inventory_change_logs_occurred_at_idx
    ON inventory_change_logs (occurred_at);
