import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createMobilityService,
  normalizeCameras,
  normalizeLondonDisruptions,
  normalizeTraffic,
  parseTrafficTimestamp,
  trustedCameraMedia,
} from "./mobility.js";

const NOW = Date.parse("2026-11-08T15:00:00Z");
const camera = {
  id: "JamCams_00001.00123",
  commonName: "A4 / Hammersmith",
  lat: 51.49,
  lon: -0.22,
  additionalProperties: [
    {
      key: "imageUrl",
      value:
        "http://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.00123.jpg",
    },
    {
      key: "videoUrl",
      value:
        "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.00123.mp4",
    },
  ],
};
const traffic = {
  id: "1",
  link_id: "123",
  link_name: "FDR DRIVE",
  speed: "30",
  travel_time: "120",
  data_as_of: "2026-11-08T09:55:00.000",
  link_points: "40.71,-73.98 40.72,-73.97 40.73,-73.96",
};
const response = (data) => ({ ok: true, json: async () => data });

test("camera media only accepts the public TfL bucket and upgrades its legacy HTTP URLs", () => {
  assert.equal(
    trustedCameraMedia(camera.additionalProperties[0].value, "image"),
    "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/00001.00123.jpg",
  );
  for (const url of [
    "https://private.example/camera.jpg",
    "https://s3-eu-west-1.amazonaws.com/private-bucket/camera.jpg",
    "https://s3-eu-west-1.amazonaws.com.evil.example/jamcams.tfl.gov.uk/x.jpg",
    "https://user:secret@s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/x.jpg",
    "https://s3-eu-west-1.amazonaws.com:8080/jamcams.tfl.gov.uk/x.jpg",
    "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/../private/x.jpg",
    "javascript:alert(1)",
  ])
    assert.equal(trustedCameraMedia(url, "image"), undefined);
  assert.equal(
    trustedCameraMedia(camera.additionalProperties[1].value, "image"),
    undefined,
  );
});

test("camera catalog drops untrusted media, invalid coordinates, and duplicates without inventing capture times", () => {
  const data = normalizeCameras([
    camera,
    camera,
    { ...camera, id: "invalid", lat: null },
    {
      ...camera,
      id: "private",
      additionalProperties: [
        { key: "imageUrl", value: "https://private.example/x.jpg" },
      ],
    },
  ]);
  assert.equal(data.length, 1);
  assert.equal(data[0].kind, "video");
  assert.equal(data[0].imageUrl.startsWith("https://"), true);
  assert.equal(data[0].updatedAt, undefined);
});

test("NYC floating timestamps follow New York DST independently of the host timezone", () => {
  assert.equal(
    parseTrafficTimestamp("2026-11-08T09:55:00.000", NOW),
    Date.parse("2026-11-08T14:55:00Z"),
  );
  assert.equal(
    parseTrafficTimestamp(
      "2026-07-08T09:55:00.000",
      Date.parse("2026-07-08T15:00Z"),
    ),
    Date.parse("2026-07-08T13:55:00Z"),
  );
  assert.equal(
    parseTrafficTimestamp("2026-11-08T14:55:00Z", NOW),
    Date.parse("2026-11-08T14:55:00Z"),
  );
  assert.equal(parseTrafficTimestamp("2026-03-08T02:30:00", NOW), null);
  assert.equal(parseTrafficTimestamp("not-a-time", NOW), null);
});

test("traffic preserves unverified source units, GeoJSON coordinate order, and removes expired or future readings", () => {
  const result = normalizeTraffic(
    [
      traffic,
      { ...traffic, link_id: "old", data_as_of: "2026-11-08T09:00:00" },
      { ...traffic, link_id: "future", data_as_of: "2026-11-08T11:00:00" },
      { ...traffic, link_id: "bad-geometry", link_points: "not coordinates" },
    ],
    NOW,
  );
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].speedKmh, null);
  assert.equal(result.data[0].sourceSpeed, 30);
  assert.equal(result.data[0].sourceSpeedUnit, "unknown");
  assert.equal(result.data[0].travelTimeSeconds, null);
  assert.equal(result.data[0].sourceTravelTime, 120);
  assert.deepEqual(result.data[0].path, [
    [-73.98, 40.71],
    [-73.97, 40.72],
    [-73.96, 40.73],
  ]);
  assert.equal(result.data[0].lat, 40.72);
  assert.equal(result.data[0].lon, -73.97);
  assert.equal(result.meta.discardedStale, 2);
  assert.equal(result.meta.discardedInvalid, 1);
});

test("missing speed and travel-time readings remain null instead of becoming zero", () => {
  const result = normalizeTraffic(
    [{ ...traffic, speed: "", travel_time: null }],
    NOW,
  );
  assert.equal(result.data[0].speedKmh, null);
  assert.equal(result.data[0].travelTimeSeconds, null);
  assert.throws(() => normalizeTraffic({ error: "bad upstream" }, NOW));
});

test("regional query allowlist blocks unsupported regions before any upstream request", async () => {
  let calls = 0;
  const service = createMobilityService({
    fetchImpl: async () => {
      calls++;
      return response([]);
    },
  });
  await assert.rejects(service.cameras({ region: "salvador" }));
  await assert.rejects(service.cameras({ region: ["london"] }));
  await assert.rejects(service.traffic({ region: "https://evil.example" }));
  assert.equal(calls, 0);
});

test("camera requests are single-flight and cached with fixed source URLs and explicit coverage", async () => {
  let calls = 0;
  const service = createMobilityService({
    now: () => NOW,
    fetchImpl: async (url) => {
      calls++;
      assert.equal(url, "https://api.tfl.gov.uk/Place/Type/JamCam");
      await new Promise((resolve) => setTimeout(resolve, 5));
      return response([camera]);
    },
  });
  const [a, b] = await Promise.all([service.cameras(), service.cameras()]);
  assert.equal(calls, 1);
  assert.deepEqual(a, b);
  assert.match(a.meta.coverage, /Londres/);
  assert.equal((await service.cameras()).meta.cached, true);
  assert.equal(service.statuses().get("cameras").status, "online");
});

test("traffic fallback preserves provenance but never returns observations older than thirty minutes", async () => {
  let time = NOW,
    failed = false,
    calls = 0;
  const service = createMobilityService({
    now: () => time,
    fetchImpl: async (url) => {
      calls++;
      assert.equal(new URL(url).hostname, "data.cityofnewyork.us");
      if (failed) throw new Error("offline");
      return response([traffic]);
    },
  });
  const first = await service.traffic();
  time += 61_000;
  failed = true;
  const fallback = await service.traffic();
  assert.equal(fallback.meta.stale, true);
  assert.equal(fallback.meta.fetchedAt, first.meta.fetchedAt);
  assert.equal(fallback.data.length, 1);
  await service.traffic();
  assert.equal(calls, 2, "failure cooldown avoids repeated requests");
  time = NOW + 26 * 60_000;
  const expired = await service.traffic();
  assert.equal(expired.data.length, 0);
  assert.equal(expired.meta.stale, true);
  assert.equal(service.statuses().get("traffic-nyc").status, "unavailable");
});

test("an online feed with only old records is explicitly reported as stale with no current pins", async () => {
  const service = createMobilityService({
    now: () => NOW,
    fetchImpl: async () =>
      response([{ ...traffic, data_as_of: "2026-10-28T10:00:00" }]),
  });
  const result = await service.traffic();
  assert.deepEqual(result.data, []);
  assert.equal(result.meta.stale, true);
  assert.match(result.meta.warning, /30 minutos/);
  assert.equal(result.meta.latestSourceObservation, "2026-10-28T14:00:00.000Z");
});

const disruption = {
  id: "TIMS-123",
  location: "A4 Hammersmith",
  point: "[-0.22,51.49]",
  severity: "Serious",
  category: "Works",
  status: "Active",
  comments: "Lane closed for roadworks.",
  currentUpdate: "Delays in the area.",
  startDateTime: "2026-10-01T10:00:00Z",
  endDateTime: "2026-12-01T10:00:00Z",
  lastModifiedTime: "2026-10-02T10:00:00Z",
};

test("long-lived active London disruptions remain visible until their end without being called speed measurements", () => {
  const result = normalizeLondonDisruptions(
    [
      disruption,
      { ...disruption, id: "ended", endDateTime: "2026-11-08T14:00:00Z" },
      { ...disruption, id: "future", startDateTime: "2026-11-08T16:00:00Z" },
      { ...disruption, id: "resolved", status: "Resolved" },
    ],
    NOW,
  );
  assert.equal(result.data.length, 1);
  assert.equal(result.data[0].observedAt, "2026-10-02T10:00:00.000Z");
  assert.equal(result.data[0].measurementType, "disruption");
  assert.equal(result.data[0].speedKmh, null);
  assert.equal(result.data[0].travelTimeSeconds, null);
  assert.equal(result.data[0].lat, 51.49);
  assert.equal(result.data[0].lon, -0.22);
  assert.equal(result.meta.discardedInactive, 3);
});

test("London incidents only report source modification times when present and preserve line geometry", () => {
  const result = normalizeLondonDisruptions(
    [
      {
        ...disruption,
        point: null,
        lastModifiedTime: undefined,
        roadDisruptionLines: [
          {
            multiLineString: {
              type: "MultiLineString",
              coordinates: [
                [
                  [-0.22, 51.49],
                  [-0.21, 51.5],
                ],
              ],
            },
          },
        ],
      },
    ],
    NOW,
  );
  assert.deepEqual(result.data[0].path, [
    [-0.22, 51.49],
    [-0.21, 51.5],
  ]);
  assert.equal(result.data[0].observedAt, undefined);
});

test("London and NYC requests use separate caches, and expired active incidents disappear even from fresh cache", async () => {
  let time = NOW,
    calls = 0;
  const service = createMobilityService({
    now: () => time,
    fetchImpl: async (url) => {
      calls++;
      if (url === "https://api.tfl.gov.uk/Road/All/Disruption")
        return response([
          { ...disruption, endDateTime: new Date(NOW + 30_000).toISOString() },
        ]);
      return response([traffic]);
    },
  });
  const london = await service.traffic({ region: "london" });
  const nyc = await service.traffic({ region: "nyc" });
  assert.equal(london.data[0].measurementType, "disruption");
  assert.equal(nyc.data[0].measurementType, "sensor");
  assert.equal(london.meta.measurementType, "disruption");
  assert.equal(calls, 2);
  time += 31_000;
  assert.equal((await service.traffic({ region: "london" })).data.length, 0);
  assert.equal(calls, 2);
});

test("London and NYC source statuses remain independent when only one provider has current data", async () => {
  const service = createMobilityService({
    now: () => NOW,
    fetchImpl: async (url) => {
      if (url === "https://api.tfl.gov.uk/Road/All/Disruption")
        return response([disruption]);
      return response([{ ...traffic, data_as_of: "2026-10-28T10:00:00" }]);
    },
  });
  await service.traffic({ region: "nyc" });
  await service.traffic({ region: "london" });
  assert.equal(service.statuses().get("traffic-london").status, "online");
  assert.equal(service.statuses().get("traffic-nyc").status, "unavailable");
  assert.match(service.statuses().get("traffic-nyc").lastError, /30 minutos/);
  assert.equal(service.statuses().has("traffic"), false);
});
