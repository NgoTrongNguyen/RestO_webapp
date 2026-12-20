-- UC1: thêm thuộc tính gợi ý món ăn cho thực đơn.

ALTER TABLE menu_items
    ADD COLUMN IF NOT EXISTS is_recommended boolean NOT NULL DEFAULT false;
