// Importing the sweep must not also start the every-minute schedule.
process.env.WORKFORCE_CRON_DISABLED = '1';

import '../loadEnv.js';
import { pool } from '../db.js';

/**
 * Answers one question: why is a task still showing its old status after the
 * shift ended?
 *
 * Nothing in the app derives a task's status on read - services/workforceCron.js
 * is the only thing that moves one on. When a sweep does not finish, every
 * screen keeps showing a stale "in progress" and there is nothing on any page
 * that says so. This prints the deadline, the database clock, and which pass
 * each task is waiting for, so a stuck row explains itself.
 *
 *   node scripts/check_shift_transitions.js                   # report only
 *   node scripts/check_shift_transitions.js --fix-shift-times # repair skewed deadlines
 *   node scripts/check_shift_transitions.js --catch-up        # ...then sweep, no emails
 *   node scripts/check_shift_transitions.js --days 30
 */

const FARM_TIME_ZONE = 'Asia/Colombo';
const GRACE_HOURS = 1;

const args = process.argv.slice(2);
const catchUp = args.includes('--catch-up');
const fixShiftTimes = args.includes('--fix-shift-times');
const days = Number(args[args.indexOf('--days') + 1]) || 14;

let failures = 0;
let warnings = 0;

const pass = (label, detail = '') => console.log(`  OK    ${label}${detail ? ` - ${detail}` : ''}`);
const warn = (label, detail = '') => {
  warnings += 1;
  console.log(`  WARN  ${label}${detail ? ` - ${detail}` : ''}`);
};
const fail = (label, detail = '') => {
  failures += 1;
  console.log(`  FAIL  ${label}${detail ? ` - ${detail}` : ''}`);
};

const local = (value) => (value ? new Date(value).toLocaleString('en-GB', { timeZone: FARM_TIME_ZONE }) : '-');

/**
 * What the sweep would do with every recent task, decided by the same
 * predicates services/workforceCron.js uses. Read-only.
 */
const explainTasks = async () => {
  const { rows } = await pool.query(`
    SELECT
      t.id, t.title, t.status, t.due_date::text AS due_date,
      LOWER(REPLACE(TRIM(t.status), ' ', '_')) AS norm_status,
      s.shift_name,
      t.shift_end_time,
      COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day') AS deadline,
      COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day') + ($2::int * INTERVAL '1 hour') AS grace_deadline,
      NOW() AS db_now,
      ROUND(EXTRACT(EPOCH FROM (NOW() - COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day'))) / 60)::int AS minutes_past_deadline,
      CASE
        WHEN LOWER(REPLACE(TRIM(t.status), ' ', '_')) IN ('todo','pending','assigned','accepted')
             AND COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day') < NOW()
          THEN 'pass 1 -> missed_shift'
        WHEN LOWER(REPLACE(TRIM(t.status), ' ', '_')) = 'in_progress'
             AND COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day') < NOW()
          THEN 'pass 2 -> work_pending_confirmation'
        WHEN LOWER(REPLACE(TRIM(t.status), ' ', '_')) = 'work_pending_confirmation'
             AND COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day') + ($2::int * INTERVAL '1 hour') < NOW()
          THEN 'pass 3 -> missed_shift'
        ELSE '-'
      END AS waiting_for
    FROM tasks t
    LEFT JOIN shifts s ON s.id = t.shift_id
    WHERE t.due_date >= (CURRENT_DATE - ($1::int * INTERVAL '1 day'))
    ORDER BY t.due_date DESC, t.created_at DESC
  `, [days, GRACE_HOURS]);

  const stuck = rows.filter((row) => row.waiting_for !== '-');

  console.table(rows.map((row) => ({
    task: String(row.title || '').slice(0, 24),
    shift: row.shift_name || '-',
    due: row.due_date,
    status: row.status,
    'shift end (local)': local(row.shift_end_time),
    'deadline (local)': local(row.deadline),
    'waiting for': row.waiting_for,
  })));

  if (rows.length > 0) {
    console.log(`  database time now: ${local(rows[0].db_now)} (${FARM_TIME_ZONE})`);
  }

  if (stuck.length === 0) {
    pass(`no task is waiting on a transition (${rows.length} task(s) in the last ${days} days)`);
  } else {
    const worst = Math.max(...stuck.map((row) => row.minutes_past_deadline || 0));
    fail(
      `${stuck.length} task(s) should already have moved on`,
      `oldest is ${worst} minute(s) past its deadline. The sweep is not completing.`
    );
  }

  return stuck;
};

const run = async () => {
  console.log(`\nShift transition check - grace period ${GRACE_HOURS}h, last ${days} days\n`);

  // --- 1. Preconditions -----------------------------------------------------
  // Everything else is downstream of these: an enum status column makes
  // LOWER(status) error out and kills every pass on its first query.
  console.log('Schema and clock');
  const { rows: columns } = await pool.query(`
    SELECT table_name, column_name, data_type, udt_name
    FROM information_schema.columns
    WHERE table_name IN ('tasks', 'shift_attendances')
      AND column_name IN ('status', 'shift_end_time', 'farm_id')
  `);

  const statusColumn = columns.find((c) => c.table_name === 'tasks' && c.column_name === 'status');
  if (!statusColumn) {
    fail('tasks.status missing');
  } else if (statusColumn.data_type === 'USER-DEFINED') {
    fail(
      `tasks.status is still the ${statusColumn.udt_name} enum`,
      'LOWER(status) errors on an enum, so every pass dies. Run smart_workforce_migration.js.'
    );
  } else {
    pass('tasks.status is text', statusColumn.data_type);
  }

  columns.some((c) => c.table_name === 'tasks' && c.column_name === 'shift_end_time')
    ? pass('tasks.shift_end_time present')
    : fail('tasks.shift_end_time missing', 'the sweep falls back to due_date + 1 day for every task');

  columns.some((c) => c.table_name === 'shift_attendances' && c.column_name === 'farm_id')
    ? pass('shift_attendances.farm_id present')
    : fail('shift_attendances.farm_id missing', 'marking a worker absent will throw mid-sweep');

  const { rows: clock } = await pool.query("SELECT current_setting('TimeZone') AS tz, NOW() AS now");
  if (clock[0].tz === FARM_TIME_ZONE) {
    pass('database timezone', clock[0].tz);
  } else {
    warn(
      `database timezone is ${clock[0].tz}, not ${FARM_TIME_ZONE}`,
      'shift times written before the AT TIME ZONE fix are stored against this zone'
    );
  }

  // --- 2. Status vocabulary -------------------------------------------------
  // Different endpoints write 'Pending', 'in_progress' and 'Waiting Manager
  // Approval'; this shows what is actually in the table.
  console.log('\nStatus values in use');
  const { rows: vocabulary } = await pool.query(
    'SELECT status, COUNT(*)::int AS tasks FROM tasks GROUP BY status ORDER BY 2 DESC'
  );
  console.table(vocabulary);

  // --- 3. What each task is waiting for ------------------------------------
  console.log('\nTasks and their deadlines');
  const stuck = await explainTasks();

  // --- 4. Is the sweep alive? ----------------------------------------------
  console.log('\nSweep liveness');
  const { rows: lastRun } = await pool.query(`
    SELECT created_at, new_status
    FROM task_timeline
    WHERE action = 'System Cron'
    ORDER BY created_at DESC
    LIMIT 1
  `);

  if (lastRun.length === 0) {
    warn('the sweep has never recorded a transition', 'no task_timeline row from System Cron');
  } else {
    const minutesAgo = Math.round((Date.now() - new Date(lastRun[0].created_at).getTime()) / 60000);
    if (stuck.length > 0) {
      warn(`last transition was ${minutesAgo} minute(s) ago`, 'but tasks are still waiting - the sweep is stalling');
    } else {
      pass(`last transition ${minutesAgo} minute(s) ago`, local(lastRun[0].created_at));
    }
  }

  // --- 5. Optional repair of skewed deadlines ------------------------------
  // Tasks created before the AT TIME ZONE fix stored 20:00 as 20:00 UTC, which
  // is 01:30 the next morning here - so their shift looks like it has not ended
  // yet and nothing transitions. This rewrites them from the shift's own times.
  // Opt-in only: it moves deadlines into the past, and the sweep that follows
  // will mark the unworked ones missed.
  if (fixShiftTimes) {
    console.log('\nRepairing shift times');
    const { rowCount } = await pool.query(`
      UPDATE tasks t
      SET shift_start_time = ((t.due_date + s.start_time) AT TIME ZONE $2),
          shift_end_time = ((t.due_date + s.end_time) AT TIME ZONE $2),
          updated_at = NOW()
      FROM shifts s
      WHERE s.id = t.shift_id
        AND t.due_date IS NOT NULL
        AND t.shift_end_time IS NOT NULL
        AND t.due_date >= (CURRENT_DATE - ($1::int * INTERVAL '1 day'))
        AND t.shift_end_time IS DISTINCT FROM ((t.due_date + s.end_time) AT TIME ZONE $2)
    `, [days, FARM_TIME_ZONE]);

    rowCount === 0
      ? pass('every shift time already matches its shift')
      : warn(`${rowCount} task(s) had their shift times corrected`, 'deadlines moved earlier');
  }

  // --- 6. Optional catch-up -------------------------------------------------
  if (catchUp) {
    console.log('\nCatching up (emails suppressed)');
    const { runWorkforceSweep } = await import('../services/workforceCron.js');
    const stats = await runWorkforceSweep({ reason: 'catch-up script', sendEmails: false });
    console.log(
      `  marked missed: ${stats.pass1}, awaiting evidence: ${stats.pass2}, `
      + `grace expired: ${stats.pass3}, errors: ${stats.errors}`
    );

    console.log('\nAfter the catch-up');
    failures = 0;
    warnings = 0;
    await explainTasks();
  } else if (stuck.length > 0) {
    console.log('\n  Re-run with --catch-up to sweep these now (no emails are sent).');
  } else if (!fixShiftTimes && clock[0].tz !== FARM_TIME_ZONE) {
    console.log(
      '\n  Deadlines above look late by the UTC offset? Those rows were written before the'
      + '\n  timezone fix. Re-run with --fix-shift-times --catch-up to correct and sweep them.'
    );
  }

  console.log(
    failures === 0
      ? `\nTask statuses are up to date.${warnings ? ` (${warnings} warning(s))` : ''}\n`
      : `\n${failures} problem(s) found.\n`
  );
  process.exitCode = failures === 0 ? 0 : 1;
};

run()
  .catch((err) => {
    console.error('Shift transition check failed:', err);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
