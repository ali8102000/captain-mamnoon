import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { parseTrafficSegments } from "../src/lib/traffic-segments.js";

const segments = parseTrafficSegments([
  { startIndex: 0, endIndex: 2, speed: "TRAFFIC_JAM" },
  { startIndex: 0, endIndex: 3, speed: "SLOW" },
  { startIndex: -1, endIndex: 1, speed: "SLOW" },
  { startIndex: 1, endIndex: 1, speed: "NORMAL" },
  { startIndex: 0, endIndex: 9, speed: "SLOW" },
  { startIndex: 1, endIndex: 2, speed: "fast" },
], 3);
assert.deepEqual(segments, [
  { startIndex: 0, endIndex: 2, speed: "TRAFFIC_JAM" },
  { startIndex: 0, endIndex: 3, speed: "SLOW" },
  { startIndex: 1, endIndex: 2, speed: "UNKNOWN" },
]);
assert.deepEqual(parseTrafficSegments(undefined, 0), []);

const library = await readFile(new URL("../src/lib/live-navigation.ts", import.meta.url), "utf8");
const helper = await readFile(new URL("../src/lib/traffic-segments.js", import.meta.url), "utf8");
const screen = await readFile(new URL("../src/components/LiveNavigationScreen.tsx", import.meta.url), "utf8");
assert.ok(library.includes("parseTrafficSegments(payload?.trafficSegments"), "route parser must consume proxy traffic segments");
assert.ok(helper.includes("endIndex > routePointsLength"), "inclusive Google endpoint index must be accepted");
assert.ok(screen.includes("mamnoon-route-traffic"), "live map must render traffic segments");
assert.ok(screen.includes('"TRAFFIC_JAM", "#DC2626"'), "traffic jams must be red");
assert.ok(screen.includes('"SLOW", "#F59E0B"'), "slow traffic must be amber");
console.log("Live traffic overlay regression checks passed.");
