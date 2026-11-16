import { readFileSync } from "node:fs";

const CATALOG = JSON.parse(
  readFileSync(
    new URL("./brazil-camera-catalog.json", import.meta.url),
    "utf8",
  ),
);
const UFS = new Set(
  "AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO".split(
    " ",
  ),
);
const CATEGORIES = ["municipal", "traffic", "highway", "tourism"];
const CATEGORY_LABELS = {
  municipal: "municipal prefeitura",
  traffic: "trânsito tráfego",
  highway: "rodovia estrada concessionária",
  tourism: "turismo turístico praia",
};
const SOURCE_HOSTS = new Set([
  "cameras.praiagrande.sp.gov.br",
  "cameras.cetsp.com.br",
  "rionegro.pr.gov.br",
  "servicesecurity.com.br",
  "jaucameras.com.br",
  "deolhonotransito.riobranco.ac.gov.br",
  "deolhonorio.riobranco.ac.gov.br",
  "www.der.sp.gov.br",
  "concer.com.br",
  "www.sinfra.mt.gov.br",
  "macucoyucuma.com.br",
]);
const EVIDENCE_HOSTS = new Set(["www.cetsp.com.br", "www.youtube.com"]);
const AVAILABILITY = new Set([
  "page-verified",
  "service-warning",
  "maintenance-announced",
  "unconfirmed",
  "published-player",
]);
const QUERY_KEYS = new Set(["uf", "city", "category", "q"]);
const normalize = (value) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, " ");

class QueryError extends Error {}

/** This is a hand-verified directory of public pages, never a media proxy. */
export function validateBrazilSourceUrl(value, { evidence = false } = {}) {
  if (typeof value !== "string")
    throw new Error("URL pública inválida no catálogo.");
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.hash
  )
    throw new Error("O catálogo exige páginas públicas HTTPS sem credenciais.");
  if (
    evidence
      ? !url.hostname.endsWith(".gov.br") &&
        !SOURCE_HOSTS.has(url.hostname) &&
        !EVIDENCE_HOSTS.has(url.hostname)
      : !SOURCE_HOSTS.has(url.hostname)
  )
    throw new Error("Origem não verificada no catálogo brasileiro.");
  return value;
}

const PUBLISHED_PLAYERS = {
  "sinfra-portao-inferno": {
    kind: "iframe",
    url: "https://obrasaovivo.sinfra.mt.gov.br/portao1.html",
    sourceUrl: "https://www.sinfra.mt.gov.br/portao-do-inferno",
    publishedUrl: "https://obrasaovivo.sinfra.mt.gov.br/portao1.html",
  },
  "macuco-yucuma": {
    kind: "youtube",
    url: "https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs",
    sourceUrl: "https://macucoyucuma.com.br/cameras-ao-vivo/",
    publishedUrl:
      "https://www.youtube.com/embed/-Ju8wOmwhNs?si=oTNPAlUMAoea3eqh",
  },
};

/** Exact reviewed players only: no caller-supplied URL, query, autoplay or proxy. */
export function validateBrazilEmbed(entry) {
  if (entry.embedPolicy === "external-only-unverified") {
    if (entry.embed !== undefined || entry.type === "camera")
      throw new Error(
        "Um diretório não pode declarar um player ou uma câmera individual.",
      );
    return;
  }
  const expected = Object.hasOwn(PUBLISHED_PLAYERS, entry.id)
    ? PUBLISHED_PLAYERS[entry.id]
    : null;
  const embed = entry.embed;
  if (
    entry.embedPolicy !== "operator-published-player" ||
    entry.type !== "camera" ||
    !expected ||
    !embed ||
    embed.operatorPublished !== true ||
    embed.kind !== expected.kind ||
    embed.url !== expected.url ||
    entry.sourceUrl !== expected.sourceUrl ||
    entry.operatorPublishedUrl !== expected.publishedUrl ||
    !entry.evidenceUrls?.includes(expected.publishedUrl) ||
    Object.keys(embed).some(
      (key) => !["kind", "url", "operatorPublished"].includes(key),
    )
  ) {
    throw new Error("Player não publicado ou não verificado neste catálogo.");
  }
}

function validateCatalog(entries) {
  if (!Array.isArray(entries)) throw new Error("Catálogo brasileiro inválido.");
  const ids = new Set();
  for (const entry of entries) {
    if (!entry || typeof entry.id !== "string" || ids.has(entry.id))
      throw new Error("Identificador inválido no catálogo brasileiro.");
    ids.add(entry.id);
    if (
      !["directory", "provider", "camera"].includes(entry.type) ||
      !UFS.has(entry.uf) ||
      typeof entry.city !== "string" ||
      !entry.city ||
      entry.country !== "BR"
    )
      throw new Error("Localidade ou tipo inválido no catálogo.");
    if (
      !Array.isArray(entry.categories) ||
      !entry.categories.length ||
      entry.categories.some((category) => !CATEGORIES.includes(category))
    )
      throw new Error("Categoria inválida no catálogo.");
    validateBrazilSourceUrl(entry.sourceUrl);
    if (!Array.isArray(entry.evidenceUrls) || !entry.evidenceUrls.length)
      throw new Error("Falta comprovação institucional da fonte.");
    entry.evidenceUrls.forEach((url) =>
      validateBrazilSourceUrl(url, { evidence: true }),
    );
    if (
      entry.access !== "public-page" ||
      !AVAILABILITY.has(entry.availability?.status)
    )
      throw new Error("Política de acesso inválida no catálogo.");
    validateBrazilEmbed(entry);
    if (
      [
        "imageUrl",
        "videoUrl",
        "streamUrl",
        "embedUrl",
        "password",
        "username",
      ].some((key) => key in entry)
    )
      throw new Error(
        "Mídia ou credenciais não verificadas não podem integrar este diretório.",
      );
    if (
      (entry.lat !== undefined || entry.lon !== undefined) &&
      (!Number.isFinite(entry.lat) ||
        !Number.isFinite(entry.lon) ||
        Math.abs(entry.lat) > 90 ||
        Math.abs(entry.lon) > 180 ||
        entry.coordinatePrecision !== "coverage-center")
    )
      throw new Error(
        "As coordenadas do diretório devem identificar centros aproximados de cobertura.",
      );
    if (entry.verifiedOn !== CATALOG.verifiedOn)
      throw new Error("Data de verificação divergente no catálogo.");
  }
  return entries;
}
const ENTRIES = validateCatalog(CATALOG.entries);

function text(value, field, maximum = 100) {
  if (value === undefined) return "";
  if (
    typeof value !== "string" ||
    value.length > maximum ||
    /[\u0000-\u001f\u007f]/.test(value)
  )
    throw new QueryError(
      `O filtro ${field} deve ser um texto de até ${maximum} caracteres.`,
    );
  return value.trim();
}

function filters(query) {
  if (!query || typeof query !== "object" || Array.isArray(query))
    throw new QueryError("Filtros inválidos.");
  if (Object.keys(query).some((key) => !QUERY_KEYS.has(key)))
    throw new QueryError("Use somente os filtros uf, city, category e q.");
  const uf = text(query.uf, "uf", 2).toUpperCase();
  const city = normalize(text(query.city, "city"));
  const category = text(query.category, "category", 20).toLowerCase();
  const q = normalize(text(query.q, "q"));
  if (uf && !UFS.has(uf))
    throw new QueryError("Informe uma UF brasileira válida, como SP ou BA.");
  if (category && !CATEGORIES.includes(category))
    throw new QueryError(
      `As categorias disponíveis são ${CATEGORIES.join(", ")}.`,
    );
  return { uf, city, category, q };
}

function facets() {
  const cities = new Map(
    ENTRIES.map((entry) => [
      `${entry.uf}:${entry.city}`,
      { city: entry.city, uf: entry.uf },
    ]),
  );
  return {
    ufs: [...new Set(ENTRIES.map((entry) => entry.uf))].sort(),
    cities: [...cities.values()].sort((a, b) =>
      a.city.localeCompare(b.city, "pt-BR"),
    ),
    categories: CATEGORIES,
  };
}

export function createBrazilCameraService({ now = Date.now } = {}) {
  const status = new Map();
  function envelope(data, appliedFilters = {}) {
    const fetchedAt = new Date(now()).toISOString();
    status.set("brazil-cameras", {
      status: "catalog",
      lastSuccess: null,
      lastError: null,
      sourceCheckedAt: CATALOG.verifiedOn,
      catalogReadAt: fetchedAt,
    });
    return {
      data: structuredClone(data),
      meta: {
        source: "Catálogo brasileiro de páginas públicas de câmeras",
        sourceUrl: "/api/brazil/cameras/sources",
        fetchedAt,
        sourceCheckedAt: CATALOG.verifiedOn,
        cached: false,
        stale: false,
        catalogEntryCount: ENTRIES.length,
        filteredEntryCount: data.length,
        count: data.length,
        countUnit: "catalog-entries",
        individualCameraCount: ENTRIES.filter(
          (entry) => entry.type === "camera",
        ).length,
        publishedPlayerCount: ENTRIES.filter(
          (entry) => entry.embedPolicy === "operator-published-player",
        ).length,
        filteredIndividualCameraCount: data.filter(
          (entry) => entry.type === "camera",
        ).length,
        liveStatusChecked: false,
        mediaAvailabilityVerified: false,
        coverage:
          "Fontes verificadas em AC, MT, PR, RJ, RS e SP. Cobertura parcial; nenhuma promessa de cobertura nacional.",
        note: "Os registros distinguem portais e provedores de câmeras individuais com player publicado; não são um total de câmeras operacionais. A data de consulta do catálogo não é um horário de captura.",
        embedPolicy: "mixed-published-players-and-external-pages",
        filters: appliedFilters,
        facets: facets(),
      },
    };
  }
  return {
    list(query = {}) {
      const selected = filters(query);
      const result = ENTRIES.filter((entry) => {
        if (selected.uf && entry.uf !== selected.uf) return false;
        if (selected.city && normalize(entry.city) !== selected.city)
          return false;
        if (selected.category && !entry.categories.includes(selected.category))
          return false;
        const haystack = normalize(
          [
            entry.title,
            entry.city,
            entry.uf,
            entry.sourceAuthority,
            entry.coverage,
            ...entry.categories.map((category) => CATEGORY_LABELS[category]),
          ].join(" "),
        );
        return !selected.q || haystack.includes(selected.q);
      });
      return envelope(result, selected);
    },
    getSources() {
      return envelope(ENTRIES);
    },
    statuses: () => status,
  };
}

export function registerBrazilCameraRoutes(app, options = {}) {
  const service = createBrazilCameraService(options);
  const route = (handler) => (req, res) => {
    try {
      res.json(handler(req));
    } catch (error) {
      if (error instanceof QueryError)
        return res
          .status(400)
          .json({ error: { code: "INVALID_QUERY", message: error.message } });
      throw error;
    }
  };
  app.get(
    "/api/brazil/cameras",
    route((req) => service.list(req.query)),
  );
  app.get(
    "/api/brazil/cameras/sources",
    route(() => service.getSources()),
  );
  return service;
}
