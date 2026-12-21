import { describe, expect, it } from "vitest";
import { routeFromProxy } from "../../expo-app/src/lib/live-navigation";

describe("live traffic route segment parsing", () => {
  it("keeps only valid in-range segments and normalizes speed classes", () => {
    const route = routeFromProxy({
      distanceKm: 1,
      durationMin: 5,
      routePoints: [
        { lat: 32, lng: 44 },
        { lat: 32.001, lng: 44.001 },
        { lat: 32.002, lng: 44.002 },
      ],
      routeSteps: [],
      trafficSegments: [
        { startIndex: 0, endIndex: 2, speed: "TRAFFIC_JAM" },
        { startIndex: -1, endIndex: 1, speed: "SLOW" },
        { startIndex: 1, endIndex: 1, speed: "NORMAL" },
        { startIndex: 0, endIndex: 9, speed: "SLOW" },
        { startIndex: 1, endIndex: 2, speed: "fast" },
      ],
    });
    expect(route.trafficSegments).toEqual([
      { startIndex: 0, endIndex: 2, speed: "TRAFFIC_JAM" },
      { startIndex: 1, endIndex: 2, speed: "UNKNOWN" },
    ]);
  });

  it("returns an empty segment list when traffic data is absent", () => {
    const route = routeFromProxy({ routePoints: [], routeSteps: [] });
    expect(route.trafficSegments).toEqual([]);
  });
});
