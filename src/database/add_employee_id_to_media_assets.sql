ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS employee_id UUID REFERENCES employees(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_media_assets_employee_id ON media_assets(employee_id);
