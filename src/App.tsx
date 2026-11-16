import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Camera,
  ShieldHalf,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpRight,
  Bookmark,
  Building2,
  Check,
  ChevronRight,
  Cloud,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Compass,
  Crosshair,
  Database,
  Droplets,
  Earth,
  Expand,
  Eye,
  Flame,
  Globe2,
  Layers3,
  LoaderCircle,
  MapPin,
  Menu,
  Moon,
  Radio,
  RefreshCw,
  Satellite,
  Search,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Snowflake,
  Sun,
  Trash2,
  Wind,
  X,
} from "lucide-react";
import WorldMap, { type MapFocus, type MapPoint } from "./components/WorldMap";
import Dialog from "./components/Dialog";
import BrazilPanel from "./components/BrazilPanel";
import IntelligencePanel from "./components/IntelligencePanel";
import GlobalIntelligencePanel from "./components/GlobalIntelligencePanel";
import BrazilCamerasPanel from "./components/BrazilCamerasPanel";
import {
  clock,
  download,
  number,
  relativeTime,
  useApi,
  weatherLabel,
} from "./lib/api";
import type {
  AirQuality,
  Earthquake,
  Infrastructure,
  Iss,
  NaturalEvent,
  Place,
  Source,
  Weather,
} from "./types";

type View =
  | "overview"
  | "events"
  | "infrastructure"
  | "brazil"
  | "intelligence"
  | "global"
  | "brazil-cameras";
const DEFAULT_PLACE: Place = {
  name: "Salvador",
  admin1: "Bahia",
  country: "Brasil",
  lat: -12.9714,
  lon: -38.5014,
};
const INITIAL_FOCUS = { lat: -8, lon: -40, zoom: 3 };
const KIND_LABEL = {
  earthquake: "Terremoto",
  event: "Evento natural",
  iss: "Estação espacial",
  infrastructure: "Infraestrutura",
};
const CATEGORY: Record<string, string> = {
  Wildfires: "Incêndio florestal",
  "Severe Storms": "Tempestade severa",
  Volcanoes: "Vulcão",
  "Sea and Lake Ice": "Gelo marinho",
  Floods: "Inundação",
  Drought: "Seca",
  "Dust and Haze": "Poeira e névoa",
  Landslides: "Deslizamento",
  Earthquakes: "Terremoto",
  Snow: "Neve",
  "Temperature Extremes": "Temperatura extrema",
};

function storedPlaces(): Place[] {
  try {
    const value = JSON.parse(localStorage.getItem("od-favorites") || "[]");
    return Array.isArray(value)
      ? value
          .filter(
            (p) =>
              typeof p.name === "string" &&
              Number.isFinite(p.lat) &&
              Number.isFinite(p.lon),
          )
          .slice(0, 12)
      : [];
  } catch {
    return [];
  }
}

export default function App() {
  const [view, setView] = useState<View>("global");
  const isWorkspaceView =
    view === "global" || view === "brazil-cameras" || view === "intelligence";
  const [place, setPlace] = useState<Place>(DEFAULT_PLACE);
  const [focus, setFocus] = useState<MapFocus>(INITIAL_FOCUS);
  const [layers, setLayers] = useState<Record<string, boolean>>({
    earthquake: true,
    event: true,
    iss: true,
    infrastructure: false,
  });
  const [satellite, setSatellite] = useState(false);
  const [selected, setSelected] = useState<MapPoint | null>(null);
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [modal, setModal] = useState<"sources" | "export" | "settings" | null>(
    null,
  );
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [minMag, setMinMag] = useState(-10);
  const [radius, setRadius] = useState(3500);
  const [eventType, setEventType] = useState("all");
  const [eventLimit, setEventLimit] = useState(80);
  const [favorites, setFavorites] = useState<Place[]>(storedPlaces);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState("");
  const [now, setNow] = useState(new Date());
  const mapRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const quake = useApi<Earthquake[]>(
    "/api/earthquakes",
    autoRefresh ? 60_000 : 0,
  );
  const events = useApi<NaturalEvent[]>(
    "/api/events",
    autoRefresh ? 300_000 : 0,
  );
  const iss = useApi<Iss>("/api/iss", autoRefresh ? 30_000 : 0);
  const coordQuery = `lat=${place.lat.toFixed(4)}&lon=${place.lon.toFixed(4)}`;
  const weather = useApi<Weather>(
    `/api/weather?${coordQuery}`,
    autoRefresh ? 600_000 : 0,
  );
  const air = useApi<AirQuality>(
    `/api/air-quality?${coordQuery}`,
    autoRefresh ? 900_000 : 0,
  );
  const infrastructureEnabled =
    view === "infrastructure" || layers.infrastructure;
  const infra = useApi<Infrastructure[]>(
    infrastructureEnabled
      ? `/api/infrastructure?${coordQuery}&radius=${radius}`
      : null,
  );
  const sources = useApi<Source[]>("/api/sources");
  const geocode = useApi<Place[]>(
    debouncedQuery.length >= 2
      ? `/api/geocode?q=${encodeURIComponent(debouncedQuery)}`
      : null,
  );
  const issAge = iss.data
    ? now.getTime() - Date.parse(iss.data.timestamp)
    : Infinity;
  const issPosition =
    iss.data && issAge >= -60000 && issAge <= 120000 ? iss.data : null;
  const issError =
    iss.data && !issPosition
      ? "Posição orbital vencida. Aguardando uma nova leitura da fonte."
      : iss.error;
  const resources = [
    { label: "USGS", ...quake },
    { label: "NASA EONET", ...events },
    { label: "ISS", ...iss, error: issError },
    { label: "Clima", ...weather },
    { label: "Qualidade do ar", ...air },
    ...(infrastructureEnabled ? [{ label: "Overpass", ...infra }] : []),
  ];
  const loading = resources.some((r) => r.loading);
  const problems = resources.filter((r) => r.error || r.meta?.stale);
  const readyCount = resources.filter(
    (r) => r.data !== null && !r.meta?.stale && !r.error,
  ).length;
  const current = weather.data?.current;

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query.trim()), 450);
    return () => clearTimeout(timer);
  }, [query]);
  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(""), 4500);
    return () => clearTimeout(timer);
  }, [toast]);
  useEffect(() => {
    function key(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        setShowSearch(true);
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);

  const points = useMemo<MapPoint[]>(
    () => [
      ...(quake.data || [])
        .filter((q) => (q.magnitude ?? 0) >= minMag)
        .map((q) => ({
          ...q,
          magnitude: q.magnitude ?? undefined,
          kind: "earthquake" as const,
          subtitle: `Magnitude ${number(q.magnitude, 1)} · ${number(q.depth, 1)} km de profundidade`,
        })),
      ...(events.data || []).map((e) => ({
        ...e,
        kind: "event" as const,
        category: e.categories.map((c) => CATEGORY[c] || c).join(", "),
        subtitle: e.categories.map((c) => CATEGORY[c] || c).join(", "),
      })),
      ...(issPosition
        ? [
            {
              id: "iss",
              title: "Estação Espacial Internacional",
              lat: issPosition.lat,
              lon: issPosition.lon,
              kind: "iss" as const,
              subtitle: `${number(issPosition.altitude, 1)} km de altitude`,
              url: "https://wheretheiss.at/",
            },
          ]
        : []),
      ...(infra.data || []).map((i) => ({
        ...i,
        kind: "infrastructure" as const,
      })),
    ],
    [quake.data, events.data, issPosition, infra.data, minMag],
  );
  useEffect(() => {
    setSelected((previous) =>
      previous
        ? points.find((p) => p.id === previous.id && layers[p.kind]) || null
        : null,
    );
  }, [points, layers]);
  useEffect(() => {
    if (modal === "sources") sources.refresh();
  }, [modal, sources.refresh]);
  const searchCurrent =
    query.trim() === debouncedQuery && !geocode.loading && !geocode.error;
  const visiblePoints = points.filter((p) => layers[p.kind]);
  const feed = [
    ...(quake.data || [])
      .filter((q) => layers.earthquake && (q.magnitude ?? 0) >= minMag)
      .map((q) => ({
        ...q,
        kind: "earthquake" as const,
        date: q.time,
        category: `Magnitude ${number(q.magnitude, 1)}`,
      })),
    ...(events.data || [])
      .filter(() => layers.event)
      .map((e) => ({
        ...e,
        kind: "event" as const,
        category: e.categories.map((c) => CATEGORY[c] || c).join(", "),
      })),
  ]
    .filter((e) => eventType === "all" || e.kind === eventType)
    .sort((a, b) => Date.parse(b.date) - Date.parse(a.date));

  function locate(next: Place, zoom = 11) {
    if (isWorkspaceView) setView("overview");
    setPlace(next);
    setFocus({ ...next, zoom, nonce: Date.now() });
    setSelected(null);
    setQuery("");
    setShowSearch(false);
  }
  function locateCoordinates(lat: number, lon: number) {
    locate({ name: "Ponto selecionado", lat, lon }, focus.zoom ?? 7);
  }
  function selectPoint(point: MapPoint) {
    if (!point) return;
    if (!layers[point.kind])
      setLayers((previous) => ({ ...previous, [point.kind]: true }));
    if ((mapRef.current?.getBoundingClientRect().top ?? 0) < -100)
      mapRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setSelected(point);
    setFocus({
      lat: point.lat,
      lon: point.lon,
      zoom: point.kind === "infrastructure" ? 14 : point.kind === "iss" ? 4 : 6,
      nonce: Date.now(),
    });
  }
  function toggleLayer(kind: string) {
    setLayers((previous) => ({ ...previous, [kind]: !previous[kind] }));
    if (kind === "infrastructure" && !layers.infrastructure)
      setFocus({ ...place, zoom: 13, nonce: Date.now() });
  }
  function refresh() {
    resources.forEach((r) => r.refresh());
    setToast(
      "Consultando as fontes. Os intervalos de cache de cada API são respeitados.",
    );
  }
  function changeView(next: View) {
    setView(next);
    setMenuOpen(false);
    if (next === "infrastructure") {
      setLayers((l) => ({ ...l, infrastructure: true }));
      setFocus({ ...place, zoom: 13, nonce: Date.now() });
    }
  }
  function favorite() {
    const exists = favorites.some(
      (p) =>
        Math.abs(p.lat - place.lat) < 0.0001 &&
        Math.abs(p.lon - place.lon) < 0.0001,
    );
    const next = exists
      ? favorites.filter(
          (p) =>
            Math.abs(p.lat - place.lat) >= 0.0001 ||
            Math.abs(p.lon - place.lon) >= 0.0001,
        )
      : [...favorites, place].slice(-12);
    setFavorites(next);
    try {
      localStorage.setItem("od-favorites", JSON.stringify(next));
      setToast(
        exists
          ? "Local removido dos favoritos."
          : "Local salvo neste navegador.",
      );
    } catch {
      setToast("Seu navegador não permitiu salvar o favorito.");
    }
  }
  function geolocate() {
    if (!navigator.geolocation)
      return setToast("Geolocalização não está disponível neste navegador.");
    navigator.geolocation.getCurrentPosition(
      (position) =>
        locate({
          name: "Minha localização",
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        }),
      () =>
        setToast(
          "Não foi possível acessar a localização. Você pode buscar uma cidade ou clicar no mapa.",
        ),
      { timeout: 12000, maximumAge: 300000 },
    );
  }
  async function toggleFullscreen() {
    try {
      if (
        document.fullscreenElement &&
        typeof document.exitFullscreen === "function"
      ) {
        await document.exitFullscreen();
      } else if (
        mapRef.current &&
        typeof mapRef.current.requestFullscreen === "function"
      ) {
        await mapRef.current.requestFullscreen();
      } else {
        setToast("Este navegador não permite tela cheia.");
      }
    } catch {
      setToast("Este navegador não permite tela cheia.");
    }
  }
  function exportData(format: "geojson" | "csv" | "json") {
    const date = new Date().toISOString();
    const name = `olho-de-deus-${date.slice(0, 10)}`;
    const provenance = resources
      .filter((r) => r.meta)
      .map((r) => ({ dataset: r.label, ...r.meta }));
    if (format === "geojson")
      download(
        `${name}.geojson`,
        JSON.stringify(
          {
            type: "FeatureCollection",
            exportedAt: date,
            sources: provenance,
            features: visiblePoints.map((p) => ({
              type: "Feature",
              geometry: { type: "Point", coordinates: [p.lon, p.lat] },
              properties: { ...p, lat: undefined, lon: undefined },
            })),
          },
          null,
          2,
        ),
        "application/geo+json",
      );
    if (format === "csv") {
      const escape = (v: unknown) => {
        let s = String(v ?? "");
        if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
      };
      download(
        `${name}.csv`,
        "\uFEFF" +
          [
            [
              "id",
              "tipo",
              "titulo",
              "latitude",
              "longitude",
              "magnitude",
              "categoria",
              "url",
              "fonte",
              "url_fonte",
              "consultado_em",
              "desatualizado",
              "exportado_em",
            ],
            ...visiblePoints.map((p) => {
              const meta =
                p.kind === "earthquake"
                  ? quake.meta
                  : p.kind === "event"
                    ? events.meta
                    : p.kind === "iss"
                      ? iss.meta
                      : infra.meta;
              return [
                p.id,
                KIND_LABEL[p.kind],
                p.title,
                p.lat,
                p.lon,
                p.magnitude,
                p.category,
                p.url,
                meta?.source,
                meta?.sourceUrl,
                meta?.fetchedAt,
                meta?.stale,
                date,
              ];
            }),
          ]
            .map((row) => row.map(escape).join(";"))
            .join("\r\n"),
        "text/csv;charset=utf-8",
      );
    }
    if (format === "json")
      download(
        `${name}.json`,
        JSON.stringify(
          {
            exportedAt: date,
            location: place,
            sources: provenance,
            filters: { layers, minMagnitude: minMag },
            points: visiblePoints,
            weather: weather.data,
            airQuality: air.data,
          },
          null,
          2,
        ),
      );
    setModal(null);
    setToast(
      `Arquivo ${format.toUpperCase()} exportado com ${visiblePoints.length} pontos visíveis.`,
    );
  }
  function findMunicipality(name: string) {
    setView("overview");
    setQuery(name.split(",")[0]);
    setShowSearch(true);
    setToast("Selecione a cidade nos resultados para confirmar a localização.");
    window.requestAnimationFrame(() => searchRef.current?.focus());
  }

  const isFavorite = favorites.some(
    (p) =>
      Math.abs(p.lat - place.lat) < 0.0001 &&
      Math.abs(p.lon - place.lon) < 0.0001,
  );
  const selectedQuake =
    selected?.kind === "earthquake"
      ? quake.data?.find((q) => q.id === selected.id)
      : null;
  const selectedEvent =
    selected?.kind === "event"
      ? events.data?.find((e) => e.id === selected.id)
      : null;
  const aqi = air.data?.current.us_aqi;
  const aqiLabel =
    aqi === undefined || aqi === null
      ? "Sem leitura"
      : aqi <= 50
        ? "Boa"
        : aqi <= 100
          ? "Moderada"
          : aqi <= 150
            ? "Sensíveis: atenção"
            : aqi <= 200
              ? "Insalubre"
              : aqi <= 300
                ? "Muito insalubre"
                : "Perigosa";
  const forecast = weather.data?.daily;
  const nav = [
    { id: "overview" as const, icon: Earth, name: "Visão geral" },
    {
      id: "intelligence" as const,
      icon: Satellite,
      name: "Globo e sinais ao vivo",
    },
    { id: "events" as const, icon: Activity, name: "Eventos naturais" },
    { id: "infrastructure" as const, icon: Building2, name: "Infraestrutura" },
    { id: "brazil" as const, icon: Compass, name: "Explorar o Brasil" },
  ];

  return (
    <div className="app-shell platform-shell">
      {menuOpen && (
        <button
          className="mobile-scrim"
          onClick={() => setMenuOpen(false)}
          aria-label="Fechar navegação"
        />
      )}
      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <a
          href="#"
          className="brand"
          onClick={(e) => {
            e.preventDefault();
            changeView("global");
          }}
        >
          <span className="brand-symbol">
            <Eye size={26} />
          </span>
          <span>
            GLOBAL VISUAL<small>INTELLIGENCE PLATFORM</small>
          </span>
        </a>
        <div className="workspace-tag">
          <span className="status-dot" />
          Brasil + Internacional<span className="tag-version">v1.0</span>
        </div>
        <div className="platform-workspaces" aria-label="Espaços da plataforma">
          <button
            className={view !== "brazil-cameras" ? "selected" : ""}
            aria-pressed={view !== "brazil-cameras"}
            onClick={() => changeView("global")}
          >
            <ShieldHalf size={18} />
            <span>
              GLOBAL INTELLIGENCE<small>Honeypots · OffSeq · Eventos</small>
            </span>
            <ChevronRight size={12} />
          </button>
          <button
            className={view === "brazil-cameras" ? "selected brazil" : "brazil"}
            aria-pressed={view === "brazil-cameras"}
            onClick={() => changeView("brazil-cameras")}
          >
            <Camera size={18} />
            <span>
              BRAZIL CAMERAS<small>Municipais · Trânsito · Turismo</small>
            </span>
            <ChevronRight size={12} />
          </button>
        </div>
        <div className="nav-label">MONITORAMENTO E TERRITÓRIO</div>
        <nav aria-label="Navegação principal">
          {nav.map((item) => (
            <button
              key={item.id}
              className={`nav-item ${view === item.id ? "active" : ""}`}
              onClick={() => changeView(item.id)}
            >
              <item.icon size={18} />
              <span>{item.name}</span>
              {view === item.id && <span className="nav-active-dot" />}
            </button>
          ))}
        </nav>
        <div className="sidebar-divider" />
        <div className="nav-label label-with-action">
          LOCAIS SALVOS
          <button aria-label="Salvar local atual" onClick={favorite}>
            <Bookmark size={14} />
          </button>
        </div>
        <button className="saved-place" onClick={() => locate(DEFAULT_PLACE)}>
          <MapPin size={15} />
          <span>Salvador, Brasil</span>
          <span className="small-dot" />
        </button>
        {favorites.length ? (
          favorites.map((p, i) => (
            <button
              className="saved-place"
              key={`${p.lat}-${p.lon}-${i}`}
              onClick={() => locate(p)}
            >
              <Bookmark size={14} />
              <span>{p.name}</span>
              <ChevronRight size={12} />
            </button>
          ))
        ) : (
          <p className="sidebar-hint">
            Salve os lugares que você quer acompanhar.
          </p>
        )}
        <button
          className="sidebar-discover"
          onClick={() => {
            changeView("intelligence");
            setFocus({ lat: 12, lon: 0, zoom: 2, nonce: Date.now() });
          }}
        >
          <div className="orbit-art">
            <Globe2 size={44} />
            <span />
            <i />
          </div>
          <strong>Uma visão mais ampla.</strong>
          <span>Explore os sinais do planeta.</span>
          <small>
            Abrir mapa global <ArrowUpRight size={14} />
          </small>
        </button>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setModal("sources")}>
            <Database size={17} />
            <span>Fontes de dados</span>
            <ArrowUpRight size={14} />
          </button>
          <button className="nav-item" onClick={() => setModal("settings")}>
            <Settings2 size={17} />
            <span>Preferências</span>
          </button>
          <div className="public-note">
            <ShieldCheck size={15} />
            <span>Dados públicos. Conhecimento aberto.</span>
          </div>
        </div>
      </aside>

      <div className="main-shell">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMenuOpen(true)}
              aria-label="Abrir navegação"
            >
              <Menu size={21} />
            </button>
            <span className="breadcrumb-icon">
              <Layers3 size={17} />
            </span>
            <span>Observatório</span>
            <ChevronRight size={13} />
            <strong>
              {view === "global"
                ? "Global Intelligence"
                : view === "brazil-cameras"
                  ? "Brazil Cameras"
                  : nav.find((n) => n.id === view)?.name}
            </strong>
          </div>
          <div className="topbar-right">
            <span className="system-state">
              <span
                className={`status-dot ${isWorkspaceView ? "neutral" : problems.length ? "amber" : ""}`}
              />
              {isWorkspaceView
                ? "Fontes por módulo"
                : loading
                  ? "Sincronizando fontes"
                  : problems.length
                    ? `${problems.length} fonte(s) com aviso`
                    : "Fontes conectadas"}
            </span>
            <span className="topbar-separator" />
            <time>
              {now.toLocaleTimeString("pt-BR", { timeZone: "America/Bahia" })}
              <small>BRT</small>
            </time>
            <button
              className="avatar"
              onClick={() => setModal("settings")}
              aria-label="Abrir preferências"
            >
              OD
            </button>
          </div>
        </header>

        <main>
          {view !== "brazil-cameras" && (
            <section className="page-heading">
              <div>
                <div className="eyebrow">
                  <span />
                  DADOS ABERTOS. NOVAS PERSPECTIVAS.
                </div>
                <h1>
                  {view === "global"
                    ? "Global Visual Intelligence Platform"
                    : view === "intelligence"
                      ? "Além do horizonte."
                      : view === "infrastructure"
                        ? "Conexões que movem cidades."
                        : view === "events"
                          ? "O planeta está em movimento."
                          : view === "brazil"
                            ? "Um país de possibilidades."
                            : "O mundo, sob um novo olhar."}
                </h1>
                <p>
                  {view === "global"
                    ? "Brasil + Internacional · inteligência pública, contexto global e fontes visuais."
                    : view === "intelligence"
                      ? "Explore órbitas, aeronaves, câmeras públicas e o pulso das cidades."
                      : view === "infrastructure"
                        ? "Explore equipamentos públicos e serviços ao redor de um ponto."
                        : view === "brazil"
                          ? "Conheça estados e municípios com dados públicos oficiais."
                          : "Conecte os sinais. Entenda o que acontece ao seu redor."}
                </p>
              </div>
              {!isWorkspaceView && (
                <div className="page-actions">
                  <button
                    className="button secondary refresh-button"
                    onClick={refresh}
                    aria-label="Atualizar dados"
                  >
                    <RefreshCw size={15} className={loading ? "spin" : ""} />
                    <span>Atualizar</span>
                  </button>
                  <button
                    className="button primary"
                    onClick={() => setModal("export")}
                  >
                    <ArrowDownToLine size={16} />
                    Exportar dados
                  </button>
                </div>
              )}
            </section>
          )}

          {!isWorkspaceView && (
            <div className="stats-grid">
              <Stat
                icon={<Activity size={19} />}
                color="amber"
                title="Atividade sísmica"
                value={number(quake.data?.length)}
                suffix="eventos"
                detail="Registrados nas últimas 24 horas"
                source="USGS"
                loading={quake.loading}
                error={quake.error}
                onClick={() => {
                  setEventType("earthquake");
                  changeView("events");
                }}
              />
              <Stat
                icon={<Flame size={19} />}
                color="coral"
                title="Eventos naturais"
                value={number(events.data?.length)}
                suffix="em aberto"
                detail="Até 60 registros do catálogo NASA"
                source="NASA EONET"
                loading={events.loading}
                error={events.error}
                onClick={() => {
                  setEventType("event");
                  changeView("events");
                }}
              />
              <Stat
                icon={<Satellite size={19} />}
                color="cyan"
                title="Estação espacial"
                value={number(issPosition?.altitude, 1)}
                suffix="km"
                detail={
                  issPosition
                    ? `Velocidade ${number(issPosition.velocity)} km/h`
                    : "Aguardando posição orbital"
                }
                source="ISS"
                loading={iss.loading}
                error={issError}
                onClick={() => {
                  const point = points.find((p) => p.kind === "iss");
                  if (point) {
                    setView("overview");
                    setLayers((l) => ({ ...l, iss: true }));
                    selectPoint(point);
                  } else setToast("A posição da ISS ainda está indisponível.");
                }}
              />
              <Stat
                icon={<CloudSun size={19} />}
                color="mint"
                title={`Clima em ${place.name}`}
                value={number(current?.temperature_2m, 1)}
                suffix="°C"
                detail={
                  current
                    ? weatherLabel(current.weather_code)
                    : "Aguardando condições locais"
                }
                source="OPEN-METEO"
                loading={weather.loading}
                error={weather.error}
                onClick={() =>
                  document
                    .getElementById("local-panel")
                    ?.scrollIntoView({ behavior: "smooth", block: "center" })
                }
              />
            </div>
          )}

          {!isWorkspaceView && problems.length > 0 && (
            <div className="source-warning">
              <Radio size={16} />
              <span>
                {problems.map((p) => p.label).join(", ")}:{" "}
                {problems.some((p) => p.meta?.stale)
                  ? "há dados da última consulta em cache."
                  : "consulta temporariamente indisponível."}{" "}
                As demais fontes continuam disponíveis.
              </span>
              <button onClick={() => setModal("sources")}>
                Ver fontes <ArrowUpRight size={13} />
              </button>
            </div>
          )}

          {view === "global" ? (
            <GlobalIntelligencePanel
              autoRefresh={autoRefresh}
              onExploreWorld={() => changeView("events")}
              onOpenBrazil={() => changeView("brazil-cameras")}
            />
          ) : view === "brazil-cameras" ? (
            <BrazilCamerasPanel />
          ) : view === "intelligence" ? (
            <IntelligencePanel
              initialPlace={place}
              autoRefresh={autoRefresh}
              onAutoRefreshChange={setAutoRefresh}
            />
          ) : view === "brazil" ? (
            <BrazilPanel onLocate={findMunicipality} />
          ) : (
            <>
              <div className="observation-grid">
                <section
                  className="map-panel panel"
                  ref={mapRef}
                  aria-label="Mapa de monitoramento"
                >
                  <div className="map-heading">
                    <div className="map-title">
                      <Globe2 size={19} />
                      <h2>
                        {view === "infrastructure"
                          ? "Infraestrutura da região"
                          : "Panorama global"}
                      </h2>
                      <span className="live-badge">
                        <span />
                        {autoRefresh ? "ATUALIZAÇÃO AUTO" : "PAUSADO"}
                      </span>
                    </div>
                    <div className="map-heading-actions">
                      <span>{number(visiblePoints.length)} pontos</span>
                      <button
                        className="icon-button"
                        aria-label="Expandir mapa"
                        onClick={() => void toggleFullscreen()}
                      >
                        <Expand size={16} />
                      </button>
                    </div>
                  </div>
                  <div className="map-stage">
                    <WorldMap
                      points={points}
                      layers={layers}
                      focus={focus}
                      selectedId={selected?.id || null}
                      onSelect={selectPoint}
                      onLocate={locateCoordinates}
                      satellite={satellite}
                    />
                    <div className="map-top-controls">
                      <div className="map-search">
                        <Search size={17} />
                        <input
                          ref={searchRef}
                          aria-label="Buscar cidade no mapa"
                          value={query}
                          placeholder="Buscar uma cidade…"
                          onFocus={() => setShowSearch(true)}
                          onChange={(e) => {
                            setQuery(e.target.value);
                            setShowSearch(true);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Escape") setShowSearch(false);
                            if (
                              e.key === "Enter" &&
                              searchCurrent &&
                              geocode.data?.[0]
                            )
                              locate(geocode.data[0]);
                          }}
                        />
                        {query ? (
                          <button
                            aria-label="Limpar busca"
                            onClick={() => {
                              setQuery("");
                              setShowSearch(false);
                            }}
                          >
                            <X size={14} />
                          </button>
                        ) : (
                          <kbd>⌘ K</kbd>
                        )}
                        {showSearch && query.trim().length >= 2 && (
                          <div className="search-results">
                            {!searchCurrent && !geocode.error ? (
                              <div className="search-hint">
                                <LoaderCircle size={16} className="spin" />
                                Buscando cidades…
                              </div>
                            ) : geocode.error ? (
                              <div className="search-hint">{geocode.error}</div>
                            ) : geocode.data?.length ? (
                              geocode.data.map((p, i) => (
                                <button
                                  key={`${p.id}-${i}`}
                                  onClick={() => locate(p)}
                                >
                                  <MapPin size={16} />
                                  <span>
                                    <strong>{p.name}</strong>
                                    <small>
                                      {[p.admin1, p.country]
                                        .filter(Boolean)
                                        .join(", ")}
                                    </small>
                                  </span>
                                  <ArrowUpRight size={14} />
                                </button>
                              ))
                            ) : (
                              <div className="search-hint">
                                Nenhuma cidade encontrada.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                      <div className="map-tools">
                        <button
                          aria-label="Visão global"
                          title="Visão global"
                          onClick={() =>
                            setFocus({
                              lat: 12,
                              lon: 0,
                              zoom: 2,
                              nonce: Date.now(),
                            })
                          }
                        >
                          <Globe2 size={18} />
                        </button>
                        <button
                          aria-label="Usar minha localização"
                          title="Minha localização"
                          onClick={geolocate}
                        >
                          <Crosshair size={18} />
                        </button>
                      </div>
                    </div>
                    <div className="map-mode">
                      <button
                        className={!satellite ? "active" : ""}
                        onClick={() => setSatellite(false)}
                      >
                        Mapa
                      </button>
                      <button
                        className={satellite ? "active" : ""}
                        onClick={() => setSatellite(true)}
                      >
                        <Satellite size={13} />
                        Satélite
                      </button>
                    </div>
                  </div>
                  <div className="map-bottom">
                    <div className="layer-controls">
                      <span className="layers-label">
                        <Layers3 size={14} />
                        Camadas
                      </span>
                      {[
                        {
                          key: "earthquake",
                          label: "Terremotos",
                          color: "amber",
                        },
                        {
                          key: "event",
                          label: "Eventos naturais",
                          color: "coral",
                        },
                        { key: "iss", label: "ISS", color: "cyan" },
                        {
                          key: "infrastructure",
                          label: "Infraestrutura",
                          color: "mint",
                        },
                      ].map((l) => (
                        <button
                          key={l.key}
                          aria-pressed={layers[l.key]}
                          className={`layer-chip ${layers[l.key] ? "enabled" : ""}`}
                          onClick={() => toggleLayer(l.key)}
                        >
                          <span className={`legend-dot ${l.color}`} />
                          {l.label}
                          {layers[l.key] && <Check size={11} />}
                        </button>
                      ))}
                    </div>
                    <span className="map-help">
                      Clique no mapa para explorar uma região
                    </span>
                  </div>
                </section>

                <aside className="detail-column" id="local-panel">
                  {selected ? (
                    <section
                      className={`selection-panel panel ${selected.kind}`}
                    >
                      <div className="section-mini-heading">
                        <span className="eyebrow">PONTO EM OBSERVAÇÃO</span>
                        <button
                          className="icon-button"
                          aria-label="Fechar detalhes do ponto"
                          onClick={() => setSelected(null)}
                        >
                          <X size={16} />
                        </button>
                      </div>
                      <span className={`selection-type ${selected.kind}`}>
                        {KIND_LABEL[selected.kind]}
                      </span>
                      <h2>{selected.title}</h2>
                      <p>{selected.subtitle || selected.category}</p>
                      <div className="selection-coords">
                        <MapPin size={14} />
                        {selected.lat.toFixed(4)}, {selected.lon.toFixed(4)}
                      </div>
                      {selectedQuake && (
                        <div className="detail-metrics">
                          <div>
                            <small>Magnitude</small>
                            <strong>
                              {number(selectedQuake.magnitude, 1)}
                            </strong>
                          </div>
                          <div>
                            <small>Profundidade</small>
                            <strong>
                              {number(selectedQuake.depth, 1)} <em>km</em>
                            </strong>
                          </div>
                          <div>
                            <small>Registrado</small>
                            <strong className="metric-small">
                              {relativeTime(selectedQuake.time)}
                            </strong>
                          </div>
                        </div>
                      )}
                      {selected.kind === "iss" && issPosition && (
                        <p className="selection-date">
                          Posição da fonte: {clock(issPosition.timestamp)} BRT ·
                          há {Math.max(0, Math.floor(issAge / 1000))} s
                        </p>
                      )}
                      {selectedEvent && (
                        <p className="selection-date">
                          Última geometria:{" "}
                          {new Date(selectedEvent.date).toLocaleDateString(
                            "pt-BR",
                          )}
                        </p>
                      )}
                      {selected.url && (
                        <a
                          className="text-link"
                          href={selected.url}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Consultar fonte original <ArrowUpRight size={14} />
                        </a>
                      )}
                      <button
                        className="button secondary full-width"
                        onClick={() => {
                          const next = {
                            name: selected.title,
                            lat: selected.lat,
                            lon: selected.lon,
                          };
                          setPlace(next);
                          setSelected(null);
                        }}
                      >
                        Ver clima deste ponto <CloudSun size={15} />
                      </button>
                    </section>
                  ) : (
                    <section className="weather-panel panel">
                      <div className="section-mini-heading">
                        <span className="eyebrow">SEU PONTO DE OBSERVAÇÃO</span>
                        <button
                          className={`icon-button ${isFavorite ? "favorite-active" : ""}`}
                          onClick={favorite}
                          aria-label={
                            isFavorite
                              ? "Remover local dos favoritos"
                              : "Salvar local nos favoritos"
                          }
                        >
                          <Bookmark
                            size={16}
                            fill={isFavorite ? "currentColor" : "none"}
                          />
                        </button>
                      </div>
                      <div className="location-title">
                        <MapPin size={16} />
                        <h2>{place.name}</h2>
                      </div>
                      <div className="location-subtitle">
                        {[place.admin1, place.country]
                          .filter(Boolean)
                          .join(", ") ||
                          `${place.lat.toFixed(3)}°, ${place.lon.toFixed(3)}°`}
                      </div>
                      <div className="temperature-row">
                        <div>
                          <strong>
                            {number(current?.temperature_2m)}
                            <sup>°</sup>
                          </strong>
                          <span>
                            {current
                              ? weatherLabel(current.weather_code)
                              : weather.loading
                                ? "Consultando clima…"
                                : "Clima indisponível"}
                          </span>
                        </div>
                        <div className="weather-art">
                          <WeatherGlyph
                            code={current?.weather_code}
                            isDay={current?.is_day}
                            size={62}
                          />
                        </div>
                      </div>
                      <div className="weather-metrics">
                        <div>
                          <Wind size={15} />
                          <span>Vento</span>
                          <strong>
                            {number(current?.wind_speed_10m, 1)}{" "}
                            <small>km/h</small>
                          </strong>
                        </div>
                        <div>
                          <Droplets size={15} />
                          <span>Umidade</span>
                          <strong>
                            {number(current?.relative_humidity_2m)}
                            <small>%</small>
                          </strong>
                        </div>
                        <div>
                          <CloudSun size={15} />
                          <span>Sensação</span>
                          <strong>
                            {number(current?.apparent_temperature)}
                            <small>°C</small>
                          </strong>
                        </div>
                      </div>
                      <div className="forecast-row">
                        {forecast?.time.slice(0, 5).map((day, i) => (
                          <div key={day}>
                            <span>
                              {i === 0
                                ? "Hoje"
                                : new Date(`${day}T12:00:00`)
                                    .toLocaleDateString("pt-BR", {
                                      weekday: "short",
                                    })
                                    .replace(".", "")}
                            </span>
                            <WeatherGlyph
                              code={forecast.weather_code?.[i]}
                              size={18}
                            />
                            <strong>
                              {number(forecast.temperature_2m_max[i])}°
                            </strong>
                            <small>
                              {number(forecast.temperature_2m_min[i])}°
                            </small>
                          </div>
                        )) || (
                          <p className="muted">
                            {weather.error || "Previsão carregando…"}
                          </p>
                        )}
                      </div>
                      <div className="weather-credit">
                        <a
                          href="https://open-meteo.com/"
                          target="_blank"
                          rel="noreferrer"
                        >
                          Open-Meteo · CC BY 4.0
                        </a>
                        <span>
                          {clock(weather.meta?.fetchedAt)} BRT
                          {weather.meta?.stale ? " · cache antigo" : ""}
                        </span>
                      </div>
                    </section>
                  )}

                  <section className="air-panel panel">
                    <div className="section-mini-heading">
                      <span className="eyebrow">QUALIDADE DO AR</span>
                      <Wind size={16} />
                    </div>
                    <p className="air-location">
                      <MapPin size={11} />
                      {place.name}
                    </p>
                    <div className="air-main">
                      <strong>
                        {number(aqi)}
                        <small>US AQI</small>
                      </strong>
                      <span
                        className={`aqi-badge ${typeof aqi === "number" && aqi > 100 ? "aqi-warning" : ""}`}
                      >
                        {aqiLabel}
                      </span>
                    </div>
                    <div className="aqi-scale">
                      {typeof aqi === "number" && Number.isFinite(aqi) && (
                        <span
                          style={{
                            left: `${Math.min(100, Math.max(0, (aqi || 0) / 3))}%`,
                          }}
                        />
                      )}
                    </div>
                    <div className="air-details">
                      <span>
                        PM2.5{" "}
                        <strong>{number(air.data?.current.pm2_5, 1)}</strong>{" "}
                        µg/m³
                      </span>
                      <span>
                        PM10{" "}
                        <strong>{number(air.data?.current.pm10, 1)}</strong>{" "}
                        µg/m³
                      </span>
                    </div>
                    {air.error && <p className="inline-error">{air.error}</p>}
                    <a
                      className="air-credit"
                      href="https://open-meteo.com/en/docs/air-quality-api"
                      target="_blank"
                      rel="noreferrer"
                    >
                      Open-Meteo · CAMS · dados modelados{" "}
                      <ArrowUpRight size={11} />
                    </a>
                  </section>
                </aside>
              </div>

              {view === "infrastructure" ? (
                <section className="events-panel panel">
                  <div className="section-heading">
                    <div>
                      <div className="heading-with-icon">
                        <Building2 size={18} />
                        <h2>Equipamentos públicos próximos</h2>
                      </div>
                      <p>
                        Registros colaborativos do OpenStreetMap ao redor de{" "}
                        {place.name}.
                      </p>
                    </div>
                    <label className="compact-select">
                      Raio
                      <select
                        value={radius}
                        onChange={(e) => setRadius(Number(e.target.value))}
                      >
                        <option value={1500}>1,5 km</option>
                        <option value={3500}>3,5 km</option>
                        <option value={5000}>5 km</option>
                        <option value={10000}>10 km</option>
                      </select>
                    </label>
                  </div>
                  {infra.loading && !infra.data ? (
                    <div className="empty-state">
                      <LoaderCircle className="spin" />
                      <span>Consultando a infraestrutura da região…</span>
                    </div>
                  ) : infra.error ? (
                    <div className="error-box">
                      {infra.error}
                      <button onClick={infra.refresh}>Tentar novamente</button>
                    </div>
                  ) : (
                    <div className="infrastructure-grid">
                      {infra.data?.map((i) => (
                        <button
                          className="infrastructure-card"
                          key={i.id}
                          onClick={() =>
                            selectPoint({ ...i, kind: "infrastructure" })
                          }
                        >
                          <span className="infrastructure-icon">
                            <Building2 size={19} />
                          </span>
                          <span>
                            <strong>{i.title}</strong>
                            <small>
                              {i.category} · {i.subtitle}
                            </small>
                          </span>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                      {infra.data?.length === 0 && (
                        <div className="empty-state">
                          Nenhum equipamento cadastrado neste raio. Experimente
                          outro local ou amplie o raio.
                        </div>
                      )}
                    </div>
                  )}
                  <div className="panel-footer">
                    <a
                      href="https://www.openstreetmap.org/copyright"
                      target="_blank"
                      rel="noreferrer"
                    >
                      © OpenStreetMap contributors · ODbL
                    </a>
                    <span>
                      {infra.meta?.truncated
                        ? "Amostra de até 150 registros da área; lista não exaustiva."
                        : `${number(infra.data?.length)} registros · cobertura colaborativa`}
                    </span>
                  </div>
                </section>
              ) : (
                <section className="events-panel panel">
                  <div className="section-heading">
                    <div>
                      <div className="heading-with-icon">
                        <Radio size={18} />
                        <h2>Sinais do planeta</h2>
                        <span className="count-badge">
                          {number(feed.length)}
                        </span>
                      </div>
                      <p>
                        Acompanhe os registros mais recentes das fontes
                        conectadas.
                      </p>
                    </div>
                    <div className="feed-filters">
                      <div className="segmented">
                        <button
                          className={eventType === "all" ? "active" : ""}
                          onClick={() => setEventType("all")}
                        >
                          Todos
                        </button>
                        <button
                          className={eventType === "earthquake" ? "active" : ""}
                          onClick={() => setEventType("earthquake")}
                        >
                          Sísmicos
                        </button>
                        <button
                          className={eventType === "event" ? "active" : ""}
                          onClick={() => setEventType("event")}
                        >
                          Naturais
                        </button>
                      </div>
                      <label className="magnitude-filter">
                        <SlidersHorizontal size={13} />
                        <select
                          aria-label="Magnitude mínima dos terremotos"
                          value={minMag}
                          onChange={(e) => setMinMag(Number(e.target.value))}
                        >
                          <option value={-10}>Todas magnitudes</option>
                          <option value={2.5}>Magnitude ≥ 2,5</option>
                          <option value={4.5}>Magnitude ≥ 4,5</option>
                          <option value={6}>Magnitude ≥ 6,0</option>
                        </select>
                      </label>
                    </div>
                  </div>
                  <div className="event-table">
                    <div className="event-table-header">
                      <span>EVENTO / LOCALIZAÇÃO</span>
                      <span>CATEGORIA</span>
                      <span>REGISTRO</span>
                      <span>FONTE</span>
                      <span />
                    </div>
                    {feed
                      .slice(0, view === "events" ? eventLimit : 5)
                      .map((e) => (
                        <button
                          key={e.id}
                          className="event-row"
                          onClick={() =>
                            selectPoint(points.find((p) => p.id === e.id)!)
                          }
                        >
                          <span className="event-name">
                            <span className={`event-icon ${e.kind}`}>
                              {e.kind === "earthquake" ? (
                                <Activity size={17} />
                              ) : (
                                <Flame size={17} />
                              )}
                            </span>
                            <span>
                              <strong>{e.title}</strong>
                              <small>
                                {Math.abs(e.lat).toFixed(2)}°{" "}
                                {e.lat < 0 ? "S" : "N"} ·{" "}
                                {Math.abs(e.lon).toFixed(2)}°{" "}
                                {e.lon < 0 ? "O" : "L"}
                              </small>
                            </span>
                          </span>
                          <span className={`event-category ${e.kind}`}>
                            {e.category}
                          </span>
                          <span className="event-time">
                            {relativeTime(e.date)}
                          </span>
                          <span className="event-source">
                            {e.kind === "earthquake" ? "USGS" : "NASA EONET"}
                          </span>
                          <ArrowUpRight size={16} />
                        </button>
                      ))}
                    {!feed.length && (
                      <div className="empty-state">
                        {quake.loading || events.loading ? (
                          <>
                            <LoaderCircle className="spin" />
                            Conectando às fontes públicas…
                          </>
                        ) : (
                          "Nenhum registro disponível para os filtros atuais."
                        )}
                      </div>
                    )}
                  </div>
                  <div className="panel-footer">
                    <span>
                      <span className="status-dot" />
                      Eventos da fonte original · horários em BRT
                    </span>
                    {view === "overview" ? (
                      <button onClick={() => changeView("events")}>
                        Ver todos os eventos <ArrowRight size={14} />
                      </button>
                    ) : (
                      <span>
                        Mostrando {Math.min(eventLimit, feed.length)} de{" "}
                        {feed.length} registros
                        {eventLimit < feed.length && (
                          <button
                            onClick={() => setEventLimit((limit) => limit + 80)}
                          >
                            Carregar mais <ArrowRight size={14} />
                          </button>
                        )}
                      </span>
                    )}
                  </div>
                </section>
              )}
            </>
          )}
          {!isWorkspaceView && (
            <footer className="page-footer">
              <span>
                <Eye size={14} /> Olho de Deus <i /> Um observatório de dados
                abertos.
              </span>
              <button onClick={() => setModal("sources")}>
                <span
                  className={`status-dot ${problems.length ? "amber" : ""}`}
                />
                {readyCount}/{resources.length} fontes disponíveis{" "}
                <ArrowUpRight size={12} />
              </button>
            </footer>
          )}
        </main>
      </div>

      {toast && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{toast}</span>
          <button onClick={() => setToast("")} aria-label="Fechar aviso">
            <X size={15} />
          </button>
        </div>
      )}
      {modal === "export" && (
        <Dialog title="Exportar uma perspectiva" onClose={() => setModal(null)}>
          <p className="dialog-description">
            Baixe os {number(visiblePoints.length)} pontos das camadas ativas.
            As exportações refletem os dados disponíveis e os filtros atuais.
          </p>
          <div className="export-options">
            {[
              {
                format: "geojson" as const,
                title: "GeoJSON",
                detail: "Pontos e fontes para QGIS, mapas e análises.",
              },
              {
                format: "csv" as const,
                title: "CSV",
                detail: "Tabela de pontos para Excel e planilhas.",
              },
              {
                format: "json" as const,
                title: "JSON completo",
                detail:
                  "Pontos, clima, qualidade do ar e metadados das fontes.",
              },
            ].map((f) => (
              <button
                key={f.format}
                disabled={!visiblePoints.length}
                onClick={() => exportData(f.format)}
              >
                <span className="export-icon">
                  <ArrowDownToLine size={21} />
                </span>
                <span>
                  <strong>{f.title}</strong>
                  <small>{f.detail}</small>
                </span>
                <ArrowUpRight size={17} />
              </button>
            ))}
          </div>
          {!visiblePoints.length && (
            <p className="stale-note">
              Aguarde uma fonte responder ou ative uma camada com dados.
            </p>
          )}
        </Dialog>
      )}
      {modal === "sources" && (
        <Dialog
          title="De onde vem cada sinal"
          onClose={() => setModal(null)}
          wide
        >
          <p className="dialog-description">
            Consultas a serviços públicos, sem chave de API. Cada fonte tem seu
            próprio ritmo de atualização e disponibilidade.
          </p>
          <div className="source-grid">
            {sources.data?.map((s) => {
              const r = resources.find(
                (r) =>
                  r.meta?.source.toLowerCase().includes(s.id.toLowerCase()) ||
                  s.name.toLowerCase().includes(r.label.toLowerCase()),
              );
              return (
                <a
                  className="source-card"
                  key={s.id}
                  href={s.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  <div>
                    <Database size={18} />
                    <ArrowUpRight size={16} />
                  </div>
                  <h3>{s.name}</h3>
                  <p>{s.license}</p>
                  <small>
                    {s.status === "catalog"
                      ? "Catálogo de páginas; transmissão não verificada"
                      : s.status === "online"
                        ? "Fonte respondeu à última consulta"
                        : s.status === "unavailable"
                          ? "Fonte temporariamente indisponível"
                          : "Aguardando primeira consulta"}
                  </small>
                  <small>
                    Cache:{" "}
                    {s.refreshSeconds < 60
                      ? `${s.refreshSeconds}s`
                      : `${number(s.refreshSeconds / 60)} min`}
                  </small>
                  {r?.meta && (
                    <small>
                      Consulta: {clock(r.meta.fetchedAt)} BRT
                      {r.meta.stale ? " · cache antigo" : ""}
                    </small>
                  )}
                </a>
              );
            }) || <p>{sources.error || "Carregando catálogo de fontes…"}</p>}
          </div>
          <div className="source-status-list">
            {resources.map((r) => (
              <div key={r.label}>
                <span
                  className={`status-dot ${r.error || r.meta?.stale ? "amber" : ""}`}
                />
                <strong>{r.label}</strong>
                <span>
                  {r.loading
                    ? "Consultando…"
                    : r.error
                      ? r.error
                      : r.meta?.stale
                        ? "Última consulta em cache"
                        : r.meta
                          ? `Consulta às ${clock(r.meta.fetchedAt)} BRT`
                          : "Sem dados"}
                </span>
              </div>
            ))}
          </div>
          <p className="source-terms">
            Mapas: © OpenStreetMap contributors. Imagem de satélite: NASA GIBS /
            Blue Marble, mosaico de referência de 2004. Clima e ar: Open-Meteo /
            CAMS, CC BY 4.0; API gratuita destinada a uso não comercial. O
            painel consulta fontes em intervalos; não representa monitoramento
            instantâneo ou alertas oficiais.
          </p>
        </Dialog>
      )}
      {modal === "settings" && (
        <Dialog
          title="Seu observatório, do seu jeito"
          onClose={() => setModal(null)}
        >
          <p className="dialog-description">
            Ajuste a atualização e os lugares salvos neste navegador.
          </p>
          <div className="setting-row">
            <div>
              <strong>Atualização automática</strong>
              <p>ISS: 30 s · terremotos: 1 min · eventos: 5 min.</p>
            </div>
            <button
              className={`switch ${autoRefresh ? "on" : ""}`}
              role="switch"
              aria-checked={autoRefresh}
              aria-label="Atualização automática"
              onClick={() => setAutoRefresh((v) => !v)}
            >
              <span />
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Locais salvos</strong>
              <p>{favorites.length} de 12 locais · armazenamento local.</p>
            </div>
            <button
              className="button secondary"
              disabled={!favorites.length}
              onClick={() => {
                setFavorites([]);
                try {
                  localStorage.removeItem("od-favorites");
                } catch {}
                setToast("Locais salvos removidos.");
              }}
            >
              <Trash2 size={15} />
              Limpar
            </button>
          </div>
          <div className="setting-row">
            <div>
              <strong>Dados e acesso</strong>
              <p>
                Não exige conta nem chave. O acesso às APIs requer internet.
              </p>
            </div>
            <ShieldCheck size={23} />
          </div>
          <button
            className="button primary full-width"
            onClick={() => setModal(null)}
          >
            Concluir <Check size={16} />
          </button>
        </Dialog>
      )}
    </div>
  );
}

function WeatherGlyph({
  code,
  isDay = 1,
  size,
}: {
  code?: number | null;
  isDay?: number;
  size: number;
}) {
  const Icon =
    typeof code !== "number"
      ? Cloud
      : code === 0
        ? isDay
          ? Sun
          : Moon
        : code < 3
          ? CloudSun
          : code === 3
            ? Cloud
            : code <= 48
              ? CloudFog
              : code >= 95
                ? CloudLightning
                : (code >= 71 && code <= 77) || code === 85 || code === 86
                  ? Snowflake
                  : CloudRain;
  return (
    <Icon
      size={size}
      strokeWidth={size > 32 ? 1.2 : 1.7}
      role="img"
      aria-label={weatherLabel(code)}
    />
  );
}

function Stat({
  icon,
  color,
  title,
  value,
  suffix,
  detail,
  source,
  loading,
  error,
  onClick,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  value: string;
  suffix: string;
  detail: string;
  source: string;
  loading: boolean;
  error: string | null;
  onClick: () => void;
}) {
  return (
    <button className={`stat-card ${color}`} onClick={onClick}>
      <div className="stat-top">
        <span className="stat-label">{title}</span>
        <span className={`stat-icon ${color}`}>{icon}</span>
      </div>
      <div className="stat-value">
        {loading && value === "—" ? (
          <span className="skeleton-number" />
        ) : (
          value
        )}
        <span>{suffix}</span>
      </div>
      <div className="stat-bottom">
        <span>{error ? "Fonte temporariamente indisponível" : detail}</span>
        <small>
          {source}
          <ArrowUpRight size={10} />
        </small>
      </div>
    </button>
  );
}
