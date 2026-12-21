export type TrafficSpeed = "SLOW" | "TRAFFIC_JAM" | "NORMAL" | "UNKNOWN";
export type TrafficSegment = {
  startIndex: number;
  endIndex: number;
  speed: TrafficSpeed;
};
export function parseTrafficSegments(segments: unknown, routePointsLength: number): TrafficSegment[];
