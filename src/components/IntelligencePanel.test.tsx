import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import IntelligencePanel from "./IntelligencePanel";
import { download } from "../lib/api";
import type { MapFocus, MapPoint } from "./WorldMap";
import type { OrbitalObject } from "./OrbitalGlobe";

// The request hook and panel stay real; replace rendering APIs unavailable in jsdom.
vi.mock("./WorldMap", () => ({
  default: ({
    points,
    focus,
    onSelect,
  }: {
    points: MapPoint[];
    focus: MapFocus;
    onSelect: (point: MapPoint) => void;
  }) => (
    <div aria-label="Mapa de sinais de teste">
      <output aria-label="Centro do mapa de sinais">
        {focus.lat},{focus.lon}
      </output>
      {points.map((point) => (
        <button
          key={point.id}
          onClick={() => onSelect(point)}
          data-heading={point.heading}
        >
          Selecionar no mapa {point.title}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("./OrbitalGlobe", () => ({
  default: ({
    objects,
    onSelect,
  }: {
    objects: OrbitalObject[];
    onSelect: (object: OrbitalObject) => void;
  }) => (
    <div aria-label="Globo de sinais de teste">
      {objects.map((object) => (
        <button key={object.id} onClick={() => onSelect(object)}>
          Selecionar no globo {object.name}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  download: vi.fn(),
}));
vi.mock("../lib/orbits", () => ({
  positionAt: (
    element: { id: string; name: string; epoch: string; noradId: number },
    date: Date,
  ) => ({
    ...element,
    lat: -12.5,
    lon: -38.75,
    altitude: 420.125,
    velocity: 27500,
    kind: "satellite",
    computedAt: date.toISOString(),
  }),
  orbitFor: () => [
    { lat: -12.5, lon: -38.75, altitude: 420.125 },
    { lat: -10, lon: -35, altitude: 421 },
  ],
}));

const PLACE = { name: "Salvador", lat: -12.9714, lon: -38.5014 };
const CAMERA_SOURCE =
  "https://www.tfl.gov.uk/traffic/status/?camera=JamCams_00001";
const TRAFFIC_PATH = [
  [-74.006, 40.7128],
  [-74.002, 40.715],
];

function envelope(data: unknown, source: string) {
  return {
    data,
    meta: {
      source,
      sourceUrl: `https://source.example/${source}`,
      fetchedAt: new Date().toISOString(),
      cached: false,
      stale: false,
    },
  };
}

function installFixtures() {
  const now = Date.now();
  const recent = new Date(now - 10_000).toISOString();
  const fixtures: Record<string, unknown> = {
    "/api/satellites": envelope(
      [
        {
          id: "sat-iss",
          name: "ISS de teste",
          epoch: recent,
          noradId: 25544,
          periodMinutes: 92,
          omm: {},
        },
      ],
      "CelesTrak",
    ),
    "/api/aircraft": envelope(
      [
        {
          id: "plane-current",
          callsign: "ZERO001",
          lat: -12.9,
          lon: -38.4,
          altitude: 0,
          altitudeReference: "ground",
          heading: 0,
          speed: 0,
          verticalRate: 0,
          onGround: true,
          observedAt: recent,
          sourceUrl: "https://adsb.lol/?icao=current",
        },
        {
          id: "plane-old",
          callsign: "VOO_VENCIDO",
          lat: -12.8,
          lon: -38.3,
          altitude: 10,
          heading: 120,
          speed: 750,
          verticalRate: 0,
          onGround: false,
          observedAt: new Date(now - 3 * 60_000).toISOString(),
          sourceUrl: "https://adsb.lol/?icao=old",
        },
      ],
      "ADSB.lol",
    ),
    "/api/cameras": envelope(
      [
        {
          id: "cam-one",
          title: "Câmera pública de teste",
          lat: 51.5074,
          lon: -0.1278,
          kind: "video",
          imageUrl:
            "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/test.jpg",
          videoUrl:
            "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/test.mp4",
          sourceUrl: CAMERA_SOURCE,
        },
      ],
      "TfL",
    ),
    "/api/traffic?region=london": envelope(
      [
        {
          id: "london-active",
          title: "Interdição ativa de teste",
          lat: 51.5074,
          lon: -0.1278,
          measurementType: "disruption",
          description: "Interdição pública para obras de manutenção.",
          severity: "Serious",
          category: "Works",
          status: "Active",
          startTime: new Date(now - 10 * 86400000).toISOString(),
          endTime: new Date(now + 86400000).toISOString(),
          observedAt: new Date(now - 7 * 86400000).toISOString(),
          speedKmh: null,
          travelTimeSeconds: null,
          sourceUrl: "https://tfl.gov.uk/traffic/status/",
        },
      ],
      "TfL · Ocorrências viárias",
    ),
    "/api/traffic?region=nyc": envelope(
      [
        {
          id: "traffic-current",
          title: "Trecho atual de teste",
          lat: 40.7128,
          lon: -74.006,
          measurementType: "speed",
          speedKmh: null,
          travelTimeSeconds: null,
          sourceSpeed: 35,
          sourceSpeedUnit: "unknown",
          observedAt: recent,
          path: TRAFFIC_PATH,
        },
        {
          id: "traffic-old",
          title: "TRECHO_VENCIDO",
          lat: 40.72,
          lon: -74.01,
          measurementType: "speed",
          speedKmh: null,
          travelTimeSeconds: null,
          sourceSpeed: 25,
          sourceSpeedUnit: "unknown",
          observedAt: new Date(now - 31 * 60_000).toISOString(),
          path: TRAFFIC_PATH,
        },
      ],
      "NYC DOT",
    ),
  };
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const pathname = url.split("?")[0];
    const key = pathname === "/api/traffic" ? url : pathname;
    if (!(key in fixtures))
      throw new Error(`Consulta inesperada no teste: ${url}`);
    return { ok: true, json: async () => fixtures[key] } as Response;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

beforeEach(() => {
  vi.mocked(download).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("central de sinais públicos", () => {
  it("consulta somente o provedor ativo e limita câmeras à rede pública de Londres", async () => {
    const fetchMock = installFixtures();
    render(<IntelligencePanel initialPlace={PLACE} />);
    await screen.findByRole("button", {
      name: "Selecionar no globo ISS de teste",
    });
    expect(fetchMock.mock.calls.map(([url]) => String(url))).toEqual([
      "/api/satellites?group=stations",
    ]);

    fireEvent.click(screen.getByRole("tab", { name: /Aviões/ }));
    await screen.findByRole("button", { name: "Selecionar no mapa ZERO001" });
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).startsWith("/api/cameras"),
      ),
    ).toBe(false);
    expect(
      fetchMock.mock.calls.some(([url]) =>
        String(url).startsWith("/api/traffic"),
      ),
    ).toBe(false);

    fireEvent.click(screen.getByRole("tab", { name: /Câmeras públicas/ }));
    await screen.findByRole("button", {
      name: "Selecionar no mapa Câmera pública de teste",
    });
    const cameraCalls = fetchMock.mock.calls.filter(([url]) =>
      String(url).startsWith("/api/cameras"),
    );
    expect(cameraCalls.map(([url]) => url)).toEqual([
      "/api/cameras?region=london",
    ]);
  });

  it("oculta aviões com leitura vencida e preserva rumo e velocidade iguais a zero", async () => {
    installFixtures();
    const { container } = render(<IntelligencePanel initialPlace={PLACE} />);
    fireEvent.click(screen.getByRole("tab", { name: /Aviões/ }));
    const current = await screen.findByRole("button", {
      name: "Selecionar no mapa ZERO001",
    });
    expect(screen.queryByText("VOO_VENCIDO")).toBeNull();
    expect(current.getAttribute("data-heading")).toBe("0");
    fireEvent.click(current);
    expect(screen.getByText("Velocidade").parentElement?.textContent).toContain(
      "0 km/h",
    );
    expect(screen.getByText("Rumo").parentElement?.textContent).toContain(
      "0 °",
    );
    expect(screen.getByText("Estado").parentElement?.textContent).toContain(
      "Em solo",
    );
    expect(container.querySelector(".intel-detail")?.textContent).toContain(
      "Referência de altitude: em solo",
    );
    fireEvent.click(screen.getByRole("button", { name: "GeoJSON" }));
    const exported = JSON.parse(vi.mocked(download).mock.calls[0][1]);
    expect(exported.features[0].properties.altitudeReference).toBe("ground");
    expect(exported.features[0].geometry.coordinates).toEqual([
      -38.4, -12.9, 0,
    ]);
  });

  it("carrega imagem e vídeo somente após selecionar uma câmera e mantém a origem pública", async () => {
    installFixtures();
    const { container } = render(<IntelligencePanel initialPlace={PLACE} />);
    fireEvent.click(screen.getByRole("tab", { name: /Câmeras públicas/ }));
    const point = await screen.findByRole("button", {
      name: "Selecionar no mapa Câmera pública de teste",
    });
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("video")).toBeNull();
    fireEvent.click(point);
    const image = screen.getByRole("img", {
      name: "Câmera pública: Câmera pública de teste",
    });
    expect(image.getAttribute("src")).toMatch(
      /^https:\/\/s3-eu-west-1\.amazonaws\.com\/jamcams\.tfl\.gov\.uk\/test\.jpg\?/,
    );
    const video = screen.getByLabelText(
      "Vídeo público: Câmera pública de teste",
    );
    expect(video.getAttribute("preload")).toBe("none");
    expect(video.hasAttribute("autoplay")).toBe(false);
    expect(
      screen
        .getByRole("link", { name: /Consultar fonte original/ })
        .getAttribute("href"),
    ).toBe(CAMERA_SOURCE);
    expect(
      screen.getByText(/A data de produção do quadro depende do provedor/),
    ).toBeTruthy();
    expect(screen.queryByText(/Imagem recebida às/)).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Fechar sinal selecionado" }),
    );
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("video")).toBeNull();
  });

  it("mantém uma interdição ativa de Londres mesmo quando a última alteração da fonte é antiga", async () => {
    const fetchMock = installFixtures();
    const { container } = render(<IntelligencePanel initialPlace={PLACE} />);
    fireEvent.click(screen.getByRole("tab", { name: /Trânsito/ }));
    const active = await screen.findByRole("button", {
      name: "Selecionar no mapa Interdição ativa de teste",
    });
    expect(
      fetchMock.mock.calls.some(
        ([url]) => url === "/api/traffic?region=london",
      ),
    ).toBe(true);
    expect(screen.getByLabelText("Centro do mapa de sinais").textContent).toBe(
      "51.5074,-0.1278",
    );
    fireEvent.click(active);
    const detail = container.querySelector(".intel-detail")!;
    expect(detail.textContent).toContain("Grave");
    expect(detail.textContent).toContain(
      "Interdição pública para obras de manutenção.",
    );
    expect(detail.textContent).not.toContain("km/h");
  });

  it("centraliza trânsito em Nova York, oculta leituras antigas e preserva geometria e unidade desconhecida", async () => {
    installFixtures();
    const { container } = render(<IntelligencePanel initialPlace={PLACE} />);
    fireEvent.click(screen.getByRole("tab", { name: /Trânsito/ }));
    fireEvent.change(
      screen.getByRole("combobox", { name: "Fonte de trânsito" }),
      { target: { value: "nyc" } },
    );
    const current = await screen.findByRole("button", {
      name: "Selecionar no mapa Trecho atual de teste",
    });
    expect(screen.getByLabelText("Centro do mapa de sinais").textContent).toBe(
      "40.7128,-74.006",
    );
    expect(screen.queryByText("TRECHO_VENCIDO")).toBeNull();
    fireEvent.click(current);
    expect(container.querySelector(".intel-detail")?.textContent).toContain(
      "35",
    );
    expect(container.querySelector(".intel-detail")?.textContent).toContain(
      "Não confirmada",
    );
    expect(container.querySelector(".intel-detail")?.textContent).not.toContain(
      "35 km/h",
    );
    fireEvent.click(screen.getByRole("button", { name: "GeoJSON" }));
    const [, content, contentType] = vi.mocked(download).mock.calls[0];
    const exported = JSON.parse(content);
    expect(contentType).toBe("application/geo+json");
    expect(exported.features).toHaveLength(1);
    expect(exported.features[0].geometry).toEqual({
      type: "LineString",
      coordinates: TRAFFIC_PATH,
    });
    expect(exported.features[0].properties.speed).toBeNull();
    expect(exported.features[0].properties.sourceSpeed).toBe(35);
    expect(exported.features[0].properties.sourceSpeedUnit).toBe("unknown");
    expect(exported.source.source).toBe("NYC DOT");
    expect(exported.source.fetchedAt).toBeTruthy();
  });

  it("exporta a altitude orbital em metros no terceiro eixo do GeoJSON", async () => {
    installFixtures();
    render(<IntelligencePanel initialPlace={PLACE} />);
    await screen.findByRole("button", {
      name: "Selecionar no globo ISS de teste",
    });
    await waitFor(() =>
      expect(
        (screen.getByRole("button", { name: "GeoJSON" }) as HTMLButtonElement)
          .disabled,
      ).toBe(false),
    );
    fireEvent.click(screen.getByRole("button", { name: "GeoJSON" }));
    const exported = JSON.parse(vi.mocked(download).mock.calls[0][1]);
    expect(exported.features[0].geometry).toEqual({
      type: "Point",
      coordinates: [-38.75, -12.5, 420125],
    });
    expect(exported.features[0].properties.altitude).toBe(420.125);
    expect(exported.features[0].properties.altitudeReference).toBe("geodetic");
    expect(exported.source.source).toBe("CelesTrak");
  });
});
