import {
  json2satrec,
  propagate,
  eciToGeodetic,
  gstime,
  degreesLat,
  degreesLong,
} from "satellite.js";

export interface OrbitalElement {
  id: string;
  noradId: number;
  name: string;
  epoch: string;
  periodMinutes: number;
  omm: Record<string, string | number>;
}
export interface OrbitalPosition {
  id: string;
  name: string;
  lat: number;
  lon: number;
  altitude: number;
  velocity: number;
  epoch: string;
  noradId: number;
  computedAt: string;
  kind: "satellite";
}
export interface OrbitCoordinate {
  lat: number;
  lon: number;
  altitude: number;
}
const records = new WeakMap<OrbitalElement, ReturnType<typeof json2satrec>>();

export function positionAt(
  element: OrbitalElement,
  date: Date,
): OrbitalPosition | null {
  const age = date.getTime() - Date.parse(element.epoch);
  if (!Number.isFinite(age) || age > 7 * 86400000 || age < -86400000)
    return null;
  try {
    let record = records.get(element);
    if (!record) {
      record = json2satrec(element.omm as Parameters<typeof json2satrec>[0]);
      records.set(element, record);
    }
    const state = propagate(record, date);
    if (!state?.position || !state.velocity || record.error) return null;
    const point = eciToGeodetic(state.position, gstime(date));
    const velocity =
      Math.hypot(state.velocity.x, state.velocity.y, state.velocity.z) * 3600;
    if (
      ![point.latitude, point.longitude, point.height, velocity].every(
        Number.isFinite,
      ) ||
      point.height < 80 ||
      point.height > 100000
    )
      return null;
    return {
      id: element.id,
      name: element.name,
      lat: degreesLat(point.latitude),
      lon: degreesLong(point.longitude),
      altitude: point.height,
      velocity,
      epoch: element.epoch,
      noradId: element.noradId,
      computedAt: date.toISOString(),
      kind: "satellite",
    };
  } catch {
    return null;
  }
}

export function orbitFor(
  element: OrbitalElement,
  date: Date,
  samples = 96,
): OrbitCoordinate[] {
  if (!Number.isFinite(element.periodMinutes) || element.periodMinutes <= 0)
    return [];
  const count = Math.min(180, Math.max(24, Math.floor(samples)));
  return Array.from({ length: count + 1 }, (_, i) =>
    positionAt(
      element,
      new Date(date.getTime() + (element.periodMinutes * 60000 * i) / count),
    ),
  )
    .filter((point): point is OrbitalPosition => point !== null)
    .map(({ lat, lon, altitude }) => ({ lat, lon, altitude }));
}
