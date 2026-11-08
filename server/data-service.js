import { SOURCE_BY_ID } from "./sources.js";

export class UpstreamError extends Error {
  constructor(message, code = "UPSTREAM_UNAVAILABLE") {
    super(message);
    this.code = code;
  }
}

function validCoordinate(lat, lon) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

export function normalizeEarthquakes(payload) {
  if (!Array.isArray(payload?.features))
    throw new UpstreamError(
      "Resposta inválida do USGS.",
      "UPSTREAM_INVALID_DATA",
    );
  return payload.features
    .flatMap((feature) => {
      const [lon, lat, depth] = feature.geometry?.coordinates ?? [];
      const props = feature.properties ?? {};
      if (!validCoordinate(lat, lon) || !Number.isFinite(props.time)) return [];
      return [
        {
          id: String(feature.id),
          title: props.place || props.title || "Terremoto",
          magnitude: Number.isFinite(props.mag) ? props.mag : null,
          depth: Number.isFinite(depth) ? depth : null,
          lat,
          lon,
          time: new Date(props.time).toISOString(),
          url: safeUrl(props.url, "https://earthquake.usgs.gov/"),
          tsunami: props.tsunami === 1,
        },
      ];
    })
    .sort((a, b) => Date.parse(b.time) - Date.parse(a.time));
}

export function safeUrl(value, fallback) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.href
      : fallback;
  } catch {
    return fallback;
  }
}

export function normalizeEvents(payload) {
  if (!Array.isArray(payload?.events))
    throw new UpstreamError(
      "Resposta inválida da NASA EONET.",
      "UPSTREAM_INVALID_DATA",
    );
  return payload.events
    .flatMap((event) => {
      const geometries = [...(event.geometry ?? [])]
        .filter((item) => item.type === "Point")
        .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
      const latest = geometries[0];
      const [lon, lat] = latest?.coordinates ?? [];
      if (
        !validCoordinate(lat, lon) ||
        !Number.isFinite(Date.parse(latest.date))
      )
        return [];
      return [
        {
          id: String(event.id),
          title: String(event.title || "Evento natural"),
          categories: (event.categories ?? []).map((category) =>
            String(category.title),
          ),
          lat,
          lon,
          date: new Date(latest.date).toISOString(),
          url: safeUrl(
            event.sources?.[0]?.url,
            `https://eonet.gsfc.nasa.gov/api/v3/events/${encodeURIComponent(event.id)}`,
          ),
        },
      ];
    })
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
}

export function normalizeIss(payload) {
  if (
    !validCoordinate(payload?.latitude, payload?.longitude) ||
    !Number.isFinite(payload?.timestamp)
  )
    throw new UpstreamError(
      "Resposta inválida da posição da ISS.",
      "UPSTREAM_INVALID_DATA",
    );
  return {
    lat: payload.latitude,
    lon: payload.longitude,
    altitude: Number.isFinite(payload.altitude) ? payload.altitude : null,
    velocity: Number.isFinite(payload.velocity) ? payload.velocity : null,
    timestamp: new Date(payload.timestamp * 1000).toISOString(),
    visibility: String(payload.visibility || "unknown"),
  };
}

export function normalizeGeocode(payload) {
  if (
    payload?.error ||
    (payload?.results !== undefined && !Array.isArray(payload.results))
  )
    throw new UpstreamError(
      "Resposta inválida da busca de cidades.",
      "UPSTREAM_INVALID_DATA",
    );
  return (payload?.results ?? []).flatMap((item) =>
    validCoordinate(item.latitude, item.longitude)
      ? [
          {
            id: item.id,
            name: String(item.name),
            lat: item.latitude,
            lon: item.longitude,
            country: item.country || "",
            countryCode: item.country_code || "",
            admin1: item.admin1 || "",
            timezone: item.timezone || "UTC",
            population: item.population ?? null,
          },
        ]
      : [],
  );
}

const numberOrMissing = (value) => value === null || Number.isFinite(value);
function validSeries(block, variables) {
  return (
    Array.isArray(block?.time) &&
    block.time.every((value) => typeof value === "string") &&
    variables.every(
      (key) =>
        Array.isArray(block[key]) &&
        block[key].length === block.time.length &&
        block[key].every(numberOrMissing),
    )
  );
}

function validateWeather(payload) {
  const currentFields = [
    "temperature_2m",
    "relative_humidity_2m",
    "apparent_temperature",
    "precipitation",
    "weather_code",
    "wind_speed_10m",
  ];
  if (
    !payload?.current ||
    !currentFields.every((key) => numberOrMissing(payload.current[key])) ||
    !validSeries(payload.hourly, ["temperature_2m"]) ||
    !validSeries(payload.daily, ["temperature_2m_max", "temperature_2m_min"])
  )
    throw new UpstreamError(
      "Resposta inválida da previsão do tempo.",
      "UPSTREAM_INVALID_DATA",
    );
  return payload;
}

function validateAir(payload) {
  if (
    !payload?.current ||
    !["us_aqi", "pm2_5", "pm10"].every((key) =>
      numberOrMissing(payload.current[key]),
    )
  )
    throw new UpstreamError(
      "Resposta inválida da qualidade do ar.",
      "UPSTREAM_INVALID_DATA",
    );
  return payload;
}

/** Memory cache with single-flight fetches, bounded stale data, and retry cooldown. */
export function createDataService({
  upstreamFetch = globalThis.fetch,
  now = Date.now,
  timeoutMs = 12000,
  maxEntries = 300,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  const sourceStatus = new Map();

  async function request({
    id,
    url,
    ttl,
    maxStale = 6 * 60 * 60 * 1000,
    transform = (value) => value,
  }) {
    const key = url;
    const previous = cache.get(key);
    const timestamp = now();
    const envelope = (entry, cached, stale, warning) => ({
      data: entry.data,
      meta: {
        source: SOURCE_BY_ID[id].name,
        sourceUrl: url,
        fetchedAt: new Date(entry.at).toISOString(),
        cached,
        stale,
        ...(warning ? { warning } : {}),
      },
    });
    if (previous && timestamp - previous.at < ttl)
      return envelope(previous, true, false);
    const failed = failures.get(key);
    if (failed && timestamp - failed.at < 20_000) {
      if (previous && timestamp - previous.at <= maxStale)
        return envelope(
          previous,
          true,
          true,
          "Fonte temporariamente indisponível; exibindo a última consulta válida.",
        );
      throw new UpstreamError(failed.message);
    }
    if (pending.has(key))
      return pending.get(key).then((result) => ({
        ...result,
        meta: { ...result.meta, cached: true },
      }));
    const job = (async () => {
      try {
        const response = await upstreamFetch(url, {
          headers: {
            accept: "application/json",
            "user-agent": "SateliteEase/1.0 (public-data dashboard)",
          },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok)
          throw new UpstreamError(`A fonte retornou HTTP ${response.status}.`);
        const payload = await response.json();
        const data = transform(payload);
        const entry = { data, at: now() };
        if (cache.size >= maxEntries && !cache.has(key))
          cache.delete(cache.keys().next().value);
        cache.set(key, entry);
        failures.delete(key);
        sourceStatus.set(id, {
          status: "online",
          lastSuccess: new Date(entry.at).toISOString(),
          lastError: null,
        });
        return envelope(entry, false, false);
      } catch (error) {
        const message =
          error?.name === "TimeoutError" || error?.name === "AbortError"
            ? "A fonte demorou para responder."
            : error instanceof UpstreamError
              ? error.message
              : "Não foi possível consultar a fonte agora.";
        failures.set(key, { at: now(), message });
        if (failures.size > maxEntries)
          failures.delete(failures.keys().next().value);
        sourceStatus.set(id, {
          status: "unavailable",
          lastSuccess: sourceStatus.get(id)?.lastSuccess ?? null,
          lastError: message,
        });
        if (previous && now() - previous.at <= maxStale)
          return envelope(
            previous,
            true,
            true,
            "Fonte temporariamente indisponível; exibindo a última consulta válida.",
          );
        throw new UpstreamError(message, error?.code || "UPSTREAM_UNAVAILABLE");
      } finally {
        pending.delete(key);
      }
    })();
    pending.set(key, job);
    return job;
  }

  const coordinates = (lat, lon) => ({
    latitude: lat.toFixed(3),
    longitude: lon.toFixed(3),
    timezone: "auto",
  });
  return {
    statuses: () => sourceStatus,
    earthquakes: () =>
      request({
        id: "earthquakes",
        url: "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson",
        ttl: 60_000,
        maxStale: 60 * 60 * 1000,
        transform: normalizeEarthquakes,
      }),
    events: () =>
      request({
        id: "events",
        url: "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=60",
        ttl: 300_000,
        maxStale: 24 * 60 * 60 * 1000,
        transform: normalizeEvents,
      }),
    iss: () =>
      request({
        id: "iss",
        url: "https://api.wheretheiss.at/v1/satellites/25544",
        ttl: 10_000,
        maxStale: 60_000,
        transform: (payload) => {
          const position = normalizeIss(payload);
          const age = now() - Date.parse(position.timestamp);
          if (age > 120_000 || age < -60_000)
            throw new UpstreamError(
              "A fonte retornou uma posição da ISS desatualizada.",
              "UPSTREAM_STALE_DATA",
            );
          return position;
        },
      }),
    weather: (lat, lon) =>
      request({
        id: "weather",
        url: `https://api.open-meteo.com/v1/forecast?${new URLSearchParams({ ...coordinates(lat, lon), current: "temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,rain,weather_code,cloud_cover,surface_pressure,wind_speed_10m,wind_direction_10m", hourly: "temperature_2m,relative_humidity_2m,precipitation_probability,weather_code,wind_speed_10m", daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,uv_index_max,precipitation_probability_max", forecast_days: "7" })}`,
        ttl: 600_000,
        transform: validateWeather,
      }),
    airQuality: (lat, lon) =>
      request({
        id: "air-quality",
        url: `https://air-quality-api.open-meteo.com/v1/air-quality?${new URLSearchParams({ ...coordinates(lat, lon), current: "us_aqi,european_aqi,pm10,pm2_5,carbon_monoxide,nitrogen_dioxide,ozone", hourly: "us_aqi,pm2_5", forecast_days: "2" })}`,
        ttl: 1_800_000,
        transform: validateAir,
      }),
    geocode: (query) =>
      request({
        id: "geocode",
        url: `https://geocoding-api.open-meteo.com/v1/search?${new URLSearchParams({ name: query, count: "8", language: "pt", format: "json" })}`,
        ttl: 86_400_000,
        maxStale: 7 * 86_400_000,
        transform: normalizeGeocode,
      }),
  };
}
