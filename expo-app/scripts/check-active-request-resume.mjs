import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const component = readFileSync("src/components/active-provider-request-banner.tsx", "utf8");
const home = readFileSync("app/home.tsx", "utf8");

assert.ok(component.includes('from("service_request_providers")'), "worker team assignments must be restored");
assert.ok(component.includes('eq("provider_id", userId)'), "provider queries must be scoped to the signed-in provider");
assert.ok(component.includes('["searching", "accepted", "in_progress"]'), "worker team requests must resume before the team is full");
assert.ok(component.includes('["accepted", "in_progress"]'), "driver and Naql active requests must resume");
assert.ok(component.includes('setInterval(() => void refresh(), 10000)'), "active request recovery must retry after reconnect");
assert.ok(component.includes('pathname: "/request/[id]"'), "the banner must reopen the canonical request detail route");
assert.ok(home.includes('import { ActiveProviderRequestBanner } from "@/components/active-provider-request-banner"'));
assert.ok(home.includes("<ActiveProviderRequestBanner role={selectedRole} />"));
console.log("Provider active-request recovery checks passed.");
