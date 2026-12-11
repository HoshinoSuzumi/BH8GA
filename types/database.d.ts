import type { Generated } from "kysely";

/**
 * Database contract for the card-design API.
 *
 * Regenerate from the configured PostgreSQL database with `pnpm db:generate`.
 * Keeping the definition outside node_modules makes builds reproducible.
 */
export interface GaCardDesigns {
  id: string;
  no: Generated<number>;
  name: string;
  description: string;
  image: string;
  status: Generated<string>;
  create_at: Generated<Date>;
}

export interface DB {
  ga_card_designs: GaCardDesigns;
}
