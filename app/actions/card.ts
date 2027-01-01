import "server-only";

import { CardDesign, CardDesignUpdate, NewCardDesign } from "@/app/actions/types";
import { requireAdmin } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";

/**
 * Public read: returns only non-disabled card designs for gallery / homepage display.
 */
export const fetchCardDesigns = async () => {
  return await getDb()
    .selectFrom("ga_card_designs")
    .selectAll()
    .where("status", "!=", "disabled")
    .orderBy("no", "asc")
    .execute();
};

/**
 * Admin read: returns all card designs including disabled items.
 */
export const fetchAllCardDesigns = async () => {
  await requireAdmin();
  return await getDb().selectFrom("ga_card_designs").selectAll().orderBy("no", "asc").execute();
};

export const fetchCardDesign = async (id: CardDesign["id"]) => {
  await requireAdmin();
  return await getDb()
    .selectFrom("ga_card_designs")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
};

export const newCardDesign = async (design: NewCardDesign) => {
  await requireAdmin();
  return await getDb().insertInto("ga_card_designs").values(design).execute();
};

export const updateCardDesign = async (id: CardDesign["id"], design: CardDesignUpdate) => {
  await requireAdmin();
  return await getDb().updateTable("ga_card_designs").set(design).where("id", "=", id).execute();
};

export const changeCardDesignStatus = async (
  id: CardDesign["id"],
  status: CardDesign["status"],
) => {
  await requireAdmin();
  return await getDb()
    .updateTable("ga_card_designs")
    .set({ status })
    .where("id", "=", id)
    .execute();
};

export const deleteCardDesign = async (id: CardDesign["id"]) => {
  await requireAdmin();
  return await getDb().deleteFrom("ga_card_designs").where("id", "=", id).execute();
};
