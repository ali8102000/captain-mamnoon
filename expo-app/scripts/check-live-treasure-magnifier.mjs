import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { clampMagnifierOrigin, getMagnifierSamplePoint, getTreasureMagnifierZoom } from "../../src/lib/treasure-map-geometry.js";

const mapSource = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const requestScreen = readFileSync(new URL("../app/request/new.tsx", import.meta.url), "utf8");
const trackingScreen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");

assert.ok(mapSource.includes("mapChildren: React.ReactNode"), "magnifier must accept the live map children");
assert.ok(mapSource.includes("{mapChildren}"), "lens map must render the same route and marker children");
assert.ok(mapSource.includes("mapChildren={children}"), "MapView must pass route and marker children to the lens");
assert.ok(mapSource.includes("mapRef.current?.unproject([point.x, point.y])"), "lens center must be resolved from the actual base-map viewport");
assert.ok(mapSource.includes("onRegionIsChanging={handleViewportIsChanging}"), "lens must follow live pan and zoom events");
assert.ok(mapSource.includes("setMapZoom(state.zoom)"), "base-map zoom changes must update the lens");
assert.ok(mapSource.includes("setMapCenter({ latitude: state.center[1], longitude: state.center[0] })"), "base-map center changes must update the lens");
assert.ok(mapSource.includes("enableTreasureMagnifier && <TreasurePaperOverlay />"), "treasure styling must remain limited to opted-in maps");
assert.ok(mapSource.includes("top: 76,"), "magnifier toggle must stay clear of the native compass area");

const newRequestMapCount = (requestScreen.match(/enableTreasureMagnifier/g) ?? []).length;
assert.equal(newRequestMapCount, 0, "location selection maps must stay clear and must not enable the treasure lens");
if (trackingScreen.includes("const searchingMapMode = Boolean(")) {
  assert.ok(trackingScreen.includes('isCustomer && ["pending", "searching"].includes(request.status)'), "customer treasure magnifier must be restricted to pending/searching mode");
  assert.ok(trackingScreen.includes("enableTreasureMagnifier={searchingMapMode}"), "customer treasure magnifier must be gated by search mode");
} else {
  assert.ok(trackingScreen.includes("enableTreasureMagnifier={false}"), "provider live-tracking maps must never render the customer treasure magnifier");
}
assert.ok(trackingScreen.includes("visibleRoadRoute.points"), "tracking screen must provide the live road route");
assert.ok(trackingScreen.includes("<TaxiCarMarker"), "tracking screen must provide the live vehicle marker");
assert.ok(trackingScreen.includes("<LocationTargetMarker"), "tracking screen must provide the customer/provider endpoint marker");

assert.equal(getTreasureMagnifierZoom(12), 12 + Math.log2(3), "lens zoom must provide a real 3x scale");
assert.deepEqual(getMagnifierSamplePoint({ x: 20, y: 40 }, 160), { x: 100, y: 120 }, "lens must sample its center point");
assert.deepEqual(
  clampMagnifierOrigin({ x: 900, y: -40 }, { width: 400, height: 700 }, 220),
  { x: 180, y: 0 },
  "dragging must keep the lens within the visible viewport",
);

console.log("Live treasure magnifier regression checks passed.");
