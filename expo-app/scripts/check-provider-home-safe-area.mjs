import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../app/home.tsx", import.meta.url), "utf8");
assert.match(source, /const bottomOffset = Math\.max\(insets\.bottom, 32\);/, "provider map controls must clear Android system navigation");
assert.match(source, /bottom: Math\.max\(insets\.bottom, 32\) \+ 12/, "provider bottom bar must sit above Android system navigation");
assert.match(source, /useSafeAreaInsets/, "provider home must use safe-area insets");
console.log("Provider home safe-area regression checks passed.");
