const BASE = "https://mirage.offseq.com";
const SOURCE = "OffSeq Mirage · Inteligência pública";
const MAX_STALE_MS = 15 * 60_000;
const SEVERITIES = new Set(["info", "low", "medium", "high", "critical"]);

class IntelligenceError extends Error {
  constructor(
    message,
    { status = 502, code = "UPSTREAM_UNAVAILABLE", retryAfter = null } = {},
  ) {
    super(message);
    this.status = status;
    this.code = code;
    this.retryAfter = retryAfter;
  }
}

function integer(value, fallback, minimum, maximum, label) {
  if (value === undefined) return fallback;
  if (typeof value !== "string" || !/^\d{1,3}$/.test(value))
    throw new IntelligenceError(`${label} inválido.`, {
      status: 400,
      code: "INVALID_QUERY",
    });
  const number = Number(value);
  if (number < minimum || number > maximum)
    throw new IntelligenceError(
      `${label} deve estar entre ${minimum} e ${maximum}.`,
      { status: 400, code: "INVALID_QUERY" },
    );
  return number;
}

const finite = (value) => typeof value === "number" && Number.isFinite(value);
const count = (value) =>
  Number.isSafeInteger(value) && value >= 0 ? value : null;
const safeText = (value, length = 160) =>
  typeof value === "string"
    ? value
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .replace(/\b(\d{1,3})\.(\d{1,3})\.\d{1,3}\.\d{1,3}\b/g, "$1.$2.x.x")
        .trim()
        .slice(0, length)
    : "";
const iso = (value) =>
  finite(value) && Math.abs(value * 1000) <= 8.64e15
    ? new Date(value * 1000).toISOString()
    : null;

/** Enforce the published /16 policy even if an upstream example is less redacted. */
export function maskMirageNetwork(value) {
  if (typeof value !== "string") return null;
  const match =
    /^(\d{1,3})\.(\d{1,3})\.(?:\d{1,3}|x|\*)\.(?:\d{1,3}|x|\*)(?:\/\d{1,2})?$/i.exec(
      value.trim(),
    );
  if (!match || Number(match[1]) > 255 || Number(match[2]) > 255) return null;
  return `${Number(match[1])}.${Number(match[2])}.x.x`;
}

function country(value) {
  return typeof value === "string" && /^[A-Z]{2}$/.test(value.toUpperCase())
    ? value.toUpperCase()
    : null;
}

export function normalizeMirageSummary(payload) {
  if (
    !payload ||
    count(payload.totals?.events) === null ||
    !Number.isInteger(payload.window_days) ||
    payload.window_days < 1 ||
    payload.window_days > 7 ||
    !Array.isArray(payload.severity_breakdown)
  ) {
    throw new IntelligenceError(
      "O resumo público do Mirage veio em formato inválido.",
      { code: "UPSTREAM_INVALID_DATA" },
    );
  }
  return {
    windowDays: payload.window_days,
    totals: {
      events: payload.totals.events,
      distinctIps: count(payload.totals.distinct_ips),
      kevHits: count(payload.totals.kev_hits),
      countries: count(payload.totals.countries),
      honeytokens: count(payload.totals.honeytokens),
      kevCves: count(payload.totals.kev_cves),
    },
    severityBreakdown: payload.severity_breakdown.flatMap((item) =>
      SEVERITIES.has(item?.severity) && count(item.hits) !== null
        ? [{ severity: item.severity, hits: item.hits }]
        : [],
    ),
  };
}

export function normalizeMirageRecent(payload, limit = 100) {
  if (!Array.isArray(payload?.results))
    throw new IntelligenceError(
      "Os eventos públicos do Mirage vieram em formato inválido.",
      { code: "UPSTREAM_INVALID_DATA" },
    );
  const unique = new Map();
  for (const event of payload.results) {
    if (
      !event ||
      typeof event.event_id !== "string" ||
      !/^[a-zA-Z0-9_-]{1,120}$/.test(event.event_id)
    )
      continue;
    const observedAt = iso(event.ts);
    if (!observedAt) continue;
    const network = maskMirageNetwork(event.src_ip_masked);
    const sourceCountry = country(event.country);
    // Provider methodology explicitly states that public coordinates are country centroids.
    const hasCentroid =
      sourceCountry &&
      finite(event.lat) &&
      finite(event.lon) &&
      Math.abs(event.lat) <= 90 &&
      Math.abs(event.lon) <= 180;
    unique.set(event.event_id, {
      id: event.event_id,
      observedAt,
      kind:
        typeof event.event_type === "string" &&
        /^[a-zA-Z0-9_-]{1,80}$/.test(event.event_type)
          ? event.event_type
          : "unknown",
      severity: SEVERITIES.has(event.severity) ? event.severity : "unknown",
      product: safeText(event.product),
      service: safeText(event.service, 50),
      kev: event.kev === true,
      techniques: Array.isArray(event.mitre)
        ? [
            ...new Set(
              event.mitre.filter(
                (item) =>
                  typeof item === "string" && /^T\d{4}(?:\.\d{3})?$/.test(item),
              ),
            ),
          ].slice(0, 20)
        : [],
      country: sourceCountry,
      ...(network ? { network } : {}),
      ...(hasCentroid
        ? {
            lat: event.lat,
            lon: event.lon,
            locationPrecision: "country-centroid",
          }
        : {}),
    });
  }
  return [...unique.values()]
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))
    .slice(0, limit);
}

export function normalizeMirageHealth(payload) {
  if (
    typeof payload?.ok !== "boolean" ||
    typeof payload.degraded !== "boolean" ||
    !Array.isArray(payload.stale) ||
    !iso(payload.ts)
  )
    throw new IntelligenceError(
      "A verificação de saúde do Mirage veio em formato inválido.",
      { code: "UPSTREAM_INVALID_DATA" },
    );
  return {
    ok: payload.ok,
    degraded: payload.degraded,
    stale: payload.stale
      .map((value) => safeText(value, 80))
      .filter(Boolean)
      .slice(0, 20),
    observedAt: iso(payload.ts),
    dataAgeSeconds:
      finite(payload.data_age_s) && payload.data_age_s >= 0
        ? payload.data_age_s
        : null,
    feed: {
      day:
        typeof payload.feed?.day === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(payload.feed.day)
          ? payload.feed.day
          : null,
      ageSeconds:
        finite(payload.feed?.age_s) && payload.feed.age_s >= 0
          ? payload.feed.age_s
          : null,
    },
  };
}

function normalizeCountries(payload) {
  if (payload?.dimension !== "countries" || !Array.isArray(payload.results))
    throw new IntelligenceError(
      "O ranking de países do Mirage veio em formato inválido.",
      { code: "UPSTREAM_INVALID_DATA" },
    );
  return payload.results
    .flatMap((item) =>
      country(item?.key) && count(item.hits) !== null
        ? [{ country: country(item.key), hits: item.hits }]
        : [],
    )
    .slice(0, 100);
}

function retrySeconds(value, now) {
  const parsed =
    typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value)
      ? Number(value)
      : (Date.parse(value) - now) / 1000;
  return Number.isFinite(parsed)
    ? Math.max(1, Math.min(3600, Math.ceil(parsed)))
    : 60;
}

/** Anonymous read-only bridge. No upstream auth, cookies, raw event payload, or sensor IDs. */
export function createGlobalIntelligenceService({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 10_000,
} = {}) {
  const cache = new Map();
  const failures = new Map();
  const pending = new Map();
  const statuses = new Map();
  let rateLimitedUntil = 0;
  let latestHealth = null;
  const bound = (map) => {
    while (map.size > 100) map.delete(map.keys().next().value);
  };

  function envelope(entry, cached, fallback = false) {
    const health =
      entry.health ||
      (latestHealth && now() - latestHealth.checkedAt <= MAX_STALE_MS
        ? latestHealth.data
        : null);
    const sourceDegraded = health ? health.degraded || !health.ok : null;
    const sourceStale = health
      ? health.stale.length > 0 ||
        health.degraded ||
        (health.dataAgeSeconds !== null && health.dataAgeSeconds > 300)
      : null;
    return {
      data: entry.data,
      meta: {
        ...entry.meta,
        cached,
        stale: fallback || sourceStale === true,
        sourceDegraded,
        sourceStale,
        sourceHealth: health
          ? !health.ok
            ? "unavailable"
            : sourceDegraded || sourceStale
              ? "degraded"
              : "healthy"
          : "unknown",
        healthCheckedAt: latestHealth
          ? new Date(latestHealth.checkedAt).toISOString()
          : null,
        ...(fallback
          ? {
              warning:
                "Mirage indisponível; exibindo a última consulta válida, que pode estar desatualizada.",
            }
          : {}),
      },
    };
  }

  async function request(
    path,
    { ttl, transform, isHealth = false, extra = {} },
  ) {
    const endpoint = `${BASE}${path}`;
    const previous = cache.get(endpoint);
    const timestamp = now();
    if (previous && timestamp - previous.at < ttl)
      return envelope(previous, true);
    const canFallback = previous && timestamp - previous.at <= MAX_STALE_MS;
    if (rateLimitedUntil > timestamp) {
      if (canFallback) return envelope(previous, true, true);
      throw new IntelligenceError(
        "A fonte Mirage limitou as consultas. Aguarde antes de tentar novamente.",
        {
          status: 429,
          code: "RATE_LIMIT",
          retryAfter: Math.ceil((rateLimitedUntil - timestamp) / 1000),
        },
      );
    }
    const failure = failures.get(endpoint);
    if (failure && timestamp - failure.at < 30_000) {
      if (canFallback) return envelope(previous, true, true);
      throw failure.error;
    }
    if (pending.has(endpoint))
      return pending.get(endpoint).then((result) => ({
        ...result,
        meta: { ...result.meta, cached: true },
      }));
    const job = Promise.resolve().then(async () => {
      try {
        const response = await fetchImpl(endpoint, {
          method: "GET",
          headers: {
            Accept: "application/json",
            "User-Agent": "SateliteEase/1.0 (public data observatory)",
          },
          signal: AbortSignal.timeout(timeoutMs),
          credentials: "omit",
        });
        if (response.status === 429) {
          const retryAfter = retrySeconds(
            response.headers.get("retry-after"),
            now(),
          );
          rateLimitedUntil = now() + retryAfter * 1000;
          throw new IntelligenceError(
            "A fonte Mirage limitou as consultas. Aguarde antes de tentar novamente.",
            { status: 429, code: "RATE_LIMIT", retryAfter },
          );
        }
        // A well-formed provider health 503 remains observable, including all degradation flags.
        if (!response.ok && !(isHealth && response.status === 503))
          throw new IntelligenceError(
            `A fonte Mirage respondeu HTTP ${response.status}.`,
          );
        const payload = await response.json();
        const data = transform(payload);
        const at = now();
        const fetchedAt = new Date(at).toISOString();
        if (isHealth) latestHealth = { data, checkedAt: at };
        const sourceUpdatedAt =
          Array.isArray(data) && data[0]?.observedAt
            ? data[0].observedAt
            : isHealth
              ? data.observedAt
              : null;
        const entry = {
          data,
          at,
          ...(isHealth ? { health: data } : {}),
          meta: {
            source: SOURCE,
            sourceUrl: endpoint,
            documentationUrl: `${BASE}/developers`,
            fetchedAt,
            sourceUpdatedAt,
            cached: false,
            stale: false,
            upstreamStatus: response.status,
            refreshSeconds: ttl / 1000,
            attribution: "OffSeq Cybersecurity · Mirage",
            license: "CC BY 4.0",
            licenseUrl: "https://creativecommons.org/licenses/by/4.0/",
            redaction: "IPv4 agregado em /16; sem identidade de sensores",
            locationPrecision: "country-centroid",
            ...(isHealth
              ? {
                  dataAgeSeconds: data.dataAgeSeconds,
                  freshnessThresholdSeconds: 300,
                }
              : {}),
            ...extra,
            ...(payload?.next_cursor ? { truncated: true } : {}),
          },
        };
        cache.set(endpoint, entry);
        bound(cache);
        failures.delete(endpoint);
        const sourceUnavailable =
          latestHealth &&
          now() - latestHealth.checkedAt <= MAX_STALE_MS &&
          (!latestHealth.data.ok || latestHealth.data.degraded);
        statuses.set("mirage", {
          status: sourceUnavailable ? "unavailable" : "online",
          lastSuccess: sourceUnavailable
            ? (statuses.get("mirage")?.lastSuccess ?? null)
            : fetchedAt,
          lastError: sourceUnavailable
            ? "O Mirage informou indisponibilidade ou atraso no processamento."
            : null,
        });
        return envelope(entry, false);
      } catch (cause) {
        const error =
          cause instanceof IntelligenceError
            ? cause
            : new IntelligenceError(
                "Não foi possível consultar a inteligência pública do Mirage agora.",
              );
        failures.set(endpoint, { at: now(), error });
        bound(failures);
        statuses.set("mirage", {
          status: "unavailable",
          lastSuccess: statuses.get("mirage")?.lastSuccess ?? null,
          lastError: error.message,
        });
        if (previous && now() - previous.at <= MAX_STALE_MS)
          return envelope(previous, true, true);
        throw error;
      } finally {
        pending.delete(endpoint);
      }
    });
    pending.set(endpoint, job);
    return job;
  }

  return {
    statuses: () => statuses,
    health: () =>
      request("/api/health", {
        ttl: 60_000,
        transform: normalizeMirageHealth,
        isHealth: true,
      }),
    summary(query = {}) {
      const days = integer(query.days, 1, 1, 7, "Janela em dias");
      return request(`/api/intel/summary?days=${days}`, {
        ttl: 300_000,
        transform: normalizeMirageSummary,
        extra: { windowDays: days },
      });
    },
    recent(query = {}) {
      const days = integer(query.days, 1, 1, 7, "Janela em dias");
      const limit = integer(query.limit, 50, 1, 100, "Limite de eventos");
      let sourceCountry;
      if (query.country !== undefined) {
        sourceCountry = country(query.country);
        if (!sourceCountry)
          throw new IntelligenceError(
            "Informe o país com duas letras, como BR.",
            { status: 400, code: "INVALID_QUERY" },
          );
      }
      const params = new URLSearchParams({
        days: String(days),
        limit: String(limit),
        ...(sourceCountry ? { country: sourceCountry } : {}),
      });
      return request(`/api/intel/recent?${params}`, {
        ttl: 60_000,
        transform: (payload) => normalizeMirageRecent(payload, limit),
        extra: {
          windowDays: days,
          limit,
          country: sourceCountry || null,
          selection:
            "Amostra dos eventos mais recentes; não representa todos os ataques mundiais.",
        },
      });
    },
    countries(query = {}) {
      const days = integer(query.days, 1, 1, 7, "Janela em dias");
      return request(`/api/intel/top/countries?days=${days}&limit=100`, {
        ttl: 300_000,
        transform: normalizeCountries,
        extra: {
          windowDays: days,
          limit: 100,
          selection:
            "Ranking dos 100 países com mais eventos observados pela frota Mirage; não é uma medição de toda a internet.",
        },
      });
    },
  };
}

export function registerGlobalIntelligenceRoutes(app, options = {}) {
  const service = createGlobalIntelligenceService(options);
  for (const name of ["health", "summary", "recent", "countries"]) {
    app.get(`/api/intelligence/${name}`, async (req, res) => {
      try {
        const result = await service[name](req.query);
        // Provider readiness failures are health data, not failures of this local bridge.
        // Keep the original status in meta.upstreamStatus so clients can render the flags.
        res.json(result);
      } catch (error) {
        if (error.retryAfter)
          res.setHeader("Retry-After", String(error.retryAfter));
        res.status(error.status || 502).json({
          error: {
            code: error.code || "UPSTREAM_UNAVAILABLE",
            message:
              error.message || "Fonte Mirage temporariamente indisponível.",
          },
        });
      }
    });
  }
  return service;
}
