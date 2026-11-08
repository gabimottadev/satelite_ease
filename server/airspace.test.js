import test from "node:test";
import assert from "node:assert/strict";
import { createAirspaceService, normalizeAircraft } from "./airspace.js";

const NOW = 1_794_109_680_000;
const CENTER = { lat: -12.9714, lon: -38.5014, radius: 150 };
const point = (overrides) => ({
  hex: "abc123",
  flight: "GLO1234 ",
  lat: -12.97,
  lon: -38.5,
  alt_baro: 10000,
  gs: 200,
  track: 90,
  baro_rate: -1000,
  seen_pos: 2,
  r: "PR-ABC",
  t: "B738",
  ...overrides,
});
const payload = (ac = [point()], timestamp = NOW) => ({
  now: timestamp,
  ac,
  total: ac.length,
  msg: "No error",
});
const response = (body) =>
  new Response(JSON.stringify(body), {
    headers: { "Content-Type": "application/json" },
  });
const query = { lat: String(CENTER.lat), lon: String(CENTER.lon) };

test("normalizes actual ADS-B units, observation time, and ground state without invented fields", () => {
  const result = normalizeAircraft(
    payload([
      point(),
      point({
        hex: "abc124",
        alt_baro: "ground",
        gs: null,
        track: null,
        flight: "",
        r: null,
        t: null,
        baro_rate: null,
      }),
      point({ hex: "abc125", alt_baro: null, alt_geom: 11000 }),
      point({ hex: "abc126", alt_baro: null, alt_geom: null }),
      point({ hex: "abc127", alt_baro: -100 }),
    ]),
    CENTER,
    NOW,
  );
  const aircraft = result.data.find((item) => item.id === "adsb-abc123");
  assert.equal(aircraft.callsign, "GLO1234");
  assert.ok(Math.abs(aircraft.altitude - 3.048) < 1e-10);
  assert.equal(aircraft.altitudeReference, "barometric");
  assert.ok(Math.abs(aircraft.speed - 370.4) < 1e-10);
  assert.ok(Math.abs(aircraft.verticalRate + 304.8) < 1e-10);
  assert.equal(aircraft.observedAt, new Date(NOW - 2000).toISOString());
  assert.equal(aircraft.registration, "PR-ABC");
  const ground = result.data.find((item) => item.id === "adsb-abc124");
  assert.equal(ground.onGround, true);
  assert.equal(ground.altitude, 0);
  assert.equal(ground.altitudeReference, "ground");
  assert.equal(ground.speed, null);
  assert.equal(ground.heading, null);
  assert.equal(ground.callsign, "ABC124");
  assert.equal("registration" in ground, false);
  const geometric = result.data.find((item) => item.id === "adsb-abc125");
  assert.equal(geometric.altitudeReference, "geometric");
  assert.ok(Math.abs(geometric.altitude - 3.3528) < 1e-10);
  const unknown = result.data.find((item) => item.id === "adsb-abc126");
  assert.equal(unknown.altitudeReference, "unknown");
  assert.equal(unknown.altitude, null);
  const belowReference = result.data.find((item) => item.id === "adsb-abc127");
  assert.equal(belowReference.altitudeReference, "barometric");
  assert.ok(belowReference.altitude < 0);
});

test("rejects stale snapshots and removes stale, approximate, invalid and out-of-area positions", () => {
  assert.throws(
    () => normalizeAircraft(payload([], NOW - 121_000), CENTER, NOW),
    /desatualizados/,
  );
  assert.throws(() => normalizeAircraft({ ac: [] }, CENTER, NOW), /inválida/);
  const result = normalizeAircraft(
    payload([
      point(),
      point({ hex: "abc124", seen_pos: 121 }),
      point({ hex: "abc125", seen_pos: null, seen: 0 }),
      point({ hex: "abc126", lat: 0, lon: 0 }),
      point({
        hex: "abc127",
        lat: null,
        lastPosition: { lat: -12.97, lon: -38.5 },
        rr_lat: -12.97,
      }),
      point({ hex: "unsafe/id" }),
    ]),
    CENTER,
    NOW,
  );
  assert.equal(result.data.length, 1);
});

test("validates inputs before network and uses documented integer nautical-mile radius", async () => {
  let url;
  let calls = 0;
  const service = createAirspaceService({
    now: () => NOW,
    fetchImpl: async (endpoint) => {
      calls++;
      url = endpoint;
      return response(payload());
    },
  });
  for (const invalid of [
    {},
    { lat: "", lon: "0" },
    { lat: "91", lon: "0" },
    { lat: "0", lon: "-181" },
    { lat: ["1", "2"], lon: "0" },
    { ...query, radius: "251" },
    { ...query, radius: "0" },
    { ...query, radius: "1;DROP" },
  ]) {
    await assert.rejects(
      service.aircraft(invalid),
      (error) => error.status === 400 && error.code === "INVALID_QUERY",
    );
  }
  assert.equal(calls, 0);
  const result = await service.aircraft(query);
  assert.equal(url, "https://api.adsb.lol/v2/point/-12.9714/-38.5014/81");
  assert.equal(result.meta.radius, 150);
  assert.equal(result.meta.radiusNm, 81);
  assert.equal(result.meta.stale, false);
  await service.aircraft({ ...query, radius: "250" });
  assert.ok(url.endsWith("/135"));
});

test("deduplicates simultaneous requests and expires individual observations even in fresh cache", async () => {
  let timestamp = NOW;
  let calls = 0;
  const service = createAirspaceService({
    now: () => timestamp,
    fetchImpl: async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return response(payload([point({ seen_pos: 118 })]));
    },
  });
  const results = await Promise.all([
    service.aircraft(query),
    service.aircraft(query),
  ]);
  assert.equal(calls, 1);
  assert.equal(results[0].data.length, 1);
  assert.equal(results[1].meta.cached, true);
  timestamp += 3000;
  const cached = await service.aircraft(query);
  assert.equal(cached.data.length, 0);
  assert.equal(cached.meta.expiredRecords, 1);
  assert.equal(calls, 1);
});

test("marks bounded stale fallback, keeps original fetch time, and observes failure cooldown", async () => {
  let timestamp = NOW;
  let calls = 0;
  const service = createAirspaceService({
    now: () => timestamp,
    fetchImpl: async () => {
      calls++;
      if (calls > 1) throw new Error("offline");
      return response(payload());
    },
  });
  const first = await service.aircraft(query);
  timestamp += 16_000;
  const stale = await service.aircraft(query);
  assert.equal(stale.meta.stale, true);
  assert.equal(stale.meta.fetchedAt, first.meta.fetchedAt);
  assert.match(stale.meta.warning, /120 segundos/);
  await service.aircraft(query);
  assert.equal(calls, 2);
  timestamp += 30_001;
  await assert.rejects(service.aircraft(query), /indisponível/);
  assert.equal(service.statuses().get("aircraft").status, "unavailable");
});

test("caps the nearest valid records and distinguishes empty coverage from provider errors", async () => {
  const ac = Array.from({ length: 300 }, (_, index) =>
    point({
      hex: index.toString(16).padStart(6, "0"),
      lat: CENTER.lat + index * 0.0001,
      lon: CENTER.lon,
    }),
  );
  const result = normalizeAircraft(payload(ac), CENTER, NOW);
  assert.equal(result.data.length, 250);
  assert.equal(result.truncated, true);
  assert.equal(result.data[0].id, "adsb-000000");
  const empty = createAirspaceService({
    now: () => NOW,
    fetchImpl: async () => response(payload([])),
  });
  const envelope = await empty.aircraft(query);
  assert.deepEqual(envelope.data, []);
  assert.equal(envelope.meta.stale, false);
  assert.equal(empty.statuses().get("aircraft").status, "online");
  assert.match(envelope.meta.coverage, /não significa ausência/);
});
