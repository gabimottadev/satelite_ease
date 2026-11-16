import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createBrazilCameraService,
  registerBrazilCameraRoutes,
  validateBrazilSourceUrl,
  validateBrazilEmbed,
} from "./brazil-cameras.js";

const NOW = Date.parse("2026-11-16T14:30:00Z");
const service = () => createBrazilCameraService({ now: () => NOW });

test("Brazil catalog distinguishes directories from published individual players without claiming current video health", () => {
  const result = service().list();
  assert.equal(result.data.length, 11);
  assert.equal(result.meta.catalogEntryCount, 11);
  assert.equal(result.meta.individualCameraCount, 2);
  assert.equal(result.meta.publishedPlayerCount, 2);
  assert.equal(result.meta.countUnit, "catalog-entries");
  assert.equal(result.meta.liveStatusChecked, false);
  assert.equal(result.meta.mediaAvailabilityVerified, false);
  assert.equal(result.meta.sourceCheckedAt, "2026-11-15");
  assert.equal(result.meta.fetchedAt, "2026-11-16T14:30:00.000Z");
  assert.deepEqual(result.meta.facets.ufs, [
    "AC",
    "MT",
    "PR",
    "RJ",
    "RS",
    "SP",
  ]);
  assert.deepEqual(
    new Set(result.data.flatMap((entry) => entry.categories)),
    new Set(["municipal", "traffic", "tourism", "highway"]),
  );
  for (const entry of result.data) {
    assert.ok(["directory", "provider", "camera"].includes(entry.type));
    assert.equal(
      entry.embedPolicy,
      entry.type === "camera"
        ? "operator-published-player"
        : "external-only-unverified",
    );
    assert.equal(entry.access, "public-page");
    assert.equal(entry.verifiedOn, "2026-11-15");
    assert.ok(entry.evidenceUrls.length);
    assert.ok(
      !("imageUrl" in entry) &&
        !("videoUrl" in entry) &&
        !("password" in entry),
    );
    if (entry.lat !== undefined)
      assert.equal(entry.coordinatePrecision, "coverage-center");
  }
});

test("UF, accent-insensitive city, categories, and free text compose without losing full catalog facets", () => {
  const api = service();
  const city = api.list({
    uf: "sp",
    city: "sao paulo",
    category: "traffic",
    q: "transito",
  });
  assert.equal(city.data.length, 1);
  assert.equal(city.data[0].id, "cet-sao-paulo");
  assert.equal(city.meta.filteredEntryCount, 1);
  assert.equal(city.meta.catalogEntryCount, 11);
  assert.equal(city.meta.individualCameraCount, 2);
  assert.equal(city.meta.filteredIndividualCameraCount, 0);
  assert.deepEqual(city.meta.facets.ufs, ["AC", "MT", "PR", "RJ", "RS", "SP"]);
  assert.equal(api.list({ q: "Paraguacu" }).data[0].id, "paraguacu-paulista");
  assert.equal(
    api.list({ uf: "BA" }).data.length,
    0,
    "a supported UF with no catalog entries is an honest empty result",
  );
  assert.equal(
    api.list({ uf: "RJ", category: "highway" }).data[0].id,
    "concer-br040",
  );
});

test("query validation rejects arrays, unknown UFs/categories, excessive input, controls, and arbitrary URL parameters", () => {
  const api = service();
  for (const query of [
    { uf: ["SP"] },
    { city: ["Jaú"] },
    { category: ["traffic"] },
    { q: ["camera"] },
    { uf: "XX" },
    { category: "private" },
    { q: "x".repeat(101) },
    { city: "x".repeat(101) },
    { q: "x\u0000" },
    { url: "http://127.0.0.1/private" },
    { sourceUrl: "https://example.com/camera" },
  ])
    assert.throws(() => api.list(query));
  assert.equal(api.list({ q: "https://127.0.0.1/private" }).data.length, 0);
});

test("public source URLs reject private hosts, arbitrary media, credentials, and non-HTTPS protocols", () => {
  assert.equal(
    validateBrazilSourceUrl("https://cameras.praiagrande.sp.gov.br/aovivo/"),
    "https://cameras.praiagrande.sp.gov.br/aovivo/",
  );
  for (const value of [
    "http://cameras.praiagrande.sp.gov.br/aovivo/",
    "rtsp://192.168.1.1/live",
    "https://localhost/camera",
    "https://127.0.0.1/camera",
    "https://private.example/camera.mp4",
    "https://cameras.praiagrande.sp.gov.br.evil.example/camera",
    "https://user:password@cameras.praiagrande.sp.gov.br/aovivo/",
    "https://cameras.praiagrande.sp.gov.br:8443/aovivo/",
  ])
    assert.throws(() => validateBrazilSourceUrl(value));
});

test("published service warnings survive filtering and catalog reads do not become remote online claims", () => {
  const api = service();
  assert.equal(
    api.list({ city: "São Paulo", category: "traffic" }).data[0].availability
      .status,
    "service-warning",
  );
  const acre = api.list({ uf: "AC" });
  assert.equal(acre.data.length, 2);
  assert.ok(
    acre.data.every(
      (entry) => entry.availability.status === "maintenance-announced",
    ),
  );
  assert.ok(
    acre.data.every((entry) =>
      /não (?:foi )?confirmad/.test(entry.availability.detail),
    ),
  );
  assert.equal(api.statuses().get("brazil-cameras").status, "catalog");
  assert.equal(api.statuses().get("brazil-cameras").lastSuccess, null);
});

test("API registration returns normal envelopes and rejects malformed query filters with HTTP 400", () => {
  const routes = new Map();
  const api = registerBrazilCameraRoutes(
    { get: (path, handler) => routes.set(path, handler) },
    { now: () => NOW },
  );
  const invoke = (path, query) => {
    const result = { status: 200 };
    const res = {
      status(code) {
        result.status = code;
        return this;
      },
      json(body) {
        result.body = body;
        return this;
      },
    };
    routes.get(path)({ query }, res);
    return result;
  };
  const bad = invoke("/api/brazil/cameras", { uf: ["SP", "RJ"] });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.error.code, "INVALID_QUERY");
  const valid = invoke("/api/brazil/cameras", { uf: "PR" });
  assert.equal(valid.status, 200);
  assert.equal(valid.body.data[0].id, "rio-negro");
  const sources = invoke("/api/brazil/cameras/sources", {});
  assert.equal(sources.body.data.length, api.getSources().data.length);
});

test("returned catalog records cannot mutate the registry used by future requests", () => {
  const api = service();
  const first = api.list();
  first.data[0].sourceUrl = "https://private.example/";
  first.data[0].availability.status = "online";
  assert.equal(
    api.list().data[0].sourceUrl,
    "https://cameras.praiagrande.sp.gov.br/aovivo/",
  );
  assert.equal(api.list().data[0].availability.status, "page-verified");
});

test("only the two operator-published players are enabled, without invented coordinates or current playback claims", () => {
  const cameras = service()
    .list()
    .data.filter((entry) => entry.type === "camera");
  assert.equal(cameras.length, 2);
  assert.equal(
    cameras.find((entry) => entry.uf === "RS").embed.url,
    "https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs",
  );
  assert.equal(
    cameras.find((entry) => entry.uf === "MT").embed.url,
    "https://obrasaovivo.sinfra.mt.gov.br/portao1.html",
  );
  for (const camera of cameras) {
    assert.equal(camera.embed.operatorPublished, true);
    assert.equal(camera.availability.status, "published-player");
    assert.match(camera.availability.label, /reprodução não confirmada/);
    assert.ok(camera.evidenceUrls.includes(camera.operatorPublishedUrl));
    assert.equal(camera.lat, undefined);
    assert.equal(camera.lon, undefined);
    assert.doesNotThrow(() => validateBrazilEmbed(camera));
  }
});

test("published player validation rejects arbitrary hosts, queries, autoplay, wrong IDs, and false publication flags", () => {
  const cameras = service()
    .list()
    .data.filter((entry) => entry.type === "camera");
  const youtube = cameras.find((entry) => entry.uf === "RS");
  const sinfra = cameras.find((entry) => entry.uf === "MT");
  for (const modified of [
    {
      ...youtube,
      embed: { ...youtube.embed, url: youtube.embed.url + "?autoplay=1" },
    },
    {
      ...youtube,
      embed: {
        ...youtube.embed,
        url: "https://www.youtube.com/embed/-Ju8wOmwhNs",
      },
    },
    {
      ...youtube,
      embed: {
        ...youtube.embed,
        url: "https://www.youtube-nocookie.com/embed/anotherId00",
      },
    },
    { ...youtube, embed: { ...youtube.embed, autoplay: true } },
    { ...youtube, embed: { ...youtube.embed, operatorPublished: false } },
    { ...youtube, operatorPublishedUrl: "https://private.example/" },
    { ...sinfra, embed: { ...sinfra.embed, url: "http://192.168.1.1/live" } },
    {
      ...sinfra,
      embed: {
        ...sinfra.embed,
        url: "https://obrasaovivo.sinfra.mt.gov.br/portao1.html?target=http://localhost/",
      },
    },
    { ...sinfra, id: "unreviewed-player" },
    { ...sinfra, type: "directory" },
    { ...sinfra, embedPolicy: "external-only-unverified" },
  ])
    assert.throws(() => validateBrazilEmbed(modified));
});
