import 'dotenv/config';
import { pool } from '../db.js';

const FARM = 'b914630d-55f0-4d54-9968-b3a2aa40626c';
const row = async (label, sql, params = [FARM]) => {
  const r = await pool.query(sql, params);
  console.log(`  ${label.padEnd(38)}`, r.rows[0] ? Object.values(r.rows[0]).join('   ') : '-');
};

console.log('=== row counts on the farm ===');
await row('livestock_production', `SELECT COUNT(*)::int FROM livestock_production WHERE farm_id=$1`);
await row('livestock_health_events', `SELECT COUNT(*)::int FROM livestock_health_events WHERE farm_id=$1`);
await row('livestock_animals', `SELECT COUNT(*)::int FROM livestock_animals WHERE farm_id=$1`);
await row('feed_schedules', `SELECT COUNT(*)::int FROM feed_schedules WHERE farm_id=$1`);
await row('feed_logs', `SELECT COUNT(*)::int FROM feed_logs WHERE farm_id=$1`);
await row('livestock_groups', `SELECT COUNT(*)::int FROM livestock_groups WHERE farm_id=$1`);

console.log('\n=== production by product (total_value is GENERATED) ===');
const p = await pool.query(`
  SELECT product_type, COUNT(*)::int AS rows,
         ROUND(SUM(quantity),0) AS qty, MIN(unit) AS unit,
         ROUND(SUM(total_value),0) AS value_lkr,
         MIN(production_date) AS first, MAX(production_date) AS last
  FROM livestock_production WHERE farm_id=$1
  GROUP BY product_type ORDER BY value_lkr DESC`, [FARM]);
console.table(p.rows);

const tot = await pool.query(
  `SELECT ROUND(SUM(total_value),0) AS total_lkr, COUNT(DISTINCT to_char(production_date,'YYYY-MM')) AS months
   FROM livestock_production WHERE farm_id=$1`, [FARM]);
console.log('  TOTAL VALUE LKR:', Number(tot.rows[0].total_lkr).toLocaleString(),
            '| distinct months:', tot.rows[0].months);

console.log('\n=== milk seasonality check (should peak Dec, trough Jun-Jul) ===');
const m = await pool.query(`
  SELECT to_char(production_date,'YYYY-MM') AS month, ROUND(SUM(quantity),0) AS litres
  FROM livestock_production WHERE farm_id=$1 AND product_type='Milk'
  GROUP BY 1 ORDER BY 1`, [FARM]);
console.log('  ' + m.rows.map(r => `${r.month} ${String(r.litres).padStart(5)}`).join('\n  '));

console.log('\n=== health events by status ===');
const h = await pool.query(`
  SELECT status, COUNT(*)::int FROM livestock_health_events WHERE farm_id=$1
  GROUP BY status ORDER BY 2 DESC`, [FARM]);
console.table(h.rows);

console.log('\n=== groups after seeding (pre-existing must be untouched) ===');
const g = await pool.query(`
  SELECT group_code, species, count_current,
         (SELECT COUNT(*)::int FROM livestock_animals a WHERE a.group_id = lg.id) AS animals,
         (SELECT COUNT(*)::int FROM livestock_production pr WHERE pr.group_id = lg.id) AS prod_rows
  FROM livestock_groups lg WHERE farm_id=$1 ORDER BY species, group_code`, [FARM]);
console.table(g.rows);

await pool.end();
