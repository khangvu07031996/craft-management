import pool from '../config/database';

export interface MediaAsset {
  id: string;
  workItemId?: string;
  employeeId?: string;
  userId?: string;
  materialIntakeId?: string;
  objectKey: string;
  originalName: string;
  mimeType: string;
  sizeBytes: number;
  publicUrl: string;
  createdBy?: string;
  createdAt: Date;
}

const mapRow = (row: any): MediaAsset => ({
  id: row.id,
  workItemId: row.work_item_id || undefined,
  employeeId: row.employee_id || undefined,
  userId: row.user_id || undefined,
  materialIntakeId: row.material_intake_id || undefined,
  objectKey: row.object_key,
  originalName: row.original_name,
  mimeType: row.mime_type,
  sizeBytes: Number(row.size_bytes),
  publicUrl: row.public_url,
  createdBy: row.created_by || undefined,
  createdAt: row.created_at,
});

class MediaModel {
  async create(asset: Omit<MediaAsset, 'id' | 'createdAt'>): Promise<MediaAsset> {
    const result = await pool.query(
      `INSERT INTO media_assets (work_item_id, employee_id, user_id, material_intake_id, object_key, original_name, mime_type, size_bytes, public_url, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING *`,
      [
        asset.workItemId || null,
        asset.employeeId || null,
        asset.userId || null,
        asset.materialIntakeId || null,
        asset.objectKey,
        asset.originalName,
        asset.mimeType,
        asset.sizeBytes,
        asset.publicUrl,
        asset.createdBy || null,
      ]
    );
    return mapRow(result.rows[0]);
  }

  async listByWorkItem(workItemId: string): Promise<MediaAsset[]> {
    const result = await pool.query(
      `SELECT * FROM media_assets WHERE work_item_id = $1 ORDER BY created_at DESC`,
      [workItemId]
    );
    return result.rows.map(mapRow);
  }

  async listCovers(): Promise<Array<{ workItemId: string; publicUrl: string; count: number }>> {
    const result = await pool.query(
      `SELECT DISTINCT ON (work_item_id)
         work_item_id,
         public_url,
         COUNT(*) OVER (PARTITION BY work_item_id)::int AS count
       FROM media_assets
       WHERE work_item_id IS NOT NULL
       ORDER BY work_item_id, created_at DESC`
    );
    return result.rows.map((row) => ({
      workItemId: row.work_item_id,
      publicUrl: row.public_url,
      count: Number(row.count),
    }));
  }

  async getByUserId(userId: string): Promise<MediaAsset | null> {
    const result = await pool.query(
      `SELECT * FROM media_assets WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [userId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async getByEmployeeId(employeeId: string): Promise<MediaAsset | null> {
    const result = await pool.query(
      `SELECT * FROM media_assets WHERE employee_id = $1 ORDER BY created_at DESC LIMIT 1`,
      [employeeId]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async listEmployeeAvatars(): Promise<Array<{ employeeId: string; publicUrl: string; id: string }>> {
    const result = await pool.query(
      `SELECT DISTINCT ON (employee_id) employee_id, public_url, id
       FROM media_assets
       WHERE employee_id IS NOT NULL
       ORDER BY employee_id, created_at DESC`
    );
    return result.rows.map((row) => ({
      employeeId: row.employee_id,
      publicUrl: row.public_url,
      id: row.id,
    }));
  }

  async updateFile(
    id: string,
    asset: Pick<MediaAsset, 'objectKey' | 'originalName' | 'mimeType' | 'sizeBytes' | 'publicUrl'>
  ): Promise<MediaAsset | null> {
    const result = await pool.query(
      `UPDATE media_assets
       SET object_key = $2,
           original_name = $3,
           mime_type = $4,
           size_bytes = $5,
           public_url = $6,
           created_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING *`,
      [id, asset.objectKey, asset.originalName, asset.mimeType, asset.sizeBytes, asset.publicUrl]
    );
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async getById(id: string): Promise<MediaAsset | null> {
    const result = await pool.query('SELECT * FROM media_assets WHERE id = $1', [id]);
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async deleteById(id: string): Promise<MediaAsset | null> {
    const result = await pool.query('DELETE FROM media_assets WHERE id = $1 RETURNING *', [id]);
    return result.rows[0] ? mapRow(result.rows[0]) : null;
  }

  async listByWorkItemForDelete(workItemId: string): Promise<MediaAsset[]> {
    return this.listByWorkItem(workItemId);
  }

  async listByMaterialIntake(materialIntakeId: string): Promise<MediaAsset[]> {
    const result = await pool.query(
      `SELECT * FROM media_assets WHERE material_intake_id = $1 ORDER BY created_at DESC`,
      [materialIntakeId]
    );
    return result.rows.map(mapRow);
  }
}

export default new MediaModel();
