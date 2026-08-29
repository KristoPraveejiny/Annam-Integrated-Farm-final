/**
 * 1. Removes the Buffalo and Goat livestock groups (verified to have no animals,
 *    production, or feed requirements depending on them).
 * 2. Adds a Duck feed requirement so the weather-based feeding advice produces a
 *    duck card alongside cow / broiler / layer.
 *
 *   node Backend/scripts/apply_livestock_changes.js --dry-run
 *   node Backend/scripts/apply_livestock_changes.js
 */
import 'dotenv/config';
import { pool } from '../db.js';

const FARM_ID = 'b914630d-55f0-4d54-9968-b3a2aa40626c';
const MANAGER_ID = 'e2524f66-51f5-4282-a18b-6c5a0e327f01';
const DRY = process.argv.includes('--dry-run');

const client = await pool.connect();
try {
  await client.query('BEGIN');

  // ── 1. Buffalo & goat ───────────────────────────────────────────────────────
  // Refuse to delete a group that has dependent records, so this can never take
  // real herd data with it.
  const groups = await client.query(
    `SELECT id, group_code, species FROM livestock_groups
     WHERE farm_id = $1 AND species IN ('Buffalo','Goats')`, [FARM_ID]);

  for (const g of groups.rows) {
    const dep = await client.query(`
      SELECT (SELECT COUNT(*) FROM livestock_animals    WHERE group_id = $1)::int AS animals,
             (SELECT COUNT(*) FROM livestock_production WHERE group_id = $1)::int AS production`, [g.id]);
    const { animals, production } = dep.rows[0];
    if (animals || production) {
      throw new Error(
        `${g.group_code} (${g.species}) has ${animals} animals and ${production} production rows — refusing to delete.`);
    }
    console.log(`  delete group  ${g.group_code.padEnd(14)} ${g.species}  (no dependents)`);
    if (!DRY) await client.query(`DELETE FROM livestock_groups WHERE id = $1`, [g.id]);
  }
  if (!groups.rows.length) console.log('  no Buffalo or Goat groups found — nothing to remove');

  // ── 2. Duck feeding advice ──────────────────────────────────────────────────
  // feed_requirements rows are what the advice engine iterates over; without a
  // duck row there is simply no duck card. Water is given as a real number (not
  // "Configurable") so the card can show litres rather than asking for a base.
  const existing = await client.query(
    `SELECT id FROM feed_requirements
     WHERE farm_id = $1 AND LOWER(animal_type) = 'duck'`, [FARM_ID]);

  if (existing.rows.length) {
    console.log('  duck feed requirement already present — leaving it alone');
  } else {
    console.log('  insert feed_requirement  Duck / Local Duck  4 kg/day, 16 liters/day');
    if (!DRY) {
      await client.query(`
        INSERT INTO feed_requirements
          (farm_id, animal_type, breed_or_variety, feed_type,
           daily_feed_amount, daily_water_requirement, unit, updated_by)
        VALUES ($1, 'Duck', 'Local Duck', 'Duck pellet, rice bran and greens',
                '4 kg/day', '16 liters/day', 'kg/day', $2)`,
        [FARM_ID, MANAGER_ID]);
    }
  }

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
