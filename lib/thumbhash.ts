import { rgbaToThumbHash } from "thumbhash";

export async function createThumbhash(file: File) {
  const bitmap = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 100 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    const width = (canvas.width = Math.max(1, Math.round(bitmap.width * scale)));
    const height = (canvas.height = Math.max(1, Math.round(bitmap.height * scale)));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Unable to create image preview");
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, width, height);
    const { data } = ctx.getImageData(0, 0, width, height);
    return btoa(String.fromCharCode(...rgbaToThumbHash(width, height, data)));
  } finally {
    bitmap.close();
  }
}

export function decodeThumbhash(value: unknown) {
  if (typeof value !== "string" || value.length < 24 || value.length > 36) return null;
  try {
    const bytes = Uint8Array.from(atob(value), (char) => char.charCodeAt(0));
    if (bytes.length < 17 || bytes.length > 25 || !(bytes[3] & 7)) return null;
    return bytes;
  } catch {
    return null;
  }
}
