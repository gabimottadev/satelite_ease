import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import BrazilCamerasPanel, {
  type BrazilCameraSource,
} from "./BrazilCamerasPanel";
import { download } from "../lib/api";
import type { MapFocus, MapPoint } from "./WorldMap";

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
    <div aria-label="Mapa de cobertura de teste">
      <output aria-label="Referências de cobertura">{points.length}</output>
      <output aria-label="Centro de cobertura">
        {focus.lat},{focus.lon}
      </output>
      {points.map((point) => (
        <button
          key={point.id}
          aria-label={"Selecionar cobertura " + point.title}
          onClick={() => onSelect(point)}
        >
          {point.typeLabel}: {point.subtitle}
        </button>
      ))}
    </div>
  ),
}));
vi.mock("../lib/api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../lib/api")>()),
  download: vi.fn(),
}));

const SOURCES: BrazilCameraSource[] = [
  {
    id: "praia-grande",
    title: "Praia Grande · portal municipal",
    type: "directory",
    city: "Praia Grande",
    uf: "SP",
    country: "BR",
    categories: ["municipal", "traffic", "tourism"],
    sourceAuthority: "Prefeitura de Praia Grande",
    sourceUrl: "https://cameras.praiagrande.sp.gov.br/aovivo/",
    evidenceUrls: ["https://www2.praiagrande.sp.gov.br/noticia/id/60851"],
    verifiedOn: "2026-11-15",
    availability: {
      status: "page-verified",
      label: "Página pública verificada",
      detail: "Página consultada; reprodução das imagens não testada.",
    },
    access: "public-page",
    embedPolicy: "external-only-unverified",
    lat: -24.0089,
    lon: -46.4125,
    coordinatePrecision: "coverage-center",
    coverage: "Vistas públicas selecionadas do município.",
  },
  {
    id: "cet-sp",
    title: "São Paulo · câmeras CET",
    type: "directory",
    city: "São Paulo",
    uf: "SP",
    categories: ["municipal", "traffic"],
    sourceAuthority: "Companhia de Engenharia de Tráfego",
    sourceUrl: "https://cameras.cetsp.com.br/View/Cam.aspx",
    evidenceUrls: ["https://www.cetsp.com.br/consultas/cameras-cet.aspx"],
    verifiedOn: "2026-11-15",
    availability: {
      status: "service-warning",
      label: "Portal com aviso de serviço",
      detail: "O portal informa indisponibilidade das imagens.",
    },
    access: "public-page",
    embedPolicy: "external-only-unverified",
  },
  {
    id: "der-pr",
    title: "Paraná · portal rodoviário",
    type: "provider",
    city: "Curitiba",
    uf: "PR",
    categories: ["highway"],
    sourceAuthority: "Departamento de Estradas de Rodagem",
    sourceUrl: "https://www.der.pr.gov.br/",
    evidenceUrls: ["https://www.der.pr.gov.br/"],
    verifiedOn: "2026-11-15",
    availability: {
      status: "page-verified",
      label: "Página pública verificada",
      detail: "Referência oficial consultada.",
    },
    access: "public-page",
    embedPolicy: "external-only-unverified",
  },
];
function response(ok = true, sources: BrazilCameraSource[] = SOURCES) {
  return {
    ok,
    status: ok ? 200 : 503,
    json: async () =>
      ok
        ? {
            data: sources,
            meta: {
              source: "Catálogo de fontes públicas brasileiras",
              sourceUrl: "/api/brazil/cameras",
              fetchedAt: "2026-11-15T12:00:00Z",
              cached: false,
              stale: false,
              sourceCheckedAt: "2026-11-15",
              countUnit: "catalog-entries",
              individualCameraCount: sources.filter(
                (source) => source.type === "camera",
              ).length,
              publishedPlayerCount: sources.filter(
                (source) => source.embed?.operatorPublished,
              ).length,
            },
          }
        : { error: { message: "Falha temporária do catálogo." } },
  } as Response;
}
function installApi() {
  const fetchMock = vi.fn(async (url: RequestInfo | URL) => {
    if (String(url) !== "/api/brazil/cameras")
      throw new Error("Consulta inesperada: " + String(url));
    return response();
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
beforeEach(() => {
  localStorage.clear();
  vi.mocked(download).mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("Brazil Cameras · catálogo público", () => {
  it("distingue portais de câmeras individuais e mostra cobertura sem incorporar mídia não autorizada", async () => {
    const fetchMock = installApi();
    const { container } = render(<BrazilCamerasPanel />);
    expect(
      screen.getByRole("button", {
        name: /Municipais.*Portais das cidades.*—/,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", { name: "Catálogo de fontes públicas —" }),
    ).toBeTruthy();
    await screen.findByRole("button", {
      name: "Ver detalhes de Praia Grande · portal municipal",
    });
    expect(screen.getByLabelText("Referências de cobertura").textContent).toBe(
      "1",
    );
    const marker = screen.getByRole("button", {
      name: "Selecionar cobertura Praia Grande · portal municipal",
    });
    expect(marker.textContent).toContain("Referência da área de cobertura");
    expect(marker.textContent).toContain("não posição de câmera");
    fireEvent.click(marker);
    expect(
      screen.getByRole("heading", { name: "Praia Grande · portal municipal" }),
    ).toBeTruthy();
    expect(screen.getByText("Diretório oficial")).toBeTruthy();
    expect(screen.getByText("15/11/2026")).toBeTruthy();
    expect(screen.getByText("Consultar na fonte original")).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: "Abrir portal oficial" })
        .getAttribute("href"),
    ).toBe(SOURCES[0].sourceUrl);
    expect(
      screen
        .getByRole("link", { name: "Referência oficial 1" })
        .getAttribute("href"),
    ).toBe(SOURCES[0].evidenceUrls[0]);
    expect(container.querySelector("iframe,img,video")).toBeNull();
    expect(fetchMock.mock.calls).toHaveLength(1);
    expect(
      screen.getByText(
        "Catálogo de portais, diretórios e players publicados; o total não representa uma contagem de câmeras ativas.",
      ),
    ).toBeTruthy();
  });

  it("combina filtros e busca sem acentos e limpa a seleção ao mudar o recorte", async () => {
    installApi();
    render(<BrazilCamerasPanel />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ver detalhes de Praia Grande · portal municipal",
      }),
    );
    fireEvent.change(screen.getByRole("combobox", { name: "UF das fontes" }), {
      target: { value: "PR" },
    });
    expect(
      screen.queryByRole("heading", {
        name: "Praia Grande · portal municipal",
      }),
    ).toBeNull();
    expect(
      screen.queryByRole("button", {
        name: "Ver detalhes de Praia Grande · portal municipal",
      }),
    ).toBeNull();
    expect(
      screen.getByRole("button", {
        name: "Ver detalhes de Paraná · portal rodoviário",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Limpar filtros" }));
    fireEvent.change(
      screen.getByRole("textbox", { name: "Buscar fontes públicas" }),
      { target: { value: "  sao   paulo  " } },
    );
    expect(
      screen.getByRole("button", {
        name: "Ver detalhes de São Paulo · câmeras CET",
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "Ver detalhes de Praia Grande · portal municipal",
      }),
    ).toBeNull();
    expect(
      (screen.getByRole("button", { name: "GeoJSON" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.change(
      screen.getByRole("textbox", { name: "Buscar fontes públicas" }),
      { target: { value: "" } },
    );
    fireEvent.click(
      screen.getByRole("button", { name: /Turismo.*Orlas e paisagens/ }),
    );
    expect(
      screen.getByRole("button", {
        name: "Ver detalhes de Praia Grande · portal municipal",
      }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", {
        name: "Ver detalhes de São Paulo · câmeras CET",
      }),
    ).toBeNull();
  });

  it("salva fontes e exporta somente referências de cobertura, com unidades e origem explícitas", async () => {
    installApi();
    render(<BrazilCamerasPanel />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Salvar Praia Grande · portal municipal nos favoritos",
      }),
    );
    expect(
      JSON.parse(localStorage.getItem("gvip-brazil-camera-favorites") || "[]"),
    ).toEqual(["praia-grande"]);
    fireEvent.click(screen.getByRole("button", { name: "Só favoritas" }));
    expect(
      screen.queryByRole("button", {
        name: "Ver detalhes de São Paulo · câmeras CET",
      }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "GeoJSON" }));
    const geojson = JSON.parse(vi.mocked(download).mock.calls[0][1]);
    expect(geojson.features).toHaveLength(1);
    expect(geojson.features[0].geometry).toEqual({
      type: "Point",
      coordinates: [-46.4125, -24.0089],
    });
    expect(geojson.features[0].properties.geometryRole).toBe("coverage-center");
    expect(geojson.features[0].properties.representsIndividualCamera).toBe(
      false,
    );
    expect(geojson.features[0].properties.sourceUrl).toBe(SOURCES[0].sourceUrl);
    fireEvent.click(screen.getByRole("button", { name: "Exportar JSON" }));
    const json = JSON.parse(vi.mocked(download).mock.calls[1][1]);
    expect(json.countUnit).toBe("catalog-entries");
    expect(json.catalogEntryCount).toBe(1);
    expect(json.individualCameraCount).toBe(0);
    expect(json.entries[0].evidenceUrls).toEqual(SOURCES[0].evidenceUrls);
  });

  it("preserva o último catálogo durante uma falha de atualização e permite nova tentativa", async () => {
    const fetchMock = installApi();
    fetchMock
      .mockResolvedValueOnce(response())
      .mockResolvedValueOnce(response(false))
      .mockResolvedValueOnce(response());
    render(<BrazilCamerasPanel />);
    fireEvent.click(
      await screen.findByRole("button", {
        name: "Ver detalhes de Praia Grande · portal municipal",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Atualizar catálogo de fontes" }),
    );
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "O último catálogo carregado continua disponível",
    );
    expect(
      screen.getByRole("heading", { name: "Praia Grande · portal municipal" }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", {
        name: "Ver detalhes de Paraná · portal rodoviário",
      }),
    ).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Tentar novamente" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(
      screen.getByRole("heading", { name: "Praia Grande · portal municipal" }),
    ).toBeTruthy();
    expect(fetchMock.mock.calls).toHaveLength(3);
  });
});

describe("Brazil Cameras · players publicados", () => {
  it("carrega só os dois players autorizados por escolha explícita e descarrega ao trocar fonte, filtro ou desmontar", async () => {
    const sinfra: BrazilCameraSource = {
      ...SOURCES[0],
      id: "sinfra-portao-inferno",
      title: "Sinfra MT · player público",
      type: "camera",
      city: "Cuiabá",
      uf: "MT",
      lat: undefined,
      lon: undefined,
      coordinatePrecision: undefined,
      sourceAuthority: "Sinfra MT",
      sourceUrl: "https://obrasaovivo.sinfra.mt.gov.br/portao1.html",
      embedPolicy: "operator-published-player",
      embed: {
        kind: "iframe",
        url: "https://obrasaovivo.sinfra.mt.gov.br/portao1.html",
        operatorPublished: true,
      },
    };
    const macuco: BrazilCameraSource = {
      ...sinfra,
      id: "macuco-yucuma",
      title: "Macuco RS · player público",
      city: "Santa Maria",
      uf: "RS",
      sourceAuthority: "Operadora Macuco",
      sourceUrl: "https://www.youtube.com/watch?v=-Ju8wOmwhNs",
      embed: {
        kind: "youtube",
        url: "https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs",
        operatorPublished: true,
      },
    };
    const invalid: BrazilCameraSource = {
      ...sinfra,
      id: "invalid-player",
      title: "Origem não validada",
      embed: {
        kind: "iframe",
        url: "https://untrusted.example/player",
        operatorPublished: true,
      },
    };
    const unpublished: BrazilCameraSource = {
      ...macuco,
      id: "unpublished-player",
      title: "Player sem publicação confirmada",
      embed: { ...macuco.embed!, operatorPublished: false },
    };
    installApi().mockResolvedValueOnce(
      response(true, [...SOURCES, sinfra, macuco, invalid, unpublished]),
    );
    const { container, unmount } = render(<BrazilCamerasPanel />);
    const sinfraCard = await screen.findByRole("button", {
      name: "Ver detalhes de Sinfra MT · player público",
    });
    expect(container.querySelector("iframe")).toBeNull();
    expect(screen.getByLabelText("Referências de cobertura").textContent).toBe(
      "1",
    );
    expect(
      screen.getByText(/^2 players publicados pelos operadores/),
    ).toBeTruthy();
    fireEvent.click(sinfraCard);
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Carregar player público" }),
    );
    const frame = screen.getByTitle(
      "Player público: Sinfra MT · player público",
    );
    expect(frame.getAttribute("src")).toBe(sinfra.embed!.url);
    expect(frame.getAttribute("sandbox")).toBe(
      "allow-scripts allow-same-origin allow-presentation",
    );
    expect(frame.getAttribute("allow")).toBe(
      "encrypted-media; picture-in-picture",
    );
    expect(frame.hasAttribute("allowfullscreen")).toBe(true);
    expect(frame.getAttribute("allow")).not.toMatch(
      /autoplay|microphone|camera/,
    );
    expect(
      screen
        .getByRole("link", { name: "Abrir portal oficial" })
        .getAttribute("href"),
    ).toBe(sinfra.sourceUrl);

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Macuco RS · player público",
      }),
    );
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", { name: "Carregar player público" }),
    );
    const youtube = screen.getByTitle(
      "Player público: Macuco RS · player público",
    );
    expect(youtube.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs",
    );
    expect(youtube.getAttribute("src")).not.toContain("autoplay");
    fireEvent.change(
      screen.getByRole("textbox", { name: "Buscar fontes públicas" }),
      { target: { value: "câmeras cet" } },
    );
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.change(
      screen.getByRole("textbox", { name: "Buscar fontes públicas" }),
      { target: { value: "" } },
    );

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Origem não validada",
      }),
    );
    expect(
      screen.queryByRole("button", { name: "Carregar player público" }),
    ).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();
    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Player sem publicação confirmada",
      }),
    );
    expect(
      screen.queryByRole("button", { name: "Carregar player público" }),
    ).toBeNull();
    expect(container.querySelector("iframe")).toBeNull();

    fireEvent.click(
      screen.getByRole("button", {
        name: "Ver detalhes de Macuco RS · player público",
      }),
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Carregar player público" }),
    );
    expect(container.querySelector("iframe")).toBeTruthy();
    unmount();
    expect(container.querySelector("iframe")).toBeNull();
  });
});
