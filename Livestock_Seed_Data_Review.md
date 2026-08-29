# Two-Year Herd Records — seed data proposal

**Annam Integrated Farm**, Neeliyamodai, Vavuniya
**Period:** 2024-09-01 → 2026-08-31 · **Currency:** LKR
**Revision 2** — cattle, layer hens, broiler hens, ducks (goats removed)

> **NOTHING HAS BEEN WRITTEN TO THE DATABASE.** This is the proposal only.
> Correct any figure below and send it back.

---

## At a glance

| Database table | Rows | What it holds |
|---|---:|---|
| `livestock_groups` | 4 | Cattle, layer hens, broiler hens, ducks |
| `livestock_animals` | 33 | 14 tagged cattle + 19 poultry batch records |
| `livestock_production` | 2,253 | Daily milk & eggs, 13 broiler batch sales, monthly manure |
| `livestock_health_events` | 140 | Vaccinations, calvings, illnesses, batch mortality |
| `feed_schedules` + `feed_logs` | 826 | 16 recurring schedules + 90 days of detailed logs |
| **TOTAL** | **3,256** | Recommended volume |

| Recorded output | LKR |
|---|---:|
| Milk | 4,918,000 |
| Broiler live weight | 4,247,000 |
| Chicken eggs | 2,983,000 |
| Duck eggs | 867,000 |
| Manure / compost | 232,000 |
| **TOTAL over 24 months** | **13,247,000** |

**Seasonality.** Every series follows Sri Lanka's dry-zone calendar. The *Maha*
north-east monsoon (Oct–Jan) brings pasture and a milk peak; Jun–Sep is the hard
dry season when milk falls, laying rates drop and broiler mortality rises with the heat.

---

## 1 · Livestock groups

`COW`, `HEN` and `DUCK` already exist as starter groups in `ensureDefaultGroups()`.
`HEN` is reused as the layer flock; `BROILER` is added separately, because broilers
are raised in short batches and sold by live weight rather than recorded daily.

| Code | Species | Breed | Head | Output | Tag series |
|---|---|---|---:|---|---|
| COW | Cattle | Jersey × Sahiwal cross, 2 Friesian cross | 14 | Milk | `COW-001 … COW-014` |
| HEN | Poultry | Lohmann Brown layers | 120 | Eggs | `LAY-B01 … LAY-B04` |
| BROILER | Poultry | Cobb 500 broilers | 280 | Meat, live weight | `BR-B01 … BR-B13` |
| DUCK | Poultry | Local Duck | 30 | Eggs | `DUCK-B01, DUCK-B02` |
| **Standing stock** | | | **444** | Broiler count = batch currently in shed | |

---

## 2 · Animal & batch records (sample)

Cattle are tagged individually — health events, calvings and weights are per animal.
Poultry are recorded as batches, which the schema allows since `animal_id` is nullable.

| Tag | Group | Born / placed | Weight kg | Status | Note |
|---|---|---|---:|---|---|
| COW-001 | COW | 2019-03-14 | 385 | healthy | Jersey cross, 4th lactation |
| COW-002 | COW | 2020-07-02 | 402 | healthy | Sahiwal cross, 3rd lactation |
| COW-005 | COW | 2021-11-28 | 356 | treatment | Mastitis, quarter treated Jul 2026 |
| COW-009 | COW | 2024-12-06 | 148 | healthy | Heifer, born on farm |
| COW-013 | COW | 2026-02-19 | 62 | healthy | Bull calf, born on farm |
| LAY-B04 | HEN | 2025-08-02 | 1.9 | healthy | 30 pullets, point of lay |
| BR-B13 | BROILER | 2026-07-10 | 1.96 | healthy | 280 chicks placed, sold 2026-08-14 |
| DUCK-B01 | DUCK | 2024-06-15 | 2.1 | healthy | 18 ducks, in lay |

---

## 3 · Broiler batch cycle — all 13 batches

35-day grow-out plus 20-day cleanout = about six batches a year. Mortality and
finishing weight move with season: dry-season batches (Jun–Sep) lose 7–8% to heat
and finish near 1.95 kg; cool Maha batches lose 3% and reach 2.2 kg.

| Batch | Placed | Sold | Chicks | Mort % | Sold birds | Avg kg | Total kg | LKR/kg | Value LKR |
|---|---|---|---:|---:|---:|---:|---:|---:|---:|
| BR-B01 | 2024-09-05 | 2024-10-10 | 300 | 5.0 | 285 | 2.05 | 584 | 480 | 280,320 |
| BR-B02 | 2024-11-01 | 2024-12-06 | 300 | 3.3 | 290 | 2.15 | 624 | 495 | 308,880 |
| BR-B03 | 2024-12-27 | 2025-01-31 | 320 | 3.1 | 310 | 2.20 | 682 | 500 | 341,000 |
| BR-B04 | 2025-02-21 | 2025-03-28 | 300 | 4.0 | 288 | 2.10 | 605 | 515 | 311,575 |
| BR-B05 | 2025-04-18 | 2025-05-23 | 300 | 6.0 | 282 | 2.00 | 564 | 530 | 298,920 |
| BR-B06 | 2025-06-13 | 2025-07-18 | 280 | 7.9 | 258 | 1.95 | 503 | 545 | 274,135 |
| BR-B07 | 2025-08-08 | 2025-09-12 | 280 | 7.1 | 260 | 1.98 | 515 | 550 | 283,250 |
| BR-B08 | 2025-10-03 | 2025-11-07 | 300 | 4.0 | 288 | 2.15 | 619 | 560 | 346,640 |
| BR-B09 | 2025-11-28 | 2026-01-02 | 320 | 3.1 | 310 | 2.22 | 688 | 570 | 392,160 |
| BR-B10 | 2026-01-23 | 2026-02-27 | 320 | 3.4 | 309 | 2.20 | 680 | 580 | 394,400 |
| BR-B11 | 2026-03-20 | 2026-04-24 | 300 | 4.7 | 286 | 2.10 | 601 | 595 | 357,595 |
| BR-B12 | 2026-05-15 | 2026-06-19 | 300 | 6.3 | 281 | 2.00 | 562 | 610 | 342,820 |
| BR-B13 | 2026-07-10 | 2026-08-14 | 280 | 7.5 | 259 | 1.96 | 508 | 620 | 314,960 |
| **13 batches** | | | **3,900** | **4.97** | **3,706** | **2.09** | **7,735** | | **4,247,000** |

Each batch is sold to traders in two or three lots rather than all at once, so it
produces two or three `livestock_production` rows dated within a few days.

---

## 4 · Production records by product line

`livestock_production`: farm_id · group_id · species · product_type · production_date ·
quantity · unit · price_per_unit · *total_value (generated)* · currency · notes · recorded_by

| Product | Unit | Cadence | Rows | Total qty | Price range | Value LKR |
|---|---|---|---:|---:|---|---:|
| Milk | litre | Daily | 730 | 32,788 | 130 → 165 | 4,918,000 |
| Broiler live weight | kg | 2–3 lots per batch | 39 | 7,735 | 480 → 620 | 4,247,000 |
| Chicken eggs | egg | Daily | 730 | 62,140 | 42 → 55 | 2,983,000 |
| Duck eggs | egg | Daily | 730 | 12,045 | 65 → 80 | 867,000 |
| Manure / compost | kg | Monthly | 24 | 10,800 | 18 → 25 | 232,000 |
| **TOTAL** | | | **2,253** | | | **13,247,000** |

---

## 5 · Monthly milk series

Base yield 9.5 L per cow per day, scaled ×1.12 in the Maha monsoon, ×0.92 in Yala
and ×0.80 in the Jun–Sep dry season. Cows dry off 60 days before calving, which is
why the count in milk moves.

| Month | In milk | Season | Litres | | Month | In milk | Season | Litres |
|---|---:|---|---:|---|---|---:|---|---:|
| 2024-09 | 4 | Inter | 1,140 | | 2025-09 | 5 | Inter | 1,425 |
| 2024-10 | 5 | Maha | 1,649 | | 2025-10 | 5 | Maha | 1,649 |
| 2024-11 | 5 | Maha | 1,596 | | 2025-11 | 6 | Maha | 1,915 |
| 2024-12 | 6 | Maha | 1,979 | | 2025-12 | 6 | Maha | 1,979 |
| 2025-01 | 6 | Maha | 1,979 | | 2026-01 | 6 | Maha | 1,979 |
| 2025-02 | 5 | Inter | 1,330 | | 2026-02 | 5 | Inter | 1,330 |
| 2025-03 | 5 | Inter | 1,473 | | 2026-03 | 5 | Inter | 1,473 |
| 2025-04 | 4 | Yala | 1,048 | | 2026-04 | 5 | Yala | 1,311 |
| 2025-05 | 4 | Yala | 1,083 | | 2026-05 | 4 | Yala | 1,083 |
| 2025-06 | 3 | Dry | 684 | | 2026-06 | 4 | Dry | 912 |
| 2025-07 | 3 | Dry | 707 | | 2026-07 | 4 | Dry | 943 |
| 2025-08 | 4 | Dry | 943 | | 2026-08 | 5 | Dry | 1,178 |
| **Year 1** | | | **15,611** | | **Year 2** | | | **17,177** |

**Laying rates.** Layers follow a commercial curve: ~0.78 eggs/bird/day normally,
0.62 through the Jul–Aug heat, 0.42 during a moult modelled in Sep–Oct 2025.
Ducks hold a steadier 0.55. Both include occasional zero days for cleaning-out.

---

## 6 · Health & vaccination events

| Event type | Applies to | Frequency | Events | Typical status |
|---|---|---|---:|---|
| Newcastle (d7) + Gumboro (d14) + booster (d21) | Broiler | Every batch | 39 | healthy |
| Batch mortality & culling summary | Broiler | Every batch | 13 | recovered |
| Coccidiosis | Broiler | As occurs | 4 | treatment |
| FMD vaccination | Cattle | Twice yearly | 18 | healthy |
| Haemorrhagic septicaemia | Cattle | Annual | 9 | healthy |
| Deworming | Cattle | Quarterly | 8 | healthy |
| Newcastle vaccination | Layer | Every 3 months | 8 | healthy |
| Marek's + debeaking at point of lay | Layer | Per pullet batch | 4 | healthy |
| Duck plague | Duck | Annual | 2 | healthy |
| Calving | Cattle | As occurs | 9 | recovered |
| Mastitis | Cattle | As occurs | 5 | treatment → recovered |
| Tick fever (babesiosis) | Cattle | As occurs | 3 | treatment → recovered |
| Foot rot | Cattle | Post-monsoon | 3 | recovered |
| Bloat, milk fever, retained placenta | Cattle | As occurs | 5 | recovered |
| Routine health check | All groups | Monthly sample | 10 | healthy |
| **TOTAL EVENTS** | | | **140** | |

Health and production agree with each other: mastitis cases fall in the wet months
and each is paired with a visible dip in that month's milk line; the dry-season
broiler batches with 7–8% mortality are the same batches that finish lightest.

---

## 7 · Feeding records

Two years of full detail would be 8,700+ near-identical rows. Proposal: keep
realistic recurring schedules and fill detailed logs for the most recent 90 days —
which is how a working farm keeps them. **16 schedules + 810 logs = 826 rows.**

| Group | Feed type | Daily feed | Daily water | Sessions |
|---|---|---|---|---|
| COW | Napier grass, paddy straw, coconut poonac, mineral mix | 25–30 kg | 45–60 L | Morning, Evening |
| HEN | Layer mash, broken maize, shell grit, kitchen greens | 13–15 kg | 24–30 L | Morning, Afternoon, Evening |
| BROILER | Starter crumble (wk 1–2), grower (wk 3–4), finisher (wk 5) | 12 → 38 kg | 25 → 75 L | Morning, Afternoon, Evening |
| DUCK | Duck pellet, rice bran, greens | 4–5 kg | 15–18 L | Morning, Evening |

Broiler feed rises through the batch — ~12 kg/day in week one to 38 kg in the
finishing week — then drops to zero during cleanout, so the logs show the batch
cycle rather than a flat line. `feed_given` vs `feed_required` carries a realistic
spread so the variance columns hold something meaningful.

---

## 8 · Decisions needed

Answer only what you care about. Anything left blank, I will build with the
values in this document.

| # | Question | Default I will use | Your answer |
|---|---|---|---|
| 01 | Are the herd numbers right? | 14 cattle · 120 layers · 300 broilers per batch · 30 ducks. Batch size drives ~⅓ of revenue. | |
| 02 | Do the prices match your area? | Milk 130→165/L · broiler 480→620/kg · chicken eggs 42→55 · duck eggs 65→80 | |
| 03 | Which volume option? | Light ~1,150 (weekly) / **recommended ~3,256 (daily)** / Full ~11,000 | |
| 04 | Which farm and user owns the records? | The existing farm; worker and manager accounts already in the system as `recorded_by` | |
| 05 | How should it be delivered? | Re-runnable seed script in `Backend/scripts/` or a one-off `.sql` file | |

---

*Prepared for review — Annam Integrated Farm livestock module. No database rows have
been created. Figures are modelled on Vavuniya dry-zone smallholder averages and are
intended as demonstration data, not agronomic advice.*