export type MagnifierPoint = { x: number; y: number };
export type MagnifierViewport = { width: number; height: number };

export const TREASURE_MAGNIFIER_SCALE: 3;
export const MAX_BASE_MAP_ZOOM: 20;
export const MAX_MAGNIFIER_MAP_ZOOM: 22;

export function getTreasureMagnifierZoom(baseZoom: number): number;
export function getMagnifierSamplePoint(origin: MagnifierPoint, lensSize: number): MagnifierPoint;
export function clampMagnifierOrigin(
  origin: MagnifierPoint,
  viewport: MagnifierViewport,
  dragAreaSize: number,
): MagnifierPoint;
