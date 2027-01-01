import type { NextRequest } from "next/server";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { isReactionType } from "@/lib/engagement-types";
import { getNowEntryReactions, toggleNowEntryReaction } from "@/lib/now-engagement-store";
import {
  resolveReactionActor,
  VISITOR_COOKIE_MAX_AGE,
  VISITOR_COOKIE_NAME,
} from "@/lib/reaction-store";
import {
  engagementError,
  engagementJson,
  getClientIpHash,
  isUuid,
  parseJsonBody,
  verifySameOrigin,
} from "@/lib/request-security";

export const runtime = "nodejs";

type RouteParams = {
  params: Promise<{ id: string }>;
};

export async function GET(req: NextRequest, context: RouteParams) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return engagementError(400, "INVALID_INPUT", "Invalid entry identifier.");
  }

  try {
    const session = await getSession();
    const guestCookieId = req.cookies.get(VISITOR_COOKIE_NAME)?.value ?? null;
    const actor = resolveReactionActor({
      sessionUserId: session?.user?.id ?? null,
      guestCookieId,
      createGuestIfMissing: false,
    });

    const data = await getNowEntryReactions(id, actor.actorKey);
    if (!data) {
      return engagementError(404, "NOT_FOUND", "Entry not found.");
    }

    return engagementJson(data, 200);
  } catch (error) {
    console.error("[api/now/reactions] Failed to load reactions:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to load reactions.");
  }
}

export async function POST(req: NextRequest, context: RouteParams) {
  if (!verifySameOrigin(req)) {
    return engagementError(403, "CSRF_REJECTED", "Cross-origin requests are not allowed.");
  }

  const { id } = await context.params;
  if (!isUuid(id)) {
    return engagementError(400, "INVALID_INPUT", "Invalid entry identifier.");
  }

  const parsed = await parseJsonBody<{ type?: unknown }>(req);
  if (!parsed.ok) {
    return parsed.response;
  }

  if (!isReactionType(parsed.data.type)) {
    return engagementError(400, "INVALID_INPUT", "Unsupported reaction type.");
  }

  try {
    const session = await getSession();
    const guestCookieId = req.cookies.get(VISITOR_COOKIE_NAME)?.value ?? null;
    const actor = resolveReactionActor({
      sessionUserId: session?.user?.id ?? null,
      guestCookieId,
      createGuestIfMissing: true,
    });

    if (!actor.actorKey) {
      return engagementError(500, "INTERNAL_ERROR", "Unable to resolve reaction actor.");
    }

    const result = await toggleNowEntryReaction({
      entryId: id,
      type: parsed.data.type,
      actorKey: actor.actorKey,
      userId: actor.userId,
      isAdmin: isAdminSession(session),
      ipHash: getClientIpHash(req),
    });

    if (!result.ok) {
      return engagementError(result.status, result.code, result.message, {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }

    const response = engagementJson(result.data, 200);
    if (actor.newGuestCookieId) {
      response.cookies.set(VISITOR_COOKIE_NAME, actor.newGuestCookieId, {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: VISITOR_COOKIE_MAX_AGE,
        secure: process.env.NODE_ENV === "production",
      });
    }

    return response;
  } catch (error) {
    console.error("[api/now/reactions] Failed to toggle reaction:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to update reaction.");
  }
}
