import test from "node:test";
import assert from "node:assert/strict";
import {
  createDataService,
  normalizeEvents,
  normalizeEarthquakes,
  normalizeIss,
  safeUrl,
} from "./data-service.js";

const quake = {
  features: [
    {
      id: "test-1",
      properties: {
        place: "Região de teste",
        mag: 3.6,
        time: 1700000000000,
        url: "https://earthquake.usgs.gov/earthquakes/eventpage/test-1",
        tsunami: 0,
      },
      geometry: { coordinates: [-38.5, -12.97, 5.2] },
    },
  ],
};
const respond = (data) =>
  new Response(JSON.stringify(data), {
    headers: { "Content-Type": "application/json" },
  });

test("normalizes USGS coordinates, UTC time, missing magnitudes, and rejects invalid points", () => {
  const data = normalizeEarthquakes({
    features: [
      ...quake.features,
      {
        id: "bad",
        geometry: { coordinates: [NaN, 100] },
        properties: { time: 1700000000000 },
      },
      {
        ...quake.features[0],
        id: "missing-mag",
        properties: { ...quake.features[0].properties, mag: null },
      },
    ],
  });
  assert.equal(data.length, 2);
  assert.equal(data[0].lat, -12.97);
  assert.equal(data[0].lon, -38.5);
  assert.equal(data[0].depth, 5.2);
  assert.equal(data[0].time, "2023-11-14T22:13:20.000Z");
  assert.equal(data[1].magnitude, null);
});

test("uses latest EONET point instead of assuming upstream geometry order", () => {
  const data = normalizeEvents({
    events: [
      {
        id: "EONET_1",
        title: "Evento",
        categories: [{ title: "Wildfires" }],
        geometry: [
          {
            type: "Point",
            date: "2024-01-03T12:00:00Z",
            coordinates: [20, 10],
          },
          { type: "Point", date: "2024-01-01T12:00:00Z", coordinates: [0, 0] },
        ],
        sources: [{ url: "javascript:alert(1)" }],
      },
    ],
  });
  assert.equal(data[0].lat, 10);
  assert.equal(data[0].date, "2024-01-03T12:00:00.000Z");
  assert.ok(data[0].url.startsWith("https://eonet.gsfc.nasa.gov/"));
});

test("ISS invalid data fails instead of returning a plausible position", () => {
  assert.throws(
    () => normalizeIss({ latitude: 91, longitude: 20, timestamp: 1700000000 }),
    /inválida/,
  );
  assert.equal(safeUrl("data:text/html,bad", "/fallback"), "/fallback");
});

test("deduplicates requests and returns cached snapshots without upstream calls", async () => {
  let calls = 0;
  const service = createDataService({
    upstreamFetch: async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 10));
      return respond(quake);
    },
  });
  const [first, second] = await Promise.all([
    service.earthquakes(),
    service.earthquakes(),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.meta.cached, false);
  assert.equal(second.meta.cached, true);
  const cached = await service.earthquakes();
  assert.equal(calls, 1);
  assert.equal(cached.meta.stale, false);
  assert.equal(cached.meta.cached, true);
  assert.deepEqual(cached.data, first.data);
});

test("marks stale data and enforces retry cooldown when the upstream fails", async () => {
  let timestamp = 1700000000000;
  let calls = 0;
  const service = createDataService({
    now: () => timestamp,
    upstreamFetch: async () => {
      calls++;
      if (calls > 1) throw new Error("offline");
      return respond(quake);
    },
  });
  const first = await service.earthquakes();
  timestamp += 61_000;
  const stale = await service.earthquakes();
  assert.equal(stale.meta.stale, true);
  assert.equal(stale.meta.fetchedAt, first.meta.fetchedAt);
  assert.match(stale.meta.warning, /última consulta/);
  await service.earthquakes();
  assert.equal(calls, 2);
  timestamp += 3_600_001;
  await assert.rejects(service.earthquakes(), /Não foi possível/);
});

test("does not cache malformed upstream data as a successful response", async () => {
  const service = createDataService({
    upstreamFetch: async () => respond({ problem: "not a feed" }),
  });
  await assert.rejects(service.earthquakes(), /inválida/);
  assert.equal(service.statuses().get("earthquakes").status, "unavailable");
});

test("weather rounds coordinates for bounded cache keys and sends documented fields", async () => {
  let requested;
  const service = createDataService({
    upstreamFetch: async (url) => {
      requested = new URL(url);
      return respond({
        current: {
          temperature_2m: 25,
          relative_humidity_2m: 80,
          apparent_temperature: 28,
          precipitation: 0,
          weather_code: 0,
          wind_speed_10m: 12,
        },
        hourly: { time: [], temperature_2m: [] },
        daily: { time: [], temperature_2m_max: [], temperature_2m_min: [] },
      });
    },
  });
  await service.weather(-12.9717123, -38.5011234);
  assert.equal(requested.searchParams.get("latitude"), "-12.972");
  assert.equal(requested.searchParams.get("longitude"), "-38.501");
  assert.equal(requested.searchParams.get("forecast_days"), "7");
  assert.ok(requested.searchParams.get("current").includes("temperature_2m"));
});

test("rejects incomplete weather series while preserving valid nullable observations", async () => {
  const current = {
    temperature_2m: null,
    relative_humidity_2m: 80,
    apparent_temperature: null,
    precipitation: 0,
    weather_code: 0,
    wind_speed_10m: 12,
  };
  const hourly = { time: ["2026-11-08T00:00"], temperature_2m: [null] };
  const incomplete = createDataService({
    upstreamFetch: async () =>
      respond({ current, hourly, daily: { time: ["2026-11-08"] } }),
  });
  await assert.rejects(incomplete.weather(0, 0), /inválida/);
  const valid = createDataService({
    upstreamFetch: async () =>
      respond({
        current,
        hourly,
        daily: {
          time: ["2026-11-08"],
          temperature_2m_max: [null],
          temperature_2m_min: [20],
        },
      }),
  });
  assert.equal((await valid.weather(0, 0)).data.current.temperature_2m, null);
});

test("an old ISS source timestamp cannot be advertised as a fresh position", async () => {
  const now = 1700000000000;
  const service = createDataService({
    now: () => now,
    upstreamFetch: async () =>
      respond({
        latitude: -12,
        longitude: -38,
        timestamp: (now - 180_000) / 1000,
      }),
  });
  await assert.rejects(service.iss(), /desatualizada/);
  assert.equal(service.statuses().get("iss").status, "unavailable");
});
