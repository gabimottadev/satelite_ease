import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  createSatelliteService,
  normalizeOrbitalElements,
} from "./satellites.js";

const TIME = Date.UTC(2026, 10, 8, 1);
const ELEMENT = {
  OBJECT_NAME: "TEST ORBIT",
  OBJECT_ID: "2026-001A",
  NORAD_CAT_ID: 100123,
  EPOCH: "2026-11-08T00:00:00.000",
  MEAN_MOTION: 15.49,
  ECCENTRICITY: 0.0005,
  INCLINATION: 51.64,
  RA_OF_ASC_NODE: 113,
  ARG_OF_PERICENTER: 90,
  MEAN_ANOMALY: 170,
  BSTAR: 0.0001,
  MEAN_MOTION_DOT: 0.0001,
  MEAN_MOTION_DDOT: 0,
  ELEMENT_SET_NO: 999,
  REV_AT_EPOCH: 100,
};
const response = (data = [ELEMENT]) => ({
  ok: true,
  status: 200,
  json: async () => data,
});

test("OMM supports six-digit NORAD IDs and rejects impossible or old elements", () => {
  const data = normalizeOrbitalElements(
    [
      ELEMENT,
      { ...ELEMENT, NORAD_CAT_ID: 100124, EPOCH: "2025-01-01T00:00:00" },
      { ...ELEMENT, NORAD_CAT_ID: 100125, ECCENTRICITY: 1.1 },
      { ...ELEMENT, NORAD_CAT_ID: 100126, MEAN_MOTION: null },
      { ...ELEMENT, NORAD_CAT_ID: 100127, EPOCH: "2026-11-10T00:00:00" },
    ],
    TIME,
  );
  assert.equal(data.length, 1);
  assert.equal(data[0].noradId, 100123);
  assert.equal(data[0].epoch, "2026-11-08T00:00:00.000Z");
  assert.ok(data[0].periodMinutes > 90 && data[0].periodMinutes < 95);
});
test("group allowlist rejects arrays and arbitrary paths without upstream access", async () => {
  let calls = 0;
  const service = createSatelliteService({
    now: () => TIME,
    cacheDirectory: null,
    fetchImpl: async () => {
      calls++;
      return response();
    },
  });
  for (const group of ["../../file", "active", ["stations"], "__proto__"])
    await assert.rejects(
      service.satellites({ group }),
      (error) => error.status === 400,
    );
  assert.equal(calls, 0);
});
test("orbital catalogs deduplicate requests and respect two-hour upstream refresh", async () => {
  let time = TIME,
    calls = 0;
  const service = createSatelliteService({
    now: () => time,
    cacheDirectory: null,
    fetchImpl: async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return response();
    },
  });
  const [first, second] = await Promise.all([
    service.satellites(),
    service.satellites(),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(first.data, second.data);
  time += 60 * 60_000;
  const cached = await service.satellites();
  assert.equal(cached.meta.cached, true);
  assert.equal(calls, 1);
  time += 60 * 60_000 + 1;
  await service.satellites();
  assert.equal(calls, 2);
});
test("a successful catalog persists across server restarts without redownloading", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "sateliteease-orbits-"));
  try {
    let calls = 0;
    const first = createSatelliteService({
      now: () => TIME,
      cacheDirectory: directory,
      fetchImpl: async () => {
        calls++;
        return response();
      },
    });
    await first.satellites();
    const second = createSatelliteService({
      now: () => TIME + 300000,
      cacheDirectory: directory,
      fetchImpl: async () => {
        throw new Error("must not redownload");
      },
    });
    const result = await second.satellites();
    assert.equal(calls, 1);
    assert.equal(result.meta.cached, true);
    assert.equal(result.meta.fetchedAt, new Date(TIME).toISOString());
    assert.equal(result.data[0].noradId, 100123);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
test("upstream denial suspends retries for two hours and never invents a catalog", async () => {
  let time = TIME,
    calls = 0;
  const service = createSatelliteService({
    now: () => time,
    cacheDirectory: null,
    fetchImpl: async () => {
      calls++;
      return { ok: false, status: 403 };
    },
  });
  await assert.rejects(service.satellites(), /HTTP 403/);
  time += 60000;
  await assert.rejects(service.satellites(), /HTTP 403/);
  assert.equal(calls, 1);
  assert.equal(service.statuses().get("satellites").status, "unavailable");
});
test("outage fallback keeps original retrieval time and is explicitly stale", async () => {
  let time = TIME,
    calls = 0;
  const service = createSatelliteService({
    now: () => time,
    cacheDirectory: null,
    fetchImpl: async () => {
      calls++;
      if (calls === 1) return response();
      throw new Error("temporary outage");
    },
  });
  const first = await service.satellites();
  time += 2 * 60 * 60_000 + 1;
  const fallback = await service.satellites();
  assert.equal(fallback.meta.stale, true);
  assert.equal(fallback.meta.cached, true);
  assert.equal(fallback.meta.fetchedAt, first.meta.fetchedAt);
  await service.satellites();
  assert.equal(calls, 2);
});
