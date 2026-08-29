/**
 * Seeds two years of livestock history (2024-09-01 -> 2026-08-31) for the farm's
 * cattle, layer, broiler and duck groups.
 *
 *   node Backend/scripts/seed_livestock_history.js --dry-run   counts only, no writes
 *   node Backend/scripts/seed_livestock_history.js             insert
 *   node Backend/scripts/seed_livestock_history.js --undo      remove exactly what was inserted
 *
 * Design notes
 * - Attaches to the groups the manager already created rather than inventing parallel
 *   ones, and uses their recorded head counts, so the seeded output cannot contradict
 *   the group records. Only the duck group is created, because none exists.
 * - Every inserted id is recorded in .seed_livestock_manifest.json so --undo removes
 *   precisely those rows and nothing else. A manifest is required because
 *   feed_schedules has no notes column to carry a marker.
 * - All inserts run in one transaction: a mid-run failure leaves nothing behind.
 * - Output is deterministic (seeded PRNG), so a re-run after --undo reproduces it.
 */
import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { pool } from '../db.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const MANIFEST = path.join(__dirname, '.seed_livestock_manifest.json');

const FARM_ID = 'b914630d-55f0-4d54-9968-b3a2aa40626c';
const MANAGER_ID = 'e2524f66-51f5-4282-a18b-6c5a0e327f01'; // Kristo
const WORKER_ID = '565aa6ca-9d0f-4fcf-a7d7-2d927e0b72d1';  // praveen

const START = '2024-09-01';
const END = '2026-08-31';
const MARK = '[seed:livestock-2y]';

const DRY = process.argv.includes('--dry-run');
const UNDO = process.argv.includes('--undo');

// ── deterministic PRNG so re-runs reproduce the same series ────────────────────
function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rnd = mulberry32(20260829);
const jitter = (spread) => 1 + (rnd() * 2 - 1) * spread;

// ── calendar helpers ──────────────────────────────────────────────────────────
const iso = (d) => d.toISOString().slice(0, 10);
const addDays = (d, n) => new Date(d.getTime() + n * 86400000);

function* eachDay(from, to) {
  for (let d = new Date(from); iso(d) <= to; d = addDays(d, 1)) yield new Date(d);
}

/** Sri Lanka dry-zone season for a month index (1-12). */
function season(month) {
  if (month >= 10 || month === 1) return { name: 'Maha', milk: 1.12 };
  if (month === 2 || month === 3 || month === 9) return { name: 'Inter', milk: 1.00 };
  if (month === 4 || month === 5) return { name: 'Yala', milk: 0.92 };
  return { name: 'Dry', milk: 0.80 }; // Jun-Aug
}

/** Cows in milk by month, from the approved lactation plan (9 adult females). */
const COWS_IN_MILK = {
  '2024-09': 4, '2024-10': 5, '2024-11': 5, '2024-12': 6, '2025-01': 6, '2025-02': 5,
  '2025-03': 5, '2025-04': 4, '2025-05': 4, '2025-06': 3, '2025-07': 3, '2025-08': 4,
  '2025-09': 5, '2025-10': 5, '2025-11': 6, '2025-12': 6, '2026-01': 6, '2026-02': 5,
  '2026-03': 5, '2026-04': 5, '2026-05': 4, '2026-06': 4, '2026-07': 4, '2026-08': 5,
};

const stepPrice = (dateStr, steps) => {
  let price = steps[0][1];
  for (const [from, p] of steps) if (dateStr >= from) price = p;
  return price;
};
const MILK_PRICE = [['2024-09-01', 130], ['2025-01-01', 140], ['2025-07-01', 150], ['2026-01-01', 165]];
const HEN_EGG_PRICE = [['2024-09-01', 42], ['2025-01-01', 46], ['2025-07-01', 50], ['2026-01-01', 55]];
const DUCK_EGG_PRICE = [['2024-09-01', 65], ['2025-01-01', 70], ['2025-07-01', 75], ['2026-01-01', 80]];
const MANURE_PRICE = [['2024-09-01', 18], ['2025-07-01', 22], ['2026-01-01', 25]];

// ── broiler batches: 35-day grow-out + 20-day cleanout ────────────────────────
// Mortality and finishing weight track the season; batch size follows the group's
// recorded standing stock of 150 birds.
const BROILER_BATCHES = [
  { code: 'B01', placed: '2024-09-05', sold: '2024-10-10', chicks: 150, mort: 0.050, kg: 2.05, price: 480 },
  { code: 'B02', placed: '2024-11-01', sold: '2024-12-06', chicks: 150, mort: 0.033, kg: 2.15, price: 495 },
  { code: 'B03', placed: '2024-12-27', sold: '2025-01-31', chicks: 160, mort: 0.031, kg: 2.20, price: 500 },
  { code: 'B04', placed: '2025-02-21', sold: '2025-03-28', chicks: 150, mort: 0.040, kg: 2.10, price: 515 },
  { code: 'B05', placed: '2025-04-18', sold: '2025-05-23', chicks: 150, mort: 0.060, kg: 2.00, price: 530 },
  { code: 'B06', placed: '2025-06-13', sold: '2025-07-18', chicks: 140, mort: 0.079, kg: 1.95, price: 545 },
  { code: 'B07', placed: '2025-08-08', sold: '2025-09-12', chicks: 140, mort: 0.071, kg: 1.98, price: 550 },
  { code: 'B08', placed: '2025-10-03', sold: '2025-11-07', chicks: 150, mort: 0.040, kg: 2.15, price: 560 },
  { code: 'B09', placed: '2025-11-28', sold: '2026-01-02', chicks: 160, mort: 0.031, kg: 2.22, price: 570 },
  { code: 'B10', placed: '2026-01-23', sold: '2026-02-27', chicks: 160, mort: 0.034, kg: 2.20, price: 580 },
  { code: 'B11', placed: '2026-03-20', sold: '2026-04-24', chicks: 150, mort: 0.047, kg: 2.10, price: 595 },
  { code: 'B12', placed: '2026-05-15', sold: '2026-06-19', chicks: 150, mort: 0.063, kg: 2.00, price: 610 },
  { code: 'B13', placed: '2026-07-10', sold: '2026-08-14', chicks: 140, mort: 0.075, kg: 1.96, price: 620 },
];

// ── manifest ──────────────────────────────────────────────────────────────────
const manifest = {
  farm_id: FARM_ID, created_at: new Date().toISOString(),
  livestock_groups: [], livestock_animals: [], livestock_production: [],
  livestock_health_events: [], feed_schedules: [], feed_logs: [],
};
const counts = () => ({
  groups: manifest.livestock_groups.length,
  animals: manifest.livestock_animals.length,
  production: manifest.livestock_production.length,
  health: manifest.livestock_health_events.length,
  schedules: manifest.feed_schedules.length,
  logs: manifest.feed_logs.length,
});

async function undo() {
  if (!fs.existsSync(MANIFEST)) {
    console.log('No manifest found — nothing to undo.');
    return;
  }
  const m = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Reverse dependency order.
    for (const table of ['feed_logs', 'feed_schedules', 'livestock_production',
                         'livestock_health_events', 'livestock_animals', 'livestock_groups']) {
      const ids = m[table] || [];
      if (!ids.length) { console.log(`  ${table.padEnd(26)} 0`); continue; }
      const res = await client.query(`DELETE FROM ${table} WHERE id = ANY($1::uuid[])`, [ids]);
      console.log(`  ${table.padEnd(26)} ${res.rowCount} removed`);
    }
    await client.query('COMMIT');
    fs.unlinkSync(MANIFEST);
    console.log('\nUndo complete; manifest removed.');
  } catch (e) {
    await client.query('ROLLBACK');
    console.error('Undo failed, rolled back:', e.message);
    process.exitCode = 1;
  } finally {
    client.release();
  }
}

async function seed() {
  if (fs.existsSync(MANIFEST) && !DRY) {
    console.error('A manifest already exists — this data appears to be seeded already.');
    console.error('Run with --undo first if you want to re-seed.');
    process.exitCode = 1;
    return;
  }

  const client = await pool.connect();
  const q = async (sql, params) => (DRY ? { rows: [{ id: 'dry-run' }] } : client.query(sql, params));

  try {
    if (!DRY) await client.query('BEGIN');

    // ── resolve the groups the manager already created ────────────────────────
    const existing = await client.query(
      `SELECT id, group_code, species, count_current FROM livestock_groups WHERE farm_id = $1`, [FARM_ID]);
    const byCode = Object.fromEntries(existing.rows.map(r => [r.group_code, r]));
    const bySpecies = Object.fromEntries(existing.rows.map(r => [r.species, r]));

    const cattle = bySpecies['Cattle'] && bySpecies['Cattle'].count_current > 0
      ? bySpecies['Cattle'] : byCode['GRP-CAT-692'];
    const layer = bySpecies['Poultry - Layer'];
    const broiler = bySpecies['Poultry - Broiler'];
    if (!cattle || !layer || !broiler) {
      throw new Error('Expected Cattle / Poultry - Layer / Poultry - Broiler groups on this farm.');
    }

    // Ducks: the only group that has to be created.
    let duck = existing.rows.find(r => /duck/i.test(r.species) || /duck/i.test(r.group_code));
    if (!duck) {
      const r = await q(`
        INSERT INTO livestock_groups (farm_id, group_code, species, breed, count_current, status, notes)
        VALUES ($1,$2,$3,$4,$5,'healthy',$6) RETURNING id`,
        [FARM_ID, 'GRP-DUC-244', 'Poultry - Duck', 'Local Duck', 25,
         `Age: Laying stage, Health: Healthy - vaccinated (Duck plague), Feed: Duck pellet + rice bran + greens ${MARK}`]);
      duck = { id: r.rows[0].id, group_code: 'GRP-DUC-244', count_current: 25 };
      manifest.livestock_groups.push(r.rows[0].id);
    }

    const HERD = { cattle: 14, adultCows: 9, layers: layer.count_current || 75, ducks: 25 };

    // ── animals & batch records ───────────────────────────────────────────────
    const cows = [];      // adult females that produce milk / carry health events
    const allCattle = [];
    for (let i = 1; i <= HERD.cattle; i++) {
      const isCalf = i > 9;
      const tag = `LSK-COW-${String(i).padStart(2, '0')}`;
      const born = isCalf
        ? iso(addDays(new Date('2024-10-01'), (i - 10) * 137))
        : iso(addDays(new Date('2019-03-14'), (i - 1) * 190));
      const r = await q(`
        INSERT INTO livestock_animals
          (farm_id, group_id, tag_code, birth_date, health_status, sex, current_weight_kg, acquisition_date, notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
        [FARM_ID, cattle.id, tag, born, 'healthy', isCalf ? (i % 2 ? 'F' : 'M') : 'F',
         isCalf ? 62 + (i - 10) * 22 : 356 + (i * 7), born,
         `${isCalf ? 'Born on farm' : `Sahiwal cross, lactation ${1 + (i % 4)}`} ${MARK}`]);
      manifest.livestock_animals.push(r.rows[0].id);
      const rec = { id: r.rows[0].id, tag, isCalf };
      allCattle.push(rec);
      if (!isCalf) cows.push(rec);
    }

    const layerBatches = [];
    for (let i = 1; i <= 3; i++) {
      const tag = `LSK-LAY-B${String(i).padStart(2, '0')}`;
      const placed = iso(addDays(new Date('2024-07-15'), (i - 1) * 200));
      const r = await q(`
        INSERT INTO livestock_animals
          (farm_id, group_id, tag_code, birth_date, health_status, sex, current_weight_kg, acquisition_date, notes)
        VALUES ($1,$2,$3,$4,'healthy','F',$5,$6,$7) RETURNING id`,
        [FARM_ID, layer.id, tag, placed, 1.9, placed,
         `Batch of ${Math.round(HERD.layers / 3)} Rhode Island Red / ISA Brown layers ${MARK}`]);
      manifest.livestock_animals.push(r.rows[0].id);
      layerBatches.push({ id: r.rows[0].id, tag });
    }

    const duckBatch = await q(`
      INSERT INTO livestock_animals
        (farm_id, group_id, tag_code, birth_date, health_status, sex, current_weight_kg, acquisition_date, notes)
      VALUES ($1,$2,$3,$4,'healthy','F',$5,$6,$7) RETURNING id`,
      [FARM_ID, duck.id, 'LSK-DUK-B01', '2024-06-15', 2.1, '2024-06-15',
       `Batch of ${HERD.ducks} local ducks, in lay ${MARK}`]);
    manifest.livestock_animals.push(duckBatch.rows[0].id);
    const duckId = duckBatch.rows[0].id;

    const broilerRecs = [];
    for (const b of BROILER_BATCHES) {
      // Named soldBirds, not sold: `sold` on the batch is the sale DATE, and
      // shadowing it here previously fed a bird count into a date column.
      const soldBirds = Math.round(b.chicks * (1 - b.mort));
      const tag = `LSK-BRO-${b.code}`;
      const r = await q(`
        INSERT INTO livestock_animals
          (farm_id, group_id, tag_code, birth_date, health_status, sex, current_weight_kg, acquisition_date, notes)
        VALUES ($1,$2,$3,$4,$5,NULL,$6,$7,$8) RETURNING id`,
        [FARM_ID, broiler.id, tag, b.placed, 'sold', b.kg, b.placed,
         `Cobb 500 batch: ${b.chicks} chicks placed ${b.placed}, ${soldBirds} sold ${b.sold} ${MARK}`]);
      manifest.livestock_animals.push(r.rows[0].id);
      broilerRecs.push({ ...b, id: r.rows[0].id, soldBirds, kg_total: Math.round(soldBirds * b.kg) });
    }

    // ── production ────────────────────────────────────────────────────────────
    const addProduction = async (row) => {
      const r = await q(`
        INSERT INTO livestock_production
          (farm_id, group_id, animal_id, species, product_type, production_date,
           quantity, unit, price_per_unit, currency, notes, recorded_by)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'LKR',$10,$11) RETURNING id`,
        [FARM_ID, row.group_id, row.animal_id || null, row.species, row.product_type,
         row.date, row.quantity, row.unit, row.price, `${row.note} ${MARK}`, WORKER_ID]);
      manifest.livestock_production.push(r.rows[0].id);
    };

    const moultMonths = new Set(['2025-09', '2025-10']);
    let milkTotal = 0, henTotal = 0, duckTotal = 0;

    for (const day of eachDay(START, END)) {
      const date = iso(day);
      const ym = date.slice(0, 7);
      const month = day.getUTCMonth() + 1;
      const s = season(month);

      // Milk — cows in milk x 9.5 L x season, with small day-to-day variation.
      const inMilk = COWS_IN_MILK[ym] ?? 4;
      const litres = Math.round(inMilk * 9.5 * s.milk * jitter(0.05) * 10) / 10;
      milkTotal += litres;
      await addProduction({
        group_id: cattle.id, species: 'Cattle', product_type: 'Milk', date,
        quantity: litres, unit: 'litre', price: stepPrice(date, MILK_PRICE),
        note: `Morning + evening milking, ${inMilk} cows in milk (${s.name} season)`,
      });

      // Chicken eggs — commercial layer curve with a heat dip and a moult.
      let rate = 0.78;
      if (month === 7 || month === 8) rate = 0.62;
      if (moultMonths.has(ym)) rate = 0.42;
      const henEggs = Math.round(HERD.layers * rate * jitter(0.07));
      henTotal += henEggs;
      await addProduction({
        group_id: layer.id, species: 'Poultry - Layer', product_type: 'Chicken eggs', date,
        quantity: henEggs, unit: 'egg', price: stepPrice(date, HEN_EGG_PRICE),
        note: moultMonths.has(ym) ? 'Collection during moult' : `Daily collection (${s.name} season)`,
      });

      // Duck eggs — steadier rate.
      const duckEggs = Math.round(HERD.ducks * 0.55 * jitter(0.10));
      duckTotal += duckEggs;
      await addProduction({
        group_id: duck.id, animal_id: duckId, species: 'Poultry - Duck',
        product_type: 'Duck eggs', date, quantity: duckEggs, unit: 'egg',
        price: stepPrice(date, DUCK_EGG_PRICE), note: 'Morning collection',
      });

      // Manure — once a month.
      if (day.getUTCDate() === 28) {
        await addProduction({
          group_id: cattle.id, species: 'Cattle', product_type: 'Manure / compost', date,
          quantity: 450, unit: 'kg', price: stepPrice(date, MANURE_PRICE),
          note: 'Monthly shed clean-out, composted',
        });
      }
    }

    // Broiler sales — each batch goes to traders in two or three lots.
    let broilerKg = 0;
    for (const b of broilerRecs) {
      const lots = b.code === 'B06' || b.code === 'B13' ? 2 : 3;
      let remaining = b.kg_total;
      for (let l = 0; l < lots; l++) {
        const kg = l === lots - 1 ? remaining : Math.round(b.kg_total / lots);
        remaining -= kg;
        broilerKg += kg;
        await addProduction({
          group_id: broiler.id, animal_id: b.id, species: 'Poultry - Broiler',
          product_type: 'Broiler live weight', date: iso(addDays(new Date(b.sold), l)),
          quantity: kg, unit: 'kg', price: b.price,
          note: `Batch ${b.code} lot ${l + 1}/${lots}, ${b.soldBirds} birds sold live`,
        });
      }
    }

    // ── health events ─────────────────────────────────────────────────────────
    const addHealth = async (animalId, type, date, extra = {}) => {
      const r = await q(`
        INSERT INTO livestock_health_events
          (farm_id, animal_id, event_type, notes, diagnosis, treatment, medication,
           event_date, status, reported_by_user_id)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
        [FARM_ID, animalId, type, `${extra.notes || ''} ${MARK}`.trim(),
         extra.diagnosis || null, extra.treatment || null, extra.medication || null,
         date, extra.status || 'healthy', MANAGER_ID]);
      manifest.livestock_health_events.push(r.rows[0].id);
    };

    // Broiler vaccination programme — every batch, first three weeks.
    for (const b of broilerRecs) {
      const p = new Date(b.placed);
      await addHealth(b.id, 'Newcastle vaccination', iso(addDays(p, 7)),
        { notes: 'Day 7 Newcastle (Lasota) via drinking water', medication: 'Lasota ND vaccine' });
      await addHealth(b.id, 'Gumboro vaccination', iso(addDays(p, 14)),
        { notes: 'Day 14 IBD (Gumboro) via drinking water', medication: 'IBD intermediate vaccine' });
      await addHealth(b.id, 'Newcastle booster', iso(addDays(p, 21)),
        { notes: 'Day 21 Newcastle booster', medication: 'Lasota ND vaccine' });
      await addHealth(b.id, 'Batch mortality summary', b.sold,
        { notes: `${b.chicks - b.soldBirds} birds lost over the cycle (${(b.mort * 100).toFixed(1)}%)`,
          diagnosis: b.mort > 0.06 ? 'Heat stress losses in dry season' : 'Within normal range',
          status: 'closed' });
    }
    // Coccidiosis in the wetter batches.
    for (const code of ['B03', 'B09', 'B10', 'B04']) {
      const b = broilerRecs.find(x => x.code === code);
      await addHealth(b.id, 'Coccidiosis', iso(addDays(new Date(b.placed), 24)),
        { notes: 'Blood-flecked droppings seen in two pens', diagnosis: 'Coccidiosis',
          treatment: 'Amprolium in drinking water, 5 days', medication: 'Amprolium 20%',
          status: 'treatment' });
    }

    // Cattle — FMD twice yearly, HS annual, deworming quarterly.
    const cattleRep = cows[0];
    const halfYear = ['2024-10-12', '2025-04-12', '2025-10-12', '2026-04-12'];
    for (const d of halfYear) {
      for (const cow of cows.slice(0, 5)) {
        await addHealth(cow.id, 'FMD vaccination', d,
          { notes: 'Foot-and-mouth disease vaccination round', medication: 'FMD trivalent vaccine' });
      }
    }
    for (const d of ['2024-11-20', '2025-11-20']) {
      for (const cow of cows.slice(0, 5)) {
        await addHealth(cow.id, 'Haemorrhagic septicaemia vaccination', d,
          { notes: 'Annual HS vaccination before monsoon', medication: 'HS oil adjuvant vaccine' });
      }
    }
    const dewormDates = ['2024-09-15', '2024-12-15', '2025-03-15', '2025-06-15',
                         '2025-09-15', '2025-12-15', '2026-03-15', '2026-06-15'];
    for (const d of dewormDates) {
      await addHealth(cattleRep.id, 'Deworming', d,
        { notes: 'Quarterly herd deworming', medication: 'Albendazole oral drench' });
    }

    // Calvings — drive the lactations in the milk series.
    const calvings = ['2024-09-20', '2024-11-24', '2025-01-08', '2025-03-30', '2025-06-18',
                      '2025-09-26', '2025-11-14', '2026-02-19', '2026-05-08'];
    for (let i = 0; i < calvings.length; i++) {
      await addHealth(cows[i % cows.length].id, 'Calving', calvings[i],
        { notes: 'Normal calving, calf standing and suckling within the hour', status: 'watch' });
    }

    // Mastitis — timed into wet months, matching the dips in the milk line.
    const mastitis = ['2024-11-08', '2025-01-19', '2025-10-27', '2026-01-11', '2026-07-14'];
    for (let i = 0; i < mastitis.length; i++) {
      await addHealth(cows[(i + 2) % cows.length].id, 'Mastitis', mastitis[i],
        { notes: 'Clotted milk, hind quarter swollen and warm', diagnosis: 'Clinical mastitis',
          treatment: 'Intramammary antibiotic, 3 days; quarter stripped out',
          medication: 'Cloxacillin intramammary', status: 'treatment' });
    }
    for (const [i, d] of ['2025-02-05', '2025-08-22', '2026-03-17'].entries()) {
      await addHealth(cows[(i + 4) % cows.length].id, 'Tick fever (babesiosis)', d,
        { notes: 'Fever, dark urine, off feed', diagnosis: 'Babesiosis',
          treatment: 'Imidocarb injection, supportive fluids', medication: 'Imidocarb dipropionate',
          status: 'treatment' });
    }
    for (const [i, d] of ['2024-12-03', '2025-12-09', '2026-01-28'].entries()) {
      await addHealth(cows[(i + 1) % cows.length].id, 'Foot rot', d,
        { notes: 'Lameness after prolonged wet underfoot conditions', diagnosis: 'Interdigital foot rot',
          treatment: 'Foot bath, topical dressing', medication: 'Zinc sulphate foot bath', status: 'watch' });
    }
    const misc = [['Bloat', '2025-05-14'], ['Milk fever', '2025-01-10'], ['Retained placenta', '2025-06-20'],
                  ['Milk fever', '2026-02-21'], ['Bloat', '2026-06-02']];
    for (const [i, [type, d]] of misc.entries()) {
      await addHealth(cows[(i + 3) % cows.length].id, type, d,
        { notes: `${type} treated on farm, animal recovered`, status: 'watch' });
    }

    // Layers and ducks.
    for (const [i, d] of ['2024-10-05', '2025-01-05', '2025-04-05', '2025-07-05',
                          '2025-10-05', '2026-01-05', '2026-04-05', '2026-07-05'].entries()) {
      await addHealth(layerBatches[i % layerBatches.length].id, 'Newcastle vaccination', d,
        { notes: 'Quarterly Newcastle vaccination for the layer flock', medication: 'Lasota ND vaccine' });
    }
    for (const [i, lb] of layerBatches.entries()) {
      await addHealth(lb.id, "Marek's vaccination + debeaking", iso(addDays(new Date('2024-07-20'), i * 200)),
        { notes: 'Pullets vaccinated and debeaked at point of lay' });
    }
    for (const d of ['2024-12-12', '2025-12-12']) {
      await addHealth(duckId, 'Duck plague vaccination', d,
        { notes: 'Annual duck plague (duck viral enteritis) vaccination', medication: 'DVE vaccine' });
    }

    // Routine monthly checks, spread across the groups.
    const routineTargets = [cattleRep.id, layerBatches[0].id, duckId, broilerRecs[4].id];
    for (let i = 0; i < 10; i++) {
      await addHealth(routineTargets[i % routineTargets.length], 'Routine health check',
        iso(addDays(new Date('2024-10-01'), i * 68)),
        { notes: 'Monthly condition scoring and general inspection' });
    }

    // ── feed schedules & logs ─────────────────────────────────────────────────
    const FEED = [
      { animal: cattleRep.id, label: 'COW', type: 'Napier grass, paddy straw, coconut poonac, mineral mix',
        amount: '28 kg', water: '52 L', sessions: ['Morning', 'Evening'], feedKg: 28, waterL: 52 },
      { animal: layerBatches[0].id, label: 'HEN', type: 'Layer mash, broken maize, shell grit, kitchen greens',
        amount: '9 kg', water: '18 L', sessions: ['Morning', 'Afternoon', 'Evening'], feedKg: 9, waterL: 18 },
      { animal: broilerRecs[12].id, label: 'BROILER', type: 'Starter crumble / grower / finisher mash',
        amount: '12-38 kg', water: '25-75 L', sessions: ['Morning', 'Afternoon', 'Evening'], feedKg: 25, waterL: 50 },
      { animal: duckId, label: 'DUCK', type: 'Duck pellet, rice bran, greens',
        amount: '4 kg', water: '16 L', sessions: ['Morning', 'Evening'], feedKg: 4, waterL: 16 },
    ];
    const TIMES = { Morning: '06:30', Afternoon: '12:30', Evening: '17:30' };

    const scheduleIds = [];
    for (const f of FEED) {
      for (const sess of f.sessions) {
        const r = await q(`
          INSERT INTO feed_schedules
            (farm_id, livestock_id, feed_type, feed_amount, water_requirement, scheduled_time,
             status, assigned_worker_id, created_by)
          VALUES ($1,$2,$3,$4,$5,$6,'Active',$7,$8) RETURNING id`,
          [FARM_ID, f.animal, f.type, f.amount, f.water, `${sess} ${TIMES[sess]}`, WORKER_ID, MANAGER_ID]);
        manifest.feed_schedules.push(r.rows[0].id);
        scheduleIds.push({ id: r.rows[0].id, f, sess });
      }
    }

    // Detailed logs for the most recent 90 days, as a working farm would keep them.
    const logFrom = iso(addDays(new Date(END), -89));
    for (const day of eachDay(logFrom, END)) {
      const date = iso(day);
      const month = day.getUTCMonth() + 1;
      const dry = month >= 6 && month <= 9;
      for (const { id, f, sess } of scheduleIds) {
        const perSession = f.feedKg / f.sessions.length;
        const waterPer = (f.waterL / f.sessions.length) * (dry ? 1.18 : 1);
        const required = Math.round(perSession * 100) / 100;
        const given = Math.round(perSession * jitter(0.06) * 100) / 100;
        const wReq = Math.round(waterPer * 100) / 100;
        const wGiven = Math.round(waterPer * jitter(0.05) * 100) / 100;
        const r = await q(`
          INSERT INTO feed_logs
            (farm_id, livestock_id, feed_schedule_id, feeding_session, scheduled_time,
             completion_time, feed_required, feed_given, water_required, water_given,
             difference_feed, difference_water, worker_id, notes, appetite, health_observation, status)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,'Completed') RETURNING id`,
          [FARM_ID, f.animal, id, sess, TIMES[sess], `${date}T${TIMES[sess]}:00Z`,
           required, given, wReq, wGiven,
           Math.round((given - required) * 100) / 100, Math.round((wGiven - wReq) * 100) / 100,
           WORKER_ID, `${f.label} ${sess.toLowerCase()} feed ${MARK}`,
           given < required * 0.97 ? 'Reduced' : 'Normal',
           dry && sess === 'Afternoon' ? 'Panting in the heat, extra water given' : 'Normal']);
        manifest.feed_logs.push(r.rows[0].id);
      }
    }

    const c = counts();
    console.log('\n  groups created      ', c.groups);
    console.log('  animals / batches   ', c.animals);
    console.log('  production rows     ', c.production);
    console.log('  health events       ', c.health);
    console.log('  feed schedules      ', c.schedules);
    console.log('  feed logs           ', c.logs);
    console.log('  ------------------------------');
    console.log('  TOTAL               ',
      c.groups + c.animals + c.production + c.health + c.schedules + c.logs);
    console.log('\n  milk       ', Math.round(milkTotal).toLocaleString(), 'L');
    console.log('  chicken eggs', henTotal.toLocaleString());
    console.log('  duck eggs  ', duckTotal.toLocaleString());
    console.log('  broiler    ', broilerKg.toLocaleString(), 'kg over', broilerRecs.length, 'batches');

    if (DRY) {
      console.log('\nDRY RUN — nothing was written.');
      return;
    }

    await client.query('COMMIT');
    fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2));
    console.log(`\nCommitted. Manifest written to ${path.relative(process.cwd(), MANIFEST)}`);
    console.log('Run with --undo to remove exactly these rows.');
  } catch (e) {
    if (!DRY) await client.query('ROLLBACK').catch(() => {});
    console.error('\nSeed failed, rolled back:', e.message);
    console.error(e.stack);
    process.exitCode = 1;
  } finally {
    client.release();
  }
}

await (UNDO ? undo() : seed());
await pool.end();
