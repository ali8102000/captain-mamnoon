import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(new URL(path, import.meta.url), "utf8");
const requestDetails = read("../app/request/[id].tsx");
const incomingOffer = read("../src/components/incoming-request-modal.tsx");

for (const token of [
  "largeOffersCard: { backgroundColor: palette.surface",
  "borderRadius: 22",
  "largeOfferItem: { backgroundColor: palette.surfaceSoft",
  "largeOfferPrice: { fontSize: 21",
  "largeOfferAccept: { minHeight: 48",
]) {
  assert.ok(requestDetails.includes(token), `request offer card visual contract missing: ${token}`);
}

for (const token of [
  "card: { backgroundColor: palette.surface",
  "details: { backgroundColor: palette.surfaceSoft",
  "detailLabel: { color: palette.muted",
  "detailValue: { color: palette.ink",
  "priceValue: { color: palette.brand",
  "accept: { backgroundColor: palette.brand",
]) {
  assert.ok(incomingOffer.includes(token), `incoming offer modal visual contract missing: ${token}`);
}

assert.ok(!incomingOffer.includes('card: { backgroundColor: "#111827"'), "incoming offer modal must not force dark mode");
assert.ok(requestDetails.includes("acceptLargeOffer") && requestDetails.includes("rejectLargeOffer"), "customer offer accept/reject actions must remain wired");
assert.ok(requestDetails.includes("sendLargeVehicleOffer") && requestDetails.includes("submit_worker_service_offer"), "provider counter-offer flows must remain wired");

console.log("PASS customer/provider offer cards share theme-aware visual tokens");
console.log("PASS incoming offer modal is theme-aware and preserves offer actions");
