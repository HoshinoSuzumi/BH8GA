"use server";

import { revalidatePath, updateTag } from "next/cache";
import {
  getAdminCommentsOverview,
  permanentlyDeleteAdminComment,
  setAdminCommentHidden,
  type AdminCommentSource,
  type AdminCommentsOverview,
  type AdminCommentStatus,
} from "@/lib/admin-community-store";
import { NOW_CACHE_TAG } from "@/lib/now-store";

function refreshModerationViews(source: AdminCommentSource = "post") {
  revalidatePath("/dashboard");
  revalidatePath("/zh/dashboard");
  revalidatePath("/en/dashboard");
  revalidatePath("/[locale]/dashboard", "page");
  revalidatePath("/dashboard/comments");
  revalidatePath("/zh/dashboard/comments");
  revalidatePath("/en/dashboard/comments");
  revalidatePath("/[locale]/dashboard/comments", "page");

  if (source === "now") {
    updateTag(NOW_CACHE_TAG);
    revalidatePath("/now");
    revalidatePath("/zh/now");
    revalidatePath("/en/now");
    revalidatePath("/[locale]/now", "page");
  }
}

export async function fetchAdminCommentsAction(): Promise<AdminCommentsOverview> {
  return getAdminCommentsOverview();
}

export async function hideCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, true, source);
  refreshModerationViews(source);
  return result;
}

export async function restoreCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, false, source);
  refreshModerationViews(source);
  return result;
}

export async function permanentlyDeleteCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; deletedId: string }> {
  const result = await permanentlyDeleteAdminComment(commentId, source);
  refreshModerationViews(source);
  return result;
}
