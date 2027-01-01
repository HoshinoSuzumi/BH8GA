"use server";

import { revalidatePath } from "next/cache";
import {
  getAdminCommentsOverview,
  permanentlyDeleteAdminComment,
  setAdminCommentHidden,
  type AdminCommentsOverview,
  type AdminCommentStatus,
} from "@/lib/admin-community-store";

function refreshModerationViews() {
  revalidatePath("/[locale]/dashboard", "page");
  revalidatePath("/[locale]/dashboard/comments", "page");
}

export async function fetchAdminCommentsAction(): Promise<AdminCommentsOverview> {
  return getAdminCommentsOverview();
}

export async function hideCommentAction(
  commentId: string,
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, true);
  refreshModerationViews();
  return result;
}

export async function restoreCommentAction(
  commentId: string,
): Promise<{ ok: true; status: AdminCommentStatus }> {
  const result = await setAdminCommentHidden(commentId, false);
  refreshModerationViews();
  return result;
}

export async function permanentlyDeleteCommentAction(
  commentId: string,
): Promise<{ ok: true; deletedId: string }> {
  const result = await permanentlyDeleteAdminComment(commentId);
  refreshModerationViews();
  return result;
}
