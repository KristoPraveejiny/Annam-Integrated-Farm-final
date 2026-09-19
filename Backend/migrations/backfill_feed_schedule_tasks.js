import { pool } from '../db.js';
import { createFeedTask } from '../controllers/feedScheduleController.js';

/**
 * Gives existing feeding schedules the `tasks` row they were created without.
 *
 * Attendance and salary are both driven off `tasks`, so a schedule with
 * task_id NULL can be completed but never paid. Schedules created before that
 * link existed are back-filled here.
 *
 * Only Planned schedules that already have both an assigned worker and a shift
 * qualify - a task needs a shift to produce a wage, and completed ones are
 * history. Anything skipped is listed so it can be fixed by re-creating it.
 *
 * Safe to run more than once: rows that already have a task are ignored.
 */
const run = async () => {
  try {
    const { rows } = await pool.query(`
      SELECT s.id, s.farm_id, s.livestock_id, s.feed_type, s.feed_amount, s.notes,
             s.scheduled_date, s.assigned_worker_id, s.shift_id, s.created_by,
             sh.shift_name, sh.start_time, sh.end_time
        FROM feed_schedules s
        LEFT JOIN shifts sh ON sh.id = s.shift_id
       WHERE s.task_id IS NULL AND lower(s.status) = 'planned'
    `);

    let created = 0;
    const skipped = [];

    for (const row of rows) {
      if (!row.assigned_worker_id || !row.shift_id) {
        skipped.push(`${row.id} (${!row.assigned_worker_id ? 'no worker' : 'no shift'})`);
        continue;
      }
      const taskId = await createFeedTask(row.id, {
        farmId: row.farm_id,
        livestockId: row.livestock_id,
        feedType: row.feed_type,
        feedAmount: row.feed_amount,
        shift: { id: row.shift_id, shift_name: row.shift_name, start_time: row.start_time, end_time: row.end_time },
        scheduledDate: row.scheduled_date ? row.scheduled_date.toISOString().slice(0, 10) : null,
        assignedWorkerId: row.assigned_worker_id,
        notes: row.notes,
        createdBy: row.created_by,
      });
      if (taskId) created += 1;
      else skipped.push(`${row.id} (task insert failed)`);
    }

    console.log(`Created ${created} task(s) for existing feed schedules.`);
    if (skipped.length) {
      console.log(`Skipped ${skipped.length}: these cannot earn attendance or salary until re-created with a worker and shift.`);
      skipped.forEach((line) => console.log('  - ' + line));
    }
  } catch (error) {
    console.error('Backfill failed:', error.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
};

run();
