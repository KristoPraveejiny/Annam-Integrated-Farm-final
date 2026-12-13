import { pool } from '../db.js';

async function migrate() {
  console.log('Creating livestock_expenses table...');
  try {
    // Crop costs hang off a harvest batch, but livestock produces daily and the
    // costs (a feed delivery, a vet visit, a month of labour) do not line up
    // with any one production record. So they are recorded standalone, dated,
    // and optionally tied to the group they were spent on - left blank, a cost
    // is farm-wide.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS livestock_expenses (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farm_id       UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
        group_id      UUID REFERENCES livestock_groups(id) ON DELETE SET NULL,
        expense_date  DATE NOT NULL,
        category      TEXT NOT NULL,
        amount        NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
        currency      CHAR(3) NOT NULL DEFAULT 'LKR',
        description   TEXT,
        notes         TEXT,
        recorded_by   UUID REFERENCES app_users(id) ON DELETE SET NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await pool.query(`CREATE INDEX IF NOT EXISTS idx_livestock_expenses_farm_date ON livestock_expenses(farm_id, expense_date);`);
    await pool.query(`CREATE INDEX IF NOT EXISTS idx_livestock_expenses_group ON livestock_expenses(group_id, expense_date);`);

    console.log('Successfully created livestock_expenses table.');
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
