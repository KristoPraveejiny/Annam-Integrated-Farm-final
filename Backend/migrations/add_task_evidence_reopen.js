import { pool } from '../db.js';

async function migrate() {
  console.log('Adding tasks.evidence_reopened_until / evidence_reopen_reason...');
  try {
    // A manager can reopen a missed shift when the worker comes back with a
    // valid reason. Until this instant the worker may submit evidence again and
    // the missed-shift sweep leaves the task alone.
    await pool.query('ALTER TABLE tasks ADD COLUMN IF NOT EXISTS evidence_reopened_until TIMESTAMPTZ;');
    await pool.query('ALTER TABLE tasks ADD COLUMN IF NOT EXISTS evidence_reopen_reason TEXT;');
    console.log('Done.');
  } catch (error) {
    console.error('Migration failed:', error);
  } finally {
    process.exit(0);
  }
}

migrate();
