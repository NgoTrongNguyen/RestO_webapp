-- UC5 chưa lưu giá vốn. Giữ NULL cho chi phí và lợi nhuận chưa xác định.
ALTER TABLE finance_reports
    ALTER COLUMN cost DROP NOT NULL,
    ALTER COLUMN profit DROP NOT NULL;

UPDATE finance_reports
SET cost = NULL, profit = NULL
WHERE data_source = 'billing';
