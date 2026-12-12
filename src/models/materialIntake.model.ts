import pool from '../config/database';

export const MATERIAL_CATALOG = {
  steel: { label: 'Sắt', unit: 'kg', unitLabel: 'Kg' },
  gas: { label: 'Khí', unit: 'binh', unitLabel: 'Bình' },
  chemical: { label: 'Hóa chất', unit: 'lit', unitLabel: 'Lít' },
  paint: { label: 'Sơn', unit: 'thung', unitLabel: 'Thùng' },
  welding_rod: { label: 'Que hàn', unit: 'cuon', unitLabel: 'Cuộn' },
} as const;

export type MaterialType = keyof typeof MATERIAL_CATALOG;

export const MATERIAL_VARIANTS: Partial<Record<MaterialType, string[]>> = {
  steel: ['Phi 2', 'Phi 3', 'Phi 4', 'Phi 5', 'Phi 6'],
  chemical: ['Axit', 'Kiềm'],
};

export const materialNeedsVariant = (materialType: MaterialType) =>
  Boolean(MATERIAL_VARIANTS[materialType]?.length);

export interface MaterialIntake {
  id: string;
  materialType: MaterialType;
  materialLabel: string;
  variant?: string;
  quantity: number;
  unit: string;
  unitLabel: string;
  unitPrice: number;
  totalAmount: number;
  supplier: string;
  intakeDate: string;
  note?: string;
  createdBy?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
  photoCount: number;
  coverUrl?: string;
}

export interface MaterialIntakeFilters {
  materialType?: string;
  supplier?: string;
  from?: string;
  to?: string;
}

export interface MaterialIntakeInput {
  materialType: MaterialType;
  variant?: string;
  quantity: number;
  unitPrice: number;
  supplier: string;
  intakeDate: string;
  note?: string;
  createdBy?: string;
}

const formatIntakeDate = (value: unknown): string => {
  if (value instanceof Date) {
    const year = value.getFullYear();
    const month = String(value.getMonth() + 1).padStart(2, '0');
    const day = String(value.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }
  return String(value).slice(0, 10);
};

const mapRow = (row: any): MaterialIntake => {
  const materialType = row.material_type as MaterialType;
  const catalog = MATERIAL_CATALOG[materialType];
  const createdByName = [row.created_first_name, row.created_last_name].filter(Boolean).join(' ').trim();
  return {
    id: row.id,
    materialType,
    materialLabel: catalog?.label || materialType,
    variant: row.variant || undefined,
    quantity: Number(row.quantity),
    unit: row.unit,
    unitLabel: catalog?.unitLabel || row.unit,
    unitPrice: Number(row.unit_price),
    totalAmount: Number(row.total_amount),
    supplier: row.supplier,
    intakeDate: formatIntakeDate(row.intake_date),
    note: row.note || undefined,
    createdBy: row.created_by || undefined,
    createdByName: createdByName || undefined,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    photoCount: Number(row.photo_count || 0),
    coverUrl: row.cover_url || undefined,
  };
};

const selectSql = `
  SELECT
    mi.*,
    u.first_name AS created_first_name,
    u.last_name AS created_last_name,
    COALESCE(media.photo_count, 0) AS photo_count,
    media.cover_url
  FROM material_intakes mi
  LEFT JOIN users u ON u.id = mi.created_by
  LEFT JOIN LATERAL (
    SELECT COUNT(*)::int AS photo_count,
           (ARRAY_AGG(public_url ORDER BY created_at DESC))[1] AS cover_url
    FROM media_assets
    WHERE material_intake_id = mi.id
  ) media ON TRUE
`;

class MaterialIntakeModel {
  async list(filters: MaterialIntakeFilters): Promise<MaterialIntake[]> {
    const where: string[] = [];
    const params: unknown[] = [];

    if (filters.materialType) {
      params.push(filters.materialType);
      where.push(`mi.material_type = $${params.length}`);
    }
    if (filters.supplier?.trim()) {
      params.push(`%${filters.supplier.trim()}%`);
      where.push(`mi.supplier ILIKE $${params.length}`);
    }
    if (filters.from) {
      params.push(filters.from);
      where.push(`mi.intake_date >= $${params.length}`);
    }
    if (filters.to) {
      params.push(filters.to);
      where.push(`mi.intake_date <= $${params.length}`);
    }

    const result = await pool.query(
      `${selectSql}
       ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
       ORDER BY mi.intake_date DESC, mi.created_at DESC`,
      params
    );
    return result.rows.map(mapRow);
  }

  async getById(id: string): Promise<MaterialIntake | null> {
    const result = await pool.query(`${selectSql} WHERE mi.id = $1`, [id]);
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async create(input: MaterialIntakeInput): Promise<MaterialIntake> {
    const catalog = MATERIAL_CATALOG[input.materialType];
    const totalAmount = Math.round(input.quantity * input.unitPrice * 100) / 100;
    const result = await pool.query(
      `INSERT INTO material_intakes (
         material_type, variant, quantity, unit, unit_price, total_amount, supplier, intake_date, note, created_by
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        input.materialType,
        input.variant || null,
        input.quantity,
        catalog.unit,
        input.unitPrice,
        totalAmount,
        input.supplier,
        input.intakeDate,
        input.note || null,
        input.createdBy || null,
      ]
    );
    const created = await this.getById(result.rows[0].id);
    if (!created) throw new Error('Không lưu được phiếu nhập');
    return created;
  }

  async update(id: string, input: MaterialIntakeInput): Promise<MaterialIntake | null> {
    const catalog = MATERIAL_CATALOG[input.materialType];
    const totalAmount = Math.round(input.quantity * input.unitPrice * 100) / 100;
    const result = await pool.query(
      `UPDATE material_intakes
       SET material_type = $2,
           variant = $3,
           quantity = $4,
           unit = $5,
           unit_price = $6,
           total_amount = $7,
           supplier = $8,
           intake_date = $9,
           note = $10,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id`,
      [
        id,
        input.materialType,
        input.variant || null,
        input.quantity,
        catalog.unit,
        input.unitPrice,
        totalAmount,
        input.supplier,
        input.intakeDate,
        input.note || null,
      ]
    );
    if (!result.rows[0]) return null;
    return this.getById(id);
  }

  async delete(id: string): Promise<boolean> {
    const result = await pool.query('DELETE FROM material_intakes WHERE id = $1 RETURNING id', [id]);
    return Boolean(result.rows[0]);
  }
}

export default new MaterialIntakeModel();
