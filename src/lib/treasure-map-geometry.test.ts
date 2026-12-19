import { describe, expect, it } from "vitest";
import {
  clampMagnifierOrigin,
  getMagnifierSamplePoint,
  getTreasureMagnifierZoom,
  TREASURE_MAGNIFIER_SCALE,
} from "../../expo-app/src/lib/treasure-map-geometry.js.js";

describe("treasure map magnifier geometry", () => {
  it("uses a real three-times camera zoom delta", () => {
    const baseZoom = 12;
    const lensZoom = getTreasureMagnifierZoom(baseZoom);

    expect(2 ** (lensZoom - baseZoom)).toBeCloseTo(TREASURE_MAGNIFIER_SCALE, 8);
  });

  it("keeps the lens zoom within the supported map zoom range", () => {
    expect(getTreasureMagnifierZoom(20)).toBeLessThanOrEqual(22);
    expect(getTreasureMagnifierZoom(Number.NaN)).toBeCloseTo(14 + Math.log2(3), 8);
  });

  it("samples the geographic coordinate under the center of the lens", () => {
    expect(getMagnifierSamplePoint({ x: 20, y: 40 }, 160)).toEqual({ x: 100, y: 120 });
  });

  it("clamps a dragged lens to the visible map viewport", () => {
    expect(
      clampMagnifierOrigin({ x: 900, y: -40 }, { width: 400, height: 700 }, 220),
    ).toEqual({ x: 180, y: 0 });
  });

  it("keeps the lens at the origin when the viewport is smaller than its drag area", () => {
    expect(
      clampMagnifierOrigin({ x: 90, y: 90 }, { width: 120, height: 140 }, 220),
    ).toEqual({ x: 0, y: 0 });
  });

  it("safely handles non-finite touch and viewport values", () => {
    expect(
      clampMagnifierOrigin(
        { x: Number.NaN, y: Number.POSITIVE_INFINITY },
        { width: Number.NaN, height: 250 },
        100,
      ),
    ).toEqual({ x: 0, y: 0 });
    expect(getMagnifierSamplePoint({ x: Number.NaN, y: 10 }, 100)).toEqual({ x: 50, y: 60 });
  });
});
