import { test } from "node:test";
import assert from "node:assert/strict";
import { createInfrastructureService } from "./infrastructure.js";

const response = (data) => ({ ok: true, json: async () => data });
const sample = {
  elements: [
    {
      type: "node",
      id: 123,
      lat: -12.9701,
      lon: -38.5101,
      tags: {
        name: "Hospital de Teste",
        amenity: "hospital",
        "addr:street": "Rua A",
      },
    },
    {
      type: "way",
      id: 456,
      center: { lat: -12.971, lon: -38.511 },
      tags: { amenity: "school" },
    },
    { type: "node", id: 789, tags: { amenity: "hospital" } },
  ],
};

test("infrastructure bounds and allowlisted UF prevent invalid upstream requests", async () => {
  let calls = 0;
  const service = createInfrastructureService({
    fetchImpl: async () => {
      calls++;
      return response(sample);
    },
  });
  for (const query of [
    { lat: "", lon: "-38" },
    { lat: "NaN", lon: "-38" },
    { lat: "91", lon: "0" },
    { lat: "0", lon: "181" },
    { lat: "0", lon: "0", radius: "10001" },
    { lat: "0", lon: "0", radius: "250);out;" },
    { lat: ["1", "2"], lon: "0" },
  ])
    await assert.rejects(service.infrastructure(query));
  await assert.rejects(service.municipalities({ state: "../BA" }));
  assert.equal(calls, 0);
});

test("OSM nodes and centers normalize safely and concurrent queries share cache", async () => {
  let calls = 0;
  let sentQuery = "";
  const service = createInfrastructureService({
    fetchImpl: async (url, options) => {
      calls++;
      sentQuery = new URLSearchParams(options.body).get("data");
      await new Promise((resolve) => setTimeout(resolve, 5));
      return response(sample);
    },
  });
  const query = { lat: "-12.97", lon: "-38.51" };
  const [first, second] = await Promise.all([
    service.infrastructure(query),
    service.infrastructure(query),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(first, second);
  assert.equal(first.data.length, 2);
  assert.equal(first.data[0].id, "osm-node-123");
  assert.equal(first.data[1].category, "Escola");
  assert.equal(first.data[0].url, "https://www.openstreetmap.org/node/123");
  assert.match(sentQuery, /around:3500,-12\.97,-38\.51/);
  const cached = await service.infrastructure(query);
  assert.equal(cached.meta.cached, true);
  assert.equal(calls, 1);
});

test("Overpass switches to the second fixed endpoint when the first fails", async () => {
  const urls = [];
  const service = createInfrastructureService({
    fetchImpl: async (url) => {
      urls.push(url);
      if (urls.length === 1) throw new Error("Unavailable");
      return response(sample);
    },
  });
  const result = await service.infrastructure({ lat: "0", lon: "0" });
  assert.equal(urls.length, 2);
  assert.equal(result.meta.endpoint, "https://overpass-api.de/api/interpreter");
});

test("Overpass limit is marked as a sample rather than advertised as nearest complete coverage", async () => {
  const elements = Array.from({ length: 150 }, (_, index) => ({
    type: "node",
    id: index + 1,
    lat: -12.97,
    lon: -38.51,
    tags: { amenity: "school" },
  }));
  const service = createInfrastructureService({
    fetchImpl: async () => response({ elements }),
  });
  const result = await service.infrastructure({ lat: "-12.97", lon: "-38.51" });
  assert.equal(result.data.length, 150);
  assert.equal(result.meta.truncated, true);
  assert.match(result.meta.selection, /apenas dentro da amostra/);
});

test("stale fallback preserves the original fetch time and reports stale data", async () => {
  let time = Date.parse("2026-11-08T10:00:00Z");
  let fails = false;
  const service = createInfrastructureService({
    now: () => time,
    fetchImpl: async () => {
      if (fails) throw new Error("Unavailable");
      return response(sample);
    },
  });
  const query = { lat: "-12.97", lon: "-38.51" };
  const first = await service.infrastructure(query);
  time += 16 * 60_000;
  fails = true;
  const stale = await service.infrastructure(query);
  assert.equal(stale.meta.stale, true);
  assert.equal(stale.meta.cached, true);
  assert.equal(stale.meta.fetchedAt, first.meta.fetchedAt);
  assert.equal(service.statuses().get("infrastructure").status, "unavailable");
  assert.equal(
    service.statuses().get("infrastructure").lastSuccess,
    first.meta.fetchedAt,
  );
  time += 25 * 60 * 60_000;
  await assert.rejects(service.infrastructure(query));
});

test("partial Overpass results with runtime remarks are not advertised as complete", async () => {
  const service = createInfrastructureService({
    fetchImpl: async () =>
      response({ ...sample, remark: "runtime error: timeout" }),
  });
  await assert.rejects(service.infrastructure({ lat: "0", lon: "0" }));
});

test("failed queries observe a cooldown instead of repeatedly hitting public servers", async () => {
  let time = 100_000;
  let calls = 0;
  const service = createInfrastructureService({
    now: () => time,
    fetchImpl: async () => {
      calls++;
      throw new Error("offline");
    },
  });
  const query = { lat: "0", lon: "0" };
  await assert.rejects(service.infrastructure(query));
  await assert.rejects(service.infrastructure(query));
  assert.equal(calls, 2);
  time += 31_000;
  await assert.rejects(service.infrastructure(query));
  assert.equal(calls, 4);
});

test("IBGE states and municipalities normalize without interpreting identifiers as URLs", async () => {
  const urls = [];
  const service = createInfrastructureService({
    fetchImpl: async (url) => {
      urls.push(url);
      return response(
        url.includes("/municipios")
          ? [{ id: 2927408, nome: "Salvador" }]
          : [
              {
                id: 29,
                sigla: "BA",
                nome: "Bahia",
                regiao: { nome: "Nordeste" },
              },
            ],
      );
    },
  });
  assert.deepEqual((await service.states()).data, [
    { id: 29, code: "BA", name: "Bahia", region: "Nordeste" },
  ]);
  assert.deepEqual((await service.municipalities({ state: "ba" })).data, [
    { id: 2927408, name: "Salvador", state: "BA" },
  ]);
  assert.equal(
    urls[1],
    "https://servicodados.ibge.gov.br/api/v1/localidades/estados/BA/municipios?orderBy=nome",
  );
});
