import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FiAlertCircle, FiPlus, FiX } from 'react-icons/fi';
import { Card } from '../../components/ui/Card';
import { apiFetch } from '../../utils/apiFetch';

type ExpenseRow = {
  id: string;
  expense_date: string | null;
  category: string;
  amount: number;
  description: string | null;
  notes: string | null;
  group_id: string | null;
  group_code: string | null;
  species: string | null;
  breed: string | null;
  farm_name: string | null;
};

type Group = {
  id: string;
  group_code: string;
  species: string | null;
  breed: string | null;
  count_current: number | null;
};

type Totals = {
  expenses: number;
  revenue: number;
  net: number;
  feed: number;
  veterinary: number;
  labour: number;
  housing: number;
  transport: number;
  other: number;
};

// Keep in step with CATEGORIES in livestockExpenseController.js.
const CATEGORIES = [
  { key: 'feed', label: 'Feed' },
  { key: 'veterinary', label: 'Veterinary / medicine' },
  { key: 'labour', label: 'Labour' },
  { key: 'housing', label: 'Housing / equipment' },
  { key: 'transport', label: 'Transport' },
  { key: 'other', label: 'Other' },
] as const;

type CategoryKey = (typeof CATEGORIES)[number]['key'];

const categoryLabel = (key: string) =>
  CATEGORIES.find((option) => option.key === key)?.label || key;

const money = (value: number | null | undefined) =>
  `Rs. ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const groupLabel = (group: Group) =>
  `${group.group_code}${group.species ? ` · ${group.species}` : ''}${group.breed ? ` · ${group.breed}` : ''}`;

const emptyForm = {
  expense_date: '',
  category: 'feed' as string,
  group_id: '',
  amount: '',
  description: '',
  notes: '',
};

type DraftKey = 'expense_date' | 'category' | 'group_id' | 'amount' | 'description' | 'notes';

export default function LivestockExpensesPanel({ scope = 'manager' }: { scope?: 'manager' | 'admin' }) {
  // Matches the crop tab: the super admin's view spans every farm and exists
  // for oversight, so it carries no write controls.
  const canEdit = scope !== 'admin';

  const [rows, setRows] = useState<ExpenseRow[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [totals, setTotals] = useState<Totals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [category, setCategory] = useState('All');

  const [showAdd, setShowAdd] = useState(false);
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
  const [draft, setDraft] = useState<Record<DraftKey, string>>({
    expense_date: '', category: 'feed', group_id: '', amount: '', description: '', notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchExpenses();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [category]);

  const fetchExpenses = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams();
      if (category !== 'All') params.set('category', category);
      const res = await apiFetch(`/api/livestock-expenses?${params.toString()}`);
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      setRows(Array.isArray(data.rows) ? data.rows : []);
      setGroups(Array.isArray(data.groups) ? data.groups : []);
      setTotals(data.totals || null);
    } catch (err) {
      console.error('Failed to load livestock expenses', err);
      setError('Could not load livestock costs.');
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
      expense_date: row.expense_date || '',
      category: row.category,
      group_id: row.group_id || '',
      amount: String(row.amount ?? 0),
      description: row.description || '',
      notes: row.notes || '',
    });
  };

  const saveEdit = async (id: string) => {
    try {
      setSaving(true);
      setError('');
      const res = await apiFetch(`/api/livestock-expenses/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expense_date: draft.expense_date,
          category: draft.category,
          group_id: draft.group_id || null,
          amount: Number(draft.amount || 0),
          description: draft.description.trim() || null,
          notes: draft.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Save failed');
      }
      setEditingId(null);
      setMessage('Livestock cost updated.');
      setTimeout(() => setMessage(''), 3000);
      fetchExpenses();
    } catch (err: any) {
      setError(err.message || 'Could not save the livestock cost.');
    } finally {
      setSaving(false);
    }
  };

  const createExpense = async () => {
    if (!form.expense_date || !(Number(form.amount) > 0)) {
      setError('Date and an amount above zero are required.');
      return;
    }
    try {
      setCreating(true);
      setError('');
      const res = await apiFetch('/api/livestock-expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          expense_date: form.expense_date,
          category: form.category,
          group_id: form.group_id || null,
          amount: Number(form.amount || 0),
          description: form.description.trim() || null,
          notes: form.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save the livestock cost.');
      }
      setShowAdd(false);
      setForm(emptyForm);
      setMessage('Livestock cost added.');
      setTimeout(() => setMessage(''), 3000);
      fetchExpenses();
    } catch (err: any) {
      setError(err.message || 'Could not save the livestock cost.');
    } finally {
      setCreating(false);
    }
  };

  const canSave = Boolean(form.expense_date && Number(form.amount) > 0);

  // Filtering by category leaves a partial cost figure, which would make the
  // net and margin read as if the farm spent far less than it did.
  const filtered = category !== 'All';
  const net = totals ? totals.net : 0;

  const listedTotal = useMemo(
    () => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    [rows],
  );

  return (
    <div className="space-y-6">
      <Card title="Filter" subtitle="Narrow the livestock costs shown below">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <label className="w-full space-y-2 sm:max-w-xs">
            <span className="text-sm font-semibold text-slate-500">Category</span>
            <select value={category} onChange={(e) => setCategory(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-500">
              <option value="All">All</option>
              {CATEGORIES.map((option) => (
                <option key={option.key} value={option.key}>{option.label}</option>
              ))}
            </select>
          </label>
          {canEdit && (
            <button
              onClick={() => { setShowAdd(true); setForm({ ...emptyForm, expense_date: today() }); setError(''); }}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <FiPlus className="h-4 w-4" />
              Add livestock cost
            </button>
          )}
        </div>
      </Card>

      {error && <Card><p className="text-rose-600">{error}</p></Card>}
      {message && <Card><p className="font-semibold text-emerald-600">{message}</p></Card>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Livestock revenue" value={money(totals?.revenue)} tone="text-slate-900" />
        <Stat
          label={filtered ? `${categoryLabel(category)} costs` : 'Total costs'}
          value={money(totals?.expenses)}
          tone="text-rose-600"
        />
        <Stat
          label="Net revenue"
          value={filtered ? '—' : money(net)}
          tone={net >= 0 ? 'text-emerald-600' : 'text-rose-600'}
        />
        <Stat
          label="Profit margin"
          value={!filtered && totals && totals.revenue ? `${((net / totals.revenue) * 100).toFixed(1)}%` : '—'}
          tone={net >= 0 ? 'text-emerald-600' : 'text-rose-600'}
        />
      </div>

      {filtered && (
        <p className="text-xs text-slate-500">
          Net revenue and margin are hidden while a category filter is on, because the cost
          figure beside them covers only {categoryLabel(category).toLowerCase()}.
        </p>
      )}

      <Card title="Cost breakdown" subtitle="Total spend by category across the selected costs">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
          {CATEGORIES.map(({ key, label }) => (
            <div key={key} className="rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-slate-900">
                {money(totals?.[key as CategoryKey])}
              </p>
            </div>
          ))}
        </div>
      </Card>

      <Card title="Livestock costs" subtitle={canEdit ? 'Click Edit to correct a cost' : 'Costs recorded across every farm'}>
        {loading ? (
          <p className="text-slate-500">Loading livestock costs...</p>
        ) : rows.length === 0 ? (
          <p className="text-slate-500">
            No livestock costs recorded yet.{canEdit ? ' Use “Add livestock cost” to record feed, veterinary and labour spend.' : ''}
          </p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Category</th>
                  <th className="px-4 py-3">Livestock group</th>
                  {scope === 'admin' && <th className="px-4 py-3">Farm</th>}
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3 text-right">Amount</th>
                  {canEdit && <th className="px-4 py-3 text-right">Action</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rows.map((row) => {
                  const editing = canEdit && editingId === row.id;

                  return (
                    <tr key={row.id} className="hover:bg-slate-50/60">
                      <td className="px-4 py-3 text-slate-600">
                        {editing ? (
                          <input type="date" value={draft.expense_date}
                            onChange={(e) => setDraft({ ...draft, expense_date: e.target.value })}
                            className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500" />
                        ) : (row.expense_date || '—')}
                      </td>
                      <td className="px-4 py-3">
                        {editing ? (
                          <select value={draft.category}
                            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                            className="w-44 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500">
                            {CATEGORIES.map((option) => (
                              <option key={option.key} value={option.key}>{option.label}</option>
                            ))}
                          </select>
                        ) : (
                          <span className="font-semibold text-slate-900">{categoryLabel(row.category)}</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {editing ? (
                          <select value={draft.group_id}
                            onChange={(e) => setDraft({ ...draft, group_id: e.target.value })}
                            className="w-52 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500">
                            <option value="">Farm-wide</option>
                            {groups.map((group) => (
                              <option key={group.id} value={group.id}>{groupLabel(group)}</option>
                            ))}
                          </select>
                        ) : row.group_code ? (
                          <>
                            <p className="font-medium text-slate-800">{row.group_code}</p>
                            <p className="text-xs text-slate-500">
                              {row.species || '—'}{row.breed ? ` · ${row.breed}` : ''}
                            </p>
                          </>
                        ) : (
                          <span className="text-slate-400">Farm-wide</span>
                        )}
                      </td>
                      {scope === 'admin' && <td className="px-4 py-3 text-slate-600">{row.farm_name || '—'}</td>}
                      <td className="px-4 py-3 text-slate-600">
                        {editing ? (
                          <input value={draft.description}
                            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                            className="w-52 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500" />
                        ) : (row.description || '—')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-rose-600">
                        {editing ? (
                          <input type="number" min="0" step="0.01" value={draft.amount}
                            onChange={(e) => setDraft({ ...draft, amount: e.target.value })}
                            className="w-28 rounded-lg border border-slate-300 px-2 py-1 text-right text-slate-900 outline-none focus:border-emerald-500" />
                        ) : money(row.amount)}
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
              <tfoot className="bg-slate-50 text-sm font-bold text-slate-900">
                <tr>
                  <td className="px-4 py-3" colSpan={scope === 'admin' ? 5 : 4}>
                    {rows.length} cost{rows.length === 1 ? '' : 's'}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-rose-600">{money(listedTotal)}</td>
                  {canEdit && <td />}
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>

      {showAdd && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center overscroll-contain bg-black/60 p-4 backdrop-blur-sm"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setShowAdd(false); }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-livestock-cost-title"
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-start gap-4 border-b border-white/10 px-7 py-5">
              <div className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
                <FiPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="add-livestock-cost-title" className="text-[19px] font-bold leading-tight tracking-tight text-white">
                  Add livestock cost
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Feed, veterinary care, labour and anything else the animals cost.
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

            <div className="flex-1 overflow-y-auto px-7 py-6">
              {error && (
                <div className="mb-6 flex items-start gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3">
                  <FiAlertCircle className="mt-0.5 h-4 w-4 flex-none text-rose-400" />
                  <p className="text-sm font-medium text-rose-200">{error}</p>
                </div>
              )}

              <FormSection eyebrow="Cost" hint="Date and amount are required; the rest helps you find this later.">
                <Field
                  ref={firstFieldRef}
                  label="Date"
                  required
                  type="date"
                  value={form.expense_date}
                  onChange={(v) => setForm({ ...form, expense_date: v })}
                />
                <label className="block">
                  <FieldLabel required>Category</FieldLabel>
                  <select
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    className={inputClass}
                  >
                    {CATEGORIES.map((option) => (
                      <option key={option.key} value={option.key}>{option.label}</option>
                    ))}
                  </select>
                </label>
                <label className="block sm:col-span-2">
                  <FieldLabel>Livestock group</FieldLabel>
                  <select
                    value={form.group_id}
                    onChange={(e) => setForm({ ...form, group_id: e.target.value })}
                    className={inputClass}
                  >
                    <option value="">Farm-wide — not tied to one group</option>
                    {groups.map((group) => (
                      <option key={group.id} value={group.id}>
                        {groupLabel(group)}{group.count_current ? ` (${group.count_current} animals)` : ''}
                      </option>
                    ))}
                  </select>
                  <span className="mt-1.5 block text-xs text-slate-500">
                    Leave farm-wide for shared costs such as a bulk feed delivery.
                  </span>
                </label>
                <Field
                  label="Amount"
                  required
                  type="number"
                  placeholder="0.00"
                  prefix="Rs."
                  value={form.amount}
                  onChange={(v) => setForm({ ...form, amount: v })}
                />
                <Field
                  label="Description"
                  placeholder="e.g. 500kg dairy meal"
                  value={form.description}
                  onChange={(v) => setForm({ ...form, description: v })}
                />
              </FormSection>

              <label className="mt-6 block">
                <FieldLabel>Notes</FieldLabel>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  placeholder="Supplier, invoice number, anything worth remembering."
                  className={`${inputClass} resize-y`}
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-950/40 px-7 py-4">
              <p className="text-xs text-slate-400">
                {canSave
                  ? <>Saving <span className="font-semibold text-slate-200">{money(Number(form.amount))}</span> of {categoryLabel(form.category).toLowerCase()}</>
                  : <><span className="font-semibold text-rose-400">*</span> Date and an amount above zero are required</>}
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
                  {creating ? 'Saving…' : 'Save cost'}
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
// shows the same focus ring. `[color-scheme:dark]` makes the native date picker
// and select popup render dark too.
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

// forwardRef so the dialog can put focus on the first field when it opens.
const Field = forwardRef<HTMLInputElement, {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  required?: boolean;
  placeholder?: string;
  prefix?: string;
}>(function Field({ label, value, onChange, type = 'text', required, placeholder, prefix }, ref) {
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
          className={`${inputClass} ${prefix ? 'pl-11' : ''} ${type === 'number' ? 'text-right tabular-nums' : ''}`}
        />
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
