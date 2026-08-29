/**
 * Removes the seeded livestock health events.
 *
 * Deletes by the ids recorded in the seed manifest rather than by farm, so it can
 * only ever touch rows this project's seed created — never a record a manager
 * entered by hand. The manifest is then updated so --undo stays accurate.
 *
 *   node Backend/scripts/remove_seeded_health_events.js --dry-run
 *   node Backend/scripts/remove_seeded_health_events.js
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(__dirname, '.seed_livestock_manifest.json');
const DRY = process.argv.includes('--dry-run');

if (!fs.existsSync(MANIFEST)) {
  console.error('No seed manifest found — nothing to remove.');
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
const ids = manifest.livestock_health_events || [];
console.log(`  health event ids in manifest: ${ids.length}`);

if (!ids.length) {
  console.log('  already removed — nothing to do.');
  await pool.end();
  process.exit(0);
}

const client = await pool.connect();
try {
  await client.query('BEGIN');

  const before = await client.query(
    `SELECT COUNT(*)::int AS n FROM livestock_health_events WHERE id = ANY($1::uuid[])`, [ids]);
  console.log(`  present in the database:      ${before.rows[0].n}`);

  const res = await client.query(
    `DELETE FROM livestock_health_events WHERE id = ANY($1::uuid[])`, [ids]);
  console.log(`  deleted:                      ${res.rowCount}`);

  const remaining = await client.query(
    `SELECT COUNT(*)::int AS n FROM livestock_health_events WHERE farm_id = $1`, [manifest.farm_id]);
  console.log(`  health events left on farm:   ${remaining.rows[0].n}`);

  if (DRY) {
    await client.query('ROLLBACK');
    console.log('\nDRY RUN — rolled back, nothing changed.');
  } else {
    await client.query('COMMIT');
    manifest.livestock_health_events = [];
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
