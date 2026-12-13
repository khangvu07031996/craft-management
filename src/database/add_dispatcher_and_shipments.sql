-- Add dispatcher role for warehouse shipping staff
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_enum
        WHERE enumlabel = 'dispatcher'
        AND enumtypid = (SELECT oid FROM pg_type WHERE typname = 'user_role')
    ) THEN
        ALTER TYPE user_role ADD VALUE 'dispatcher';
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS shipments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipped_at DATE NOT NULL,
    destination_type VARCHAR(20) NOT NULL CHECK (destination_type IN ('customer', 'dealer')),
    recipient_name VARCHAR(255) NOT NULL,
    recipient_phone VARCHAR(50),
    dealer_key VARCHAR(255),
    note TEXT,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    cancelled_at TIMESTAMP,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT shipments_dealer_key_required CHECK (
        (destination_type = 'dealer' AND dealer_key IS NOT NULL)
        OR (destination_type = 'customer' AND dealer_key IS NULL)
    )
);

CREATE TABLE IF NOT EXISTS shipment_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    shipment_id UUID NOT NULL REFERENCES shipments(id) ON DELETE CASCADE,
    work_item_id UUID NOT NULL REFERENCES work_items(id) ON DELETE RESTRICT,
    quantity DECIMAL(12, 2) NOT NULL CHECK (quantity > 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (shipment_id, work_item_id)
);

CREATE TABLE IF NOT EXISTS dealer_receipts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    received_at DATE NOT NULL,
    dealer_name VARCHAR(255) NOT NULL,
    dealer_key VARCHAR(255) NOT NULL,
    note TEXT,
    created_by UUID NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
    cancelled_at TIMESTAMP,
    cancelled_by UUID REFERENCES users(id) ON DELETE SET NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS dealer_receipt_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    receipt_id UUID NOT NULL REFERENCES dealer_receipts(id) ON DELETE CASCADE,
    work_item_id UUID NOT NULL REFERENCES work_items(id) ON DELETE RESTRICT,
    quantity DECIMAL(12, 2) NOT NULL CHECK (quantity > 0),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (receipt_id, work_item_id)
);

CREATE INDEX IF NOT EXISTS idx_shipments_shipped_at ON shipments(shipped_at DESC);
CREATE INDEX IF NOT EXISTS idx_shipments_destination ON shipments(destination_type);
CREATE INDEX IF NOT EXISTS idx_shipments_dealer_key ON shipments(dealer_key);
CREATE INDEX IF NOT EXISTS idx_shipment_items_work_item ON shipment_items(work_item_id);
CREATE INDEX IF NOT EXISTS idx_dealer_receipts_dealer_key ON dealer_receipts(dealer_key);
CREATE INDEX IF NOT EXISTS idx_dealer_receipt_items_work_item ON dealer_receipt_items(work_item_id);
