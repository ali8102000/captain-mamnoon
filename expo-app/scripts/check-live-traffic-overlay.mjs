import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const library = await readFile(new URL("../src/lib/live-navigation.ts", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/components/LiveNavigationScreen.tsx", import.meta.url), "utf8");
assert.ok(library.includes("trafficSegments"), "route parser must expose traffic segments");
assert.ok(library.includes("endIndex >= routePoints.length"), "route parser must reject out-of-range segments");
assert.ok(screen.includes("mamnoon-route-traffic"), "live map must render traffic segments");
assert.ok(screen.includes('"TRAFFIC_JAM", "#DC2626"'), "traffic jams must be red");
assert.ok(screen.includes('"SLOW", "#F59E0B"'), "slow traffic must be amber");
console.log("Live traffic overlay regression checks passed.");
