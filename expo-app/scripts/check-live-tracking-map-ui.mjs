import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const map = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const screen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const proxy = readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts", import.meta.url), "utf8");
const tripChangeClient = readFileSync(new URL("../src/lib/trip-change.ts", import.meta.url), "utf8");
const finalizer = readFileSync(new URL("../../supabase/functions/auto-taxi-pricing/index.ts", import.meta.url), "utf8");

assert.match(map, /tiles\.openfreemap\.org\/styles\/liberty/, "map must use a visible road basemap");
assert.match(map, /export function Polyline/, "map renderer must expose a real geographic polyline");
assert.match(map, /LineString/, "route line must be rendered from geographic coordinates");
assert.match(screen, /function TaxiCarMarker/, "tracking screen must render a custom vehicle marker");
assert.doesNotMatch(screen, /mamnoonChatGPT\/main\/public\/vehicle-icons/, "tracking must not depend on a broken legacy vehicle image host");
assert.match(screen, /driverEtaMinutes != null/, "customer tracking must display calculated ETA when available");
assert.equal([...screen.matchAll(/\{acceptedMapMode && isCustomer && request\.status === "accepted" && \(/g)].length, 1, "accepted-trip ETA overlay must render exactly once");
assert.match(screen, /Google Routes/, "customer tracking must identify Google route traffic source");
assert.match(screen, /roadRoutePoints\.length > 1/, "route line must require actual route geometry");
assert.match(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id\]\)/, "tracking sheet must only reset when the request changes");
assert.doesNotMatch(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id,\s*request\?\.status\]/, "status refreshes must not collapse the tracking sheet");
assert.match(screen, /if \(active && !error && data\) setOtherProfile\(data\)/, "transient profile read failures must preserve the last known identity");
assert.match(screen, /if \(!vehicleError && vehicle\)[\s\S]{0,120}setVehicleDetails\(vehicle\)/, "vehicle details must be retained only after a successful public vehicle read");
assert.match(proxy, /TRAFFIC_AWARE_OPTIMAL/, "route proxy must request traffic-aware Google Routes");
assert.match(proxy, /TRAFFIC_ON_POLYLINE/, "route proxy must request traffic-aware route geometry");
assert.match(map, /onPress\?: \(coordinate: MamnoonCoordinate\) => void/, "map must expose geographic tap coordinates for trip changes");
assert.match(screen, /enableTreasureMagnifier=\{false\}/, "provider apps must never overlay treasure artwork on geographic tracking maps");
assert.match(screen, /submitTripChangeProposal/, "tracking UI must submit trip change proposals through the client helper");
assert.match(screen, /trip_change_proposals/, "tracking UI must subscribe to trip change proposals");
assert.match(screen, /const tripChangePending = tripChangeProposal\?\.status === "pending"/, "pending trip changes must respect their expiry timestamp");
assert.match(screen, /tripChangeExpiresAt > dispatchClock/, "expired pending proposals must stop blocking new changes in real time");
assert.match(screen, /tripChangeExpired/, "expired proposals must be shown as expired instead of pending");
assert.match(screen, /if \(tripChangeBusy \|\| tripChangePending\) return;/, "only a genuinely unexpired proposal may block trip options");
assert.match(finalizer, /provider_role,type,status/, "trusted finalizer must load the provider role for service requests");
assert.match(finalizer, /request\.provider_role!==\"worker\"[\s\S]{0,160}TRIP_CHANGE_REQUIRES_USTA/,
  "only an assigned Usta provider may finalize service work-site or duration changes");
assert.match(screen, /requested_by,target_user,change_type,payload,status,response_reason,expires_at/,
  "tracking UI proposal query must match the canonical shared Supabase schema");
assert.match(screen, /submitTripChange\("second_destination",\s*\{\s*extra_stops:/,
  "approved taxi and Usta work-site additions must use the shared second_destination contract");
assert.match(screen, /تغيير الوجهة/, "tracking sheet must expose destination changes");
assert.match(screen, /إضافة محطة/, "taxi and large transport tracking must expose extra stops");
assert.match(screen, /تمديد مدة العمل/, "Usta tracking must expose work duration extensions");
assert.match(screen, /extra_work_hours/, "Usta duration extension must use the backend proposal payload");
assert.match(screen, /round_trip/, "taxi trip options must support round trips");
assert.match(tripChangeClient, /respond_trip_change_proposal/, "counterparty decisions must use the guarded Supabase RPC");
assert.match(tripChangeClient, /finalizeChange/, "approved changes must be finalized through the trusted pricing Edge Function");
assert.match(tripChangeClient, /TripChangeFinalizationResult/, "trip change finalization must expose a typed result contract");
assert.doesNotMatch(tripChangeClient, /Promise<any>/, "trip change helper must not leak untyped results");
assert.match(screen, /const routeIntermediates = request\?\.type === "service" && hasServiceWorkSites/, "Usta routes must include approved work sites in order");
assert.match(screen, /tripStarted\s*\?\s*serviceStops\.map/, "taxi extra stops must be used only after the trip starts");
assert.match(screen, /serviceStops\[serviceStops\.length - 1\]/, "Usta route must target the newest approved work site");
assert.match(screen, /intermediates: routeIntermediates/, "live routes must use the role- and trip-state-specific waypoint sequence");
assert.match(proxy, /body\.intermediates/, "maps proxy must validate extra stop waypoints");
assert.match(proxy, /intermediates:intermediates\.map/, "Google Routes must receive extra stop waypoints");



assert.match(screen, /tripOptionsVisible/, "trip options must use an interactive bottom-sheet modal, not nested alerts");
assert.match(screen, /isCustomer \|\| request\.provider_id === user\?\.id/, "only the customer and assigned primary provider may submit trip changes");
assert.match(screen, /ذهاب فقط/, "trip options must allow returning to one-way travel");
assert.match(screen, /الأجرة الحالية/, "trip options must show the current agreed fare");
assert.match(screen, /الأجرة الجديدة تُحسب/, "trip options must explain when the recalculated fare becomes authoritative");
assert.match(screen, /مدة التوقف/, "trip options must expose stop duration choices");
assert.match(screen, /إضافة موقع عمل ثانٍ/, "Usta must be able to propose a second work site");
assert.match(screen, /عرض النقل المتفق عليه ثابتاً/, "large-vehicle route changes must disclose that the negotiated offer is unchanged");
assert.match(screen, /السعر المتفق عليه لا يتغير/, "Usta duration and work-site changes must disclose that the agreed price is unchanged");
assert.match(screen, /setTripOptionsVisible\(true\)/, "the trip-options action must open its interactive sheet");

console.log("Live tracking map regression checks passed.");
