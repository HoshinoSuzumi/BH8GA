import { Insertable, Selectable, Updateable } from "kysely";
import { GaCardDesigns } from "@/types/database";

export type CardDesign = Selectable<GaCardDesigns>;
export type NewCardDesign = Insertable<GaCardDesigns>;
export type CardDesignUpdate = Updateable<GaCardDesigns>;

/** Card design as returned by the API, with a short-lived signed image URL. */
export type CardDesignWithImageUrl = CardDesign & { image_url: string };
