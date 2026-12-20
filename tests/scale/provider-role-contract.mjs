import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const modal = await readFile(
  new URL("../../expo-app/src/components/incoming-request-modal.tsx", import.meta.url),
  "utf8",
);

assert.match(modal, /activeRole === "driver"/, "Provider availability must depend on the selected role.");
assert.match(modal, /\.eq\("provider_id", user\.id\)/, "Incoming offers must be scoped to the signed-in provider.");
assert.match(modal, /\.eq\("provider_role", activeRole\)/, "Incoming offers must be scoped to the selected provider role.");
assert.match(modal, /\.eq\("status", "pending"\)/, "Only pending offers may be presented as incoming.");
assert.match(modal, /recover_available_provider_offers/, "Late provider availability must recover eligible offers.");
assert.match(modal, /p_provider_role:\s*activeRole/, "Offer recovery must use the selected role.");
assert.match(modal, /rpc\("accept_service_request"/, "Standard acceptance must use the guarded database RPC.");
assert.match(modal, /rpc\("reject_request_offer"/, "Rejection must use the guarded database RPC.");
assert.match(modal, /rpc\("submit_large_vehicle_offer"/, "Captain app must retain its large-vehicle quote action.");

console.log("captain provider role contracts: all checks passed.");
