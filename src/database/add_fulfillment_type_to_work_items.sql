-- Product shipping channel: outside customer or internal handmade workshop
ALTER TABLE work_items
ADD COLUMN IF NOT EXISTS fulfillment_type VARCHAR(20);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'work_items_fulfillment_type_check'
  ) THEN
    ALTER TABLE work_items
    ADD CONSTRAINT work_items_fulfillment_type_check
    CHECK (fulfillment_type IS NULL OR fulfillment_type IN ('customer', 'internal'));
  END IF;
END $$;

COMMENT ON COLUMN work_items.fulfillment_type IS 'Loại xuất hàng: customer = khách ngoài, internal = nội bộ';

CREATE INDEX IF NOT EXISTS work_items_fulfillment_type_idx
ON work_items (fulfillment_type);
