import { useEffect, useMemo, useRef, useState } from "react";
import {
  CircleMarker,
  MapContainer,
  Marker,
  Polyline,
  ScaleControl,
  TileLayer,
  Tooltip,
  ZoomControl,
  useMap,
  useMapEvents,
} from "react-leaflet";
import {
  divIcon,
  DomEvent,
  type CircleMarker as LeafletCircleMarker,
  type LeafletMouseEvent,
  type Marker as LeafletMarker,
} from "leaflet";
import "leaflet/dist/leaflet.css";
import "./WorldMap.css";

export interface MapPoint {
  id: string;
  title: string;
  lat: number;
  lon: number;
  kind: "earthquake" | "event" | "iss" | "infrastructure";
  magnitude?: number;
  category?: string;
  subtitle?: string;
  url?: string;
  typeLabel?: string;
  icon?: "aircraft" | "camera" | "satellite" | "traffic";
  heading?: number;
  path?: Array<[number, number]>;
  color?: string;
}

export interface MapFocus {
  lat: number;
  lon: number;
  zoom?: number;
  nonce?: number;
}

interface WorldMapProps {
  points: MapPoint[];
  layers: Record<string, boolean>;
  focus: MapFocus;
  selectedId: string | null;
  onSelect: (point: MapPoint) => void;
  onLocate: (lat: number, lon: number) => void;
  satellite: boolean;
  onReady?: () => void;
}

const COLORS: Record<MapPoint["kind"], string> = {
  earthquake: "#ffb454",
  event: "#ff6d70",
  iss: "#73e9ed",
  infrastructure: "#67dcb0",
};

const KIND_LABELS: Record<MapPoint["kind"], string> = {
  earthquake: "Atividade sísmica",
  event: "Evento natural",
  iss: "Estação Espacial Internacional",
  infrastructure: "Infraestrutura pública",
};

const MERCATOR_MAX_LAT = 85.05112878;
const mapLatitude = (lat: number) =>
  Math.max(-MERCATOR_MAX_LAT, Math.min(MERCATOR_MAX_LAT, lat));
const pointLabel = (point: MapPoint) =>
  point.typeLabel || KIND_LABELS[point.kind];
const pointColor = (point: MapPoint) =>
  /^#[\da-f]{6}$/i.test(point.color ?? "") ? point.color! : COLORS[point.kind];

const OBJECT_GLYPHS = {
  aircraft:
    '<path d="m16 3 2.5 9L29 19v3l-10.5-3L18 27l4 3v1l-6-1.5L10 31v-1l4-3-.5-8L3 22v-3l10.5-7z" fill="currentColor" stroke="currentColor" stroke-width=".7" stroke-linejoin="round"/>',
  camera:
    '<path d="M11 8 13 5h6l2 3h6v18H5V8z" fill="#0c1f26" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="17" r="5" fill="none" stroke="currentColor" stroke-width="2"/><path d="M24 12h1" stroke="currentColor" stroke-width="2"/>',
  satellite:
    '<path d="m12 11 9 9m-5-13 9 9M9 16l8 8M8 5l6 6-3 3-6-6zm13 13 6 6-3 3-6-6zM22 6l4 4-6 6-4-4zM6 22l4 4 6-6-4-4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
  traffic:
    '<circle cx="16" cy="16" r="10" fill="#0c1f26" stroke="currentColor" stroke-width="2"/><path d="M12 10v12m8-12v12m-4-10v2m0 4v2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
};

const issIcon = divIcon({
  className: "world-map-iss-icon",
  html: '<span class="world-map-iss-pulse"></span><svg viewBox="0 0 32 32" aria-hidden="true"><path d="m12 11 9 9m-5-13 9 9M9 16l8 8M8 5l6 6-3 3-6-6zm13 13 6 6-3 3-6-6zM22 6l4 4-6 6-4-4zM6 22l4 4 6-6-4-4z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  iconSize: [34, 34],
  iconAnchor: [17, 17],
});

const locationIcon = divIcon({
  className: "world-map-location-icon",
  html: "<span></span>",
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function safeCoordinates(lat: number, lon: number) {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lon) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lon) <= 180
  );
}

function coordinateLabel(lat: number, lon: number) {
  return `${Math.abs(lat).toFixed(3)}° ${lat < 0 ? "S" : "N"}  ·  ${Math.abs(lon).toFixed(3)}° ${lon < 0 ? "O" : "L"}`;
}

function MapController({
  focus,
  onLocate,
  onReady,
  onMove,
}: {
  focus: MapFocus;
  onLocate: WorldMapProps["onLocate"];
  onReady: WorldMapProps["onReady"];
  onMove: (lat: number, lon: number) => void;
}) {
  const map = useMap();
  const readyCallback = useRef(onReady);
  readyCallback.current = onReady;

  useMapEvents({
    click(event) {
      const lon = ((((event.latlng.lng + 180) % 360) + 360) % 360) - 180;
      onLocate(mapLatitude(event.latlng.lat), lon);
    },
    moveend() {
      const center = map.getCenter();
      onMove(center.lat, ((((center.lng + 180) % 360) + 360) % 360) - 180);
    },
  });

  useEffect(() => {
    if (!safeCoordinates(focus.lat, focus.lon)) return;
    const reduceMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    map.flyTo(
      [mapLatitude(focus.lat), focus.lon],
      focus.zoom ?? map.getZoom(),
      {
        animate: !reduceMotion,
        duration: 1.1,
      },
    );
    onMove(mapLatitude(focus.lat), focus.lon);
  }, [map, focus.lat, focus.lon, focus.zoom, focus.nonce, onMove]);

  useEffect(() => {
    const container = map.getContainer();
    const observer = new ResizeObserver(() =>
      map.invalidateSize({ pan: false }),
    );
    observer.observe(container);
    map.whenReady(() => readyCallback.current?.());
    return () => observer.disconnect();
  }, [map]);

  return null;
}

function PointTooltip({ point }: { point: MapPoint }) {
  return (
    <Tooltip
      className="world-map-tooltip"
      direction="top"
      offset={[0, -8]}
      opacity={1}
    >
      <span
        className="world-map-tooltip-kind"
        style={{ color: pointColor(point) }}
      >
        {pointLabel(point)}
      </span>
      <strong>{point.title}</strong>
      {point.subtitle && <span>{point.subtitle}</span>}
      <small>{coordinateLabel(point.lat, point.lon)}</small>
    </Tooltip>
  );
}

function DataPoint({
  point,
  selected,
  onSelect,
}: {
  point: MapPoint;
  selected: boolean;
  onSelect: WorldMapProps["onSelect"];
}) {
  const ref = useRef<LeafletCircleMarker>(null);

  useEffect(() => {
    const element = ref.current?.getElement();
    if (!element) return;
    element.setAttribute("tabindex", "0");
    element.setAttribute("role", "button");
    element.setAttribute("aria-label", `${pointLabel(point)}: ${point.title}`);
    function activate(event: Event) {
      const key = (event as KeyboardEvent).key;
      if (key !== "Enter" && key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      onSelect(point);
    }
    element.addEventListener("keydown", activate);
    return () => element.removeEventListener("keydown", activate);
  }, [point, onSelect]);

  return (
    <CircleMarker
      ref={ref}
      center={[point.lat, point.lon]}
      radius={
        point.kind === "earthquake"
          ? Math.max(4, Math.min(14, (point.magnitude ?? 1) * 1.6 + 2))
          : point.kind === "infrastructure"
            ? 5
            : 6
      }
      pathOptions={{
        color: selected ? "#ffffff" : pointColor(point),
        fillColor: pointColor(point),
        fillOpacity: selected ? 0.85 : 0.3,
        weight: selected ? 2.5 : 1.3,
        className: `world-map-point world-map-point--${point.kind}${selected ? " world-map-point--selected" : ""}`,
        bubblingMouseEvents: false,
      }}
      eventHandlers={{
        click: (event) => {
          DomEvent.stopPropagation(event.originalEvent);
          onSelect(point);
        },
      }}
    >
      <PointTooltip point={point} />
    </CircleMarker>
  );
}

function IconPoint({
  point,
  selected,
  onSelect,
}: {
  point: MapPoint;
  selected: boolean;
  onSelect: WorldMapProps["onSelect"];
}) {
  const ref = useRef<LeafletMarker>(null);
  const type = point.icon ?? "satellite";
  const icon = useMemo(() => {
    if (point.kind === "iss" && !point.icon) return issIcon;
    const heading =
      type === "aircraft" && Number.isFinite(point.heading)
        ? ((point.heading! % 360) + 360) % 360
        : 0;
    return divIcon({
      className: `world-map-object-icon world-map-object-icon--${type}${selected ? " world-map-object-icon--selected" : ""}`,
      // Only a finite numeric heading enters this application-owned static SVG.
      html: `<svg viewBox="0 0 32 32" aria-hidden="true" style="transform:rotate(${heading}deg)">${OBJECT_GLYPHS[type]}</svg>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
    });
  }, [point.kind, point.icon, point.heading, type, selected]);
  useEffect(() => {
    const element = ref.current?.getElement();
    if (!element) return;
    element.style.setProperty("--object-color", pointColor(point));
    element.setAttribute("aria-label", `${pointLabel(point)}: ${point.title}`);
  }, [point, icon]);
  return (
    <Marker
      ref={ref}
      position={[point.lat, point.lon]}
      icon={icon}
      zIndexOffset={
        selected
          ? 1200
          : point.kind === "iss" || type === "satellite"
            ? 1000
            : 300
      }
      eventHandlers={{
        click: (event) => {
          DomEvent.stopPropagation(event.originalEvent);
          onSelect(point);
        },
        keydown: (event) => {
          if (
            event.originalEvent.key !== "Enter" &&
            event.originalEvent.key !== " "
          )
            return;
          DomEvent.stop(event.originalEvent);
          onSelect(point);
        },
      }}
      keyboard
      title={`${pointLabel(point)}: ${point.title}`}
    >
      <PointTooltip point={point} />
    </Marker>
  );
}

export default function WorldMap({
  points,
  layers,
  focus,
  selectedId,
  onSelect,
  onLocate,
  satellite,
  onReady,
}: WorldMapProps) {
  const [center, setCenter] = useState({
    lat: mapLatitude(focus.lat),
    lon: focus.lon,
  });
  // A stable handler keeps viewport changes from retriggering the focus effect.
  const handleMove = useRef((lat: number, lon: number) =>
    setCenter({ lat, lon }),
  ).current;
  const visiblePoints = useMemo(
    () =>
      points.filter(
        (point) =>
          layers[point.kind] !== false && safeCoordinates(point.lat, point.lon),
      ),
    [points, layers],
  );

  const graticule = useMemo(
    () => [
      ...Array.from(
        { length: 11 },
        (_, i) =>
          [
            [-85, -150 + i * 30],
            [85, -150 + i * 30],
          ] as [number, number][],
      ),
      ...Array.from(
        { length: 7 },
        (_, i) =>
          [
            [-60 + i * 20, -180],
            [-60 + i * 20, 180],
          ] as [number, number][],
      ),
    ],
    [],
  );

  return (
    <div
      className={`world-map ${satellite ? "world-map--satellite" : "world-map--dark"}`}
    >
      <MapContainer
        center={
          safeCoordinates(focus.lat, focus.lon)
            ? [mapLatitude(focus.lat), focus.lon]
            : [-14.2, -51.9]
        }
        zoom={focus.zoom ?? 3}
        minZoom={2}
        maxZoom={18}
        zoomControl={false}
        attributionControl
        worldCopyJump
        maxBounds={[
          [-MERCATOR_MAX_LAT, -180],
          [MERCATOR_MAX_LAT, 180],
        ]}
        maxBoundsViscosity={0.8}
        className="world-map-canvas"
      >
        {satellite ? (
          <TileLayer
            key="nasa-blue-marble"
            url="https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/2004-08-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg"
            attribution='Imagens: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noreferrer">NASA GIBS / Blue Marble</a>'
            maxNativeZoom={8}
            maxZoom={18}
            className="world-map-nasa-tiles"
          />
        ) : (
          <TileLayer
            key="openstreetmap"
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
            className="world-map-osm-tiles"
            maxZoom={18}
          />
        )}
        {graticule.map((line, index) => (
          <Polyline
            key={index}
            positions={line}
            pathOptions={{
              color: "#a2d7d9",
              weight: 0.6,
              opacity: satellite ? 0.12 : 0.1,
              interactive: false,
              dashArray: "3 8",
            }}
          />
        ))}
        {visiblePoints
          .filter((point) => point.path && point.path.length > 1)
          .map((point) => (
            <Polyline
              key={`path-${point.id}`}
              positions={point.path!.filter(([lat, lon]) =>
                safeCoordinates(lat, lon),
              )}
              pathOptions={{
                color: pointColor(point),
                weight: selectedId === point.id ? 7 : 4,
                opacity: selectedId === point.id ? 1 : 0.75,
                bubblingMouseEvents: false,
              }}
              eventHandlers={{
                click: (event: LeafletMouseEvent) => {
                  DomEvent.stopPropagation(event.originalEvent);
                  onSelect(point);
                },
              }}
            >
              <PointTooltip point={point} />
            </Polyline>
          ))}
        {visiblePoints.map((point) =>
          point.icon || point.kind === "iss" ? (
            <IconPoint
              key={point.id}
              point={point}
              selected={selectedId === point.id}
              onSelect={onSelect}
            />
          ) : (
            <DataPoint
              key={point.id}
              point={point}
              selected={selectedId === point.id}
              onSelect={onSelect}
            />
          ),
        )}
        {safeCoordinates(focus.lat, focus.lon) && (
          <Marker
            position={[focus.lat, focus.lon]}
            icon={locationIcon}
            interactive={false}
            zIndexOffset={-100}
          />
        )}
        <MapController
          focus={focus}
          onLocate={onLocate}
          onReady={onReady}
          onMove={handleMove}
        />
        <ZoomControl
          position="bottomright"
          zoomInTitle="Aproximar mapa"
          zoomOutTitle="Afastar mapa"
        />
        <ScaleControl position="bottomleft" imperial={false} />
      </MapContainer>
      <div className="world-map-vignette" aria-hidden="true" />
      <div className="world-map-grid-corners" aria-hidden="true">
        <i />
        <i />
        <i />
        <i />
      </div>
      <div className="world-map-reticle" aria-hidden="true">
        <span />
        <span />
      </div>
      <div className="world-map-telemetry" aria-live="off">
        <span className="world-map-telemetry-dot" />
        <span>{coordinateLabel(center.lat, center.lon)}</span>
        <span className="world-map-telemetry-mode">
          {satellite ? "NASA · BLUE MARBLE" : "OPENSTREETMAP · MERCATOR"}
        </span>
      </div>
      {satellite && (
        <div className="world-map-imagery-note">
          Mosaico de referência · 2004
        </div>
      )}
    </div>
  );
}
