import { pool } from '../db.js';

async function migrate() {
  console.log('Replacing farm_revenue.source with crop_name...');
  try {
    // A fixed list of abstract sources turned out to be the wrong shape: what a
    // manager actually wants to write down is what was sold. crop_name is free
    // text so non-crop income (equipment hire, a subsidy) still fits.
    const existing = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'farm_revenue' AND column_name IN ('source', 'crop_name')
    `);
    const has = (name) => existing.rows.some((r) => r.column_name === name);

    if (!has('crop_name')) {
      await pool.query(`ALTER TABLE farm_revenue ADD COLUMN crop_name TEXT;`);
      // Carry any rows over rather than stranding them, then make it required.
      if (has('source')) {
        await pool.query(`UPDATE farm_revenue SET crop_name = source WHERE crop_name IS NULL;`);
      }
      await pool.query(`UPDATE farm_revenue SET crop_name = 'Unspecified' WHERE crop_name IS NULL;`);
      await pool.query(`ALTER TABLE farm_revenue ALTER COLUMN crop_name SET NOT NULL;`);
    }

    if (has('source')) {
      await pool.query(`ALTER TABLE farm_revenue DROP COLUMN source;`);
    }

    console.log('Successfully replaced source with crop_name.');
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
