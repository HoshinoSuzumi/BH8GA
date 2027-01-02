import type { NextAuthRequest } from "next-auth";
import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { assertApiAdmin } from "@/lib/auth-guards";
import { isBlobUrl } from "@/lib/blob";
import { saveMediaAsset } from "@/lib/media-store";
import { verifySameOrigin } from "@/lib/request-security";
import { decodeThumbhash } from "@/lib/thumbhash";

const MAX_URL_LENGTH = 2048;
const MAX_IMAGE_DIMENSION = 32768;
const LOCAL_POST_ASSET_PATTERN = /^\/assets\/posts\/[a-zA-Z0-9/_-]+\.[a-zA-Z0-9]+$/;

function hasDisallowedUrlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return true;
    }
  }
  return false;
}

function isAllowedMediaUrl(url: string): boolean {
  if (!url || url.length > MAX_URL_LENGTH || url.includes("..") || hasDisallowedUrlChars(url)) {
    return false;
  }

  if (LOCAL_POST_ASSET_PATTERN.test(url)) {
    return !url.includes("//");
  }

  if (!isBlobUrl(url)) {
    return false;
  }

  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      !parsed.port &&
      !parsed.username &&
      !parsed.password &&
      parsed.hostname.toLowerCase().endsWith(".blob.vercel-storage.com") &&
      parsed.pathname.length > 1
    );
  } catch {
    return false;
  }
}

function parseOptionalDimension(raw: unknown): { ok: true; value: number | null } | { ok: false } {
  if (raw === undefined || raw === null) {
    return { ok: true, value: null };
  }
  if (
    typeof raw !== "number" ||
    !Number.isSafeInteger(raw) ||
    raw <= 0 ||
    raw > MAX_IMAGE_DIMENSION
  ) {
    return { ok: false };
  }
  return { ok: true, value: raw };
}

export const POST = auth(async function POST(req: NextAuthRequest) {
  const denied = assertApiAdmin(req.auth);
  if (denied) return denied;
  if (!verifySameOrigin(req)) {
    return NextResponse.json({ error: "Cross-origin request rejected" }, { status: 403 });
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const url = typeof body.url === "string" ? body.url.trim() : "";
  if (!isAllowedMediaUrl(url)) {
    return NextResponse.json({ error: "Invalid media URL" }, { status: 400 });
  }

  const thumbhash = typeof body.thumbhash === "string" ? body.thumbhash.trim() : "";
  if (!decodeThumbhash(thumbhash)) {
    return NextResponse.json({ error: "Invalid thumbhash" }, { status: 400 });
  }

  const width = parseOptionalDimension(body.width);
  const height = parseOptionalDimension(body.height);
  if (!width.ok || !height.ok) {
    return NextResponse.json({ error: "Invalid image dimensions" }, { status: 400 });
  }

  await saveMediaAsset({
    url,
    thumbhash,
    width: width.value,
    height: height.value,
  });

  return NextResponse.json({ ok: true }, { status: 201 });
});
