const CAMERA_ENDPOINT = "https://api.tfl.gov.uk/Place/Type/JamCam";
const CAMERA_SOURCE =
  "https://tfl.gov.uk/info-for/open-data-users/our-open-data";
const TRAFFIC_SOURCE =
  "https://data.cityofnewyork.us/Transportation/DOT-Traffic-Speeds/i4gi-tjb9";
const LONDON_TRAFFIC_ENDPOINT = "https://api.tfl.gov.uk/Road/All/Disruption";
const LONDON_TRAFFIC_SOURCE = "https://tfl.gov.uk/traffic/status/";
const TRAFFIC_ENDPOINT = new URL(
  "https://data.cityofnewyork.us/resource/i4gi-tjb9.json",
);
TRAFFIC_ENDPOINT.searchParams.set("$limit", "1000");
TRAFFIC_ENDPOINT.searchParams.set("$order", "data_as_of DESC");
TRAFFIC_ENDPOINT.searchParams.set(
  "$select",
  "id,link_id,link_name,speed,travel_time,data_as_of,link_points",
);
const MAX_TRAFFIC_AGE = 30 * 60_000;
const MAX_FUTURE_SKEW = 5 * 60_000;
const NY_TIME = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/New_York",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
});

class QueryError extends Error {}

function region(query, expected) {
  if (
    query.region !== undefined &&
    (typeof query.region !== "string" ||
      query.region.toLowerCase() !== expected)
  ) {
    throw new QueryError(`A região disponível para esta fonte é ${expected}.`);
  }
}

function trafficRegion(query) {
  if (query.region === undefined) return "nyc";
  if (
    typeof query.region === "string" &&
    ["nyc", "london"].includes(query.region.toLowerCase())
  )
    return query.region.toLowerCase();
  throw new QueryError(
    "As regiões disponíveis para trânsito são london e nyc.",
  );
}

function finite(value) {
  if (typeof value === "string" && !value.trim()) return null;
  if (typeof value !== "number" && typeof value !== "string") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function validPoint(lat, lon) {
  return (
    lat !== null &&
    lon !== null &&
    lat >= -90 &&
    lat <= 90 &&
    lon >= -180 &&
    lon <= 180
  );
}

/** Only the dedicated public TfL JamCam bucket is accepted, never arbitrary URLs. */
export function trustedCameraMedia(value, type) {
  if (typeof value !== "string" || value.length > 500) return undefined;
  try {
    const url = new URL(value);
    if (
      !["https:", "http:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      url.port
    )
      return undefined;
    const bucketHost = url.hostname === "s3-eu-west-1.amazonaws.com";
    const virtualHost = [
      "jamcams.tfl.gov.uk.s3-eu-west-1.amazonaws.com",
      "jamcams.tfl.gov.uk.s3.eu-west-1.amazonaws.com",
    ].includes(url.hostname);
    const path = bucketHost
      ? url.pathname.replace(/^\/jamcams\.tfl\.gov\.uk\//, "")
      : url.pathname.slice(1);
    if ((!bucketHost && !virtualHost) || (bucketHost && path === url.pathname))
      return undefined;
    const pattern =
      type === "video"
        ? /^[a-zA-Z0-9._-]+\.mp4$/i
        : /^[a-zA-Z0-9._-]+\.(?:jpg|jpeg|png)$/i;
    if (!pattern.test(path)) return undefined;
    url.protocol = "https:";
    url.search = "";
    url.hash = "";
    return url.href;
  } catch {
    return undefined;
  }
}

export function normalizeCameras(payload) {
  if (!Array.isArray(payload))
    throw new Error("O catálogo da TfL retornou um formato inválido.");
  const seen = new Set();
  return payload
    .flatMap((item) => {
      if (!item || typeof item.id !== "string" || !item.id || seen.has(item.id))
        return [];
      const lat = finite(item.lat),
        lon = finite(item.lon);
      if (!validPoint(lat, lon)) return [];
      const properties = Array.isArray(item.additionalProperties)
        ? item.additionalProperties
        : [];
      const imageUrl = trustedCameraMedia(
        properties.find((p) => p?.key === "imageUrl")?.value,
        "image",
      );
      const videoUrl = trustedCameraMedia(
        properties.find((p) => p?.key === "videoUrl")?.value,
        "video",
      );
      if (!imageUrl && !videoUrl) return [];
      seen.add(item.id);
      return [
        {
          id: item.id,
          title:
            typeof item.commonName === "string"
              ? item.commonName
              : "Câmera pública TfL",
          lat,
          lon,
          ...(imageUrl ? { imageUrl } : {}),
          ...(videoUrl ? { videoUrl } : {}),
          sourceUrl: `https://api.tfl.gov.uk/Place/${encodeURIComponent(item.id)}`,
          kind: videoUrl ? "video" : "snapshot",
        },
      ];
    })
    .slice(0, 1000);
}

function localParts(timestamp) {
  return Object.fromEntries(
    NY_TIME.formatToParts(new Date(timestamp))
      .filter((p) => p.type !== "literal")
      .map((p) => [p.type, Number(p.value)]),
  );
}

/** Socrata floating timestamps are New York local time, not the server timezone. */
export function parseTrafficTimestamp(value, now = Date.now()) {
  if (typeof value !== "string") return null;
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value)) {
    const timestamp = Date.parse(value);
    return Number.isFinite(timestamp) ? timestamp : null;
  }
  const match =
    /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?$/.exec(
      value,
    );
  if (!match) return null;
  const [, y, mo, d, h, mi, s, ms = "0"] = match;
  const desired = {
    year: +y,
    month: +mo,
    day: +d,
    hour: +h,
    minute: +mi,
    second: +s,
  };
  const wallTime = Date.UTC(+y, +mo - 1, +d, +h, +mi, +s, +ms.padEnd(3, "0"));
  let candidate = wallTime;
  for (let attempt = 0; attempt < 3; attempt++) {
    const p = localParts(candidate);
    const represented = Date.UTC(
      p.year,
      p.month - 1,
      p.day,
      p.hour,
      p.minute,
      p.second,
      candidate % 1000,
    );
    candidate += wallTime - represented;
  }
  // The fall clock change can make a floating time ambiguous. Prefer the latest
  // matching reading that is not in the future; reject nonexistent spring times.
  const candidates = [
    candidate - 3600_000,
    candidate,
    candidate + 3600_000,
  ].filter((timestamp) => {
    const p = localParts(timestamp);
    return Object.keys(desired).every((key) => p[key] === desired[key]);
  });
  const past = candidates
    .filter((timestamp) => timestamp <= now + MAX_FUTURE_SKEW)
    .sort((a, b) => b - a);
  return past[0] ?? candidates[0] ?? null;
}

function trafficPath(value) {
  if (typeof value !== "string" || value.length > 25_000) return [];
  const path = value
    .trim()
    .split(/\s+/)
    .slice(0, 500)
    .map((pair) => {
      const parts = pair.split(",");
      if (parts.length !== 2) return null;
      const lat = finite(parts[0]),
        lon = finite(parts[1]);
      return validPoint(lat, lon) ? [lon, lat] : null;
    });
  // A broken polyline cannot be used as a location estimate.
  return path.length >= 2 && path.every(Boolean) ? path : [];
}

export function normalizeTraffic(payload, now = Date.now()) {
  if (!Array.isArray(payload))
    throw new Error("O tráfego do NYC DOT retornou um formato inválido.");
  let discardedStale = 0;
  let discardedInvalid = 0;
  let latestSourceTimestamp = null;
  const seen = new Set();
  const data = payload.slice(0, 1000).flatMap((item) => {
    if (!item || typeof item !== "object") {
      discardedInvalid++;
      return [];
    }
    const timestamp = parseTrafficTimestamp(item.data_as_of, now);
    if (timestamp !== null && timestamp <= now + MAX_FUTURE_SKEW)
      latestSourceTimestamp = Math.max(
        latestSourceTimestamp ?? -Infinity,
        timestamp,
      );
    if (timestamp === null) {
      discardedInvalid++;
      return [];
    }
    if (
      now - timestamp > MAX_TRAFFIC_AGE ||
      timestamp - now > MAX_FUTURE_SKEW
    ) {
      discardedStale++;
      return [];
    }
    const path = trafficPath(item.link_points);
    const rawId = item.link_id ?? item.id;
    if (
      !path.length ||
      !["string", "number"].includes(typeof rawId) ||
      !String(rawId)
    ) {
      discardedInvalid++;
      return [];
    }
    const id = `nyc-${rawId}`;
    if (seen.has(id)) return [];
    seen.add(id);
    const speed = finite(item.speed),
      travelTime = finite(item.travel_time);
    // The public dataset metadata does not establish units. Preserve raw readings
    // and withhold labeled conversions until their units are independently verified.
    const sourceSpeed =
      speed !== null && speed >= 0 && speed <= 500 ? speed : null;
    const sourceTravelTime =
      travelTime !== null && travelTime >= 0 && travelTime <= 86_400
        ? travelTime
        : null;
    const center = path[Math.floor(path.length / 2)];
    return [
      {
        id,
        title:
          typeof item.link_name === "string"
            ? item.link_name
            : "Trecho viário NYC DOT",
        lat: center[1],
        lon: center[0],
        speedKmh: null,
        travelTimeSeconds: null,
        sourceSpeed,
        sourceSpeedUnit: "unknown",
        sourceTravelTime,
        sourceTravelTimeUnit: "unknown",
        measurementType: "sensor",
        observedAt: new Date(timestamp).toISOString(),
        path,
      },
    ];
  });
  return {
    data,
    meta: {
      discardedStale,
      discardedInvalid,
      latestSourceObservation:
        latestSourceTimestamp === null
          ? null
          : new Date(latestSourceTimestamp).toISOString(),
      maxObservationAgeMinutes: 30,
      sourceTimezone: "America/New_York",
      sourceSpeedUnit: "unknown",
      sourceTravelTimeUnit: "unknown",
      measurementType: "sensor",
      unitNote:
        "Unidades originais não confirmadas na documentação da fonte; velocidade em km/h e tempo em segundos não são calculados.",
      ...(payload.length && !data.length
        ? {
            stale: true,
            warning:
              "A fonte não retornou leituras válidas dos últimos 30 minutos.",
          }
        : {}),
    },
  };
}

function decodeGeometry(value) {
  if (typeof value !== "string") return value;
  if (value.length > 50_000) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function geoPair(value) {
  if (!Array.isArray(value) || value.length < 2) return null;
  const lon = finite(value[0]),
    lat = finite(value[1]);
  return validPoint(lat, lon) ? [lon, lat] : null;
}

function lineCoordinates(value) {
  const geometry = decodeGeometry(value);
  let coordinates = geometry;
  if (geometry && !Array.isArray(geometry)) {
    if (!["LineString", "MultiLineString"].includes(geometry.type)) return [];
    coordinates = geometry.coordinates;
  }
  if (!Array.isArray(coordinates) || !coordinates.length) return [];
  const line = geoPair(coordinates[0])
    ? coordinates
    : coordinates.find((part) => Array.isArray(part) && geoPair(part[0]));
  if (!Array.isArray(line) || line.length < 2) return [];
  const result = line.slice(0, 500).map(geoPair);
  return result.every(Boolean) ? result : [];
}

function isoTime(value) {
  if (typeof value !== "string" || !/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value))
    return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

function disruptionIsActive(row, now) {
  const status =
    typeof row.status === "string" ? row.status.trim().toLowerCase() : "";
  if (
    status &&
    !["active", "current", "inprogress", "in progress"].includes(status)
  )
    return false;
  const start = row.startTime ? Date.parse(row.startTime) : null;
  const end = row.endTime ? Date.parse(row.endTime) : null;
  if (start !== null && start > now) return false;
  if (end !== null && end <= now) return false;
  return Boolean(status || start !== null || end !== null);
}

/** Active TfL incidents are occurrences, not sensor speeds or recent-observation pins. */
export function normalizeLondonDisruptions(payload, now = Date.now()) {
  if (!Array.isArray(payload))
    throw new Error(
      "As ocorrências viárias da TfL retornaram um formato inválido.",
    );
  const seen = new Set();
  let discardedInactive = 0,
    discardedInvalid = 0;
  const data = payload.slice(0, 1000).flatMap((item) => {
    if (!item || typeof item.id !== "string" || !item.id) {
      discardedInvalid++;
      return [];
    }
    const startTime = isoTime(item.startDateTime),
      endTime = isoTime(item.endDateTime);
    if ((item.startDateTime && !startTime) || (item.endDateTime && !endTime)) {
      discardedInvalid++;
      return [];
    }
    const status = typeof item.status === "string" ? item.status : "";
    if (!disruptionIsActive({ status, startTime, endTime }, now)) {
      discardedInactive++;
      return [];
    }
    if (seen.has(item.id)) return [];
    let path = [];
    for (const entry of Array.isArray(item.roadDisruptionLines)
      ? item.roadDisruptionLines
      : []) {
      path = lineCoordinates(entry?.multiLineString ?? entry?.geometry);
      if (path.length) break;
    }
    const rawPoint = decodeGeometry(item.point);
    const point = geoPair(
      rawPoint?.type === "Point" ? rawPoint.coordinates : rawPoint,
    );
    let lat = finite(item.lat),
      lon = finite(item.lon);
    if (!validPoint(lat, lon) && point) [lon, lat] = point;
    if (!validPoint(lat, lon) && path.length)
      [lon, lat] = path[Math.floor(path.length / 2)];
    if (!validPoint(lat, lon)) {
      discardedInvalid++;
      return [];
    }
    seen.add(item.id);
    const observedAt = isoTime(item.lastModifiedTime);
    const comments =
      typeof item.comments === "string" ? item.comments.trim() : "";
    const update =
      typeof item.currentUpdate === "string" ? item.currentUpdate.trim() : "";
    return [
      {
        id: `tfl-${item.id}`,
        title:
          typeof item.location === "string" && item.location.trim()
            ? item.location
            : "Ocorrência viária em Londres",
        lat,
        lon,
        ...(path.length ? { path } : {}),
        ...(observedAt ? { observedAt } : {}),
        sourceUrl: `https://api.tfl.gov.uk/Road/All/Disruption/${encodeURIComponent(item.id)}`,
        measurementType: "disruption",
        description: [comments, update !== comments ? update : ""]
          .filter(Boolean)
          .join("\n")
          .slice(0, 4000),
        severity: typeof item.severity === "string" ? item.severity : "Unknown",
        category:
          typeof item.category === "string" ? item.category : "Road disruption",
        status: status || "Active",
        ...(startTime ? { startTime } : {}),
        ...(endTime ? { endTime } : {}),
        speedKmh: null,
        travelTimeSeconds: null,
      },
    ];
  });
  return {
    data,
    meta: {
      measurementType: "disruption",
      discardedInactive,
      discardedInvalid,
      feedNote:
        "Ocorrências viárias ativas, não medições de velocidade. Última alteração é a data fornecida pela TfL; a consulta do feed tem seu próprio horário.",
    },
  };
}

export function createMobilityService({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 15_000,
} = {}) {
  const cache = new Map(),
    pending = new Map(),
    failures = new Map(),
    sourceStatus = new Map();
  async function fetchJson(url) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "SateliteEase/1.0 (local public-data observatory)",
        },
      });
      if (!response.ok)
        throw new Error(`A fonte pública respondeu HTTP ${response.status}.`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
  function snapshot(entry, cached = false, stale = false, warning) {
    let data = entry.data;
    let meta = {
      ...entry.meta,
      cached,
      stale: Boolean(stale || entry.meta.stale),
      ...(warning ? { warning } : {}),
    };
    if (entry.id === "traffic:nyc") {
      data = data.filter(
        (row) =>
          now() - Date.parse(row.observedAt) <= MAX_TRAFFIC_AGE &&
          Date.parse(row.observedAt) - now() <= MAX_FUTURE_SKEW,
      );
      if (data.length < entry.data.length)
        meta = {
          ...meta,
          stale: true,
          warning: "Leituras que ultrapassaram 30 minutos foram removidas.",
        };
    }
    if (entry.id === "traffic:london")
      data = data.filter((row) => disruptionIsActive(row, now()));
    return { data, meta: { ...meta, count: data.length } };
  }
  async function load(id, config, fetcher) {
    const statusId = config.statusId ?? id;
    const previous = cache.get(id);
    if (previous && now() - previous.time < config.ttl)
      return snapshot(previous, true);
    if (pending.has(id)) return pending.get(id);
    const failedAt = failures.get(id);
    if (failedAt !== undefined && now() - failedAt < 30_000) {
      if (previous && now() - previous.time < config.staleTtl)
        return snapshot(
          previous,
          true,
          true,
          "A fonte está indisponível. Exibindo a última consulta armazenada.",
        );
      throw new Error(
        "A fonte pública está temporariamente indisponível. Aguarde alguns instantes.",
      );
    }
    const job = (async () => {
      try {
        const result = await fetcher();
        const fetchedAt = new Date(now()).toISOString();
        const entry = {
          id,
          time: now(),
          data: result.data,
          meta: {
            source: config.source,
            sourceUrl: config.sourceUrl,
            fetchedAt,
            cached: false,
            stale: false,
            refreshSeconds: config.ttl / 1000,
            coverage: config.coverage,
            limit: 1000,
            ...result.meta,
          },
        };
        cache.set(id, entry);
        failures.delete(id);
        sourceStatus.set(statusId, {
          status: entry.meta.stale ? "unavailable" : "online",
          lastSuccess: fetchedAt,
          lastError: entry.meta.warning ?? null,
        });
        return snapshot(entry);
      } catch (error) {
        failures.set(id, now());
        sourceStatus.set(statusId, {
          status: "unavailable",
          lastSuccess: sourceStatus.get(statusId)?.lastSuccess ?? null,
          lastError: error.message,
        });
        if (previous && now() - previous.time < config.staleTtl)
          return snapshot(
            previous,
            true,
            true,
            "A fonte está indisponível. Exibindo a última consulta armazenada.",
          );
        throw error;
      }
    })();
    pending.set(id, job);
    try {
      return await job;
    } finally {
      pending.delete(id);
    }
  }
  return {
    statuses: () => sourceStatus,
    async cameras(query = {}) {
      region(query, "london");
      return load(
        "cameras",
        {
          ttl: 300_000,
          staleTtl: 3600_000,
          source: "Transport for London · JamCam",
          sourceUrl: CAMERA_SOURCE,
          coverage: "Londres, Reino Unido · câmeras públicas de tráfego da TfL",
        },
        async () => {
          const payload = await fetchJson(CAMERA_ENDPOINT);
          const data = normalizeCameras(payload);
          if (payload.length && !data.length)
            throw new Error(
              "Nenhuma câmera com mídia pública autorizada foi encontrada no catálogo.",
            );
          return {
            data,
            meta: {
              truncated: payload.length > 1000,
              attribution:
                "Transport for London · termos de uso dos dados abertos da TfL",
              licenseUrl:
                "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
              mediaNote:
                "Catálogo público. As imagens e os clipes são fornecidos pela TfL; horário de captura não informado pela API.",
            },
          };
        },
      );
    },
    async traffic(query = {}) {
      const selectedRegion = trafficRegion(query);
      if (selectedRegion === "london") {
        return load(
          "traffic:london",
          {
            statusId: "traffic-london",
            ttl: 60_000,
            staleTtl: 300_000,
            source: "Transport for London · Road Disruptions",
            sourceUrl: LONDON_TRAFFIC_SOURCE,
            coverage:
              "Londres, Reino Unido · ocorrências viárias ativas publicadas pela TfL",
          },
          async () => {
            const payload = await fetchJson(LONDON_TRAFFIC_ENDPOINT);
            const result = normalizeLondonDisruptions(payload, now());
            return {
              data: result.data,
              meta: {
                ...result.meta,
                truncated: payload.length >= 1000,
                attribution:
                  "Transport for London · termos de uso dos dados abertos da TfL",
                licenseUrl:
                  "https://tfl.gov.uk/corporate/terms-and-conditions/transport-data-service",
              },
            };
          },
        );
      }
      return load(
        "traffic:nyc",
        {
          statusId: "traffic-nyc",
          ttl: 60_000,
          staleTtl: MAX_TRAFFIC_AGE,
          source: "NYC DOT · Traffic Speeds",
          sourceUrl: TRAFFIC_SOURCE,
          coverage:
            "Nova York, Estados Unidos · trechos com sensores do NYC DOT",
        },
        async () => {
          const payload = await fetchJson(TRAFFIC_ENDPOINT.href);
          const result = normalizeTraffic(payload, now());
          return {
            data: result.data,
            meta: {
              ...result.meta,
              truncated: payload.length >= 1000,
              attribution:
                "City of New York Department of Transportation · NYC Open Data",
            },
          };
        },
      );
    },
  };
}

export function registerMobilityRoutes(app, options = {}) {
  const service = createMobilityService(options);
  const route = (handler) => async (req, res) => {
    try {
      res.json(await handler(req.query));
    } catch (error) {
      const invalid = error instanceof QueryError;
      res.status(invalid ? 400 : 502).json({
        error: {
          code: invalid ? "INVALID_QUERY" : "UPSTREAM_UNAVAILABLE",
          message: invalid
            ? error.message
            : `A fonte pública de mobilidade está temporariamente indisponível. ${error.message}`,
        },
      });
    }
  };
  app.get(
    "/api/cameras",
    route((query) => service.cameras(query)),
  );
  app.get(
    "/api/traffic",
    route((query) => service.traffic(query)),
  );
  return service;
}
