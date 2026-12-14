// Resize large uploaded photos and prefer WebP to reduce storage and transfer costs.
// Keep animated GIFs and SVG artwork intact; WebP is used when the browser supports it.
export async function compressImage(
  file: File,
  maxWidth = 1600,
  maxHeight = 1600,
  quality = 0.76,
): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  if (file.type === "image/gif" || file.type === "image/svg+xml") return file;
  if (file.size < 100_000) return file;

  try {
    const img = await loadImage(file);
    const { width, height } = calculateDimensions(img.width, img.height, maxWidth, maxHeight);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, width, height);

    const webp = await toBlob(canvas, "image/webp", quality);
    let blob: Blob | null = webp?.type === "image/webp" ? webp : null;
    let outputType = "image/webp";

    if (!blob && file.type === "image/png") {
      // Preserve transparency if WebP encoding is unavailable.
      blob = await toBlob(canvas, "image/png");
      outputType = "image/png";
    } else if (!blob) {
      blob = await toBlob(canvas, "image/jpeg", quality);
      outputType = "image/jpeg";
    }

    if (!blob) return file;
    const extension = outputType === "image/webp" ? ".webp" : outputType === "image/png" ? ".png" : ".jpg";
    const compressedName = file.name.replace(/\.[^.]+$/, "") + extension;
    return new File([blob], compressedName, { type: outputType, lastModified: file.lastModified });
  } catch {
    return file;
  }
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Failed to load image"));
    };
    img.src = url;
  });
}

function calculateDimensions(
  origW: number,
  origH: number,
  maxW: number,
  maxH: number,
): { width: number; height: number } {
  if (origW <= maxW && origH <= maxH) return { width: origW, height: origH };
  const ratio = Math.min(maxW / origW, maxH / origH);
  return {
    width: Math.round(origW * ratio),
    height: Math.round(origH * ratio),
  };
}
