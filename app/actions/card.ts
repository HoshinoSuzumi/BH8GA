"use server";

import { createKysely } from "@vercel/postgres-kysely";
import { DB } from "@/types/database";
import { CardDesign, CardDesignUpdate, NewCardDesign } from "@/app/actions/types";

let database: ReturnType<typeof createKysely<DB>> | undefined;

function getDatabase() {
  // Defer connection creation until a request so builds do not require live credentials.
  database ??= createKysely<DB>();
  return database;
}

export const newCardDesign = async (design: NewCardDesign) => {
  return await getDatabase().insertInto("ga_card_designs").values(design).execute();
};

export const fetchCardDesigns = async () => {
  return await getDatabase()
    .selectFrom("ga_card_designs")
    .selectAll()
    .orderBy("no", "asc")
    .execute();
};

export const fetchCardDesign = async (id: CardDesign["id"]) => {
  return await getDatabase()
    .selectFrom("ga_card_designs")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
};

export const updateCardDesign = async (id: CardDesign["id"], design: CardDesignUpdate) => {
  console.log("updateCardDesign", id, design);
  return await getDatabase()
    .updateTable("ga_card_designs")
    .set(design)
    .where("id", "=", id)
    .execute();
};

export const changeCardDesignStatus = async (
  id: CardDesign["id"],
  status: CardDesign["status"],
) => {
  return await getDatabase()
    .updateTable("ga_card_designs")
    .set({ status })
    .where("id", "=", id)
    .execute();
};

export const deleteCardDesign = async (id: CardDesign["id"]) => {
  return await getDatabase().deleteFrom("ga_card_designs").where("id", "=", id).execute();
};
