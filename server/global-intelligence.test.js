import test from "node:test";
import assert from "node:assert/strict";
import {
  createGlobalIntelligenceService,
  normalizeMirageSummary,
  normalizeMirageRecent,
  normalizeMirageHealth,
  maskMirageNetwork,
  registerGlobalIntelligenceRoutes,
} from "./global-intelligence.js";

const NOW = 1_794_718_800_000;
const response = (value, options) =>
  new Response(JSON.stringify(value), {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
const summary = {
  window_days: 1,
  totals: {
    events: 976268,
    distinct_ips: 7881,
    kev_hits: 182,
    countries: 104,
    honeytokens: 949,
    kev_cves: 7,
  },
  severity_breakdown: [
    { severity: "medium", hits: 529995 },
    { severity: "critical", hits: 1159 },
  ],
  loot: { credential_reuse: 4 },
};
const health = {
  ok: true,
  degraded: false,
  stale: [],
  ts: NOW / 1000,
  data_age_s: 7.8,
  feed: { day: "2026-11-14", age_s: 5098.9 },
  lake_configured: true,
};
const event = {
  event_id: "d-93da4828edc4",
  session_id: "private-session",
  ts: NOW / 1000 - 2,
  event_type: "sslvpn_login_attempt",
  severity: "medium",
  product: "Citrix NetScaler Gateway",
  service: "https",
  kev: false,
  mitre: ["T1110"],
  src_ip_masked: "203.0.113.x",
  src_ip: "203.0.113.19",
  country: "CH",
  sensor_id: "private-sensor",
  iocs: [{ value: "admin:admin123" }],
  request_body: "password=secret",
  lat: 46.8,
  lon: 8.2,
};

test("summary retains measured aggregate counts while excluding loot and unknown fields", () => {
  const data = normalizeMirageSummary(summary);
  assert.equal(data.windowDays, 1);
  assert.equal(data.totals.events, 976268);
  assert.equal(data.totals.distinctIps, 7881);
  assert.deepEqual(data.severityBreakdown[1], {
    severity: "critical",
    hits: 1159,
  });
  assert.equal("loot" in data, false);
  assert.throws(
    () => normalizeMirageSummary({ ...summary, window_days: 365 }),
    /inválido/,
  );
  assert.throws(
    () => normalizeMirageSummary({ ...summary, totals: { events: "100" } }),
    /inválido/,
  );
});

test("recent allowlist masks IPv4 to /16, omits IPv6 and drops payload, sensor and session identifiers", () => {
  const data = normalizeMirageRecent({
    results: [
      event,
      {
        ...event,
        event_id: "v6-example",
        src_ip_masked: "2001:db8::/64",
        country: null,
        lat: null,
        lon: null,
      },
      { ...event, event_id: "raw-only", src_ip_masked: null },
    ],
  });
  assert.equal(data[0].network, "203.0.x.x");
  assert.equal(data[0].locationPrecision, "country-centroid");
  assert.equal(data[0].observedAt, new Date(NOW - 2000).toISOString());
  const serialized = JSON.stringify(data);
  for (const forbidden of [
    "203.0.113.19",
    "203.0.113.x",
    "private-session",
    "private-sensor",
    "admin123",
    "password=",
    "2001:db8",
  ])
    assert.equal(serialized.includes(forbidden), false, forbidden);
  assert.equal("network" in data[1], false);
  assert.equal("lat" in data[1], false);
  assert.equal("network" in data[2], false);
  assert.equal(maskMirageNetwork("45.137.22.33"), "45.137.x.x");
  assert.equal(maskMirageNetwork("999.12.x.x"), null);
});

test("invalid or missing event positions are never replaced with guessed coordinates", () => {
  const data = normalizeMirageRecent({
    results: [
      { ...event, lat: 91 },
      { ...event, event_id: "empty", lat: null, lon: null },
      { ...event, event_id: "bad-time", ts: null },
    ],
  });
  assert.equal(data.length, 2);
  assert.ok(
    data.every((row) => !("lat" in row) && !("locationPrecision" in row)),
  );
});

test("queries are bounded before network access and upstream requests stay anonymous on fixed hosts", async () => {
  const requests = [];
  const service = createGlobalIntelligenceService({
    now: () => NOW,
    fetchImpl: async (url, options) => {
      requests.push({ url, options });
      return response(url.includes("/recent") ? { results: [event] } : summary);
    },
  });
  for (const query of [
    { days: "0" },
    { days: "8" },
    { days: ["1", "2"] },
    { days: "1;DROP" },
  ])
    assert.throws(
      () => service.summary(query),
      (error) => error.status === 400,
    );
  for (const query of [
    { limit: "101" },
    { country: "BR/../../secret" },
    { country: ["BR", "US"] },
  ])
    assert.throws(
      () => service.recent(query),
      (error) => error.status === 400,
    );
  assert.equal(requests.length, 0);
  await service.recent({ country: "br", limit: "100", days: "7" });
  assert.equal(
    requests[0].url,
    "https://mirage.offseq.com/api/intel/recent?days=7&limit=100&country=BR",
  );
  assert.equal(requests[0].options.credentials, "omit");
  assert.equal(requests[0].options.headers.Cookie, undefined);
  assert.equal(requests[0].options.headers.Authorization, undefined);
});

test("concurrent summary requests share a fetch and respect five-minute cache", async () => {
  let calls = 0;
  let timestamp = NOW;
  const service = createGlobalIntelligenceService({
    now: () => timestamp,
    fetchImpl: async () => {
      calls++;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return response(summary);
    },
  });
  const [first, second] = await Promise.all([
    service.summary(),
    service.summary(),
  ]);
  assert.equal(calls, 1);
  assert.equal(first.meta.cached, false);
  assert.equal(second.meta.cached, true);
  assert.equal(first.meta.sourceUpdatedAt, null);
  assert.equal(first.meta.license, "CC BY 4.0");
  timestamp += 299_000;
  await service.summary();
  assert.equal(calls, 1);
  timestamp += 2000;
  await service.summary();
  assert.equal(calls, 2);
});

test("upstream health 503 remains inspectable and marks subsequent records as degraded", async () => {
  const badHealth = {
    ...health,
    ok: false,
    degraded: true,
    stale: ["pipeline"],
    data_age_s: 1800,
  };
  const service = createGlobalIntelligenceService({
    now: () => NOW,
    fetchImpl: async (url) =>
      url.endsWith("/health")
        ? response(badHealth, { status: 503 })
        : response({ results: [event] }),
  });
  const result = await service.health();
  assert.equal(result.data.ok, false);
  assert.equal(result.meta.upstreamStatus, 503);
  assert.equal(result.meta.sourceDegraded, true);
  assert.equal(result.meta.sourceStale, true);
  assert.equal(result.meta.stale, true);
  assert.equal(result.data.dataAgeSeconds, 1800);
  assert.deepEqual(result.data.stale, ["pipeline"]);
  const recent = await service.recent();
  assert.equal(recent.meta.sourceHealth, "unavailable");
  assert.equal(recent.meta.sourceUpdatedAt, new Date(NOW - 2000).toISOString());
  assert.equal("lake_configured" in result.data, false);
  assert.throws(() => normalizeMirageHealth({ ok: true }), /inválido/);
});

test("local health returns readable HTTP 200 data while retaining provider 503 status and flags", async () => {
  const routes = new Map();
  registerGlobalIntelligenceRoutes(
    { get: (path, handler) => routes.set(path, handler) },
    {
      now: () => NOW,
      fetchImpl: async () =>
        response(
          { ...health, ok: false, degraded: true, stale: ["pipeline"] },
          { status: 503 },
        ),
    },
  );
  let status = 200;
  let body;
  const res = {
    status(value) {
      status = value;
      return this;
    },
    json(value) {
      body = value;
      return this;
    },
    setHeader() {},
  };
  await routes.get("/api/intelligence/health")({ query: {} }, res);
  assert.equal(status, 200);
  assert.equal(body.data.ok, false);
  assert.equal(body.meta.upstreamStatus, 503);
  assert.equal(body.meta.sourceHealth, "unavailable");
});

test("honors provider 429 Retry-After across endpoints instead of hammering another route", async () => {
  let calls = 0;
  let timestamp = NOW;
  const service = createGlobalIntelligenceService({
    now: () => timestamp,
    fetchImpl: async () => {
      calls++;
      return response(
        { error: "rate limited" },
        { status: 429, headers: { "Retry-After": "120" } },
      );
    },
  });
  await assert.rejects(
    service.summary(),
    (error) => error.status === 429 && error.retryAfter === 120,
  );
  timestamp += 31_000;
  await assert.rejects(
    service.recent(),
    (error) => error.status === 429 && error.retryAfter === 89,
  );
  assert.equal(calls, 1);
});

test("fallback preserves actual retrieval timestamp and expires after fifteen minutes", async () => {
  let calls = 0;
  let timestamp = NOW;
  const service = createGlobalIntelligenceService({
    now: () => timestamp,
    fetchImpl: async () => {
      if (++calls > 1) throw new Error("offline");
      return response(summary);
    },
  });
  const first = await service.summary();
  timestamp += 301_000;
  const stale = await service.summary();
  assert.equal(stale.meta.stale, true);
  assert.equal(stale.meta.cached, true);
  assert.equal(stale.meta.fetchedAt, first.meta.fetchedAt);
  assert.match(stale.meta.warning, /última consulta/);
  await service.summary();
  assert.equal(calls, 2);
  timestamp += 600_001;
  await assert.rejects(service.summary(), /Não foi possível/);
});

test("countries use provider top-country aggregate, never totals derived from recent samples", async () => {
  let requested;
  const service = createGlobalIntelligenceService({
    now: () => NOW,
    fetchImpl: async (url) => {
      requested = url;
      return response({
        dimension: "countries",
        results: [
          { key: "BR", hits: 1240 },
          { key: "US", hits: 800 },
        ],
      });
    },
  });
  const result = await service.countries();
  assert.equal(
    requested,
    "https://mirage.offseq.com/api/intel/top/countries?days=1&limit=100",
  );
  assert.deepEqual(result.data, [
    { country: "BR", hits: 1240 },
    { country: "US", hits: 800 },
  ]);
  assert.match(result.meta.selection, /100 países/);
});
