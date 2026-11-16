import test from "node:test";
import assert from "node:assert/strict";
import { createApp } from "./app.js";

async function withApp(options, run) {
  const server = createApp(options).listen(0, "127.0.0.1");
  await new Promise((resolve) => server.once("listening", resolve));
  const url = `http://127.0.0.1:${server.address().port}`;
  try {
    await run(url);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const stubService = {
  statuses: () => new Map(),
  weather: async (lat, lon) => ({ data: { lat, lon }, meta: { stale: false } }),
  geocode: async (query) => ({
    data: [{ name: query }],
    meta: { stale: false },
  }),
};

test("validates coordinates and blocks omitted, blank, array, scientific, and out of range values", async () => {
  await withApp({ dataService: stubService }, async (url) => {
    for (const query of [
      "",
      "?lat=&lon=0",
      "?lat=91&lon=0",
      "?lat=0&lon=-181",
      "?lat=1&lat=2&lon=3",
      "?lat=1e2&lon=0",
      "?lat=NaN&lon=0",
    ]) {
      const response = await fetch(`${url}/api/weather${query}`);
      assert.equal(response.status, 400, query);
      assert.equal((await response.json()).error.code, "INVALID_QUERY");
    }
    const valid = await fetch(`${url}/api/weather?lat=-12.97&lon=-38.5`);
    assert.equal(valid.status, 200);
    assert.deepEqual((await valid.json()).data, { lat: -12.97, lon: -38.5 });
  });
});

test("validates city queries and returns JSON for API 404", async () => {
  await withApp({ dataService: stubService }, async (url) => {
    assert.equal((await fetch(`${url}/api/geocode?q=a`)).status, 400);
    assert.equal(
      (await fetch(`${url}/api/geocode?q=${"x".repeat(101)}`)).status,
      400,
    );
    const valid = await fetch(`${url}/api/geocode?q=Salvador`);
    assert.deepEqual((await valid.json()).data, [{ name: "Salvador" }]);
    const unknown = await fetch(`${url}/api/no-such-endpoint`);
    assert.equal(unknown.status, 404);
    assert.equal((await unknown.json()).error.code, "NOT_FOUND");
  });
});

test("rate limit supplies Retry-After without depending on upstream service", async () => {
  await withApp({ dataService: stubService, rateLimit: 2 }, async (url) => {
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    assert.equal((await fetch(`${url}/api/health`)).status, 200);
    const limited = await fetch(`${url}/api/health`);
    assert.equal(limited.status, 429);
    assert.ok(Number(limited.headers.get("retry-after")) > 0);
    assert.equal((await limited.json()).error.code, "RATE_LIMIT");
  });
});

test("source registry explicitly identifies idle sources and licensing", async () => {
  await withApp({ dataService: stubService }, async (url) => {
    const response = await fetch(`${url}/api/sources`);
    const result = await response.json();
    assert.ok(result.data.length >= 6);
    assert.ok(
      result.data.every(
        (source) => source.status === "idle" && source.license && source.url,
      ),
    );
    assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  });
});

test("source registry includes successful IBGE queries from the infrastructure service", async () => {
  await withApp(
    {
      dataService: stubService,
      upstreamFetch: async () =>
        new Response(
          JSON.stringify([
            {
              id: 29,
              sigla: "BA",
              nome: "Bahia",
              regiao: { nome: "Nordeste" },
            },
          ]),
        ),
    },
    async (url) => {
      assert.equal((await fetch(`${url}/api/brazil/states`)).status, 200);
      const sources = await (await fetch(`${url}/api/sources`)).json();
      const ibge = sources.data.find((source) => source.id === "ibge");
      assert.equal(ibge.status, "online");
      assert.ok(ibge.lastSuccess);
      assert.equal(ibge.lastError, null);
    },
  );
});

test("new public-signal routes reject unsupported queries before contacting providers", async () => {
  let calls = 0;
  await withApp(
    {
      dataService: stubService,
      upstreamFetch: async () => {
        calls++;
        throw new Error("Unexpected upstream request");
      },
    },
    async (url) => {
      for (const endpoint of [
        "/api/satellites?group=active",
        "/api/satellites?group=stations&group=weather",
        "/api/aircraft?lat=91&lon=0",
        "/api/aircraft?lat=0&lon=0&radius=251",
        "/api/cameras?region=unknown",
        "/api/traffic?region=unknown",
        "/api/intelligence/summary?days=8",
        "/api/intelligence/recent?limit=101",
        "/api/intelligence/recent?country=INVALID",
        "/api/brazil/cameras?uf=XX",
        "/api/brazil/cameras?url=https://example.com/private",
      ]) {
        const response = await fetch(url + endpoint);
        assert.equal(response.status, 400, endpoint);
        assert.equal((await response.json()).error.code, "INVALID_QUERY");
      }
      assert.equal(calls, 0);
      const sources = (await (await fetch(url + "/api/sources")).json()).data;
      for (const id of [
        "satellites",
        "aircraft",
        "cameras",
        "traffic-london",
        "traffic-nyc",
      ])
        assert.equal(
          sources.find((source) => source.id === id)?.status,
          "idle",
          id,
        );
    },
  );
});
