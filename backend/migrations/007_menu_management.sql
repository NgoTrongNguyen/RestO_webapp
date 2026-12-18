-- UC1: bổ sung mô tả, thời gian cập nhật và quy tắc trùng tên món theo danh mục.

ALTER TABLE menu_categories
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now();

ALTER TABLE menu_items
    ADD COLUMN description text,
    ADD COLUMN created_at timestamptz NOT NULL DEFAULT now(),
    ADD COLUMN updated_at timestamptz NOT NULL DEFAULT now();

-- Đặc tả UC1 yêu cầu tên món không trùng trong cùng một danh mục, không phải trên toàn menu.
DROP INDEX IF EXISTS menu_items_name_unique;
CREATE UNIQUE INDEX menu_items_category_name_unique
    ON menu_items (category_id, lower(btrim(name)));
