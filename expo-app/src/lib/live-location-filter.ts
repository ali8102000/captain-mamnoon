export type GpsMeasurement = {
  latitude: number;
  longitude: number;
  heading?: number | null;
  updatedAt?: string | null;
};

export type GpsKalmanState = {
  latitude: number;
  longitude: number;
  varianceLatitude: number;
  varianceLongitude: number;
  timestampMs: number;
};

export type GpsFilterResult = {
  position: GpsMeasurement;
  state: GpsKalmanState;
};

const METERS_PER_DEGREE_LATITUDE = 111_320;

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Accuracy-weighted scalar Kalman filter for latitude and longitude. */
export function updateGpsKalman(
  previous: GpsKalmanState | null,
  measurement: GpsMeasurement,
  accuracyMeters = 15,
): GpsFilterResult | null {
  const { latitude, longitude } = measurement;
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  ) return null;

  const parsedTimestamp = measurement.updatedAt ? Date.parse(measurement.updatedAt) : Date.now();
  const timestampMs = Number.isFinite(parsedTimestamp) ? parsedTimestamp : Date.now();
  if (previous && timestampMs < previous.timestampMs) {
    return {
      position: { ...measurement, latitude: previous.latitude, longitude: previous.longitude },
      state: previous,
    };
  }

  const accuracy = clamp(Number.isFinite(accuracyMeters) ? accuracyMeters : 15, 3, 100);
  const latitudeScale = METERS_PER_DEGREE_LATITUDE;
  const longitudeScale = Math.max(1_000, latitudeScale * Math.cos(latitude * Math.PI / 180));
  const measurementVarianceLatitude = (accuracy / latitudeScale) ** 2;
  const measurementVarianceLongitude = (accuracy / longitudeScale) ** 2;

  if (!previous) {
    const state = {
      latitude,
      longitude,
      varianceLatitude: measurementVarianceLatitude,
      varianceLongitude: measurementVarianceLongitude,
      timestampMs,
    };
    return { position: measurement, state };
  }

  const deltaSeconds = clamp((timestampMs - previous.timestampMs) / 1_000, 0.2, 30);
  const processNoiseMetersSquared = 6.25 * deltaSeconds;
  const predictedVarianceLatitude = previous.varianceLatitude + processNoiseMetersSquared / latitudeScale ** 2;
  const predictedVarianceLongitude = previous.varianceLongitude + processNoiseMetersSquared / longitudeScale ** 2;
  const latitudeGain = predictedVarianceLatitude / (predictedVarianceLatitude + measurementVarianceLatitude);
  const longitudeGain = predictedVarianceLongitude / (predictedVarianceLongitude + measurementVarianceLongitude);
  const filteredLatitude = previous.latitude + latitudeGain * (latitude - previous.latitude);
  const filteredLongitude = previous.longitude + longitudeGain * (longitude - previous.longitude);

  const state = {
    latitude: filteredLatitude,
    longitude: filteredLongitude,
    varianceLatitude: (1 - latitudeGain) * predictedVarianceLatitude,
    varianceLongitude: (1 - longitudeGain) * predictedVarianceLongitude,
    timestampMs,
  };
  return {
    position: { ...measurement, latitude: filteredLatitude, longitude: filteredLongitude },
    state,
  };
}

/** Snap to the nearest segment of the active road route, only when it is close enough. */
export function snapCoordinateToRoute<T extends GpsMeasurement>(
  position: T,
  route: readonly GpsMeasurement[],
  maximumDistanceMeters = 40,
): T {
  if (route.length < 2) return position;

  const latitudeScale = METERS_PER_DEGREE_LATITUDE;
  const longitudeScale = Math.max(1_000, latitudeScale * Math.cos(position.latitude * Math.PI / 180));
  let nearestDistance = Number.POSITIVE_INFINITY;
  let nearestX = 0;
  let nearestY = 0;

  for (let index = 0; index < route.length - 1; index += 1) {
    const start = route[index];
    const end = route[index + 1];
    const startX = (start.longitude - position.longitude) * longitudeScale;
    const startY = (start.latitude - position.latitude) * latitudeScale;
    const endX = (end.longitude - position.longitude) * longitudeScale;
    const endY = (end.latitude - position.latitude) * latitudeScale;
    const segmentX = endX - startX;
    const segmentY = endY - startY;
    const lengthSquared = segmentX * segmentX + segmentY * segmentY;
    const ratio = lengthSquared > 0
      ? clamp(-(startX * segmentX + startY * segmentY) / lengthSquared, 0, 1)
      : 0;
    const projectedX = startX + ratio * segmentX;
    const projectedY = startY + ratio * segmentY;
    const distance = Math.hypot(projectedX, projectedY);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestX = projectedX;
      nearestY = projectedY;
    }
  }

  if (nearestDistance > maximumDistanceMeters) return position;
  return {
    ...position,
    latitude: position.latitude + nearestY / latitudeScale,
    longitude: position.longitude + nearestX / longitudeScale,
  };
}
