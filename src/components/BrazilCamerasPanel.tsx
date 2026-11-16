import { useEffect, useMemo, useState } from "react";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Bookmark,
  Building2,
  Camera,
  Check,
  ChevronRight,
  Compass,
  Database,
  Globe2,
  MapPin,
  Play,
  RefreshCw,
  Route,
  Search,
  ShieldCheck,
  Waves,
  X,
} from "lucide-react";
import WorldMap, { type MapPoint } from "./WorldMap";
import { download, number, useApi } from "../lib/api";
import "./BrazilCamerasPanel.css";

type Category = "municipal" | "traffic" | "highway" | "tourism";
export interface BrazilCameraSource {
  id: string;
  title: string;
  type: "directory" | "provider" | "camera";
  city: string;
  uf: string;
  country?: string;
  categories: Category[];
  sourceAuthority: string;
  sourceUrl: string;
  evidenceUrls: string[];
  verifiedOn: string;
  availability: { status: string; label: string; detail: string };
  access: string;
  embedPolicy: string;
  operatorPublishedUrl?: string;
  embed?: {
    kind: "iframe" | "youtube";
    url: string;
    operatorPublished: boolean;
  };
  lat?: number;
  lon?: number;
  coordinatePrecision?: string;
  coverage?: string;
}
const CATEGORIES = [
  {
    id: "municipal" as const,
    title: "Municipais",
    description: "Portais das cidades",
    icon: Building2,
  },
  {
    id: "traffic" as const,
    title: "Trânsito",
    description: "Vias e mobilidade",
    icon: Route,
  },
  {
    id: "highway" as const,
    title: "Rodovias",
    description: "Estradas e concessões",
    icon: Compass,
  },
  {
    id: "tourism" as const,
    title: "Turismo",
    description: "Orlas e paisagens",
    icon: Waves,
  },
];
const FAVORITES_KEY = "gvip-brazil-camera-favorites";
const BRAZIL_FOCUS = { lat: -14.2, lon: -51.9, zoom: 4, nonce: 0 };
const LAYERS = { infrastructure: true };
const normalize = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/\s+/g, " ")
    .trim();
const categoryLabel = (value: Category) =>
  CATEGORIES.find((category) => category.id === value)?.title || value;
function storedFavorites(): string[] {
  try {
    const data: unknown = JSON.parse(
      localStorage.getItem(FAVORITES_KEY) || "[]",
    );
    return Array.isArray(data)
      ? data.filter((id): id is string => typeof id === "string").slice(0, 100)
      : [];
  } catch {
    return [];
  }
}
function hasCoveragePoint(source: BrazilCameraSource) {
  return (
    source.coordinatePrecision === "coverage-center" &&
    typeof source.lat === "number" &&
    typeof source.lon === "number" &&
    Number.isFinite(source.lat) &&
    Number.isFinite(source.lon) &&
    Math.abs(source.lat) <= 90 &&
    Math.abs(source.lon) <= 180
  );
}
function trustedPlayerUrl(source: BrazilCameraSource | null) {
  if (
    !source ||
    source.embedPolicy !== "operator-published-player" ||
    source.embed?.operatorPublished !== true
  )
    return null;
  if (
    source.embed.kind === "iframe" &&
    source.embed.url === "https://obrasaovivo.sinfra.mt.gov.br/portao1.html"
  )
    return source.embed.url;
  if (
    source.embed.kind === "youtube" &&
    source.embed.url === "https://www.youtube-nocookie.com/embed/-Ju8wOmwhNs"
  )
    return source.embed.url;
  return null;
}
function dateLabel(value?: string) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return "Não informada";
  const date = new Date(value.length === 10 ? value + "T12:00:00Z" : value);
  return Number.isFinite(date.getTime())
    ? date.toLocaleDateString("pt-BR", { timeZone: "America/Bahia" })
    : "Não informada";
}

export default function BrazilCamerasPanel() {
  const catalog = useApi<BrazilCameraSource[]>("/api/brazil/cameras");
  const entries = catalog.data || [];
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [category, setCategory] = useState<Category | "">("");
  const [query, setQuery] = useState("");
  const [favorites, setFavorites] = useState<string[]>(storedFavorites);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loadedPlayerKey, setLoadedPlayerKey] = useState<string | null>(null);
  const [focus, setFocus] = useState(BRAZIL_FOCUS);
  const [notice, setNotice] = useState("");
  const visible = useMemo(
    () =>
      entries.filter(
        (source) =>
          (!uf || source.uf === uf) &&
          (!city || source.city === city) &&
          (!category || source.categories.includes(category)) &&
          (!onlyFavorites || favorites.includes(source.id)) &&
          (!query.trim() ||
            normalize(
              [
                source.title,
                source.city,
                source.uf,
                source.sourceAuthority,
                source.coverage,
                ...source.categories.map(categoryLabel),
              ]
                .filter(Boolean)
                .join(" "),
            ).includes(normalize(query))),
      ),
    [catalog.data, uf, city, category, query, onlyFavorites, favorites],
  );
  const selected = visible.find((source) => source.id === selectedId) || null;
  const ufs = [...new Set(entries.map((source) => source.uf))].sort();
  const cities = [
    ...new Set(
      entries
        .filter((source) => !uf || source.uf === uf)
        .map((source) => source.city),
    ),
  ].sort((a, b) => a.localeCompare(b, "pt-BR"));
  const points = useMemo<MapPoint[]>(
    () =>
      visible.filter(hasCoveragePoint).map((source) => ({
        id: source.id,
        title: source.title,
        lat: source.lat!,
        lon: source.lon!,
        kind: "infrastructure",
        icon: "camera",
        typeLabel: "Referência da área de cobertura",
        subtitle:
          source.city +
          " · " +
          source.uf +
          " · centro de cobertura, não posição de câmera",
        url: source.sourceUrl,
      })),
    [visible],
  );
  const playerUrl = trustedPlayerUrl(selected);
  const publishedPlayerCount = entries.filter((source) =>
    trustedPlayerUrl(source),
  ).length;
  useEffect(() => {
    setLoadedPlayerKey(null);
  }, [selectedId, playerUrl]);
  const savedCount = catalog.data
    ? entries.filter((source) => favorites.includes(source.id)).length
    : favorites.length;

  useEffect(() => {
    setSelectedId(null);
    setLoadedPlayerKey(null);
    setFocus({ ...BRAZIL_FOCUS, nonce: Date.now() });
  }, [uf, city, category, query, onlyFavorites]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 5000);
    return () => clearTimeout(timeout);
  }, [notice]);

  function select(source: BrazilCameraSource) {
    setLoadedPlayerKey(null);
    setSelectedId(source.id);
    if (hasCoveragePoint(source))
      setFocus({
        lat: source.lat!,
        lon: source.lon!,
        zoom: 7,
        nonce: Date.now(),
      });
  }
  function favorite(id: string) {
    const next = favorites.includes(id)
      ? favorites.filter((value) => value !== id)
      : [...favorites, id].slice(-100);
    setFavorites(next);
    try {
      localStorage.setItem(FAVORITES_KEY, JSON.stringify(next));
      setNotice(
        next.includes(id)
          ? "Fonte salva neste navegador."
          : "Fonte removida dos favoritos.",
      );
    } catch {
      setNotice(
        "Favoritos mantidos nesta sessão; o navegador bloqueou o armazenamento local.",
      );
    }
  }
  function resetFilters() {
    setUf("");
    setCity("");
    setCategory("");
    setQuery("");
    setOnlyFavorites(false);
    setSelectedId(null);
    setFocus({ ...BRAZIL_FOCUS, nonce: Date.now() });
  }
  function exportCatalog(format: "json" | "geojson") {
    const exportedAt = new Date().toISOString();
    const provenance = {
      exportedAt,
      countUnit: "catalog-entries",
      source: catalog.meta,
      filters: { uf, city, category, query, onlyFavorites },
    };
    const result =
      format === "geojson"
        ? {
            type: "FeatureCollection",
            ...provenance,
            geometryRole: "coverage-center",
            features: visible.filter(hasCoveragePoint).map((source) => ({
              type: "Feature",
              geometry: {
                type: "Point",
                coordinates: [source.lon, source.lat],
              },
              properties: {
                ...source,
                geometryRole: "coverage-center",
                representsIndividualCamera: false,
              },
            })),
          }
        : {
            ...provenance,
            catalogEntryCount: visible.length,
            individualCameraCount: visible.filter(
              (source) => source.type === "camera",
            ).length,
            publishedPlayerCount: visible.filter((source) =>
              trustedPlayerUrl(source),
            ).length,
            entries: visible,
          };
    download(
      "brazil-cameras-" + exportedAt.slice(0, 10) + "." + format,
      JSON.stringify(result, null, 2),
      format === "geojson" ? "application/geo+json" : "application/json",
    );
    setNotice(
      format === "geojson"
        ? "Áreas de cobertura exportadas com a origem dos dados."
        : "Catálogo de fontes exportado com os metadados.",
    );
  }

  return (
    <section className="brc-workspace" aria-label="Brazil Cameras">
      <header className="brc-heading">
        <div>
          <span className="eyebrow">
            <span className="status-dot" />
            BRASIL · FONTES PÚBLICAS
          </span>
          <h1>
            Brazil Cameras<span>.</span>
          </h1>
          <p>
            Portais públicos de câmeras, conectados ao território brasileiro.
          </p>
        </div>
        <div className="brc-actions">
          <button
            className="button secondary"
            onClick={catalog.refresh}
            aria-label="Atualizar catálogo de fontes"
          >
            <RefreshCw size={15} className={catalog.loading ? "spin" : ""} />
            Atualizar
          </button>
          <button
            className="button secondary"
            disabled={!points.length}
            onClick={() => exportCatalog("geojson")}
          >
            <Globe2 size={15} />
            GeoJSON
          </button>
          <button
            className="button primary"
            disabled={!visible.length}
            onClick={() => exportCatalog("json")}
          >
            <ArrowDownToLine size={15} />
            Exportar JSON
          </button>
        </div>
      </header>

      <div className="brc-overview">
        <div>
          <span className="brc-stat-icon">
            <Database size={20} />
          </span>
          <strong>{number(catalog.data?.length)}</strong>
          <span>
            fontes catalogadas<small>Portais e players publicados</small>
          </span>
        </div>
        <div>
          <span className="brc-stat-icon">
            <MapPin size={20} />
          </span>
          <strong>{catalog.data ? number(ufs.length) : "—"}</strong>
          <span>
            UFs representadas<small>Cobertura das fontes cadastradas</small>
          </span>
        </div>
        <button
          aria-pressed={onlyFavorites}
          onClick={() => setOnlyFavorites((value) => !value)}
        >
          <span className="brc-stat-icon">
            <Bookmark size={20} />
          </span>
          <strong>{savedCount}</strong>
          <span>
            fontes favoritas<small>Salvas neste navegador</small>
          </span>
          <ChevronRight size={15} />
        </button>
      </div>

      {publishedPlayerCount > 0 && (
        <p className="brc-published-note">
          <Play size={14} />
          <span>
            {publishedPlayerCount} players publicados pelos operadores ·
            carregamento opcional · reprodução não confirmada
          </span>
        </p>
      )}
      <div className="brc-category-grid" aria-label="Categorias de fontes">
        {CATEGORIES.map((item) => (
          <button
            key={item.id}
            className={category === item.id ? "selected" : ""}
            aria-pressed={category === item.id}
            onClick={() =>
              setCategory((value) => (value === item.id ? "" : item.id))
            }
          >
            <span className="brc-category-icon">
              <item.icon size={21} />
            </span>
            <span>
              <strong>{item.title}</strong>
              <small>{item.description}</small>
            </span>
            <b>
              {catalog.data
                ? entries.filter((source) =>
                    source.categories.includes(item.id),
                  ).length
                : "—"}
            </b>
          </button>
        ))}
      </div>

      <div className="brc-filters panel">
        <label>
          UF
          <select
            aria-label="UF das fontes"
            value={uf}
            onChange={(event) => {
              setUf(event.target.value);
              setCity("");
            }}
          >
            <option value="">Todas as UFs</option>
            {ufs.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label>
          Cidade / cobertura
          <select
            aria-label="Cidade de cobertura"
            value={city}
            onChange={(event) => setCity(event.target.value)}
          >
            <option value="">Todas as cidades</option>
            {cities.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </label>
        <label className="brc-query-label">
          Buscar fonte
          <div className="brc-query">
            <Search size={16} />
            <input
              aria-label="Buscar fontes públicas"
              placeholder="Cidade, operadora ou portal…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            {query && (
              <button
                aria-label="Limpar busca de fontes"
                onClick={() => setQuery("")}
              >
                <X size={14} />
              </button>
            )}
          </div>
        </label>
        <button
          className={
            "brc-favorites-filter " + (onlyFavorites ? "selected" : "")
          }
          aria-pressed={onlyFavorites}
          onClick={() => setOnlyFavorites((value) => !value)}
        >
          <Bookmark size={15} />
          Só favoritas
        </button>
      </div>

      {catalog.error && (
        <div className="source-warning brc-warning" role="alert">
          <ShieldCheck size={17} />
          <span>
            {catalog.error}
            {catalog.data
              ? " O último catálogo carregado continua disponível para consulta."
              : ""}
          </span>
          <button onClick={catalog.refresh}>Tentar novamente</button>
        </div>
      )}
      {catalog.meta?.stale && (
        <p className="brc-cache-note">
          Catálogo da última consulta armazenada. A disponibilidade atual das
          imagens depende de cada operadora.
        </p>
      )}

      <div className="brc-explore-grid">
        <section
          className="brc-map-panel panel"
          aria-label="Mapa das áreas de cobertura"
        >
          <header>
            <span>
              <MapPin size={18} />
              <strong>Fontes pelo território</strong>
            </span>
            <small>
              {number(catalog.data ? points.length : undefined)} referências de
              cobertura
            </small>
          </header>
          <div className="brc-map">
            <WorldMap
              points={points}
              layers={LAYERS}
              focus={focus}
              selectedId={selectedId}
              satellite={false}
              onSelect={(point) => {
                const source = visible.find((value) => value.id === point.id);
                if (source) select(source);
              }}
              onLocate={(lat, lon) =>
                setFocus({ lat, lon, zoom: focus.zoom, nonce: Date.now() })
              }
            />
          </div>
          <footer>
            <Compass size={14} />
            <span>
              Marcadores indicam centros de áreas de cobertura, não posições
              individuais de câmeras.
            </span>
          </footer>
        </section>
        <aside
          className="brc-detail panel"
          aria-label="Detalhes da fonte selecionada"
        >
          {selected ? (
            <>
              <div className="section-mini-heading">
                <span className="eyebrow">FONTE EM FOCO</span>
                <button
                  className="icon-button"
                  aria-label="Fechar detalhes da fonte"
                  onClick={() => setSelectedId(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <span className="brc-detail-region">
                {selected.city} · {selected.uf}
              </span>
              <h2>{selected.title}</h2>
              <p className="brc-authority">{selected.sourceAuthority}</p>
              <div className="brc-tags">
                {selected.categories.map((value) => (
                  <span key={value}>{categoryLabel(value)}</span>
                ))}
              </div>
              <div
                className={
                  "brc-access-box " +
                  (selected.availability.status === "page-verified"
                    ? ""
                    : "warning")
                }
              >
                <ShieldCheck size={20} />
                <div>
                  <strong>{selected.availability.label}</strong>
                  <p>{selected.availability.detail}</p>
                </div>
              </div>
              <dl className="brc-source-meta">
                <div>
                  <dt>Verificação da página</dt>
                  <dd>{dateLabel(selected.verifiedOn)}</dd>
                </div>
                <div>
                  <dt>Tipo de registro</dt>
                  <dd>
                    {selected.type === "directory"
                      ? "Diretório oficial"
                      : selected.type === "provider"
                        ? "Operadora / portal"
                        : "Câmera individual documentada"}
                  </dd>
                </div>
                <div>
                  <dt>Disponibilidade das imagens</dt>
                  <dd>Consultar na fonte original</dd>
                </div>
              </dl>
              {selected.coverage && (
                <p className="brc-coverage-description">{selected.coverage}</p>
              )}
              {playerUrl && (
                <section
                  className="brc-player-section"
                  aria-label="Player público da fonte"
                >
                  <div className="brc-player-heading">
                    <Play size={16} />
                    <strong>Player publicado pelo operador</strong>
                  </div>
                  <p>
                    Reprodução e transmissão ao vivo não confirmadas. O player é
                    carregado somente por sua escolha.
                  </p>
                  {loadedPlayerKey === selected.id + "|" + playerUrl ? (
                    <>
                      <iframe
                        className="brc-public-player"
                        src={playerUrl}
                        title={"Player público: " + selected.title}
                        sandbox="allow-scripts allow-same-origin allow-presentation"
                        allow="encrypted-media; picture-in-picture"
                        allowFullScreen
                        referrerPolicy="strict-origin-when-cross-origin"
                        loading="lazy"
                      />
                      <button
                        className="brc-unload-player"
                        onClick={() => setLoadedPlayerKey(null)}
                      >
                        <X size={13} />
                        Fechar player
                      </button>
                    </>
                  ) : (
                    <button
                      className="button secondary brc-load-player"
                      onClick={() =>
                        setLoadedPlayerKey(selected.id + "|" + playerUrl)
                      }
                    >
                      <Play size={15} />
                      Carregar player público
                    </button>
                  )}
                </section>
              )}
              <a
                className="button primary brc-open-source"
                href={selected.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Abrir portal oficial <ArrowUpRight size={16} />
              </a>
              <button
                className="button secondary brc-save-source"
                aria-pressed={favorites.includes(selected.id)}
                onClick={() => favorite(selected.id)}
              >
                <Bookmark
                  size={15}
                  fill={
                    favorites.includes(selected.id) ? "currentColor" : "none"
                  }
                />
                {favorites.includes(selected.id)
                  ? "Remover dos favoritos"
                  : "Salvar fonte"}
              </button>
              <p className="brc-external-note">
                {playerUrl
                  ? "O player é publicado pelo operador. O portal oficial permanece disponível se a reprodução não abrir."
                  : "Visualização na página da operadora. O catálogo não incorpora imagens sem permissão de exibição confirmada."}
              </p>
              {selected.evidenceUrls.length > 0 && (
                <div className="brc-evidence">
                  <span>REFERÊNCIAS DOCUMENTAIS</span>
                  {selected.evidenceUrls.map((url, index) => (
                    <a key={url} href={url} target="_blank" rel="noreferrer">
                      Referência oficial {index + 1}
                      <ArrowUpRight size={12} />
                    </a>
                  ))}
                </div>
              )}
            </>
          ) : (
            <div className="brc-detail-empty">
              <div>
                <Camera size={35} />
              </div>
              <span className="eyebrow">ESCOLHA UMA PERSPECTIVA</span>
              <h2>O Brasil, pela fonte.</h2>
              <p>
                Selecione um portal no mapa ou no catálogo para consultar a
                cobertura, a operadora e o acesso oficial.
              </p>
              <span className="brc-detail-rule" />
              <p className="brc-documentation-note">
                <ShieldCheck size={17} />
                Página verificada e transmissão disponível são informações
                distintas.
              </p>
            </div>
          )}
        </aside>
      </div>

      <section className="brc-catalog panel">
        <header>
          <div>
            <span className="eyebrow">ACESSO DIRETO À ORIGEM</span>
            <h2>
              Catálogo de fontes públicas{" "}
              <span>{catalog.data ? visible.length : "—"}</span>
            </h2>
            <p>
              Catálogo de portais, diretórios e players publicados; o total não
              representa uma contagem de câmeras ativas.
            </p>
          </div>
          {(uf || city || category || query || onlyFavorites) && (
            <button className="button secondary" onClick={resetFilters}>
              <X size={14} />
              Limpar filtros
            </button>
          )}
        </header>
        <div className="brc-source-grid">
          {visible.map((source) => (
            <article
              key={source.id}
              className={
                "brc-source-card " +
                (selectedId === source.id ? "selected" : "")
              }
            >
              <button
                className="brc-card-main"
                aria-label={"Ver detalhes de " + source.title}
                onClick={() => select(source)}
              >
                <span className="brc-card-top">
                  <span>{source.uf}</span>
                  <Camera size={18} />
                </span>
                <strong>{source.title}</strong>
                <span className="brc-card-authority">
                  {source.sourceAuthority}
                </span>
                <span className="brc-card-location">
                  <MapPin size={12} />
                  {source.city} · {source.uf}
                </span>
                <span className="brc-card-category">
                  {source.categories.map(categoryLabel).join(" · ")}
                </span>
                <span
                  className={
                    "brc-card-verification " +
                    (source.availability.status === "page-verified"
                      ? ""
                      : "warning")
                  }
                >
                  <ShieldCheck size={12} />
                  {source.availability.label}
                </span>
              </button>
              <footer>
                <button
                  aria-label={
                    (favorites.includes(source.id) ? "Remover " : "Salvar ") +
                    source.title +
                    " nos favoritos"
                  }
                  aria-pressed={favorites.includes(source.id)}
                  onClick={() => favorite(source.id)}
                >
                  <Bookmark
                    size={14}
                    fill={
                      favorites.includes(source.id) ? "currentColor" : "none"
                    }
                  />
                </button>
                <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                  Portal oficial <ArrowUpRight size={13} />
                </a>
              </footer>
            </article>
          ))}
          {!visible.length && (
            <div className="brc-empty" role="status">
              <Camera size={28} />
              <strong>
                {catalog.loading
                  ? "Carregando o catálogo…"
                  : catalog.error
                    ? "Catálogo temporariamente indisponível"
                    : "Nenhuma fonte para estes filtros"}
              </strong>
              <p>
                {catalog.loading
                  ? "Consultando as referências públicas cadastradas."
                  : catalog.error
                    ? "Use a opção de tentar novamente para consultar o servidor."
                    : "Experimente outra UF, categoria ou termo de busca."}
              </p>
              {!catalog.loading && !catalog.error && (
                <button className="button secondary" onClick={resetFilters}>
                  Limpar filtros
                </button>
              )}
            </div>
          )}
        </div>
        <footer className="brc-catalog-footer">
          <span>
            <Database size={13} />
            {catalog.data ? visible.length : "—"} de{" "}
            {catalog.data ? entries.length : "—"} fontes catalogadas
          </span>
          <span>
            Verificação documental ·{" "}
            {dateLabel(
              typeof catalog.meta?.sourceCheckedAt === "string"
                ? catalog.meta.sourceCheckedAt
                : undefined,
            )}
          </span>
        </footer>
      </section>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{notice}</span>
          <button
            aria-label="Fechar aviso do catálogo"
            onClick={() => setNotice("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </section>
  );
}
