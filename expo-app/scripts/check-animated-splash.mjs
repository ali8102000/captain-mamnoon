import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const component = readFileSync(join(root, "src/components/animated-mamnoon-splash.tsx"), "utf8");
const entry = readFileSync(join(root, "app/index.tsx"), "utf8");

assert.match(component, /Animated\.sequence/);
assert.match(component, /toValue: 0, duration: 620/);
assert.match(component, /logoOpacity, \{ toValue: 1/);
assert.match(component, /accessibilityLabel="شعار ممنون"/);
assert.match(entry, /AnimatedMamnoonSplash/);
assert.match(entry, /STARTUP_MIN_DURATION_MS/);
assert.doesNotMatch(entry, /app\/home\.tsx/);
console.log("Animated Mamnoon splash regression checks passed.");
