import {
  lazy,
  memo,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  ArrowDownToLine,
  ArrowUpRight,
  Camera,
  Check,
  ChevronRight,
  CircleHelp,
  Eye,
  Globe2,
  Layers3,
  LoaderCircle,
  MapPin,
  Orbit,
  Pause,
  Plane,
  Play,
  Radio,
  RefreshCw,
  Route,
  Satellite,
  Search,
  X,
} from "lucide-react";
import WorldMap, { type MapPoint } from "./WorldMap";
import { clock, download, number, relativeTime, useApi } from "../lib/api";
import { orbitFor, positionAt, type OrbitalElement } from "../lib/orbits";
import type { Place } from "../types";
import type {
  Aircraft,
  PublicCamera,
  TrafficSegment,
} from "../types-intelligence";
import "./IntelligencePanel.css";

const OrbitalGlobe = lazy(() => import("./OrbitalGlobe"));
const SignalMap = memo(WorldMap);
type Mode = "space" | "aircraft" | "cameras" | "traffic";
type Kind = "satellite" | "aircraft" | "camera" | "traffic";
interface Signal {
  id: string;
  kind: Kind;
  title: string;
  lat: number;
  lon: number;
  altitude?: number | null;
  speed?: number | null;
  heading?: number | null;
  observedAt?: string;
  epoch?: string;
  sourceUrl: string;
  subtitle: string;
  path?: [number, number][];
  imageUrl?: string;
  videoUrl?: string;
  noradId?: number;
  onGround?: boolean;
  travelTimeSeconds?: number | null;
  altitudeReference?: string;
  measurementType?: "speed" | "disruption";
  description?: string;
  severity?: string;
  status?: string;
  startTime?: string;
  endTime?: string;
  sourceSpeed?: number | null;
  sourceSpeedUnit?: string;
}
const MODES = [
  {
    id: "space" as const,
    title: "Satélites",
    icon: Satellite,
    scope: "Órbita terrestre",
    source: "CelesTrak · OMM",
  },
  {
    id: "aircraft" as const,
    title: "Aviões",
    icon: Plane,
    scope: "Cobertura ADS-B regional",
    source: "ADSB.lol",
  },
  {
    id: "cameras" as const,
    title: "Câmeras públicas",
    icon: Camera,
    scope: "Londres · TfL JamCams",
    source: "Transport for London",
  },
  {
    id: "traffic" as const,
    title: "Trânsito",
    icon: Route,
    scope: "Ocorrências e leituras viárias",
    source: "Fontes oficiais de trânsito",
  },
];
const REGIONS = [
  { name: "Salvador", lat: -12.9714, lon: -38.5014 },
  { name: "São Paulo", lat: -23.5505, lon: -46.6333 },
  { name: "Londres", lat: 51.5074, lon: -0.1278 },
  { name: "Nova York", lat: 40.7128, lon: -74.006 },
  { name: "Tóquio", lat: 35.6762, lon: 139.6503 },
];
const GROUPS = [
  { value: "stations", name: "Estações espaciais" },
  { value: "weather", name: "Meteorológicos" },
  { value: "gps-ops", name: "Navegação GPS" },
  { value: "visual", name: "Mais visíveis" },
];
const ALL_LAYERS = {
  earthquake: true,
  event: true,
  iss: true,
  infrastructure: true,
};

function IntelligencePanel({
  initialPlace,
  autoRefresh,
  onAutoRefreshChange,
}: {
  initialPlace: Place;
  autoRefresh?: boolean;
  onAutoRefreshChange?: (value: boolean) => void;
}) {
  const [mode, setMode] = useState<Mode>("space");
  const [group, setGroup] = useState("stations");
  const [scope, setScope] = useState<Place>(initialPlace);
  const [radius, setRadius] = useState(150);
  const [trafficRegion, setTrafficRegion] = useState<"london" | "nyc">(
    "london",
  );
  const [localAuto, setLocalAuto] = useState(true);
  const auto = autoRefresh ?? localAuto;
  function setAuto(update: (value: boolean) => boolean) {
    const next = update(auto);
    setLocalAuto(next);
    onAutoRefreshChange?.(next);
  }
  const [renderMode, setRenderMode] = useState<"3d" | "2d">("3d");
  const [orbits, setOrbits] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [cityQuery, setCityQuery] = useState("");
  const [cityDebounced, setCityDebounced] = useState("");
  const [now, setNow] = useState(new Date());
  const [notice, setNotice] = useState("");
  const [previewError, setPreviewError] = useState(false);
  const [receivedAt, setReceivedAt] = useState<string | null>(null);
  const [listLimit, setListLimit] = useState(40);
  const [focus, setFocus] = useState({
    lat: initialPlace.lat,
    lon: initialPlace.lon,
    zoom: 3,
    nonce: 0,
  });
  const satellites = useApi<OrbitalElement[]>(
    mode === "space" ? `/api/satellites?group=${group}` : null,
    auto ? 600000 : 0,
  );
  const aircraft = useApi<Aircraft[]>(
    mode === "aircraft"
      ? `/api/aircraft?lat=${scope.lat.toFixed(3)}&lon=${scope.lon.toFixed(3)}&radius=${radius}`
      : null,
    auto ? 15000 : 0,
  );
  const cameras = useApi<PublicCamera[]>(
    mode === "cameras" ? "/api/cameras?region=london" : null,
    auto ? 300000 : 0,
  );
  const traffic = useApi<TrafficSegment[]>(
    mode === "traffic" ? `/api/traffic?region=${trafficRegion}` : null,
    auto ? 60000 : 0,
  );
  const geocode = useApi<Place[]>(
    cityDebounced.length >= 2
      ? `/api/geocode?q=${encodeURIComponent(cityDebounced)}`
      : null,
  );
  const resource =
    mode === "space"
      ? satellites
      : mode === "aircraft"
        ? aircraft
        : mode === "cameras"
          ? cameras
          : traffic;
  const baseMode = MODES.find((item) => item.id === mode)!;
  const currentMode =
    mode === "traffic"
      ? {
          ...baseMode,
          source:
            trafficRegion === "london" ? "TfL · Road Disruptions" : "NYC DOT",
          scope:
            trafficRegion === "london"
              ? "Londres · ocorrências ativas"
              : "Nova York · vias monitoradas",
        }
      : baseMode;
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const timer = setTimeout(() => setCityDebounced(cityQuery.trim()), 450);
    return () => clearTimeout(timer);
  }, [cityQuery]);
  useEffect(() => {
    setPreviewError(false);
    setReceivedAt(null);
  }, [selectedId]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  const positions = useMemo(
    () =>
      (satellites.data || [])
        .map((element) => positionAt(element, now))
        .filter((p) => p !== null),
    [satellites.data, mode === "space" ? now.getTime() : 0],
  );
  const signalTime = mode === "cameras" ? 0 : now.getTime();
  const signals = useMemo<Signal[]>(
    () =>
      mode === "space"
        ? positions.map((p) => ({
            ...p,
            altitudeReference: "geodetic",
            title: p.name,
            speed: p.velocity,
            sourceUrl: `https://celestrak.org/satcat/table-satcat.php?CATNR=${p.noradId}`,
            subtitle: `NORAD ${p.noradId} · ${number(p.altitude)} km · SGP4`,
          }))
        : mode === "aircraft"
          ? (aircraft.data || [])
              .filter((p) => {
                const age = now.getTime() - Date.parse(p.observedAt);
                return age >= -60000 && age <= 120000;
              })
              .map((p) => ({
                ...p,
                kind: "aircraft",
                title: p.callsign || p.registration || p.id,
                subtitle: `${p.type || "Aeronave"} · ${p.onGround ? "Em solo" : `${number(p.altitude, 1)} km de altitude`}`,
              }))
          : mode === "cameras"
            ? (cameras.data || []).map((p) => ({
                ...p,
                kind: "camera",
                subtitle:
                  p.kind === "video"
                    ? "Vídeo público disponibilizado pela TfL"
                    : "Quadros públicos da TfL",
              }))
            : (traffic.data || [])
                .filter((p) => {
                  if (p.measurementType === "disruption")
                    return (
                      (!p.startTime ||
                        Date.parse(p.startTime) <= now.getTime()) &&
                      (!p.endTime || Date.parse(p.endTime) >= now.getTime())
                    );
                  const age = now.getTime() - Date.parse(p.observedAt || "");
                  return age >= -300000 && age <= 1800000;
                })
                .map((p) => ({
                  ...p,
                  kind: "traffic",
                  title: p.title,
                  sourceUrl:
                    p.sourceUrl ||
                    (trafficRegion === "london"
                      ? "https://tfl.gov.uk/traffic/status/"
                      : "https://data.cityofnewyork.us/d/i4gi-tjb9"),
                  speed: p.speedKmh,
                  subtitle:
                    p.measurementType === "disruption"
                      ? `${p.category || "Ocorrência viária"} · ${severityLabel(p.severity)}`
                      : typeof p.speedKmh === "number"
                        ? `${number(p.speedKmh, 1)} km/h · ${relativeTime(p.observedAt || "")}`
                        : `Valor ${number(p.sourceSpeed, 1)} · unidade não confirmada`,
                })),
    [
      mode,
      positions,
      aircraft.data,
      cameras.data,
      traffic.data,
      trafficRegion,
      signalTime,
    ],
  );
  const visible = useMemo(
    () =>
      signals.filter((s) =>
        `${s.title} ${s.subtitle}`
          .toLocaleLowerCase("pt-BR")
          .includes(filter.toLocaleLowerCase("pt-BR")),
      ),
    [signals, filter],
  );
  const selected = signals.find((s) => s.id === selectedId) || null;
  const orbitTime = Math.floor(now.getTime() / 30000) * 30000;
  const projectedOrbits = useMemo(
    () =>
      new Map(
        (satellites.data || [])
          .filter(
            (element, index) =>
              orbits && (selectedId ? selectedId === element.id : index < 3),
          )
          .map((element) => [
            element.id,
            orbitFor(element, new Date(orbitTime)),
          ]),
      ),
    [satellites.data, orbits, selectedId, orbitTime],
  );
  const orbitalObjects = useMemo(
    () =>
      positions.map((position) => ({
        ...position,
        orbit: projectedOrbits.get(position.id),
      })),
    [positions, projectedOrbits],
  );
  const globeObjects =
    mode === "space"
      ? orbitalObjects.filter((o) => visible.some((v) => v.id === o.id))
      : visible
          .filter(
            (s) => s.kind === "aircraft" && typeof s.altitude === "number",
          )
          .map((s) => ({
            id: s.id,
            name: s.title,
            lat: s.lat,
            lon: s.lon,
            altitude: s.altitude!,
            kind: "aircraft" as const,
          }));
  const mapPoints = useMemo<MapPoint[]>(
    () =>
      visible.map((s) => ({
        id: s.id,
        title: s.title,
        lat: s.lat,
        lon: s.lon,
        kind:
          s.kind === "satellite"
            ? "iss"
            : s.kind === "aircraft"
              ? "earthquake"
              : s.kind === "camera"
                ? "infrastructure"
                : "event",
        icon: s.kind,
        typeLabel:
          s.kind === "satellite"
            ? "Satélite · posição calculada"
            : s.kind === "aircraft"
              ? "Aeronave · posição ADS-B"
              : s.kind === "camera"
                ? "Câmera pública"
                : s.measurementType === "disruption"
                  ? "Ocorrência viária ativa"
                  : "Leitura publicada de tráfego",
        heading: s.heading ?? undefined,
        subtitle: s.subtitle,
        url: s.sourceUrl,
        path: s.path?.map(([lon, lat]) => [lat, lon]),
        color:
          s.kind === "traffic"
            ? s.measurementType === "disruption"
              ? severityColor(s.severity)
              : typeof s.speed !== "number"
                ? "#91a4ae"
                : s.speed >= 50
                  ? "#8ce1bb"
                  : s.speed >= 25
                    ? "#e8bc78"
                    : "#f08b8c"
            : undefined,
      })),
    [visible],
  );
  function changeMode(next: Mode) {
    setMode(next);
    setSelectedId(null);
    setFilter("");
    setListLimit(40);
    setCityQuery("");
    if (next === "cameras") {
      setRenderMode("2d");
      setFocus({ lat: 51.5074, lon: -0.1278, zoom: 11, nonce: Date.now() });
    } else if (next === "traffic") {
      setRenderMode("2d");
      setTrafficFocus(trafficRegion);
    } else {
      setRenderMode(next === "space" ? "3d" : "2d");
      setFocus({ ...scope, zoom: next === "space" ? 3 : 7, nonce: Date.now() });
    }
  }
  function setTrafficFocus(region: "london" | "nyc") {
    setFocus({
      lat: region === "london" ? 51.5074 : 40.7128,
      lon: region === "london" ? -0.1278 : -74.006,
      zoom: 11,
      nonce: Date.now(),
    });
    setSelectedId(null);
    setFilter("");
  }
  const setRegion = useCallback((place: Place) => {
    setScope(place);
    setFocus({ ...place, zoom: 7, nonce: Date.now() });
    setSelectedId(null);
    setCityQuery("");
  }, []);
  const select = useCallback((signal: Signal) => {
    setSelectedId(signal.id);
    setFocus({
      lat: signal.lat,
      lon: signal.lon,
      zoom:
        signal.kind === "satellite" ? 4 : signal.kind === "aircraft" ? 9 : 14,
      nonce: Date.now(),
    });
    setPreviewError(false);
  }, []);
  const selectById = useCallback(
    (point: { id: string }) => {
      const signal = signals.find((s) => s.id === point.id);
      if (signal) select(signal);
    },
    [signals, select],
  );
  const locateMap = useCallback(
    (lat: number, lon: number) => {
      if (mode === "aircraft")
        setRegion({ name: "Região selecionada", lat, lon });
      else setFocus({ lat, lon, zoom: focus.zoom, nonce: Date.now() });
    },
    [mode, focus.zoom, setRegion],
  );
  function exportSignals() {
    const features = visible.map((s) => ({
      type: "Feature",
      geometry:
        s.kind === "traffic" && s.path?.length
          ? { type: "LineString", coordinates: s.path }
          : {
              type: "Point",
              coordinates:
                typeof s.altitude === "number"
                  ? [s.lon, s.lat, s.altitude * 1000]
                  : [s.lon, s.lat],
            },
      properties: { ...s, path: undefined },
    }));
    download(
      `sinais-${mode}-${now.toISOString().slice(0, 10)}.geojson`,
      JSON.stringify(
        {
          type: "FeatureCollection",
          exportedAt: now.toISOString(),
          source: resource.meta,
          features,
        },
        null,
        2,
      ),
      "application/geo+json",
    );
    setNotice(
      `${visible.length} registros exportados com a origem e a data da consulta.`,
    );
  }
  const fresh =
    resource.data !== null && !resource.meta?.stale && !resource.error;
  const cityCurrent =
    cityQuery.trim() === cityDebounced && !geocode.loading && !geocode.error;
  const imageUrl = selected?.imageUrl
    ? `${selected.imageUrl}${selected.imageUrl.includes("?") ? "&" : "?"}od_frame=${auto ? Math.floor(now.getTime() / 30000) : 0}`
    : undefined;

  return (
    <section className="intel-workspace" aria-label="Central de sinais ao vivo">
      <div className="intel-tabs" role="tablist" aria-label="Tipo de sinal">
        {MODES.map((item) => (
          <button
            key={item.id}
            role="tab"
            aria-selected={mode === item.id}
            className={mode === item.id ? "active" : ""}
            onClick={() => changeMode(item.id)}
          >
            <item.icon size={19} />
            <span>
              {item.title}
              <small>{item.scope}</small>
            </span>
            <ChevronRight size={14} />
          </button>
        ))}
      </div>
      <div className="intel-commandbar">
        <div>
          <span
            className={`status-dot ${resource.error || resource.meta?.stale ? "amber" : ""}`}
          />
          <strong>
            {resource.loading
              ? "Consultando a fonte"
              : resource.error
                ? "Fonte indisponível"
                : resource.meta?.stale
                  ? "Dados desatualizados"
                  : fresh
                    ? "Fonte conectada"
                    : "Aguardando dados"}
          </strong>
          <span>{currentMode.source}</span>
          {resource.meta && (
            <time>Consulta: {clock(resource.meta.fetchedAt)} BRT</time>
          )}
        </div>
        <div>
          <button
            className="icon-button"
            aria-label={
              auto
                ? "Pausar consultas automáticas dos sinais"
                : "Retomar consultas automáticas dos sinais"
            }
            onClick={() => setAuto((v) => !v)}
          >
            {auto ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button className="button secondary" onClick={resource.refresh}>
            <RefreshCw size={14} className={resource.loading ? "spin" : ""} />
            Atualizar
          </button>
          <button
            className="button primary"
            disabled={!visible.length}
            onClick={exportSignals}
          >
            <ArrowDownToLine size={14} />
            GeoJSON
          </button>
        </div>
      </div>
      {resource.error && (
        <div className="source-warning intel-warning">
          <Radio size={16} />
          <span>{resource.error}</span>
          <button onClick={resource.refresh}>Tentar novamente</button>
        </div>
      )}
      {resource.meta?.stale && (
        <div className="source-warning intel-warning">
          <CircleHelp size={16} />
          <span>
            {typeof resource.meta.warning === "string" ? resource.meta.warning : "Os dados da fonte estão desatualizados."}{" "}
            Consulta {resource.meta.cached ? "em cache" : "realizada"} às {clock(resource.meta.fetchedAt)} BRT.
            {typeof resource.meta.latestSourceObservation === "string" && <> Última leitura publicada: {new Date(resource.meta.latestSourceObservation).toLocaleString('pt-BR',{timeZone:'America/Bahia'})} BRT.</>}{" "}
            As leituras vencidas são ocultadas.
          </span>
        </div>
      )}
      <div className="intel-controls">
        {mode === "space" && (
          <>
            <label>
              Catálogo orbital
              <select
                aria-label="Catálogo orbital"
                value={group}
                onChange={(e) => {
                  setGroup(e.target.value);
                  setSelectedId(null);
                  setFilter("");
                }}
              >
                {GROUPS.map((g) => (
                  <option key={g.value} value={g.value}>
                    {g.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              className={`intel-orbit-toggle ${orbits ? "active" : ""}`}
              aria-pressed={orbits}
              onClick={() => setOrbits((v) => !v)}
            >
              <Orbit size={16} />
              Trajetórias projetadas
            </button>
            <span className="intel-control-note">
              Posições calculadas a cada segundo · elementos atualizados a cada
              2 h
            </span>
          </>
        )}
        {mode === "aircraft" && (
          <>
            <label>
              Região de consulta
              <select
                aria-label="Região dos aviões"
                value={
                  REGIONS.find(
                    (r) => r.lat === scope.lat && r.lon === scope.lon,
                  )?.name || "custom"
                }
                onChange={(e) => {
                  const region = REGIONS.find((r) => r.name === e.target.value);
                  if (region) setRegion(region);
                }}
              >
                <option value="custom">{scope.name}</option>
                {REGIONS.map((r) => (
                  <option key={r.name} value={r.name}>
                    {r.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Raio
              <select
                aria-label="Raio da consulta de aviões"
                value={radius}
                onChange={(e) => setRadius(Number(e.target.value))}
              >
                <option value={75}>75 km</option>
                <option value={150}>150 km</option>
                <option value={250}>250 km</option>
              </select>
            </label>
            <div className="intel-city-search">
              <Search size={15} />
              <input
                aria-label="Buscar região dos aviões"
                placeholder="Outra cidade…"
                value={cityQuery}
                onChange={(e) => setCityQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") setCityQuery("");
                  if (e.key === "Enter" && cityCurrent && geocode.data?.[0])
                    setRegion(geocode.data[0]);
                }}
              />
              {cityQuery.trim().length >= 2 && (
                <div className="search-results">
                  {!cityCurrent && !geocode.error ? (
                    <div className="search-hint">Buscando…</div>
                  ) : geocode.error ? (
                    <div className="search-hint">{geocode.error}</div>
                  ) : geocode.data?.length ? (
                    geocode.data.map((p, i) => (
                      <button key={`${p.id}-${i}`} onClick={() => setRegion(p)}>
                        <MapPin size={14} />
                        <span>
                          <strong>{p.name}</strong>
                          <small>
                            {p.admin1}, {p.country}
                          </small>
                        </span>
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
          </>
        )}
        {mode === "traffic" && (
          <label>
            Fonte de trânsito
            <select
              aria-label="Fonte de trânsito"
              value={trafficRegion}
              onChange={(e) => {
                const region = e.target.value as "london" | "nyc";
                setTrafficRegion(region);
                setTrafficFocus(region);
              }}
            >
              <option value="london">Londres · ocorrências TfL</option>
              <option value="nyc">Nova York · sensores NYC DOT</option>
            </select>
          </label>
        )}
        {(mode === "cameras" || mode === "traffic") && (
          <div className="intel-coverage">
            <MapPin size={18} />
            <div>
              <strong>
                {mode === "cameras"
                  ? "Londres · rede pública TfL JamCams"
                  : trafficRegion === "london"
                    ? "Londres · ocorrências viárias ativas da TfL"
                    : "Nova York · sensores NYC DOT"}
              </strong>
              <span>
                {mode === "cameras"
                  ? "Câmeras de trânsito publicadas pela operadora. Imagem e vídeo conforme disponibilidade."
                  : trafficRegion === "london"
                    ? "Obras, colisões e bloqueios publicados pela operadora; atividade e datas da fonte."
                    : "Leituras agregadas de até 30 min. As unidades não confirmadas permanecem sem conversão."}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="intel-stage-grid">
        <div className="intel-canvas-panel panel">
          <div className="intel-canvas-header">
            <div>
              <span className="intel-record-count">
                {number(visible.length)}
              </span>
              <span>
                {mode === "space"
                  ? "objetos orbitais"
                  : mode === "aircraft"
                    ? "aeronaves recentes"
                    : mode === "cameras"
                      ? "câmeras públicas"
                      : trafficRegion === "london"
                        ? "ocorrências ativas"
                        : "trechos monitorados"}
              </span>
            </div>
            <div className="segmented">
              <button
                aria-pressed={renderMode === "2d"}
                className={renderMode === "2d" ? "active" : ""}
                onClick={() => setRenderMode("2d")}
              >
                <Layers3 size={13} />
                Mapa 2D
              </button>
              <button
                disabled={mode === "cameras" || mode === "traffic"}
                aria-pressed={renderMode === "3d"}
                className={renderMode === "3d" ? "active" : ""}
                onClick={() => setRenderMode("3d")}
              >
                <Globe2 size={13} />
                Globo 3D
              </button>
            </div>
          </div>
          <div className="intel-canvas">
            {renderMode === "3d" ? (
              <Suspense
                fallback={
                  <div className="empty-state">
                    <LoaderCircle className="spin" />
                    Preparando o globo 3D…
                  </div>
                }
              >
                <OrbitalGlobe
                  objects={globeObjects}
                  selectedId={selectedId}
                  onSelect={selectById}
                  focus={focus}
                  showOrbits={orbits}
                />
              </Suspense>
            ) : (
              <SignalMap
                points={mapPoints}
                layers={ALL_LAYERS}
                selectedId={selectedId}
                onSelect={selectById}
                onLocate={locateMap}
                focus={focus}
                satellite={mode === "space"}
              />
            )}
            {resource.loading && !signals.length && (
              <div className="intel-loading">
                <LoaderCircle className="spin" size={16} />
                <span>Buscando dados públicos…</span>
              </div>
            )}
          </div>
          <div className="intel-map-caption">
            <span>
              {mode === "space"
                ? "SGP4 · órbitas estimadas, sem imagens transmitidas pelos satélites"
                : mode === "aircraft"
                  ? "ADSB.lol · leituras de até 2 min; cobertura depende dos receptores"
                  : mode === "cameras"
                    ? "TfL · mapa da rede pública, sem acesso a dispositivos privados"
                    : trafficRegion === "london"
                      ? "TfL · ocorrências viárias ativas, sem simulação de veículos"
                      : "NYC DOT · valores originais com as unidades informadas pela fonte"}
            </span>
            {mode === "traffic" ? (
              trafficRegion === "london" ? (
                <span className="intel-traffic-legend incidents">
                  <i />
                  Grave <i />
                  Moderado <i />
                  Leve
                </span>
              ) : (
                <span>Sem conversão de unidades não confirmadas</span>
              )
            ) : (
              <span>
                {mode === "space"
                  ? "Escala física de altitude no globo"
                  : mode === "aircraft"
                    ? "Clique no mapa para consultar outra região"
                    : "Selecione um ponto para abrir a câmera"}
              </span>
            )}
          </div>
        </div>

        <aside className="intel-detail panel">
          {selected ? (
            <>
              <div className="section-mini-heading">
                <span className="eyebrow">SINAL SELECIONADO</span>
                <button
                  className="icon-button"
                  aria-label="Fechar sinal selecionado"
                  onClick={() => setSelectedId(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <span className={`intel-kind ${selected.kind}`}>
                {selected.kind === "satellite"
                  ? "ÓRBITA CALCULADA"
                  : selected.kind === "aircraft"
                    ? "LEITURA ADS-B"
                    : selected.kind === "camera"
                      ? "CÂMERA PÚBLICA"
                      : "SENSOR DE TRÂNSITO"}
              </span>
              <h2>{selected.title}</h2>
              <p className="intel-subtitle">{selected.subtitle}</p>
              <div className="selection-coords">
                <MapPin size={13} />
                {selected.lat.toFixed(4)}, {selected.lon.toFixed(4)}
              </div>
              {selected.kind === "satellite" && (
                <>
                  <div className="intel-metrics">
                    <div>
                      <small>Altitude</small>
                      <strong>
                        {number(selected.altitude, 1)} <em>km</em>
                      </strong>
                    </div>
                    <div>
                      <small>Velocidade orbital</small>
                      <strong>
                        {number(selected.speed)} <em>km/h</em>
                      </strong>
                    </div>
                    <div>
                      <small>Catálogo NORAD</small>
                      <strong>{selected.noradId}</strong>
                    </div>
                    <div>
                      <small>Época dos elementos</small>
                      <strong className="intel-metric-date">
                        {selected.epoch
                          ? new Date(selected.epoch).toLocaleString("pt-BR", {
                              timeZone: "America/Bahia",
                              dateStyle: "short",
                              timeStyle: "short",
                            })
                          : "—"}
                      </strong>
                    </div>
                  </div>
                  <p className="intel-explanation">
                    A posição é uma projeção física calculada com SGP4. A
                    precisão depende da idade dos elementos orbitais e de
                    manobras do objeto.
                  </p>
                </>
              )}
              {selected.kind === "aircraft" && (
                <>
                  <div className="intel-metrics">
                    <div>
                      <small>Altitude</small>
                      <strong>
                        {number(selected.altitude, 2)} <em>km</em>
                      </strong>
                    </div>
                    <div>
                      <small>Velocidade</small>
                      <strong>
                        {number(selected.speed)} <em>km/h</em>
                      </strong>
                    </div>
                    <div>
                      <small>Rumo</small>
                      <strong>
                        {number(selected.heading)} <em>°</em>
                      </strong>
                    </div>
                    <div>
                      <small>Estado</small>
                      <strong className="intel-metric-date">
                        {selected.onGround ? "Em solo" : "Em voo"}
                      </strong>
                    </div>
                  </div>
                  <p className="intel-reading">
                    Leitura da fonte:{" "}
                    {selected.observedAt
                      ? `${clock(selected.observedAt)} BRT · ${relativeTime(selected.observedAt)}`
                      : "—"}
                  </p>
                  <p className="intel-explanation">
                    Posição publicada pela rede ADS-B. Referência de altitude:{" "}
                    {selected.altitudeReference === "barometric"
                      ? "barométrica"
                      : selected.altitudeReference === "geometric"
                        ? "geométrica"
                        : selected.altitudeReference === "ground"
                          ? "em solo"
                          : "não informada"}
                    . O painel não extrapola voos sem uma leitura recente.
                  </p>
                </>
              )}
              {selected.kind === "camera" && (
                <>
                  <div className="intel-camera-preview">
                    {previewError ? (
                      <div>
                        <Camera size={30} />
                        <p>A imagem não pôde ser carregada.</p>
                        <button
                          onClick={() => {
                            setPreviewError(false);
                            setNow(new Date());
                          }}
                        >
                          Recarregar imagem
                        </button>
                      </div>
                    ) : imageUrl ? (
                      <img
                        key={selected.id}
                        src={imageUrl}
                        alt={`Câmera pública: ${selected.title}`}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        onError={() => setPreviewError(true)}
                        onLoad={() => setReceivedAt(new Date().toISOString())}
                      />
                    ) : (
                      <div>
                        <Camera size={30} />
                        <p>Esta câmera não publicou um quadro de imagem.</p>
                      </div>
                    )}
                  </div>
                  {selected.videoUrl && (
                    <video
                      key={selected.id}
                      controls
                      playsInline
                      preload="none"
                      poster={imageUrl}
                      aria-label={`Vídeo público: ${selected.title}`}
                    >
                      <source src={selected.videoUrl} type="video/mp4" />
                      Seu navegador não suporta este vídeo.
                    </video>
                  )}
                  <p className="intel-reading">
                    {receivedAt
                      ? `Imagem recebida às ${clock(receivedAt)} BRT.`
                      : "A data de produção do quadro depende do provedor."}{" "}
                    {auto
                      ? "Consulta do quadro a cada 30 s."
                      : "Atualização pausada."}
                  </p>
                  <p className="intel-explanation">
                    Imagens públicas de tráfego da Transport for London. O
                    conteúdo pode estar indisponível ou representar um trecho
                    gravado recente.
                  </p>
                </>
              )}
              {selected.kind === "traffic" &&
                (selected.measurementType === "disruption" ? (
                  <>
                    <div className="intel-metrics">
                      <div>
                        <small>Severidade informada</small>
                        <strong className="intel-metric-date">
                          {severityLabel(selected.severity)}
                        </strong>
                      </div>
                      <div>
                        <small>Estado da ocorrência</small>
                        <strong className="intel-metric-date">
                          {selected.status || "Ativa"}
                        </strong>
                      </div>
                    </div>
                    <p className="intel-incident-description">
                      {selected.description ||
                        "A fonte não publicou detalhes adicionais."}
                    </p>
                    <p className="intel-reading">
                      Última alteração da fonte:{" "}
                      {selected.observedAt
                        ? `${clock(selected.observedAt)} BRT · ${relativeTime(selected.observedAt)}`
                        : "data não publicada"}
                    </p>
                    {selected.endTime && (
                      <p className="intel-reading">
                        Fim previsto:{" "}
                        {new Date(selected.endTime).toLocaleString("pt-BR", {
                          timeZone: "America/Bahia",
                        })}{" "}
                        BRT
                      </p>
                    )}
                    <p className="intel-explanation">
                      Ocorrência ativa publicada pela Transport for London. A
                      data de alteração pode ser antiga quando a obra ou o
                      bloqueio continua em vigor.
                    </p>
                  </>
                ) : (
                  <>
                    <div className="intel-metrics">
                      <div>
                        <small>Valor de velocidade (fonte)</small>
                        <strong>
                          {number(selected.sourceSpeed ?? selected.speed, 1)}
                        </strong>
                      </div>
                      <div>
                        <small>Unidade da velocidade</small>
                        <strong className="intel-metric-date">
                          {typeof selected.speed === "number"
                            ? "km/h"
                            : "Não confirmada"}
                        </strong>
                      </div>
                    </div>
                    <p className="intel-reading">
                      Leitura:{" "}
                      {selected.observedAt
                        ? `${clock(selected.observedAt)} BRT · ${relativeTime(selected.observedAt)}`
                        : "—"}
                    </p>
                    <p className="intel-explanation">
                      Dados agregados NYC DOT, normalizados por este painel.
                      Valores sem unidade confirmada são mantidos como
                      publicados. A agência e a cidade não garantem a exatidão
                      ou a adequação dos dados; observe a sinalização local.
                    </p>
                  </>
                ))}
              <a
                className="text-link"
                href={selected.sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Consultar fonte original <ArrowUpRight size={14} />
              </a>
            </>
          ) : (
            <div className="intel-detail-empty">
              <div>
                <currentMode.icon size={32} />
              </div>
              <span className="eyebrow">AMPLIE SUA PERSPECTIVA</span>
              <h2>
                {mode === "space"
                  ? "Da superfície à órbita."
                  : mode === "aircraft"
                    ? "Conexões no céu."
                    : mode === "cameras"
                      ? "Uma janela para a cidade."
                      : "A cidade em movimento."}
              </h2>
              <p>
                Selecione um ponto no mapa ou um registro na lista para abrir os
                detalhes e a fonte.
              </p>
              <div className="intel-source-card">
                <Radio size={17} />
                <span>
                  <strong>{currentMode.source}</strong>
                  <small>{currentMode.scope}</small>
                </span>
                <Check size={15} />
              </div>
            </div>
          )}
        </aside>
      </div>

      <section className="intel-roster panel">
        <div className="section-heading">
          <div>
            <div className="heading-with-icon">
              <currentMode.icon size={18} />
              <h2>
                {mode === "space"
                  ? "Catálogo em órbita"
                  : mode === "aircraft"
                    ? `Aeronaves na região de ${scope.name}`
                    : mode === "cameras"
                      ? "Câmeras da rede pública"
                      : trafficRegion === "london"
                        ? "Ocorrências viárias ativas"
                        : "Trechos com leitura recente"}
              </h2>
              <span className="count-badge">{visible.length}</span>
            </div>
            <p>
              {mode === "space"
                ? "Selecione um objeto para inspecionar a altitude e a trajetória projetada."
                : mode === "aircraft"
                  ? "Consulta regional; não representa todos os aviões do mundo."
                  : mode === "cameras"
                    ? "A disponibilidade das imagens é controlada pela operadora pública."
                    : trafficRegion === "london"
                      ? "Ocorrências publicadas com atividade e datas válidas; podem incluir obras de longa duração."
                      : "Os segmentos sem uma leitura válida e recente não são exibidos."}
            </p>
          </div>
          <label className="intel-filter">
            <Search size={15} />
            <input
              aria-label="Filtrar sinais"
              placeholder="Filtrar registros…"
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setListLimit(40);
              }}
            />
          </label>
        </div>
        <div className="intel-roster-list">
          {visible.slice(0, listLimit).map((signal) => (
            <button
              key={signal.id}
              className={selectedId === signal.id ? "selected" : ""}
              onClick={() => select(signal)}
            >
              <span className={`intel-list-icon ${signal.kind}`}>
                <currentMode.icon size={17} />
              </span>
              <span>
                <strong>{signal.title}</strong>
                <small>{signal.subtitle}</small>
              </span>
              <span className="intel-list-coords">
                {signal.lat.toFixed(2)}, {signal.lon.toFixed(2)}
              </span>
              <ArrowUpRight size={15} />
            </button>
          ))}
          {!visible.length && (
            <div className="empty-state">
              {resource.loading ? (
                <>
                  <LoaderCircle className="spin" />
                  Aguardando a fonte pública…
                </>
              ) : resource.error ? (
                "A consulta está indisponível. Use “Tentar novamente” quando a fonte voltar."
              ) : filter ? (
                "Nenhum registro corresponde ao filtro."
              ) : mode === "aircraft" ? (
                "Nenhuma leitura recente nesta região. Experimente outro centro ou amplie o raio."
              ) : mode === "traffic" ? (
                trafficRegion === "london" ? (
                  "A fonte não retornou ocorrências ativas com localização nesta consulta."
                ) : (
                  "A fonte não retornou trechos com uma leitura dos últimos 30 minutos."
                )
              ) : (
                "Nenhum registro disponível nesta consulta."
              )}
            </div>
          )}
        </div>
        <div className="panel-footer">
          <span>
            {Math.min(listLimit, visible.length)} de {visible.length} registros
            · sem dados simulados
          </span>
          {listLimit < visible.length ? (
            <button onClick={() => setListLimit((v) => v + 40)}>
              Carregar mais <ChevronRight size={14} />
            </button>
          ) : (
            <a
              href={
                resource.meta?.sourceUrl ||
                "https://github.com/bilawalsidhu/gods-eye-view"
              }
              target="_blank"
              rel="noreferrer"
            >
              {currentMode.source}
              <ArrowUpRight size={12} />
            </a>
          )}
        </div>
      </section>
      <div className="intel-attribution">
        <Eye size={14} />
        <span>
          Conceito inspirado em{" "}
          <a
            href="https://github.com/bilawalsidhu/gods-eye-view"
            target="_blank"
            rel="noreferrer"
          >
            God’s Eye View
          </a>
          . Dados: CelesTrak, ADSB.lol, TfL e NYC DOT. Cada serviço mantém suas
          condições e cobertura.
        </span>
      </div>
      {notice && (
        <div className="toast" role="status">
          <Check size={17} />
          <span>{notice}</span>
          <button
            aria-label="Fechar aviso de exportação"
            onClick={() => setNotice("")}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </section>
  );
}

function severityLabel(value?: string) {
  const key = value?.toLowerCase();
  return key === "serious" || key === "severe"
    ? "Grave"
    : key === "moderate"
      ? "Moderada"
      : key === "minimal" || key === "minor"
        ? "Leve"
        : value || "Não informada";
}
function severityColor(value?: string) {
  const key = value?.toLowerCase();
  return key === "serious" || key === "severe"
    ? "#f08b8c"
    : key === "moderate"
      ? "#e8bc78"
      : key === "minimal" || key === "minor"
        ? "#8ce1bb"
        : "#91a4ae";
}

export default memo(IntelligencePanel);
