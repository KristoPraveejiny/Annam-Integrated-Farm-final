import { pool } from '../db.js';
import cron from 'node-cron';
import { sendEmail } from './emailService.js';

/**
 * The task state machine. Nothing else in the app moves a task on when its shift
 * ends - the read endpoints select the stored status as-is - so if a sweep does
 * not finish, every screen keeps showing a stale "in progress" forever. That is
 * why the passes below are isolated from each other, why the UPDATE happens
 * before any notification work, and why email can never block a transition.
 *
 *   assigned/pending, shift over            -> missed_shift
 *   in_progress, shift over                 -> work_pending_confirmation
 *   work_pending_confirmation, grace over   -> missed_shift
 */

// The grace period is one hour and lives here. tasks.grace_period_hours and
// farm_shift_settings.grace_period_hours exist but default to 12 and are
// deliberately not read - a single number is what the worker's email promises.
const GRACE_HOURS = 1;

// A task in any of these has either been worked on or is finished. Sweeping one
// would throw away a submission and disturb payroll, so every pass excludes them
// even if a future status literal wanders into a pass's own list.
const PROTECTED_STATUSES = [
  'waiting_manager_approval',
  'waiting_for_manager_approval',
  'evidence_uploaded',
  'late_submission',
  'approved',
  'rejected',
  'rework_requested',
  'done',
  'completed',
  'cancelled',
  'missed_shift',
];

// Status is written with different casing and spacing by different endpoints
// ('Pending', 'in_progress', 'Waiting Manager Approval'), so every comparison
// goes through the same normalisation - the SQL twin of normalizeTaskStatus in
// taskController.js.
const NORM = "LOWER(REPLACE(TRIM(t.status), ' ', '_'))";

// A task with no shift end falls back to the end of its due date, as before.
const DEADLINE = "COALESCE(t.shift_end_time, t.due_date + INTERVAL '1 day')";

/** Email is best-effort: a dead SMTP host must never cost a transition. */
async function safeEmail(enabled, args) {
  if (!enabled) return;
  try {
    await sendEmail(args);
  } catch (err) {
    console.warn('[workforce] email failed (ignored):', err.message);
  }
}

async function notify(userId, farmId, type, title, message) {
  await pool.query(`
    INSERT INTO notifications (user_id, farm_id, type, title, message, priority, channel)
    VALUES ($1, $2, $3, $4, $5, 'high', 'Dashboard')
  `, [userId, farmId, type, title, message]);
}

async function recordTimeline(taskId, previousStatus, newStatus, reason) {
  await pool.query(`
    INSERT INTO task_timeline (task_id, action, previous_status, new_status, reason)
    VALUES ($1, $2, $3, $4, $5)
  `, [taskId, 'System Cron', previousStatus, newStatus, reason]);
}

/**
 * The attendance day comes from Postgres rather than
 * `new Date(...).toISOString().slice(0, 10)`: an evening shift ending 20:00
 * local is a UTC timestamp on the following day, so the JS version filed the
 * absence against the wrong date. Same reasoning as the note in
 * revenueController.js.
 */
async function markAbsent(task) {
  if (!task.attendance_date) return;
  const existing = await pool.query(
    'SELECT id FROM shift_attendances WHERE worker_id = $1 AND date = $2::date AND shift_id = $3 LIMIT 1',
    [task.assigned_to_user_id, task.attendance_date, task.shift_id]
  );
  if (existing.rows.length > 0) return;

  await pool.query(`
    INSERT INTO shift_attendances (worker_id, date, shift_id, check_in_time, check_out_time, total_hours, shift_status, farm_id)
    VALUES ($1, $2::date, $3, NULL, NULL, 0, 'Absent', $4)
  `, [task.assigned_to_user_id, task.attendance_date, task.shift_id, task.farm_id]);
}

/** Tasks sitting in `fromStatuses` whose deadline (plus any grace) has passed. */
async function selectDue(fromStatuses, graceHours) {
  const result = await pool.query(`
    SELECT
      t.id, t.status, t.title, t.farm_id, t.shift_id,
      t.assigned_to_user_id, t.created_by_user_id,
      s.shift_name,
      u.email,
      ${DEADLINE}::date::text AS attendance_date
    FROM tasks t
    LEFT JOIN shifts s ON s.id = t.shift_id
    LEFT JOIN app_users u ON u.id = t.assigned_to_user_id
    WHERE ${NORM} = ANY($1::text[])
      AND ${NORM} <> ALL($2::text[])
      AND ${DEADLINE} + ($3::int * INTERVAL '1 hour') < NOW()
      -- A manager-reopened missed shift stays open until its reopen window ends.
      AND (t.evidence_reopened_until IS NULL OR t.evidence_reopened_until < NOW())
  `, [fromStatuses, PROTECTED_STATUSES, graceHours]);
  return result.rows;
}

/**
 * The authoritative step, and the first one: the row only moves if it is still
 * in one of the statuses we selected it for. A second sweep, or a worker who got
 * there first, loses the race and gets no duplicate notification.
 */
async function claim(taskId, fromStatuses, toStatus) {
  const result = await pool.query(`
    UPDATE tasks
    SET status = $2, updated_at = NOW()
    WHERE id = $1 AND LOWER(REPLACE(TRIM(status), ' ', '_')) = ANY($3::text[])
  `, [taskId, toStatus, fromStatuses]);
  return result.rowCount > 0;
}

/**
 * One pass. Each row is wrapped on its own, so a single bad task cannot stop the
 * rest of the pass, and a failing pass cannot stop the ones after it.
 */
async function runPass({ name, fromStatuses, toStatus, graceHours = 0, afterClaim }, stats) {
  let moved = 0;
  const due = await selectDue(fromStatuses, graceHours);

  for (const task of due) {
    try {
      if (!(await claim(task.id, fromStatuses, toStatus))) continue;
      moved += 1;
      console.log(`[workforce] ${name}: task ${task.id} -> ${toStatus}`);
      await afterClaim(task);
    } catch (err) {
      stats.errors += 1;
      console.error(`[workforce] ${name}: task ${task.id} failed after the status change:`, err.message);
    }
  }

  return moved;
}

let sweeping = false;

/**
 * Runs the three passes once. Never throws: callers (the schedule, the startup
 * run, the diagnostic script) only need the summary.
 *
 * `sendEmails: false` is for catching up on a backlog, where the transitions are
 * wanted but a burst of old "you missed your shift" mail is not.
 */
export async function runWorkforceSweep({ reason = 'cron', sendEmails = true } = {}) {
  const startedAt = Date.now();
  const stats = { reason, pass1: 0, pass2: 0, pass3: 0, errors: 0, ms: 0 };

  // 1. Never started, shift over -> missed_shift.
  try {
    stats.pass1 = await runPass({
      name: 'never-started',
      fromStatuses: ['todo', 'pending', 'assigned', 'accepted'],
      toStatus: 'missed_shift',
      afterClaim: async (task) => {
        await recordTimeline(task.id, task.status, 'missed_shift', 'Shift ended without worker starting');
        if (!task.assigned_to_user_id) return;

        const message = `You missed your shift for task: ${task.title}`;
        await notify(task.assigned_to_user_id, task.farm_id, 'MISSED_SHIFT', 'Missed Shift', message);
        await markAbsent(task);

        if (task.email) {
          void safeEmail(sendEmails, {
            to: task.email,
            subject: 'Missed Shift Notification',
            text: `${message}. The shift ended without the task being started.`,
            html: `<p>${message}. The shift ended without the task being started.</p>`,
          });
        }
      },
    }, stats);
  } catch (err) {
    stats.errors += 1;
    console.error('[workforce] never-started pass failed:', err.message);
  }

  // 2. Started but the shift is over -> the grace window opens.
  try {
    stats.pass2 = await runPass({
      name: 'shift-ended',
      fromStatuses: ['in_progress'],
      toStatus: 'work_pending_confirmation',
      afterClaim: async (task) => {
        await recordTimeline(task.id, 'in_progress', 'work_pending_confirmation', 'Shift ended, waiting for evidence');
        if (!task.assigned_to_user_id) return;

        const shift = task.shift_name ? `${task.shift_name} shift` : 'shift';
        const message = `Your ${shift} has ended. Please upload work evidence within the next ${GRACE_HOURS} hour for task: ${task.title}`;
        await notify(task.assigned_to_user_id, task.farm_id, 'PENDING_EVIDENCE', 'Evidence Required', message);

        if (task.email) {
          void safeEmail(sendEmails, {
            to: task.email,
            subject: `Action Required: Submit Task Evidence (${GRACE_HOURS} Hour Grace Period)`,
            text: message,
            html: `<p>${message}</p>`,
          });
        }
      },
    }, stats);
  } catch (err) {
    stats.errors += 1;
    console.error('[workforce] shift-ended pass failed:', err.message);
  }

  // 3. Grace window closed with no evidence -> missed_shift.
  try {
    stats.pass3 = await runPass({
      name: 'grace-expired',
      fromStatuses: ['work_pending_confirmation'],
      toStatus: 'missed_shift',
      graceHours: GRACE_HOURS,
      afterClaim: async (task) => {
        await recordTimeline(
          task.id,
          'work_pending_confirmation',
          'missed_shift',
          'Grace period ended without evidence submission'
        );

        if (task.assigned_to_user_id) {
          const message = `You missed your shift for task: ${task.title}. No evidence was uploaded within the ${GRACE_HOURS}-hour grace period.`;
          await notify(task.assigned_to_user_id, task.farm_id, 'MISSED_SHIFT', 'Missed Shift', message);
          await markAbsent(task);

          if (task.email) {
            void safeEmail(sendEmails, {
              to: task.email,
              subject: 'Shift Marked as Missed (Grace Period Expired)',
              text: message,
              html: `<p>${message}</p>`,
            });
          }
        }

        if (task.created_by_user_id) {
          await notify(
            task.created_by_user_id,
            task.farm_id,
            'MISSED_SHIFT',
            'Worker Failed to Upload Evidence',
            `Worker failed to upload evidence for task: ${task.title} within the ${GRACE_HOURS}-hour grace period.`
          );
        }
      },
    }, stats);
  } catch (err) {
    stats.errors += 1;
    console.error('[workforce] grace-expired pass failed:', err.message);
  }

  stats.ms = Date.now() - startedAt;
  console.log(
    `[workforce] sweep (${reason}): missed=${stats.pass1} awaiting-evidence=${stats.pass2} `
    + `grace-expired=${stats.pass3} errors=${stats.errors} in ${stats.ms}ms`
  );
  return stats;
}

/** One sweep at a time - a stalled run must not pile up behind itself. */
async function sweepOnce(reason) {
  if (sweeping) {
    console.warn('[workforce] previous sweep still running, skipping this tick');
    return null;
  }
  sweeping = true;
  try {
    return await runWorkforceSweep({ reason });
  } finally {
    sweeping = false;
  }
}

// The diagnostic script imports runWorkforceSweep to drive a catch-up by hand;
// it sets this so importing the module does not also start a schedule.
if (process.env.WORKFORCE_CRON_DISABLED !== '1') {
  cron.schedule('* * * * *', () => {
    void sweepOnce('cron');
  });

  // Catch up immediately on boot rather than leaving up to a minute of stale
  // statuses on every restart.
  void sweepOnce('startup');
}
