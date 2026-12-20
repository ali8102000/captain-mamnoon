import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const screen=readFileSync(new URL("../app/request/[id].tsx",import.meta.url),"utf8");
const proxy=readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts",import.meta.url),"utf8");
const proxyOrMapsProxy = typeof mapsProxy === "string" ? mapsProxy : proxy;
const checks=[
  ["live tracking fails closed instead of falling back from Google traffic routing", proxyOrMapsProxy.includes("if(includeGeometry&&!routed)") && proxyOrMapsProxy.includes("if(!includeGeometry&&!routed&&osrmBase)") && proxyOrMapsProxy.indexOf("if(includeGeometry&&!routed)") < proxyOrMapsProxy.indexOf("if(!routed)")],
  ["Waze remains available as external navigation", screen.includes('openTaxiNavigation("waze")') && screen.includes("https://waze.com/ul?ll=")],
 ["Google Routes API computes street geometry",proxy.includes("routes.googleapis.com/directions/v2:computeRoutes")&&proxy.includes("decodeGooglePolyline")],
 ["live customer/provider tracking subscribes to live_locations",screen.includes('table: "live_locations"')],
 ["provider GPS updates every four seconds or five metres",screen.includes("timeInterval: 4000, distanceInterval: 5")],
 ["remaining route follows live provider location",screen.includes("trimRoadRouteBehindProvider")&&screen.includes("route.slice(nearestIndex)")],
 ["both tracking maps use the remaining road route",(screen.match(/coordinates={visibleRoadRoute\.points}/g)??[]).length>=2],
 ["route casing and blue route use street-scale widths",screen.includes('strokeColor="#FFFFFF" strokeWidth={18}')&&screen.includes('strokeColor="#123BFA" strokeWidth={12}')],
];
for(const [name,ok] of checks) console.log((ok?"PASS ":"FAIL ")+name);
assert.ok(checks.every(([,ok])=>ok),"Captain live road route checks failed.");
console.log(`\\n${checks.length} live road route checks passed.`);
