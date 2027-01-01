"use server";

import { revalidatePath, updateTag } from "next/cache";
import type { AdminNowData, NowEntryDTO, NowMetadataConfig } from "@/lib/now";
import {
  createNowEntry,
  deleteNowEntry,
  getAdminNowData,
  NOW_CACHE_TAG,
  saveNowMetadata,
  setNowEntryHidden,
  updateNowEntry,
} from "@/lib/now-store";

function refreshNowPages() {
  // Invalidates both `getCachedPublicNow` and the ISR Full Route Cache for /zh/now & /en/now
  // without busting unrelated content-addressed HTML or external badge metadata caches.
  updateTag(NOW_CACHE_TAG);
  revalidatePath("/dashboard");
  revalidatePath("/zh/dashboard");
  revalidatePath("/en/dashboard");
  revalidatePath("/[locale]/dashboard", "page");
  revalidatePath("/dashboard/now");
  revalidatePath("/zh/dashboard/now");
  revalidatePath("/en/dashboard/now");
  revalidatePath("/[locale]/dashboard/now", "page");
}

export async function fetchAdminNowAction(): Promise<AdminNowData> {
  return getAdminNowData();
}

export async function saveNowMetadataAction(next: NowMetadataConfig): Promise<NowMetadataConfig> {
  const saved = await saveNowMetadata(next);
  refreshNowPages();
  return saved;
}

export async function createNowEntryAction(input: {
  content: string;
  tag?: string;
  location?: string;
}): Promise<NowEntryDTO> {
  const created = await createNowEntry(input);
  refreshNowPages();
  return created;
}

export async function updateNowEntryAction(
  id: string,
  input: { content: string; tag?: string; location?: string },
): Promise<NowEntryDTO> {
  const updated = await updateNowEntry(id, input);
  refreshNowPages();
  return updated;
}

export async function setNowEntryHiddenAction(id: string, hidden: boolean): Promise<NowEntryDTO> {
  const updated = await setNowEntryHidden(id, hidden);
  refreshNowPages();
  return updated;
}

export async function deleteNowEntryAction(id: string): Promise<{ ok: true; deletedId: string }> {
  const result = await deleteNowEntry(id);
  refreshNowPages();
  return result;
}
