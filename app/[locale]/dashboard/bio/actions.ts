"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { HOME_BIO_MAX_LENGTH, normalizeBioMarkdown, type HomeBioConfig } from "@/lib/bio";
import { HOME_BIO_CACHE_TAG, resetHomeBioConfig, saveHomeBioConfig } from "@/lib/bio-store";

export type HomeBioActionResult =
  | { ok: true; bio: HomeBioConfig }
  | { ok: false; error: "unauthorized" | "too_long" | "error" };

function revalidateHomeBioCache() {
  revalidateTag(HOME_BIO_CACHE_TAG, { expire: 0 });
  revalidatePath("/");
  revalidatePath("/zh");
  revalidatePath("/en");
  revalidatePath("/[locale]", "page");
  revalidatePath("/dashboard");
  revalidatePath("/[locale]/dashboard", "page");
  revalidatePath("/dashboard/bio");
  revalidatePath("/[locale]/dashboard/bio", "page");
}

export async function saveHomeBioAction(next: HomeBioConfig): Promise<HomeBioActionResult> {
  if (!isAdminSession(await getSession())) {
    return { ok: false, error: "unauthorized" };
  }

  const zh = typeof next?.zh === "string" ? normalizeBioMarkdown(next.zh) : "";
  const en = typeof next?.en === "string" ? normalizeBioMarkdown(next.en) : "";

  if (zh.length > HOME_BIO_MAX_LENGTH || en.length > HOME_BIO_MAX_LENGTH) {
    return { ok: false, error: "too_long" };
  }

  try {
    const saved = await saveHomeBioConfig({ zh, en });
    revalidateHomeBioCache();
    return { ok: true, bio: saved };
  } catch {
    return { ok: false, error: "error" };
  }
}

export async function resetHomeBioAction(): Promise<HomeBioActionResult> {
  if (!isAdminSession(await getSession())) {
    return { ok: false, error: "unauthorized" };
  }

  try {
    const bio = await resetHomeBioConfig();
    revalidateHomeBioCache();
    return { ok: true, bio };
  } catch {
    return { ok: false, error: "error" };
  }
}
