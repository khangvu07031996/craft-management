import pool from '../config/database';

export const STEEL_WORKSHOP_DEPARTMENT = 'Xưởng sắt';

export interface YearSummarySettingsRow {
  department: string;
  isPublished: boolean;
  updatedAt: string;
}

class YearSummarySettingsModel {
  async getByDepartment(department: string): Promise<YearSummarySettingsRow> {
    const existing = await pool.query(
      `SELECT department, is_published, updated_at
       FROM year_summary_settings
       WHERE department = $1`,
      [department]
    );

    if (existing.rows[0]) {
      return this.mapRow(existing.rows[0]);
    }

    const inserted = await pool.query(
      `INSERT INTO year_summary_settings (department, is_published)
       VALUES ($1, FALSE)
       ON CONFLICT (department) DO UPDATE SET department = EXCLUDED.department
       RETURNING department, is_published, updated_at`,
      [department]
    );
    return this.mapRow(inserted.rows[0]);
  }

  async setPublished(department: string, isPublished: boolean): Promise<YearSummarySettingsRow> {
    const result = await pool.query(
      `INSERT INTO year_summary_settings (department, is_published, updated_at)
       VALUES ($1, $2, CURRENT_TIMESTAMP)
       ON CONFLICT (department)
       DO UPDATE SET is_published = EXCLUDED.is_published, updated_at = CURRENT_TIMESTAMP
       RETURNING department, is_published, updated_at`,
      [department, isPublished]
    );
    return this.mapRow(result.rows[0]);
  }

  private mapRow(row: { department: string; is_published: boolean; updated_at: Date | string }): YearSummarySettingsRow {
    return {
      department: row.department,
      isPublished: Boolean(row.is_published),
      updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : String(row.updated_at),
    };
  }
}

export default new YearSummarySettingsModel();
