import pool from '../config/database';
import { WorkItemResponse, CreateWorkItemDto, UpdateWorkItemDto, WorkItemSizeSpecDto } from '../types/work.types';

class WorkItemModel {
  private defaultMaxOvertimeQuantity(totalQuantity?: number): number {
    return Math.floor((Number(totalQuantity) || 0) / 4);
  }

  private withQuantityStats(
    item: WorkItemResponse,
    quantityMade: number,
    overtimeQuantityMade: number
  ): WorkItemResponse {
    return {
      ...item,
      quantityMade,
      overtimeQuantityMade,
      remainingOvertimeQuantity: Math.max(0, (item.maxOvertimeQuantity || 0) - overtimeQuantityMade),
    };
  }

  private async attachQuantityStats(item: WorkItemResponse, excludeRecordId?: string): Promise<WorkItemResponse> {
    try {
      const workRecordModel = (await import('./workRecord.model')).default;
      const [quantityMade, overtimeQuantityMade] = await Promise.all([
        workRecordModel.getTotalQuantityMadeByWorkItem(item.id, excludeRecordId),
        workRecordModel.getTotalOvertimeQuantityByWorkItem(item.id, excludeRecordId),
      ]);
      return this.withQuantityStats(item, quantityMade, overtimeQuantityMade);
    } catch (error) {
      console.error(`Error fetching quantity stats for work item ${item.id}:`, error);
      return this.withQuantityStats(item, 0, 0);
    }
  }

  private async attachQuantityStatsForItems(items: WorkItemResponse[]): Promise<WorkItemResponse[]> {
    if (items.length === 0) {
      return items;
    }

    try {
      const result = await pool.query(
        `SELECT
           work_item_id,
           COALESCE(SUM(quantity + COALESCE(overtime_quantity, 0)), 0) AS quantity_made,
           COALESCE(SUM(COALESCE(overtime_quantity, 0)), 0) AS overtime_quantity_made
         FROM work_records
         WHERE work_item_id = ANY($1::uuid[])
         GROUP BY work_item_id`,
        [items.map((item) => item.id)]
      );

      const statsById = new Map<string, { quantityMade: number; overtimeQuantityMade: number }>();
      for (const row of result.rows) {
        statsById.set(row.work_item_id, {
          quantityMade: parseFloat(row.quantity_made) || 0,
          overtimeQuantityMade: parseFloat(row.overtime_quantity_made) || 0,
        });
      }

      return items.map((item) => {
        const stats = statsById.get(item.id);
        return this.withQuantityStats(
          item,
          stats?.quantityMade ?? 0,
          stats?.overtimeQuantityMade ?? 0
        );
      });
    } catch (error) {
      console.error('Error fetching quantity stats for work items:', error);
      return items.map((item) => this.withQuantityStats(item, 0, 0));
    }
  }

  private mapToWorkItemResponse(row: any): WorkItemResponse {
    // Format date to avoid timezone issues
    const formatDate = (date: Date | string | null): string | undefined => {
      if (!date) return undefined;
      
      // If it's already a string in YYYY-MM-DD format, return as is
      if (typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)) {
        return date;
      }
      
      // If it's a Date object, format using UTC methods to avoid timezone conversion
      // PostgreSQL DATE type doesn't have time, so we use UTC methods
      const d = typeof date === 'string' ? new Date(date + 'T00:00:00') : date;
      
      // Use UTC date methods to avoid timezone conversion
      const year = d.getUTCFullYear();
      const month = String(d.getUTCMonth() + 1).padStart(2, '0');
      const day = String(d.getUTCDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    return {
      id: row.id,
      name: row.name,
      productCode: row.product_code || undefined,
      size: row.size || undefined,
      shape: row.shape || undefined,
      description: row.description || undefined,
      difficultyLevel: row.difficulty_level,
      pricePerWeld: parseFloat(row.price_per_weld),
      totalQuantity: parseInt(row.total_quantity || 0),
      weldsPerItem: parseInt(row.welds_per_item || 0),
      status: (row.status || 'Tạo mới') as 'Tạo mới' | 'Đang sản xuất' | 'Hoàn thành',
      estimatedDeliveryDate: row.estimated_delivery_date_str || formatDate(row.estimated_delivery_date),
      weight: row.weight_kg !== null && row.weight_kg !== undefined ? parseFloat(row.weight_kg) : undefined,
      createdSource: row.created_source === 'cua' ? 'cua' : 'admin',
      mainEmployeeId: row.main_employee_id || undefined,
      fulfillmentType: row.fulfillment_type === 'customer' || row.fulfillment_type === 'internal'
        ? row.fulfillment_type
        : undefined,
      customerId: row.customer_id || undefined,
      customerName: row.customer_name || undefined,
      maxOvertimeQuantity:
        row.max_overtime_quantity !== null && row.max_overtime_quantity !== undefined
          ? parseInt(row.max_overtime_quantity, 10)
          : this.defaultMaxOvertimeQuantity(parseInt(row.total_quantity || 0, 10)),
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  private async getExistingSizesForSequence(
    year: number,
    month: number,
    sequence: number
  ): Promise<string[]> {
    const sequences = await this.getSequencesInMonth(year, month);
    const found = sequences.find((s) => s.sequence === sequence);
    return found ? found.sizes : [];
  }

  private async getNextSequenceNumber(year: number, month: number): Promise<number> {
    // Query to get max STT in the month (format: YYMM%)
    const query = `
      SELECT product_code 
      FROM work_items 
      WHERE product_code LIKE $1 AND product_code IS NOT NULL
      ORDER BY product_code DESC 
      LIMIT 1
    `;
    
    const prefix = `${year.toString().slice(-2)}${month.toString().padStart(2, '0')}`;
    const pattern = `${prefix}%`;
    const result = await pool.query(query, [pattern]);
    
    if (result.rows.length === 0) {
      return 1; // First product of the month
    }
    
    // Parse: 260105A -> extract sequence number (5)
    // Remove YYMM (4 chars) and last char (size) -> get middle number
    const lastCode = result.rows[0].product_code;
    const withoutPrefix = lastCode.substring(4); // Remove YYMM
    const sequenceStr = withoutPrefix.substring(0, withoutPrefix.length - 1); // Remove size letter
    const lastSeq = parseInt(sequenceStr);
    
    return lastSeq + 1;
  }

  private generateProductCode(year: number, month: number, sequence: number, size: string): string {
    const yy = year.toString().slice(-2);
    const mm = month.toString().padStart(2, '0');
    const seq = sequence.toString().padStart(2, '0');
    return `${yy}${mm}${seq}${size}`;
  }

  private generateName(
    productCode: string,
    description?: string,
    shape?: string,
    mainWorkerLabel?: string
  ): string {
    // Smart concatenation - only include non-empty parts
    const nameParts = ['Mã:', productCode];
    if (description && description.trim()) {
      nameParts.push(description.trim());
    }
    if (shape && shape.trim()) {
      nameParts.push(shape);
    }
    const name = nameParts.join(' ');
    return mainWorkerLabel ? `${name} - ${mainWorkerLabel}` : name;
  }

  /**
   * Họ tên đầy đủ của người làm chính để nối vào tên sản phẩm (Họ = first_name, Tên = last_name).
   * Trả về undefined nếu không có nhân viên.
   */
  async getMainWorkerLabel(employeeId?: string | null): Promise<string | undefined> {
    if (!employeeId) return undefined;
    const result = await pool.query(
      'SELECT first_name, last_name FROM employees WHERE id = $1',
      [employeeId]
    );
    if (result.rows.length === 0) return undefined;
    const lastName = String(result.rows[0].last_name || '').trim();
    const firstName = String(result.rows[0].first_name || '').trim();
    return [firstName, lastName].filter(Boolean).join(' ') || undefined;
  }

  async getSequencesInMonth(year: number, month: number): Promise<Array<{
    sequence: number;
    sizes: string[];
    productCodes: string[];
    description?: string;
    shape?: string;
    fulfillmentType?: 'customer' | 'internal';
    customerId?: string;
  }>> {
    const prefix = `${year.toString().slice(-2)}${month.toString().padStart(2, '0')}`;
    const pattern = `${prefix}%`;
    
    const query = `
      SELECT product_code, size, description, shape, fulfillment_type, customer_id
      FROM work_items
      WHERE product_code LIKE $1 AND product_code IS NOT NULL
      ORDER BY product_code DESC
    `;
    
    const result = await pool.query(query, [pattern]);
    
    // Group by sequence number
    const sequenceMap = new Map<number, { 
      sizes: string[]; 
      productCodes: string[];
      descriptions: Set<string>;
      shapes: Set<string>;
      fulfillmentTypes: Set<'customer' | 'internal'>;
      customerIds: Set<string>;
    }>();
    
    result.rows.forEach(row => {
      const code = row.product_code;
      const withoutPrefix = code.substring(4);
      const seqStr = withoutPrefix.substring(0, withoutPrefix.length - 1);
      const seq = parseInt(seqStr);
      
      if (!sequenceMap.has(seq)) {
        sequenceMap.set(seq, { 
          sizes: [], 
          productCodes: [], 
          descriptions: new Set(), 
          shapes: new Set(),
          fulfillmentTypes: new Set(),
          customerIds: new Set(),
        });
      }
      
      const data = sequenceMap.get(seq)!;
      data.sizes.push(row.size);
      data.productCodes.push(code);
      if (row.description) data.descriptions.add(row.description);
      if (row.shape) data.shapes.add(row.shape);
      if (row.fulfillment_type === 'customer' || row.fulfillment_type === 'internal') {
        data.fulfillmentTypes.add(row.fulfillment_type);
      }
      if (row.customer_id) data.customerIds.add(row.customer_id);
    });
    
    return Array.from(sequenceMap.entries())
      .map(([seq, data]) => ({
        sequence: seq,
        sizes: data.sizes,
        productCodes: data.productCodes,
        description: Array.from(data.descriptions)[0], // First item's description
        shape: Array.from(data.shapes)[0], // First item's shape
        fulfillmentType: data.fulfillmentTypes.size === 1 ? Array.from(data.fulfillmentTypes)[0] : undefined,
        customerId: data.customerIds.size === 1 ? Array.from(data.customerIds)[0] : undefined,
      }))
      .sort((a, b) => b.sequence - a.sequence); // Sort DESC (newest first)
  }

  private workItemSelect = `
    SELECT work_items.*,
           TO_CHAR(work_items.estimated_delivery_date, 'YYYY-MM-DD') as estimated_delivery_date_str,
           steel_customers.name as customer_name
    FROM work_items
    LEFT JOIN steel_customers ON steel_customers.id = work_items.customer_id
  `;

  async getAllWorkItems(difficultyLevel?: string): Promise<WorkItemResponse[]> {
    let query = this.workItemSelect;
    const values: any[] = [];

    if (difficultyLevel) {
      query += ' WHERE work_items.difficulty_level = $1';
      values.push(difficultyLevel);
    }

    query += ' ORDER BY work_items.created_at DESC';

    const result = await pool.query(query, values);
    const workItems = result.rows.map((row) => this.mapToWorkItemResponse(row));
    
    return this.attachQuantityStatsForItems(workItems);
  }

  async getWorkItemById(id: string): Promise<WorkItemResponse | null> {
    const result = await pool.query(`${this.workItemSelect} WHERE work_items.id = $1`, [id]);
    
    if (result.rows.length === 0) {
      return null;
    }

    const workItem = this.mapToWorkItemResponse(result.rows[0]);
    return this.attachQuantityStats(workItem);
  }

  async getWorkItemByProductCode(productCode: string): Promise<WorkItemResponse | null> {
    const result = await pool.query(
      `${this.workItemSelect}
       WHERE UPPER(work_items.product_code) = UPPER($1)
       LIMIT 1`,
      [productCode.trim()]
    );

    if (result.rows.length === 0) {
      return null;
    }

    return this.attachQuantityStats(this.mapToWorkItemResponse(result.rows[0]));
  }

  private resolveSizeSpecs(workItemData: CreateWorkItemDto, sizes: string[]): WorkItemSizeSpecDto[] {
    const specBySize = new Map(
      (workItemData.sizeSpecs || []).map((spec) => [spec.size.toUpperCase(), spec])
    );

    return sizes.map((size) => {
      const spec = specBySize.get(size.toUpperCase());
      const totalQuantity = spec?.totalQuantity ?? workItemData.totalQuantity;
      return {
        size,
        pricePerWeld: spec?.pricePerWeld ?? workItemData.pricePerWeld,
        weldsPerItem: spec?.weldsPerItem ?? workItemData.weldsPerItem,
        totalQuantity,
        maxOvertimeQuantity:
          spec?.maxOvertimeQuantity ??
          workItemData.maxOvertimeQuantity ??
          this.defaultMaxOvertimeQuantity(totalQuantity),
      };
    });
  }

  async createWorkItem(workItemData: CreateWorkItemDto): Promise<WorkItemResponse[]> {
    const { description, shape, sizes, existingSequence, difficultyLevel, estimatedDeliveryDate, weight } = workItemData;
    const createdSource = workItemData.createdSource === 'cua' ? 'cua' : 'admin';
    const fulfillmentType = workItemData.fulfillmentType;
    const customerId = fulfillmentType === 'customer' ? workItemData.customerId || undefined : undefined;
    const mainEmployeeId = workItemData.mainEmployeeId || undefined;
    const mainWorkerLabel = await this.getMainWorkerLabel(mainEmployeeId);

    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    
    let sequence: number;
    let sizesToCreate: string[];

    if (existingSequence) {
      // When adding to existing sequence: filter out sizes that already exist
      sequence = existingSequence;
      const existingSizes = await this.getExistingSizesForSequence(year, month, existingSequence);
      sizesToCreate = sizes.filter((s) => !existingSizes.includes(s));
      if (sizesToCreate.length === 0) {
        throw new Error(`Tất cả cỡ đã chọn (${sizes.join(', ')}) đã tồn tại cho STT ${existingSequence}. Vui lòng chọn cỡ khác.`);
      }
    } else {
      // New sequence: retry with next sequence if duplicate key
      sizesToCreate = sizes;
      sequence = await this.getNextSequenceNumber(year, month);
      const maxRetries = 10;
      for (let attempt = 0; attempt < maxRetries; attempt++) {
        try {
          return await this.insertWorkItemsForSizes(
            year, month, sequence, this.resolveSizeSpecs(workItemData, sizesToCreate),
            description, shape, difficultyLevel, estimatedDeliveryDate, weight, createdSource, fulfillmentType,
            mainEmployeeId, mainWorkerLabel, customerId
          );
        } catch (err: any) {
          if (err.code === '23505' && attempt < maxRetries - 1) {
            // Duplicate key: try next sequence (getNextSequenceNumber returns same value if no new data)
            sequence += 1;
            continue;
          }
          throw err;
        }
      }
      throw new Error('Không thể tạo mã sản phẩm. Vui lòng thử lại.');
    }
    
    return await this.insertWorkItemsForSizes(
      year, month, sequence, this.resolveSizeSpecs(workItemData, sizesToCreate),
      description, shape, difficultyLevel, estimatedDeliveryDate, weight, createdSource, fulfillmentType,
      mainEmployeeId, mainWorkerLabel, customerId
    );
  }

  private async insertWorkItemsForSizes(
    year: number,
    month: number,
    sequence: number,
    sizeSpecs: WorkItemSizeSpecDto[],
    description?: string,
    shape?: string,
    difficultyLevel?: string,
    estimatedDeliveryDate?: string,
    weight?: number,
    createdSource: 'admin' | 'cua' = 'admin',
    fulfillmentType: 'customer' | 'internal' = 'customer',
    mainEmployeeId?: string,
    mainWorkerLabel?: string,
    customerId?: string
  ): Promise<WorkItemResponse[]> {
    const createdItems: WorkItemResponse[] = [];
    for (const spec of sizeSpecs) {
      const size = spec.size;
      const productCode = this.generateProductCode(year, month, sequence, size);
      const name = this.generateName(productCode, description, shape, mainWorkerLabel);
      
      const result = await pool.query(
        `INSERT INTO work_items (name, product_code, size, shape, description, difficulty_level, price_per_weld, total_quantity, welds_per_item, status, estimated_delivery_date, weight_kg, max_overtime_quantity, created_source, fulfillment_type, main_employee_id, customer_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'Tạo mới', $10, $11, $12, $13, $14, $15, $16)
         RETURNING *, TO_CHAR(estimated_delivery_date, 'YYYY-MM-DD') as estimated_delivery_date_str`,
        [
          name, 
          productCode, 
          size, 
          shape || null, 
          description || null, 
          difficultyLevel, 
          spec.pricePerWeld, 
          spec.totalQuantity, 
          spec.weldsPerItem, 
          estimatedDeliveryDate || null, 
          weight !== undefined ? weight : null,
          spec.maxOvertimeQuantity !== undefined ? spec.maxOvertimeQuantity : this.defaultMaxOvertimeQuantity(spec.totalQuantity),
          createdSource,
          fulfillmentType,
          mainEmployeeId || null,
          customerId || null
        ]
      );

      const workItem = await this.getWorkItemById(result.rows[0].id);
      if (workItem) createdItems.push(workItem);
      
      // DO NOT increment sequence - all sizes share same STT
    }
    
    return createdItems;
  }

  async updateWorkItem(id: string, workItemData: UpdateWorkItemDto): Promise<WorkItemResponse | null> {
    const updates: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    // Check if we need to regenerate name (when description or shape changes)
    let needsNameRegeneration = false;
    
    if (workItemData.description !== undefined) {
      updates.push(`description = $${paramCount}`);
      values.push(workItemData.description || null);
      paramCount++;
      needsNameRegeneration = true;
    }

    if (workItemData.shape !== undefined) {
      updates.push(`shape = $${paramCount}`);
      values.push(workItemData.shape || null);
      paramCount++;
      needsNameRegeneration = true;
    }

    // Note: name is NOT directly updatable
    // It will be regenerated after description/shape update

    if (workItemData.difficultyLevel !== undefined) {
      updates.push(`difficulty_level = $${paramCount}`);
      values.push(workItemData.difficultyLevel);
      paramCount++;
    }

    if (workItemData.pricePerWeld !== undefined) {
      updates.push(`price_per_weld = $${paramCount}`);
      values.push(workItemData.pricePerWeld);
      paramCount++;
    }

    if (workItemData.totalQuantity !== undefined) {
      updates.push(`total_quantity = $${paramCount}`);
      values.push(workItemData.totalQuantity);
      paramCount++;
    }

    if (workItemData.weldsPerItem !== undefined) {
      updates.push(`welds_per_item = $${paramCount}`);
      values.push(workItemData.weldsPerItem);
      paramCount++;
    }

    if (workItemData.status !== undefined) {
      updates.push(`status = $${paramCount}`);
      values.push(workItemData.status);
      paramCount++;
    }

    if (workItemData.estimatedDeliveryDate !== undefined) {
      updates.push(`estimated_delivery_date = $${paramCount}`);
      values.push(workItemData.estimatedDeliveryDate || null);
      paramCount++;
    }

    if (workItemData.weight !== undefined) {
      updates.push(`weight_kg = $${paramCount}`);
      values.push(workItemData.weight !== null && workItemData.weight !== undefined ? workItemData.weight : null);
      paramCount++;
    }

    if (workItemData.fulfillmentType !== undefined) {
      updates.push(`fulfillment_type = $${paramCount}`);
      values.push(workItemData.fulfillmentType);
      paramCount++;
    }

    if (workItemData.fulfillmentType === 'internal') {
      updates.push(`customer_id = $${paramCount}`);
      values.push(null);
      paramCount++;
    } else if (workItemData.customerId !== undefined) {
      updates.push(`customer_id = $${paramCount}`);
      values.push(workItemData.customerId || null);
      paramCount++;
    }

    if (workItemData.mainEmployeeId !== undefined) {
      updates.push(`main_employee_id = $${paramCount}`);
      values.push(workItemData.mainEmployeeId || null);
      paramCount++;
      needsNameRegeneration = true;
    }

    if (workItemData.maxOvertimeQuantity !== undefined) {
      const workRecordModel = (await import('./workRecord.model')).default;
      const overtimeQuantityMade = await workRecordModel.getTotalOvertimeQuantityByWorkItem(id);
      if (workItemData.maxOvertimeQuantity < overtimeQuantityMade) {
        throw new Error(
          `Số lượng được tăng ca (${workItemData.maxOvertimeQuantity} SP) không được nhỏ hơn số lượng tăng ca đã làm (${overtimeQuantityMade} SP)`
        );
      }
      updates.push(`max_overtime_quantity = $${paramCount}`);
      values.push(workItemData.maxOvertimeQuantity);
      paramCount++;
    }

    if (updates.length === 0) {
      return this.getWorkItemById(id);
    }

    values.push(id);
    const query = `
      UPDATE work_items 
      SET ${updates.join(', ')} 
      WHERE id = $${paramCount}
      RETURNING *, TO_CHAR(estimated_delivery_date, 'YYYY-MM-DD') as estimated_delivery_date_str
    `;

    const result = await pool.query(query, values);
    
    if (result.rows.length === 0) {
      return null;
    }

    let workItem = this.mapToWorkItemResponse(result.rows[0]);
    
    // Regenerate name if description or shape was updated
    if (needsNameRegeneration && workItem.productCode) {
      const newName = this.generateName(
        workItem.productCode,
        workItem.description,
        workItem.shape,
        await this.getMainWorkerLabel(workItem.mainEmployeeId)
      );
      
      await pool.query(
        'UPDATE work_items SET name = $1 WHERE id = $2',
        [newName, id]
      );
      
      workItem = { ...workItem, name: newName };
    }
    
    // Recalculate work records when price or welds change (only for status 'Tạo mới')
    if (workItemData.pricePerWeld !== undefined || workItemData.weldsPerItem !== undefined) {
      try {
        const workRecordModel = (await import('./workRecord.model')).default;
        await workRecordModel.recalculateWorkRecordsByWorkItem(id);
      } catch (error) {
        console.error('Error recalculating work records by work item:', error);
      }
    }

    try {
      if (workItemData.totalQuantity !== undefined) {
        await this.updateWorkItemStatus(id, workItemData.totalQuantity).catch((error) => {
          console.error('Error updating work item status after totalQuantity change:', error);
        });
        
        const updatedWorkItem = await this.getWorkItemById(id);
        if (updatedWorkItem) {
          return updatedWorkItem;
        }
      }
      
      return (await this.getWorkItemById(id)) || this.attachQuantityStats(workItem);
    } catch (error) {
      console.error(`Error fetching quantity made for work item ${id}:`, error);
      return { ...workItem, quantityMade: 0, overtimeQuantityMade: 0, remainingOvertimeQuantity: workItem.maxOvertimeQuantity || 0 };
    }
  }

  async deleteWorkItem(id: string): Promise<boolean> {
    const result = await pool.query('DELETE FROM work_items WHERE id = $1 RETURNING id', [id]);
    return result.rows.length > 0;
  }

  async updateWorkItemStatus(workItemId: string, totalQuantity?: number): Promise<void> {
    // Get work item to access totalQuantity if not provided
    let workItem: WorkItemResponse | null = null;
    let finalTotalQuantity: number;
    
    if (totalQuantity !== undefined) {
      // Use provided totalQuantity (from update)
      finalTotalQuantity = totalQuantity;
    } else {
      // Get work item to access totalQuantity
      workItem = await this.getWorkItemById(workItemId);
      if (!workItem) {
        return;
      }
      finalTotalQuantity = workItem.totalQuantity;
    }

    // Lazy import to avoid circular dependency
    const workRecordModel = (await import('./workRecord.model')).default;
    
    // Calculate totalQuantityMade using workRecord model
    const totalQuantityMade = await workRecordModel.getTotalQuantityMadeByWorkItem(workItemId);

    // Determine status based on totalQuantityMade vs totalQuantity
    let newStatus: 'Tạo mới' | 'Đang sản xuất' | 'Hoàn thành';
    if (totalQuantityMade >= finalTotalQuantity) {
      newStatus = 'Hoàn thành';
    } else if (totalQuantityMade > 0) {
      newStatus = 'Đang sản xuất';
    } else {
      newStatus = 'Tạo mới';
    }

    // Update status in database
    await pool.query(
      'UPDATE work_items SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [newStatus, workItemId]
    );
  }
}

export default new WorkItemModel();

