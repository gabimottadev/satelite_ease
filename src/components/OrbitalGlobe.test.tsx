import { describe, expect, it } from "vitest";
import { EARTH_RADIUS_KM, orbitalPosition } from "./OrbitalGlobe";

describe("orbitalPosition", () => {
  it("preserva a escala física entre altitude e raio da Terra", () => {
    expect(orbitalPosition(-12.97, -38.5, 420).length()).toBeCloseTo(
      1 + 420 / EARTH_RADIUS_KM,
      12,
    );
    expect(orbitalPosition(20, 30, 35786).length()).toBeCloseTo(
      1 + 35786 / EARTH_RADIUS_KM,
      12,
    );
    expect(orbitalPosition(10, 20, 11).length()).toBeCloseTo(
      1 + 11 / EARTH_RADIUS_KM,
      12,
    );
  });

  it("alinha meridianos e polos à textura equiretangular", () => {
    expect(orbitalPosition(0, 0).toArray()).toEqual([1, 0, -0]);
    expect(orbitalPosition(90, 0).y).toBeCloseTo(1, 12);
    expect(orbitalPosition(-90, 0).y).toBeCloseTo(-1, 12);
    expect(orbitalPosition(0, 90).z).toBeCloseTo(-1, 12);
    expect(orbitalPosition(0, -90).z).toBeCloseTo(1, 12);
    expect(orbitalPosition(0, 180).x).toBeCloseTo(-1, 12);
  });

  it("rejeita coordenadas e altitudes sem posição física válida", () => {
    expect(() => orbitalPosition(NaN, 0)).toThrow(RangeError);
    expect(() => orbitalPosition(91, 0)).toThrow(RangeError);
    expect(() => orbitalPosition(0, 181)).toThrow(RangeError);
    expect(() => orbitalPosition(0, 0, -EARTH_RADIUS_KM)).toThrow(RangeError);
  });
});
