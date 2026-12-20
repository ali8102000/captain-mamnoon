import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
assert.ok(source.includes("useSafeAreaInsets"), "safe-area hook must be imported and used");
assert.ok(source.includes('import { Appearance, Linking } from "react-native";'), "system appearance must select the correct emerald palette");
assert.ok(source.includes('Appearance.getColorScheme() === "dark"'), "dark mode must be detected using the system appearance API");
assert.ok(source.includes("const insets = useSafeAreaInsets();"), "safe-area insets must be read");
assert.ok(source.includes("bottom: Math.max(insets.bottom, 12)"), "bottom overlays must clear the Android navigation area");
assert.ok(source.includes('brand: "#087A5B"'), "light request accent must be Mamnoon emerald");
assert.ok(source.includes('brand: "#45C99B"'), "dark request accent must be Mamnoon emerald");
assert.ok(!/#8B7CF6|#B8B0F5|#7566D8|#5142B8/.test(source), "legacy purple search accents must be removed");
if (source.includes("styles.customerSearchPanel")) {
  assert.ok(source.includes("height: customerSearchSheetHeight, bottom: Math.max(insets.bottom, 12)"), "customer search panel must clear the navigation area");
}
console.log("Request safe-area and emerald theme checks passed.");
