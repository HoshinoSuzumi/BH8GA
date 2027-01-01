import "server-only";

import { createHmac } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import type { EngagementErrorCode, EngagementErrorResponse } from "@/lib/engagement-types";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_MAX_JSON_BYTES = 24 * 1024;
const DEV_FALLBACK_SECRET = "bh8ga-dev-engagement-secret-not-for-production";

export const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Vary: "Cookie",
} as const;

export function engagementJson<T>(data: T, status = 200, extraHeaders?: HeadersInit): NextResponse {
  const headers = new Headers(PRIVATE_NO_STORE_HEADERS);
  if (extraHeaders) {
    new Headers(extraHeaders).forEach((value, key) => {
      headers.set(key, value);
    });
  }
  return NextResponse.json(data, { status, headers });
}

export function engagementError(
  status: number,
  code: EngagementErrorCode,
  message: string,
  options?: { retryAfterSeconds?: number; headers?: HeadersInit },
): NextResponse {
  const headers = new Headers(PRIVATE_NO_STORE_HEADERS);
  if (options?.headers) {
    new Headers(options.headers).forEach((value, key) => {
      headers.set(key, value);
    });
  }

  const body: EngagementErrorResponse = {
    error: {
      code,
      message,
      ...(options?.retryAfterSeconds !== undefined
        ? { retryAfterSeconds: options.retryAfterSeconds }
        : {}),
    },
  };

  if (options?.retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(Math.max(1, Math.ceil(options.retryAfterSeconds))));
  }

  return NextResponse.json(body, { status, headers });
}

function getExpectedHosts(req: NextRequest): Set<string> {
  const hosts = new Set<string>();
  const forwardedHost = req.headers.get("x-forwarded-host")?.split(",")[0]?.trim();
  const host = req.headers.get("host")?.trim();
  const urlHost = req.nextUrl.host?.trim();

  if (forwardedHost) hosts.add(forwardedHost.toLowerCase());
  if (host) hosts.add(host.toLowerCase());
  if (urlHost) hosts.add(urlHost.toLowerCase());

  return hosts;
}

function isMatchingOriginUrl(
  rawUrl: string,
  expectedHosts: ReadonlySet<string>,
  requireHttps: boolean,
): boolean {
  if (!rawUrl || rawUrl === "null") {
    return false;
  }
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return false;
    }
    if (requireHttps && parsed.protocol !== "https:") {
      return false;
    }
    return expectedHosts.has(parsed.host.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Verifies same-origin for state-changing Route Handlers (POST/DELETE).
 * Next.js automatically enforces Origin checks on Server Actions, not Route Handlers.
 */
export function verifySameOrigin(req: NextRequest): boolean {
  const secFetchSite = req.headers.get("sec-fetch-site")?.trim().toLowerCase();
  if (secFetchSite === "cross-site") {
    return false;
  }

  const expectedHosts = getExpectedHosts(req);
  if (expectedHosts.size === 0) {
    return false;
  }

  const forwardedProto = req.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase();
  const requireHttps = forwardedProto === "https";

  const origin = req.headers.get("origin")?.trim();
  if (origin !== undefined) {
    return isMatchingOriginUrl(origin, expectedHosts, requireHttps);
  }

  const referer = req.headers.get("referer")?.trim();
  if (referer !== undefined) {
    return isMatchingOriginUrl(referer, expectedHosts, requireHttps);
  }

  return secFetchSite === "same-origin";
}

export async function parseJsonBody<T extends Record<string, unknown>>(
  req: NextRequest,
  maxBytes = DEFAULT_MAX_JSON_BYTES,
): Promise<{ ok: true; data: T } | { ok: false; response: NextResponse }> {
  const contentType = req.headers.get("content-type")?.trim().toLowerCase() ?? "";
  const mediaType = contentType.split(";")[0]?.trim();
  if (mediaType !== "application/json") {
    return {
      ok: false,
      response: engagementError(415, "INVALID_INPUT", "Content-Type must be application/json."),
    };
  }

  const declaredLength = Number(req.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return {
      ok: false,
      response: engagementError(413, "INVALID_INPUT", "Request payload is too large."),
    };
  }

  let rawText: string;
  try {
    const buffer = await req.arrayBuffer();
    if (buffer.byteLength > maxBytes) {
      return {
        ok: false,
        response: engagementError(413, "INVALID_INPUT", "Request payload is too large."),
      };
    }
    rawText = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } catch {
    return {
      ok: false,
      response: engagementError(400, "INVALID_INPUT", "Invalid UTF-8 request body."),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    return {
      ok: false,
      response: engagementError(400, "INVALID_INPUT", "Malformed JSON request body."),
    };
  }

  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    return {
      ok: false,
      response: engagementError(400, "INVALID_INPUT", "JSON body must be an object."),
    };
  }

  return { ok: true, data: parsed as T };
}

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

export function normalizeSlug(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 255 || trimmed.includes("\u0000")) {
    return null;
  }
  return trimmed;
}

export function sanitizeAvatarUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2048) return null;

  // Reject control chars or whitespace inside URLs
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x20 || code === 0x7f) {
      return null;
    }
  }

  if (trimmed.startsWith("/") && !trimmed.startsWith("//")) {
    return trimmed;
  }

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:") {
      return parsed.toString();
    }
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function getEngagementSecret(): string {
  const secret = process.env.AUTH_SECRET?.trim() || process.env.NEXTAUTH_SECRET?.trim();
  if (secret) {
    return secret;
  }
  if (process.env.NODE_ENV === "production") {
    throw new Error("AUTH_SECRET is required for engagement signing in production.");
  }
  return DEV_FALLBACK_SECRET;
}

export function getClientIpHash(req: NextRequest): string | null {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const realIp = req.headers.get("x-real-ip")?.trim();
  const ip = forwarded || realIp;
  if (!ip || ip.length > 128) {
    return null;
  }
  return createHmac("sha256", getEngagementSecret()).update(`ip:${ip}`).digest("base64url");
}
