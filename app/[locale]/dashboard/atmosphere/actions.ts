"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { getSession, isAdminSession } from "@/lib/auth-guards";
import { sanitizeAtmosphere, type AtmosphereConfig } from "@/lib/atmosphere";
import { ATMOSPHERE_CACHE_TAG, saveAtmosphereConfig } from "@/lib/atmosphere-store";

export type UpdateAtmosphereResult =
  | { ok: true; config: AtmosphereConfig }
  | { ok: false; error: "unauthorized" | "error" };

export async function updateAtmosphere(next: AtmosphereConfig): Promise<UpdateAtmosphereResult> {
  if (!isAdminSession(await getSession())) {
    return { ok: false, error: "unauthorized" };
  }

  try {
    const saved = await saveAtmosphereConfig(sanitizeAtmosphere(next));
    revalidateTag(ATMOSPHERE_CACHE_TAG, { expire: 0 });
    revalidatePath("/[locale]", "layout");
    revalidatePath("/[locale]/dashboard/atmosphere", "page");
    return { ok: true, config: saved };
  } catch {
    return { ok: false, error: "error" };
  }
}
