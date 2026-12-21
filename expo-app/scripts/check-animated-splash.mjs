import { readFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";

const root = process.cwd();
const component = readFileSync(join(root, "src/components/animated-mamnoon-splash.tsx"), "utf8");
const entry = readFileSync(join(root, "app/index.tsx"), "utf8");
const appConfig = JSON.parse(readFileSync(join(root, "app.json"), "utf8"));

assert.match(component, /toValue: 258/);
assert.match(component, /toValue: -258/);
assert.match(component, /underlineWidth/);
assert.match(component, /fontFamily: "Tajawal_900Black"/);
assert.match(component, /accessibilityLabel="ممنون"/);
assert.match(component, /toValue: 0,[\s\S]*duration: 260/);
assert.doesNotMatch(component, /Animated\.Image|logoSource|brandLatin|MAMNOON/);
assert.match(entry, /<AnimatedMamnoonSplash\s*\/>/);
assert.doesNotMatch(entry, /mamnoonLogo|logoSource/);
assert.equal(appConfig.expo.splash.image, undefined);
assert.equal(appConfig.expo.splash.backgroundColor.toLowerCase(), "#0800ff");
assert.match(entry, /STARTUP_MIN_DURATION_MS/);
assert.doesNotMatch(entry, /app\/home\.tsx/);
console.log("Handwritten Arabic Mamnoon splash regression checks passed.");
