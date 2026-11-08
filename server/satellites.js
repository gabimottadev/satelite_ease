import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import {
  json2satrec,
  propagate,
  eciToGeodetic,
  gstime,
  degreesLat,
  degreesLong,
} from "satellite.js";

export const SATELLITE_GROUPS = Object.freeze({
  stations: "Estações espaciais",
  weather: "Meteorológicos",
  "gps-ops": "Navegação GPS",
  visual: "Satélites mais visíveis",
});
const TTL = 2 * 60 * 60_000;
const MAX_AGE = 7 * 24 * 60 * 60_000;
const MAX_STALE = 3 * 24 * 60 * 60_000;
const SOURCE_URL =
  "https://celestrak.org/NORAD/documentation/gp-data-formats.php";
const NUMERIC_FIELDS = [
  "MEAN_MOTION",
  "ECCENTRICITY",
  "INCLINATION",
  "RA_OF_ASC_NODE",
  "ARG_OF_PERICENTER",
  "MEAN_ANOMALY",
  "BSTAR",
  "MEAN_MOTION_DOT",
  "MEAN_MOTION_DDOT",
];

function utcEpoch(value) {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT/.test(value)) return NaN;
  return Date.parse(/(?:Z|[+-]\d\d:\d\d)$/.test(value) ? value : `${value}Z`);
}

export function normalizeOrbitalElements(payload, timestamp = Date.now()) {
  if (!Array.isArray(payload))
    throw new Error("O catálogo orbital retornou um formato inválido.");
  const seen = new Set();
  return payload
    .flatMap((record) => {
      const epochTime = utcEpoch(record?.EPOCH);
      const id = Number(record?.NORAD_CAT_ID);
      if (
        !Number.isInteger(id) ||
        id < 1 ||
        id > 999999999 ||
        seen.has(id) ||
        !Number.isFinite(epochTime) ||
        timestamp - epochTime > MAX_AGE ||
        epochTime - timestamp > 24 * 60 * 60_000
      )
        return [];
      const omm = {
        OBJECT_NAME: String(record.OBJECT_NAME || `NORAD ${id}`).slice(0, 100),
        OBJECT_ID: String(record.OBJECT_ID || "").slice(0, 40),
        NORAD_CAT_ID: id,
        EPOCH: new Date(epochTime).toISOString().replace(/Z$/, ""),
        EPHEMERIS_TYPE: 0,
        CLASSIFICATION_TYPE: "U",
        ELEMENT_SET_NO: Number(record.ELEMENT_SET_NO) || 0,
        REV_AT_EPOCH: Number(record.REV_AT_EPOCH) || 0,
      };
      for (const field of NUMERIC_FIELDS) {
        const value = record[field];
        if (
          value === null ||
          value === "" ||
          value === undefined ||
          !Number.isFinite(Number(value))
        )
          return [];
        omm[field] = Number(value);
      }
      if (
        omm.MEAN_MOTION <= 0 ||
        omm.MEAN_MOTION > 20 ||
        omm.ECCENTRICITY < 0 ||
        omm.ECCENTRICITY >= 1 ||
        omm.INCLINATION < 0 ||
        omm.INCLINATION > 180
      )
        return [];
      if (
        ["RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY"].some(
          (field) => omm[field] < 0 || omm[field] > 360,
        )
      )
        return [];
      try {
        const satrec = json2satrec(omm);
        const state = propagate(satrec, new Date(timestamp));
        if (!state?.position || satrec.error) return [];
        const location = eciToGeodetic(
          state.position,
          gstime(new Date(timestamp)),
        );
        if (
          ![location.height, location.latitude, location.longitude].every(
            Number.isFinite,
          ) ||
          location.height < 80 ||
          location.height > 100000
        )
          return [];
        seen.add(id);
        return [
          {
            id: `sat-${id}`,
            noradId: id,
            name: omm.OBJECT_NAME,
            epoch: new Date(epochTime).toISOString(),
            periodMinutes: 1440 / omm.MEAN_MOTION,
            omm,
          },
        ];
      } catch {
        return [];
      }
    })
    .slice(0, 300);
}

export function createSatelliteService({
  fetchImpl = globalThis.fetch,
  now = Date.now,
  cacheDirectory = fileURLToPath(
    new URL("../.cache/satellites", import.meta.url),
  ),
  timeoutMs = 16000,
} = {}) {
  const cache = new Map();
  const pending = new Map();
  const failures = new Map();
  const status = new Map();
  const filename = (group) => path.join(cacheDirectory, `${group}.json`);
  function envelope(entry, group, cached, stale = false) {
    const data = entry.raw ? normalizeOrbitalElements(entry.raw, now()) : [];
    if (!data.length)
      throw new Error(
        "Nenhum elemento orbital recente e válido está disponível.",
      );
    return {
      data,
      meta: {
        source: "CelesTrak · OMM",
        sourceUrl: SOURCE_URL,
        fetchedAt: new Date(entry.at).toISOString(),
        cached,
        stale,
        group,
        groupName: SATELLITE_GROUPS[group],
        refreshSeconds: TTL / 1000,
        limit: 300,
        truncated: entry.raw.length > 300,
        positionMethod: "SGP4 · calculada a partir dos elementos orbitais",
        ...(stale
          ? {
              warning:
                "Catálogo em cache; confira a época dos elementos orbitais.",
            }
          : {}),
      },
    };
  }
  async function disk(group) {
    if (!cacheDirectory) return null;
    try {
      const stored = JSON.parse(await readFile(filename(group), "utf8"));
      if (
        !Number.isFinite(stored.at) ||
        stored.at > now() + 60000 ||
        now() - stored.at > MAX_STALE ||
        !normalizeOrbitalElements(stored.raw, now()).length
      )
        return null;
      return stored;
    } catch {
      return null;
    }
  }
  async function save(group, entry) {
    if (!cacheDirectory) return;
    try {
      await mkdir(cacheDirectory, { recursive: true });
      const target = filename(group);
      const temporary = `${target}.${process.pid}.tmp`;
      await writeFile(temporary, JSON.stringify(entry), { mode: 0o600 });
      await rename(temporary, target);
    } catch {
      /* Memory cache remains available if disk is read-only. */
    }
  }
  async function satellites(query = {}) {
    const group = query.group ?? "stations";
    if (typeof group !== "string" || !Object.hasOwn(SATELLITE_GROUPS, group)) {
      const error = new Error("Escolha um grupo orbital válido.");
      error.status = 400;
      throw error;
    }
    if (pending.has(group)) return pending.get(group);
    const job = (async () => {
      let previous = cache.get(group);
      if (!previous) {
        previous = await disk(group);
        if (previous) cache.set(group, previous);
      }
      if (previous && now() - previous.at < TTL) {
        status.set("satellites", {
          status: "online",
          lastSuccess: new Date(previous.at).toISOString(),
          lastError: null,
        });
        return envelope(previous, group, true);
      }
      const failure = failures.get(group);
      if (failure && now() < failure.retryAt) {
        if (previous && now() - previous.at < MAX_STALE)
          return envelope(previous, group, true, true);
        const error = new Error(failure.message);
        error.status = 502;
        throw error;
      }
      try {
        const url = `https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=JSON`;
        const response = await fetchImpl(url, {
          signal: AbortSignal.timeout(timeoutMs),
          headers: {
            Accept: "application/json",
            "User-Agent": "SateliteEase/2.0 (public orbital dashboard)",
          },
        });
        if (!response.ok) {
          const error = new Error(
            `CelesTrak respondeu HTTP ${response.status}. Novas tentativas serão suspensas para respeitar o provedor.`,
          );
          error.upstreamStatus = response.status;
          throw error;
        }
        const raw = await response.json();
        if (!normalizeOrbitalElements(raw, now()).length)
          throw new Error(
            "CelesTrak não retornou elementos orbitais recentes e válidos.",
          );
        const entry = { raw, at: now() };
        cache.set(group, entry);
        failures.delete(group);
        await save(group, entry);
        status.set("satellites", {
          status: "online",
          lastSuccess: new Date(entry.at).toISOString(),
          lastError: null,
        });
        return envelope(entry, group, false);
      } catch (error) {
        const message =
          error?.name === "TimeoutError"
            ? "O catálogo CelesTrak demorou para responder."
            : error.message || "Catálogo orbital indisponível.";
        failures.set(group, { retryAt: now() + TTL, message });
        status.set("satellites", {
          status: "unavailable",
          lastSuccess: previous ? new Date(previous.at).toISOString() : null,
          lastError: message,
        });
        if (previous && now() - previous.at < MAX_STALE)
          return envelope(previous, group, true, true);
        const unavailable = new Error(message);
        unavailable.status = 502;
        throw unavailable;
      }
    })();
    pending.set(group, job);
    try {
      return await job;
    } finally {
      pending.delete(group);
    }
  }
  return { satellites, statuses: () => status };
}

export function registerSatelliteRoutes(app, options = {}) {
  const service = createSatelliteService(options);
  app.get("/api/satellites", async (req, res) => {
    try {
      res.json(await service.satellites(req.query));
    } catch (error) {
      res
        .status(error.status || 502)
        .json({
          error: {
            code:
              error.status === 400
                ? "INVALID_QUERY"
                : "ORBITAL_SOURCE_UNAVAILABLE",
            message: error.message,
          },
        });
    }
  });
  return service;
}
