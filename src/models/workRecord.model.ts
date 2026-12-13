import pool from '../config/database';
import { WorkRecordResponse, CreateWorkRecordDto, UpdateWorkRecordDto, EmployeeProductAggregation } from '../types/work.types';
import workTypeModel from './workType.model';
import workItemModel from './workItem.model';
import overtimeConfigModel from './overtimeConfig.model';

class WorkRecordModel {
  private mapToWorkRecordResponse(row: any): WorkRecordResponse {
    return {
      id: row.id,
      employeeId: row.employee_id,
      employee: row.employee_first_name ? {
        id: row.employee_id,
        firstName: row.employee_first_name,
        lastName: row.employee_last_name,
        employeeId: row.employee_employee_id,
      } : undefined,
      workDate: row.work_date,
      workTypeId: row.work_type_id,
      workType: row.work_type_name ? {
        id: row.work_type_id,
        name: row.work_type_name,
        calculationType: row.work_type_calculation_type,
      } : undefined,
      workItemId: row.work_item_id || undefined,
      workItem: row.work_item_name ? {
        id: row.work_item_id,
        name: row.work_item_name,
        difficultyLevel: row.work_item_difficulty_level,
        weldsPerItem: row.work_item_welds_per_item != null ? parseInt(row.work_item_welds_per_item) : undefined,
      } : undefined,
      quantity: parseFloat(row.quantity),
      unitPrice: parseFloat(row.unit_price),
      totalAmount: parseFloat(row.total_amount),
      isOvertime: row.is_overtime || false,
      overtimeQuantity: row.overtime_quantity ? parseFloat(row.overtime_quantity) : undefined,
      overtimeHours: row.overtime_hours ? parseFloat(row.overtime_hours) : undefined,
      notes: row.notes || undefined,
      status: row.status || 'Tạo mới',
      createdBy: row.created_by,
      createdByUser: row.created_by_first_name ? {
        id: row.created_by,
        firstName: row.created_by_first_name,
        lastName: row.created_by_last_name,
      } : undefined,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }

  async getAllWorkRecords(
    filters: {
      employeeId?: string;
      dateFrom?: string;
      dateTo?: string;
      workTypeId?: string;
      workItemId?: string;
      status?: string;
    },
    page: number = 1,
    pageSize: number = 10,
    userRole?: string,
    userEmployeeId?: string
  ): Promise<{ workRecords: WorkRecordResponse[]; total: number; statistics: { totalAmount: number; workDays: number; recordCount: number }; aggregations: { byEmployeeProduct: EmployeeProductAggregation[] } }> {
    const conditions: string[] = [];
    const values: any[] = [];
    let paramCount = 1;

    // If user is employee, only show their own records
    if (userRole === 'employee' && userEmployeeId) {
      conditions.push(`wr.employee_id = $${paramCount}`);
      values.push(userEmployeeId);
      paramCount++;
    } else if (filters.employeeId) {
      conditions.push(`wr.employee_id = $${paramCount}`);
      values.push(filters.employeeId);
      paramCount++;
    }

    // Handle date filtering
    if (filters.dateFrom && filters.dateTo) {
      // If dateFrom equals dateTo, filter for exact date
      if (filters.dateFrom === filters.dateTo) {
        // work_date is already DATE type, so we can compare directly
        conditions.push(`wr.work_date = $${paramCount}::date`);
        values.push(filters.dateFrom);
        paramCount++;
      } else {
        // Date range filter
        conditions.push(`wr.work_date >= $${paramCount}::date`);
        values.push(filters.dateFrom);
        paramCount++;
        conditions.push(`wr.work_date <= $${paramCount}::date`);
        values.push(filters.dateTo);
        paramCount++;
      }
    } else if (filters.dateFrom) {
      // Only dateFrom specified
      conditions.push(`wr.work_date >= $${paramCount}::date`);
      values.push(filters.dateFrom);
      paramCount++;
    } else if (filters.dateTo) {
      // Only dateTo specified
      conditions.push(`wr.work_date <= $${paramCount}::date`);
      values.push(filters.dateTo);
      paramCount++;
    }

    if (filters.workTypeId) {
      conditions.push(`wr.work_type_id = $${paramCount}`);
      values.push(filters.workTypeId);
      paramCount++;
    }

    if (filters.workItemId) {
      conditions.push(`wr.work_item_id = $${paramCount}`);
      values.push(filters.workItemId);
      paramCount++;
    }

    if (filters.status) {
      conditions.push(`wr.status = $${paramCount}`);
      values.push(filters.status);
      paramCount++;
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';

    // Count total and calculate statistics - use separate values array
    const statsQuery = `
      SELECT 
        COUNT(*) as total,
        COALESCE(SUM(total_amount), 0) as total_amount,
        COUNT(DISTINCT work_date) as work_days,
        COUNT(*) as record_count
      FROM work_records wr
      ${whereClause}
    `;
    const statsResult = await pool.query(statsQuery, values);
    const total = parseInt(statsResult.rows[0].total);
    const statistics = {
      totalAmount: parseFloat(statsResult.rows[0].total_amount),
      workDays: parseInt(statsResult.rows[0].work_days),
      recordCount: parseInt(statsResult.rows[0].record_count),
    };

    // Get records with pagination - add pagination params
    const offset = (page - 1) * pageSize;
    const dataValues = [...values]; // Copy values array
    const limitParam = paramCount;
    const offsetParam = paramCount + 1;
    dataValues.push(pageSize, offset);
    
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      ${whereClause}
      ORDER BY wr.work_date DESC, e.last_name ASC, e.first_name ASC
      LIMIT $${limitParam} OFFSET $${offsetParam}
    `;

    const result = await pool.query(query, dataValues);
    const workRecords = result.rows.map((row) => this.mapToWorkRecordResponse(row));

    // Aggregate by employee + product (same filters, only records with work_item_id)
    const aggWhereClause = conditions.length > 0
      ? `WHERE ${conditions.join(' AND ')} AND wr.work_item_id IS NOT NULL`
      : 'WHERE wr.work_item_id IS NOT NULL';
    const aggQuery = `
      SELECT 
        wr.employee_id as employee_id,
        CONCAT(e.first_name, ' ', e.last_name) as employee_name,
        wr.work_item_id as work_item_id,
        wi.name as work_item_name,
        wt.calculation_type as calculation_type,
        SUM(
          CASE 
            WHEN wt.calculation_type = 'weld_count' THEN wr.quantity + COALESCE(wr.overtime_quantity, 0)
            WHEN wt.calculation_type = 'hourly' THEN wr.quantity + COALESCE(wr.overtime_hours, 0)
            ELSE wr.quantity
          END
        )::numeric as total_quantity,
        MAX(wr.work_date)::text as last_work_date
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      ${aggWhereClause}
      GROUP BY wr.employee_id, e.first_name, e.last_name, wr.work_item_id, wi.name, wt.calculation_type
      ORDER BY employee_name, last_work_date DESC NULLS LAST
      LIMIT 100
    `;
    const aggResult = await pool.query(aggQuery, values);
    const byEmployeeProduct: EmployeeProductAggregation[] = aggResult.rows.map((row) => ({
      employeeId: row.employee_id,
      employeeName: row.employee_name || '',
      workItemId: row.work_item_id,
      workItemName: row.work_item_name || '',
      calculationType: row.calculation_type || 'weld_count',
      totalQuantity: parseFloat(row.total_quantity),
      lastWorkDate: row.last_work_date || undefined,
    }));

    return { workRecords, total, statistics, aggregations: { byEmployeeProduct } };
  }

  async getWorkRecordById(id: string): Promise<WorkRecordResponse | null> {
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      WHERE wr.id = $1
    `;

    const result = await pool.query(query, [id]);
    
    if (result.rows.length === 0) {
      return null;
    }

    return this.mapToWorkRecordResponse(result.rows[0]);
  }

  async createWorkRecord(workRecordData: CreateWorkRecordDto, createdBy: string): Promise<WorkRecordResponse> {
    const { employeeId, workDate, workTypeId, workItemId, quantity, unitPrice, notes, isOvertime, overtimeQuantity, overtimeHours, status } = workRecordData;

    // Get work type to determine calculation
    const workType = await workTypeModel.getWorkTypeById(workTypeId);
    if (!workType) {
      throw new Error('Work type not found');
    }

    let finalUnitPrice: number;
    let finalWorkItemId: string | null = null;

    // Determine unit price based on work type
    if (workType.calculationType === 'weld_count') {
      // For welders, must have work_item_id
      if (!workItemId) {
        throw new Error('Work item is required for weld count calculation');
      }
      const workItem = await workItemModel.getWorkItemById(workItemId);
      if (!workItem) {
        throw new Error('Work item not found');
      }
      
      // Validate total quantity made doesn't exceed work item's totalQuantity
      const existingTotal = await this.getTotalQuantityMadeByWorkItem(workItemId);
      const newQuantity = quantity + (overtimeQuantity || 0);
      const newTotal = existingTotal + newQuantity;
      
      if (newTotal > workItem.totalQuantity) {
        throw new Error(
          `Tổng số lượng sản phẩm đã làm (${existingTotal} SP) cộng với số lượng mới (${newQuantity} SP) = ${newTotal} SP vượt quá số lượng cần làm (${workItem.totalQuantity} SP). Số lượng còn lại: ${workItem.totalQuantity - existingTotal} SP`
        );
      }

      const overtimeToAdd = isOvertime ? (overtimeQuantity || 0) : 0;
      if (overtimeToAdd > 0) {
        const existingOvertime = await this.getTotalOvertimeQuantityByWorkItem(workItemId);
        const maxOvertime = workItem.maxOvertimeQuantity ?? Math.floor((workItem.totalQuantity || 0) / 4);
        const remainingOvertime = maxOvertime - existingOvertime;
        if (overtimeToAdd > remainingOvertime) {
          throw new Error(
            `Số lượng tăng ca ${overtimeToAdd} SP của bạn đang vượt quá tổng số lượng tăng ca còn lại`
          );
        }
      }
      
      // For welders: quantity is number of products
      // totalAmount = quantity (số sản phẩm) × weldsPerItem (số mối hàn/SP) × pricePerWeld (giá/mối hàn)
      finalUnitPrice = workItem.pricePerWeld;
      finalWorkItemId = workItemId;
      
      // Calculate base amount: số sản phẩm × số mối hàn/SP × giá/mối hàn
      let totalAmount = quantity * workItem.weldsPerItem * workItem.pricePerWeld;
      
      // Add overtime amount if applicable
      if (isOvertime && overtimeQuantity && overtimeQuantity > 0) {
        // Get overtime config
        const overtimeConfig = await overtimeConfigModel.getOvertimeConfigByWorkTypeId(workTypeId);
        if (overtimeConfig && overtimeConfig.overtimePricePerWeld > 0) {
          // Tiền tăng ca = số lượng hàng tăng ca × số mối hàn/SP × (giá/mối hàn + giá tăng ca/mối hàn)
          const overtimeAmount = overtimeQuantity * workItem.weldsPerItem * (workItem.pricePerWeld + overtimeConfig.overtimePricePerWeld);
          totalAmount += overtimeAmount;
        }
      }
      
      const result = await pool.query(
        `INSERT INTO work_records (
          employee_id, work_date, work_type_id, work_item_id,
          quantity, unit_price, total_amount, notes, created_by,
          is_overtime, overtime_quantity, overtime_hours, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, COALESCE($13, 'Tạo mới'))
        RETURNING *`,
        [
          employeeId,
          workDate,
          workTypeId,
          finalWorkItemId,
          quantity,
          finalUnitPrice,
          totalAmount,
          notes || null,
          createdBy,
          isOvertime || false,
          overtimeQuantity || null,
          null, // overtime_hours is null for weld_count
          status || 'Tạo mới',
        ]
      );

      const workRecord = await this.getWorkRecordById(result.rows[0].id) as WorkRecordResponse;
      
      // Update work item status if workItemId exists
      if (finalWorkItemId) {
        await workItemModel.updateWorkItemStatus(finalWorkItemId).catch((error) => {
          console.error('Error updating work item status:', error);
        });
      }

      return workRecord;
    } else {
      // For hourly or daily, use provided unitPrice or workType.unitPrice
      finalUnitPrice = unitPrice !== undefined ? unitPrice : workType.unitPrice;
      
      // Validate total hours worked doesn't exceed 24 hours per day (only for hourly)
      if (workType.calculationType === 'hourly') {
        const existingTotalHours = await this.getTotalHoursWorkedInDay(employeeId, workDate);
        const newHours = quantity + (overtimeHours || 0);
        const newTotal = existingTotalHours + newHours;
        
        if (newTotal > 24) {
          throw new Error(
            `Tổng số giờ làm việc trong ngày (${existingTotalHours} giờ) cộng với số giờ mới (${newHours} giờ) = ${newTotal} giờ vượt quá 24 giờ/ngày. Số giờ còn lại: ${24 - existingTotalHours} giờ`
          );
        }
      }
      
      // Calculate base amount: quantity × unitPrice
      let totalAmount = quantity * finalUnitPrice;
      
      // Add overtime amount if applicable (only for hourly)
      if (workType.calculationType === 'hourly' && isOvertime && overtimeHours && overtimeHours > 0) {
        // Get overtime config
        const overtimeConfig = await overtimeConfigModel.getOvertimeConfigByWorkTypeId(workTypeId);
        if (overtimeConfig && overtimeConfig.overtimePercentage > 0) {
          // Tiền tăng ca = số giờ tăng ca × (unitPrice + unitPrice × overtime_percentage/100)
          // = số giờ tăng ca × unitPrice × (1 + overtime_percentage/100)
          const overtimeAmount = overtimeHours * finalUnitPrice * (1 + overtimeConfig.overtimePercentage / 100);
          totalAmount += overtimeAmount;
        }
      }
      
      const result = await pool.query(
        `INSERT INTO work_records (
          employee_id, work_date, work_type_id, work_item_id,
          quantity, unit_price, total_amount, notes, created_by,
          is_overtime, overtime_quantity, overtime_hours, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, COALESCE($13, 'Tạo mới'))
        RETURNING *`,
        [
          employeeId,
          workDate,
          workTypeId,
          finalWorkItemId,
          quantity,
          finalUnitPrice,
          totalAmount,
          notes || null,
          createdBy,
          isOvertime || false,
          null, // overtime_quantity is null for hourly/daily
          overtimeHours || null,
          status || 'Tạo mới',
        ]
      );

      const workRecord = await this.getWorkRecordById(result.rows[0].id) as WorkRecordResponse;
      
      // Update work item status if workItemId exists
      if (finalWorkItemId) {
        await workItemModel.updateWorkItemStatus(finalWorkItemId).catch((error) => {
          console.error('Error updating work item status:', error);
        });
      }

      return workRecord;
    }
  }

  async updateWorkRecord(id: string, workRecordData: UpdateWorkRecordDto, updatedBy?: string): Promise<WorkRecordResponse | null> {
    // Get existing record
    const existing = await this.getWorkRecordById(id);
    if (!existing) {
      return null;
    }

    const {
      employeeId = existing.employeeId,
      workDate = existing.workDate,
      workTypeId = existing.workTypeId,
      workItemId = existing.workItemId,
      quantity = existing.quantity,
      unitPrice,
      notes = existing.notes,
      isOvertime = existing.isOvertime,
      overtimeQuantity = existing.overtimeQuantity,
      overtimeHours = existing.overtimeHours,
    } = workRecordData;

    // Get work type
    const workType = await workTypeModel.getWorkTypeById(workTypeId);
    if (!workType) {
      throw new Error('Work type not found');
    }

    let finalUnitPrice: number;
    let finalWorkItemId: string | null = null;

    // Determine unit price
    if (workType.calculationType === 'weld_count') {
      if (!workItemId) {
        throw new Error('Work item is required for weld count calculation');
      }
      const workItem = await workItemModel.getWorkItemById(workItemId);
      if (!workItem) {
        throw new Error('Work item not found');
      }
      
      // Validate total quantity made doesn't exceed work item's totalQuantity
      // Exclude current record from existing total calculation
      const existingTotal = await this.getTotalQuantityMadeByWorkItem(workItemId, id);
      const newQuantity = quantity + (overtimeQuantity || 0);
      // Calculate: existingTotal (excluding current record) + newQuantity
      const newTotal = existingTotal + newQuantity;
      const shipmentModel = (await import('./shipment.model')).default;
      await shipmentModel.assertMadeCoversShipped(workItemId, newTotal);
      if (existing.workItemId && existing.workItemId !== workItemId) {
        const previousMade = await this.getTotalQuantityMadeByWorkItem(existing.workItemId, id);
        await shipmentModel.assertMadeCoversShipped(existing.workItemId, previousMade);
      }
      
      if (newTotal > workItem.totalQuantity) {
        throw new Error(
          `Tổng số lượng sản phẩm đã làm (${existingTotal} SP) cộng với số lượng mới (${newQuantity} SP) = ${newTotal} SP vượt quá số lượng cần làm (${workItem.totalQuantity} SP). Số lượng còn lại: ${workItem.totalQuantity - existingTotal} SP`
        );
      }

      const overtimeToAdd = isOvertime ? (overtimeQuantity || 0) : 0;
      if (overtimeToAdd > 0) {
        const existingOvertime = await this.getTotalOvertimeQuantityByWorkItem(workItemId, id);
        const maxOvertime = workItem.maxOvertimeQuantity ?? Math.floor((workItem.totalQuantity || 0) / 4);
        const remainingOvertime = maxOvertime - existingOvertime;
        if (overtimeToAdd > remainingOvertime) {
          throw new Error(
            `Số lượng tăng ca ${overtimeToAdd} SP của bạn đang vượt quá tổng số lượng tăng ca còn lại`
          );
        }
      }
      
      // For welders: quantity is number of products
      // totalAmount = quantity (số sản phẩm) × weldsPerItem (số mối hàn/SP) × pricePerWeld (giá/mối hàn)
      finalUnitPrice = workItem.pricePerWeld;
      finalWorkItemId = workItemId;
      
      // Calculate base amount: số sản phẩm × số mối hàn/SP × giá/mối hàn
      let totalAmount = quantity * workItem.weldsPerItem * workItem.pricePerWeld;
      
      // Add overtime amount if applicable
      if (isOvertime && overtimeQuantity && overtimeQuantity > 0) {
        // Get overtime config
        const overtimeConfig = await overtimeConfigModel.getOvertimeConfigByWorkTypeId(workTypeId);
        if (overtimeConfig && overtimeConfig.overtimePricePerWeld > 0) {
          // Tiền tăng ca = số lượng hàng tăng ca × số mối hàn/SP × (giá/mối hàn + giá tăng ca/mối hàn)
          const overtimeAmount = overtimeQuantity * workItem.weldsPerItem * (workItem.pricePerWeld + overtimeConfig.overtimePricePerWeld);
          totalAmount += overtimeAmount;
        }
      }
      
      const result = await pool.query(
        `UPDATE work_records 
         SET employee_id = $1, work_date = $2, work_type_id = $3, work_item_id = $4,
             quantity = $5, unit_price = $6, total_amount = $7, notes = $8, updated_at = CURRENT_TIMESTAMP,
             is_overtime = $9, overtime_quantity = $10, overtime_hours = $11
         WHERE id = $12
         RETURNING *`,
        [
          employeeId,
          workDate,
          workTypeId,
          finalWorkItemId,
          quantity,
          finalUnitPrice,
          totalAmount,
          notes || null,
          isOvertime || false,
          overtimeQuantity || null,
          null, // overtime_hours is null for weld_count
          id,
        ]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const workRecord = await this.getWorkRecordById(id);
      
      // Update work item status if workItemId exists
      if (finalWorkItemId) {
        await workItemModel.updateWorkItemStatus(finalWorkItemId).catch((error) => {
          console.error('Error updating work item status:', error);
        });
      }

      return workRecord;
    } else {
      finalUnitPrice = unitPrice !== undefined ? unitPrice : workType.unitPrice;
      
      // Validate total hours worked doesn't exceed 24 hours per day (only for hourly)
      if (workType.calculationType === 'hourly') {
        // Exclude current record from existing total calculation
        const existingTotalHours = await this.getTotalHoursWorkedInDay(employeeId, workDate, id);
        const newHours = quantity + (overtimeHours || 0);
        const newTotal = existingTotalHours + newHours;
        
        if (newTotal > 24) {
          throw new Error(
            `Tổng số giờ làm việc trong ngày (${existingTotalHours} giờ) cộng với số giờ mới (${newHours} giờ) = ${newTotal} giờ vượt quá 24 giờ/ngày. Số giờ còn lại: ${24 - existingTotalHours} giờ`
          );
        }
      }
      
      // Calculate base amount: quantity × unitPrice
      let totalAmount = quantity * finalUnitPrice;
      
      // Add overtime amount if applicable (only for hourly)
      if (workType.calculationType === 'hourly' && isOvertime && overtimeHours && overtimeHours > 0) {
        // Get overtime config
        const overtimeConfig = await overtimeConfigModel.getOvertimeConfigByWorkTypeId(workTypeId);
        if (overtimeConfig && overtimeConfig.overtimePercentage > 0) {
          // Tiền tăng ca = số giờ tăng ca × (unitPrice + unitPrice × overtime_percentage/100)
          // = số giờ tăng ca × unitPrice × (1 + overtime_percentage/100)
          const overtimeAmount = overtimeHours * finalUnitPrice * (1 + overtimeConfig.overtimePercentage / 100);
          totalAmount += overtimeAmount;
        }
      }
      
      const result = await pool.query(
        `UPDATE work_records 
         SET employee_id = $1, work_date = $2, work_type_id = $3, work_item_id = $4,
             quantity = $5, unit_price = $6, total_amount = $7, notes = $8, updated_at = CURRENT_TIMESTAMP,
             is_overtime = $9, overtime_quantity = $10, overtime_hours = $11
         WHERE id = $12
         RETURNING *`,
        [
          employeeId,
          workDate,
          workTypeId,
          finalWorkItemId,
          quantity,
          finalUnitPrice,
          totalAmount,
          notes || null,
          isOvertime || false,
          null, // overtime_quantity is null for hourly/daily
          overtimeHours || null,
          id,
        ]
      );

      if (result.rows.length === 0) {
        return null;
      }

      const workRecord = await this.getWorkRecordById(id);
      
      // Note: For hourly/daily work types, there's no workItemId, so no status update needed
      // But if workItemId exists (shouldn't happen for hourly/daily, but just in case)
      if (finalWorkItemId) {
        await workItemModel.updateWorkItemStatus(finalWorkItemId).catch((error) => {
          console.error('Error updating work item status:', error);
        });
      }

      return workRecord;
    }
  }

  async deleteWorkRecord(id: string): Promise<boolean> {
    // Get work item ID before deleting
    const existing = await this.getWorkRecordById(id);
    const workItemId = existing?.workItemId;
    if (workItemId) {
      const remainingMade = await this.getTotalQuantityMadeByWorkItem(workItemId, id);
      const shipmentModel = (await import('./shipment.model')).default;
      await shipmentModel.assertMadeCoversShipped(workItemId, remainingMade);
    }

    const result = await pool.query('DELETE FROM work_records WHERE id = $1 RETURNING id', [id]);
    const deleted = result.rows.length > 0;

    // Update work item status if workItemId existed
    if (deleted && workItemId) {
      await workItemModel.updateWorkItemStatus(workItemId).catch((error) => {
        console.error('Error updating work item status:', error);
      });
    }

    return deleted;
  }

  async getWorkRecordsByEmployeeAndDateRange(
    employeeId: string,
    dateFrom: string,
    dateTo: string
  ): Promise<WorkRecordResponse[]> {
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      WHERE wr.employee_id = $1 
        AND wr.work_date >= $2::date
        AND wr.work_date <= $3::date
        AND wr.status = 'Tạo mới'
      ORDER BY wr.work_date DESC
    `;

    const result = await pool.query(query, [employeeId, dateFrom, dateTo]);
    return result.rows.map((row) => this.mapToWorkRecordResponse(row));
  }

  async getWorkRecordsByEmployeeAndMonth(
    employeeId: string,
    year: number,
    month: number
  ): Promise<WorkRecordResponse[]> {
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      WHERE wr.employee_id = $1 
        AND EXTRACT(YEAR FROM wr.work_date) = $2
        AND EXTRACT(MONTH FROM wr.work_date) = $3
        AND wr.status = 'Tạo mới'
      ORDER BY wr.work_date DESC
    `;

    const result = await pool.query(query, [employeeId, year, month]);
    return result.rows.map((row) => this.mapToWorkRecordResponse(row));
  }

  async getWorkRecordsByEmployeeWithStatus(
    employeeId: string,
    status: 'Tạo mới' | 'Đã thanh toán' = 'Tạo mới'
  ): Promise<WorkRecordResponse[]> {
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      WHERE wr.employee_id = $1 
        AND wr.status = $2
      ORDER BY wr.work_date DESC
    `;

    const result = await pool.query(query, [employeeId, status]);
    return result.rows.map((row) => this.mapToWorkRecordResponse(row));
  }

  async getWorkRecordDateRange(
    recordIds: string[]
  ): Promise<{ minDate: Date; maxDate: Date } | null> {
    if (recordIds.length === 0) {
      return null;
    }

    const query = `
      SELECT 
        MIN(work_date) as min_date,
        MAX(work_date) as max_date
      FROM work_records
      WHERE id = ANY($1::uuid[])
    `;

    const result = await pool.query(query, [recordIds]);
    
    if (result.rows.length === 0 || !result.rows[0].min_date || !result.rows[0].max_date) {
      return null;
    }

    return {
      minDate: new Date(result.rows[0].min_date),
      maxDate: new Date(result.rows[0].max_date),
    };
  }

  async getTotalQuantityMadeByWorkItem(workItemId: string, excludeRecordId?: string): Promise<number> {
    let query = `
      SELECT COALESCE(SUM(quantity + COALESCE(overtime_quantity, 0)), 0) as total
      FROM work_records
      WHERE work_item_id = $1
    `;
    const values: any[] = [workItemId];

    if (excludeRecordId) {
      query += ` AND id != $2`;
      values.push(excludeRecordId);
    }

    const result = await pool.query(query, values);
    return parseFloat(result.rows[0].total) || 0;
  }

  async getTotalOvertimeQuantityByWorkItem(workItemId: string, excludeRecordId?: string): Promise<number> {
    let query = `
      SELECT COALESCE(SUM(COALESCE(overtime_quantity, 0)), 0) as total
      FROM work_records
      WHERE work_item_id = $1
    `;
    const values: any[] = [workItemId];

    if (excludeRecordId) {
      query += ` AND id != $2`;
      values.push(excludeRecordId);
    }

    const result = await pool.query(query, values);
    return parseFloat(result.rows[0].total) || 0;
  }

  async getTotalHoursWorkedInDay(employeeId: string, workDate: string, excludeRecordId?: string): Promise<number> {
    let query = `
      SELECT COALESCE(SUM(wr.quantity + COALESCE(wr.overtime_hours, 0)), 0) as total
      FROM work_records wr
      INNER JOIN work_types wt ON wr.work_type_id = wt.id
      WHERE wr.employee_id = $1
        AND wr.work_date = $2::date
        AND wt.calculation_type = 'hourly'
    `;
    const values: any[] = [employeeId, workDate];

    if (excludeRecordId) {
      query += ` AND wr.id != $3`;
      values.push(excludeRecordId);
    }

    const result = await pool.query(query, values);
    return parseFloat(result.rows[0].total) || 0;
  }

  async updateWorkRecordsStatus(
    recordIds: string[],
    status: 'Tạo mới' | 'Đã thanh toán'
  ): Promise<void> {
    if (recordIds.length === 0) {
      return;
    }

    await pool.query(
      `UPDATE work_records
       SET status = $1, updated_at = NOW()
       WHERE id = ANY($2::uuid[])`,
      [status, recordIds]
    );
  }

  async getWorkRecordIdsByEmployeeAndMonths(
    employeeId: string,
    yearMonthPairs: Array<{ year: number; month: number }>
  ): Promise<string[]> {
    if (yearMonthPairs.length === 0) {
      return [];
    }

    const conditions: string[] = [];
    const values: any[] = [employeeId];
    let paramCount = 2;

    yearMonthPairs.forEach(({ year, month }) => {
      conditions.push(
        `(EXTRACT(YEAR FROM work_date) = $${paramCount} AND EXTRACT(MONTH FROM work_date) = $${paramCount + 1})`
      );
      values.push(year, month);
      paramCount += 2;
    });

    const query = `
      SELECT id
      FROM work_records
      WHERE employee_id = $1
        AND status = 'Tạo mới'
        AND (${conditions.join(' OR ')})
    `;

    const result = await pool.query(query, values);
    return result.rows.map((row) => row.id);
  }

  async getWorkRecordsByMonthlySalaryId(monthlySalaryId: string): Promise<WorkRecordResponse[]> {
    const query = `
      SELECT 
        wr.*,
        e.first_name as employee_first_name,
        e.last_name as employee_last_name,
        e.employee_id as employee_employee_id,
        wt.name as work_type_name,
        wt.calculation_type as work_type_calculation_type,
        wi.name as work_item_name,
        wi.difficulty_level as work_item_difficulty_level,
        wi.welds_per_item as work_item_welds_per_item,
        u.first_name as created_by_first_name,
        u.last_name as created_by_last_name
      FROM work_records wr
      INNER JOIN monthly_salary_work_records mswr ON wr.id = mswr.work_record_id
      LEFT JOIN employees e ON wr.employee_id = e.id
      LEFT JOIN work_types wt ON wr.work_type_id = wt.id
      LEFT JOIN work_items wi ON wr.work_item_id = wi.id
      LEFT JOIN users u ON wr.created_by = u.id
      WHERE mswr.monthly_salary_id = $1
      ORDER BY wr.work_date DESC
    `;

    const result = await pool.query(query, [monthlySalaryId]);
    return result.rows.map((row) => this.mapToWorkRecordResponse(row));
  }

  /**
   * Recalculate unit_price and total_amount for work records with status 'Tạo mới'
   * when work item's pricePerWeld or weldsPerItem changes.
   * Only applies to weld_count records (those with work_item_id).
   */
  async recalculateWorkRecordsByWorkItem(workItemId: string): Promise<number> {
    const workItem = await workItemModel.getWorkItemById(workItemId);
    if (!workItem) {
      return 0;
    }

    const { pricePerWeld, weldsPerItem } = workItem;

    const recordsResult = await pool.query(
      `SELECT id, quantity, overtime_quantity, is_overtime, work_type_id
       FROM work_records
       WHERE work_item_id = $1 AND status = 'Tạo mới'`,
      [workItemId]
    );

    const records = recordsResult.rows;
    let updatedCount = 0;

    for (const row of records) {
      const { id, quantity, overtime_quantity, is_overtime, work_type_id } = row;
      const qty = parseFloat(quantity) || 0;
      const overtimeQuantity = overtime_quantity ? parseFloat(overtime_quantity) : 0;

      const unitPrice = pricePerWeld;
      let totalAmount = qty * weldsPerItem * pricePerWeld;

      if (is_overtime && overtimeQuantity > 0) {
        const overtimeConfig = await overtimeConfigModel.getOvertimeConfigByWorkTypeId(work_type_id);
        if (overtimeConfig && overtimeConfig.overtimePricePerWeld > 0) {
          const overtimeAmount =
            overtimeQuantity * weldsPerItem * (pricePerWeld + overtimeConfig.overtimePricePerWeld);
          totalAmount += overtimeAmount;
        }
      }

      await pool.query(
        `UPDATE work_records
         SET unit_price = $1, total_amount = $2, updated_at = NOW()
         WHERE id = $3`,
        [unitPrice, totalAmount, id]
      );
      updatedCount++;
    }

    return updatedCount;
  }
}

export default new WorkRecordModel();

