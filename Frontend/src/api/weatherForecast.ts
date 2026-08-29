// Real 5-day forecast from OpenWeatherMap, served by Django.
//
// Note the '/django-api' prefix: Vite proxies '/api' to the Node backend and
// '/django-api' to Django, so weather calls must use the latter. Calling
// 'http://127.0.0.1:8000' directly also works on the dev machine but breaks for
// anyone on the LAN (e.g. a phone that scanned a QR code).

export interface HourlyBlock {
  time: string;
  temp: number;
  condition: string;
  icon: string;
  rain_prob: number;
  rain_mm: number;
  humidity: number;
  wind_speed: number;
}

export interface DayAdvisory {
  explanation: string;
  irrigation: string;
  fertilizer: string;
  pest_disease: string;
  activities: string;
  score: number;
  alerts: string[];
}

export interface ForecastDay {
  date: string;
  label: string;
  temp_max: number;
  temp_min: number;
  temp: number;
  humidity: number;
  wind_speed: number;
  rain_prob: number;
  rain_mm: number;
  condition: string;
  description: string;
  icon: string;
  hourly: HourlyBlock[];
  advisory: DayAdvisory;
  /** True when the forecast API was unreachable and the day was derived from current conditions. */
  estimated?: boolean;
}

export interface ForecastResponse {
  city: string;
  source: 'openweathermap' | 'fallback';
  last_updated: string;
  days: ForecastDay[];
}

export async function fetchWeatherForecast(): Promise<ForecastResponse> {
  const res = await fetch('/django-api/api/weather-forecast/');
  if (!res.ok) throw new Error(`Forecast request failed (${res.status})`);
  return res.json();
}

/**
 * Maps an OpenWeatherMap icon code to a display glyph.
 * Codes: 01 clear, 02/03/04 cloud, 09/10 rain, 11 storm, 13 snow, 50 mist.
 * See https://openweathermap.org/weather-conditions
 */
export function weatherGlyph(icon: string, condition: string): string {
  const code = (icon || '').slice(0, 2);
  const night = (icon || '').endsWith('n');
  switch (code) {
    case '01': return night ? '🌙' : '☀️';
    case '02': return night ? '☁️' : '🌤️';
    case '03': return '⛅';
    case '04': return '☁️';
    case '09': return '🌧️';
    case '10': return night ? '🌧️' : '🌦️';
    case '11': return '⛈️';
    case '13': return '❄️';
    case '50': return '🌫️';
    default:
      return condition === 'Rain' ? '🌧️' : condition === 'Clear' ? '☀️' : '☁️';
  }
}
