ALTER TABLE material_intakes
  ADD COLUMN IF NOT EXISTS variant TEXT;

CREATE INDEX IF NOT EXISTS idx_material_intakes_variant ON material_intakes(variant);
