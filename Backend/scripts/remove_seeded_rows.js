/**
 * Removes seeded rows from one table, by the ids recorded in the seed manifest.
 *
 * Working from the manifest rather than from the farm id means this can only ever
 * touch rows the seed created — a record entered by hand is never at risk. The
 * manifest is updated afterwards so `seed_livestock_history.js --undo` stays accurate.
 *
 *   node Backend/scripts/remove_seeded_rows.js feed_logs --dry-run
 *   node Backend/scripts/remove_seeded_rows.js feed_logs
 *
 * Valid tables: livestock_production, livestock_health_events, livestock_animals,
 *               livestock_groups, feed_schedules, feed_logs
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(__dirname, '.seed_livestock_manifest.json');

const ALLOWED = ['livestock_production', 'livestock_health_events', 'livestock_animals',
                 'livestock_groups', 'feed_schedules', 'feed_logs'];

const DRY = process.argv.includes('--dry-run');
const table = process.argv.slice(2).find((a) => !a.startsWith('--'));

if (!table || !ALLOWED.includes(table)) {
  console.error(`Usage: node remove_seeded_rows.js <table> [--dry-run]\nTables: ${ALLOWED.join(', ')}`);
  process.exit(1);
}
if (!fs.existsSync(MANIFEST)) {
  console.error('No seed manifest found — nothing to remove.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const ids = manifest[table] || [];
console.log(`  ${table}: ${ids.length} id(s) in the manifest`);

if (!ids.length) {
  console.log('  already removed — nothing to do.');
  await pool.end();
  process.exit(0);
}

const client = await pool.connect();
try {
  await client.query('BEGIN');

  const before = await client.query(
    `SELECT COUNT(*)::int AS n FROM ${table} WHERE id = ANY($1::uuid[])`, [ids]);
  console.log(`  present in the database:  ${before.rows[0].n}`);

  const res = await client.query(`DELETE FROM ${table} WHERE id = ANY($1::uuid[])`, [ids]);
  console.log(`  deleted:                  ${res.rowCount}`);

  const left = await client.query(
    `SELECT COUNT(*)::int AS n FROM ${table} WHERE farm_id = $1`, [manifest.farm_id]);
  console.log(`  rows left on the farm:    ${left.rows[0].n}`);

  if (DRY) {
    await client.query('ROLLBACK');
    console.log('\nDRY RUN — rolled back, nothing changed.');
  } else {
    await client.query('COMMIT');
    manifest[table] = [];
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
    console.log('\nCommitted; manifest updated so --undo no longer targets these rows.');
  }
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('\nFailed, rolled back:', e.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
