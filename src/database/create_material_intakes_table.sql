CREATE TABLE IF NOT EXISTS material_intakes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  material_type TEXT NOT NULL CHECK (material_type IN ('steel', 'gas', 'chemical', 'paint', 'welding_rod')),
  quantity NUMERIC(12, 3) NOT NULL CHECK (quantity > 0),
  unit TEXT NOT NULL,
  unit_price NUMERIC(14, 2) NOT NULL CHECK (unit_price >= 0),
  total_amount NUMERIC(16, 2) NOT NULL CHECK (total_amount >= 0),
  supplier TEXT NOT NULL,
  intake_date DATE NOT NULL,
  note TEXT,
  created_by UUID REFERENCES users(id) ON DELETE SET NULL,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_material_intakes_type ON material_intakes(material_type);
CREATE INDEX IF NOT EXISTS idx_material_intakes_date ON material_intakes(intake_date DESC);
CREATE INDEX IF NOT EXISTS idx_material_intakes_supplier ON material_intakes(supplier);
