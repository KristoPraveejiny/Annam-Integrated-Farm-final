import { pool } from '../db.js';

async function migrate() {
  console.log('Adding farm_revenue.quantity and unit...');
  try {
    // The Add dialog works the amount out from a quantity and the marketplace
    // price, so the quantity that produced the figure is worth keeping - a row
    // reading "Rs. 500" says nothing on its own, "5 kg at Rs. 100" does.
    // Entries made before this, and any amount typed by hand, leave it null.
    const existing = await pool.query(`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'farm_revenue' AND column_name IN ('quantity', 'unit')
    `);

    const present = existing.rows.map((row) => row.column_name);

    if (!present.includes('quantity')) {
      await pool.query('ALTER TABLE farm_revenue ADD COLUMN quantity NUMERIC(12, 2);');
      console.log('Added quantity column.');
    }

    if (!present.includes('unit')) {
      await pool.query('ALTER TABLE farm_revenue ADD COLUMN unit TEXT;');
      console.log('Added unit column.');
    }

    if (present.length === 2) {
      console.log('Both columns already present, nothing to do.');
    }
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
