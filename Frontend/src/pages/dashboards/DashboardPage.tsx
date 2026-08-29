import { useState, useEffect } from 'react';
import type { ReactNode } from 'react';
import { FiAlertTriangle, FiCloud, FiCpu, FiDatabase, FiLayers, FiMapPin, FiShield } from 'react-icons/fi';
import { Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card } from '../../components/ui/Card';
import { ProgressBar } from '../../components/ui/ProgressBar';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { chartSeries } from '../../data/mock';
import { useTranslation } from 'react-i18next';

type DashboardInfo = {
  title: string;
  description: string;
  role: 'super-admin' | 'farm-manager' | 'farmer-worker' | 'customer' | 'guest';
};

type DashboardPageProps = {
  dashboard: DashboardInfo;
};

type OverviewStats = {
  totalFields: number;
  activeFields: number;
  fieldsUnderReview: number;
  farmers: number;
  products: number;
  orders: number;
  livestock: {
    total: number;
    healthy: number;
    feedingDue: number;
  };
};

const pieData = [
  { name: 'Crops', value: 42 },
  { name: 'Livestock', value: 26 },
  { name: 'Marketplace', value: 18 },
  { name: 'Operations', value: 14 },
];

const colors = ['#059669', '#22c55e', '#84cc16', '#16a34a'];

const emptyOverview: OverviewStats = {
  totalFields: 0,
  activeFields: 0,
  fieldsUnderReview: 0,
  farmers: 0,
  products: 0,
  orders: 0,
  livestock: { total: 0, healthy: 0, feedingDue: 0 },
};

export default function DashboardPage({ dashboard }: DashboardPageProps) {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<OverviewStats>(emptyOverview);

  useEffect(() => {
    const fetchOverview = async () => {
      try {
        const tokenRaw = localStorage.getItem('token');
        const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
        const response = await fetch('/api/dashboard/overview', {
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });

        if (!response.ok) {
          throw new Error('Failed to fetch dashboard overview');
        }

        const data = await response.json();
        setOverview(data);
      } catch (error) {
        console.error('Failed to load dashboard overview:', error);
      }
    };

    fetchOverview();
  }, []);

  return (
    <div className="space-y-8">
      <SectionHeading
        eyebrow={t("Dashboard")}
        title={t(dashboard.title)}
        description={t(dashboard.description)}
        tone="light"
      />

      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-4">
        <StatTile label={t('Total Fields')} value={formatCount(overview.totalFields)} delta={t('+0%')} />
        <StatTile label={t('Farmers')} value={formatCount(overview.farmers)} delta={t('+0%')} />
        <StatTile label={t('Products')} value={formatCount(overview.products)} delta={t('+0%')} />
        <StatTile label={t('Orders')} value={formatCount(overview.orders)} delta={t('+0%')} />
      </div>

      {dashboard.role === 'super-admin' ? <SuperAdminBlocks overview={overview} /> : null}
      {dashboard.role === 'farm-manager' ? <FarmManagerBlocks overview={overview} /> : null}
      {dashboard.role === 'farmer-worker' ? <WorkerBlocks /> : null}
      {dashboard.role === 'guest' ? <GuestBlocks /> : null}
    </div>
  );
}

function formatCount(value: number) {
  return new Intl.NumberFormat().format(value);
}

function StatTile({ label, value, delta }: { label: string; value: string; delta: string }) {
  const { t } = useTranslation();
  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/8 via-transparent to-teal-500/10" />
      <div className="relative">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{t(label)}</p>
        <p className="mt-3 text-4xl font-black text-slate-950">{value}</p>
      </div>
    </Card>
  );
}

function ChartPanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Card title={title}>
      <div className="h-72">{children}</div>
    </Card>
  );
}

function SuperAdminBlocks({ overview }: { overview: OverviewStats }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6 xl:grid-cols-[1.35fr_0.95fr]">
      <ChartPanel title={t("System Analytics")}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartSeries}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
            <XAxis dataKey="month" stroke="#64748b" />
            <YAxis stroke="#64748b" />
            <Tooltip />
            <Legend />
            <Line type="monotone" dataKey="revenue" stroke="#059669" strokeWidth={3} dot={{ r: 4 }} />
            <Line type="monotone" dataKey="productivity" stroke="#84cc16" strokeWidth={3} dot={{ r: 4 }} />
          </LineChart>
        </ResponsiveContainer>
      </ChartPanel>

      <Card title={t("Field Overview")} subtitle={t("Relevant field counts and operational status")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <MetricPill label="Total Fields" value={formatCount(overview.totalFields)} icon={<FiLayers />} />
          <MetricPill label="Active Fields" value={formatCount(overview.activeFields)} icon={<FiMapPin />} />
          <MetricPill label="Under Review" value={formatCount(overview.fieldsUnderReview)} icon={<FiDatabase />} />
        </div>
        <div className="mt-5 grid gap-3 rounded-3xl border border-white/10 bg-slate-950/35 p-4 sm:grid-cols-2">
          {[
            ['Field readiness', `${overview.totalFields ? Math.round((overview.activeFields / overview.totalFields) * 100) : 0}%`],
            ['Average utilization', '74%'],
            ['Pending inspections', formatCount(overview.fieldsUnderReview)],
            ['Alerts today', '2'],
          ].map(([label, count]) => (
            <div key={label} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">{label}</p>
              <p className="mt-2 text-2xl font-black text-white">{count}</p>
            </div>
          ))}
        </div>
      </Card>

      <Card title={t("Security Logs")} subtitle={t("Recent events and configuration status")}>
        <div className="space-y-4">
          {[
            ['2FA enabled for 32 users', 'System'],
            ['QR configuration synced', 'Security'],
            ['Weather API key refreshed', 'Integration'],
            ['Exported monthly reports', 'Reports'],
          ].map(([text, group]) => (
            <div key={text} className="flex items-start gap-3 rounded-2xl border border-slate-100 p-3">
              <FiShield className="mt-1 text-emerald-600" />
              <div>
                <p className="text-sm font-semibold text-slate-900">{text}</p>
                <p className="text-xs text-slate-500">{group}</p>
              </div>
            </div>
          ))}
        </div>
      </Card>

      <Card title={t("User Management")} subtitle={t("Admins, managers, workers, and customers")}>
        <div className="overflow-hidden rounded-2xl border border-slate-100">
          <table className="min-w-full divide-y divide-slate-100 text-left text-sm">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">User</th>
                <th className="px-4 py-3 font-semibold">Role</th>
                <th className="px-4 py-3 font-semibold">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 bg-white">
              {[
                ['Ananya', 'Super Admin', 'Active'],
                ['Ramesh', 'Farm Manager', 'Active'],
                ['Kiran', 'Worker', 'Pending'],
                ['Sita', 'Customer', 'Active'],
              ].map(([user, role, status]) => (
                <tr key={user}>
                  <td className="px-4 py-3 font-medium text-slate-900">{user}</td>
                  <td className="px-4 py-3 text-slate-600">{role}</td>
                  <td className="px-4 py-3"><span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{status}</span></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>

      <Card title={t("AI & Weather Configuration")} subtitle={t("API settings, thresholds, and smart alerts")}>
        <div className="grid gap-4 sm:grid-cols-2">
          <ConfigCard title="Weather API" icon={<FiCloud />} value="Enabled" />
          <ConfigCard title="AI Models" icon={<FiCpu />} value="Live" />
          <ConfigCard title="QR Sync" icon={<FiDatabase />} value="Configured" />
          <ConfigCard title="Notifications" icon={<FiAlertTriangle />} value="92 rules" />
        </div>
      </Card>

      <ChartPanel title={t("Role Distribution")}>
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie data={pieData} dataKey="value" nameKey="name" innerRadius={62} outerRadius={90} paddingAngle={4}>
              {pieData.map((entry, index) => (
                <Cell key={entry.name} fill={colors[index % colors.length]} />
              ))}
            </Pie>
            <Tooltip />
            <Legend />
          </PieChart>
        </ResponsiveContainer>
      </ChartPanel>
    </div>
  );
}

function FarmManagerBlocks({ overview }: { overview: OverviewStats }) {
  const { t } = useTranslation();
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <Card title={t("Crop Overview")} subtitle={t("Field health and growth progress")}>
        <div className="space-y-5">
          <ProgressBar value={82} label="Rice block" />
          <ProgressBar value={68} label="Vegetable block" />
          <ProgressBar value={91} label="Fruit orchard" />
        </div>
      </Card>
      <Card title={t("Livestock Overview")} subtitle={t("Health, feed, and production tracking")}>
        <div className="grid gap-4 sm:grid-cols-3">
          <MiniMetric label={t("Healthy")} value={formatCount(overview.livestock.healthy)} />
          <MiniMetric label={t("Feeding due")} value={formatCount(overview.livestock.feedingDue)} />
          <MiniMetric label={t("Milk yield")} value={`${formatCount(overview.livestock.total * 10)}L`} />
        </div>
      </Card>
    </div>
  );
}

function WorkerBlocks() {
  const [livestockTotal, setLivestockTotal] = useState<number | null>(null);
  const [cropTotal, setCropTotal] = useState<number | null>(null);
  const [forecast, setForecast] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const tokenRaw = localStorage.getItem('token');
    const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
    const auth = { Authorization: `Bearer ${token}` };

    const load = async () => {
      const readJson = async (url: string, init?: RequestInit) => {
        const res = await fetch(url, init);
        if (!res.ok) throw new Error(`${url} -> ${res.status}`);
        return res.json();
      };

      // Settled rather than all: one failing panel should not blank the others.
      const [livestockRes, cropsRes, forecastRes] = await Promise.allSettled([
        readJson('/api/livestock', { headers: auth }),
        readJson('/api/crops', { headers: auth }),
        readJson('/django-api/api/weather-forecast/'),
      ]);

      if (livestockRes.status === 'fulfilled' && Array.isArray(livestockRes.value)) {
        setLivestockTotal(livestockRes.value.length);
      }
      if (cropsRes.status === 'fulfilled' && Array.isArray(cropsRes.value)) {
        setCropTotal(cropsRes.value.length);
      }
      if (forecastRes.status === 'fulfilled' && Array.isArray(forecastRes.value?.days)) {
        setForecast(forecastRes.value.days);
      }
      setLoading(false);
    };

    void load();
  }, []);

  return (
    <div className="grid gap-6">
      <div className="grid gap-6 sm:grid-cols-2">
        <Card title="Livestock Overview" subtitle="Animals registered on the farm">
          <p className="text-5xl font-black tabular-nums text-white">
            {loading ? '—' : formatCount(livestockTotal ?? 0)}
          </p>
          <p className="mt-2 text-sm text-white/60">Total animals</p>
        </Card>

        <Card title="Crop Overview" subtitle="Crop cycles recorded on the farm">
          <p className="text-5xl font-black tabular-nums text-white">
            {loading ? '—' : formatCount(cropTotal ?? 0)}
          </p>
          <p className="mt-2 text-sm text-white/60">Total crop cycles</p>
        </Card>
      </div>

      <Card title="Weather Forecast" subtitle="Next five days at the farm">
        {forecast.length === 0 ? (
          <p className="text-sm text-white/60">
            {loading ? 'Loading forecast…' : 'Forecast is unavailable right now.'}
          </p>
        ) : (
          <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
            {forecast.map((day: any, index: number) => (
              <div
                key={day.date}
                className="flex min-w-[6.5rem] flex-1 flex-col items-center gap-1 rounded-3xl bg-slate-50 p-3 text-center"
              >
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500">
                  {index === 0 ? 'Today' : day.label}
                </span>
                <img
                  src={`https://openweathermap.org/img/wn/${day.icon}@2x.png`}
                  alt=""
                  aria-hidden="true"
                  className="h-10 w-10"
                />
                <span className="text-sm font-bold tabular-nums text-slate-900">
                  {Math.round(day.temp_max)}°
                  <span className="ml-1 font-medium text-slate-400">{Math.round(day.temp_min)}°</span>
                </span>
                <span className="text-[11px] tabular-nums text-sky-600">{day.rain_prob}% rain</span>
              </div>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}

function GuestBlocks() {
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Card title="Platform Preview" subtitle="A quick look at the experience">Guest users can browse featured products, view AI advisories, and navigate to login or registration.</Card>
      <Card title="Smart Agriculture" subtitle="Premium SaaS-style branding">Modern visuals, soft shadows, and responsive layouts designed for enterprise-grade trust.</Card>
      <Card title="Quick Actions" subtitle="Try the main flows"><div className="space-y-3 text-sm text-slate-600"><p>Login to access dashboards</p><p>Browse marketplace items</p><p>Explore AI recommendations</p></div></Card>
    </div>
  );
}

function ConfigCard({ title, value, icon }: { title: string; value: string; icon: ReactNode }) {
  return (
    <div className="rounded-3xl border border-slate-100 p-4">
      <div className="flex items-center gap-3 text-sm font-semibold text-slate-900">{icon}{title}</div>
      <p className="mt-3 text-2xl font-black text-emerald-700">{value}</p>
    </div>
  );
}

function MetricPill({ label, value, icon }: { label: string; value: string; icon: ReactNode }) {
  return (
    <div className="rounded-3xl border border-white/10 bg-white/5 p-4 shadow-[0_10px_30px_rgba(2,6,23,0.15)]">
      <div className="flex items-center gap-2 text-sm font-semibold text-emerald-300">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-3 text-3xl font-black text-white">{value}</p>
    </div>
  );
}

function MiniMetric({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) {
  return (
    <div className="rounded-3xl bg-slate-50 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">{icon}{label}</div>
      <p className="mt-2 text-2xl font-black text-slate-900">{value}</p>
    </div>
  );
}
