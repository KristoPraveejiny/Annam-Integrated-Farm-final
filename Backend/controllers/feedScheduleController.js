import { pool } from '../db.js';

// A shift's times are wall-clock time on the farm. Written bare they are cast
// using whatever timezone the database session runs in, which on a UTC server
// puts an evening feeding's deadline 5.5 hours late and delays the missed-shift
// sweep with it. Same constant and same reason as in taskController.js.
const FARM_TIME_ZONE = 'Asia/Colombo';

async function ensureFeedSchedulesTable() {
  await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS feed_schedules (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
      livestock_id UUID NOT NULL REFERENCES livestock_animals(id) ON DELETE CASCADE,
      feed_type TEXT NOT NULL,
      feed_amount TEXT NOT NULL,
      water_requirement TEXT NOT NULL,
      scheduled_time TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Planned',
      assigned_worker_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
      task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
      created_by UUID REFERENCES app_users(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
<<<<<<< HEAD

  try {
    await pool.query(`ALTER TABLE feed_schedules ADD COLUMN assigned_worker_id UUID REFERENCES app_users(id) ON DELETE SET NULL`);
  } catch (err) {
    // Column might already exist
  }

  try {
    await pool.query(`ALTER TABLE feed_schedules ADD COLUMN task_id UUID REFERENCES tasks(id) ON DELETE SET NULL`);
  } catch (err) {
    // Column might already exist
  }

  // The original columns store amounts as free text ('28 kg', '12-38 kg'), which
  // cannot be summed or compared. These hold the parsed numeric value and its
  // unit alongside the text, so reports stop relying on string scraping. The
  // text columns stay authoritative for display and untouched for old rows.
  await pool.query(`
    ALTER TABLE feed_schedules
      ADD COLUMN IF NOT EXISTS scheduled_date DATE,
      ADD COLUMN IF NOT EXISTS notes TEXT,
      ADD COLUMN IF NOT EXISTS feed_amount_value NUMERIC(10,2),
      ADD COLUMN IF NOT EXISTS feed_amount_unit TEXT,
      ADD COLUMN IF NOT EXISTS water_amount_value NUMERIC(10,2),
      ADD COLUMN IF NOT EXISTS water_amount_unit TEXT
  `);

  // Feedings are assigned by work shift, the same way crop tasks are, so the
  // schedule points at the shift rather than storing a bare clock time.
  try {
    await pool.query(`ALTER TABLE feed_schedules ADD COLUMN IF NOT EXISTS shift_id UUID REFERENCES shifts(id) ON DELETE SET NULL`);
  } catch (err) {
    // The shifts table may not exist on a fresh install; the text
    // scheduled_time still carries the session name in that case.
    console.warn('feed_schedules.shift_id not added:', err.message);
  }

  await pool.query(`
    CREATE INDEX IF NOT EXISTS feed_schedules_worker_idx
      ON feed_schedules (farm_id, assigned_worker_id)
  `);

=======
>>>>>>> 82308c579bae6581852f08a5a4416c7b329eccba
  await pool.query(`
    CREATE TABLE IF NOT EXISTS feed_logs (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      farm_id UUID NOT NULL REFERENCES farms(id) ON DELETE CASCADE,
      livestock_id UUID NOT NULL REFERENCES livestock_animals(id) ON DELETE CASCADE,
      feed_schedule_id UUID REFERENCES feed_schedules(id) ON DELETE SET NULL,
      task_id UUID REFERENCES tasks(id) ON DELETE SET NULL,
      feeding_session TEXT NOT NULL,
      scheduled_time TEXT,
      completion_time TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      feed_required NUMERIC(10,2) NOT NULL DEFAULT 0,
      feed_given NUMERIC(10,2) NOT NULL DEFAULT 0,
      water_required NUMERIC(10,2) NOT NULL DEFAULT 0,
      water_given NUMERIC(10,2) NOT NULL DEFAULT 0,
      difference_feed NUMERIC(10,2) NOT NULL DEFAULT 0,
      difference_water NUMERIC(10,2) NOT NULL DEFAULT 0,
      worker_id UUID REFERENCES app_users(id) ON DELETE SET NULL,
      notes TEXT,
      image_url TEXT,
      appetite TEXT,
      health_observation TEXT,
      status TEXT NOT NULL DEFAULT 'Completed',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
}

/**
 * The farm this user is actually authorised for - a membership row, or a farm
 * they own. Nothing else.
 *
 * This deliberately does NOT fall back to "the most recent feed row" or "the
 * oldest farm" the way it used to: those fallbacks handed a user with no farm
 * association somebody else's data, for reads and writes alike. A user with no
 * farm now resolves to null, and every caller turns that into an empty list or
 * an explicit error.
 */
export async function resolveFeedFarmId(userId) {
  if (!userId) return null;

  const membership = await pool.query(
    'SELECT farm_id FROM farm_memberships WHERE user_id = $1 LIMIT 1',
    [userId],
  );
  if (membership.rows.length > 0 && membership.rows[0].farm_id) {
    return membership.rows[0].farm_id;
  }

  const owned = await pool.query(
    'SELECT id FROM farms WHERE owner_user_id = $1 LIMIT 1',
    [userId],
  );
  if (owned.rows.length > 0) {
    return owned.rows[0].id;
  }

  return null;
}

const NO_FARM_MESSAGE = 'Your account is not linked to a farm. Ask an administrator to add you to one.';

/**
 * Reads a feed/water amount written as free text into a number plus a unit.
 *
 * The previous approach - String(x).replace(/[^\d.]/g, '') - turned the range
 * '12-38 kg' into 1238, silently recording a 1238 kg requirement. This parses
 * explicitly instead:
 *   '28 kg'     -> { value: 28,  unit: 'kg', isRange: false }
 *   '12-38 kg'  -> { value: 25,  unit: 'kg', isRange: true }   (midpoint)
 *   '52 L'      -> { value: 52,  unit: 'L' }
 *   ''/garbage  -> { value: 0,   unit: '' }
 * A range keeps both ends so callers can show '12-38' while summing the midpoint.
 */
export function parseAmount(input) {
  const text = String(input ?? '').trim();
  if (!text) return { value: 0, unit: '', isRange: false, min: 0, max: 0 };

  const range = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|to)\s*(\d+(?:\.\d+)?)/i);
  if (range) {
    const min = Number(range[1]);
    const max = Number(range[2]);
    const unit = text.slice(range[0].length + text.indexOf(range[0])).trim();
    return { value: (min + max) / 2, unit, isRange: true, min, max };
  }

  const single = text.match(/(\d+(?:\.\d+)?)/);
  if (!single) return { value: 0, unit: text, isRange: false, min: 0, max: 0 };

  const value = Number(single[1]);
  const unit = text.slice(text.indexOf(single[1]) + single[1].length).trim();
  return { value, unit, isRange: false, min: value, max: value };
}

/**
 * The numeric requirement for a schedule: the parsed column when the row has
 * one, otherwise a safe parse of the legacy text. Old rows keep working.
 */
function scheduleAmounts(schedule) {
  const feed = schedule.feed_amount_value != null
    ? { value: Number(schedule.feed_amount_value), unit: schedule.feed_amount_unit || '' }
    : parseAmount(schedule.feed_amount);
  const water = schedule.water_amount_value != null
    ? { value: Number(schedule.water_amount_value), unit: schedule.water_amount_unit || '' }
    : parseAmount(schedule.water_requirement);
  return { feedRequired: feed.value, waterRequired: water.value };
}

/** True when the user is a member of (or owns) the given farm. */
async function isFarmMember(userId, farmId) {
  const result = await pool.query(
    `SELECT 1
       FROM farm_memberships
      WHERE user_id = $1 AND farm_id = $2
      UNION ALL
     SELECT 1 FROM farms WHERE id = $2 AND owner_user_id = $1
      LIMIT 1`,
    [userId, farmId],
  );
  return result.rowCount > 0;
}

const MANAGER_ROLES = ['farm_manager', 'super_admin', 'admin'];

/**
 * The shift a feeding belongs to, checked against the caller's farm.
 *
 * Returns the row plus the readable label stored in scheduled_time
 * ('Morning 06:00'), which matches the format the existing seeded rows use so
 * old and new schedules render the same way.
 */
async function resolveShift(shiftId, farmId) {
  if (!shiftId) return null;
  const result = await pool.query(
    'SELECT id, shift_name, start_time FROM shifts WHERE id = $1 AND farm_id = $2',
    [shiftId, farmId],
  );
  if (result.rowCount === 0) return null;
  const shift = result.rows[0];
  return {
    ...shift,
    label: `${shift.shift_name} ${String(shift.start_time || '').slice(0, 5)}`.trim(),
  };
}

/**
 * The feed type for an animal, taken from the farm's own feed requirements
 * rather than asked for again on every schedule.
 *
 * The manager already maintains "Cow / Standard -> Balanced cattle feed" under
 * Feed Requirements, so re-typing it per feeding is duplicate data entry that
 * can only drift. Matching is on the group's species and breed, with a small
 * synonym map because requirements say 'Cow'/'Hen' while groups say
 * 'Cattle'/'Poultry - Layer'.
 */
const SPECIES_SYNONYMS = {
  cow: ['cattle', 'cow'],
  hen: ['poultry', 'hen', 'chicken'],
  duck: ['duck'],
  goat: ['goat'],
};

async function deriveFeedType(livestockId, farmId) {
  const animal = await pool.query(
    `SELECT g.species, g.breed
       FROM livestock_animals a
       LEFT JOIN livestock_groups g ON g.id = a.group_id
      WHERE a.id = $1 AND a.farm_id = $2`,
    [livestockId, farmId],
  );
  const species = String(animal.rows[0]?.species || '');
  const breed = String(animal.rows[0]?.breed || '');
  const haystack = `${species} ${breed}`.toLowerCase();

  const requirements = await pool.query(
    'SELECT animal_type, breed_or_variety, feed_type FROM feed_requirements WHERE farm_id = $1',
    [farmId],
  );

  // A breed match ('Layer', 'Broiler', 'Local Duck') is more specific than an
  // animal-type match, so it wins.
  const byBreed = requirements.rows.find((row) => {
    const variety = String(row.breed_or_variety || '').trim().toLowerCase();
    return variety && variety !== 'standard' && haystack.includes(variety);
  });
  if (byBreed) return byBreed.feed_type;

  const bySpecies = requirements.rows.find((row) => {
    const type = String(row.animal_type || '').trim().toLowerCase();
    const words = SPECIES_SYNONYMS[type] || [type];
    return words.some((word) => word && haystack.includes(word));
  });
  if (bySpecies) return bySpecies.feed_type;

  return species || 'Scheduled feeding';
}

/**
 * The three statuses the workflow and the summaries agree on.
 *
 * 'Active' exists on rows created by the seed script and is counted by nothing,
 * so it is folded into 'Planned' rather than left invisible. Anything else is
 * rejected, which is what keeps the status column from drifting again.
 */
const SCHEDULE_STATUSES = ['Planned', 'Completed', 'Missed'];

function normalizeStatus(status) {
  if (!status) return null;
  const value = String(status).trim().toLowerCase();
  if (value === 'active') return 'Planned';
  return SCHEDULE_STATUSES.find(allowed => allowed.toLowerCase() === value) || null;
}

/**
 * Backs a feeding schedule with a real row in `tasks`, so a completed feeding
 * earns attendance and salary exactly the way a crop task does.
 *
 * Everything downstream - shift_attendances, salary_ledger, monthly payroll -
 * is driven off `tasks`, keyed on shift_id + the approved percentage. A feeding
 * with no task row is invisible to all of it, which is why task_id used to be
 * hard-coded NULL and feeding work was never paid.
 *
 * The column list mirrors createTask (taskController.js:689-713) so both kinds
 * of task look identical to the review, attendance and payroll code.
 */
export async function createFeedTask(scheduleId, details) {
  const {
    farmId, livestockId, feedType, feedAmount, shift,
    scheduledDate, assignedWorkerId, notes, createdBy,
  } = details;

  if (!assignedWorkerId) return null;

  try {
    const animal = await pool.query(
      `SELECT a.tag_code, a.group_id, g.species
         FROM livestock_animals a
         LEFT JOIN livestock_groups g ON g.id = a.group_id
        WHERE a.id = $1`,
      [livestockId],
    );
    const tag = animal.rows[0]?.tag_code || 'livestock';
    const groupId = animal.rows[0]?.group_id || null;
    const dueDate = scheduledDate || new Date().toISOString().slice(0, 10);

    const task = await pool.query(
      `
        INSERT INTO tasks
          (farm_id, title, description, crop_cycle_id, livestock_group_id, assigned_to_user_id,
           created_by_user_id, priority, due_date, status, shift_id, session,
           shift_start_time, shift_end_time)
        VALUES ($1, $2, $3, NULL, $4, $5, $6, 'medium', $7, 'Pending', $8, $9,
                CASE WHEN $10::time IS NOT NULL THEN (($7::date + $10::time) AT TIME ZONE '${FARM_TIME_ZONE}') ELSE NULL END,
                CASE WHEN $11::time IS NOT NULL THEN (($7::date + $11::time) AT TIME ZONE '${FARM_TIME_ZONE}') ELSE NULL END)
        RETURNING id
      `,
      [
        farmId,
        `Feeding: ${tag}`,
        [feedType, feedAmount, notes].filter(Boolean).join(' • '),
        groupId,
        assignedWorkerId,
        createdBy,
        dueDate,
        shift.id,
        String(shift.shift_name || '').trim().toLowerCase(),
        shift.start_time || null,
        shift.end_time || null,
      ],
    );

    const taskId = task.rows[0].id;
    await pool.query('UPDATE feed_schedules SET task_id = $1 WHERE id = $2', [taskId, scheduleId]);

    await pool.query(
      `INSERT INTO notifications (user_id, farm_id, type, title, message, priority)
       VALUES ($1, $2, 'TASK_ASSIGNED', 'New Feeding Task', $3, 'high')`,
      [assignedWorkerId, farmId, `You have a ${shift.shift_name} feeding for ${tag}.`],
    );

    return taskId;
  } catch (error) {
    // A schedule without its task row is still usable for planning, so this
    // must not fail the whole request - but it does mean no pay, so log loudly.
    console.error('Failed to create the task behind a feed schedule:', error);
    return null;
  }
}

// One shape for every schedule read, so the manager table and the worker's task
// list cannot drift apart in what they expose.
const SCHEDULE_SELECT = `
  SELECT s.id, s.livestock_id AS "livestockId", a.tag_code AS "animalTag",
         g.species AS "animalType",
         s.feed_type AS "feedType", s.feed_amount AS "feedAmount",
         s.feed_amount_value AS "feedAmountValue", s.feed_amount_unit AS "feedAmountUnit",
         s.water_requirement AS "waterRequirement",
         s.water_amount_value AS "waterAmountValue", s.water_amount_unit AS "waterAmountUnit",
         s.scheduled_date AS "scheduledDate", s.scheduled_time AS "scheduledTime",
         s.shift_id AS "shiftId", sh.shift_name AS "shiftName",
         sh.start_time AS "shiftStart", sh.end_time AS "shiftEnd",
         s.notes, s.status,
         s.assigned_worker_id AS "assignedWorkerId", u.full_name AS "assignedWorkerName",
         s.task_id AS "taskId",
         s.created_at AS "createdAt", s.updated_at AS "updatedAt"
  FROM feed_schedules s
  LEFT JOIN livestock_animals a ON a.id = s.livestock_id
  LEFT JOIN livestock_groups g ON g.id = a.group_id
  LEFT JOIN app_users u ON u.id = s.assigned_worker_id
  LEFT JOIN shifts sh ON sh.id = s.shift_id
`;

// Undated legacy rows sort last rather than being dropped by the ordering.
const SCHEDULE_ORDER = `ORDER BY s.scheduled_date DESC NULLS LAST, s.scheduled_time ASC, s.created_at DESC`;

ensureFeedSchedulesTable().catch((error) => {
  console.error('Failed to ensure feed_schedules table exists:', error);
});

export async function getFeedSchedules(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.json([]);
    }
    const result = await pool.query(`${SCHEDULE_SELECT} WHERE s.farm_id = $1 ${SCHEDULE_ORDER}`, [farmId]);
    res.json(result.rows);
  } catch (error) {
    console.error('Failed to fetch feed schedules:', error);
    res.status(500).json({ error: 'Failed to fetch feed schedules' });
  }
}

/**
 * The signed-in worker's own feeding tasks.
 *
 * The worker id comes from the verified token, never from the query string, so
 * one worker cannot read another's tasks by guessing an id.
 */
export async function getMyFeedTasks(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.json([]);
    }
    const result = await pool.query(
      `${SCHEDULE_SELECT} WHERE s.farm_id = $1 AND s.assigned_worker_id = $2 ${SCHEDULE_ORDER}`,
      [farmId, req.user.userId],
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Failed to fetch feed tasks:', error);
    res.status(500).json({ error: 'Failed to fetch your feeding tasks' });
  }
}

/**
 * A feeding is planned, so it cannot be dated before today - nobody can go and
 * feed an animal yesterday, and a backdated row lands in the worker's list
 * already overdue. The form blocks it too, but the form is a convenience and
 * this is the guarantee. `earliest` lets an existing schedule keep a date that
 * has since passed, so its notes or worker can still be corrected.
 *
 * Returns the date to store, or null when it has answered the request itself.
 */
async function validateScheduledDate(res, scheduledDate, earliest = null) {
  if (!scheduledDate) return undefined;

  const date = String(scheduledDate).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(new Date(date).getTime())) {
    res.status(400).json({ error: 'Invalid feeding date' });
    return null;
  }

  // Not CURRENT_DATE: on a UTC database that is still yesterday for the first
  // 5.5 hours of every Sri Lankan day, so a manager working late at night would
  // be allowed to pick a date the form had already greyed out.
  const todayRes = await pool.query(
    `SELECT (NOW() AT TIME ZONE '${FARM_TIME_ZONE}')::date::text AS today`
  );
  const floor = earliest && earliest < todayRes.rows[0].today ? earliest : todayRes.rows[0].today;

  if (date < floor) {
    res.status(400).json({ error: 'Feeding date cannot be earlier than today.' });
    return null;
  }

  return date;
}

export async function createFeedSchedule(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }
    const {
      livestockId, feedAmount, waterRequirement,
      scheduledDate, shiftId, assignedWorkerId, notes,
    } = req.body;

    if (!livestockId || !feedAmount || !waterRequirement) {
      return res.status(400).json({ error: 'Missing required schedule fields' });
    }

    const plannedDate = await validateScheduledDate(res, scheduledDate);
    if (plannedDate === null) return;

    // The animal has to belong to this farm - otherwise a manager could attach a
    // schedule to another farm's livestock by posting its id.
    const animal = await pool.query(
      'SELECT id FROM livestock_animals WHERE id = $1 AND farm_id = $2',
      [livestockId, farmId],
    );
    if (animal.rowCount === 0) {
      return res.status(400).json({ error: 'That animal does not belong to your farm' });
    }

    if (assignedWorkerId && !(await isFarmMember(assignedWorkerId, farmId))) {
      return res.status(400).json({ error: 'That worker is not a member of your farm' });
    }

    const shift = await resolveShift(shiftId, farmId);
    if (!shift) {
      return res.status(400).json({ error: 'Select a work shift for this feeding' });
    }

    // Taken from the farm's Feed Requirements instead of being typed again per
    // feeding, so the two can never disagree.
    const feedType = await deriveFeedType(livestockId, farmId);
    const feed = parseAmount(feedAmount);
    const water = parseAmount(waterRequirement);

    const result = await pool.query(
      `
        INSERT INTO feed_schedules (
          farm_id, livestock_id, feed_type, feed_amount, water_requirement,
          feed_amount_value, feed_amount_unit, water_amount_value, water_amount_unit,
          scheduled_date, scheduled_time, shift_id, status, assigned_worker_id, task_id, notes, created_by
        )
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,'Planned',$13,NULL,$14,$15)
        RETURNING id
      `,
      [
        farmId, livestockId, feedType, String(feedAmount), String(waterRequirement),
        feed.value, feed.unit || null, water.value, water.unit || null,
        plannedDate || null, shift.label, shift.id,
        assignedWorkerId || null, notes || null, req.user.userId,
      ],
    );

    // Read it back through the shared projection so the client gets exactly the
    // same shape the list endpoints return, worker name included.
    await createFeedTask(result.rows[0].id, {
      farmId,
      livestockId,
      feedType,
      feedAmount,
      shift,
      scheduledDate: plannedDate,
      assignedWorkerId,
      notes,
      createdBy: req.user.userId,
    });

    const created = await pool.query(`${SCHEDULE_SELECT} WHERE s.id = $1`, [result.rows[0].id]);
    res.status(201).json(created.rows[0]);
  } catch (error) {
    console.error('Failed to create feed schedule:', error);
    res.status(500).json({ error: 'Failed to create feed schedule' });
  }
}

export async function updateFeedSchedule(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }
    const { id } = req.params;
    const {
      livestockId, feedAmount, waterRequirement,
      scheduledDate, shiftId, assignedWorkerId, notes, status,
    } = req.body;

    const existing = await pool.query(
      'SELECT * FROM feed_schedules WHERE id = $1 AND farm_id = $2',
      [id, farmId],
    );
    if (existing.rowCount === 0) {
      return res.status(404).json({ error: 'Feed schedule not found' });
    }
    if (String(existing.rows[0].status).toLowerCase() === 'completed') {
      return res.status(409).json({ error: 'A completed feeding cannot be edited' });
    }

    // The date it already carries is its own floor, so a feeding planned for a
    // day that has since passed can still have its worker or notes corrected -
    // it just cannot be pushed further back.
    const currentDate = existing.rows[0].scheduled_date
      ? new Date(existing.rows[0].scheduled_date).toISOString().slice(0, 10)
      : null;
    const plannedDate = await validateScheduledDate(res, scheduledDate, currentDate);
    if (plannedDate === null) return;

    if (livestockId) {
      const animal = await pool.query(
        'SELECT id FROM livestock_animals WHERE id = $1 AND farm_id = $2',
        [livestockId, farmId],
      );
      if (animal.rowCount === 0) {
        return res.status(400).json({ error: 'That animal does not belong to your farm' });
      }
    }
    if (assignedWorkerId && !(await isFarmMember(assignedWorkerId, farmId))) {
      return res.status(400).json({ error: 'That worker is not a member of your farm' });
    }

    const shift = shiftId ? await resolveShift(shiftId, farmId) : null;
    if (shiftId && !shift) {
      return res.status(400).json({ error: 'That shift does not belong to your farm' });
    }

    // Moving the feeding to another animal re-derives the feed type, so it
    // keeps matching the farm's Feed Requirements.
    const feedType = livestockId ? await deriveFeedType(livestockId, farmId) : null;
    const feed = feedAmount === undefined ? null : parseAmount(feedAmount);
    const water = waterRequirement === undefined ? null : parseAmount(waterRequirement);

    // COALESCE so an omitted field keeps its value instead of being nulled -
    // the same partial-update style updateField uses.
    await pool.query(
      `
        UPDATE feed_schedules SET
          livestock_id = COALESCE($1, livestock_id),
          feed_type = COALESCE($2, feed_type),
          feed_amount = COALESCE($3, feed_amount),
          water_requirement = COALESCE($4, water_requirement),
          feed_amount_value = COALESCE($5, feed_amount_value),
          feed_amount_unit = COALESCE($6, feed_amount_unit),
          water_amount_value = COALESCE($7, water_amount_value),
          water_amount_unit = COALESCE($8, water_amount_unit),
          scheduled_date = COALESCE($9, scheduled_date),
          scheduled_time = COALESCE($10, scheduled_time),
          shift_id = COALESCE($11, shift_id),
          assigned_worker_id = COALESCE($12, assigned_worker_id),
          notes = COALESCE($13, notes),
          status = COALESCE($14, status),
          updated_at = NOW()
        WHERE id = $15 AND farm_id = $16
      `,
      [
        livestockId || null, feedType || null,
        feedAmount === undefined ? null : String(feedAmount),
        waterRequirement === undefined ? null : String(waterRequirement),
        feed ? feed.value : null, feed ? (feed.unit || null) : null,
        water ? water.value : null, water ? (water.unit || null) : null,
        plannedDate || null, shift ? shift.label : null, shift ? shift.id : null,
        assignedWorkerId || null, notes ?? null, normalizeStatus(status), id, farmId,
      ],
    );

    const updated = await pool.query(`${SCHEDULE_SELECT} WHERE s.id = $1`, [id]);

    // Keep the backing task aligned, so the worker's task list, the shift the
    // attendance row lands on and the wage all follow the edit.
    if (existing.rows[0].task_id) {
      await pool.query(
        `
          UPDATE tasks SET
            assigned_to_user_id = COALESCE($2, assigned_to_user_id),
            shift_id = COALESCE($3, shift_id),
            session = COALESCE($4, session),
            due_date = COALESCE($5::date, due_date),
            shift_start_time = CASE WHEN $6::time IS NOT NULL THEN ((COALESCE($5::date, due_date) + $6::time) AT TIME ZONE '${FARM_TIME_ZONE}') ELSE shift_start_time END,
            shift_end_time = CASE WHEN $7::time IS NOT NULL THEN ((COALESCE($5::date, due_date) + $7::time) AT TIME ZONE '${FARM_TIME_ZONE}') ELSE shift_end_time END,
            updated_at = NOW()
          WHERE id = $1 AND farm_id = $8
        `,
        [
          existing.rows[0].task_id,
          assignedWorkerId || null,
          shift ? shift.id : null,
          shift ? String(shift.shift_name || '').trim().toLowerCase() : null,
          plannedDate || null,
          shift ? shift.start_time : null,
          shift ? shift.end_time : null,
          farmId,
        ],
      );
    }

    res.json(updated.rows[0]);
  } catch (error) {
    console.error('Failed to update feed schedule:', error);
    res.status(500).json({ error: 'Failed to update feed schedule' });
  }
}

export async function deleteFeedSchedule(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }
    const { id } = req.params;

    // feed_logs.feed_schedule_id is ON DELETE SET NULL, so deleting a completed
    // schedule would orphan its log. Completed feedings are history - keep them.
    const existing = await pool.query(
      'SELECT status, task_id FROM feed_schedules WHERE id = $1 AND farm_id = $2',
      [id, farmId],
    );
    if (existing.rowCount === 0) {
      return res.status(404).json({ error: 'Feed schedule not found' });
    }
    if (String(existing.rows[0].status).toLowerCase() === 'completed') {
      return res.status(409).json({ error: 'A completed feeding cannot be deleted' });
    }

    await pool.query('DELETE FROM feed_schedules WHERE id = $1 AND farm_id = $2', [id, farmId]);

    // Cancel the backing task too, otherwise it lingers in the worker's task
    // list and the cron eventually flags it as a missed shift.
    if (existing.rows[0].task_id) {
      await pool.query(
        `UPDATE tasks SET status = 'cancelled', updated_at = NOW() WHERE id = $1 AND farm_id = $2`,
        [existing.rows[0].task_id, farmId],
      );
    }
    res.json({ message: 'Feed schedule deleted' });
  } catch (error) {
    console.error('Failed to delete feed schedule:', error);
    res.status(500).json({ error: 'Failed to delete feed schedule' });
  }
}

export async function updateFeedScheduleStatus(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }
    const { id } = req.params;
    const status = normalizeStatus(req.body.status);
    if (!status) {
      return res.status(400).json({ error: `Status must be one of: ${SCHEDULE_STATUSES.join(', ')}` });
    }

    // Completing a feeding writes a feed_log and may close a linked task; this
    // endpoint does neither. Route it to the lifecycle endpoint instead of
    // silently marking the schedule done with no record of the actual feeding.
    if (status === 'Completed') {
      return res.status(400).json({
        error: 'Use POST /:id/complete to record a completed feeding so it is logged',
      });
    }

    const result = await pool.query(
      `
        UPDATE feed_schedules
        SET status = $1,
            updated_at = NOW()
        WHERE id = $2 AND farm_id = $3
        RETURNING id, livestock_id, feed_type, feed_amount, water_requirement, scheduled_time, status, created_at, updated_at
      `,
      [status, id, farmId],
    );

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Feed schedule not found' });
    }

    const row = result.rows[0];
    res.json({
      id: row.id,
      livestockId: row.livestock_id,
      feedType: row.feed_type,
      feedAmount: row.feed_amount,
      waterRequirement: row.water_requirement,
      scheduledTime: row.scheduled_time,
      status: row.status,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    });
  } catch (error) {
    console.error('Failed to update feed schedule status:', error);
    res.status(500).json({ error: 'Failed to update feed schedule status' });
  }
}

export async function getFeedLogs(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.json([]);
    }
    // Scoped to a single day, today by default. The card that renders this is
    // titled "today's feeding records" and its tiles are today-only, but this
    // query used to return the last 100 logs of any date - so a feeding from
    // days ago appeared under today's heading.
    const { date, all } = req.query;
    const scopeToDay = String(all) !== 'true';

    const result = await pool.query(
      `
        SELECT fl.*, a.tag_code AS "animalTag", u.full_name AS "workerName"
        FROM feed_logs fl
        JOIN livestock_animals a ON a.id = fl.livestock_id
        LEFT JOIN app_users u ON u.id = fl.worker_id
        WHERE fl.farm_id = $1
          AND ($2::date IS NULL OR fl.completion_time::date = $2::date)
        ORDER BY fl.completion_time DESC
        LIMIT 100
      `,
      [farmId, scopeToDay ? (date || new Date().toLocaleDateString('en-CA')) : null]
    );
    res.json(result.rows);
  } catch (error) {
    console.error('Failed to fetch feed logs:', error);
    res.status(500).json({ error: 'Failed to fetch feed logs' });
  }
}

export async function createFeedLogEntry(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }

    const {
      livestockId,
      feedType,
      feedGiven,
      waterGiven,
      feedRequired,
      waterRequired,
      notes,
      scheduledTime,
      completionTime,
      appetite,
      healthObservation,
      status,
    } = req.body;

    if (!livestockId) {
      return res.status(400).json({ error: 'Livestock selection is required' });
    }

    // parseAmount rather than stripping non-digits, so '12-38 kg' records 25
    // instead of 1238.
    const requiredFeed = parseAmount(feedRequired).value;
    const requiredWater = parseAmount(waterRequired).value;
    const actualFeed = Number(feedGiven || 0);
    const actualWater = Number(waterGiven || 0);
    const completionAt = completionTime || new Date().toISOString();
    const feedSession = feedType || 'Manual feeding';

    const result = await pool.query(
      `
        INSERT INTO feed_logs (
          farm_id, livestock_id, feed_schedule_id, task_id, feeding_session, scheduled_time,
          completion_time, feed_required, feed_given, water_required, water_given,
          difference_feed, difference_water, worker_id, notes, appetite, health_observation, status
        )
        VALUES ($1, $2, NULL, NULL, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        RETURNING *
      `,
      [
        farmId,
        livestockId,
        feedSession,
        scheduledTime || new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false }),
        completionAt,
        requiredFeed,
        actualFeed,
        requiredWater,
        actualWater,
        actualFeed - requiredFeed,
        actualWater - requiredWater,
        req.user.userId,
        notes || null,
        appetite || null,
        healthObservation || null,
        status || 'Completed',
      ]
    );

    res.status(201).json(result.rows[0]);
  } catch (error) {
    console.error('Failed to create feed log entry:', error);
    res.status(500).json({ error: 'Failed to create feed log entry' });
  }
}

export async function getTodayFeedSummary(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.json({
        animalsFedToday: 0,
        totalFeedGiven: 0,
        totalWaterGiven: 0,
        totalFeedRequired: 0,
        totalWaterRequired: 0,
        logsCount: 0,
        completionPercentage: 0,
      });
    }

    const result = await pool.query(
      `
        SELECT
          COUNT(DISTINCT livestock_id) AS "animalsFedToday",
          COALESCE(SUM(feed_given), 0) AS "totalFeedGiven",
          COALESCE(SUM(water_given), 0) AS "totalWaterGiven",
          COALESCE(SUM(feed_required), 0) AS "totalFeedRequired",
          COALESCE(SUM(water_required), 0) AS "totalWaterRequired",
          COUNT(*) AS "logsCount"
        FROM feed_logs
        WHERE farm_id = $1 AND completion_time::date = CURRENT_DATE
      `,
      [farmId]
    );

    const summary = result.rows[0] || {};
    const totalFeedGiven = Number(summary.totalFeedGiven || 0);
    const totalFeedRequired = Number(summary.totalFeedRequired || 0);
    const completionPercentage = totalFeedRequired > 0
      ? Math.round((totalFeedGiven / totalFeedRequired) * 100)
      : 0;

    res.json({
      animalsFedToday: Number(summary.animalsFedToday || 0),
      totalFeedGiven,
      totalWaterGiven: Number(summary.totalWaterGiven || 0),
      totalFeedRequired,
      totalWaterRequired: Number(summary.totalWaterRequired || 0),
      logsCount: Number(summary.logsCount || 0),
      completionPercentage,
    });
  } catch (error) {
    console.error('Failed to fetch today feed summary:', error);
    res.status(500).json({ error: 'Failed to fetch feed summary' });
  }
}

export async function getFeedSummary(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.json({
        animalsFedToday: 0,
        pendingFeedings: 0,
        missedFeedings: 0,
        completionPercentage: 0,
        requiredFeed: 0,
        actualFeed: 0,
        requiredWater: 0,
        actualWater: 0,
      });
    }
    const [logs, schedules] = await Promise.all([
      pool.query(`SELECT * FROM feed_logs WHERE farm_id = $1 AND completion_time::date = CURRENT_DATE`, [farmId]),
      pool.query(`SELECT * FROM feed_schedules WHERE farm_id = $1`, [farmId])
    ]);

    const totals = logs.rows.reduce((acc, log) => {
      acc.requiredFeed += Number(log.feed_required || 0);
      acc.actualFeed += Number(log.feed_given || 0);
      acc.requiredWater += Number(log.water_required || 0);
      acc.actualWater += Number(log.water_given || 0);
      return acc;
    }, { requiredFeed: 0, actualFeed: 0, requiredWater: 0, actualWater: 0 });

    // 'active' counts as pending: legacy seeded rows mean the same thing as
    // 'planned' and were previously counted by neither bucket.
    const statusOf = (item) => String(item.status || '').toLowerCase();
    const pending = schedules.rows.filter((item) => ['planned', 'active'].includes(statusOf(item))).length;
    const missed = schedules.rows.filter((item) => statusOf(item) === 'missed').length;
    const completed = schedules.rows.filter((item) => statusOf(item) === 'completed').length;

    res.json({
      animalsFedToday: logs.rows.length,
<<<<<<< HEAD
      pendingFeedings: pending,
      missedFeedings: missed,
      completedFeedings: completed,
      // Share of schedules actually completed. The old formula divided today's
      // log count by the all-time schedule count, so it could read over 100%
      // or show 0% on a fully-completed day.
      completionPercentage: schedules.rows.length > 0
        ? Math.round((completed / schedules.rows.length) * 100)
        : 0,
=======
      pendingFeedings: schedules.filter((item) => String(item.status || '').toLowerCase() === 'planned').length,
      missedFeedings: schedules.filter((item) => String(item.status || '').toLowerCase() === 'missed').length,
      completionPercentage: schedules.length ? Math.round((logs.rows.length / schedules.length) * 100) : 0,
>>>>>>> 82308c579bae6581852f08a5a4416c7b329eccba
      ...totals,
    });
  } catch (error) {
    console.error('Failed to fetch feed summary:', error);
    res.status(500).json({ error: 'Failed to fetch feed summary' });
  }
}

export async function completeFeedSchedule(req, res) {
  try {
    const farmId = await resolveFeedFarmId(req.user.userId);
    if (!farmId) {
      return res.status(403).json({ error: NO_FARM_MESSAGE });
    }
    const { id } = req.params;
    const { feedGiven, waterGiven, appetite, healthObservation, notes, completionTime } = req.body;
    // An uploaded photo wins over an imageUrl in the body, so evidence always
    // points at a file this server actually stored.
    const evidenceUrl = req.file ? `/uploads/activities/${req.file.filename}` : (req.body.imageUrl || null);
    const evidenceName = req.file ? req.file.originalname : null;
    const scheduleRes = await pool.query(`SELECT * FROM feed_schedules WHERE id = $1 AND farm_id = $2 LIMIT 1`, [id, farmId]);
    if (scheduleRes.rows.length === 0) {
      return res.status(404).json({ error: 'Feed schedule not found' });
    }
    const schedule = scheduleRes.rows[0];

    // A worker may only complete a feeding assigned to them. Managers may
    // complete any feeding on their own farm (someone has to cover absences).
    const role = String(req.user.role || '').toLowerCase();
    const isManager = MANAGER_ROLES.includes(role);
    if (!isManager && schedule.assigned_worker_id !== req.user.userId) {
      return res.status(403).json({ error: 'This feeding task is not assigned to you' });
    }

    if (String(schedule.status).toLowerCase() === 'completed') {
      return res.status(409).json({ error: 'This feeding is already completed' });
    }

    // Parsed safely: '12-38 kg' becomes 25, not 1238.
    const { feedRequired, waterRequired } = scheduleAmounts(schedule);
    const actualFeed = Number(feedGiven || 0);
    const actualWater = Number(waterGiven || 0);
    const differenceFeed = actualFeed - feedRequired;
    const differenceWater = actualWater - waterRequired;

    const logRes = await pool.query(
      `
        INSERT INTO feed_logs (
          farm_id, livestock_id, feed_schedule_id, task_id, feeding_session, scheduled_time, completion_time,
          feed_required, feed_given, water_required, water_given, difference_feed, difference_water,
          worker_id, notes, image_url, appetite, health_observation
        )
        VALUES ($1,$2,$3,$4,$5,$6,COALESCE($7::timestamptz, NOW()),$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
        RETURNING *
      `,
      [
        farmId,
        schedule.livestock_id,
        schedule.id,
        schedule.task_id,
        schedule.scheduled_time,
        schedule.scheduled_time,
        completionTime || null,
        feedRequired,
        actualFeed,
        waterRequired,
        actualWater,
        differenceFeed,
        differenceWater,
        req.user.userId,
        notes || null,
        evidenceUrl,
        appetite || null,
        healthObservation || null
      ]
    );

    await pool.query(`UPDATE feed_schedules SET status = 'Completed', updated_at = NOW() WHERE id = $1 AND farm_id = $2`, [id, farmId]);

    // The backing task is put into exactly the state submitTaskEvidence leaves a
    // crop task in (taskController.js:1114-1126), so the existing manager review
    // writes the shift_attendances row and the salary_ledger entry with no
    // feeding-specific pay logic anywhere.
    //
    // started_at falls back to the shift start because a feeding has no separate
    // "start work" step; GREATEST(0, ...) keeps working_hours sane if the worker
    // records the feeding before the shift window opens.
    if (schedule.task_id) {
      await pool.query(
        `
          UPDATE tasks SET
            status = 'Waiting Manager Approval',
            started_at = COALESCE(started_at, shift_start_time, NOW()),
            actual_start_time = COALESCE(actual_start_time, NOW()),
            completed_at = NOW(),
            end_time = NOW(),
            working_hours = GREATEST(0, EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, shift_start_time, NOW()))) / 3600),
            completion_percentage = 100,
            total_updates = COALESCE(total_updates, 0) + 1,
            needs_manager_review = true,
            completion_notes = COALESCE($2, completion_notes),
            attachment_url = COALESCE($4, attachment_url),
            attachment_name = COALESCE($5, attachment_name),
            updated_at = NOW()
          WHERE id = $1 AND farm_id = $3
        `,
        [schedule.task_id, notes || null, farmId, evidenceUrl, evidenceName],
      );
    }

    res.json({ message: 'Feeding completed', log: logRes.rows[0], taskId: schedule.task_id || null });
  } catch (error) {
    console.error('Failed to complete feed schedule:', error);
    res.status(500).json({ error: 'Failed to complete feed schedule' });
  }
}
