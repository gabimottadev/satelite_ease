export interface Meta {
  source: string;
  sourceUrl: string;
  fetchedAt: string;
  cached: boolean;
  stale: boolean;
  [key: string]: unknown;
}
export interface Envelope<T> {
  data: T;
  meta: Meta;
}
export interface Earthquake {
  id: string;
  title: string;
  magnitude: number | null;
  depth: number;
  lat: number;
  lon: number;
  time: string;
  url: string;
  tsunami: boolean;
}
export interface NaturalEvent {
  id: string;
  title: string;
  categories: string[];
  lat: number;
  lon: number;
  date: string;
  url: string;
}
export interface Iss {
  lat: number;
  lon: number;
  altitude: number;
  velocity: number;
  timestamp: string;
  visibility: string;
}
export interface Place {
  id?: number;
  name: string;
  lat: number;
  lon: number;
  country?: string;
  countryCode?: string;
  admin1?: string;
  population?: number;
}
export interface Infrastructure {
  id: string;
  title: string;
  lat: number;
  lon: number;
  category: string;
  subtitle?: string;
  url: string;
}
export interface Source {
  id: string;
  name: string;
  url: string;
  license: string;
  refreshSeconds: number;
  status?: "idle" | "online" | "unavailable" | "catalog";
  lastSuccess?: string | null;
  lastError?: string | null;
}
export interface Weather {
  timezone: string;
  current: {
    time: string;
    temperature_2m: number | null;
    relative_humidity_2m: number | null;
    apparent_temperature: number | null;
    precipitation: number | null;
    weather_code: number | null;
    wind_speed_10m: number | null;
    is_day?: number;
  };
  hourly: {
    time: string[];
    temperature_2m: (number | null)[];
    precipitation_probability?: (number | null)[];
  };
  daily: {
    time: string[];
    temperature_2m_max: (number | null)[];
    temperature_2m_min: (number | null)[];
    weather_code?: (number | null)[];
    precipitation_probability_max?: (number | null)[];
  };
}
export interface AirQuality {
  current: {
    time: string;
    us_aqi: number | null;
    pm2_5: number | null;
    pm10: number | null;
    ozone?: number | null;
    nitrogen_dioxide?: number | null;
  };
}
export interface State {
  id: number;
  code: string;
  name: string;
  region: string;
}
export interface Municipality {
  id: number;
  name: string;
  state: string;
}
