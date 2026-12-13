import { forwardRef, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { FiAlertCircle, FiPlus, FiX } from 'react-icons/fi';
import { Card } from '../../components/ui/Card';
import { apiFetch } from '../../utils/apiFetch';

export type RevenueRow = {
  id: string;
  revenue_date: string | null;
  kind: string;
  crop_name: string;
  description: string | null;
  amount: number;
  quantity: number | null;
  unit: string | null;
  currency: string;
  reference_no: string | null;
  notes: string | null;
  farm_name: string | null;
};

const money = (value: number | null | undefined) =>
  `Rs. ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const today = () => {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
};

const emptyForm = {
  revenue_date: '',
  crop_name: '',
  description: '',
  quantity: '',
  amount: '',
  notes: '',
};

/** A product as the marketplace lists it - the price is what makes the amount. */
type ProductOption = {
  name: string;
  price: number;
  unit: string | null;
};

type DraftKey = 'revenue_date' | 'crop_name' | 'description' | 'amount' | 'notes';

type Props = {
  kind: 'crop' | 'livestock';
  scope: 'manager' | 'admin';
  from: string;
  to: string;
  /** Lets the page refresh its tiles when an entry is added or edited. */
  onChanged: () => void;
};

// One panel serves both tabs: the only differences are which rows it asks for
// and what the name column is called, so they are props rather than a fork.
export default function ManualRevenuePanel({ kind, scope, from, to, onChanged }: Props) {
  const canEdit = scope !== 'admin';
  const isLivestock = kind === 'livestock';
  const nameLabel = isLivestock ? 'Product name' : 'Crop name';

  const [rows, setRows] = useState<RevenueRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  // The name can only be something the farm actually has listed on the
  // marketplace, so it is picked from this list rather than typed - and the
  // listing's price is what turns a quantity into an amount.
  const [products, setProducts] = useState<ProductOption[]>([]);
  const productNames = useMemo(() => products.map((product) => product.name), [products]);

  const [showAdd, setShowAdd] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [creating, setCreating] = useState(false);

  const firstFieldRef = useRef<HTMLSelectElement>(null);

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
    revenue_date: '', crop_name: '', description: '', amount: '', notes: '',
  });
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    fetchRows();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [kind, from, to]);

  // The catalogue does not depend on the date filter, so it is fetched once per
  // tab rather than on every range change.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await apiFetch(`/api/revenue/products?kind=${kind}`);
        if (!res.ok) throw new Error('Request failed');
        const data = await res.json();
        if (!cancelled) setProducts(Array.isArray(data.products) ? data.products : []);
      } catch (err) {
        console.error('Failed to load marketplace products', err);
        if (!cancelled) setProducts([]);
      }
    })();
    return () => { cancelled = true; };
  }, [kind]);

  const fetchRows = async () => {
    try {
      setLoading(true);
      setError('');
      const params = new URLSearchParams({ kind });
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const res = await apiFetch(`/api/revenue?${params.toString()}`);
      if (!res.ok) throw new Error('Request failed');
      const data = await res.json();
      setRows(Array.isArray(data.rows) ? data.rows : []);
    } catch (err) {
      console.error('Failed to load revenue entries', err);
      setError('Could not load revenue entries.');
      setRows([]);
    } finally {
      setLoading(false);
    }
  };

  const refresh = () => { fetchRows(); onChanged(); };

  const startEdit = (row: RevenueRow) => {
    setEditingId(row.id);
    setMessage('');
    setDraft({
      revenue_date: row.revenue_date || '',
      crop_name: row.crop_name || '',
      description: row.description || '',
      amount: String(row.amount ?? 0),
      notes: row.notes || '',
    });
  };

  const saveEdit = async (id: string) => {
    try {
      setSaving(true);
      setError('');
      const res = await apiFetch(`/api/revenue/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          revenue_date: draft.revenue_date,
          crop_name: draft.crop_name.trim(),
          description: draft.description.trim() || null,
          amount: Number(draft.amount || 0),
          notes: draft.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Save failed');
      }
      setEditingId(null);
      setMessage('Revenue entry updated.');
      setTimeout(() => setMessage(''), 3000);
      refresh();
    } catch (err: any) {
      setError(err.message || 'Could not save the revenue entry.');
    } finally {
      setSaving(false);
    }
  };

  const selectedProduct = useMemo(
    () => products.find((product) => product.name === form.crop_name) || null,
    [products, form.crop_name],
  );

  /**
   * The amount follows quantity x the marketplace price, recalculated whenever
   * either changes. It stays an ordinary editable field: a sale at an agreed
   * price, or a part payment, will not match the listing, and typing over the
   * figure is quicker than explaining that in the notes.
   */
  const priceFrom = (quantity: string, product: ProductOption | null) => {
    const count = Number(quantity);
    if (!product || !Number.isFinite(count) || count <= 0) return null;
    return (count * product.price).toFixed(2);
  };

  const chooseProduct = (name: string) => {
    const product = products.find((option) => option.name === name) || null;
    const amount = priceFrom(form.quantity, product);
    setForm({ ...form, crop_name: name, amount: amount ?? form.amount });
  };

  const changeQuantity = (quantity: string) => {
    const amount = priceFrom(quantity, selectedProduct);
    setForm({ ...form, quantity, amount: amount ?? form.amount });
  };

  const createEntry = async () => {
    if (!form.revenue_date || !(Number(form.amount) > 0) || !form.crop_name.trim()) {
      setError(`${nameLabel}, date and an amount above zero are required.`);
      return;
    }
    try {
      setCreating(true);
      setError('');
      const res = await apiFetch('/api/revenue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind,
          revenue_date: form.revenue_date,
          crop_name: form.crop_name.trim(),
          description: form.description.trim() || null,
          amount: Number(form.amount || 0),
          quantity: form.quantity ? Number(form.quantity) : null,
          unit: selectedProduct?.unit || null,
          notes: form.notes.trim() || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err.error || 'Could not save the revenue entry.');
      }
      setShowAdd(false);
      setForm(emptyForm);
      setMessage('Revenue added.');
      setTimeout(() => setMessage(''), 3000);
      refresh();
    } catch (err: any) {
      setError(err.message || 'Could not save the revenue entry.');
    } finally {
      setCreating(false);
    }
  };

  const canSave = Boolean(form.revenue_date && Number(form.amount) > 0 && form.crop_name.trim());

  const listedTotal = useMemo(
    () => rows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
    [rows],
  );

  return (
    <>
      {error && <Card><p className="text-rose-600">{error}</p></Card>}
      {message && <Card><p className="font-semibold text-emerald-600">{message}</p></Card>}

      <Card
        title={isLivestock ? 'Manual livestock revenue' : 'Manual crop revenue'}
        subtitle={
          isLivestock
            ? 'Livestock income that is not in the production records — a culled animal, a bulk sale straight to a buyer.'
            : 'Crop income that does not come through a harvest record or a marketplace order.'
        }
      >
        <div className="mb-4 flex justify-end">
          {canEdit && (
            <button
              onClick={() => { setShowAdd(true); setForm({ ...emptyForm, revenue_date: today() }); setError(''); }}
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 focus-visible:ring-offset-2"
            >
              <FiPlus className="h-4 w-4" />
              {isLivestock ? 'Add livestock revenue' : 'Add crop revenue'}
            </button>
          )}
        </div>

        {loading ? (
          <p className="text-slate-500">Loading revenue...</p>
        ) : rows.length === 0 ? (
          <p className="text-slate-500">No revenue entries for this filter.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-100">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">{nameLabel}</th>
                  {scope === 'admin' && <th className="px-4 py-3">Farm</th>}
                  <th className="px-4 py-3 text-right">Quantity</th>
                  <th className="px-4 py-3">Description</th>
                  <th className="px-4 py-3">Notes</th>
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
                          <input type="date" value={draft.revenue_date}
                            onChange={(e) => setDraft({ ...draft, revenue_date: e.target.value })}
                            className="w-36 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500" />
                        ) : (row.revenue_date || '—')}
                      </td>
                      <td className="px-4 py-3">
                        {editing ? (
                          <select value={draft.crop_name}
                            onChange={(e) => setDraft({ ...draft, crop_name: e.target.value })}
                            className="w-40 rounded-lg border border-slate-300 bg-white px-2 py-1 text-slate-900 outline-none focus:border-emerald-500">
                            {/* The saved name stays selectable even if the
                                product has since sold out or been delisted. */}
                            {!productNames.includes(draft.crop_name) && draft.crop_name && (
                              <option value={draft.crop_name}>{draft.crop_name}</option>
                            )}
                            {productNames.map((name) => <option key={name} value={name}>{name}</option>)}
                          </select>
                        ) : (
                          <span className="font-semibold text-slate-900">{row.crop_name}</span>
                        )}
                      </td>
                      {scope === 'admin' && <td className="px-4 py-3 text-slate-600">{row.farm_name || '—'}</td>}
                      {/* Only entries priced from a quantity carry one; an
                          amount typed by hand has nothing to show here. */}
                      <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                        {row.quantity === null || row.quantity === undefined
                          ? '—'
                          : `${Number(row.quantity).toLocaleString()}${row.unit ? ` ${row.unit}` : ''}`}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {editing ? (
                          <input value={draft.description}
                            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                            className="w-48 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500" />
                        ) : (row.description || '—')}
                      </td>
                      <td className="px-4 py-3 text-slate-600">
                        {editing ? (
                          <input value={draft.notes}
                            onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                            className="w-48 rounded-lg border border-slate-300 px-2 py-1 text-slate-900 outline-none focus:border-emerald-500" />
                        ) : (row.notes || '—')}
                      </td>
                      <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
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
                  <td className="px-4 py-3" colSpan={scope === 'admin' ? 6 : 5}>Total for this filter</td>
                  <td className="px-4 py-3 text-right tabular-nums text-emerald-600">{money(listedTotal)}</td>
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
            aria-labelledby="add-revenue-title"
            className="flex max-h-[calc(100vh-2rem)] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-white/10 bg-slate-900 shadow-2xl"
          >
            <div className="flex items-start gap-4 border-b border-white/10 px-7 py-5">
              <div className="grid h-11 w-11 flex-none place-items-center rounded-xl bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/25">
                <FiPlus className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 id="add-revenue-title" className="text-[19px] font-bold leading-tight tracking-tight text-white">
                  {isLivestock ? 'Add livestock revenue' : 'Add crop revenue'}
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  {isLivestock
                    ? 'Income the production records do not already cover.'
                    : 'Income that does not arrive through a harvest record or the marketplace.'}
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

              {products.length === 0 && (
                <div className="mb-6 flex items-start gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3">
                  <FiAlertCircle className="mt-0.5 h-4 w-4 flex-none text-amber-400" />
                  <p className="text-sm font-medium text-amber-200">
                    No {isLivestock ? 'livestock products' : 'crops'} are available on the marketplace right now,
                    so there is nothing to record revenue against yet.
                  </p>
                </div>
              )}

              <FormSection eyebrow="Entry" hint={`${nameLabel}, date and amount are required; the rest helps you find this later.`}>
                <label className="block">
                  <FieldLabel required>{nameLabel}</FieldLabel>
                  <select
                    ref={firstFieldRef}
                    value={form.crop_name}
                    required
                    aria-required="true"
                    disabled={products.length === 0}
                    onChange={(e) => chooseProduct(e.target.value)}
                    className={`${inputClass} disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <option value="">
                      {products.length === 0 ? 'No marketplace products available' : `Select a ${isLivestock ? 'product' : 'crop'}`}
                    </option>
                    {products.map((product) => (
                      <option key={product.name} value={product.name}>{product.name}</option>
                    ))}
                  </select>
                  {selectedProduct && (
                    <span className="mt-1.5 block text-xs text-emerald-300/90">
                      Listed at {money(selectedProduct.price)}{selectedProduct.unit ? ` per ${selectedProduct.unit}` : ''}
                    </span>
                  )}
                </label>
                <Field
                  label="Revenue date"
                  required
                  type="date"
                  value={form.revenue_date}
                  onChange={(v) => setForm({ ...form, revenue_date: v })}
                />
                <Field
                  label={selectedProduct?.unit ? `Quantity sold (${selectedProduct.unit})` : 'Quantity sold'}
                  type="number"
                  placeholder="0"
                  hint={selectedProduct ? 'The amount is worked out from the listed price' : 'Pick a product first to price a quantity'}
                  value={form.quantity}
                  onChange={changeQuantity}
                />
                <Field
                  label="Amount"
                  required
                  type="number"
                  placeholder="0.00"
                  prefix="Rs."
                  hint="Change this if the sale was not at the listed price"
                  value={form.amount}
                  onChange={(v) => setForm({ ...form, amount: v })}
                />
                <label className="block">
                  <FieldLabel>Description</FieldLabel>
                  <input
                    value={form.description}
                    onChange={(e) => setForm({ ...form, description: e.target.value })}
                    placeholder={isLivestock ? 'e.g. Culled dairy cow sold to butcher' : 'e.g. Bulk paddy sale to Ceylon Traders'}
                    className={inputClass}
                  />
                </label>
              </FormSection>

              <label className="mt-6 block">
                <FieldLabel>Notes</FieldLabel>
                <textarea
                  value={form.notes}
                  onChange={(e) => setForm({ ...form, notes: e.target.value })}
                  rows={3}
                  placeholder="Anything worth remembering — buyer, payment terms, what the money was for."
                  className={`${inputClass} resize-y`}
                />
              </label>
            </div>

            <div className="flex items-center justify-between gap-3 border-t border-white/10 bg-slate-950/40 px-7 py-4">
              <p className="text-xs text-slate-400">
                {canSave
                  ? (
                    <>
                      Saving <span className="font-semibold text-slate-200">{money(Number(form.amount))}</span> for{' '}
                      <span className="font-semibold text-slate-200">{form.crop_name.trim()}</span>
                      {Number(form.quantity) > 0 && (
                        <> ({Number(form.quantity).toLocaleString()}{selectedProduct?.unit ? ` ${selectedProduct.unit}` : ''})</>
                      )}
                    </>
                  )
                  : <><span className="font-semibold text-rose-400">*</span> {nameLabel}, date and an amount above zero are required</>}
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
                  onClick={createEntry}
                  disabled={creating || !canSave}
                  className="rounded-xl bg-emerald-600 px-6 py-2.5 text-sm font-bold text-white shadow-sm transition-colors hover:bg-emerald-500 disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-500 disabled:shadow-none focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-900"
                >
                  {creating ? 'Saving…' : 'Save revenue'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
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
  hint?: string;
}>(function Field({ label, value, onChange, type = 'text', required, placeholder, prefix, hint }, ref) {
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
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
});
