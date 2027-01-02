import { upload } from "@vercel/blob/client";
import { ALLOWED_IMAGE_TYPES, BLOB_ACCESS, MAX_IMAGE_SIZE } from "@/lib/blob-config";
import { createImageThumbhash } from "@/lib/thumbhash";

export const POST_IMAGE_PREFIX = "posts/";
export const POST_IMAGE_UPLOAD_URL = "/api/posts/upload";

export type UploadImageErrorCode = "invalid_type" | "too_large" | "upload_failed";

export class PostImageUploadError extends Error {
  code: UploadImageErrorCode;

  constructor(code: UploadImageErrorCode, message?: string) {
    super(message ?? code);
    this.name = "PostImageUploadError";
    this.code = code;
  }
}

const MIME_EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
  "image/avif": "avif",
};

export function validatePostImageFile(file: File): void {
  if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
    throw new PostImageUploadError("invalid_type");
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw new PostImageUploadError("too_large");
  }
}

export async function uploadPostImage(
  file: File,
  onProgress?: (percentage: number) => void,
): Promise<{ url: string; alt: string }> {
  validatePostImageFile(file);

  const ext = MIME_EXTENSIONS[file.type] ?? "png";
  const pathname = `${POST_IMAGE_PREFIX}${crypto.randomUUID()}.${ext}`;

  let blobUrl: string;
  let thumbMeta: { thumbhash: string; width: number; height: number } | null;

  try {
    onProgress?.(0);
    const [blob, computedThumb] = await Promise.all([
      upload(pathname, file, {
        access: BLOB_ACCESS,
        handleUploadUrl: POST_IMAGE_UPLOAD_URL,
        onUploadProgress: ({ percentage }) => {
          onProgress?.(Math.round(percentage));
        },
      }),
      createImageThumbhash(file).catch(() => null),
    ]);
    blobUrl = blob.url;
    thumbMeta = computedThumb;
  } catch (error) {
    if (error instanceof PostImageUploadError) {
      throw error;
    }
    throw new PostImageUploadError(
      "upload_failed",
      error instanceof Error ? error.message : "Upload failed",
    );
  }

  if (thumbMeta) {
    try {
      const response = await fetch("/api/media/thumbhash", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          url: blobUrl,
          thumbhash: thumbMeta.thumbhash,
          width: thumbMeta.width,
          height: thumbMeta.height,
        }),
      });
      if (!response.ok) {
        console.warn("Failed to save image thumbhash metadata:", response.status);
      }
    } catch (error) {
      console.warn("Failed to save image thumbhash metadata:", error);
    }
  }

  const baseName = file.name.replace(/\.[^/.]+$/, "").trim();
  return {
    url: blobUrl,
    alt: baseName,
  };
}
