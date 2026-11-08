export interface Aircraft {
  id: string;
  callsign: string;
  lat: number;
  lon: number;
  altitude: number | null;
  heading: number | null;
  speed: number | null;
  verticalRate: number | null;
  onGround: boolean;
  observedAt: string;
  registration?: string;
  type?: string;
  sourceUrl: string;
  altitudeReference?: "barometric" | "geometric" | "ground" | "unknown";
}
export interface PublicCamera {
  id: string;
  title: string;
  lat: number;
  lon: number;
  imageUrl?: string;
  videoUrl?: string;
  sourceUrl: string;
  kind: "snapshot" | "video";
  updatedAt?: string;
}
export interface TrafficSegment {
  id: string;
  title: string;
  lat: number;
  lon: number;
  speedKmh: number | null;
  travelTimeSeconds: number | null;
  observedAt?: string;
  path?: [number, number][];
  sourceUrl?: string;
  measurementType?: "speed" | "disruption";
  description?: string;
  severity?: string;
  category?: string;
  status?: string;
  startTime?: string;
  endTime?: string;
  sourceSpeed?: number | null;
  sourceSpeedUnit?: string;
}
