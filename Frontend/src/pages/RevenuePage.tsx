import { useEffect, useMemo, useState } from 'react';
import { Card } from '../components/ui/Card';
import { SectionHeading } from '../components/ui/SectionHeading';
import { apiFetch } from '../utils/apiFetch';
import ManualRevenuePanel from './revenue/ManualRevenuePanel';

type Summary = {
  harvest_revenue: number;
  livestock_revenue: number;
  marketplace_revenue: number;
  manual_revenue: number;
  manual_crop_revenue: number;
  manual_livestock_revenue: number;
  crop_gross_revenue: number;
  livestock_gross_revenue: number;
  gross_revenue: number;
};

type MarketplaceOrder = {
  id: string;
  placed_at: string | null;
  farm_name: string | null;
  status: string | null;
  order_total: number;
  advance_paid: number;
  // What counts as revenue: the full total once completed, otherwise the advance.
  revenue: number;
  items: string | null;
};

const ORDER_STATUS_BADGE: Record<string, string> = {
  completed: 'bg-emerald-50 text-emerald-700',
  cancelled: 'bg-rose-50 text-rose-700',
};

function orderRevenueNote(order: MarketplaceOrder) {
  if (order.status === 'completed') return 'Full amount';
  if (order.status === 'cancelled') return 'Advance kept';
  return 'Advance received';
}

// Each crop row carries its three streams as well as the total, so the table
// can show where a crop's money came from rather than only how much there was.
type CropRevenue = {
  crop_name: string;
  batches: number;
  quantity: number;
  unit: string | null;
  harvest_revenue: number;
  marketplace_revenue: number;
  manual_revenue: number;
  revenue: number;
};

type ProductRevenue = {
  product_type: string;
  species: string | null;
  entries: number;
  quantity: number;
  unit: string | null;
  production_revenue: number;
  manual_revenue: number;
  revenue: number;
};

type Breakdown = {
  marketplace_orders: MarketplaceOrder[];
  harvest_by_crop: CropRevenue[];
  livestock_by_product: ProductRevenue[];
  unpaid: { orders: number; total: number };
};

const money = (value: number | null | undefined) =>
  `Rs. ${Number(value || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function RevenuePage({ scope = 'manager' }: { scope?: 'manager' | 'admin' }) {
  // The super admin's view of this page is read-only: it spans every farm and
  // exists for oversight, so it offers no way to add or amend another farm's
  // figures. The farm manager owns the data and keeps the write controls.
  const canEdit = scope !== 'admin';

  // Crop and livestock income are tracked differently and read differently, so
  // they get a tab each - matching how Farm Expenses splits its costs.
  const [tab, setTab] = useState<'crops' | 'livestock'>('crops');

  const [summary, setSummary] = useState<Summary | null>(null);
  const [breakdown, setBreakdown] = useState<Breakdown | null>(null);
  const [error, setError] = useState('');

  // One date filter: the API still takes a range, so a picked day is sent as
  // from = to = that day.
  const [date, setDate] = useState('');
  const from = date;
  const to = date;

  useEffect(() => {
    fetchTotals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, to]);

  const fetchTotals = async () => {
    try {
      setError('');
      const params = new URLSearchParams();
      if (from) params.set('from', from);
      if (to) params.set('to', to);
      const qs = params.toString();

      // Independent calls, so they go out together rather than in sequence.
      const [summaryRes, breakdownRes] = await Promise.all([
        apiFetch(`/api/revenue/summary?${qs}`),
        apiFetch(`/api/revenue/breakdown?${qs}`),
      ]);
      setSummary(summaryRes.ok ? await summaryRes.json() : null);
      setBreakdown(breakdownRes.ok ? await breakdownRes.json() : null);
    } catch (err) {
      console.error('Failed to load revenue totals', err);
      setError('Could not load revenue totals.');
      setSummary(null);
      setBreakdown(null);
    }
  };

  // Every source together, so the share column and the footer match the crop
  // gross tile rather than only the harvest slice of it.
  const cropTotal = useMemo(
    () => (breakdown?.harvest_by_crop || []).reduce((sum, crop) => sum + crop.revenue, 0),
    [breakdown],
  );

  const livestockTotal = useMemo(
    () => (breakdown?.livestock_by_product || []).reduce((sum, p) => sum + p.revenue, 0),
    [breakdown],
  );

  return (
    <div className="section-shell space-y-6 py-10">
      <SectionHeading
        eyebrow={scope === 'admin' ? 'Administration' : 'Farm Manager'}
        title="Revenue"
        description="What the farm earns, on crops and on livestock. Harvest, production and marketplace income are counted automatically; anything else is recorded here by hand."
        tone="light"
      />

      {/* The whole-farm figure sits above the tabs, so splitting the page by
          side never hides what the farm earned in total. */}
      <Card className="border-emerald-200 bg-emerald-50">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">Farm gross revenue</p>
            <p className="mt-2 text-3xl font-black tabular-nums text-emerald-700">{money(summary?.gross_revenue)}</p>
          </div>
          <p className="text-sm text-slate-600">
            Crops {money(summary?.crop_gross_revenue)} · Livestock {money(summary?.livestock_gross_revenue)}
          </p>
        </div>
      </Card>

      <Card title="Filter" subtitle="Show every figure on this page for one day">
        <div className="flex flex-wrap items-end gap-4">
          <label className="space-y-2">
            <span className="text-sm font-semibold text-slate-500">Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-2xl border border-slate-200 bg-white px-4 py-3 text-slate-900 outline-none focus:border-emerald-500" />
          </label>
          {date && (
            <button
              onClick={() => setDate('')}
              className="rounded-2xl border border-slate-200 px-4 py-3 text-sm font-semibold text-slate-600 transition-colors hover:bg-slate-50"
            >
              Clear
            </button>
          )}
        </div>
      </Card>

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

      {error && <Card><p className="text-rose-600">{error}</p></Card>}

      {tab === 'crops' ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Stat label="Harvest revenue" value={money(summary?.harvest_revenue)} tone="text-slate-900" hint="From harvest records" />
            <Stat label="Marketplace revenue" value={money(summary?.marketplace_revenue)} tone="text-slate-900" hint="From paid orders" />
            <Stat label="Manual entries" value={money(summary?.manual_crop_revenue)} tone="text-slate-900" hint="Recorded below" />
            <Stat label="Crop gross revenue" value={money(summary?.crop_gross_revenue)} tone="text-emerald-600" hint="All three combined" emphasis />
          </div>

          <ManualRevenuePanel
            kind="crop"
            scope={scope}
            from={from}
            to={to}
            onChanged={fetchTotals}
          />

          <Card
            title="Marketplace orders"
            subtitle="Completed orders count their full amount. Orders still in progress or cancelled count only the advance paid."
          >
            {!breakdown ? (
              <p className="text-slate-500">Loading orders...</p>
            ) : breakdown.marketplace_orders.length === 0 ? (
              <p className="text-slate-500">No marketplace revenue for this filter.</p>
            ) : (
              <>
                <div className="overflow-x-auto rounded-2xl border border-slate-100">
                  <table className="min-w-full text-left text-sm">
                    <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Placed</th>
                        <th className="px-4 py-3">Items</th>
                        {scope === 'admin' && <th className="px-4 py-3">Farm</th>}
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3 text-right">Order total</th>
                        <th className="px-4 py-3 text-right">Advance paid</th>
                        <th className="px-4 py-3 text-right">Revenue</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 bg-white">
                      {breakdown.marketplace_orders.map((order) => (
                        <tr key={order.id} className="hover:bg-slate-50/60">
                          <td className="px-4 py-3 text-slate-600">
                            {order.placed_at ? order.placed_at.slice(0, 16).replace('T', ' ') : '—'}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-900">{order.items || '—'}</td>
                          {scope === 'admin' && <td className="px-4 py-3 text-slate-600">{order.farm_name || '—'}</td>}
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${ORDER_STATUS_BADGE[order.status || ''] || 'bg-amber-50 text-amber-700'}`}>
                              {order.status || 'pending'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-600">{money(order.order_total)}</td>
                          <td className="px-4 py-3 text-right tabular-nums text-slate-600">{money(order.advance_paid)}</td>
                          <td className="px-4 py-3 text-right font-bold tabular-nums text-emerald-600">
                            {money(order.revenue)}
                            <span className="block text-[11px] font-normal text-slate-400">{orderRevenueNote(order)}</span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-50 text-sm font-bold text-slate-900">
                      <tr>
                        <td className="px-4 py-3" colSpan={scope === 'admin' ? 6 : 5}>
                          {breakdown.marketplace_orders.length} order{breakdown.marketplace_orders.length === 1 ? '' : 's'}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-emerald-600">
                          {money(breakdown.marketplace_orders.reduce((sum, order) => sum + order.revenue, 0))}
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
                {breakdown.unpaid.orders > 0 && (
                  <p className="mt-3 text-xs text-slate-500">
                    A further <span className="font-semibold text-slate-700">{breakdown.unpaid.orders}</span> order
                    {breakdown.unpaid.orders === 1 ? ' was' : 's were'} placed with no advance paid yet
                    ({money(breakdown.unpaid.total)}). These are not counted as revenue.
                  </p>
                )}
              </>
            )}
          </Card>

          <Card
            title="Revenue by crop"
            subtitle="Every crop's income in one place: harvest records, paid marketplace orders and the manual entries above, added together."
          >
            {!breakdown ? (
              <p className="text-slate-500">Loading crop revenue...</p>
            ) : breakdown.harvest_by_crop.length === 0 ? (
              <p className="text-slate-500">No crop revenue for this filter.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Crop</th>
                      <th className="px-4 py-3 text-right">Entries</th>
                      <th className="px-4 py-3 text-right">Quantity</th>
                      <th className="px-4 py-3 text-right">Harvest</th>
                      <th className="px-4 py-3 text-right">Marketplace</th>
                      <th className="px-4 py-3 text-right">Manual</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {breakdown.harvest_by_crop.map((crop) => (
                      <tr key={crop.crop_name} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3 font-semibold text-slate-900">{crop.crop_name}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">{crop.batches}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                          {Number(crop.quantity).toLocaleString()} {crop.unit || ''}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(crop.harvest_revenue)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(crop.marketplace_revenue)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(crop.manual_revenue)}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">{money(crop.revenue)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                          {cropTotal ? `${((crop.revenue / cropTotal) * 100).toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 text-sm font-bold text-slate-900">
                    <tr>
                      <td className="px-4 py-3" colSpan={3}>{breakdown.harvest_by_crop.length} crops</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(summary?.harvest_revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(summary?.marketplace_revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(summary?.manual_crop_revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(cropTotal)}</td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <Stat label="Production revenue" value={money(summary?.livestock_revenue)} tone="text-slate-900" hint="From production records" />
            <Stat label="Manual entries" value={money(summary?.manual_livestock_revenue)} tone="text-slate-900" hint="Recorded below" />
            <Stat label="Livestock gross revenue" value={money(summary?.livestock_gross_revenue)} tone="text-emerald-600" hint="Both combined" emphasis />
          </div>

          <ManualRevenuePanel
            kind="livestock"
            scope={scope}
            from={from}
            to={to}
            onChanged={fetchTotals}
          />

          <Card
            title="Revenue by livestock product"
            subtitle="Every product's income in one place: production records and the manual entries above, added together."
          >
            {!breakdown ? (
              <p className="text-slate-500">Loading livestock revenue...</p>
            ) : breakdown.livestock_by_product.length === 0 ? (
              <p className="text-slate-500">No livestock revenue for this filter.</p>
            ) : (
              <div className="overflow-x-auto rounded-2xl border border-slate-100">
                <table className="min-w-full text-left text-sm">
                  <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Product</th>
                      <th className="px-4 py-3 text-right">Records</th>
                      <th className="px-4 py-3 text-right">Quantity</th>
                      <th className="px-4 py-3 text-right">Production</th>
                      <th className="px-4 py-3 text-right">Manual</th>
                      <th className="px-4 py-3 text-right">Total</th>
                      <th className="px-4 py-3 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 bg-white">
                    {breakdown.livestock_by_product.map((product) => (
                      <tr key={product.product_type} className="hover:bg-slate-50/60">
                        <td className="px-4 py-3">
                          <p className="font-semibold text-slate-900">{product.product_type}</p>
                          {product.species && <p className="text-xs text-slate-500">{product.species}</p>}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">{product.entries}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-600">
                          {Number(product.quantity).toLocaleString()} {product.unit || ''}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(product.production_revenue)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">{money(product.manual_revenue)}</td>
                        <td className="px-4 py-3 text-right font-bold tabular-nums text-slate-900">{money(product.revenue)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-slate-500">
                          {livestockTotal ? `${((product.revenue / livestockTotal) * 100).toFixed(1)}%` : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="bg-slate-50 text-sm font-bold text-slate-900">
                    <tr>
                      <td className="px-4 py-3" colSpan={3}>{breakdown.livestock_by_product.length} products</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(summary?.livestock_revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(summary?.manual_livestock_revenue)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(livestockTotal)}</td>
                      <td className="px-4 py-3" />
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </Card>
        </>
      )}

      {!canEdit && (
        <p className="text-xs text-slate-500">
          This view spans every farm and is read-only. Revenue is recorded by each farm's manager.
        </p>
      )}
    </div>
  );
}

// The derived tiles carry a hint saying where the figure comes from, so nobody
// goes looking for a way to edit a number that is calculated elsewhere.
function Stat({ label, value, tone, hint, emphasis }: {
  label: string; value: string; tone: string; hint?: string; emphasis?: boolean;
}) {
  return (
    <Card className={emphasis ? 'border-emerald-200 bg-emerald-50' : 'border-slate-200 bg-slate-50'}>
      <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
      <p className={`mt-2 text-2xl font-black tabular-nums ${tone}`}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </Card>
  );
}
