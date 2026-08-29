/**
 * Renames the duck breed from "Khaki Campbell" to the plain local name.
 *
 * Touches the three places the breed is stored: the livestock group, the batch
 * animal's notes, and the feed requirement that drives the feeding-advice card.
 *
 *   node Backend/scripts/rename_duck_breed.js --dry-run
 *   node Backend/scripts/rename_duck_breed.js
 */
import 'dotenv/config';
import { pool } from '../db.js';

const FARM_ID = 'b914630d-55f0-4d54-9968-b3a2aa40626c';
const OLD = 'Khaki Campbell';
const NEW = 'Local Duck';
const DRY = process.argv.includes('--dry-run');

const client = await pool.connect();
try {
  await client.query('BEGIN');

  const group = await client.query(
    `UPDATE livestock_groups SET breed = $1, updated_at = NOW()
     WHERE farm_id = $2 AND breed = $3 RETURNING group_code, breed`,
    [NEW, FARM_ID, OLD]);
  console.log(`  livestock_groups.breed        ${group.rowCount} row(s)` +
              (group.rowCount ? ` -> ${group.rows[0].group_code}: ${group.rows[0].breed}` : ''));

  const animal = await client.query(
    `UPDATE livestock_animals SET notes = REPLACE(notes, $1, $2), updated_at = NOW()
     WHERE farm_id = $3 AND notes LIKE '%' || $1 || '%' RETURNING tag_code, notes`,
    [OLD, NEW, FARM_ID]);
  console.log(`  livestock_animals.notes       ${animal.rowCount} row(s)` +
              (animal.rowCount ? ` -> ${animal.rows[0].tag_code}` : ''));

  const req = await client.query(
    `UPDATE feed_requirements SET breed_or_variety = $1, updated_at = NOW()
     WHERE farm_id = $2 AND breed_or_variety = $3 RETURNING animal_type, breed_or_variety`,
    [NEW, FARM_ID, OLD]);
  console.log(`  feed_requirements.breed       ${req.rowCount} row(s)` +
              (req.rowCount ? ` -> ${req.rows[0].animal_type} / ${req.rows[0].breed_or_variety}` : ''));

  if (DRY) {
    await client.query('ROLLBACK');
    console.log('\nDRY RUN — rolled back, nothing changed.');
  } else {
    await client.query('COMMIT');
    console.log('\nCommitted.');
  }
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('\nFailed, rolled back:', e.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
