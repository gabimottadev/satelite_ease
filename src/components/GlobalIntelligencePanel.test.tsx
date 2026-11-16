import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import GlobalIntelligencePanel from "./GlobalIntelligencePanel";
import { download } from "../lib/api";

// Keep the real request hook and DOM; replace only the browser download boundary.
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  download: vi.fn(),
}));

const FETCHED_AT = "2026-11-15T03:10:00.000Z";
const OBSERVED_AT = "2026-11-15T03:09:55.000Z";
const PUBLIC_OBSERVATION = {
  id: "public-event-fixture",
  observedAt: OBSERVED_AT,
  kind: "ssh_login_attempt",
  severity: "medium",
  product: "OpenSSH",
  service: "SSH público de teste",
  kev: false,
  techniques: ["T1110"],
  country: "BR",
  network: "203.0.x.x",
  lat: -14.2,
  lon: -51.9,
  locationPrecision: "country-centroid",
};

function envelope(
  data: unknown,
  path: string,
  source = "OffSeq Mirage · Inteligência pública",
  extra: Record<string, unknown> = {},
) {
  const sourceUrl = source.startsWith("USGS")
    ? "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson"
    : source.startsWith("NASA")
      ? "https://eonet.gsfc.nasa.gov/api/v3/events"
      : path.endsWith("/health")
        ? "https://mirage.offseq.com/api/health"
        : path.endsWith("/countries")
          ? "https://mirage.offseq.com/api/intel/top/countries"
          : `https://mirage.offseq.com${path.replace("/api/intelligence/", "/api/intel/")}`;
  return {
    data,
    meta: {
      source,
      sourceUrl,
      documentationUrl: "https://mirage.offseq.com/developers",
      fetchedAt: FETCHED_AT,
      sourceUpdatedAt: path.endsWith("/recent") ? OBSERVED_AT : null,
      cached: false,
      stale: false,
      sourceHealth: "healthy",
      attribution: "OffSeq Cybersecurity · Mirage",
      license: "CC BY 4.0",
      ...extra,
    },
  };
}

function installFixtures({
  degradedHealth = false,
  summaryFails = false,
  providerStale = false,
  quakeFails = false,
  quakeFailsAfterFirst = false,
  healthGate,
}: {
  degradedHealth?: boolean;
  summaryFails?: boolean;
  providerStale?: boolean;
  quakeFails?: boolean;
  quakeFailsAfterFirst?: boolean;
  healthGate?: Promise<void>;
} = {}) {
  let quakeRequests = 0;
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(String(input), "http://localhost");
    const path = url.pathname;
    const days = Number(url.searchParams.get("days") || 1);
    let body: unknown;
    if (path === "/api/intelligence/summary") {
      if (summaryFails)
        return {
          ok: false,
          status: 502,
          json: async () => ({
            error: {
              code: "UPSTREAM_UNAVAILABLE",
              message: "Resumo temporariamente indisponível.",
            },
          }),
        } as Response;
      body = envelope(
        {
          windowDays: days,
          totals: {
            events: 12,
            distinctIps: null,
            kevHits: 0,
            countries: 2,
            honeytokens: null,
            kevCves: null,
          },
          severityBreakdown: [{ severity: "medium", hits: 12 }],
        },
        path,
      );
    } else if (path === "/api/intelligence/recent") {
      body = envelope([PUBLIC_OBSERVATION], path, undefined, {
        windowDays: days,
        limit: 40,
        country: url.searchParams.get("country"),
        stale: providerStale,
        sourceStale: providerStale,
        sourceHealth: providerStale ? "degraded" : "healthy",
      });
    } else if (path === "/api/intelligence/countries") {
      body = envelope(
        [
          { country: "BR", hits: 9 },
          { country: "US", hits: 3 },
        ],
        path,
      );
    } else if (path === "/api/intelligence/health") {
      if (healthGate) await healthGate;
      body = envelope(
        {
          ok: !degradedHealth,
          degraded: degradedHealth,
          stale: degradedHealth ? ["pipeline"] : [],
          observedAt: FETCHED_AT,
          dataAgeSeconds: degradedHealth || providerStale ? 1800 : 5,
          feed: { day: "2026-11-14", ageSeconds: 3600 },
        },
        path,
        undefined,
        {
          upstreamStatus: degradedHealth ? 503 : 200,
          stale: degradedHealth || providerStale,
          sourceStale: degradedHealth || providerStale,
          sourceDegraded: degradedHealth,
          sourceHealth: degradedHealth
            ? "unavailable"
            : providerStale
              ? "degraded"
              : "healthy",
        },
      );
    } else if (path === "/api/earthquakes") {
      quakeRequests += 1;
      if (quakeFails || (quakeFailsAfterFirst && quakeRequests > 1)) {
        return {
          ok: false,
          status: 502,
          json: async () => ({
            error: {
              code: "UPSTREAM_UNAVAILABLE",
              message: "Consulta USGS indisponível de teste.",
            },
          }),
        } as Response;
      }
      body = envelope(
        [
          {
            id: "public-quake",
            title: "Tremor público de teste",
            magnitude: 4.2,
            depth: 10,
            lat: -12,
            lon: -38,
            time: OBSERVED_AT,
            url: "https://earthquake.usgs.gov/earthquakes/eventpage/public-quake",
            tsunami: false,
          },
        ],
        path,
        "USGS · Terremotos",
      );
    } else if (path === "/api/events") {
      body = envelope(
        [
          {
            id: "public-natural",
            title: "Incêndio público de teste",
            categories: ["Wildfires"],
            lat: -10,
            lon: -40,
            date: OBSERVED_AT,
            url: "https://eonet.gsfc.nasa.gov/api/v3/events/public-natural",
          },
        ],
        path,
        "NASA · EONET",
      );
    } else throw new Error(`Consulta inesperada no teste: ${url.href}`);
    return { ok: true, status: 200, json: async () => body } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function renderPanel() {
  const onExploreWorld = vi.fn();
  const onOpenBrazil = vi.fn();
  const result = render(
    <GlobalIntelligencePanel
      autoRefresh={false}
      onExploreWorld={onExploreWorld}
      onOpenBrazil={onOpenBrazil}
    />,
  );
  return { ...result, onExploreWorld, onOpenBrazil };
}

beforeEach(() => {
  vi.mocked(download).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Global Intelligence com fontes públicas independentes", () => {
  it("mantém status neutro antes da saúde responder e distingue fonte atrasada de cache antigo", async () => {
    let releaseHealth!: () => void;
    const healthGate = new Promise<void>((resolve) => {
      releaseHealth = resolve;
    });
    installFixtures({ providerStale: true, healthGate });
    const { container } = renderPanel();
    const statusDot = container.querySelector(
      ".global-lead-footer .status-dot",
    )!;
    expect(statusDot.classList.contains("neutral")).toBe(true);
    expect(statusDot.classList.contains("amber")).toBe(false);
    await screen.findByText("SSH público de teste");
    releaseHealth();
    await screen.findByText("Pipeline com atraso");
    expect(statusDot.classList.contains("amber")).toBe(true);
    expect(statusDot.classList.contains("neutral")).toBe(false);
    const footer = container.querySelector(
      ".global-observations .panel-footer",
    )!;
    expect(footer.textContent).toContain("fonte atrasada");
    expect(footer.textContent).not.toContain("cache antigo");
    expect(container.querySelector(".source-warning")?.textContent).toContain(
      "atraso ou indisponibilidade no processamento",
    );
  });

  it("exibe falha parcial do USGS mesmo quando a NASA fornece eventos mundiais", async () => {
    installFixtures({ quakeFails: true });
    renderPanel();
    await screen.findByRole("link", { name: /Incêndio público de teste/ });
    const warning = await screen.findByRole("status", {
      name: "Avisos dos eventos mundiais",
    });
    expect(warning.textContent).toContain(
      "USGS: Consulta USGS indisponível de teste.",
    );
    expect(
      screen.queryByRole("link", { name: /Tremor público de teste/ }),
    ).toBeNull();
    expect(
      screen.getByRole("link", { name: /Incêndio público de teste/ }),
    ).toBeTruthy();
    expect(screen.getByText("SSH público de teste")).toBeTruthy();
  });

  it("sinaliza dados mundiais retidos após uma falha de atualização sem apagar a última consulta", async () => {
    installFixtures({ quakeFailsAfterFirst: true });
    renderPanel();
    await screen.findByRole("link", { name: /Tremor público de teste/ });
    fireEvent.click(screen.getByRole("button", { name: "Atualizar" }));
    const warning = await screen.findByRole("status", {
      name: "Avisos dos eventos mundiais",
    });
    expect(warning.textContent).toContain(
      "USGS: Consulta USGS indisponível de teste.",
    );
    expect(warning.textContent).toContain("última consulta em cache");
    expect(
      screen.getByRole("link", { name: /Tremor público de teste/ }),
    ).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Incêndio público de teste/ }),
    ).toBeTruthy();
  });

  it("mostra ausência de contagem como travessão e preserva uma contagem real igual a zero", async () => {
    installFixtures();
    renderPanel();
    await screen.findByText("SSH público de teste");
    const metric = (name: string) =>
      screen.getByText(name).closest(".global-metric")!;
    expect(
      metric("Eventos observados").querySelector("strong")?.textContent,
    ).toBe("12");
    expect(
      metric("CVEs KEV observadas").querySelector("strong")?.textContent,
    ).toBe("—");
    expect(
      metric("Ocorrências em CVEs KEV").querySelector("strong")?.textContent,
    ).toBe("0");
    expect(
      metric("CVEs KEV observadas").querySelector("strong")?.textContent,
    ).not.toBe("0");
  });

  it("envia o filtro brasileiro à fonte e permite somente as janelas de 1, 3 e 7 dias", async () => {
    const fetchMock = installFixtures();
    renderPanel();
    await screen.findByText("SSH público de teste");
    const selector = screen.getByRole("combobox", {
      name: "Janela da inteligência global",
    }) as HTMLSelectElement;
    expect([...selector.options].map((option) => option.value)).toEqual([
      "1",
      "3",
      "7",
    ]);
    fireEvent.change(
      screen.getByRole("combobox", { name: "País das observações públicas" }),
      { target: { value: "BR" } },
    );
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.some(
          ([url]) =>
            String(url) ===
            "/api/intelligence/recent?days=1&limit=40&country=BR",
        ),
      ).toBe(true),
    );
    for (const days of [3, 7]) {
      fireEvent.change(selector, { target: { value: String(days) } });
      await waitFor(() =>
        expect(
          fetchMock.mock.calls.some(
            ([url]) =>
              String(url) ===
              `/api/intelligence/recent?days=${days}&limit=40&country=BR`,
          ),
        ).toBe(true),
      );
      expect(
        fetchMock.mock.calls.some(
          ([url]) => String(url) === `/api/intelligence/summary?days=${days}`,
        ),
      ).toBe(true);
    }
    const requestedWindows = fetchMock.mock.calls
      .map(([input]) => new URL(String(input), "http://localhost"))
      .filter((url) => url.searchParams.has("days"))
      .map((url) => Number(url.searchParams.get("days")));
    expect(requestedWindows.every((days) => [1, 3, 7].includes(days))).toBe(
      true,
    );
  });

  it("preserva observações e eventos mundiais quando o resumo falha e a saúde informa indisponibilidade", async () => {
    installFixtures({ degradedHealth: true, summaryFails: true });
    const { container, onExploreWorld, onOpenBrazil } = renderPanel();
    await screen.findByText("Fonte com indisponibilidade");
    await screen.findByText("SSH público de teste");
    expect(
      screen
        .getByRole("link", { name: /Tremor público de teste/ })
        .getAttribute("href"),
    ).toBe("https://earthquake.usgs.gov/earthquakes/eventpage/public-quake");
    expect(
      screen.getByRole("link", { name: /Incêndio público de teste/ }),
    ).toBeTruthy();
    await waitFor(() =>
      expect(container.querySelector(".source-warning")?.textContent).toContain(
        "Resumo Mirage",
      ),
    );
    expect(
      screen.getByText("Resumo temporariamente indisponível."),
    ).toBeTruthy();
    expect(screen.getByText("203.0.x.x")).toBeTruthy();
    fireEvent.click(
      screen.getByRole("button", { name: /Abrir monitoramento/ }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Explorar fontes brasileiras/ }),
    );
    expect(onExploreWorld).toHaveBeenCalledOnce();
    expect(onOpenBrazil).toHaveBeenCalledOnce();
  });

  it("exporta registros redigidos com precisão geográfica, janela e procedência de cada conjunto", async () => {
    installFixtures();
    renderPanel();
    await screen.findByText("SSH público de teste");
    fireEvent.change(
      screen.getByRole("combobox", { name: "País das observações públicas" }),
      { target: { value: "BR" } },
    );
    await screen.findByText("SSH público de teste");
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "Exportar" }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "Exportar" }));
    const [filename, content] = vi.mocked(download).mock.calls[0];
    const exported = JSON.parse(content);
    expect(filename).toMatch(/^global-intelligence-\d{4}-\d{2}-\d{2}\.json$/);
    expect(exported.country).toBe("BR");
    expect(exported.windowDays).toBe(1);
    expect(exported.observations).toHaveLength(1);
    expect(exported.observations[0]).toEqual(PUBLIC_OBSERVATION);
    expect(exported.observations[0].network).toBe("203.0.x.x");
    expect(exported.observations[0].locationPrecision).toBe("country-centroid");
    const provenance = exported.provenance.find(
      (source: { dataset: string }) =>
        source.dataset === "Observações públicas",
    );
    expect(provenance.fetchedAt).toBe(FETCHED_AT);
    expect(provenance.sourceUpdatedAt).toBe(OBSERVED_AT);
    expect(provenance.sourceUrl).toBe(
      "https://mirage.offseq.com/api/intel/recent",
    );
    expect(provenance.license).toBe("CC BY 4.0");
    expect(provenance.attribution).toBe("OffSeq Cybersecurity · Mirage");
    for (const forbidden of [
      "src_ip",
      "sensor_id",
      "session_id",
      "request_body",
      "password",
      "credentials",
    ])
      expect(content).not.toContain(forbidden);
    expect(Number.isFinite(Date.parse(exported.exportedAt))).toBe(true);
  });
});
