CREATE TABLE IF NOT EXISTS steel_customers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    customer_key VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    note TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS steel_customers_customer_key_unique
ON steel_customers (customer_key);

ALTER TABLE work_items
ADD COLUMN IF NOT EXISTS customer_id UUID REFERENCES steel_customers(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_work_items_customer_id ON work_items (customer_id);

COMMENT ON TABLE steel_customers IS 'Khách ngoài của xưởng sắt, chọn khi tạo sản phẩm khách ngoài';
