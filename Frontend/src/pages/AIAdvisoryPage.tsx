import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import {
  FiAlertTriangle, FiClock, FiCloudRain, FiDroplet, FiLayers, FiMapPin,
  FiRefreshCw, FiShield, FiTool, FiWind,
} from 'react-icons/fi';
import { Card } from '../components/ui/Card';
import { SectionHeading } from '../components/ui/SectionHeading';

interface WeatherData {
  temperature: number;
  humidity: number;
  condition: string;
  description: string;
  wind_speed: number;
  rain_prob: number;   // current conditions: millimetres in the last hour
  icon: string;
  city: string;
  last_updated: string;
}

interface AdvisoryData {
  explanation: string;
  irrigation: string;
  fertilizer: string;
  pest_disease: string;
  activities: string;
  score: number;
  alerts: string[];
}

interface ForecastDay {
  date: string;
  label: string;
  temp_max: number;
  temp_min: number;
  humidity: number;
  wind_speed: number;
  rain_prob: number;   // forecast: percentage chance
  rain_mm: number;
  condition: string;
  description: string;
  icon: string;
  advisory?: AdvisoryData;
}

// Each alert is a threshold the rule engine crossed, so the copy explains what to
// do about it rather than restating the number.
const ALERT_GUIDANCE: Record<string, { detail: string; severity: 'high' | 'medium' }> = {
  'Heavy Rain': { detail: 'Open drainage channels and check low beds for waterlogging.', severity: 'high' },
  'Strong Wind': { detail: 'Secure tunnels, netting and crop supports before the afternoon.', severity: 'high' },
  'High Temperature': { detail: 'Shade young transplants and avoid midday field work.', severity: 'medium' },
  'Irrigation Reminder': { detail: 'Little rain expected — keep irrigation cycles running.', severity: 'medium' },
};

const ADVICE_CARDS = [
  { key: 'irrigation', title: 'Irrigation', icon: FiDroplet, accent: 'text-sky-300 bg-sky-400/12 ring-sky-400/25' },
  { key: 'fertilizer', title: 'Fertilising', icon: FiLayers, accent: 'text-emerald-300 bg-emerald-400/12 ring-emerald-400/25' },
  { key: 'pest_disease', title: 'Pest & disease', icon: FiShield, accent: 'text-amber-300 bg-amber-400/12 ring-amber-400/25' },
  { key: 'activities', title: 'Field work', icon: FiTool, accent: 'text-violet-300 bg-violet-400/12 ring-violet-400/25' },
] as const;

function scoreBand(score: number) {
  if (score >= 80) return { label: 'Good working day', bar: 'bg-emerald-400', text: 'text-emerald-300' };
  if (score >= 60) return { label: 'Workable, with care', bar: 'bg-amber-400', text: 'text-amber-300' };
  return { label: 'Poor conditions', bar: 'bg-rose-400', text: 'text-rose-300' };
}

export default function AIAdvisoryPage() {
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [advisory, setAdvisory] = useState<AdvisoryData | null>(null);
  const [days, setDays] = useState<ForecastDay[]>([]);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Via the Vite '/django-api' proxy, so this also works from a phone on the LAN.
      const response = await fetch('/django-api/api/weather-advisory/');
      if (!response.ok) throw new Error(`Weather service returned ${response.status}`);
      const data = await response.json();
      setWeather(data.weather);
      setAdvisory(data.advisory);
    } catch (err: any) {
      setError(err.message || 'Error loading forecast');
    } finally {
      setLoading(false);
    }

    // The forecast is a bonus panel — if it fails the page still works, so it is
    // fetched separately and its failure never blocks the current conditions.
    try {
      const res = await fetch('/django-api/api/weather-forecast/');
      if (res.ok) {
        const data = await res.json();
        setDays(Array.isArray(data.days) ? data.days : []);
      }
    } catch {
      setDays([]);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const selectedDay = useMemo(
    () => days.find((d) => d.date === selectedDate) ?? null,
    [days, selectedDate],
  );

  // Today's advice comes from the advisory endpoint; picking another day swaps in
  // that day's own advisory, which the forecast endpoint already computes.
  const shownAdvisory = selectedDay?.advisory ?? advisory;
  const score = shownAdvisory?.score ?? 0;
  const band = scoreBand(score);
  const alerts = shownAdvisory?.alerts ?? [];

  return (
    <div className="section-shell py-10">
      <SectionHeading
        eyebrow="Farm manager"
        title="Weather & field advisory"
        description="Live conditions for the farm, with irrigation, fertiliser, pest and field-work guidance derived from them."
        tone="light"
        action={
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-white/20 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            <FiRefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        }
      />

      {error && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-2xl border border-rose-400/30 bg-rose-500/10 px-5 py-4">
          <FiAlertTriangle className="h-5 w-5 flex-none text-rose-300" />
          <p className="flex-1 text-sm text-rose-100">
            Live weather is unavailable — {error}. The advice below may be out of date.
          </p>
          <button
            type="button"
            onClick={load}
            className="rounded-lg border border-rose-300/30 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-rose-400/15"
          >
            Try again
          </button>
        </div>
      )}

      <div className="grid gap-6">
        {/* ── Current conditions ── */}
        <Card
          title="Current conditions"
          subtitle={weather ? `${weather.city} · observed by OpenWeather` : 'Loading station data'}
          action={
            weather ? (
              <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs text-white/50">
                <FiClock className="h-3.5 w-3.5" />
                <time dateTime={weather.last_updated} title={new Date(weather.last_updated).toLocaleString()}>
                  {new Date(weather.last_updated).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </time>
              </span>
            ) : null
          }
        >
          {loading && !weather ? (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="h-24 animate-pulse rounded-2xl bg-white/5" />
              <div className="h-24 w-full animate-pulse rounded-2xl bg-white/5 lg:w-80" />
            </div>
          ) : weather ? (
            <div className="grid items-stretch gap-4 lg:grid-cols-[minmax(0,1fr)_auto]">
              <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-white/5 p-5">
                <img
                  src={`https://openweathermap.org/img/wn/${weather.icon}@2x.png`}
                  alt=""
                  aria-hidden="true"
                  className="h-16 w-16 flex-none rounded-full border border-emerald-400/20 bg-emerald-500/10"
                />
                <div className="min-w-0">
                  <p className="text-4xl font-black leading-none tracking-tight text-white tabular-nums">
                    {weather.temperature.toFixed(1)}<span className="text-2xl font-bold text-white/60">°C</span>
                  </p>
                  <p className="mt-1.5 text-sm font-semibold capitalize text-emerald-300">{weather.description}</p>
                  <p className="mt-1 inline-flex items-center gap-1.5 text-xs text-white/50">
                    <FiMapPin className="h-3.5 w-3.5" />{weather.city}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3 lg:w-[26rem]">
                <Metric icon={FiDroplet} label="Humidity" value={`${weather.humidity}%`} />
                <Metric icon={FiWind} label="Wind" value={`${weather.wind_speed} m/s`} />
                <Metric icon={FiCloudRain} label="Rain (1h)" value={`${weather.rain_prob} mm`} />
              </div>
            </div>
          ) : null}
        </Card>

        {/* ── 5-day outlook ── */}
        {days.length > 0 && (
          <Card
            title="Five-day outlook"
            subtitle="Select a day to see the advice for that day"
          >
            <div className="-mx-1 flex gap-3 overflow-x-auto px-1 pb-1">
              {days.map((day, index) => {
                const active = selectedDate === day.date || (selectedDate === null && index === 0);
                return (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setSelectedDate(index === 0 ? null : day.date)}
                    aria-pressed={active}
                    title={day.description}
                    className={`flex min-w-[7.5rem] flex-1 flex-col items-center gap-1 rounded-2xl border p-3 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
                      active
                        ? 'border-emerald-400/40 bg-emerald-400/12'
                        : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span className="text-[11px] font-bold uppercase tracking-[0.16em] text-white/55">
                      {index === 0 ? 'Today' : day.label}
                    </span>
                    <img
                      src={`https://openweathermap.org/img/wn/${day.icon}@2x.png`}
                      alt=""
                      aria-hidden="true"
                      className="h-10 w-10"
                    />
                    <span className="text-sm font-bold tabular-nums text-white">
                      {Math.round(day.temp_max)}°
                      <span className="ml-1 font-medium text-white/45">{Math.round(day.temp_min)}°</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[11px] tabular-nums text-sky-300">
                      <FiCloudRain className="h-3 w-3" />{day.rain_prob}%
                    </span>
                  </button>
                );
              })}
            </div>
          </Card>
        )}

        {/* ── Advice ── */}
        <Card
          title={selectedDay ? `Advice for ${new Date(selectedDay.date).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })}` : 'Advice for today'}
          subtitle={shownAdvisory?.explanation || 'Guidance generated from the current forecast.'}
        >
          {/* Suitability is the headline judgement, so it gets a meter rather than a
              number buried in a subtitle. */}
          {!loading && shownAdvisory && (
            <div className="mb-5 rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex items-baseline justify-between gap-4">
                <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-white/55">
                  Field suitability
                </p>
                <p className={`text-sm font-bold tabular-nums ${band.text}`}>
                  {score}% · {band.label}
                </p>
              </div>
              <div
                className="mt-3 h-2 overflow-hidden rounded-full bg-white/10"
                role="meter"
                aria-valuenow={score}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Field suitability score"
              >
                <div className={`h-full rounded-full transition-[width] duration-500 ${band.bar}`} style={{ width: `${score}%` }} />
              </div>
            </div>
          )}

          {loading ? (
            <div className="grid gap-3 sm:grid-cols-2">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-28 animate-pulse rounded-2xl bg-white/5" />
              ))}
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {ADVICE_CARDS.map(({ key, title, icon: Icon, accent }) => (
                <div key={key} className="rounded-2xl border border-white/10 bg-white/5 p-4">
                  <div className="flex items-center gap-2.5">
                    <span className={`grid h-8 w-8 flex-none place-items-center rounded-lg ring-1 ${accent}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <h4 className="text-sm font-bold text-white">{title}</h4>
                  </div>
                  <p className="mt-3 text-sm leading-6 text-white/70">
                    {shownAdvisory?.[key] || 'No specific guidance for these conditions.'}
                  </p>
                </div>
              ))}
            </div>
          )}
        </Card>

        {/* ── Alerts ── */}
        <Card
          title="Risk alerts"
          subtitle="Thresholds crossed by the current forecast"
        >
          {loading ? (
            <div className="h-20 animate-pulse rounded-2xl bg-white/5" />
          ) : alerts.length > 0 ? (
            <div className="space-y-3">
              {alerts.map((alert) => {
                const guidance = ALERT_GUIDANCE[alert];
                return (
                  <RiskRow
                    key={alert}
                    title={alert}
                    description={guidance?.detail ?? 'Conditions match a warning threshold — check the field before working.'}
                    severity={guidance?.severity ?? 'medium'}
                  />
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-400/20 bg-emerald-400/8 p-4">
              <FiShield className="h-5 w-5 flex-none text-emerald-300" />
              <p className="text-sm text-white/75">
                No thresholds crossed{weather ? ` for ${weather.city}` : ''} today. Normal field work can go ahead.
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}

function Metric({ icon: Icon, label, value }: { icon: typeof FiWind; label: string; value: string }) {
  return (
    <div className="flex flex-col justify-between rounded-2xl border border-white/10 bg-white/5 p-3.5">
      <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-white/50">
        <Icon className="h-3.5 w-3.5 text-emerald-300" />{label}
      </span>
      <span className="mt-2 text-lg font-bold tabular-nums text-white">{value}</span>
    </div>
  );
}

function RiskRow({ title, description, severity }: {
  title: string; description: string; severity: 'high' | 'medium';
}) {
  const tone = severity === 'high'
    ? { ring: 'border-rose-400/25 bg-rose-500/8', icon: 'text-rose-300', chip: 'bg-rose-400/15 text-rose-200' }
    : { ring: 'border-amber-400/25 bg-amber-400/8', icon: 'text-amber-300', chip: 'bg-amber-400/15 text-amber-200' };
  return (
    <div className={`flex items-start gap-3 rounded-2xl border p-4 ${tone.ring}`}>
      <FiAlertTriangle className={`mt-0.5 h-5 w-5 flex-none ${tone.icon}`} />
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold text-white">{title}</p>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${tone.chip}`}>
            {severity === 'high' ? 'Act today' : 'Monitor'}
          </span>
        </div>
        <p className="mt-1 text-sm leading-6 text-white/65">{description}</p>
      </div>
    </div>
  );
}
