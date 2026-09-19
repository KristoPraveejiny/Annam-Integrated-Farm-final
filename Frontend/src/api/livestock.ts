import { apiFetch } from '../utils/apiFetch';

export type FeedRequirement = {
  id: string;
  animalType: string;
  breedOrVariety: string;
  feedType: string;
  dailyFeedAmount: string;
  dailyWaterRequirement: string;
  unit: string;
  isDefault?: boolean;
};

export type FeedSchedule = {
  id: string;
  livestockId: string;
  animalTag?: string;
  animalType?: string;
  feedType: string;
  feedAmount: string;
  feedAmountValue?: string | number | null;
  feedAmountUnit?: string | null;
  waterRequirement: string;
  waterAmountValue?: string | number | null;
  waterAmountUnit?: string | null;
  scheduledDate?: string | null;
  scheduledTime: string;
  shiftId?: string | null;
  shiftName?: string | null;
  shiftStart?: string | null;
  shiftEnd?: string | null;
  notes?: string | null;
  status: string;
  assignedWorkerId?: string | null;
  assignedWorkerName?: string | null;
  taskId?: string | null;
  createdAt?: string;
  updatedAt?: string;
};

/** The statuses the backend accepts for a schedule. */
export const FEED_SCHEDULE_STATUSES = ['Planned', 'Completed', 'Missed'] as const;

/**
 * feedType is absent on purpose: the server derives it from the farm's Feed
 * Requirements for that animal, so the manager does not retype it per feeding.
 * The time comes from a work shift, matching how crop tasks are assigned.
 */
export type FeedSchedulePayload = {
  livestockId: string;
  feedAmount: string;
  waterRequirement: string;
  scheduledDate?: string;
  shiftId: string;
  assignedWorkerId?: string | null;
  notes?: string;
};

export type FeedCompletionPayload = {
  feedGiven: number;
  waterGiven: number;
  appetite?: string;
  healthObservation?: string;
  notes?: string;
  /** Optional photo of the feeding, stored as evidence on the log and task. */
  image?: File | null;
};

export type FeedLog = {
  id: string;
  livestock_id?: string;
  livestockId?: string;
  animalTag?: string;
  feeding_session: string;
  scheduled_time?: string;
  completion_time: string;
  feed_required: number;
  feed_given: number;
  water_required: number;
  water_given: number;
  difference_feed: number;
  difference_water: number;
  workerName?: string;
  notes?: string;
  appetite?: string;
  health_observation?: string;
  status: string;
};

export type FeedLogSummary = {
  animalsFedToday: number;
  totalFeedGiven: number;
  totalWaterGiven: number;
  totalFeedRequired: number;
  totalWaterRequired: number;
  logsCount: number;
  completionPercentage: number;
};

export type FeedAdviceRow = {
  id: string;
  animal_type: string;
  breed: string;
  kind: 'ruminant' | 'poultry';
  stress_level: 'none' | 'mild' | 'moderate' | 'severe' | 'emergency' | 'unknown';
  thi: number | null;
  water_change_percent: number;
  feed_change_percent: number;
  base_water: number | null;
  base_feed: number | null;
  extra_water: number | null;
  extra_feed: number | null;
  water_unit: string;
  feed_unit: string;
  reasons: string[];
};

export type ForecastDay = {
  date: string;
  temperature: number;
  max_temperature: number;
  min_temperature: number;
  humidity: number;
  windSpeed: number;
  rain_mm: number;
  rain_chance: number;
  description: string;
};

export type FeedWeatherAdvice = {
  weather: { temperature: number; humidity: number; description: string; windSpeed: number };
  rows: FeedAdviceRow[];
  tomorrow: { weather: ForecastDay; rows: FeedAdviceRow[] } | null;
  narrative: {
    headline: string;
    groups: { animal: string; advice: string }[];
    general_tips: string[];
    tomorrow?: string;
  } | null;
  generated_at: string;
};

export async function getFeedWeatherAdvice(language = 'en'): Promise<FeedWeatherAdvice> {
  const response = await apiFetch(`/api/livestock/feed-requirements/weather-advice?language=${language}`);
  if (!response.ok) {
    throw new Error('Failed to load feeding advice');
  }
  return response.json();
}

export async function getFeedRequirements(): Promise<FeedRequirement[]> {
  const response = await apiFetch('/api/livestock/feed-requirements');
  if (!response.ok) {
    throw new Error('Failed to load feed requirements');
  }
  return response.json();
}

export async function upsertFeedRequirement(id: string | null, data: Partial<FeedRequirement>): Promise<FeedRequirement> {
  const response = await apiFetch(id ? `/api/livestock/feed-requirements/${id}` : '/api/livestock/feed-requirements', {
    method: id ? 'PUT' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });

  if (!response.ok) {
    throw new Error('Failed to save feed requirement');
  }

  return response.json();
}

export async function deleteFeedRequirement(id: string): Promise<void> {
  const response = await apiFetch(`/api/livestock/feed-requirements/${id}`, { method: 'DELETE' });
  if (!response.ok) {
    throw new Error('Failed to delete feed requirement');
  }
}

export async function getFeedSchedules(): Promise<FeedSchedule[]> {
  const response = await apiFetch('/api/livestock/feed-schedules');
  if (!response.ok) throw new Error('Failed to load feed schedules');
  return response.json();
}

/**
 * The signed-in worker's own feeding tasks. The backend scopes this by the
 * token's user id, so there is no worker id to pass (or to tamper with).
 */
export async function getMyFeedTasks(): Promise<FeedSchedule[]> {
  const response = await apiFetch('/api/livestock/feed-schedules/my-tasks');
  if (!response.ok) throw new Error('Failed to load your feeding tasks');
  return response.json();
}

/** Surfaces the server's message so validation errors are not swallowed. */
async function errorFrom(response: Response, fallback: string): Promise<Error> {
  try {
    const body = await response.json();
    return new Error(body?.error || fallback);
  } catch {
    return new Error(fallback);
  }
}

export async function createFeedSchedule(payload: FeedSchedulePayload): Promise<FeedSchedule> {
  const response = await apiFetch('/api/livestock/feed-schedules', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await errorFrom(response, 'Failed to create feed schedule');
  return response.json();
}

export async function updateFeedSchedule(id: string, payload: Partial<FeedSchedulePayload>): Promise<FeedSchedule> {
  const response = await apiFetch(`/api/livestock/feed-schedules/${id}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw await errorFrom(response, 'Failed to update feed schedule');
  return response.json();
}

export async function deleteFeedSchedule(id: string): Promise<void> {
  const response = await apiFetch(`/api/livestock/feed-schedules/${id}`, { method: 'DELETE' });
  if (!response.ok) throw await errorFrom(response, 'Failed to delete feed schedule');
}

/** Marks a schedule Missed. Completion goes through completeFeedSchedule. */
export async function updateFeedScheduleStatus(id: string, status: string): Promise<FeedSchedule> {
  const response = await apiFetch(`/api/livestock/feed-schedules/${id}/status`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!response.ok) throw await errorFrom(response, 'Failed to update status');
  return response.json();
}

export async function getFeedLogs(): Promise<FeedLog[]> {
  const response = await apiFetch('/api/livestock/feed-schedules/logs');
  if (!response.ok) throw new Error('Failed to load feed logs');
  return response.json();
}

export async function getTodayFeedSummary(): Promise<FeedLogSummary> {
  const response = await apiFetch('/api/livestock/feed-schedules/logs/summary');
  if (!response.ok) throw new Error('Failed to load feed summary');
  return response.json();
}

export async function createFeedLog(payload: any): Promise<FeedLog> {
  const response = await apiFetch('/api/livestock/feed-schedules/logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error('Failed to create feed log');
  return response.json();
}

export async function getFeedSummary(): Promise<any> {
  const response = await apiFetch('/api/livestock/feed-schedules/summary');
  if (!response.ok) throw new Error('Failed to load feed summary');
  return response.json();
}

/**
 * The one way a feeding is completed. The backend writes the feed_log, flips
 * the schedule to Completed and closes any linked task, so the client must not
 * reproduce any of that.
 */
export async function completeFeedSchedule(id: string, payload: FeedCompletionPayload): Promise<any> {
  const { image, ...fields } = payload;

  // With a photo this has to be multipart. The Content-Type header is left off
  // on purpose so the browser sets it with the multipart boundary.
  let init: RequestInit;
  if (image) {
    const form = new FormData();
    Object.entries(fields).forEach(([key, value]) => {
      if (value !== undefined && value !== null) form.append(key, String(value));
    });
    form.append('image', image);
    init = { method: 'POST', body: form };
  } else {
    init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fields),
    };
  }

  const response = await apiFetch(`/api/livestock/feed-schedules/${id}/complete`, init);
  if (!response.ok) throw await errorFrom(response, 'Failed to complete feeding');
  return response.json();
}
