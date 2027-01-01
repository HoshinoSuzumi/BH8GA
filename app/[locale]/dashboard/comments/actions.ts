"use server";

import { revalidatePath } from "next/cache";
import {
  getAdminCommentsOverview,
  permanentlyDeleteAdminComment,
  setAdminCommentHidden,
  type AdminCommentSource,
  type AdminCommentsOverview,
  type AdminCommentStatus,
} from "@/lib/admin-community-store";

function refreshModerationViews() {
  revalidatePath("/dashboard");
  revalidatePath("/zh/dashboard");
  revalidatePath("/en/dashboard");
  revalidatePath("/[locale]/dashboard", "page");
  revalidatePath("/dashboard/comments");
  revalidatePath("/zh/dashboard/comments");
  revalidatePath("/en/dashboard/comments");
  revalidatePath("/[locale]/dashboard/comments", "page");
}

export async function fetchAdminCommentsAction(): Promise<AdminCommentsOverview> {
  return getAdminCommentsOverview();
}

export async function hideCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, true, source);
  refreshModerationViews();
  return result;
}

export async function restoreCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, false, source);
  refreshModerationViews();
  return result;
}

export async function permanentlyDeleteCommentAction(
  commentId: string,
  source: AdminCommentSource = "post",
): Promise<{ ok: true; deletedId: string }> {
  const result = await permanentlyDeleteAdminComment(commentId, source);
  refreshModerationViews();
  return result;
}
