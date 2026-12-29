import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const map = readFileSync(new URL("../src/components/mamnoon-map.tsx", import.meta.url), "utf8");
const screen = readFileSync(new URL("../app/request/[id].tsx", import.meta.url), "utf8");
const chatScreen = readFileSync(new URL("../app/request/chat/[id].tsx", import.meta.url), "utf8");
const gpsFilter = readFileSync(new URL("../src/lib/live-location-filter.ts", import.meta.url), "utf8");
const proxy = readFileSync(new URL("../../supabase/functions/maps-proxy/index.ts", import.meta.url), "utf8");

assert.match(map, /tiles\.openfreemap\.org\/styles\/liberty/, "map must use a visible road basemap");
assert.match(map, /useColorScheme\(\)/, "map must react to the device color scheme");
assert.ok(map.includes("styles/dark"), "map must switch to a dark basemap in dark mode");
assert.match(screen, /useColorScheme\(\)/, "tracking screen must subscribe to system theme changes");
assert.match(screen, /colorScheme === "dark"/, "tracking sheet surfaces must use theme-aware colors");
assert.match(screen, /trackingSheetCompact \? 0\.12 : trackingSheetExpanded \? 0\.72 : 0\.3/, "tracking sheet must expose compact, default and expanded snap points");
assert.match(screen, /trackingSheetHidden/, "tracking sheet must support map-only hidden mode");
assert.match(screen, /إظهار التفاصيل/, "tracking screen must restore the sheet after map-only mode");
assert.match(map, /export function Polyline/, "map renderer must expose a real geographic polyline");
assert.match(map, /LineString/, "route line must be rendered from geographic coordinates");
assert.match(screen, /function TaxiCarMarker/, "tracking screen must render a custom vehicle marker");
assert.doesNotMatch(screen, /mamnoonChatGPT\/main\/public\/vehicle-icons/, "tracking must not depend on a broken legacy vehicle image host");
assert.match(screen, /driverEtaMinutes != null/, "customer tracking must display calculated ETA when available");
assert.match(screen, /Google Routes/, "customer tracking must identify Google route traffic source");
assert.match(screen, /roadRoutePoints\.length > 1/, "route line must require actual route geometry");
assert.match(screen, /setTrackingSheetExpanded\(false\);\s*setTrackingSheetCompact\(false\);\s*\}, \[request\?\.id\]\)/, "tracking sheet must only reset when the request changes");
assert.doesNotMatch(screen, /setTrackingSheetExpanded\(false\);\s*\}, \[request\?\.id,\s*request\?\.status\]/, "status refreshes must not collapse the tracking sheet");
assert.match(screen, /if \(active && !error && data\) setOtherProfile\(data\)/, "transient profile read failures must preserve the last known identity");
assert.match(screen, /if \(!vehicleError && vehicle\)\s*(?:\{\s*)?setVehicleDetails\(vehicle\);?\s*(?:\})?/, "vehicle details must be retained only after a successful public vehicle read");
assert.match(proxy, /TRAFFIC_AWARE_OPTIMAL/, "route proxy must request traffic-aware Google Routes");
assert.match(proxy, /TRAFFIC_ON_POLYLINE/, "route proxy must request traffic-aware route geometry");

assert.match(screen, /accessibilityLabel="الملف الشخصي"/, "live tracking must expose a profile shortcut");
assert.match(screen, /router\.push\("\/home"\)/, "home shortcut must preserve the active request");
assert.match(screen, /accessibilityLabel="خيارات أمان الرحلة"/, "live tracking must expose a safety menu");
assert.match(screen, /Share\.share\(/, "safety menu must share the current trip location");
assert.match(screen, /router\.push\("\/support"\)/, "safety menu must provide a support route");

assert.match(screen, /وقت الوصول المتوقع/, "provider tracking card must show the ETA");
assert.match(screen, /المبلغ المستحق من الزبون/, "provider tracking card must show the customer fare when available");

assert.match(screen, /account_wallet_transactions/, "provider commission must come from the authenticated provider ledger");
assert.match(screen, /commission_rate_percent/, "provider commission rate must use the server-recorded applied percentage");
assert.match(screen, /عمولة ممنون/, "provider tracking card must display the applied commission rate");

assert.match(screen, /updateGpsKalman/, "remote GPS updates must pass through the accuracy-weighted Kalman filter");
assert.match(screen, /trip_location_points/, "live tracking must consume timestamped route points with GPS accuracy");
assert.match(screen, /accuracy_m/, "Kalman measurement noise must use the reported GPS accuracy");
assert.match(screen, /snapCoordinateToRoute/, "nearby GPS fixes must be matched to the active road route");
assert.match(screen, /maxHeight: "50%"/, "tracking sheet must match the reference half-screen proportion");
assert.match(screen, /top: 210, zIndex: 30/, "recenter control must not overlap the safety button");
assert.match(screen, /gap: 56/, "home and safety buttons must use the reference vertical spacing");

assert.match(screen, /trackingSheetHeight/, "accepted tracking sheet must expose compact, default and expanded snap heights");
assert.match(screen, /trackingSheetLevelRef\.current/, "tracking gestures must use the latest snap-point state");
assert.match(screen, /تم القبول • مركبة ممنون • اسحب للأعلى للمزيد/, "compact state must show the accepted-trip summary");
assert.match(gpsFilter, /measurementVarianceLatitude/, "Kalman filter must weight latitude by GPS measurement accuracy");
assert.match(gpsFilter, /measurementVarianceLongitude/, "Kalman filter must weight longitude by GPS measurement accuracy");
assert.match(gpsFilter, /processNoiseMetersSquared/, "Kalman filter must account for vehicle motion between fixes");
assert.match(gpsFilter, /maximumDistanceMeters/, "road snapping must reject fixes too far from the route");

assert.match(screen, /request\.pickup_text/, "provider tracking title must use the actual pickup area");
assert.match(screen, /كيا راكب/, "large-vehicle tracking must distinguish passenger Kia category");
assert.match(screen, /كيا حمل/, "large-vehicle tracking must distinguish cargo Kia category");
assert.match(screen, /isCustomer \? otherLocation \?\? myLocation : myLocation \?\? otherLocation/, "safety sharing must use the tracked provider for customers and the provider device for providers");
assert.match(screen, /captain-car-3d\.png/, "taxi tracking must use the bundled 3D captain car");
assert.match(screen, /kia-cargo-3d\.png/, "cargo tracking must use the bundled 3D Kia cargo marker");
assert.match(screen, /kia-passenger-iraqi-3d\.png/, "passenger Kia tracking must use the bundled Iraqi 3D marker");
assert.match(screen, /usta-technician-3d\.png/, "field-service tracking must use the bundled 3D technician marker");
assert.match(screen, /vehicle_category === "large"/, "large-vehicle marker selection must use the real request category");
assert.doesNotMatch(screen, /ستوتة|stutah/i, "live tracking must not expose a stutah vehicle category");

assert.match(screen, /unreadMessageCount/, "live tracking chat action must display unread message count");
assert.match(screen, /read_at/, "tracking screen must refresh unread counts when messages are marked read");
assert.match(chatScreen, /update\(\{ read_at: readAt \}\)/, "opening the chat must mark incoming messages read under receiver RLS");
assert.match(screen, /تكسي اقتصادي/, "provider tracking must distinguish economy taxi");
assert.match(screen, /تكسي متميز/, "provider tracking must distinguish premium taxi");
assert.match(screen, /تكسي فاخر/, "provider tracking must distinguish luxury taxi");
console.log("Live tracking map regression checks passed.");

assert.match(screen, /transparent=\{false\} animationType="slide"/, "trip options must open as a full-screen page like the reference");
assert.match(screen, /tripOptionsDraftRoundTrip/, "round-trip selection must remain a draft until confirmation");
assert.match(screen, /tripOptionsDraftStopMinutes/, "stop duration must remain a draft until confirmation");
assert.match(screen, /setTripOptionsDraftRoundTrip\(\(value\) => !value\)/, "round-trip switch must toggle without submitting immediately");
assert.match(screen, /setTripOptionsDraftStopMinutes\(\(value\) => value === minutes \? null : minutes\)/, "stop selection must be staged without submitting immediately");
assert.match(screen, /accessibilityLabel="إنهاء خيارات الرحلة"/, "options screen must provide a close/back action");
assert.match(screen, /تأكيد/, "options screen must provide a separate confirmation action");
assert.match(screen, /إنهاء/, "options screen must provide a discard/finish action");
assert.match(screen, /extra_minutes: tripOptionsDraftStopMinutes \?\? 0/, "confirmation must submit the selected stop duration");
assert.match(screen, /request\.vehicle_category === "large" \? "خيارات التحميل والتوقف"/, "large transport providers must have stop options");

assert.match(screen, /tripOptionsDraftWorkHours/, "Usta work-hour extension must be staged before confirmation");
assert.match(screen, /extra_work_hours: tripOptionsDraftWorkHours \?\? 0/, "Usta work-hour extension must be submitted only through confirmation");
assert.match(screen, /خيارات العمل الميداني/, "Usta must use the full-screen field-work options page");
assert.match(screen, /إضافة موقع عمل إضافي/, "Usta options must provide an additional work-site action");

assert.match(screen, /kia-cargo-3d\.png/, "large cargo category must use its real 3D vehicle artwork");
assert.match(screen, /kia-passenger-iraqi-3d\.png/, "Kia passenger category must use its real 3D vehicle artwork");
assert.match(screen, /usta-technician-3d\.png/, "Usta category must use its real 3D technician artwork");
assert.match(screen, /captain-car-3d\.png/, "taxi category must use its real 3D vehicle artwork");

assert.match(screen, /تغيير الوجهة/, "trip options must provide a destination change action");
assert.match(screen, /الوجهة الثانية/, "taxi trip options must provide a second destination action");
assert.match(screen, /إضافة نقطة تحميل أو تنزيل/, "large transport trip options must provide a loading/unloading point action");

assert.match(screen, /title === "نقطة انطلاق الزبون" \? "الانطلاق"/, "pickup marker must show the reference start label");
assert.match(screen, /dotColor = kind === "provider" \? "#087653" : "#F28C28"/, "customer pickup marker must use the orange pin from the reference");
assert.match(screen, /backgroundColor: "#FFFFFF".*borderRadius: 13/, "pickup label must render as a rounded white bubble");
