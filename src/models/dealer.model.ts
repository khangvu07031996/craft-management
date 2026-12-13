import pool from '../config/database';
import { normalizeDealerKey } from './shipment.model';

export class DealerError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface DealerRow {
  id: string;
  name: string;
  phone?: string;
  address?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DealerInput {
  name: string;
  phone?: string;
  address?: string;
  isActive?: boolean;
}

const mapDealer = (row: any): DealerRow => ({
  id: row.id,
  name: row.name,
  phone: row.phone || undefined,
  address: row.address || undefined,
  isActive: row.is_active !== false,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

class DealerModel {
  async list(activeOnly = false): Promise<DealerRow[]> {
    const result = await pool.query(
      `
        SELECT *
        FROM dealers
        ${activeOnly ? 'WHERE is_active = TRUE' : ''}
        ORDER BY name ASC
      `
    );
    return result.rows.map(mapDealer);
  }

  async getById(id: string): Promise<DealerRow | null> {
    const result = await pool.query('SELECT * FROM dealers WHERE id = $1', [id]);
    return result.rows[0] ? mapDealer(result.rows[0]) : null;
  }

  async create(input: DealerInput): Promise<DealerRow> {
    const name = input.name.trim().replace(/\s+/g, ' ');
    const dealerKey = normalizeDealerKey(name);
    try {
      const result = await pool.query(
        `
          INSERT INTO dealers (name, dealer_key, phone, address, is_active)
          VALUES ($1, $2, $3, $4, TRUE)
          RETURNING *
        `,
        [name, dealerKey, input.phone || null, input.address || null]
      );
      return mapDealer(result.rows[0]);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new DealerError('Đại lý này đã có trong danh sách');
      }
      throw error;
    }
  }

  async update(id: string, input: DealerInput): Promise<DealerRow> {
    const current = await this.getById(id);
    if (!current) throw new DealerError('Không tìm thấy đại lý', 404);

    const name = input.name.trim().replace(/\s+/g, ' ');
    const dealerKey = normalizeDealerKey(name);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `
          UPDATE dealers
          SET name = $2,
              dealer_key = $3,
              phone = $4,
              address = $5,
              is_active = $6,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *
        `,
        [
          id,
          name,
          dealerKey,
          input.phone || null,
          input.address || null,
          input.isActive !== false,
        ]
      );

      if (dealerKey !== normalizeDealerKey(current.name) || name !== current.name) {
        const oldKey = normalizeDealerKey(current.name);
        await client.query(
          `
            UPDATE shipments
            SET recipient_name = $2,
                dealer_key = $3,
                updated_at = CURRENT_TIMESTAMP
            WHERE dealer_id = $1 OR dealer_key = $4
          `,
          [id, name, dealerKey, oldKey]
        );
        await client.query(
          `
            UPDATE dealer_receipts
            SET dealer_name = $1,
                dealer_key = $2,
                updated_at = CURRENT_TIMESTAMP
            WHERE dealer_key = $3
          `,
          [name, dealerKey, oldKey]
        );
      }

      await client.query('COMMIT');
      return mapDealer(updated.rows[0]);
    } catch (error: any) {
      await client.query('ROLLBACK');
      if (error.code === '23505') {
        throw new DealerError('Đại lý này đã có trong danh sách');
      }
      throw error;
    } finally {
      client.release();
    }
  }

  async remove(id: string): Promise<void> {
    const current = await this.getById(id);
    if (!current) throw new DealerError('Không tìm thấy đại lý', 404);

    const dealerKey = normalizeDealerKey(current.name);
    const used = await pool.query(
      `
        SELECT 1
        FROM shipments
        WHERE dealer_id = $1 OR dealer_key = $2
        UNION
        SELECT 1
        FROM dealer_receipts
        WHERE dealer_key = $2
        LIMIT 1
      `,
      [id, dealerKey]
    );
    if (used.rows.length > 0) {
      throw new DealerError('Đại lý đã có phiếu xuất hoặc nhập về. Hãy ngưng dùng thay vì xóa.');
    }

    await pool.query('DELETE FROM dealers WHERE id = $1', [id]);
  }
}

export default new DealerModel();
