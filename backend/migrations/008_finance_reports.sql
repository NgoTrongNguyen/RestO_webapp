-- UC6: lưu lịch sử các lần xem báo cáo tài chính (chỉ giữ tối đa N bản ghi gần nhất ở tầng ứng dụng).

CREATE TABLE IF NOT EXISTS finance_reports (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    viewed_by uuid REFERENCES user_accounts (id) ON DELETE SET NULL,
    start_date date NOT NULL,
    end_date date NOT NULL,
    work_shift text NOT NULL CHECK (work_shift IN ('morning', 'afternoon', 'evening', 'all_day')),
    min_guests integer NOT NULL DEFAULT 0 CHECK (min_guests >= 0),
    max_guests integer CHECK (max_guests IS NULL OR max_guests >= min_guests),
    min_invoice_amount integer NOT NULL DEFAULT 0 CHECK (min_invoice_amount >= 0),
    max_invoice_amount integer CHECK (max_invoice_amount IS NULL OR max_invoice_amount >= min_invoice_amount),
    revenue numeric(14, 2) NOT NULL CHECK (revenue >= 0),
    cost numeric(14, 2) NOT NULL CHECK (cost >= 0),
    profit numeric(14, 2) NOT NULL,
    total_invoices integer NOT NULL CHECK (total_invoices >= 0),
    best_selling_item text,
    data_source text NOT NULL DEFAULT 'sample',
    viewed_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT finance_reports_date_range_check CHECK (start_date <= end_date)
);

CREATE INDEX IF NOT EXISTS finance_reports_viewed_at_idx
    ON finance_reports (viewed_at DESC, id DESC);
