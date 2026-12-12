ALTER TABLE media_assets
  ADD COLUMN IF NOT EXISTS material_intake_id UUID REFERENCES material_intakes(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_media_assets_material_intake_id ON media_assets(material_intake_id);
