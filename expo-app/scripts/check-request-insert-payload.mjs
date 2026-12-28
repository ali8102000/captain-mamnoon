import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(resolve(here, "../app/request/new.tsx"), "utf8");

assert.doesNotMatch(source, /status:\s*["']pending["']/);
assert.doesNotMatch(source, /distance_km:\s*null|price_estimate:\s*null/);
assert.ok(source.includes("customer_price: proposedPrice"), "negotiable requests must preserve the customer's budget");

console.log("Provider request insert payload checks passed.");
