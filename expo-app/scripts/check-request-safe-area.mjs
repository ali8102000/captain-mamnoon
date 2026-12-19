import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
assert.match(source, /useSafeAreaInsets/);
assert.match(source, /const insets = useSafeAreaInsets\\(\\)/);
assert.match(source, /bottom: Math\\.max\\(insets\\.bottom, 12\\)/);
assert.match(source, /brand: "#087A5B"/);
assert.match(source, /brand: "#45C99B"/);
assert.doesNotMatch(source, /#8B7CF6|#B8B0F5|#7566D8|#5142B8/);
if (source.includes("styles.customerSearchPanel")) {
  assert.match(source, /customerSearchPanel, \\{ height: customerSearchSheetHeight, bottom: Math\\.max\\(insets\\.bottom, 12\\) \\}/);
}
console.log("Request safe-area and emerald theme checks passed.");
