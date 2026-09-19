import { pool } from '../db.js';
import { parseAmount } from '../controllers/feedScheduleController.js';

/**
 * Brings existing feed_schedules rows onto the workflow the app now uses.
 *
 * Two problems with the rows the seed script created:
 *
 * 1. status = 'Active', a value no summary counts - such a schedule showed up
 *    as neither pending nor missed, and the worker task list treats 'Planned'
 *    as the actionable state. Folded into 'Planned'.
 * 2. feed_amount / water_requirement are free text ('12-38 kg'), previously
 *    read with a non-digit strip that turned that range into 1238. The parsed
 *    value and unit are back-filled into the numeric columns so completions
 *    record a sane requirement. The text stays exactly as it was.
 *
 * Safe to run more than once: only untouched rows are updated.
 */
const run = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const statusResult = await client.query(`
      UPDATE feed_schedules
         SET status = 'Planned', updated_at = NOW()
       WHERE lower(status) = 'active'
      RETURNING id
    `);
    console.log(`Normalized ${statusResult.rowCount} schedule(s) from 'Active' to 'Planned'.`);

    const rows = await client.query(`
      SELECT id, feed_amount, water_requirement
        FROM feed_schedules
       WHERE feed_amount_value IS NULL OR water_amount_value IS NULL
    `);

    for (const row of rows.rows) {
      const feed = parseAmount(row.feed_amount);
      const water = parseAmount(row.water_requirement);
      await client.query(
        `UPDATE feed_schedules
            SET feed_amount_value = $1, feed_amount_unit = $2,
                water_amount_value = $3, water_amount_unit = $4
          WHERE id = $5`,
        [feed.value, feed.unit || null, water.value, water.unit || null, row.id],
      );
    }
    console.log(`Back-filled numeric amounts for ${rows.rowCount} schedule(s).`);

    await client.query('COMMIT');
    console.log('feed_schedules normalization complete.');
  } catch (error) {
    await client.query('ROLLBACK');
    console.error('Migration failed, rolled back:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

run();
