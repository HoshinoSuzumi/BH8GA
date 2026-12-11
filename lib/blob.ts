import { del, issueSignedToken, presignUrl, type IssuedSignedToken } from "@vercel/blob";
import { BLOB_ACCESS } from "@/lib/blob-config";

const SIGNED_URL_TTL_MS = 60 * 60 * 1000;
const TOKEN_REFRESH_MARGIN_MS = 5 * 60 * 1000;

let cachedToken: IssuedSignedToken | undefined;

async function getSigningToken() {
  if (cachedToken && cachedToken.validUntil - Date.now() > TOKEN_REFRESH_MARGIN_MS) {
    return cachedToken;
  }
  cachedToken = await issueSignedToken({
    operations: ["get"],
    validUntil: Date.now() + SIGNED_URL_TTL_MS,
    // Keep signing on the same store as uploads. On Vercel, OIDC would otherwise
    // take precedence over BLOB_READ_WRITE_TOKEN and point at a different store.
    token: process.env.BLOB_READ_WRITE_TOKEN,
  });
  return cachedToken;
}

export function isBlobUrl(value: string) {
  return /^https?:\/\/[^/]+\.blob\.vercel-storage\.com\//.test(value);
}

/**
 * Turns a stored blob URL into a short-lived signed URL. Values that are not
 * Vercel Blob URLs (for example legacy CDN links) are returned untouched.
 */
export async function toSignedBlobUrl(value: string) {
  if (!isBlobUrl(value)) return value;

  try {
    const token = await getSigningToken();
    const { presignedUrl } = await presignUrl(token, {
      operation: "get",
      pathname: new URL(value).pathname.slice(1),
      access: BLOB_ACCESS,
      validUntil: Date.now() + SIGNED_URL_TTL_MS,
    });
    return presignedUrl;
  } catch (cause) {
    console.warn("Failed to sign blob URL", value, cause);
    return value;
  }
}

/** Best-effort blob cleanup; missing or foreign URLs are ignored. */
export async function deleteBlob(value: string) {
  if (!isBlobUrl(value)) return;
  try {
    await del(value);
  } catch (cause) {
    console.warn("Failed to delete blob", value, cause);
  }
}
