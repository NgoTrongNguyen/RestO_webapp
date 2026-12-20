-- UC5: hóa đơn và thanh toán.
-- Mỗi đơn hàng được thanh toán một lần nên có đúng một hóa đơn (order_id UNIQUE).
-- Khi làm tính năng tách hóa đơn, hãy bỏ ràng buộc UNIQUE này trong một migration mới.

CREATE TABLE invoices (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    order_id bigint NOT NULL UNIQUE REFERENCES orders (id),
    -- Chụp lại tên bàn để hóa đơn cũ không đổi khi bàn bị đổi tên.
    table_name text NOT NULL,
    total numeric(12, 2) NOT NULL CHECK (total > 0),
    payment_method text NOT NULL CHECK (payment_method IN ('cash', 'card', 'qr')),
    received_amount numeric(12, 2) NOT NULL CHECK (received_amount >= total),
    change_amount numeric(12, 2) NOT NULL CHECK (change_amount >= 0),
    paid_by uuid REFERENCES user_accounts (id),
    paid_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX invoices_paid_at_idx ON invoices (paid_at DESC);

-- Chụp lại tên món và đơn giá lúc thanh toán, giống order_items.
CREATE TABLE invoice_items (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    invoice_id bigint NOT NULL REFERENCES invoices (id) ON DELETE CASCADE,
    name text NOT NULL,
    unit_price numeric(12, 2) NOT NULL CHECK (unit_price >= 0),
    quantity integer NOT NULL CHECK (quantity > 0)
);

CREATE INDEX invoice_items_invoice_id_idx ON invoice_items (invoice_id);
