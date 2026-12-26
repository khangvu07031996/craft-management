import pool from '../config/database';

export type DestinationType = 'customer' | 'dealer';

export class ShipmentError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface ShipmentItemInput {
  workItemId: string;
  quantity: number;
}

export interface CreateShipmentInput {
  shippedAt: string;
  destinationType: DestinationType;
  recipientName: string;
  recipientPhone?: string;
  dealerId?: string;
  note?: string;
  items: ShipmentItemInput[];
  createdBy: string;
}

export interface CreateDealerReceiptInput {
  receivedAt: string;
  dealerName: string;
  note?: string;
  items: ShipmentItemInput[];
  createdBy: string;
}

export interface UpdateShipmentInput {
  shippedAt: string;
  recipientName?: string;
  recipientPhone?: string;
  note?: string;
  items: ShipmentItemInput[];
}

export interface UpdateDealerReceiptInput {
  receivedAt: string;
  note?: string;
  items: ShipmentItemInput[];
}

export interface ShipmentStockRow {
  id: string;
  name: string;
  productCode?: string;
  size?: string;
  status: string;
  fulfillmentType?: 'customer' | 'internal';
  customerId?: string;
  customerName?: string;
  customerPhone?: string;
  totalQuantity: number;
  quantityMade: number;
  quantityShipped: number;
  quantityRemaining: number;
}

export interface ShipmentItemRow {
  workItemId: string;
  workItemName: string;
  productCode?: string;
  size?: string;
  quantity: number;
}

export interface ShipmentRow {
  id: string;
  shippedAt: string;
  destinationType: DestinationType;
  recipientName: string;
  recipientPhone?: string;
  note?: string;
  createdBy: string;
  createdByName?: string;
  cancelledAt?: string;
  createdAt: string;
  items: ShipmentItemRow[];
}

export interface DealerReceiptRow {
  id: string;
  receivedAt: string;
  dealerName: string;
  note?: string;
  createdBy: string;
  createdByName?: string;
  cancelledAt?: string;
  createdAt: string;
  items: ShipmentItemRow[];
}

export interface DealerBalanceRow {
  dealerKey: string;
  dealerName: string;
  workItemId: string;
  workItemName: string;
  productCode?: string;
  size?: string;
  quantityShipped: number;
  quantityReceived: number;
  quantityOutstanding: number;
}

const toNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const formatDate = (value: Date | string | null | undefined) => {
  if (!value) return undefined;
  if (typeof value === 'string') return value.slice(0, 10);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const normalizeDealerKey = (name: string) =>
  name.trim().replace(/\s+/g, ' ').toLocaleLowerCase('vi-VN');

const itemLabel = (name: string, productCode?: string) =>
  productCode ? `${name} (${productCode})` : name;

const actorName = (firstName?: string, lastName?: string, email?: string) => {
  const fullName = `${firstName || ''} ${lastName || ''}`.trim();
  return fullName || email || undefined;
};

const toIso = (value: unknown) => {
  if (!value) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
};

class ShipmentModel {
  async hasActiveShipment(workItemId: string): Promise<boolean> {
    const result = await pool.query(
      `
        SELECT 1
        FROM shipment_items si
        JOIN shipments s ON s.id = si.shipment_id
        WHERE si.work_item_id = $1
          AND s.cancelled_at IS NULL
        LIMIT 1
      `,
      [workItemId]
    );
    return result.rows.length > 0;
  }

  async listStock(): Promise<ShipmentStockRow[]> {
    const result = await pool.query(`
      SELECT
        wi.id,
        wi.name,
        wi.product_code,
        wi.size,
        wi.status,
        wi.fulfillment_type,
        wi.customer_id,
        sc.name AS customer_name,
        sc.phone AS customer_phone,
        wi.total_quantity,
        COALESCE(made.quantity_made, 0) AS quantity_made,
        COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped
      FROM work_items wi
      LEFT JOIN steel_customers sc ON sc.id = wi.customer_id
      LEFT JOIN (
        SELECT work_item_id, COALESCE(SUM(quantity + COALESCE(overtime_quantity, 0)), 0) AS quantity_made
        FROM work_records
        WHERE work_item_id IS NOT NULL
        GROUP BY work_item_id
      ) made ON made.work_item_id = wi.id
      LEFT JOIN (
        SELECT si.work_item_id, COALESCE(SUM(si.quantity), 0) AS quantity_shipped
        FROM shipment_items si
        JOIN shipments s ON s.id = si.shipment_id
        WHERE s.cancelled_at IS NULL
        GROUP BY si.work_item_id
      ) shipped ON shipped.work_item_id = wi.id
      WHERE (COALESCE(made.quantity_made, 0) > 0 OR COALESCE(shipped.quantity_shipped, 0) > 0)
        AND wi.fulfillment_type IN ('customer', 'internal')
      ORDER BY wi.created_at DESC
    `);

    return result.rows.map((row) => {
      const quantityMade = toNumber(row.quantity_made);
      const quantityShipped = toNumber(row.quantity_shipped);
      return {
        id: row.id,
        name: row.name,
        productCode: row.product_code || undefined,
        size: row.size || undefined,
        status: row.status,
        fulfillmentType: row.fulfillment_type === 'customer' || row.fulfillment_type === 'internal'
          ? row.fulfillment_type
          : undefined,
        customerId: row.customer_id || undefined,
        customerName: row.customer_name || undefined,
        customerPhone: row.customer_phone || undefined,
        totalQuantity: toNumber(row.total_quantity),
        quantityMade,
        quantityShipped,
        quantityRemaining: Math.max(0, quantityMade - quantityShipped),
      };
    });
  }

  async listShipments(filters: { destinationType?: string; from?: string; to?: string }): Promise<ShipmentRow[]> {
    const values: string[] = [];
    const where: string[] = [];
    if (filters.destinationType === 'customer' || filters.destinationType === 'dealer') {
      values.push(filters.destinationType);
      where.push(`s.destination_type = $${values.length}`);
    }
    if (filters.from) {
      values.push(filters.from);
      where.push(`s.shipped_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      where.push(`s.shipped_at <= $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT
          s.*,
          TO_CHAR(s.shipped_at, 'YYYY-MM-DD') AS shipped_at_str,
          u.first_name,
          u.last_name,
          u.email
        FROM shipments s
        LEFT JOIN users u ON u.id = s.created_by
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY s.shipped_at DESC, s.created_at DESC
      `,
      values
    );

    const shipments = result.rows.map((row) => this.mapShipment(row, []));
    if (shipments.length === 0) return shipments;

    const items = await pool.query(
      `
        SELECT
          si.shipment_id,
          si.work_item_id,
          si.quantity,
          wi.name,
          wi.product_code,
          wi.size
        FROM shipment_items si
        JOIN work_items wi ON wi.id = si.work_item_id
        WHERE si.shipment_id = ANY($1::uuid[])
        ORDER BY wi.name
      `,
      [shipments.map((shipment) => shipment.id)]
    );

    const itemsByShipment = new Map<string, ShipmentItemRow[]>();
    for (const row of items.rows) {
      const list = itemsByShipment.get(row.shipment_id) || [];
      list.push({
        workItemId: row.work_item_id,
        workItemName: row.name,
        productCode: row.product_code || undefined,
        size: row.size || undefined,
        quantity: toNumber(row.quantity),
      });
      itemsByShipment.set(row.shipment_id, list);
    }

    return shipments.map((shipment) => ({
      ...shipment,
      items: itemsByShipment.get(shipment.id) || [],
    }));
  }

  async listDealerReceipts(filters: { from?: string; to?: string }): Promise<DealerReceiptRow[]> {
    const values: string[] = [];
    const where: string[] = [];
    if (filters.from) {
      values.push(filters.from);
      where.push(`r.received_at >= $${values.length}`);
    }
    if (filters.to) {
      values.push(filters.to);
      where.push(`r.received_at <= $${values.length}`);
    }

    const result = await pool.query(
      `
        SELECT
          r.*,
          TO_CHAR(r.received_at, 'YYYY-MM-DD') AS received_at_str,
          u.first_name,
          u.last_name,
          u.email
        FROM dealer_receipts r
        LEFT JOIN users u ON u.id = r.created_by
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY r.received_at DESC, r.created_at DESC
      `,
      values
    );

    const receipts = result.rows.map((row) => this.mapReceipt(row, []));
    if (receipts.length === 0) return receipts;

    const items = await pool.query(
      `
        SELECT
          ri.receipt_id,
          ri.work_item_id,
          ri.quantity,
          wi.name,
          wi.product_code,
          wi.size
        FROM dealer_receipt_items ri
        JOIN work_items wi ON wi.id = ri.work_item_id
        WHERE ri.receipt_id = ANY($1::uuid[])
        ORDER BY wi.name
      `,
      [receipts.map((receipt) => receipt.id)]
    );

    const itemsByReceipt = new Map<string, ShipmentItemRow[]>();
    for (const row of items.rows) {
      const list = itemsByReceipt.get(row.receipt_id) || [];
      list.push({
        workItemId: row.work_item_id,
        workItemName: row.name,
        productCode: row.product_code || undefined,
        size: row.size || undefined,
        quantity: toNumber(row.quantity),
      });
      itemsByReceipt.set(row.receipt_id, list);
    }

    return receipts.map((receipt) => ({
      ...receipt,
      items: itemsByReceipt.get(receipt.id) || [],
    }));
  }

  async listDealerBalances(): Promise<DealerBalanceRow[]> {
    const result = await pool.query(`
      WITH shipped AS (
        SELECT
          s.dealer_key,
          MIN(s.recipient_name) AS dealer_name,
          si.work_item_id,
          SUM(si.quantity) AS quantity_shipped
        FROM shipments s
        JOIN shipment_items si ON si.shipment_id = s.id
        WHERE s.destination_type = 'dealer'
          AND s.cancelled_at IS NULL
          AND s.dealer_key IS NOT NULL
        GROUP BY s.dealer_key, si.work_item_id
      ),
      received AS (
        SELECT
          r.dealer_key,
          MIN(r.dealer_name) AS dealer_name,
          ri.work_item_id,
          SUM(ri.quantity) AS quantity_received
        FROM dealer_receipts r
        JOIN dealer_receipt_items ri ON ri.receipt_id = r.id
        WHERE r.cancelled_at IS NULL
        GROUP BY r.dealer_key, ri.work_item_id
      )
      SELECT
        COALESCE(shipped.dealer_key, received.dealer_key) AS dealer_key,
        COALESCE(shipped.dealer_name, received.dealer_name) AS dealer_name,
        COALESCE(shipped.work_item_id, received.work_item_id) AS work_item_id,
        wi.name,
        wi.product_code,
        wi.size,
        COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped,
        COALESCE(received.quantity_received, 0) AS quantity_received
      FROM shipped
      FULL OUTER JOIN received
        ON received.dealer_key = shipped.dealer_key
       AND received.work_item_id = shipped.work_item_id
      JOIN work_items wi ON wi.id = COALESCE(shipped.work_item_id, received.work_item_id)
      ORDER BY dealer_name, wi.name
    `);

    return result.rows.map((row) => {
      const quantityShipped = toNumber(row.quantity_shipped);
      const quantityReceived = toNumber(row.quantity_received);
      return {
        dealerKey: row.dealer_key,
        dealerName: row.dealer_name,
        workItemId: row.work_item_id,
        workItemName: row.name,
        productCode: row.product_code || undefined,
        size: row.size || undefined,
        quantityShipped,
        quantityReceived,
        quantityOutstanding: Math.max(0, quantityShipped - quantityReceived),
      };
    });
  }

  async createShipment(input: CreateShipmentInput): Promise<ShipmentRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const workItemIds = input.items.map((item) => item.workItemId);
      await client.query('SELECT id FROM work_items WHERE id = ANY($1::uuid[]) FOR UPDATE', [workItemIds]);

      const stock = await client.query(
        `
          SELECT
            wi.id,
            wi.name,
            wi.product_code,
            wi.fulfillment_type,
            wi.customer_id,
            sc.name AS customer_name,
            sc.phone AS customer_phone,
            COALESCE(made.quantity_made, 0) AS quantity_made,
            COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped
          FROM work_items wi
          LEFT JOIN steel_customers sc ON sc.id = wi.customer_id
          LEFT JOIN (
            SELECT work_item_id, COALESCE(SUM(quantity + COALESCE(overtime_quantity, 0)), 0) AS quantity_made
            FROM work_records
            WHERE work_item_id = ANY($1::uuid[])
            GROUP BY work_item_id
          ) made ON made.work_item_id = wi.id
          LEFT JOIN (
            SELECT si.work_item_id, COALESCE(SUM(si.quantity), 0) AS quantity_shipped
            FROM shipment_items si
            JOIN shipments s ON s.id = si.shipment_id
            WHERE s.cancelled_at IS NULL
              AND si.work_item_id = ANY($1::uuid[])
            GROUP BY si.work_item_id
          ) shipped ON shipped.work_item_id = wi.id
          WHERE wi.id = ANY($1::uuid[])
        `,
        [workItemIds]
      );

      let recipientName = input.recipientName;
      let recipientPhone = input.recipientPhone;
      let dealerId: string | null = null;
      if (input.destinationType === 'dealer') {
        if (!input.dealerId) {
          throw new ShipmentError('Chọn đại lý đã cấu hình');
        }
        const dealer = await client.query(
          'SELECT id, name, phone, is_active FROM dealers WHERE id = $1',
          [input.dealerId]
        );
        if (!dealer.rows[0]) {
          throw new ShipmentError('Không tìm thấy đại lý');
        }
        if (dealer.rows[0].is_active === false) {
          throw new ShipmentError('Đại lý này đang ngưng dùng');
        }
        dealerId = dealer.rows[0].id;
        recipientName = dealer.rows[0].name;
        recipientPhone = dealer.rows[0].phone || undefined;
      }

      const stockById = new Map(stock.rows.map((row) => [row.id, row]));
      for (const item of input.items) {
        const row = stockById.get(item.workItemId);
        if (!row) {
          throw new ShipmentError('Không tìm thấy sản phẩm');
        }
        const expectedType = input.destinationType === 'dealer' ? 'internal' : 'customer';
        if (row.fulfillment_type !== expectedType) {
          throw new ShipmentError(
            row.fulfillment_type
              ? `${itemLabel(row.name, row.product_code)} không thuộc hướng xuất này`
              : `${itemLabel(row.name, row.product_code)} chưa phân loại khách ngoài hoặc nội bộ`
          );
        }
        const remaining = toNumber(row.quantity_made) - toNumber(row.quantity_shipped);
        if (item.quantity > remaining + 0.0001) {
          throw new ShipmentError(
            `Số lượng xuất của ${itemLabel(row.name, row.product_code)} đang vượt quá số còn lại (${remaining} SP)`
          );
        }
      }

      if (input.destinationType === 'customer') {
        const resolved = this.customerRecipientFrom(stock.rows, recipientName, recipientPhone);
        recipientName = resolved.name;
        recipientPhone = resolved.phone;
      }

      const actor = await client.query(
        'SELECT first_name, last_name, email FROM users WHERE id = $1',
        [input.createdBy]
      );
      const shippedByName = actorName(actor.rows[0]?.first_name, actor.rows[0]?.last_name, actor.rows[0]?.email);
      if (!shippedByName) {
        throw new ShipmentError('Không xác định được người xuất');
      }

      const dealerKey = input.destinationType === 'dealer' ? normalizeDealerKey(recipientName) : null;
      const inserted = await client.query(
        `
          INSERT INTO shipments (
            shipped_at, destination_type, recipient_name, recipient_phone, dealer_key, dealer_id, note, created_by, shipped_by_name
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
          RETURNING id
        `,
        [
          input.shippedAt,
          input.destinationType,
          recipientName,
          recipientPhone || null,
          dealerKey,
          dealerId,
          input.note || null,
          input.createdBy,
          shippedByName,
        ]
      );

      const shipmentId = inserted.rows[0].id;
      for (const item of input.items) {
        await client.query(
          `INSERT INTO shipment_items (shipment_id, work_item_id, quantity) VALUES ($1, $2, $3)`,
          [shipmentId, item.workItemId, item.quantity]
        );
      }

      await client.query('COMMIT');
      const shipments = await this.listShipments({});
      const created = shipments.find((shipment) => shipment.id === shipmentId);
      if (!created) throw new ShipmentError('Không lưu được phiếu xuất', 500);
      return created;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async createDealerReceipt(input: CreateDealerReceiptInput): Promise<DealerReceiptRow> {
    const dealerKey = normalizeDealerKey(input.dealerName);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [dealerKey]);

      const balances = await client.query(
        `
          WITH shipped AS (
            SELECT si.work_item_id, SUM(si.quantity) AS quantity_shipped
            FROM shipments s
            JOIN shipment_items si ON si.shipment_id = s.id
            WHERE s.destination_type = 'dealer'
              AND s.cancelled_at IS NULL
              AND s.dealer_key = $1
            GROUP BY si.work_item_id
          ),
          received AS (
            SELECT ri.work_item_id, SUM(ri.quantity) AS quantity_received
            FROM dealer_receipts r
            JOIN dealer_receipt_items ri ON ri.receipt_id = r.id
            WHERE r.cancelled_at IS NULL
              AND r.dealer_key = $1
            GROUP BY ri.work_item_id
          )
          SELECT
            wi.id,
            wi.name,
            wi.product_code,
            COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped,
            COALESCE(received.quantity_received, 0) AS quantity_received
          FROM work_items wi
          LEFT JOIN shipped ON shipped.work_item_id = wi.id
          LEFT JOIN received ON received.work_item_id = wi.id
          WHERE wi.id = ANY($2::uuid[])
        `,
        [dealerKey, input.items.map((item) => item.workItemId)]
      );

      const balanceById = new Map(balances.rows.map((row) => [row.id, row]));
      for (const item of input.items) {
        const row = balanceById.get(item.workItemId);
        if (!row) throw new ShipmentError('Không tìm thấy sản phẩm');
        const outstanding = toNumber(row.quantity_shipped) - toNumber(row.quantity_received);
        if (item.quantity > outstanding + 0.0001) {
          throw new ShipmentError(
            `Số lượng nhập về của ${itemLabel(row.name, row.product_code)} đang vượt quá số khung đã xuất cho đại lý (${Math.max(0, outstanding)} SP)`
          );
        }
      }

      const actor = await client.query(
        'SELECT first_name, last_name, email FROM users WHERE id = $1',
        [input.createdBy]
      );
      const receivedByName = actorName(actor.rows[0]?.first_name, actor.rows[0]?.last_name, actor.rows[0]?.email);
      if (!receivedByName) {
        throw new ShipmentError('Không xác định được người nhập');
      }

      const inserted = await client.query(
        `
          INSERT INTO dealer_receipts (received_at, dealer_name, dealer_key, note, created_by, received_by_name)
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id
        `,
        [
          input.receivedAt,
          input.dealerName.trim().replace(/\s+/g, ' '),
          dealerKey,
          input.note || null,
          input.createdBy,
          receivedByName,
        ]
      );

      const receiptId = inserted.rows[0].id;
      for (const item of input.items) {
        await client.query(
          `INSERT INTO dealer_receipt_items (receipt_id, work_item_id, quantity) VALUES ($1, $2, $3)`,
          [receiptId, item.workItemId, item.quantity]
        );
      }

      await client.query('COMMIT');
      const receipts = await this.listDealerReceipts({});
      const created = receipts.find((receipt) => receipt.id === receiptId);
      if (!created) throw new ShipmentError('Không lưu được phiếu nhập', 500);
      return created;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateShipment(id: string, input: UpdateShipmentInput): Promise<ShipmentRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM shipments WHERE id = $1 FOR UPDATE', [id]);
      const shipment = existing.rows[0];
      if (!shipment) throw new ShipmentError('Không tìm thấy phiếu xuất', 404);
      if (shipment.cancelled_at) throw new ShipmentError('Phiếu xuất đã hủy, không sửa được');

      if (shipment.destination_type === 'dealer' && shipment.dealer_key) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [shipment.dealer_key]);
        const received = await client.query(
          `SELECT 1 FROM dealer_receipts WHERE dealer_key = $1 AND cancelled_at IS NULL LIMIT 1`,
          [shipment.dealer_key]
        );
        if (received.rows.length > 0) {
          throw new ShipmentError('Đại lý đã nhập hàng về, không sửa được phiếu xuất');
        }
      }

      const currentItems = await client.query(
        'SELECT work_item_id, quantity FROM shipment_items WHERE shipment_id = $1',
        [id]
      );
      const currentQty = new Map<string, number>(
        currentItems.rows.map((row) => [row.work_item_id, toNumber(row.quantity)])
      );
      const workItemIds = Array.from(new Set([
        ...input.items.map((item) => item.workItemId),
        ...currentItems.rows.map((row) => row.work_item_id),
      ]));
      await client.query('SELECT id FROM work_items WHERE id = ANY($1::uuid[]) FOR UPDATE', [workItemIds]);

      const stock = await client.query(
        `
          SELECT
            wi.id,
            wi.name,
            wi.product_code,
            wi.fulfillment_type,
            wi.customer_id,
            sc.name AS customer_name,
            sc.phone AS customer_phone,
            COALESCE(made.quantity_made, 0) AS quantity_made,
            COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped
          FROM work_items wi
          LEFT JOIN steel_customers sc ON sc.id = wi.customer_id
          LEFT JOIN (
            SELECT work_item_id, COALESCE(SUM(quantity + COALESCE(overtime_quantity, 0)), 0) AS quantity_made
            FROM work_records
            WHERE work_item_id = ANY($1::uuid[])
            GROUP BY work_item_id
          ) made ON made.work_item_id = wi.id
          LEFT JOIN (
            SELECT si.work_item_id, COALESCE(SUM(si.quantity), 0) AS quantity_shipped
            FROM shipment_items si
            JOIN shipments s ON s.id = si.shipment_id
            WHERE s.cancelled_at IS NULL
              AND si.work_item_id = ANY($1::uuid[])
            GROUP BY si.work_item_id
          ) shipped ON shipped.work_item_id = wi.id
          WHERE wi.id = ANY($1::uuid[])
        `,
        [workItemIds]
      );

      const stockById = new Map(stock.rows.map((row) => [row.id, row]));
      for (const item of input.items) {
        const row = stockById.get(item.workItemId);
        if (!row) throw new ShipmentError('Không tìm thấy sản phẩm');
        const expectedType = shipment.destination_type === 'dealer' ? 'internal' : 'customer';
        if (row.fulfillment_type !== expectedType) {
          throw new ShipmentError(
            row.fulfillment_type
              ? `${itemLabel(row.name, row.product_code)} không thuộc hướng xuất này`
              : `${itemLabel(row.name, row.product_code)} chưa phân loại khách ngoài hoặc nội bộ`
          );
        }
        const remaining = toNumber(row.quantity_made) - toNumber(row.quantity_shipped) + (currentQty.get(item.workItemId) || 0);
        if (item.quantity > remaining + 0.0001) {
          throw new ShipmentError(
            `Số lượng xuất của ${itemLabel(row.name, row.product_code)} đang vượt quá số còn lại (${remaining} SP)`
          );
        }
      }

      if (shipment.destination_type === 'dealer' && shipment.dealer_key) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [shipment.dealer_key]);
        const balances = await this.dealerBalancesFor(client, shipment.dealer_key);
        const nextQty = new Map(input.items.map((item) => [item.workItemId, item.quantity]));
        for (const workItemId of workItemIds) {
          const balance = balances.get(workItemId);
          const nextShipped =
            (balance?.quantityShipped || 0) - (currentQty.get(workItemId) || 0) + (nextQty.get(workItemId) || 0);
          const received = balance?.quantityReceived || 0;
          if (received > nextShipped + 0.0001) {
            const row = stockById.get(workItemId);
            throw new ShipmentError(
              `Không sửa được phiếu xuất vì ${itemLabel(row?.name || 'sản phẩm', row?.product_code)} đã nhập về nhiều hơn số khung còn lại`
            );
          }
        }
      }

      let recipientName = shipment.recipient_name;
      let recipientPhone = shipment.recipient_phone;
      if (shipment.destination_type === 'customer') {
        const resolved = this.customerRecipientFrom(
          stock.rows.filter((row) => input.items.some((item) => item.workItemId === row.id)),
          (input.recipientName || '').trim().replace(/\s+/g, ' '),
          input.recipientPhone || undefined
        );
        recipientName = resolved.name;
        recipientPhone = resolved.phone || null;
      }

      await client.query(
        `
          UPDATE shipments
          SET shipped_at = $2,
              recipient_name = $3,
              recipient_phone = $4,
              note = $5,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
        `,
        [id, input.shippedAt, recipientName, recipientPhone, input.note || null]
      );
      await client.query('DELETE FROM shipment_items WHERE shipment_id = $1', [id]);
      for (const item of input.items) {
        await client.query(
          `INSERT INTO shipment_items (shipment_id, work_item_id, quantity) VALUES ($1, $2, $3)`,
          [id, item.workItemId, item.quantity]
        );
      }

      await client.query('COMMIT');
      const shipments = await this.listShipments({});
      const updated = shipments.find((row) => row.id === id);
      if (!updated) throw new ShipmentError('Không lưu được phiếu xuất', 500);
      return updated;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async updateDealerReceipt(id: string, _input: UpdateDealerReceiptInput): Promise<DealerReceiptRow> {
    const existing = await pool.query('SELECT id, cancelled_at FROM dealer_receipts WHERE id = $1', [id]);
    if (!existing.rows[0]) throw new ShipmentError('Không tìm thấy phiếu nhập', 404);
    if (existing.rows[0].cancelled_at) throw new ShipmentError('Phiếu nhập đã hủy, không sửa được');
    throw new ShipmentError('Đại lý đã nhập hàng về, không sửa được phiếu nhập');
  }

  async cancelShipment(id: string, userId: string): Promise<ShipmentRow> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const existing = await client.query('SELECT * FROM shipments WHERE id = $1 FOR UPDATE', [id]);
      const shipment = existing.rows[0];
      if (!shipment) throw new ShipmentError('Không tìm thấy phiếu xuất', 404);
      if (shipment.cancelled_at) throw new ShipmentError('Phiếu xuất đã được hủy');

      if (shipment.destination_type === 'dealer' && shipment.dealer_key) {
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [shipment.dealer_key]);
        const items = await client.query(
          'SELECT work_item_id, quantity FROM shipment_items WHERE shipment_id = $1',
          [id]
        );
        const balances = await this.dealerBalancesFor(client, shipment.dealer_key);
        for (const item of items.rows) {
          const balance = balances.get(item.work_item_id);
          const nextShipped = (balance?.quantityShipped || 0) - toNumber(item.quantity);
          const received = balance?.quantityReceived || 0;
          if (received > nextShipped + 0.0001) {
            throw new ShipmentError(
              'Đại lý đã nhập hàng về. Không hủy được phiếu xuất vì số nhập về sẽ lớn hơn số khung còn lại'
            );
          }
        }
      }

      await client.query(
        `UPDATE shipments SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
        [id, userId]
      );
      await client.query('COMMIT');
      const shipments = await this.listShipments({});
      const cancelled = shipments.find((row) => row.id === id);
      if (!cancelled) throw new ShipmentError('Không tìm thấy phiếu xuất', 404);
      return cancelled;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  async cancelDealerReceipt(id: string, userId: string): Promise<DealerReceiptRow> {
    const existing = await pool.query('SELECT id, cancelled_at FROM dealer_receipts WHERE id = $1', [id]);
    if (!existing.rows[0]) throw new ShipmentError('Không tìm thấy phiếu nhập', 404);
    if (existing.rows[0].cancelled_at) throw new ShipmentError('Phiếu nhập đã được hủy');

    await pool.query(
      `UPDATE dealer_receipts SET cancelled_at = CURRENT_TIMESTAMP, cancelled_by = $2, updated_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [id, userId]
    );
    const receipts = await this.listDealerReceipts({});
    const cancelled = receipts.find((row) => row.id === id);
    if (!cancelled) throw new ShipmentError('Không tìm thấy phiếu nhập', 404);
    return cancelled;
  }

  async getShippedQuantity(workItemId: string): Promise<number> {
    const result = await pool.query(
      `
        SELECT COALESCE(SUM(si.quantity), 0) AS quantity_shipped
        FROM shipment_items si
        JOIN shipments s ON s.id = si.shipment_id
        WHERE si.work_item_id = $1
          AND s.cancelled_at IS NULL
      `,
      [workItemId]
    );
    return toNumber(result.rows[0]?.quantity_shipped);
  }

  async workItemHasShippingHistory(workItemId: string): Promise<boolean> {
    const result = await pool.query(
      `
        SELECT 1 FROM shipment_items WHERE work_item_id = $1
        UNION
        SELECT 1 FROM dealer_receipt_items WHERE work_item_id = $1
        LIMIT 1
      `,
      [workItemId]
    );
    return result.rows.length > 0;
  }

  async assertMadeCoversShipped(workItemId: string, nextMade: number): Promise<void> {
    const shipped = await this.getShippedQuantity(workItemId);
    if (nextMade + 0.0001 < shipped) {
      throw new Error(
        `Số lượng đã làm không được nhỏ hơn số đã xuất (${shipped} SP)`
      );
    }
  }

  private customerRecipientFrom(
    rows: Array<{ customer_id?: string | null; customer_name?: string | null; customer_phone?: string | null }>,
    fallbackName?: string,
    fallbackPhone?: string
  ): { name: string; phone?: string } {
    const customerIds = Array.from(new Set(rows.map((row) => row.customer_id).filter(Boolean)));
    if (customerIds.length > 1) {
      throw new ShipmentError('Các mã trong phiếu phải cùng một khách');
    }
    if (customerIds.length === 1) {
      const row = rows.find((item) => item.customer_id === customerIds[0]);
      const name = (row?.customer_name || '').trim();
      if (!name) throw new ShipmentError('Khách của sản phẩm không còn trong danh sách');
      return { name, phone: row?.customer_phone || undefined };
    }
    const name = (fallbackName || '').trim().replace(/\s+/g, ' ');
    if (!name) throw new ShipmentError('Sản phẩm chưa chọn khách. Chọn khách trên sản phẩm trước khi xuất.');
    return { name, phone: fallbackPhone || undefined };
  }

  private async dealerBalancesFor(client: { query: typeof pool.query }, dealerKey: string) {
    const result = await client.query(
      `
        WITH shipped AS (
          SELECT si.work_item_id, SUM(si.quantity) AS quantity_shipped
          FROM shipments s
          JOIN shipment_items si ON si.shipment_id = s.id
          WHERE s.destination_type = 'dealer'
            AND s.cancelled_at IS NULL
            AND s.dealer_key = $1
          GROUP BY si.work_item_id
        ),
        received AS (
          SELECT ri.work_item_id, SUM(ri.quantity) AS quantity_received
          FROM dealer_receipts r
          JOIN dealer_receipt_items ri ON ri.receipt_id = r.id
          WHERE r.cancelled_at IS NULL
            AND r.dealer_key = $1
          GROUP BY ri.work_item_id
        )
        SELECT
          COALESCE(shipped.work_item_id, received.work_item_id) AS work_item_id,
          COALESCE(shipped.quantity_shipped, 0) AS quantity_shipped,
          COALESCE(received.quantity_received, 0) AS quantity_received
        FROM shipped
        FULL OUTER JOIN received ON received.work_item_id = shipped.work_item_id
      `,
      [dealerKey]
    );

    return new Map(
      result.rows.map((row) => [
        row.work_item_id,
        {
          quantityShipped: toNumber(row.quantity_shipped),
          quantityReceived: toNumber(row.quantity_received),
        },
      ])
    );
  }

  private mapShipment(row: any, items: ShipmentItemRow[]): ShipmentRow {
    return {
      id: row.id,
      shippedAt: row.shipped_at_str || formatDate(row.shipped_at) || '',
      destinationType: row.destination_type,
      recipientName: row.recipient_name,
      recipientPhone: row.recipient_phone || undefined,
      note: row.note || undefined,
      createdBy: row.created_by,
      createdByName: row.shipped_by_name || actorName(row.first_name, row.last_name, row.email),
      cancelledAt: toIso(row.cancelled_at),
      createdAt: toIso(row.created_at) || '',
      items,
    };
  }

  private mapReceipt(row: any, items: ShipmentItemRow[]): DealerReceiptRow {
    return {
      id: row.id,
      receivedAt: row.received_at_str || formatDate(row.received_at) || '',
      dealerName: row.dealer_name,
      note: row.note || undefined,
      createdBy: row.created_by,
      createdByName: row.received_by_name || actorName(row.first_name, row.last_name, row.email),
      cancelledAt: toIso(row.cancelled_at),
      createdAt: toIso(row.created_at) || '',
      items,
    };
  }
}

export default new ShipmentModel();
