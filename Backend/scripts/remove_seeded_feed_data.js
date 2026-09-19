import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../db.js';

/**
 * One-off: removes the ration-template feed schedules that seed_livestock_history.js
 * created, together with the feeding history generated against them.
 *
 * Those rows are not real assignments - no scheduled_date, no shift, no backing
 * task - so they can never be completed for attendance or pay, and they crowded
 * out the genuine feedings in the worker's task list.
 *
 * Targets are identified by that shape rather than by a hard-coded id list, and
 * the whole thing aborts unless the counts are what we expect, so a schedule
 * created through the app can never be caught by it.
 *
 * Everything deleted is written to backup-seeded-feed-data.json first.
 */
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BACKUP_PATH = path.join(__dirname, '..', 'backup-seeded-feed-data.json');

const EXPECTED_SCHEDULES = 10;
const EXPECTED_LOGS = 900;

const run = async () => {
  const client = await pool.connect();
  try {
    const schedules = await client.query(`
      SELECT * FROM feed_schedules
       WHERE shift_id IS NULL AND task_id IS NULL AND scheduled_date IS NULL
       ORDER BY created_at
    `);
    const ids = schedules.rows.map((row) => row.id);

    if (ids.length === 0) {
      console.log('Nothing to remove - no template schedules found.');
      return;
    }

    const logs = await client.query(
      'SELECT * FROM feed_logs WHERE feed_schedule_id = ANY($1::uuid[]) ORDER BY completion_time',
      [ids],
    );

    console.log(`Found ${schedules.rowCount} template schedule(s) and ${logs.rowCount} linked feed log(s).`);

    if (schedules.rowCount !== EXPECTED_SCHEDULES || logs.rowCount !== EXPECTED_LOGS) {
      console.error(
        `Refusing to delete: expected ${EXPECTED_SCHEDULES} schedules and ${EXPECTED_LOGS} logs. ` +
        'Re-check the data before running this again.',
      );
      process.exitCode = 1;
      return;
    }

    fs.writeFileSync(
      BACKUP_PATH,
      JSON.stringify({ takenAt: new Date().toISOString(), schedules: schedules.rows, logs: logs.rows }, null, 2),
      'utf8',
    );
    console.log(`Backup written to ${BACKUP_PATH} (${(fs.statSync(BACKUP_PATH).size / 1024).toFixed(0)} KB).`);

    await client.query('BEGIN');

    // Logs first: feed_logs.feed_schedule_id is ON DELETE SET NULL, so removing
    // the schedules first would orphan these rows instead of deleting them.
    const deletedLogs = await client.query('DELETE FROM feed_logs WHERE feed_schedule_id = ANY($1::uuid[])', [ids]);
    const deletedSchedules = await client.query('DELETE FROM feed_schedules WHERE id = ANY($1::uuid[])', [ids]);

    if (deletedLogs.rowCount !== EXPECTED_LOGS || deletedSchedules.rowCount !== EXPECTED_SCHEDULES) {
      throw new Error(`Unexpected delete counts: ${deletedSchedules.rowCount} schedules, ${deletedLogs.rowCount} logs`);
    }

    await client.query('COMMIT');
    console.log(`Deleted ${deletedSchedules.rowCount} schedule(s) and ${deletedLogs.rowCount} feed log(s).`);

    const remaining = await client.query(
      'SELECT (SELECT count(*) FROM feed_schedules) AS schedules, (SELECT count(*) FROM feed_logs) AS logs',
    );
    console.log(`Remaining: ${remaining.rows[0].schedules} schedule(s), ${remaining.rows[0].logs} feed log(s).`);
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Removal failed, rolled back:', error.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
};

run();
