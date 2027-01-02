import { rgbaToThumbHash } from "thumbhash";

export async function createImageThumbhash(
  file: File,
): Promise<{ thumbhash: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  try {
    const naturalWidth = bitmap.width;
    const naturalHeight = bitmap.height;
    if (naturalWidth <= 0 || naturalHeight <= 0) {
      throw new Error("Unable to read image dimensions");
    }
    const scale = Math.min(1, 100 / Math.max(naturalWidth, naturalHeight));
    const canvas = document.createElement("canvas");
    const width = (canvas.width = Math.max(1, Math.round(naturalWidth * scale)));
    const height = (canvas.height = Math.max(1, Math.round(naturalHeight * scale)));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to create image preview");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    const thumbhash = btoa(String.fromCharCode(...rgbaToThumbHash(width, height, data)));
    return {
      thumbhash,
      width: naturalWidth,
      height: naturalHeight,
    };
  } finally {
    bitmap.close();
  }
}

export async function createThumbhash(file: File): Promise<string> {
  return (await createImageThumbhash(file)).thumbhash;
}

export function decodeThumbhash(value: unknown): Uint8Array | null {
  if (typeof value !== "string" || value.length < 24 || value.length > 36) return null;
  try {
    const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
    if (bytes.length < 17 || bytes.length > 25 || !(bytes[3] & 7)) return null;
    return bytes;
  } catch {
    return null;
  }
}
