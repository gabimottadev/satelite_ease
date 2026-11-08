const OVERPASS_ENDPOINTS = [
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass-api.de/api/interpreter",
];
const IBGE_BASE = "https://servicodados.ibge.gov.br/api/v1/localidades";
const STATES = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  ),
);
const CATEGORIES = {
  hospital: "Hospital",
  clinic: "Clínica",
  school: "Escola",
  university: "Universidade",
  fire_station: "Bombeiros",
  police: "Segurança pública",
  library: "Biblioteca",
  townhall: "Prefeitura",
};
const INFRA_TTL = 15 * 60_000;
const IBGE_TTL = 24 * 60 * 60_000;

class ValidationError extends Error {}

function coordinate(value, minimum, maximum, label) {
  if (typeof value !== "string" || value.trim() === "")
    throw new ValidationError(`${label} é obrigatória.`);
  const number = Number(value);
  if (!Number.isFinite(number) || number < minimum || number > maximum) {
    throw new ValidationError(
      `${label} deve estar entre ${minimum} e ${maximum}.`,
    );
  }
  return Number(number.toFixed(5));
}

function normalizeRadius(value) {
  if (value === undefined) return 3500;
  if (typeof value !== "string" || !/^\d+$/.test(value))
    throw new ValidationError("O raio deve ser um número inteiro de metros.");
  const radius = Number(value);
  if (radius < 250 || radius > 10_000)
    throw new ValidationError("O raio deve estar entre 250 e 10000 metros.");
  return radius;
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLon = (lon2 - lon1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizePlaces(payload, lat, lon) {
  if (!payload || !Array.isArray(payload.elements) || payload.remark)
    throw new Error("Resposta incompleta do Overpass.");
  return payload.elements
    .flatMap((element) => {
      const pointLat = element.lat ?? element.center?.lat;
      const pointLon = element.lon ?? element.center?.lon;
      const amenity = element.tags?.amenity;
      if (
        !Number.isFinite(pointLat) ||
        !Number.isFinite(pointLon) ||
        !CATEGORIES[amenity]
      )
        return [];
      if (
        !["node", "way", "relation"].includes(element.type) ||
        !Number.isInteger(element.id)
      )
        return [];
      const category = CATEGORIES[amenity];
      const tags = element.tags ?? {};
      const street = [tags["addr:street"], tags["addr:housenumber"]]
        .filter(Boolean)
        .join(", ");
      return [
        {
          id: `osm-${element.type}-${element.id}`,
          title: tags.name || tags["official_name"] || category,
          lat: pointLat,
          lon: pointLon,
          category,
          subtitle: street || tags.operator || category,
          distance: Number(distanceKm(lat, lon, pointLat, pointLon).toFixed(2)),
          url: `https://www.openstreetmap.org/${element.type}/${element.id}`,
        },
      ];
    })
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 150);
}

/** Public-only fixed upstreams. Dependency injection keeps network tests deterministic. */
export function createInfrastructureService({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  timeoutMs = 14_000,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  const sourceStatus = new Map();

  async function json(url, options = {}) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetchImpl(url, {
        ...options,
        signal: controller.signal,
        headers: {
          Accept: "application/json",
          "User-Agent": "SateliteEase/1.0 (public geospatial dashboard)",
          ...options.headers,
        },
      });
      if (!response.ok)
        throw new Error(`A fonte respondeu HTTP ${response.status}.`);
      return await response.json();
    } finally {
      clearTimeout(timeout);
    }
  }

  async function cached(
    key,
    { ttl, staleTtl, source, sourceUrl, sourceId },
    load,
  ) {
    const previous = cache.get(key);
    if (previous && now() - previous.time < ttl) {
      return {
        data: previous.data,
        meta: { ...previous.meta, cached: true, stale: false },
      };
    }
    const failure = failures.get(key);
    if (failure && now() - failure.time < 30_000) {
      if (previous && now() - previous.time < staleTtl) {
        return {
          data: previous.data,
          meta: {
            ...previous.meta,
            cached: true,
            stale: true,
            warning:
              "A fonte está indisponível. Exibindo a última consulta armazenada.",
          },
        };
      }
      throw failure.error;
    }
    if (pending.has(key)) return pending.get(key);
    const job = (async () => {
      try {
        const result = await load();
        const fetchedAt = new Date(now()).toISOString();
        const meta = {
          source,
          sourceUrl,
          fetchedAt,
          cached: false,
          stale: false,
          refreshSeconds: ttl / 1000,
          ...result.meta,
        };
        // Bound storage for arbitrary coordinate searches.
        if (cache.size >= 250) cache.delete(cache.keys().next().value);
        cache.set(key, { data: result.data, meta, time: now() });
        failures.delete(key);
        sourceStatus.set(sourceId, {
          status: "online",
          lastSuccess: fetchedAt,
          lastError: null,
        });
        return { data: result.data, meta };
      } catch (error) {
        if (failures.size >= 250) failures.delete(failures.keys().next().value);
        failures.set(key, { time: now(), error });
        sourceStatus.set(sourceId, {
          status: "unavailable",
          lastSuccess: sourceStatus.get(sourceId)?.lastSuccess ?? null,
          lastError: "Fonte pública temporariamente indisponível.",
        });
        if (previous && now() - previous.time < staleTtl) {
          return {
            data: previous.data,
            meta: {
              ...previous.meta,
              cached: true,
              stale: true,
              warning:
                "A fonte está indisponível. Exibindo a última consulta armazenada.",
            },
          };
        }
        throw error;
      }
    })();
    pending.set(key, job);
    try {
      return await job;
    } finally {
      pending.delete(key);
    }
  }

  return {
    statuses: () => sourceStatus,
    async infrastructure(query) {
      const lat = coordinate(query.lat, -90, 90, "Latitude");
      const lon = coordinate(query.lon, -180, 180, "Longitude");
      const radius = normalizeRadius(query.radius);
      const key = `infra:${lat}:${lon}:${radius}`;
      return cached(
        key,
        {
          ttl: INFRA_TTL,
          staleTtl: 24 * 60 * 60_000,
          sourceId: "infrastructure",
          source: "OpenStreetMap · Overpass",
          sourceUrl: "https://www.openstreetmap.org/copyright",
        },
        async () => {
          const queryText = `[out:json][timeout:12];nwr(around:${radius},${lat},${lon})["amenity"~"^(hospital|clinic|school|university|fire_station|police|library|townhall)$"];out center 150;`;
          let lastError;
          for (const endpoint of OVERPASS_ENDPOINTS) {
            try {
              const payload = await json(endpoint, {
                method: "POST",
                headers: {
                  "Content-Type": "application/x-www-form-urlencoded",
                },
                body: new URLSearchParams({ data: queryText }).toString(),
              });
              const data = normalizePlaces(payload, lat, lon);
              return {
                data,
                meta: {
                  lat,
                  lon,
                  radius,
                  limit: 150,
                  truncated: payload.elements.length >= 150,
                  selection:
                    "Amostra de até 150 elementos OSM na área; ordenação por distância apenas dentro da amostra. Cobertura comunitária não exaustiva.",
                  attribution: "© OpenStreetMap contributors · ODbL",
                  endpoint,
                },
              };
            } catch (error) {
              lastError = error;
            }
          }
          throw lastError;
        },
      );
    },
    async states() {
      return cached(
        "states",
        {
          ttl: IBGE_TTL,
          staleTtl: 7 * IBGE_TTL,
          sourceId: "ibge",
          source: "IBGE · Localidades",
          sourceUrl: "https://servicodados.ibge.gov.br/api/docs/localidades",
        },
        async () => {
          const payload = await json(`${IBGE_BASE}/estados?orderBy=nome`);
          if (!Array.isArray(payload) || !payload.length)
            throw new Error("Resposta inválida do IBGE.");
          const data = payload.map((item) => ({
            id: item.id,
            code: item.sigla,
            name: item.nome,
            region: item.regiao?.nome ?? "",
          }));
          return { data };
        },
      );
    },
    async municipalities(query) {
      if (
        typeof query.state !== "string" ||
        !STATES.has(query.state.toUpperCase())
      )
        throw new ValidationError("Informe uma sigla de UF válida, como BA.");
      const state = query.state.toUpperCase();
      return cached(
        `cities:${state}`,
        {
          ttl: IBGE_TTL,
          staleTtl: 7 * IBGE_TTL,
          sourceId: "ibge",
          source: "IBGE · Localidades",
          sourceUrl: "https://servicodados.ibge.gov.br/api/docs/localidades",
        },
        async () => {
          const payload = await json(
            `${IBGE_BASE}/estados/${state}/municipios?orderBy=nome`,
          );
          if (!Array.isArray(payload))
            throw new Error("Resposta inválida do IBGE.");
          return {
            data: payload.map((item) => ({
              id: item.id,
              name: item.nome,
              state,
            })),
          };
        },
      );
    },
  };
}

export function registerInfrastructureRoutes(app, options = {}) {
  const service = createInfrastructureService(options);
  const route = (load) => async (req, res) => {
    try {
      res.json(await load(req.query));
    } catch (error) {
      if (error instanceof ValidationError) {
        return res
          .status(400)
          .json({ error: { code: "INVALID_QUERY", message: error.message } });
      }
      res.status(502).json({
        error: {
          code: "UPSTREAM_UNAVAILABLE",
          message:
            "A fonte pública está temporariamente indisponível. Tente novamente em alguns instantes.",
        },
      });
    }
  };
  app.get(
    "/api/infrastructure",
    route((query) => service.infrastructure(query)),
  );
  app.get(
    "/api/brazil/states",
    route(() => service.states()),
  );
  app.get(
    "/api/brazil/municipalities",
    route((query) => service.municipalities(query)),
  );
  return service;
}
