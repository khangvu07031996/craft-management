ALTER TABLE shipments
ADD COLUMN IF NOT EXISTS shipped_by_name VARCHAR(255);

UPDATE shipments s
SET shipped_by_name = NULLIF(TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))), '')
FROM users u
WHERE s.created_by = u.id
  AND (s.shipped_by_name IS NULL OR s.shipped_by_name = '');

ALTER TABLE dealer_receipts
ADD COLUMN IF NOT EXISTS received_by_name VARCHAR(255);

UPDATE dealer_receipts r
SET received_by_name = NULLIF(TRIM(CONCAT(COALESCE(u.first_name, ''), ' ', COALESCE(u.last_name, ''))), '')
FROM users u
WHERE r.created_by = u.id
  AND (r.received_by_name IS NULL OR r.received_by_name = '');
