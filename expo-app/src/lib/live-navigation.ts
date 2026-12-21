// أدوات الملاحة المشتركة في تطبيقات ممنون الأربعة.
// لا يحتوي هذا الملف على أي مفتاح Google؛ جميع طلبات الطرق تمر عبر maps-proxy.

export type LatLng = { latitude: number; longitude: number };
export type RouteStep = {
  instruction: string;
  distanceMeters: number;
  durationSeconds: number;
  maneuver?: string;
};

export type TrafficSpeed = "SLOW" | "TRAFFIC_JAM" | "NORMAL" | "UNKNOWN";

export type RouteResult = {
  distanceKm: number;
  durationMin: number;
  routeSource?: string;
  routePoints: LatLng[];
  routeSteps: RouteStep[];
  trafficSegments?: { startIndex: number; endIndex: number; speed: TrafficSpeed }[];
};

export function decodeGooglePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  // Google encodes latitude and longitude as signed delta values.
  while (index < encoded.length) {
    let result = 0;
    let shift = 0;
    let byte = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);

    result = 0;
    shift = 0;
    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20 && index < encoded.length);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);

    points.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return points;
}

export function haversineMeters(a: LatLng, b: LatLng): number {
  const rad = (v: number) => (v * Math.PI) / 180;
  const dLat = rad(b.latitude - a.latitude);
  const dLng = rad(b.longitude - a.longitude);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.latitude)) *
      Math.cos(rad(b.latitude)) *
      Math.sin(dLng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x));
}

export function routeFromProxy(payload: any): RouteResult {
  // maps-proxy يعيد routePoints بصيغة {lat,lng} وrouteSteps من Google.
  const routePoints: LatLng[] = Array.isArray(payload?.routePoints)
    ? payload.routePoints
        .filter((p: any) => Number.isFinite(Number(p.lat)) && Number.isFinite(Number(p.lng)))
        .map((p: any) => ({ latitude: Number(p.lat), longitude: Number(p.lng) }))
    : typeof payload?.encodedPolyline === "string"
      ? decodeGooglePolyline(payload.encodedPolyline)
      : [];

  const routeSteps: RouteStep[] = Array.isArray(payload?.routeSteps)
    ? payload.routeSteps.map((s: any) => ({
        instruction: String(s.instruction ?? ""),
        distanceMeters: Number(s.distanceMeters ?? 0),
        durationSeconds: Number(s.durationSeconds ?? 0),
        maneuver: s.maneuver ? String(s.maneuver) : undefined,
      }))
    : [];

  return {
    distanceKm: Number(payload?.distanceKm ?? 0),
    durationMin: Number(payload?.durationMin ?? 0),
    routeSource: payload?.routeSource,
    routePoints,
    routeSteps,
    trafficSegments: Array.isArray(payload?.trafficSegments)
      ? payload.trafficSegments.flatMap((segment: any) => {
          const startIndex = Number(segment?.startIndex);
          const endIndex = Number(segment?.endIndex);
          if (!Number.isInteger(startIndex) || !Number.isInteger(endIndex) ||
              startIndex < 0 || endIndex <= startIndex || endIndex >= routePoints.length) {
            return [];
          }
          const rawSpeed = String(segment?.speed ?? "NORMAL").toUpperCase();
          const speed: TrafficSpeed =
            rawSpeed === "SLOW" || rawSpeed === "TRAFFIC_JAM" || rawSpeed === "NORMAL"
              ? rawSpeed
              : "UNKNOWN";
          return [{ startIndex, endIndex, speed }];
        })
      : [],
  };
}


export type RouteProgress = {
  segmentIndex: number;
  segmentFraction: number;
  distanceMeters: number;
  progressMeters: number;
  point: LatLng;
};

// Finds the closest point on a road polyline in local metric coordinates.
// Returns both cross-track distance and distance travelled along the route.
export function closestPointOnRoute(point: LatLng, routePoints: LatLng[], previousProgressMeters?: number): RouteProgress | null {
  if (routePoints.length < 2) return null;
  const earthRadius = 6371000;
  const toRad = (value: number) => value * Math.PI / 180;
  const segmentLength = (a: LatLng, b: LatLng) => haversineMeters(a, b);
  let best: RouteProgress | null = null;
  let travelled = 0;

  for (let index = 0; index < routePoints.length - 1; index += 1) {
    const start = routePoints[index];
    const end = routePoints[index + 1];
    const meanLatitude = toRad((start.latitude + end.latitude + point.latitude) / 3);
    const scaleX = earthRadius * Math.cos(meanLatitude);
    const scaleY = earthRadius;
    const ax = toRad(start.longitude - point.longitude) * scaleX;
    const ay = toRad(start.latitude - point.latitude) * scaleY;
    const bx = toRad(end.longitude - point.longitude) * scaleX;
    const by = toRad(end.latitude - point.latitude) * scaleY;
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared > 0
      ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSquared))
      : 0;
    const projectedX = ax + fraction * dx;
    const projectedY = ay + fraction * dy;
    const crossTrack = Math.hypot(projectedX, projectedY);
    const length = segmentLength(start, end);

    const candidateProgress = travelled + length * fraction;
    const regressesTooFar = previousProgressMeters != null && candidateProgress < previousProgressMeters - 40;
    if (!regressesTooFar && (!best || crossTrack < best.distanceMeters)) {
      best = {
        segmentIndex: index,
        segmentFraction: fraction,
        distanceMeters: crossTrack,
        progressMeters: candidateProgress,
        point: {
          latitude: start.latitude + (end.latitude - start.latitude) * fraction,
          longitude: start.longitude + (end.longitude - start.longitude) * fraction,
        },
      };
    }
    travelled += length;
  }
  return best;
}
