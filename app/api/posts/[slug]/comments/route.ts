import type { NextRequest } from "next/server";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { createPostComment, listPostComments } from "@/lib/comment-store";
import {
  engagementError,
  engagementJson,
  normalizeSlug,
  parseJsonBody,
  verifySameOrigin,
} from "@/lib/request-security";

export const runtime = "nodejs";

type RouteParams = {
  params: Promise<{ slug: string }>;
};

export async function GET(_req: NextRequest, context: RouteParams) {
  const { slug: rawSlug } = await context.params;
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return engagementError(404, "NOT_FOUND", "Post not found.");
  }

  try {
    const session = await getSession();
    const data = await listPostComments(slug, {
      userId: session?.user?.id ?? null,
      isAdmin: isAdminSession(session),
    });

    if (!data) {
      return engagementError(404, "NOT_FOUND", "Post not found.");
    }

    return engagementJson(data, 200);
  } catch (error) {
    console.error("[api/comments] Failed to list comments:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to load comments.");
  }
}

export async function POST(req: NextRequest, context: RouteParams) {
  if (!verifySameOrigin(req)) {
    return engagementError(403, "CSRF_REJECTED", "Cross-origin requests are not allowed.");
  }

  const { slug: rawSlug } = await context.params;
  const slug = normalizeSlug(rawSlug);
  if (!slug) {
    return engagementError(404, "NOT_FOUND", "Post not found.");
  }

  const session = await getSession();
  if (!session?.user?.id) {
    return engagementError(401, "UNAUTHORIZED", "Sign in with Uniiem ID to post a comment.");
  }

  const parsed = await parseJsonBody<{ content?: unknown; parentId?: unknown }>(req);
  if (!parsed.ok) {
    return parsed.response;
  }

  if (
    parsed.data.parentId !== undefined &&
    parsed.data.parentId !== null &&
    typeof parsed.data.parentId !== "string"
  ) {
    return engagementError(400, "INVALID_INPUT", "Invalid parent comment identifier.");
  }

  try {
    const result = await createPostComment({
      slug,
      userId: session.user.id,
      isAdmin: isAdminSession(session),
      content: parsed.data.content,
      parentId: parsed.data.parentId,
    });

    if (!result.ok) {
      return engagementError(result.status, result.code, result.message, {
        retryAfterSeconds: result.retryAfterSeconds,
      });
    }

    return engagementJson(result.data, 201);
  } catch (error) {
    console.error("[api/comments] Failed to create comment:", error);
    return engagementError(500, "INTERNAL_ERROR", "Failed to post comment.");
  }
}
