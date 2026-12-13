import { pool } from '../db.js';
import { getDefaultFarmId } from './livestockController.js';
import { notifyStockReductions } from './marketplaceController.js';

// pg returns numeric columns as strings, which silently breaks arithmetic.
function num(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

// A manual entry belongs to one side of the farm or the other; the Revenue
// page keeps crop and livestock income on separate tabs.
const KINDS = ['crop', 'livestock'];

// Super admins oversee every farm; everyone else is scoped to their own.
async function resolveFarmScope(req) {
  if (String(req.user.role || '').toLowerCase() === 'super_admin') return null;
  return getDefaultFarmId(req.user.userId);
}

/**
 * Marketplace order lines with the part of each one the farm has actually
 * earned, as `earned`:
 *   - completed order              -> the full line total
 *   - anything else with an advance -> the paid advance, spread over the lines
 *     (so a cancelled order keeps only its forfeited advance as revenue, and an
 *     order still in progress counts what has been collected so far)
 *   - nothing paid                  -> 0
 * $1 = farm (null for all), $2/$3 = optional from/to dates on placed_at.
 * Exported so Analytics totals the marketplace the same way.
 */
export const MARKETPLACE_EARNED_LINES = `
  SELECT
    oi.order_id, oi.product_id, oi.quantity, oi.line_total,
    o.placed_at, o.farm_id AS order_farm_id, LOWER(o.status::text) AS order_status,
    p.name AS product_name, p.unit AS product_unit, p.farm_id AS product_farm_id,
    COALESCE(pay.paid, 0) AS advance_paid,
    CASE
      WHEN LOWER(o.status::text) = 'completed' THEN oi.line_total
      WHEN COALESCE(tot.total, 0) > 0 THEN oi.line_total * LEAST(COALESCE(pay.paid, 0), tot.total) / tot.total
      ELSE 0
    END AS earned
  FROM order_items oi
  JOIN orders o ON o.id = oi.order_id
  LEFT JOIN products p ON p.id = oi.product_id
  LEFT JOIN LATERAL (
    SELECT SUM(py.amount) AS paid FROM payments py
    WHERE py.order_id = o.id AND LOWER(py.status::text) = 'paid'
  ) pay ON TRUE
  LEFT JOIN LATERAL (
    SELECT SUM(x.line_total) AS total FROM order_items x WHERE x.order_id = o.id
  ) tot ON TRUE
  WHERE ($1::uuid IS NULL OR COALESCE(o.farm_id, p.farm_id) = $1::uuid)
    AND ($2::date IS NULL OR o.placed_at >= $2::date)
    AND ($3::date IS NULL OR o.placed_at < ($3::date + INTERVAL '1 day'))
`;

const isValidDate =(value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && !Number.isNaN(new Date(value).getTime());

// Every query below selects revenue_date::text rather than the DATE itself.
// node-postgres turns a DATE into local midnight, so at UTC+5:30 the usual
// `.toISOString().slice(0, 10)` reports the day before the one that was typed.
// Letting Postgres render the calendar date keeps what goes in and what comes
// back the same day, whatever the server's timezone.

export const listRevenue = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { from, to, kind } = req.query;

    const result = await pool.query(`
      SELECT
        r.id, r.revenue_date::text AS revenue_date, r.kind, r.crop_name, r.description,
        r.amount::float8 AS amount, r.quantity::float8 AS quantity, r.unit,
        r.currency, r.reference_no, r.notes,
        f.name AS farm_name
      FROM farm_revenue r
      LEFT JOIN farms f ON f.id = r.farm_id
      WHERE ($1::uuid IS NULL OR r.farm_id = $1::uuid)
        AND ($2::date IS NULL OR r.revenue_date >= $2::date)
        AND ($3::date IS NULL OR r.revenue_date <= $3::date)
        AND ($4::text IS NULL OR r.kind = $4::text)
      ORDER BY r.revenue_date DESC, r.created_at DESC
    `, [farmId, from || null, to || null, KINDS.includes(kind) ? kind : null]);

    const rows = result.rows.map((row) => ({
      ...row,
      amount: num(row.amount),
      quantity: row.quantity === null ? null : num(row.quantity),
    }));

    const totals = rows.reduce((acc, row) => ({
      manual_revenue: acc.manual_revenue + num(row.amount),
    }), { manual_revenue: 0 });

    res.json({ rows, totals, currency: 'LKR' });
  } catch (error) {
    console.error('Error listing revenue:', error);
    res.status(500).json({ error: 'Failed to load revenue.' });
  }
};

// The page shows one gross figure, so it needs the two revenue streams that are
// already derived elsewhere alongside the manual entries. The harvest and
// marketplace queries mirror getHarvestAnalytics so the numbers agree with the
// Analytics page rather than quietly diverging from it.
export const getRevenueSummary = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { from, to } = req.query;
    const range = [farmId, from || null, to || null];

    const [harvestRes, livestockRes, marketplaceRes, manualRes] = await Promise.all([
      pool.query(`
        SELECT COALESCE(SUM(h.total_revenue), 0)::float8 AS harvest_revenue
        FROM crop_harvests h
        WHERE ($1::uuid IS NULL OR h.farm_id = $1::uuid)
          AND ($2::date IS NULL OR h.harvest_date >= $2::date)
          AND ($3::date IS NULL OR h.harvest_date <= $3::date)
      `, range),

      // livestock_production.total_value is quantity * price_per_unit, stored
      // generated, so it is the livestock equivalent of a harvest's revenue.
      pool.query(`
        SELECT COALESCE(SUM(lp.total_value), 0)::float8 AS livestock_revenue
        FROM livestock_production lp
        WHERE ($1::uuid IS NULL OR lp.farm_id = $1::uuid)
          AND ($2::date IS NULL OR lp.production_date >= $2::date)
          AND ($3::date IS NULL OR lp.production_date <= $3::date)
      `, range),

      // orders.farm_id is not populated by the checkout flow, so the farm is
      // resolved through the product that was sold.
      pool.query(`
        SELECT COALESCE(SUM(l.earned), 0)::float8 AS marketplace_revenue
        FROM (${MARKETPLACE_EARNED_LINES}) l
      `, range),

      pool.query(`
        SELECT
          COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 'crop'), 0)::float8 AS manual_crop_revenue,
          COALESCE(SUM(r.amount) FILTER (WHERE r.kind = 'livestock'), 0)::float8 AS manual_livestock_revenue,
          COALESCE(SUM(r.amount), 0)::float8 AS manual_revenue
        FROM farm_revenue r
        WHERE ($1::uuid IS NULL OR r.farm_id = $1::uuid)
          AND ($2::date IS NULL OR r.revenue_date >= $2::date)
          AND ($3::date IS NULL OR r.revenue_date <= $3::date)
      `, range),
    ]);

    const harvest_revenue = num(harvestRes.rows[0]?.harvest_revenue);
    const livestock_revenue = num(livestockRes.rows[0]?.livestock_revenue);
    const marketplace_revenue = num(marketplaceRes.rows[0]?.marketplace_revenue);
    const manual_revenue = num(manualRes.rows[0]?.manual_revenue);
    const manual_crop_revenue = num(manualRes.rows[0]?.manual_crop_revenue);
    const manual_livestock_revenue = num(manualRes.rows[0]?.manual_livestock_revenue);

    res.json({
      harvest_revenue,
      livestock_revenue,
      marketplace_revenue,
      manual_revenue,
      manual_crop_revenue,
      manual_livestock_revenue,
      // Each tab totals its own side; the farm figure is all of it together.
      crop_gross_revenue: harvest_revenue + marketplace_revenue + manual_crop_revenue,
      livestock_gross_revenue: livestock_revenue + manual_livestock_revenue,
      gross_revenue: harvest_revenue + livestock_revenue + marketplace_revenue + manual_revenue,
      currency: 'LKR',
    });
  } catch (error) {
    console.error('Error loading revenue summary:', error);
    res.status(500).json({ error: 'Failed to load revenue summary.' });
  }
};

// The tiles are only trustworthy if you can open them up, so the page also
// lists what each derived figure is made of: the paid orders behind the
// marketplace total, and the per-crop split behind the harvest total.
export const getRevenueBreakdown = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { from, to } = req.query;
    const range = [farmId, from || null, to || null];

    const [ordersRes, byCropRes, byProductRes, unpaidRes] = await Promise.all([
      // order_total is what the order is worth; revenue is what counts from it
      // (full on completion, the advance while open or once cancelled).
      pool.query(`
        SELECT
          l.order_id AS id,
          l.placed_at::text AS placed_at,
          MIN(l.order_status) AS status,
          COALESCE(MIN(f.name), MIN(pf.name)) AS farm_name,
          SUM(l.line_total)::float8 AS order_total,
          MAX(l.advance_paid)::float8 AS advance_paid,
          SUM(l.earned)::float8 AS revenue,
          STRING_AGG(COALESCE(l.product_name, 'Item') || ' x' || TRIM(TRAILING '.' FROM TRIM(TRAILING '0' FROM l.quantity::text)), ', ') AS items
        FROM (${MARKETPLACE_EARNED_LINES}) l
        LEFT JOIN farms f ON f.id = l.order_farm_id
        LEFT JOIN farms pf ON pf.id = l.product_farm_id
        GROUP BY l.order_id, l.placed_at
        HAVING SUM(l.earned) > 0
        ORDER BY l.placed_at DESC
      `, range),

      // Every crop row is the three streams added together - harvests, paid
      // marketplace orders and manual entries - so the table foots to the crop
      // gross figure on the tile above it instead of explaining only a third of
      // it. Names are grouped case-insensitively: a harvest recorded as
      // 'coconut' and a product listed as 'Coconut' are one crop.
      pool.query(`
        WITH crop_sources AS (
          SELECT h.crop_name AS name, 'harvest' AS source, COUNT(*)::int AS entries,
                 SUM(h.quantity)::float8 AS quantity, MIN(h.unit) AS unit,
                 SUM(h.total_revenue)::float8 AS revenue
          FROM crop_harvests h
          WHERE ($1::uuid IS NULL OR h.farm_id = $1::uuid)
            AND ($2::date IS NULL OR h.harvest_date >= $2::date)
            AND ($3::date IS NULL OR h.harvest_date <= $3::date)
          GROUP BY h.crop_name

          UNION ALL

          SELECT COALESCE(l.product_name, 'Marketplace item'), 'marketplace', COUNT(DISTINCT l.order_id)::int,
                 SUM(l.quantity)::float8, MIN(l.product_unit),
                 SUM(l.earned)::float8
          FROM (${MARKETPLACE_EARNED_LINES}) l
          WHERE l.earned > 0
          GROUP BY 1

          UNION ALL

          SELECT r.crop_name, 'manual', COUNT(*)::int,
                 SUM(r.quantity)::float8, MIN(r.unit),
                 SUM(r.amount)::float8
          FROM farm_revenue r
          WHERE r.kind = 'crop'
            AND ($1::uuid IS NULL OR r.farm_id = $1::uuid)
            AND ($2::date IS NULL OR r.revenue_date >= $2::date)
            AND ($3::date IS NULL OR r.revenue_date <= $3::date)
          GROUP BY r.crop_name
        )
        SELECT
          MIN(name) AS crop_name,
          SUM(entries)::int AS batches,
          SUM(quantity)::float8 AS quantity,
          MIN(unit) FILTER (WHERE unit IS NOT NULL) AS unit,
          COALESCE(SUM(revenue) FILTER (WHERE source = 'harvest'), 0)::float8 AS harvest_revenue,
          COALESCE(SUM(revenue) FILTER (WHERE source = 'marketplace'), 0)::float8 AS marketplace_revenue,
          COALESCE(SUM(revenue) FILTER (WHERE source = 'manual'), 0)::float8 AS manual_revenue,
          COALESCE(SUM(revenue), 0)::float8 AS revenue
        FROM crop_sources
        WHERE name IS NOT NULL
        GROUP BY LOWER(TRIM(name))
        ORDER BY 8 DESC
      `, range),

      // The livestock side is production plus its own manual entries. All
      // marketplace income counts towards crops here, matching how the summary
      // tiles split it, so it is not double counted on this side.
      pool.query(`
        WITH livestock_sources AS (
          SELECT lp.product_type AS name, 'production' AS source, MIN(lp.species) AS species,
                 COUNT(*)::int AS entries, SUM(lp.quantity)::float8 AS quantity,
                 MIN(lp.unit) AS unit, SUM(lp.total_value)::float8 AS revenue
          FROM livestock_production lp
          WHERE ($1::uuid IS NULL OR lp.farm_id = $1::uuid)
            AND ($2::date IS NULL OR lp.production_date >= $2::date)
            AND ($3::date IS NULL OR lp.production_date <= $3::date)
          GROUP BY lp.product_type

          UNION ALL

          SELECT r.crop_name, 'manual', NULL,
                 COUNT(*)::int, SUM(r.quantity)::float8,
                 MIN(r.unit), SUM(r.amount)::float8
          FROM farm_revenue r
          WHERE r.kind = 'livestock'
            AND ($1::uuid IS NULL OR r.farm_id = $1::uuid)
            AND ($2::date IS NULL OR r.revenue_date >= $2::date)
            AND ($3::date IS NULL OR r.revenue_date <= $3::date)
          GROUP BY r.crop_name
        )
        SELECT
          MIN(name) AS product_type,
          MIN(species) FILTER (WHERE species IS NOT NULL) AS species,
          SUM(entries)::int AS entries,
          SUM(quantity)::float8 AS quantity,
          MIN(unit) FILTER (WHERE unit IS NOT NULL) AS unit,
          COALESCE(SUM(revenue) FILTER (WHERE source = 'production'), 0)::float8 AS production_revenue,
          COALESCE(SUM(revenue) FILTER (WHERE source = 'manual'), 0)::float8 AS manual_revenue,
          COALESCE(SUM(revenue), 0)::float8 AS revenue
        FROM livestock_sources
        WHERE name IS NOT NULL
        GROUP BY LOWER(TRIM(name))
        ORDER BY 8 DESC
      `, range),

      // Orders that were placed but never paid for are deliberately left out of
      // the revenue total; the page says so rather than leaving a silent gap.
      // Orders with nothing collected yet (no advance, not completed).
      pool.query(`
        SELECT COUNT(DISTINCT l.order_id)::int AS orders,
               COALESCE(SUM(l.line_total), 0)::float8 AS total
        FROM (${MARKETPLACE_EARNED_LINES}) l
        WHERE l.earned = 0 AND l.order_status <> 'cancelled'
      `, range),
    ]);

    res.json({
      marketplace_orders: ordersRes.rows.map((row) => ({
        ...row,
        order_total: num(row.order_total),
        advance_paid: num(row.advance_paid),
        revenue: num(row.revenue),
      })),
      harvest_by_crop: byCropRes.rows.map((row) => ({
        ...row,
        quantity: num(row.quantity),
        harvest_revenue: num(row.harvest_revenue),
        marketplace_revenue: num(row.marketplace_revenue),
        manual_revenue: num(row.manual_revenue),
        revenue: num(row.revenue),
      })),
      livestock_by_product: byProductRes.rows.map((row) => ({
        ...row,
        quantity: num(row.quantity),
        production_revenue: num(row.production_revenue),
        manual_revenue: num(row.manual_revenue),
        revenue: num(row.revenue),
      })),
      unpaid: {
        orders: unpaidRes.rows[0]?.orders || 0,
        total: num(unpaidRes.rows[0]?.total),
      },
      currency: 'LKR',
    });
  } catch (error) {
    console.error('Error loading revenue breakdown:', error);
    res.status(500).json({ error: 'Failed to load revenue breakdown.' });
  }
};

// The Add dialog only lets a manager name something the farm actually sells, so
// the names come from the marketplace catalogue rather than being typed free
// hand. Category is what decides which tab a product belongs to; 'Other' is
// ambiguous, so it is offered on both.
const KIND_CATEGORIES = {
  crop: ['Vegetable', 'Fruit', 'Grain', 'Other'],
  livestock: ['Dairy', 'Meat', 'Other'],
};

export const listRevenueProductOptions = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const kind = KINDS.includes(req.query.kind) ? req.query.kind : 'crop';

    // The listed price comes back with the name so the dialog can work the
    // amount out from a quantity. Two farms - or two batches - can list the same
    // name at different prices, so DISTINCT ON takes the newest listing, which
    // is the price a sale today would be made at.
    const result = await pool.query(`
      SELECT DISTINCT ON (p.name)
        p.name, p.price::float8 AS price, p.unit
      FROM products p
      WHERE ($1::uuid IS NULL OR p.farm_id = $1::uuid)
        AND p.status = 'approved'
        AND p.available_quantity > 0
        AND p.category = ANY($2::text[])
      ORDER BY p.name, p.created_at DESC
    `, [farmId, KIND_CATEGORIES[kind]]);

    res.json({
      products: result.rows
        .filter((row) => row.name)
        .map((row) => ({ name: row.name, price: num(row.price), unit: row.unit || null })),
    });
  } catch (error) {
    console.error('Error loading revenue product options:', error);
    res.status(500).json({ error: 'Failed to load marketplace products.' });
  }
};

export const createRevenue = async (req, res) => {
  try {
    const { revenue_date, kind, crop_name, description, amount, quantity, unit, reference_no, notes } = req.body;

    if (!isValidDate(revenue_date)) {
      return res.status(400).json({ error: 'A valid revenue date (YYYY-MM-DD) is required.' });
    }
    const entryKind = kind === undefined ? 'crop' : kind;
    if (!KINDS.includes(entryKind)) {
      return res.status(400).json({ error: 'Revenue must be recorded against crops or livestock.' });
    }
    if (!String(crop_name || '').trim()) {
      return res.status(400).json({
        error: entryKind === 'livestock' ? 'A product name is required.' : 'A crop name is required.',
      });
    }
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0) {
      return res.status(400).json({ error: 'Amount must be a positive number.' });
    }

    // The quantity is what the amount was worked out from, so it only means
    // anything when it is a positive number; a hand-typed amount leaves it null.
    const soldQuantity = Number(quantity);
    const storedQuantity = Number.isFinite(soldQuantity) && soldQuantity > 0 ? soldQuantity : null;

    const farmId = await getDefaultFarmId(req.user.userId);
    if (!farmId) {
      return res.status(400).json({ error: 'No farm is linked to your account.' });
    }

    // A manual entry with a quantity is a sale that happened away from the shop
    // - at the gate, to a trader - so the listing has to come down by the same
    // amount, or the marketplace keeps offering produce that is already gone.
    // The newest listing is the one the price came from, so it is the one sold.
    let listing = null;
    if (storedQuantity !== null) {
      const productRes = await pool.query(`
        SELECT id, name, unit, available_quantity::float8 AS available_quantity
        FROM products
        WHERE farm_id = $1
          AND LOWER(TRIM(name)) = LOWER(TRIM($2))
          AND status = 'approved'
        ORDER BY created_at DESC
        LIMIT 1
      `, [farmId, String(crop_name).trim()]);

      listing = productRes.rows[0] || null;

      if (listing && storedQuantity > num(listing.available_quantity)) {
        return res.status(400).json({
          error: `Only ${num(listing.available_quantity)} ${listing.unit || 'units'} of ${listing.name} are left on the marketplace. `
            + 'Reduce the quantity, or update the listing first.',
        });
      }
    }

    // The entry and the stock it consumed move together: a recorded sale that
    // failed to come off the shelf would leave the shop overselling.
    const client = await pool.connect();
    let row;
    let stockEvent = null;

    try {
      await client.query('BEGIN');

      const result = await client.query(`
        INSERT INTO farm_revenue
          (farm_id, revenue_date, kind, crop_name, description, amount, quantity, unit, reference_no, notes, recorded_by)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        RETURNING id, revenue_date::text AS revenue_date, kind, crop_name, description,
                  amount::float8 AS amount, quantity::float8 AS quantity, unit, currency, reference_no, notes
      `, [
        farmId,
        revenue_date,
        entryKind,
        String(crop_name).trim(),
        description || null,
        value,
        storedQuantity,
        storedQuantity === null ? null : (unit || listing?.unit || null),
        reference_no || null,
        notes || null,
        req.user.userId,
      ]);

      row = result.rows[0];

      if (listing && storedQuantity !== null) {
        // GREATEST guards the floor: two sales recorded at once cannot drive
        // the listing negative. Mirrors how a marketplace order draws stock.
        const stockRes = await client.query(`
          UPDATE products
          SET available_quantity = GREATEST(available_quantity - $1, 0),
              status = CASE WHEN available_quantity - $1 <= 0 THEN 'out_of_stock' ELSE status END
          WHERE id = $2
          RETURNING available_quantity::float8 AS remaining
        `, [storedQuantity, listing.id]);

        stockEvent = {
          productName: listing.name,
          remainingStock: num(stockRes.rows[0]?.remaining),
          reducedBy: storedQuantity,
          unit: listing.unit || '',
        };
      }

      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    // Customers are told the shelf has moved, exactly as they are when an order
    // draws stock down. Sending is fire-and-forget: the entry is already saved,
    // and a mail server that is down must not fail the request.
    if (stockEvent) {
      notifyStockReductions([{ ...stockEvent, farmName: 'Annam Integrated Farm' }])
        .catch((err) => console.error('Failed to send stock reduction emails:', err));
    }

    res.status(201).json({
      ...row,
      amount: num(row.amount),
      stock: stockEvent,
    });
  } catch (error) {
    console.error('Error creating revenue entry:', error);
    res.status(500).json({ error: 'Failed to save revenue entry.' });
  }
};

export const updateRevenue = async (req, res) => {
  try {
    const farmId = await resolveFarmScope(req);
    const { id } = req.params;

    const updates = [];
    const values = [id, farmId];

    if (req.body.revenue_date !== undefined) {
      if (!isValidDate(req.body.revenue_date)) {
        return res.status(400).json({ error: 'A valid revenue date (YYYY-MM-DD) is required.' });
      }
      values.push(req.body.revenue_date);
      updates.push(`revenue_date = $${values.length}`);
    }

    if (req.body.crop_name !== undefined) {
      const name = String(req.body.crop_name || '').trim();
      if (!name) {
        return res.status(400).json({ error: 'A crop or product name is required.' });
      }
      values.push(name);
      updates.push(`crop_name = $${values.length}`);
    }

    if (req.body.amount !== undefined) {
      const value = Number(req.body.amount);
      if (!Number.isFinite(value) || value < 0) {
        return res.status(400).json({ error: 'Amount must be a positive number.' });
      }
      values.push(value);
      updates.push(`amount = $${values.length}`);
    }

    for (const field of ['description', 'reference_no', 'notes']) {
      if (req.body[field] !== undefined) {
        values.push(req.body[field] || null);
        updates.push(`${field} = $${values.length}`);
      }
    }

    if (updates.length === 0) {
      return res.status(400).json({ error: 'No revenue values supplied.' });
    }

    const result = await pool.query(`
      UPDATE farm_revenue
      SET ${updates.join(', ')}, updated_at = now()
      WHERE id = $1 AND ($2::uuid IS NULL OR farm_id = $2::uuid)
      RETURNING id, revenue_date::text AS revenue_date, kind, crop_name, description,
                amount::float8 AS amount, currency, reference_no, notes
    `, values);

    if (result.rowCount === 0) {
      return res.status(404).json({ error: 'Revenue entry not found.' });
    }

    const row = result.rows[0];
    res.json({ ...row, amount: num(row.amount) });
  } catch (error) {
    console.error('Error updating revenue entry:', error);
    res.status(500).json({ error: 'Failed to update revenue entry.' });
  }
};
