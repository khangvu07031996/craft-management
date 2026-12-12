-- Add max overtime quantity cap per product
ALTER TABLE work_items
ADD COLUMN IF NOT EXISTS max_overtime_quantity INTEGER;

-- Default: 1/4 of total quantity to produce
UPDATE work_items
SET max_overtime_quantity = FLOOR(COALESCE(total_quantity, 0) / 4.0)
WHERE max_overtime_quantity IS NULL;

ALTER TABLE work_items
ALTER COLUMN max_overtime_quantity SET DEFAULT 0;

UPDATE work_items
SET max_overtime_quantity = 0
WHERE max_overtime_quantity IS NULL;

COMMENT ON COLUMN work_items.max_overtime_quantity IS 'Số lượng sản phẩm được phép làm tăng ca. Mặc định = 1/4 tổng số lượng cần làm';
