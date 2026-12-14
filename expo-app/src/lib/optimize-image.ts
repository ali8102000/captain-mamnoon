import { manipulateAsync, SaveFormat, type Action } from "expo-image-manipulator";

const DEFAULT_MAX_DIMENSION = 1600;
const DEFAULT_COMPRESSION = 0.78;

/** Re-encodes a selected image without changing its visible content. */
export async function optimizeImageForUpload(
  uri: string,
  options: { maxDimension?: number; compression?: number } = {},
) {
  const maxDimension = options.maxDimension ?? DEFAULT_MAX_DIMENSION;
  const compression = options.compression ?? DEFAULT_COMPRESSION;
  const result = await manipulateAsync(uri, [{ resize: { width: maxDimension } } as Action], {
    compress: compression,
    format: SaveFormat.WEBP,
  });
  return { uri: result.uri, mimeType: "image/webp" as const, extension: "webp" as const };
}
