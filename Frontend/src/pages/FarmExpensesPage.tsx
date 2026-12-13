import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FiAlertCircle, FiPlus, FiX } from 'react-icons/fi';
import { Card } from '../components/ui/Card';
import { SectionHeading } from '../components/ui/SectionHeading';
import { apiFetch } from '../utils/apiFetch';
import LivestockExpensesPanel from './expenses/LivestockExpensesPanel';

type ExpenseRow = {
  id: string;
  crop_name: string;
  variety: string | null;
  harvest_date: string | null;
  quantity: number;
  unit: string;
  price_per_unit: number;
  seed_cost: number;
  fertilizer_cost: number;
  pesticide_cost: number;
  machinery_cost: number;
  other_cost: number;
  total_expenses: number;
  total_revenue: number;
  net_profit: number;
  notes: string | null;
  farm_name: string | null;
  field_name: string | null;
};

type Totals = {
  expenses: number;
  revenue: number;
  net: number;
  seed_cost: number;
  fertilizer_cost: number;
  pesticide_cost: number;
  machinery_cost: number;
  other_cost: number;
};

const COST_FIELDS = [
  { key: 'seed_cost', label: 'Seed / planting' },
  { key: 'fertilizer_cost', label: 'Fertilizer' },
  { key: 'pesticide_cost', label: 'Pesticide / herbicide' },
  { key: 'machinery_cost', label: 'Machinery / harvesting' },
  { key: 'other_cost', label: 'Other' },
] as const;

type CostKey = (typeof COST_FIELDS)[number]['key'];

const money = (value: number | null | undefined) =>
  `Rs. ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Free text invites typos that break per-unit comparisons later.
const UNIT_OPTIONS = ['kg', 'g', 'litre', 'nuts', 'bunch', 'crate', 'sack', 'piece'];

type CropCycle = {
  id: string;
  crop_name: string;
  variety: string | null;
  field_id: string | null;
  actual_harvest_date: string | null;
};

const emptyForm = {
  crop_cycle_id: '',
  crop_name: '',
  variety: '',
  harvest_date: '',
  quantity: '',
  unit: 'kg',
  price_per_unit: '',
  seed_cost: '',
  fertilizer_cost: '',
  pesticide_cost: '',
  machinery_cost: '',
  other_cost: '',
  notes: '',
};

export default function FarmExpensesPage({ scope = 'manager' }: { scope?: 'manager' | 'admin' }) {
  // The super admin's view of this page is read-only: it spans every farm and
  // exists for oversight, so it offers no way to add or amend another farm's
  // figures. The farm manager owns the data and keeps the write controls.
  const canEdit = scope !== 'admin';
  // Crop costs hang off harvest batches and livestock costs stand alone, so the
  // two are different shapes; they share this page as tabs rather than being
  // forced into one table.
  const [tab, setTab] = useState<'crops' | 'livestock'>('crops');
  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [crop, setCrop] = useState('All');

  const [showAdd, setShowAdd] = useState(false);
  const [cropCycles, setCropCycles] = useState<CropCycle[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);

  const firstFieldRef = useRef<HTMLInputElement>(null);

  // Dialog behaviour: Escape closes, the page behind stops scrolling, and focus
  // lands on the first field so the form is usable from the keyboard alone.
  useEffect(() => {
    if (!showAdd) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setShowAdd(false);
    };
    document.addEventListener('keydown', onKey);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    firstFieldRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = previousOverflow;
    };
  }, [showAdd]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<CostKey, string>>({
    seed_cost: '', fertilizer_cost: '', pesticide_cost: '', machinery_cost: '', other_cost: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchExpenses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [crop]);

  useEffect(() => {
    fetchCropCycles();
  }, []);

  const fetchCropCycles = async () => {
    try {
      const res = await apiFetch('/api/crops');
      if (!res.ok) return;
      const data = await res.json();
      setCropCycles(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to load crop cycles', err);
    }
  };

  const fetchExpenses = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (crop !== 'All') params.set('crop', crop);
      const res = await apiFetch(`/api/analytics/expenses?${params.toString()}`);
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setTotals(data.totals || null);
    } catch (err) {
      console.error('Failed to load expenses', err);
      setError('Could not load expenses.');
      setRows([]);
      setTotals(null);
    } finally {
      setLoading(false);
    }
  };

  const startEdit = (row: ExpenseRow) => {
    setEditingId(row.id);
    setMessage('');
    setDraft({
      seed_cost: String(row.seed_cost ?? 0),
      fertilizer_cost: String(row.fertilizer_cost ?? 0),
      pesticide_cost: String(row.pesticide_cost ?? 0),
      machinery_cost: String(row.machinery_cost ?? 0),
      other_cost: String(row.other_cost ?? 0),
    });
  };

  const saveEdit = async (id: string) => {
    try {
      setSaving(true);
      const payload = Object.fromEntries(
        COST_FIELDS.map(({ key }) => [key, Number(draft[key] || 0)]),
      );
      const res = await apiFetch(`/api/analytics/expenses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Save failed');
      }
      setEditingId(null);
      setMessage('Expenses updated.');
      setTimeout(() => setMessage(''), 3000);
      fetchExpenses();
    } catch (err: any) {
      setError(err.message || 'Could not save expenses.');
    } finally {
      setSaving(false);
    }
  };

  // Picking an existing crop cycle fills in what we already know about it.
  const selectCycle = (cycleId: string) => {
    const cycle = cropCycles.find((item) => item.id === cycleId);
    setForm((prev) => ({
      ...prev,
      crop_cycle_id: cycleId,
      crop_name: cycle ? cycle.crop_name : prev.crop_name,
      variety: cycle?.variety || '',
      harvest_date: cycle?.actual_harvest_date ? String(cycle.actual_harvest_date).slice(0, 10) : prev.harvest_date,
    }));
  };

  const createExpense = async () => {
    if (!form.crop_name.trim() || !form.harvest_date) {
      setError('Crop and harvest date are required.');
      return;
    }
    try {
      setCreating(true);
      setError('');
      const res = await apiFetch('/api/analytics/harvests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          crop_cycle_id: form.crop_cycle_id || null,
          crop_name: form.crop_name.trim(),
          variety: form.variety.trim() || null,
          harvest_date: form.harvest_date,
          quantity: Number(form.quantity || 0),
          unit: form.unit || 'kg',
          price_per_unit: Number(form.price_per_unit || 0),
          seed_cost: Number(form.seed_cost || 0),
          fertilizer_cost: Number(form.fertilizer_cost || 0),
          pesticide_cost: Number(form.pesticide_cost || 0),
          machinery_cost: Number(form.machinery_cost || 0),
          other_cost: Number(form.other_cost || 0),
          notes: form.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save the expense.');
      }
      setShowAdd(false);
      setForm(emptyForm);
      setMessage('Expense added.');
      setTimeout(() => setMessage(''), 3000);
      fetchExpenses();
    } catch (err: any) {
      setError(err.message || 'Could not save the expense.');
    } finally {
      setCreating(false);
    }
  };

  const newExpenseTotal = useMemo(
    () => COST_FIELDS.reduce((sum, { key }) => sum + Number(form[key] || 0), 0),
    [form],
  );

  const newGrossRevenue = Number(form.quantity || 0) * Number(form.price_per_unit || 0);
  const newNet = newGrossRevenue - newExpenseTotal;
  // Save is blocked until the two required fields are filled, rather than letting
  // the click through and reporting the failure afterwards.
  const canSave = Boolean(form.crop_name.trim() && form.harvest_date);

  const cropOptions = useMemo(
    () => ['All', ...Array.from(new Set(rows.map((row) => row.crop_name))).sort()],
    [rows],
  );

  const draftTotal = useMemo(
    () => COST_FIELDS.reduce((sum, { key }) => sum + Number(draft[key] || 0), 0),
    [draft],
  );

  return (
    <div className="section-shell space-y-6 py-10">
      <SectionHeading
        eyebrow={scope === 'admin' ? 'Administration' : 'Farm Manager'}
        title="Farm Expenses"
        description="What the farm spends, on crops and on livestock. Revenue reported across the app is shown after these expenses are deducted."
        tone="light"
      />

      <div className="flex gap-2 rounded-2xl border border-slate-200 bg-slate-100 p-1.5" role="tablist">
        {([['crops', 'Crops'], ['livestock', 'Livestock']] as const).map(([key, label]) => (
          <button
            key={key}
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`flex-1 rounded-xl px-5 py-2.5 text-sm font-bold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
              tab === key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'livestock' ? <LivestockExpensesPanel scope={scope} /> : (
      <>

      <Card title="Filter" subtitle="Narrow the harvest batches shown below">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="w-full space-y-2 sm:max-w-xs">
            <span className="text-sm font-semibold text-slate-500">Crop</span>
            <select value={crop} onChange={(e) => setCrop(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-500">
              {cropOptions.map((option) => <option key={option} value={option}>{option}</option>)}
            </select>
          </label>
          {canEdit && (
            <button
              onClick={() => { setShowAdd(true); setForm(emptyForm); setError(''); }}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <FiPlus className="h-4 w-4" />
              Add expense
            </button>
          )}
        </div>
      </Card>

      {error && <Card><p className="text-rose-600">{error}</p></Card>}
      {message && <Card><p className="font-semibold text-emerald-600">{message}</p></Card>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Gross revenue" value={money(totals?.revenue)} tone="text-slate-900" />
        <Stat label="Total expenses" value={money(totals?.expenses)} tone="text-rose-600" />
        <Stat label="Net revenue" value={money(totals?.net)} tone={(totals?.net ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'} />
        <Stat
          label="Profit margin"
          value={totals && totals.revenue ? `${((totals.net / totals.revenue) * 100).toFixed(1)}%` : '—'}
          tone={(totals?.net ?? 0) >= 0 ? 'text-emerald-600' : 'text-rose-600'}
        />
      </div>

      <Card title="Expense breakdown" subtitle="Total spend by category across the selected batches">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {COST_FIELDS.map(({ key, label }) => (
            <div key={key} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">{money(totals?.[key])}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Harvest batches" subtitle="Click Edit to record or correct the expenses for a batch">
        {loading ? (
          <p className="text-slate-500">Loading expenses...</p>
        ) : rows.length === 0 ? (
          <p className="text-slate-500">No harvest batches for this filter.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Crop</th>
                  <th className="px-4 py-3">Harvest date</th>
                  {scope === 'admin' && <th className="px-4 py-3">Farm</th>}
                  <th className="px-4 py-3 text-right">Gross revenue</th>
                  {COST_FIELDS.map(({ key, label }) => (
                    <th key={key} className="px-4 py-3 text-right">{label}</th>
                  ))}
                  <th className="px-4 py-3 text-right">Total expenses</th>
                  <th className="px-4 py-3 text-right">Net revenue</th>
                  {canEdit && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rows.map((row) => {
                  const editing = canEdit && editingId === row.id;
                  const net = editing ? row.total_revenue - draftTotal : row.net_profit;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3">
                        <p className="font-semibold text-slate-900">{row.crop_name}</p>
                        <p className="text-xs text-slate-500">
                          {row.variety || '—'} · {Number(row.quantity).toLocaleString()} {row.unit}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-slate-600">{row.harvest_date || '—'}</td>
                      {scope === 'admin' && <td className="px-4 py-3 text-slate-600">{row.farm_name || '—'}</td>}
                      <td className="px-4 py-3 text-right tabular-nums text-slate-900">{money(row.total_revenue)}</td>

                      {COST_FIELDS.map(({ key }) => (
                        <td key={key} className="px-4 py-3 text-right tabular-nums">
                          {editing ? (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={draft[key]}
                              onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
                              className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right text-slate-900 outline-none focus:border-emerald-500"
                            />
                          ) : (
                            <span className="text-slate-600">{money(row[key])}</span>
                          )}
                        </td>
                      ))}

                      <td className="px-4 py-3 text-right font-semibold tabular-nums text-rose-600">
                        {money(editing ? draftTotal : row.total_expenses)}
                      </td>
                      <td className={`px-4 py-3 text-right font-bold tabular-nums ${net >= 0 ? 'text-emerald-600' : 'text-rose-600'}`}>
                        {money(net)}
                      </td>
                      {canEdit && (
                        <td className="px-4 py-3 text-right">
                          {editing ? (
                            <div className="flex justify-end gap-2">
                              <button onClick={() => saveEdit(row.id)} disabled={saving}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
                                {saving ? 'Saving...' : 'Save'}
                              </button>
                              <button onClick={() => setEditingId(null)}
                                className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50">
                                Cancel
                              </button>
                            </div>
                          ) : (
                            <button onClick={() => startEdit(row)}
                              className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-800">
                              Edit
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      </>
      )}

      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAdd(false); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-expense-title"
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl"
          >
            {/* Header */}
            <div className="flex items-start gap-4 border-b border-white/10 px-7 py-5">
              <div className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
                <FiPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="add-expense-title" className="text-[19px] font-bold leading-tight tracking-tight text-white">
                  Add expense
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Record what a harvest batch cost, and what it earned.
                </p>
              </div>
              <button
                onClick={() => setShowAdd(false)}
                aria-label="Close"
                className="-mr-2 -mt-1 flex-none rounded-lg p-2 text-slate-400 transition-colors hover:bg-white/10 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
              >
                <FiX className="h-5 w-5" />
              </button>
            </div>

            {/* Body */}
            <div className="flex-1 overflow-y-auto px-7 py-6">
              {error && (
                <div className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                  <FiAlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-400" />
                  <p className="text-sm font-medium text-rose-200">{error}</p>
                </div>
              )}

              <FormSection
                eyebrow="Harvest batch"
                hint="Link an existing crop cycle to fill these in, or type them by hand."
              >
                <label className="block sm:col-span-2">
                  <FieldLabel>Existing crop cycle</FieldLabel>
                  <select
                    value={form.crop_cycle_id}
                    onChange={(e) => selectCycle(e.target.value)}
                    className={inputClass}
                  >
                    <option value="">Not linked — enter crop manually</option>
                    {cropCycles.map((cycle) => (
                      <option key={cycle.id} value={cycle.id}>
                        {cycle.crop_name}{cycle.variety ? ` · ${cycle.variety}` : ''}
                      </option>
                    ))}
                  </select>
                </label>

                <Field
                  ref={firstFieldRef}
                  label="Crop"
                  required
                  placeholder="e.g. Tomato"
                  value={form.crop_name}
                  onChange={(v) => setForm({ ...form, crop_name: v })}
                />
                <Field
                  label="Variety"
                  placeholder="e.g. Thilina"
                  value={form.variety}
                  onChange={(v) => setForm({ ...form, variety: v })}
                />
                <Field
                  label="Harvest date"
                  required
                  type="date"
                  value={form.harvest_date}
                  onChange={(v) => setForm({ ...form, harvest_date: v })}
                />
                <label className="block">
                  <FieldLabel>Unit</FieldLabel>
                  <select
                    value={form.unit}
                    onChange={(e) => setForm({ ...form, unit: e.target.value })}
                    className={inputClass}
                  >
                    {UNIT_OPTIONS.map((unit) => <option key={unit} value={unit}>{unit}</option>)}
                  </select>
                </label>
                <Field
                  label="Quantity harvested"
                  type="number"
                  placeholder="0"
                  suffix={form.unit}
                  value={form.quantity}
                  onChange={(v) => setForm({ ...form, quantity: v })}
                />
                <Field
                  label="Price per unit"
                  type="number"
                  placeholder="0.00"
                  prefix="Rs."
                  value={form.price_per_unit}
                  onChange={(v) => setForm({ ...form, price_per_unit: v })}
                />
              </FormSection>

              <FormSection eyebrow="Costs" hint="Leave a category blank if it does not apply.">
                {COST_FIELDS.map(({ key, label }) => (
                  <Field
                    key={key}
                    label={label}
                    type="number"
                    placeholder="0.00"
                    prefix="Rs."
                    value={form[key]}
                    onChange={(v) => setForm({ ...form, [key]: v })}
                  />
                ))}
              </FormSection>

              {/* Live summary — the reason this form exists, so it gets real weight. */}
              <div className="mt-6 overflow-hidden rounded-xl border border-white/10">
                <div className="grid grid-cols-3 divide-x divide-white/10 bg-slate-800/60">
                  <SummaryCell label="Gross revenue" value={money(newGrossRevenue)} tone="text-white" />
                  <SummaryCell label="Total costs" value={money(newExpenseTotal)} tone="text-rose-400" />
                  <SummaryCell
                    label="Net"
                    value={money(newNet)}
                    tone={newNet >= 0 ? 'text-emerald-300' : 'text-rose-400'}
                    emphasis
                  />
                </div>
                <p className="border-t border-white/10 bg-slate-900 px-4 py-2.5 text-xs text-slate-400">
                  {Number(form.quantity || 0) > 0 && Number(form.price_per_unit || 0) > 0
                    ? `${Number(form.quantity).toLocaleString()} ${form.unit} at ${money(Number(form.price_per_unit))} each, less ${money(newExpenseTotal)} of costs.`
                    : 'Enter a quantity and price per unit to see the revenue for this batch.'}
                </p>
              </div>

              <label className="mt-6 block">
                <FieldLabel>Notes</FieldLabel>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  placeholder="Anything worth remembering about this batch — weather, buyer, losses."
                  className={`${inputClass} resize-y`}
                />
              </label>
            </div>

            {/* Footer */}
            <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-950/40 px-7 py-4">
              <p className="text-xs text-slate-400">
                {canSave
                  ? <>Saving as <span className="font-semibold text-slate-200">{form.crop_name.trim()}</span></>
                  : <><span className="font-semibold text-rose-400">*</span> Crop and harvest date are required</>}
              </p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setShowAdd(false)}
                  disabled={creating}
                  className="rounded-xl px-4 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400"
                >
                  Cancel
                </button>
                <button
                  onClick={createExpense}
                  disabled={creating || !canSave}
                  className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-500 disabled:shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  {creating ? 'Saving…' : 'Save expense'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// One input style, so every control in the dialog sits on the same baseline and
// shows the same focus ring. A visible focus state is a requirement, not a flourish.
// `[color-scheme:dark]` makes the native date picker and select popup render dark
// too — without it the browser draws them white on this surface.
const inputClass =
  'w-full rounded-xl border border-white/10 bg-slate-800 px-3.5 py-2.5 text-[15px] text-white ' +
  'placeholder:text-slate-500 transition-colors outline-none [color-scheme:dark] ' +
  'focus:border-emerald-400 focus:ring-2 focus:ring-emerald-400/25';

function FieldLabel({ children, required }: { children: ReactNode; required?: boolean }) {
  return (
    <span className="mb-1.5 block text-[13px] font-medium text-slate-300">
      {children}
      {required && (
        <>
          <span aria-hidden="true" className="ml-0.5 text-rose-400">*</span>
          <span className="sr-only"> (required)</span>
        </>
      )}
    </span>
  );
}

function FormSection({ eyebrow, hint, children }: { eyebrow: string; hint?: string; children: ReactNode }) {
  return (
    <section className="border-t border-white/10 pt-5 first:border-t-0 first:pt-0 [&+&]:mt-6">
      <h4 className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300/80">{eyebrow}</h4>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
      <div className="mt-4 grid gap-x-4 gap-y-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function SummaryCell({ label, value, tone, emphasis }: {
  label: string; value: string; tone: string; emphasis?: boolean;
}) {
  return (
    <div className={`px-4 py-3 ${emphasis ? 'bg-slate-800' : ''}`}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
      <p className={`mt-1 font-bold tabular-nums ${emphasis ? 'text-lg' : 'text-[15px]'} ${tone}`}>{value}</p>
    </div>
  );
}

// forwardRef so the dialog can put focus on the first field when it opens.
const Field = forwardRef<HTMLInputElement, {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  prefix?: string;
  suffix?: string;
}>(function Field({ label, value, onChange, type = 'text', required, placeholder, prefix, suffix }, ref) {
  return (
    <label className="block">
      <FieldLabel required={required}>{label}</FieldLabel>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm font-medium text-slate-500">
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          type={type}
          value={value}
          required={required}
          aria-required={required}
          placeholder={placeholder}
          min={type === 'number' ? '0' : undefined}
          step={type === 'number' ? '0.01' : undefined}
          onChange={(e) => onChange(e.target.value)}
          className={`${inputClass} ${prefix ? 'pl-11' : ''} ${suffix ? 'pr-14' : ''} ${
            type === 'number' ? 'text-right tabular-nums' : ''
          }`}
        />
        {suffix && (
          <span className="pointer-events-none absolute inset-y-0 right-0 flex items-center pr-3.5 text-sm font-medium text-slate-500">
            {suffix}
          </span>
        )}
      </div>
    </label>
  );
});

function Stat({ label, value, tone }: { label: string; value: string; tone: string }) {
  return (
    <Card className="border-slate-200 bg-slate-50">
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-black tabular-nums ${tone}`}>{value}</p>
    </Card>
  );
}
