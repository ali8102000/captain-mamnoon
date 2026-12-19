export type MagnifierPoint = { x: number; y: number };
export type MagnifierViewport = { width: number; height: number };

export const TREASURE_MAGNIFIER_SCALE = 3;
export const MAX_BASE_MAP_ZOOM = 20;
export const MAX_MAGNIFIER_MAP_ZOOM = 22;

export function getTreasureMagnifierZoom(baseZoom: number): number {
  const safeZoom = Number.isFinite(baseZoom)
    ? Math.max(0, Math.min(MAX_BASE_MAP_ZOOM, baseZoom))
    : 14;

  return Math.min(
    MAX_MAGNIFIER_MAP_ZOOM,
    safeZoom + Math.log2(TREASURE_MAGNIFIER_SCALE),
  );
}

export function getMagnifierSamplePoint(
  origin: MagnifierPoint,
  lensSize: number,
): MagnifierPoint {
  const safeSize = Number.isFinite(lensSize) && lensSize > 0 ? lensSize : 0;
  const safeX = Number.isFinite(origin.x) ? origin.x : 0;
  const safeY = Number.isFinite(origin.y) ? origin.y : 0;

  return {
    x: safeX + safeSize / 2,
    y: safeY + safeSize / 2,
  };
}

export function clampMagnifierOrigin(
  origin: MagnifierPoint,
  viewport: MagnifierViewport,
  dragAreaSize: number,
): MagnifierPoint {
  const safeArea = Number.isFinite(dragAreaSize) && dragAreaSize > 0
    ? dragAreaSize
    : 0;
  const width = Number.isFinite(viewport.width) ? Math.max(0, viewport.width) : 0;
  const height = Number.isFinite(viewport.height) ? Math.max(0, viewport.height) : 0;
  const maxX = Math.max(0, width - safeArea);
  const maxY = Math.max(0, height - safeArea);
  const x = Number.isFinite(origin.x) ? origin.x : 0;
  const y = Number.isFinite(origin.y) ? origin.y : 0;

  return {
    x: Math.max(0, Math.min(maxX, x)),
    y: Math.max(0, Math.min(maxY, y)),
  };
}
