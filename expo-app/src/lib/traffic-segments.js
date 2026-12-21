const ALLOWED_SPEEDS = new Set(["SLOW", "TRAFFIC_JAM", "NORMAL", "UNKNOWN"]);

export function parseTrafficSegments(segments, routePointsLength) {
  if (!Array.isArray(segments) || !Number.isInteger(routePointsLength) || routePointsLength < 2) {
    return [];
  }

  return segments.flatMap((segment) => {
    if (!segment || typeof segment !== "object") return [];
    const startIndex = Number(segment.startIndex);
    const endIndex = Number(segment.endIndex);
    if (
      !Number.isInteger(startIndex) ||
      !Number.isInteger(endIndex) ||
      startIndex < 0 ||
      endIndex <= startIndex ||
      endIndex >= routePointsLength
    ) {
      return [];
    }

    const candidateSpeed = String(segment.speed ?? "NORMAL").toUpperCase();
    const speed = ALLOWED_SPEEDS.has(candidateSpeed) ? candidateSpeed : "UNKNOWN";
    return [{ startIndex, endIndex, speed }];
  });
}
