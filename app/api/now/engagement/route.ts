import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth-guards";
import type { NowEntriesEngagementBatchResponse } from "@/lib/engagement-types";
import { getNowEntriesEngagementMap } from "@/lib/now-engagement-store";
import { resolveReactionActor, VISITOR_COOKIE_NAME } from "@/lib/reaction-store";
import { engagementError, engagementJson, isUuid } from "@/lib/request-security";

export const runtime = "nodejs";

const MAX_BATCH_ENTRY_IDS = 100;

export async function GET(req: NextRequest) {
  const rawIds = req.nextUrl.searchParams.get("ids") ?? "";
  const tokens = rawIds
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  if (tokens.length === 0) {
    return engagementJson<NowEntriesEngagementBatchResponse>({ entries: {} }, 200);
  }

  const uniqueIds: string[] = [];
  const seen = new Set<string>();
  for (const token of tokens) {
    if (!isUuid(token)) {
      return engagementError(400, "INVALID_INPUT", "Invalid entry identifier in batch query.");
    }
    if (!seen.has(token)) {
      seen.add(token);
      uniqueIds.push(token);
      if (uniqueIds.length > MAX_BATCH_ENTRY_IDS) {
        return engagementError(
          400,
          "INVALID_INPUT",
          `Too many entry identifiers requested (max ${MAX_BATCH_ENTRY_IDS}).`,
        );
      }
    }
  }

  try {
    const session = await getSession();
    const guestCookieId = req.cookies.get(VISITOR_COOKIE_NAME)?.value ?? null;
    const { actorKey } = resolveReactionActor({
      sessionUserId: session?.user?.id ?? null,
      guestCookieId,
      createGuestIfMissing: false,
    });

    const entries = await getNowEntriesEngagementMap(uniqueIds, actorKey);
    return engagementJson<NowEntriesEngagementBatchResponse>({ entries }, 200);
  } catch (error) {
    console.error("[api/now/engagement] Failed to load batch engagement:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to load engagement summary.");
  }
}
