-- Track whether a product was created by admin form or Cua chat
ALTER TABLE work_items
ADD COLUMN IF NOT EXISTS created_source VARCHAR(20) NOT NULL DEFAULT 'admin';

COMMENT ON COLUMN work_items.created_source IS 'Nguồn tạo sản phẩm: admin hoặc cua';
