// Farm Manager Dashboard – extracted from DashboardPage.tsx
import { useTranslation } from 'react-i18next';
import type { ReactNode } from 'react';
import { Card } from '../../components/ui/Card';
import { SectionHeading } from '../../components/ui/SectionHeading';
import { FiAlertTriangle, FiCloudRain, FiWind, FiDroplet } from 'react-icons/fi';
import { useState, useEffect } from 'react';
import { fetchWeatherForecast, weatherGlyph } from '../../api/weatherForecast';
import type { ForecastDay, ForecastResponse } from '../../api/weatherForecast';

type OverviewStats = {
  totalFields: number;
  activeFields: number;
  farmers: number;
  customers: number;
  products: number;
  orders: number;
  livestock: {
    total: number;
    healthy: number;
    feedingDue: number;
  };
  harvestAnalytics?: {
    cropsReady: number;
    harvestToday: number;
    harvestWeek: number;
    harvestMonth: number;
    harvestOverdue: number;
    totalArea: number;
    expectedYield: number;
  };
};

const emptyOverview: OverviewStats = {
  totalFields: 0,
  activeFields: 0,
  farmers: 0,
  customers: 0,
  products: 0,
  orders: 0,
  livestock: {
    total: 0,
    healthy: 0,
    feedingDue: 0,
  },
  harvestAnalytics: {
    cropsReady: 0,
    harvestToday: 0,
    harvestWeek: 0,
    harvestMonth: 0,
    harvestOverdue: 0,
    totalArea: 0,
    expectedYield: 0,
  }
};

const API_BASE_URL = '';

export default function FarmManagerDashboard() {
  const { t } = useTranslation();
  const [overview, setOverview] = useState<OverviewStats>(emptyOverview);
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [forecastError, setForecastError] = useState('');
  // Index into forecast.days — 0 is today. Selecting a day re-points both the
  // headline panel and the recommendations card at that day.
  const [selectedDay, setSelectedDay] = useState(0);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const overviewRes = await fetch(`${API_BASE_URL}/api/dashboard/overview`, { headers: getAuthHeaders() });
        if (overviewRes.ok) {
          setOverview(await overviewRes.json());
        } else {
          console.error('Overview request failed:', overviewRes.status, await overviewRes.text());
        }
      } catch (err) {
        console.error('Error fetching dashboard data:', err);
      }
    };

    const loadForecast = async () => {
      try {
        setForecast(await fetchWeatherForecast());
        setForecastError('');
      } catch (err) {
        console.error('Error fetching forecast:', err);
        setForecastError(t('Weather service unavailable. Showing no forecast rather than estimated values.'));
      }
    };

    fetchData();
    loadForecast();
    // Forecast data updates every few hours upstream; refresh every 30 minutes.
    const interval = setInterval(loadForecast, 30 * 60 * 1000);
    return () => clearInterval(interval);
  }, [t]);

  const days = forecast?.days ?? [];
  const active: ForecastDay | undefined = days[selectedDay];
  const advisory = active?.advisory;

  return (
    <>
      <SectionHeading eyebrow={t("Dashboard")} title={t("Farm Manager Overview")} description={t("Operations, workforce, and analytics for your farm.")} tone="light" />
      <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-5">
        <StatTile label={t('Total Fields')} value={formatCount(overview.totalFields)} />
        <StatTile label={t('Farmers')} value={formatCount(overview.farmers)} />
        <StatTile label={t('Customers')} value={formatCount(overview.customers)} />
        <StatTile label={t('Products')} value={formatCount(overview.products)} />
        <StatTile label={t('Orders')} value={formatCount(overview.orders)} />
      </div>



      <div className="grid gap-6 md:grid-cols-2 mt-6">
        <Card
          title={t("Weather Forecast")}
          subtitle={forecast?.city ? `${t("Next 5 days")} · ${forecast.city}` : t("Next 5 days")}
        >
          {forecastError ? (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-900/20 p-4 text-sm text-amber-200">
              {forecastError}
            </div>
          ) : !active ? (
            <div className="p-8 text-center text-slate-400">{t("Loading forecast...")}</div>
          ) : (
            <>
              <div className="flex justify-between items-center bg-sky-900/40 p-6 rounded-2xl border border-sky-500/20 mb-4">
                <div>
                  <p className="text-sm font-semibold text-sky-200">
                    {selectedDay === 0 ? t("TODAY") : `${t(active.label)} · ${formatDayDate(active.date)}`}
                  </p>
                  <h3 className="text-4xl font-bold text-white mt-2">{active.temp_max}°C</h3>
                  <p className="text-sky-300 capitalize">{active.description}</p>
                  <p className="text-xs text-sky-200/70 mt-1">
                    {t("Low")} {active.temp_min}°C · {t("Humidity")} {active.humidity}%
                  </p>
                </div>
                <div className="text-6xl leading-none">{weatherGlyph(active.icon, active.condition)}</div>
              </div>

              <div className="grid grid-cols-3 gap-2 mb-4 text-center">
                <Metric icon={<FiDroplet />} label={t("Rain chance")} value={`${active.rain_prob}%`} />
                <Metric icon={<FiCloudRain />} label={t("Rainfall")} value={`${active.rain_mm} mm`} />
                <Metric icon={<FiWind />} label={t("Wind")} value={`${active.wind_speed} m/s`} />
              </div>

              <div className="grid grid-cols-5 gap-2 text-center">
                {days.map((day, i) => {
                  const isActive = i === selectedDay;
                  return (
                    <button
                      key={day.date}
                      type="button"
                      onClick={() => setSelectedDay(i)}
                      aria-pressed={isActive}
                      title={`${day.label} — ${day.temp_min}–${day.temp_max}°C, ${day.rain_prob}% ${t("rain chance")}`}
                      className={`flex flex-col items-center rounded-xl border p-3 transition ${
                        isActive
                          ? 'border-sky-400/60 bg-sky-500/20 shadow-[0_0_0_1px_rgba(56,189,248,0.35)]'
                          : 'border-white/5 bg-slate-900/50 hover:border-white/20 hover:bg-slate-900/80'
                      }`}
                    >
                      <span className={`text-xs font-semibold mb-2 ${isActive ? 'text-sky-200' : 'text-slate-400'}`}>
                        {i === 0 ? t("TODAY") : t(day.label)}
                      </span>
                      <span className="text-2xl mb-2 leading-none">{weatherGlyph(day.icon, day.condition)}</span>
                      <span className="text-sm font-bold text-slate-200">{Math.round(day.temp_max)}°</span>
                      <span className="text-[11px] text-slate-400">{Math.round(day.temp_min)}°</span>
                      {day.rain_prob > 0 && (
                        <span className="mt-1 text-[10px] font-semibold text-sky-300">{day.rain_prob}%</span>
                      )}
                    </button>
                  );
                })}
              </div>

              {active.hourly.length > 0 && (
                <div className="mt-4">
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                    {t("Through the day")}
                  </p>
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {active.hourly.map((block) => (
                      <div
                        key={block.time}
                        className="flex min-w-[64px] flex-col items-center rounded-lg border border-white/5 bg-slate-900/40 px-2 py-2"
                      >
                        <span className="text-[11px] text-slate-400">{block.time}</span>
                        <span className="my-1 text-lg leading-none">{weatherGlyph(block.icon, block.condition)}</span>
                        <span className="text-xs font-semibold text-slate-200">{Math.round(block.temp)}°</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </Card>

        <Card
          title={t("Farming Recommendations")}
          subtitle={
            active
              ? `${selectedDay === 0 ? t("Today") : `${t(active.label)}, ${formatDayDate(active.date)}`} · ${t("from this day's forecast")}`
              : t("Based on live weather and farm conditions")
          }
        >
          {advisory ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-slate-800/80 px-3 py-1 text-xs font-semibold text-slate-200">
                  {t("Field workability")}: {advisory.score}/100
                </span>
                {advisory.alerts.map((alert) => (
                  <span
                    key={alert}
                    className="flex items-center gap-1 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300"
                  >
                    <FiAlertTriangle /> {t(alert)}
                  </span>
                ))}
              </div>

              <p className="text-xs text-slate-400">{advisory.explanation}</p>

              <div className="p-4 bg-emerald-900/20 border border-emerald-500/20 rounded-2xl">
                <h4 className="font-bold text-emerald-400 mb-2">💧 {t("Irrigation")}</h4>
                <p className="text-sm text-slate-300">{advisory.irrigation}</p>
              </div>

              <div className="p-4 bg-amber-900/20 border border-amber-500/20 rounded-2xl">
                <h4 className="font-bold text-amber-400 mb-2">🌱 {t("Fertilizer")}</h4>
                <p className="text-sm text-slate-300">{advisory.fertilizer}</p>
              </div>

              <div className="p-4 bg-rose-900/20 border border-rose-500/20 rounded-2xl">
                <h4 className="font-bold text-rose-400 mb-2">🛡️ {t("Pest & Disease")}</h4>
                <p className="text-sm text-slate-300">{advisory.pest_disease}</p>
              </div>

              <div className="p-4 bg-sky-900/20 border border-sky-500/20 rounded-2xl">
                <h4 className="font-bold text-sky-400 mb-2">📋 {t("General Activities")}</h4>
                <p className="text-sm text-slate-300">{advisory.activities}</p>
              </div>
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-8 text-slate-400">
              {forecastError || t("Loading recommendations...")}
            </div>
          )}
        </Card>
      </div>
    </>
  );
}

function getAuthHeaders() {
  const tokenRaw = localStorage.getItem('token');
  const token = tokenRaw && tokenRaw.startsWith('"') ? tokenRaw.slice(1, -1) : tokenRaw;
  return token ? { Authorization: `Bearer ${token}` } : undefined;
}

function formatCount(value: number) {
  return new Intl.NumberFormat().format(value);
}

/** "29 Aug" — the forecast day's own date, parsed as local to avoid a UTC shift. */
function formatDayDate(iso: string) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

function Metric({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-white/5 bg-slate-900/40 px-2 py-2">
      <div className="flex items-center justify-center gap-1 text-[11px] text-slate-400">
        {icon} {label}
      </div>
      <p className="mt-1 text-sm font-bold text-slate-200">{value}</p>
    </div>
  );
}

function StatTile({ label, value }: { label: string; value: string }) {
  return (
    <Card className="relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-emerald-500/8 via-transparent to-teal-500/10" />
      <div className="relative">
        <p className="text-sm font-semibold uppercase tracking-[0.18em] text-slate-500">{label}</p>
        <p className="mt-3 text-4xl font-black text-slate-950">{value}</p>
        
      </div>
    </Card>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-3xl bg-slate-50 p-4">
      <div className="flex items-center gap-2 text-sm font-semibold text-slate-500">{label}</div>
      <p className="mt-2 text-2xl font-black text-slate-900">{value}</p>
    </div>
  );
}


