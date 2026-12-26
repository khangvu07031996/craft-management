import pool from '../config/database';
import fs from 'fs';
import path from 'path';

export async function setupDatabase(): Promise<void> {
  try {
    console.log('🔧 Setting up database...');
    
    // Run init.sql
    const sqlFile = fs.readFileSync(
      path.join(__dirname, 'init.sql'),
      'utf-8'
    );
    
    await pool.query(sqlFile);
    
    // Run migrations
    console.log('🔧 Running migrations...');
    
    // Add employee status migration
    try {
      const statusMigration = fs.readFileSync(
        path.join(__dirname, 'add_employee_status.sql'),
        'utf-8'
      );
      await pool.query(statusMigration);
      console.log('✅ Employee status migration completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate')) {
        console.warn('⚠️ Status migration warning:', error.message);
      }
    }

    // Add overtime configs table migration
    try {
      // First try to fix existing table if it has wrong schema
      try {
        const fixMigration = fs.readFileSync(
          path.join(__dirname, 'fix_overtime_configs_table.sql'),
          'utf-8'
        );
        await pool.query(fixMigration);
        console.log('✅ Overtime configs table schema fixed');
      } catch (error: any) {
        // If fix fails, try creating fresh
        const overtimeConfigMigration = fs.readFileSync(
          path.join(__dirname, 'create_overtime_configs_table.sql'),
          'utf-8'
        );
        await pool.query(overtimeConfigMigration);
        console.log('✅ Overtime configs table migration completed');
      }
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate')) {
        console.warn('⚠️ Overtime configs migration warning:', error.message);
      }
    }

    // Add overtime columns to work_records table
    try {
      const overtimeWorkRecordsMigration = fs.readFileSync(
        path.join(__dirname, 'add_overtime_to_work_records.sql'),
        'utf-8'
      );
      await pool.query(overtimeWorkRecordsMigration);
      console.log('✅ Overtime columns migration for work_records completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column') && !error.message.includes('already exists')) {
        console.warn('⚠️ Overtime work_records migration warning:', error.message);
      }
    }

    // Add weight_kg column to work_items table
    try {
      const weightMigration = fs.readFileSync(
        path.join(__dirname, 'add_weight_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(weightMigration);
      console.log('✅ Weight column migration for work_items completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Weight migration warning:', error.message);
      }
    }

    // Add status column to work_records table
    try {
      const statusWorkRecordsMigration = fs.readFileSync(
        path.join(__dirname, 'add_status_to_work_records.sql'),
        'utf-8'
      );
      await pool.query(statusWorkRecordsMigration);
      console.log('✅ Status column migration for work_records completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Status work_records migration warning:', error.message);
      }
    }

    // Remove UNIQUE constraint on monthly_salaries
    try {
      const removeUniqueConstraintMigration = fs.readFileSync(
        path.join(__dirname, 'remove_monthly_salary_unique_constraint.sql'),
        'utf-8'
      );
      await pool.query(removeUniqueConstraintMigration);
      console.log('✅ Remove UNIQUE constraint migration for monthly_salaries completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('does not exist') && !error.message.includes('constraint')) {
        console.warn('⚠️ Remove UNIQUE constraint migration warning:', error.message);
      }
    }

    // Create monthly_salary_work_records junction table
    try {
      const monthlySalaryWorkRecordsMigration = fs.readFileSync(
        path.join(__dirname, 'create_monthly_salary_work_records_table.sql'),
        'utf-8'
      );
      await pool.query(monthlySalaryWorkRecordsMigration);
      console.log('✅ Monthly salary work records junction table migration completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate')) {
        console.warn('⚠️ Monthly salary work records migration warning:', error.message);
      }
    }

    // Add employee role and link user to employee
    try {
      const employeeRoleMigration = fs.readFileSync(
        path.join(__dirname, 'add_employee_role_and_link.sql'),
        'utf-8'
      );
      await pool.query(employeeRoleMigration);
      console.log('✅ Employee role and link migration completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Employee role migration warning:', error.message);
      }
    }

    // Add product code system to work_items
    try {
      const productCodeMigration = fs.readFileSync(
        path.join(__dirname, 'add_product_code_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(productCodeMigration);
      console.log('✅ Product code system migration for work_items completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Product code migration warning:', error.message);
      }
    }

    // Add date_from and date_to to monthly_salaries for salary by date range
    try {
      const dateRangeMigration = fs.readFileSync(
        path.join(__dirname, 'add_date_range_to_monthly_salaries.sql'),
        'utf-8'
      );
      await pool.query(dateRangeMigration);
      console.log('✅ Date range columns migration for monthly_salaries completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Date range migration warning:', error.message);
      }
    }

    // Add advance_payment to monthly_salaries
    try {
      const advancePaymentMigration = fs.readFileSync(
        path.join(__dirname, 'add_advance_payment_to_monthly_salaries.sql'),
        'utf-8'
      );
      await pool.query(advancePaymentMigration);
      console.log('✅ Advance payment column migration for monthly_salaries completed');
    } catch (error: any) {
      // Migration might already be applied, that's okay
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Advance payment migration warning:', error.message);
      }
    }

    // Add max overtime quantity cap to work_items
    try {
      const maxOvertimeQuantityMigration = fs.readFileSync(
        path.join(__dirname, 'add_max_overtime_quantity_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(maxOvertimeQuantityMigration);
      console.log('✅ Max overtime quantity column migration for work_items completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Max overtime quantity migration warning:', error.message);
      }
    }

    // Track whether a product was created by admin or Cua
    try {
      const createdSourceMigration = fs.readFileSync(
        path.join(__dirname, 'add_created_source_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(createdSourceMigration);
      console.log('✅ Created source column migration for work_items completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Created source migration warning:', error.message);
      }
    }

    // Product media metadata stored in Postgres, files stored in Silo
    try {
      const mediaMigration = fs.readFileSync(
        path.join(__dirname, 'create_media_assets_table.sql'),
        'utf-8'
      );
      await pool.query(mediaMigration);
      console.log('✅ Media assets table migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Media assets migration warning:', error.message);
      }
    }

    try {
      const employeeMediaMigration = fs.readFileSync(
        path.join(__dirname, 'add_employee_id_to_media_assets.sql'),
        'utf-8'
      );
      await pool.query(employeeMediaMigration);
      console.log('✅ Employee avatar column migration for media_assets completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Employee media migration warning:', error.message);
      }
    }

    try {
      const userMediaMigration = fs.readFileSync(
        path.join(__dirname, 'add_user_id_to_media_assets.sql'),
        'utf-8'
      );
      await pool.query(userMediaMigration);
      console.log('✅ User avatar column migration for media_assets completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ User media migration warning:', error.message);
      }
    }

    try {
      const materialIntakeMigration = fs.readFileSync(
        path.join(__dirname, 'create_material_intakes_table.sql'),
        'utf-8'
      );
      await pool.query(materialIntakeMigration);
      console.log('✅ Material intakes table migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate')) {
        console.warn('⚠️ Material intakes migration warning:', error.message);
      }
    }

    try {
      const materialVariantMigration = fs.readFileSync(
        path.join(__dirname, 'add_variant_to_material_intakes.sql'),
        'utf-8'
      );
      await pool.query(materialVariantMigration);
      console.log('✅ Material intake variant migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Material variant migration warning:', error.message);
      }
    }

    try {
      const materialMediaMigration = fs.readFileSync(
        path.join(__dirname, 'add_material_intake_id_to_media_assets.sql'),
        'utf-8'
      );
      await pool.query(materialMediaMigration);
      console.log('✅ Material invoice column migration for media_assets completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Material media migration warning:', error.message);
      }
    }

    try {
      const shipmentMigration = fs.readFileSync(
        path.join(__dirname, 'add_dispatcher_and_shipments.sql'),
        'utf-8'
      );
      await pool.query(shipmentMigration);
      console.log('✅ Dispatcher role and shipment tables migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Shipment migration warning:', error.message);
      }
    }

    try {
      const fulfillmentMigration = fs.readFileSync(
        path.join(__dirname, 'add_fulfillment_type_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(fulfillmentMigration);
      console.log('✅ Fulfillment type column migration for work_items completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Fulfillment type migration warning:', error.message);
      }
    }

    try {
      const dealerMigration = fs.readFileSync(
        path.join(__dirname, 'create_dealers_table.sql'),
        'utf-8'
      );
      await pool.query(dealerMigration);
      console.log('✅ Dealers table migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Dealers migration warning:', error.message);
      }
    }

    try {
      const actorMigration = fs.readFileSync(
        path.join(__dirname, 'add_shipment_actor_snapshot.sql'),
        'utf-8'
      );
      await pool.query(actorMigration);
      console.log('✅ Shipment actor snapshot migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Shipment actor snapshot migration warning:', error.message);
      }
    }

    try {
      const yearSummarySettingsMigration = fs.readFileSync(
        path.join(__dirname, 'create_year_summary_settings_table.sql'),
        'utf-8'
      );
      await pool.query(yearSummarySettingsMigration);
      console.log('✅ Year summary settings migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Year summary settings migration warning:', error.message);
      }
    }
    
    try {
      const mainEmployeeMigration = fs.readFileSync(
        path.join(__dirname, 'add_main_employee_to_work_items.sql'),
        'utf-8'
      );
      await pool.query(mainEmployeeMigration);
      console.log('✅ Work item main employee migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Work item main employee migration warning:', error.message);
      }
    }

    try {
      const steelCustomerMigration = fs.readFileSync(
        path.join(__dirname, 'create_steel_customers_table.sql'),
        'utf-8'
      );
      await pool.query(steelCustomerMigration);
      console.log('✅ Steel customers table migration completed');
    } catch (error: any) {
      if (!error.message.includes('already exists') && !error.message.includes('duplicate') && !error.message.includes('column')) {
        console.warn('⚠️ Steel customers migration warning:', error.message);
      }
    }

    console.log('✅ Database setup completed successfully');
  } catch (error) {
    console.error('❌ Error setting up database:', error);
    throw error;
  }
}

// Run setup if this file is executed directly
if (require.main === module) {
  setupDatabase()
    .then(() => {
      console.log('Database initialization complete');
      process.exit(0);
    })
    .catch((error) => {
      console.error('Failed to initialize database:', error);
      process.exit(1);
    });
}

