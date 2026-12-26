import pool from '../config/database';

export class SteelCustomerError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export interface SteelCustomerRow {
  id: string;
  name: string;
  phone?: string;
  note?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface SteelCustomerInput {
  name: string;
  phone?: string;
  note?: string;
  isActive?: boolean;
}

const customerKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

const mapCustomer = (row: any): SteelCustomerRow => ({
  id: row.id,
  name: row.name,
  phone: row.phone || undefined,
  note: row.note || undefined,
  isActive: row.is_active !== false,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

class SteelCustomerModel {
  async list(activeOnly = false): Promise<SteelCustomerRow[]> {
    const result = await pool.query(
      `
        SELECT *
        FROM steel_customers
        ${activeOnly ? 'WHERE is_active = TRUE' : ''}
        ORDER BY name ASC
      `
    );
    return result.rows.map(mapCustomer);
  }

  async getById(id: string): Promise<SteelCustomerRow | null> {
    const result = await pool.query('SELECT * FROM steel_customers WHERE id = $1', [id]);
    return result.rows[0] ? mapCustomer(result.rows[0]) : null;
  }

  async create(input: SteelCustomerInput): Promise<SteelCustomerRow> {
    const name = input.name.trim().replace(/\s+/g, ' ');
    try {
      const result = await pool.query(
        `
          INSERT INTO steel_customers (name, customer_key, phone, note, is_active)
          VALUES ($1, $2, $3, $4, TRUE)
          RETURNING *
        `,
        [name, customerKey(name), input.phone || null, input.note || null]
      );
      return mapCustomer(result.rows[0]);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new SteelCustomerError('Khách này đã có trong danh sách');
      }
      throw error;
    }
  }

  async update(id: string, input: SteelCustomerInput): Promise<SteelCustomerRow> {
    const current = await this.getById(id);
    if (!current) throw new SteelCustomerError('Không tìm thấy khách', 404);

    const name = input.name.trim().replace(/\s+/g, ' ');
    try {
      const result = await pool.query(
        `
          UPDATE steel_customers
          SET name = $2,
              customer_key = $3,
              phone = $4,
              note = $5,
              is_active = $6,
              updated_at = CURRENT_TIMESTAMP
          WHERE id = $1
          RETURNING *
        `,
        [id, name, customerKey(name), input.phone || null, input.note || null, input.isActive !== false]
      );
      return mapCustomer(result.rows[0]);
    } catch (error: any) {
      if (error.code === '23505') {
        throw new SteelCustomerError('Khách này đã có trong danh sách');
      }
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    const current = await this.getById(id);
    if (!current) throw new SteelCustomerError('Không tìm thấy khách', 404);

    const used = await pool.query('SELECT 1 FROM work_items WHERE customer_id = $1 LIMIT 1', [id]);
    if (used.rows.length > 0) {
      throw new SteelCustomerError('Khách đã gắn với sản phẩm. Hãy ngưng dùng thay vì xóa.');
    }

    await pool.query('DELETE FROM steel_customers WHERE id = $1', [id]);
  }
}

export default new SteelCustomerModel();
