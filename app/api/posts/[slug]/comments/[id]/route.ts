import type { NextRequest } from "next/server";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { deletePostComment } from "@/lib/comment-store";
import {
  engagementError,
  engagementJson,
  normalizeSlug,
  verifySameOrigin,
} from "@/lib/request-security";

export const runtime = "nodejs";

type RouteParams = {
  params: Promise<{ slug: string; id: string }>;
};

export async function DELETE(req: NextRequest, context: RouteParams) {
  if (!verifySameOrigin(req)) {
    return engagementError(403, "CSRF_REJECTED", "Cross-origin requests are not allowed.");
  }

  const { slug: rawSlug, id } = await context.params;
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return engagementError(404, "NOT_FOUND", "Post not found.");
  }

  const session = await getSession();
  if (!session?.user?.id) {
    return engagementError(401, "UNAUTHORIZED", "Sign in required.");
  }

  try {
    const result = await deletePostComment({
      slug,
      commentId: id,
      userId: session.user.id,
      isAdmin: isAdminSession(session),
    });

    if (!result.ok) {
      return engagementError(result.status, result.code, result.message);
    }

    return engagementJson(result.data, 200);
  } catch (error) {
    console.error("[api/comments] Failed to delete comment:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to delete comment.");
  }
}
