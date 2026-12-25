import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = await readFile(new URL("../app/_layout.tsx", import.meta.url), "utf8");
const auth = await readFile(new URL("../app/auth.tsx", import.meta.url), "utf8");
const profile = await readFile(new URL("../app/complete-profile.tsx", import.meta.url), "utf8");

assert.ok(root.includes('SafeAreaProvider, SafeAreaView'), "root layout must use the safe-area view");
assert.ok(root.includes('<SafeAreaView edges={["bottom"]}'), "the app viewport must reserve Android navigation-bar inset globally");
assert.ok(root.includes("</SafeAreaView>\n      </AuthProvider>"), "the safe-area frame must wrap every app screen and bottom overlay");
assert.ok(auth.includes('edges={["top", "left", "right"]}'), "auth screen must not apply the bottom inset twice");
assert.ok(profile.includes('edges={["top", "left", "right"]}'), "profile completion screen must not apply the bottom inset twice");

console.log("Global Android system-navigation safe-area checks passed.");
