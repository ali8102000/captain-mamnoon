import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const screen=readFileSync(new URL("../app/request/[id].tsx",import.meta.url),"utf8");
const proxy=readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts",import.meta.url),"utf8");
const mapComponent = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const proxyOrMapsProxy = typeof mapsProxy === "string" ? mapsProxy : proxy;
const checks=[
  ["provider collapsed tracking sheet shows the customer's real profile photo and name", screen.includes("collapsedCustomerCard") && screen.includes("otherProfile.avatar_url") && screen.includes("otherProfile.full_name")],
  ["provider collapsed tracking sheet has customer call and message actions", screen.includes("collapsedCustomerCall") && screen.includes("callMamnoonPhone(otherProfile.phone!)") && screen.includes("collapsedCustomerChat") && screen.includes('pathname: "/request/chat/[id]"')],
  ["provider collapsed tracking sheet shows customer contact details instead of vehicle plate", screen.includes("collapsedCustomerPhone") && screen.includes("الزبون صاحب الطلب") && !screen.includes("collapsedCustomerPlate")],
  ["live tracking fails closed instead of falling back from Google traffic routing", proxyOrMapsProxy.includes("if(includeGeometry&&!routed)") && proxyOrMapsProxy.includes("if(!includeGeometry&&!routed&&osrmBase)") && proxyOrMapsProxy.indexOf("if(includeGeometry&&!routed)") < proxyOrMapsProxy.indexOf("if(!routed)")],
  ["Waze remains available as external navigation", screen.includes('openTaxiNavigation("waze")') && screen.includes("https://waze.com/ul?ll=")],
 ["Google Routes API computes street geometry",proxy.includes("routes.googleapis.com/directions/v2:computeRoutes")&&proxy.includes("decodeGooglePolyline")],
 ["live customer/provider tracking subscribes to live_locations",screen.includes('table: "live_locations"')],
 ["provider GPS updates every four seconds or five metres",screen.includes("timeInterval: 4000, distanceInterval: 5")],
 ["remaining route follows live provider location",screen.includes("trimRoadRouteBehindProvider")&&screen.includes("route.slice(nearestIndex)")],
 ["both tracking maps use the remaining road route",(screen.match(/coordinates={visibleRoadRoute\.points}/g)??[]).length>=2],
 ["route casing and blue route use street-scale widths",screen.includes('strokeColor="#FFFFFF" strokeWidth={18}')&&screen.includes('strokeColor="#123BFA" strokeWidth={12}')],

  ["street basemap uses OpenFreeMap and does not consume Google Maps tile credits", mapComponent.includes("https://tiles.openfreemap.org/styles/liberty")],
  ["collapsed customer tracking map displays ETA and route status", screen.includes("وقت الوصول المتوقع") && screen.includes("driverEtaMinutes") && screen.includes("بانتظار موقع الكابتن")],
  ["tracking vehicle marker uses local detailed vector artwork without remote legacy assets", screen.includes("function TaxiCarMarker") && screen.includes("SvgPath") && !screen.includes("mamnoonChatGPT/main/public/vehicle-icons") && !screen.includes("mamnoonChatGPT/main/src/assets/car-luxury.png")],
  ["customer and provider positions use white start bubble and orange pickup pin", screen.includes("function LocationTargetMarker") && screen.includes('title === "نقطة انطلاق الزبون" ? "الانطلاق"') && screen.includes('dotColor = kind === "provider" ? "#087653" : "#F28C28"') && screen.includes('backgroundColor: "#FFFFFF"')],
];
for(const [name,ok] of checks) console.log((ok?"PASS ":"FAIL ")+name);
assert.ok(checks.every(([,ok])=>ok),"Captain live road route checks failed.");
console.log(`\\n${checks.length} live road route checks passed.`);
