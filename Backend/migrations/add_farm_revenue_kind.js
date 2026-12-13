import { pool } from '../db.js';

async function migrate() {
  console.log('Adding farm_revenue.kind...');
  try {
    // The Revenue page now separates crop income from livestock income, so a
    // manual entry has to say which side it belongs to. Existing rows predate
    // the split and were all entered against crops, so 'crop' is the default.
    const existing = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'farm_revenue' AND column_name = 'kind'
    `);

    if (existing.rowCount === 0) {
      await pool.query(`
        ALTER TABLE farm_revenue
        ADD COLUMN kind TEXT NOT NULL DEFAULT 'crop'
        CHECK (kind IN ('crop', 'livestock'));
      `);
      await pool.query(`CREATE INDEX IF NOT EXISTS idx_farm_revenue_farm_kind_date ON farm_revenue(farm_id, kind, revenue_date);`);
      console.log('Added kind column.');
    } else {
      console.log('kind column already present, nothing to do.');
    }
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
