import axios from 'axios';

export interface WeatherData {
  temperature: number;
  humidity: number;
  condition: string;
  wind_speed: number;
  rain_prob: number;
  icon: string;
  last_updated: string;
}

export interface AdvisoryData {
  explanation: string;
  irrigation: string;
  fertilizer: string;
  pest_disease: string;
  activities: string;
  score: number;
  alerts: string[];
}

export interface WeatherAdvisoryResponse {
  weather: WeatherData;
  advisory: AdvisoryData;
}

export const fetchWeatherAdvisory = async (): Promise<WeatherAdvisoryResponse> => {
  // '/api' proxies to the Node backend, which has no weather route — Django is
  // reached through the '/django-api' prefix.
  const { data } = await axios.get<WeatherAdvisoryResponse>('/django-api/api/weather-advisory/');
  return data;
};
