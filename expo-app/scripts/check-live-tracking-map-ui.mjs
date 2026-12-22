import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const map = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const screen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const proxy = readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts", import.meta.url), "utf8");

assert.match(map, /tiles\.openfreemap\.org\/styles\/liberty/, "map must use a visible road basemap");
assert.match(map, /export function Polyline/, "map renderer must expose a real geographic polyline");
assert.match(map, /LineString/, "route line must be rendered from geographic coordinates");
assert.match(screen, /function TaxiCarMarker/, "tracking screen must render a custom vehicle marker");
assert.doesNotMatch(screen, /mamnoonChatGPT\/main\/public\/vehicle-icons/, "tracking must not depend on a broken legacy vehicle image host");
assert.match(screen, /driverEtaMinutes != null/, "customer tracking must display calculated ETA when available");
assert.equal([...screen.matchAll(/\{acceptedMapMode && isCustomer && request\.status === "accepted" && \(/g)].length, 1, "accepted-trip ETA overlay must render exactly once");
assert.match(screen, /Google Routes/, "customer tracking must identify Google route traffic source");
assert.match(screen, /roadRoutePoints\.length > 1/, "route line must require actual route geometry");
assert.match(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id\]\)/, "tracking sheet must only reset when the request changes");
assert.doesNotMatch(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id,\s*request\?\.status\]/, "status refreshes must not collapse the tracking sheet");
assert.match(screen, /if \(active && !error && data\) setOtherProfile\(data\)/, "transient profile read failures must preserve the last known identity");
assert.match(screen, /if \(!vehicleError && vehicle\) setVehicleDetails\(vehicle\)/, "vehicle details must be retained only after a successful public vehicle read");
assert.match(proxy, /TRAFFIC_AWARE_OPTIMAL/, "route proxy must request traffic-aware Google Routes");
assert.match(proxy, /TRAFFIC_ON_POLYLINE/, "route proxy must request traffic-aware route geometry");

console.log("Live tracking map regression checks passed.");
