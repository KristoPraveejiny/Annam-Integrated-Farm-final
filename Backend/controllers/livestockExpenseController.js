import { pool } from '../db.js';
import { getDefaultFarmId } from './livestockController.js';

// pg returns numeric columns as strings, which silently breaks arithmetic.
function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// Free text would fragment the spend across spellings, so entries pick from a
// fixed list. Keep in step with CATEGORIES in LivestockExpensesPanel.tsx.
const CATEGORIES = ['feed', 'veterinary', 'labour', 'housing', 'transport', 'other'];

// Super admins oversee every farm; everyone else is scoped to their own.
async function resolveFarmScope(req) {
  if (String(req.user.role || '').toLowerCase() === 'super_admin') return null;
  return getDefaultFarmId(req.user.userId);
}

const isValidDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(new Date(value).getTime());

// expense_date is selected as ::text throughout: node-postgres turns a DATE
// into local midnight, so the usual toISOString() would report the day before
// the one that was typed at UTC+5:30.
export const listLivestockExpenses = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { from, to, category } = req.query;
    const range = [farmId, from || null, to || null];

    const [rowsRes, revenueRes, groupsRes] = await Promise.all([
      pool.query(`
        SELECT
          e.id, e.expense_date::text AS expense_date, e.category,
          e.amount::float8 AS amount,
          e.description, e.notes, e.group_id,
          g.group_code, g.species, g.breed,
          f.name AS farm_name
        FROM livestock_expenses e
        LEFT JOIN livestock_groups g ON g.id = e.group_id
        LEFT JOIN farms f ON f.id = e.farm_id
        WHERE ($1::uuid IS NULL OR e.farm_id = $1::uuid)
          AND ($2::date IS NULL OR e.expense_date >= $2::date)
          AND ($3::date IS NULL OR e.expense_date <= $3::date)
          AND ($4::text IS NULL OR e.category = $4::text)
        ORDER BY e.expense_date DESC, e.created_at DESC
      `, [...range, category || null]),

      // The revenue side of the same window, so the page can show a real net
      // rather than a cost total with nothing to compare it against.
      pool.query(`
        SELECT COALESCE(SUM(lp.total_value), 0)::float8 AS revenue
        FROM livestock_production lp
        WHERE ($1::uuid IS NULL OR lp.farm_id = $1::uuid)
          AND ($2::date IS NULL OR lp.production_date >= $2::date)
          AND ($3::date IS NULL OR lp.production_date <= $3::date)
      `, range),

      pool.query(`
        SELECT g.id, g.group_code, g.species, g.breed, g.count_current
        FROM livestock_groups g
        WHERE ($1::uuid IS NULL OR g.farm_id = $1::uuid)
        ORDER BY g.species, g.group_code
      `, [farmId]),
    ]);

    const rows = rowsRes.rows.map((row) => ({ ...row, amount: num(row.amount) }));

    // Totals per category drive the breakdown strip, mirroring the crop page.
    const byCategory = Object.fromEntries(CATEGORIES.map((key) => [key, 0]));
    let expenses = 0;
    for (const row of rows) {
      expenses += row.amount;
      if (byCategory[row.category] !== undefined) byCategory[row.category] += row.amount;
    }

    // The category filter narrows the rows, so the revenue comparison would be
    // misleading against a partial cost figure; it is reported either way and
    // the page hides the net while a category filter is on.
    const revenue = num(revenueRes.rows[0]?.revenue);

    res.json({
      rows,
      groups: groupsRes.rows,
      totals: { expenses, revenue, net: revenue - expenses, ...byCategory },
      currency: 'LKR',
    });
  } catch (error) {
    console.error('Error listing livestock expenses:', error);
    res.status(500).json({ error: 'Failed to load livestock expenses.' });
  }
};

export const createLivestockExpense = async (req, res) => {
  try {
    const { expense_date, category, group_id, amount, description, notes } = req.body;

    if (!isValidDate(expense_date)) {
      return res.status(400).json({ error: 'A valid expense date (YYYY-MM-DD) is required.' });
    }
    if (!CATEGORIES.includes(category)) {
      return res.status(400).json({ error: 'Select a valid cost category.' });
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }

    const farmId = await getDefaultFarmId(req.user.userId);
    if (!farmId) {
      return res.status(400).json({ error: 'No farm is linked to your account.' });
    }

    // A group from another farm would silently attach this farm's spend to
    // someone else's animals, so it is rejected rather than nulled out.
    if (group_id) {
      const group = await pool.query('SELECT farm_id FROM livestock_groups WHERE id = $1', [group_id]);
      if (group.rowCount === 0) {
        return res.status(400).json({ error: 'That livestock group does not exist.' });
      }
      if (group.rows[0].farm_id !== farmId) {
        return res.status(400).json({ error: 'That livestock group belongs to another farm.' });
      }
    }

    const result = await pool.query(`
      INSERT INTO livestock_expenses
        (farm_id, group_id, expense_date, category, amount, description, notes, recorded_by)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, expense_date::text AS expense_date, category, group_id,
                amount::float8 AS amount, currency, description, notes
    `, [
      farmId,
      group_id || null,
      expense_date,
      category,
      value,
      description || null,
      notes || null,
      req.user.userId,
    ]);

    const row = result.rows[0];
    res.status(201).json({ ...row, amount: num(row.amount) });
  } catch (error) {
    console.error('Error creating livestock expense:', error);
    res.status(500).json({ error: 'Failed to save the livestock cost.' });
  }
};

export const updateLivestockExpense = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { id } = req.params;

    const updates = [];
    const values = [id, farmId];

    if (req.body.expense_date !== undefined) {
      if (!isValidDate(req.body.expense_date)) {
        return res.status(400).json({ error: 'A valid expense date (YYYY-MM-DD) is required.' });
      }
      values.push(req.body.expense_date);
      updates.push(`expense_date = $${values.length}`);
    }

    if (req.body.category !== undefined) {
      if (!CATEGORIES.includes(req.body.category)) {
        return res.status(400).json({ error: 'Select a valid cost category.' });
      }
      values.push(req.body.category);
      updates.push(`category = $${values.length}`);
    }

    if (req.body.amount !== undefined) {
      const value = Number(req.body.amount);
      if (!Number.isFinite(value) || value < 0) {
        return res.status(400).json({ error: 'Amount must be a positive number.' });
      }
      values.push(value);
      updates.push(`amount = $${values.length}`);
    }

    if (req.body.group_id !== undefined) {
      values.push(req.body.group_id || null);
      updates.push(`group_id = $${values.length}`);
    }

    for (const field of ['description', 'notes']) {
      if (req.body[field] !== undefined) {
        values.push(req.body[field] || null);
        updates.push(`${field} = $${values.length}`);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No cost values supplied.' });
    }

    const result = await pool.query(`
      UPDATE livestock_expenses
      SET ${updates.join(', ')}, updated_at = now()
      WHERE id = $1 AND ($2::uuid IS NULL OR farm_id = $2::uuid)
      RETURNING id, expense_date::text AS expense_date, category, group_id,
                amount::float8 AS amount, currency, description, notes
    `, values);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Livestock cost not found.' });
    }

    const row = result.rows[0];
    res.json({ ...row, amount: num(row.amount) });
  } catch (error) {
    console.error('Error updating livestock expense:', error);
    res.status(500).json({ error: 'Failed to update the livestock cost.' });
  }
};
