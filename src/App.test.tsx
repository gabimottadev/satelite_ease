import { Blob as NodeBlob } from "node:buffer";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import App from "./App";
import type { MapFocus, MapPoint } from "./components/WorldMap";

// The map renderer requires a browser layout engine. Keep the application and its
// real request hook mounted while replacing only that rendering boundary.
vi.mock("./components/WorldMap", () => ({
  default: ({
    points,
    layers,
    focus,
    onSelect,
  }: {
    points: MapPoint[];
    layers: Record<string, boolean>;
    focus: MapFocus;
    onSelect: (point: MapPoint) => void;
  }) => (
    <div role="region" aria-label="Mapa de teste">
      <output aria-label="Centro do mapa">
        {focus.lat},{focus.lon}
      </output>
      {points
        .filter((point) => layers[point.kind])
        .map((point) => (
          <button key={point.id} onClick={() => onSelect(point)}>
            Selecionar {point.title}
          </button>
        ))}
    </div>
  ),
}));

const QUAKE = {
  id: "quake-fixture",
  title: "=1+1",
  magnitude: 4.2,
  depth: 12,
  lat: -12.3456,
  lon: -38.7654,
  time: "2026-11-08T03:00:00Z",
  url: "https://earthquake.usgs.gov/earthquakes/eventpage/fixture",
  tsunami: false,
};
const EVENT = {
  id: "event-fixture",
  title: "Incêndio de teste",
  categories: ["Wildfires"],
  lat: -10.5,
  lon: -40.25,
  date: "2026-11-08T02:00:00Z",
  url: "https://eonet.gsfc.nasa.gov/api/v3/events/fixture",
};
const FETCHED_AT = "2026-11-08T03:05:00Z";

function envelope(data: unknown, source: string, sourceUrl: string) {
  return {
    data,
    meta: {
      source,
      sourceUrl,
      fetchedAt: FETCHED_AT,
      cached: false,
      stale: false,
    },
  };
}

function installPublicApiFixtures({ missingReadings = false } = {}) {
  const fixtures: Record<string, unknown> = {
    "/api/earthquakes": envelope(
      [QUAKE],
      "USGS · Terremotos",
      "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    ),
    "/api/events": envelope(
      [EVENT],
      "NASA · EONET",
      "https://eonet.gsfc.nasa.gov/docs/v3",
    ),
    "/api/iss": envelope(
      {
        lat: -5,
        lon: -30,
        altitude: 421.5,
        velocity: 27500,
        visibility: "daylight",
        timestamp: new Date(Date.now() - 5 * 60_000).toISOString(),
      },
      "Where the ISS at?",
      "https://wheretheiss.at/w/developer",
    ),
    "/api/weather": envelope(
      {
        timezone: "America/Bahia",
        current: {
          time: "2026-11-08T00:00",
          temperature_2m: missingReadings ? null : 27,
          relative_humidity_2m: 70,
          apparent_temperature: 29,
          precipitation: 0,
          weather_code: missingReadings ? null : 2,
          wind_speed_10m: 12,
        },
        hourly: { time: [], temperature_2m: [] },
        daily: {
          time: ["2026-11-08"],
          temperature_2m_max: [29],
          temperature_2m_min: [24],
        },
      },
      "Open-Meteo · Clima",
      "https://open-meteo.com/en/docs",
    ),
    "/api/air-quality": envelope(
      {
        current: {
          time: "2026-11-08T00:00",
          us_aqi: missingReadings ? null : 25,
          pm2_5: 4,
          pm10: 10,
        },
      },
      "Open-Meteo · Qualidade do ar",
      "https://open-meteo.com/en/docs/air-quality-api",
    ),
    "/api/sources": envelope([], "SateliteEase", "/api/sources"),
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.href
          : input.url,
      "http://localhost",
    );
    if (url.pathname === "/api/geocode") {
      const place =
        url.searchParams.get("q") === "São Paulo"
          ? {
              id: 1,
              name: "São Paulo",
              lat: -23.55,
              lon: -46.63,
              admin1: "São Paulo",
              country: "Brasil",
            }
          : {
              id: 2,
              name: "Rio de Janeiro",
              lat: -22.91,
              lon: -43.17,
              admin1: "Rio de Janeiro",
              country: "Brasil",
            };
      return {
        ok: true,
        json: async () =>
          envelope(
            [place],
            "Open-Meteo · GeoNames",
            "https://open-meteo.com/en/docs/geocoding-api",
          ),
      } as Response;
    }
    if (!(url.pathname in fixtures))
      throw new Error(`Unexpected test request: ${url.pathname}`);
    return { ok: true, json: async () => fixtures[url.pathname] } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeAll(() => {
  // jsdom models the dialog element but has no native modal implementation.
  Object.defineProperty(HTMLDialogElement.prototype, "showModal", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.setAttribute("open", "");
    },
  });
  Object.defineProperty(HTMLDialogElement.prototype, "close", {
    configurable: true,
    value(this: HTMLDialogElement) {
      this.removeAttribute("open");
    },
  });
});

beforeEach(() => {
  localStorage.clear();
  installPublicApiFixtures();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("public-data dashboard interactions", () => {
  it("opens the two platform workspaces and preserves access to the existing environmental panel", async () => {
    render(<App />);
    expect(
      screen.getByRole("heading", {
        name: "Global Visual Intelligence Platform",
        level: 1,
      }),
    ).toBeTruthy();
    const brazil = screen.getByRole("button", { name: /^BRAZIL CAMERAS/ });
    fireEvent.click(brazil);
    expect(brazil.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen.getByRole("heading", { name: /^Brazil Cameras\s*\.$/, level: 1 }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Visão geral" }));
    expect(
      await screen.findByRole("heading", { name: "Salvador", level: 2 }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Globo e sinais ao vivo" }),
    ).toBeTruthy();
  });
  it("does not navigate to an old city result when Enter is pressed before the new query resolves", async () => {
    renderOverview();
    const input = screen.getByRole("textbox", {
      name: "Buscar cidade no mapa",
    }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "São Paulo" } });
    await screen.findByRole("button", { name: /São Paulo.*Brasil/ });

    fireEvent.change(input, { target: { value: "Rio" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(input.value).toBe("Rio");
    expect(
      screen.getByRole("heading", { name: "Salvador", level: 2 }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Centro do mapa").textContent).toBe("-8,-40");

    await screen.findByRole("button", { name: /Rio de Janeiro.*Brasil/ });
    fireEvent.keyDown(input, { key: "Enter" });
    await screen.findByRole("heading", { name: "Rio de Janeiro", level: 2 });
    expect(screen.getByLabelText("Centro do mapa").textContent).toBe(
      "-22.91,-43.17",
    );
  });

  it("withholds an expired ISS position and its altitude even when its HTTP request succeeded", async () => {
    renderOverview();
    const card = screen.getByRole("button", { name: /^Estação espacial/ });
    await waitFor(() =>
      expect(card.textContent).toContain("Fonte temporariamente indisponível"),
    );
    expect(card.textContent).not.toContain("421,5");
    expect(
      screen.queryByRole("button", {
        name: "Selecionar Estação Espacial Internacional",
      }),
    ).toBeNull();
    fireEvent.click(card);
    expect(
      screen.getByText("A posição da ISS ainda está indisponível."),
    ).toBeTruthy();
    expect(
      screen.queryByRole("heading", { name: "Estação Espacial Internacional" }),
    ).toBeNull();
  });

  it("exports CSV with each source provenance, safe titles, and numeric negative coordinates", async () => {
    let exportedBlob: Blob | undefined;
    vi.stubGlobal("Blob", NodeBlob);
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn((blob: Blob) => {
        exportedBlob = blob;
        return "blob:fixture";
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    renderOverview();
    await screen.findByRole("button", { name: "Selecionar =1+1" });
    await screen.findByRole("button", { name: "Selecionar Incêndio de teste" });
    fireEvent.click(screen.getByRole("button", { name: "Exportar dados" }));
    const dialog = screen.getByRole("dialog", {
      name: "Exportar uma perspectiva",
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /^CSV/ }));
    expect(exportedBlob).toBeTruthy();
    const csv = await exportedBlob!.text();
    const rows = csv
      .replace(/^\uFEFF/, "")
      .split("\r\n")
      .map((line) =>
        line.split(";").map((cell) => cell.slice(1, -1).replace(/""/g, '"')),
      );
    const headers = rows[0];
    const records = rows
      .slice(1)
      .map((row) =>
        Object.fromEntries(headers.map((key, index) => [key, row[index]])),
      );
    expect(records).toHaveLength(2);
    const quake = records.find((row) => row.id === QUAKE.id)!;
    const event = records.find((row) => row.id === EVENT.id)!;
    expect(quake.titulo).toBe("'=1+1");
    expect(quake.latitude).toBe("-12.3456");
    expect(quake.longitude).toBe("-38.7654");
    expect(Number(quake.latitude)).toBe(QUAKE.lat);
    expect(Number(quake.longitude)).toBe(QUAKE.lon);
    expect(quake.fonte).toBe("USGS · Terremotos");
    expect(quake.url_fonte).toBe(
      "https://earthquake.usgs.gov/earthquakes/feed/v1.0/geojson.php",
    );
    expect(event.fonte).toBe("NASA · EONET");
    expect(event.url_fonte).toBe("https://eonet.gsfc.nasa.gov/docs/v3");
    expect(quake.consultado_em).toBe(FETCHED_AT);
    expect(quake.desatualizado).toBe("false");
    expect(Number.isFinite(Date.parse(quake.exportado_em))).toBe(true);
  });

  it("closes selected point details when its map layer is disabled", async () => {
    renderOverview();
    fireEvent.click(
      await screen.findByRole("button", { name: "Selecionar =1+1" }),
    );
    expect(
      screen.getByRole("heading", { name: "=1+1", level: 2 }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Terremotos" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { name: "=1+1", level: 2 }),
      ).toBeNull(),
    );
    expect(
      screen.queryByRole("button", { name: "Selecionar =1+1" }),
    ).toBeNull();
    expect(
      screen.getByRole("heading", { name: "Salvador", level: 2 }),
    ).toBeTruthy();
  });

  it("labels missing model readings without inventing clear weather or good air quality", async () => {
    installPublicApiFixtures({ missingReadings: true });
    renderOverview();
    await screen.findByText("Sem leitura");
    const climateCard = screen.getByRole("button", {
      name: /^Clima em Salvador/,
    });
    await waitFor(() =>
      expect(climateCard.textContent).toContain("Condição indisponível"),
    );
    expect(climateCard.textContent).toContain("—");
    expect(screen.queryByText("Boa")).toBeNull();
    expect(screen.queryByText("Céu limpo")).toBeNull();
  });
});

function renderOverview() {
  const result = render(<App />);
  fireEvent.click(screen.getByRole("button", { name: "Visão geral" }));
  return result;
}
