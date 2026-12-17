-- Người làm chính của sản phẩm (hiển thị thêm vào tên sản phẩm)
ALTER TABLE work_items
    ADD COLUMN IF NOT EXISTS main_employee_id UUID REFERENCES employees(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_work_items_main_employee_id ON work_items(main_employee_id);

COMMENT ON COLUMN work_items.main_employee_id IS 'Nhân viên làm chính sản phẩm này; tên nhân viên được nối vào work_items.name';
