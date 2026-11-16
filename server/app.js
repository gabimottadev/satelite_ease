import express from "express";
import { z } from "zod";
import { createDataService } from "./data-service.js";
import { SOURCES } from "./sources.js";
import { registerInfrastructureRoutes } from "./infrastructure.js";
import { registerSatelliteRoutes } from "./satellites.js";
import { registerAirspaceRoutes } from "./airspace.js";
import { registerMobilityRoutes } from "./mobility.js";
import { registerGlobalIntelligenceRoutes } from "./global-intelligence.js";
import { registerBrazilCameraRoutes } from "./brazil-cameras.js";

const numericCoordinate = (minimum, maximum) =>
  z
    .string()
    .trim()
    .min(1)
    .max(24)
    .regex(/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/)
    .transform(Number)
    .pipe(z.number().finite().min(minimum).max(maximum));
const coordinateQuery = z.object({
  lat: numericCoordinate(-90, 90),
  lon: numericCoordinate(-180, 180),
});
const searchQuery = z.object({ q: z.string().trim().min(2).max(100) });

export function createApp({
  upstreamFetch = globalThis.fetch,
  now = Date.now,
  dataService = createDataService({ upstreamFetch, now }),
  rateLimit = 180,
} = {}) {
  const app = express();
  const requestCounts = new Map();
  app.disable("x-powered-by");
  app.set("query parser", "simple");
  app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("X-Frame-Options", "SAMEORIGIN");
    next();
  });
  app.use("/api", (req, res, next) => {
    res.setHeader("Cache-Control", "no-store");
    const key = req.ip;
    const timestamp = now();
    let entry = requestCounts.get(key);
    if (!entry || timestamp - entry.start >= 60_000) {
      entry = { start: timestamp, count: 0 };
      requestCounts.set(key, entry);
    }
    entry.count += 1;
    if (requestCounts.size > 1000) {
      for (const [ip, record] of requestCounts)
        if (timestamp - record.start >= 60_000 || requestCounts.size > 1000)
          requestCounts.delete(ip);
    }
    if (entry.count > rateLimit) {
      res.setHeader(
        "Retry-After",
        String(
          Math.max(1, Math.ceil((60_000 - timestamp + entry.start) / 1000)),
        ),
      );
      return res.status(429).json({
        error: {
          code: "RATE_LIMIT",
          message: "Muitas consultas. Aguarde um minuto e tente novamente.",
        },
      });
    }
    next();
  });
  const route = (handler) => async (req, res, next) => {
    try {
      res.json(await handler(req));
    } catch (error) {
      next(error);
    }
  };
  const parse = (schema, query) => {
    const result = schema.safeParse(query);
    if (!result.success) {
      const error = new Error(
        schema === coordinateQuery
          ? "Informe lat entre -90 e 90 e lon entre -180 e 180."
          : "Digite uma cidade com 2 a 100 caracteres.",
      );
      error.status = 400;
      error.code = "INVALID_QUERY";
      throw error;
    }
    return result.data;
  };
  app.get("/api/health", (req, res) =>
    res.json({
      data: {
        status: "ok",
        service: "SateliteEase",
        version: "1.0.0",
        uptime: Math.floor(process.uptime()),
      },
      meta: {
        fetchedAt: new Date(now()).toISOString(),
        source: "SateliteEase",
        sourceUrl: "/api/health",
        cached: false,
        stale: false,
      },
    }),
  );
  app.get("/api/sources", (req, res) =>
    res.json({
      data: SOURCES.map((source) => ({
        ...source,
        ...(dataService.statuses().get(source.id) ??
          infrastructureService.statuses().get(source.id) ??
          satelliteService.statuses().get(source.id) ??
          airspaceService.statuses().get(source.id) ??
          mobilityService.statuses().get(source.id) ??
          globalIntelligenceService.statuses().get(source.id) ??
          brazilCameraService.statuses().get(source.id) ?? {
            status: "idle",
            lastSuccess: null,
            lastError: null,
          }),
      })),
      meta: {
        fetchedAt: new Date(now()).toISOString(),
        source: "SateliteEase",
        sourceUrl: "/api/sources",
        cached: false,
        stale: false,
      },
    }),
  );
  app.get(
    "/api/earthquakes",
    route(() => dataService.earthquakes()),
  );
  app.get(
    "/api/events",
    route(() => dataService.events()),
  );
  app.get(
    "/api/iss",
    route(() => dataService.iss()),
  );
  app.get(
    "/api/weather",
    route((req) => {
      const { lat, lon } = parse(coordinateQuery, req.query);
      return dataService.weather(lat, lon);
    }),
  );
  app.get(
    "/api/air-quality",
    route((req) => {
      const { lat, lon } = parse(coordinateQuery, req.query);
      return dataService.airQuality(lat, lon);
    }),
  );
  app.get(
    "/api/geocode",
    route((req) => {
      const { q } = parse(searchQuery, req.query);
      return dataService.geocode(q);
    }),
  );
  const infrastructureService = registerInfrastructureRoutes(app, {
    fetchImpl: upstreamFetch,
    now,
  });
  const satelliteService = registerSatelliteRoutes(app, {
    fetchImpl: upstreamFetch,
    now,
  });
  const airspaceService = registerAirspaceRoutes(app, {
    fetchImpl: upstreamFetch,
    now,
  });
  const mobilityService = registerMobilityRoutes(app, {
    fetchImpl: upstreamFetch,
    now,
  });
  const globalIntelligenceService = registerGlobalIntelligenceRoutes(app, {
    fetchImpl: upstreamFetch,
    now,
  });
  const brazilCameraService = registerBrazilCameraRoutes(app, { now });
  app.use("/api", (req, res) =>
    res.status(404).json({
      error: { code: "NOT_FOUND", message: "Endpoint não encontrado." },
    }),
  );
  app.use((error, req, res, next) => {
    if (!req.path.startsWith("/api")) return next(error);
    const status = error.status || 502;
    res.status(status).json({
      error: {
        code: error.code || "UPSTREAM_UNAVAILABLE",
        message:
          status === 400
            ? error.message
            : `Fonte indisponível. ${error.message || "Tente novamente em instantes."}`,
      },
    });
  });
  return app;
}
