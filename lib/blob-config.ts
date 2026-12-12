/**
 * Access mode of the Vercel Blob store. Must match the store configuration,
 * otherwise uploads and signed URLs are rejected by the Blob API.
 */
export const BLOB_ACCESS = "public" as const;

/** Folder that stores uploaded QSL card images. */
export const CARD_IMAGE_PREFIX = "qsl/cards/";

export const PROJECT_ICON_PREFIX = "portfolio/";
export const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "image/avif",
];
