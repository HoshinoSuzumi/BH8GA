import type { NextRequest } from "next/server";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { deleteNowEntryComment } from "@/lib/now-engagement-store";
import { engagementError, engagementJson, isUuid, verifySameOrigin } from "@/lib/request-security";

export const runtime = "nodejs";

type RouteParams = {
  params: Promise<{ id: string; commentId: string }>;
};

export async function DELETE(req: NextRequest, context: RouteParams) {
  if (!verifySameOrigin(req)) {
    return engagementError(403, "CSRF_REJECTED", "Cross-origin requests are not allowed.");
  }

  const session = await getSession();
  if (!session?.user?.id) {
    return engagementError(401, "UNAUTHORIZED", "Sign in required.");
  }

  const { id, commentId } = await context.params;
  if (!isUuid(id)) {
    return engagementError(400, "INVALID_INPUT", "Invalid entry identifier.");
  }
  if (!isUuid(commentId)) {
    return engagementError(400, "INVALID_INPUT", "Invalid comment identifier.");
  }

  try {
    const result = await deleteNowEntryComment({
      entryId: id,
      commentId,
      userId: session.user.id,
      isAdmin: isAdminSession(session),
    });

    if (!result.ok) {
      return engagementError(result.status, result.code, result.message);
    }

    return engagementJson(result.data, 200);
  } catch (error) {
    console.error("[api/now/comments] Failed to delete comment:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to delete comment.");
  }
}
