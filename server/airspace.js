const SOURCE_ID = "aircraft";
const SOURCE = "ADSB.lol · Aeronaves";
const SOURCE_URL = "https://www.adsb.lol/docs/open-data/api";
const TTL = 15_000;
const MAX_AGE = 120_000;
const MAX_RECORDS = 250;

class AirspaceError extends Error {
  constructor(message, status = 502, code = "UPSTREAM_UNAVAILABLE") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

function numeric(value, min, max, label) {
  if (
    typeof value !== "string" ||
    value.length > 24 ||
    !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())
  ) {
    throw new AirspaceError(`${label} inválido.`, 400, "INVALID_QUERY");
  }
  const number = Number(value);
  if (!Number.isFinite(number) || number < min || number > max) {
    throw new AirspaceError(
      `${label} deve estar entre ${min} e ${max}.`,
      400,
      "INVALID_QUERY",
    );
  }
  return number;
}

function parseQuery(query) {
  return {
    lat: Number(numeric(query.lat, -90, 90, "Latitude").toFixed(4)),
    lon: Number(numeric(query.lon, -180, 180, "Longitude").toFixed(4)),
    radius:
      query.radius === undefined
        ? 150
        : Number(numeric(query.radius, 1, 250, "Raio em km").toFixed(3)),
  };
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const a =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) *
      Math.cos(lat2 * rad) *
      Math.sin(((lon2 - lon1) * rad) / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

const text = (value, limit = 32) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, limit)
    : "";
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const epochMs = (value) =>
  finite(value) ? (value < 1e12 ? value * 1000 : value) : NaN;

/** Only actual recent positions are used: never receiver estimates or lastPosition. */
export function normalizeAircraft(
  payload,
  { lat, lon, radius },
  timestamp = Date.now(),
) {
  const sourceTime = epochMs(payload?.now);
  if (!Array.isArray(payload?.ac) || !Number.isFinite(sourceTime)) {
    throw new AirspaceError(
      "Resposta inválida da API ADSB.lol.",
      502,
      "UPSTREAM_INVALID_DATA",
    );
  }
  if (timestamp - sourceTime > MAX_AGE || sourceTime - timestamp > 30_000) {
    throw new AirspaceError(
      "A fonte de aeronaves retornou dados desatualizados.",
      502,
      "UPSTREAM_STALE_DATA",
    );
  }
  const unique = new Map();
  for (const aircraft of payload.ac) {
    if (
      !aircraft ||
      typeof aircraft.hex !== "string" ||
      !/^~?[a-f\d]{6}$/i.test(aircraft.hex)
    )
      continue;
    if (
      !finite(aircraft.lat) ||
      !finite(aircraft.lon) ||
      Math.abs(aircraft.lat) > 90 ||
      Math.abs(aircraft.lon) > 180
    )
      continue;
    // seen is the last message age; seen_pos is the age of the position itself.
    if (!finite(aircraft.seen_pos) || aircraft.seen_pos < 0) continue;
    const observed = sourceTime - aircraft.seen_pos * 1000;
    if (timestamp - observed > MAX_AGE || observed - timestamp > 30_000)
      continue;
    const distance = distanceKm(lat, lon, aircraft.lat, aircraft.lon);
    if (distance > radius) continue;
    const hex = aircraft.hex.toLowerCase();
    const onGround = aircraft.alt_baro === "ground";
    const altitudeFeet = finite(aircraft.alt_baro)
      ? aircraft.alt_baro
      : finite(aircraft.alt_geom)
        ? aircraft.alt_geom
        : null;
    const altitudeReference = onGround
      ? "ground"
      : finite(aircraft.alt_baro)
        ? "barometric"
        : finite(aircraft.alt_geom)
          ? "geometric"
          : "unknown";
    const track = finite(aircraft.track)
      ? aircraft.track
      : finite(aircraft.true_heading)
        ? aircraft.true_heading
        : null;
    const rate = finite(aircraft.baro_rate)
      ? aircraft.baro_rate
      : finite(aircraft.geom_rate)
        ? aircraft.geom_rate
        : null;
    const registration = text(aircraft.r);
    const type = text(aircraft.t);
    const point = {
      id: `adsb-${hex}`,
      callsign: text(aircraft.flight) || registration || hex.toUpperCase(),
      lat: aircraft.lat,
      lon: aircraft.lon,
      altitude: onGround
        ? 0
        : altitudeFeet === null
          ? null
          : altitudeFeet * 0.0003048,
      altitudeReference,
      heading: track === null ? null : ((track % 360) + 360) % 360,
      speed:
        finite(aircraft.gs) && aircraft.gs >= 0 ? aircraft.gs * 1.852 : null,
      verticalRate: rate === null ? null : rate * 0.3048,
      onGround,
      observedAt: new Date(observed).toISOString(),
      ...(registration ? { registration } : {}),
      ...(type ? { type } : {}),
      sourceUrl: `https://globe.adsb.lol/?icao=${encodeURIComponent(hex)}`,
    };
    const previous = unique.get(point.id);
    if (!previous || Date.parse(previous.point.observedAt) < observed)
      unique.set(point.id, { point, distance });
  }
  const all = [...unique.values()].sort((a, b) => a.distance - b.distance);
  return {
    data: all.slice(0, MAX_RECORDS).map((item) => item.point),
    sourceTime,
    truncated: all.length > MAX_RECORDS,
    available: all.length,
  };
}

export function createAirspaceService({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 10_000,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  const statuses = new Map();
  const bound = (map) => {
    while (map.size > 128) map.delete(map.keys().next().value);
  };
  const envelope = (entry, cached, stale = false) => {
    const data = entry.data.filter(
      (point) =>
        now() - Date.parse(point.observedAt) <= MAX_AGE &&
        Date.parse(point.observedAt) - now() <= 30_000,
    );
    return {
      data,
      meta: {
        ...entry.meta,
        cached,
        stale,
        expiredRecords: entry.data.length - data.length,
        ...(stale
          ? {
              warning:
                "Fonte indisponível; última consulta válida. Posições com mais de 120 segundos são removidas.",
            }
          : {}),
      },
    };
  };
  return {
    statuses: () => statuses,
    async aircraft(query) {
      const parameters = parseQuery(query);
      const { lat, lon, radius } = parameters;
      const key = `${lat}:${lon}:${radius}`;
      const previous = cache.get(key);
      if (previous && now() - previous.at < TTL)
        return envelope(previous, true);
      const failure = failures.get(key);
      if (failure && now() - failure.at < 30_000) {
        if (previous && now() - previous.at <= 45_000)
          return envelope(previous, true, true);
        throw failure.error;
      }
      if (pending.has(key))
        return pending
          .get(key)
          .then((result) => ({
            ...result,
            meta: { ...result.meta, cached: true },
          }));
      // ADSB.lol requires integer nautical miles. Round up, then filter to exact km.
      const radiusNm = Math.ceil(radius / 1.852);
      const endpoint = `https://api.adsb.lol/v2/point/${lat}/${lon}/${radiusNm}`;
      const job = Promise.resolve().then(async () => {
        try {
          const response = await fetchImpl(endpoint, {
            headers: {
              Accept: "application/json",
              "User-Agent": "SateliteEase/1.0 (public geospatial dashboard)",
            },
            signal: AbortSignal.timeout(timeoutMs),
          });
          if (!response.ok)
            throw new AirspaceError(
              `A fonte de aeronaves respondeu HTTP ${response.status}.`,
            );
          const normalized = normalizeAircraft(
            await response.json(),
            parameters,
            now(),
          );
          const fetchedAt = new Date(now()).toISOString();
          const entry = {
            data: normalized.data,
            at: now(),
            meta: {
              source: SOURCE,
              sourceUrl: SOURCE_URL,
              fetchedAt,
              cached: false,
              stale: false,
              sourceUpdatedAt: new Date(normalized.sourceTime).toISOString(),
              refreshSeconds: TTL / 1000,
              maxPositionAgeSeconds: MAX_AGE / 1000,
              lat,
              lon,
              radius,
              radiusUnit: "km",
              radiusNm,
              limit: MAX_RECORDS,
              truncated: normalized.truncated,
              availableRecords: normalized.available,
              attribution: "ADSB.lol · ODbL 1.0",
              endpoint,
              coverage:
                "Cobertura depende de receptores ADS-B. Ausência de registros não significa ausência de aeronaves.",
            },
          };
          cache.set(key, entry);
          bound(cache);
          failures.delete(key);
          statuses.set(SOURCE_ID, {
            status: "online",
            lastSuccess: fetchedAt,
            lastError: null,
          });
          return envelope(entry, false);
        } catch (cause) {
          const error =
            cause instanceof AirspaceError
              ? cause
              : new AirspaceError(
                  "A API pública de aeronaves está temporariamente indisponível.",
                );
          failures.set(key, { at: now(), error });
          bound(failures);
          statuses.set(SOURCE_ID, {
            status: "unavailable",
            lastSuccess: statuses.get(SOURCE_ID)?.lastSuccess ?? null,
            lastError: error.message,
          });
          if (previous && now() - previous.at <= 45_000)
            return envelope(previous, true, true);
          throw error;
        } finally {
          pending.delete(key);
        }
      });
      pending.set(key, job);
      return job;
    },
  };
}

export function registerAirspaceRoutes(app, options = {}) {
  const service = createAirspaceService(options);
  app.get("/api/aircraft", async (req, res) => {
    try {
      res.json(await service.aircraft(req.query));
    } catch (error) {
      res
        .status(error.status || 502)
        .json({
          error: {
            code: error.code || "UPSTREAM_UNAVAILABLE",
            message:
              error.message || "Fonte pública de aeronaves indisponível.",
          },
        });
    }
  });
  return service;
}
