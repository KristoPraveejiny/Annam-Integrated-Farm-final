import { pool } from '../db.js';

async function migrate() {
  console.log('Creating farm_revenue table...');
  try {
    // Revenue that does not flow through a harvest record or a marketplace
    // order - a direct sale to a trader, a subsidy, equipment hire - has
    // nowhere else to live. Named farm_revenue rather than revenue so it is
    // never confused with crop_harvests.total_revenue, which is derived.
    await pool.query(`
      CREATE TABLE IF NOT EXISTS farm_revenue (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        farm_id        UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
        revenue_date   DATE NOT NULL,
        kind           TEXT NOT NULL DEFAULT 'crop' CHECK (kind IN ('crop', 'livestock')),
        crop_name      TEXT NOT NULL,
        description    TEXT,
        amount         NUMERIC(14,2) NOT NULL CHECK (amount >= 0),
        currency       CHAR(3) NOT NULL DEFAULT 'LKR',
        reference_no   TEXT,
        notes          TEXT,
        recorded_by    UUID REFERENCES app_users(id) ON DELETE SET NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      );
    `);

    await pool.query(`CREATE INDEX IF NOT EXISTS idx_farm_revenue_farm_date ON farm_revenue(farm_id, revenue_date);`);

    console.log('Successfully created farm_revenue table.');
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
