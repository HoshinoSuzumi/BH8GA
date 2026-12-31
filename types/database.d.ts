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
  thumbhash: string | null;
  status: Generated<string>;
  create_at: Generated<Date>;
}

export interface GaPosts {
  id: Generated<string>;
  slug: string;
  title: string;
  excerpt: Generated<string>;
  content: Generated<string>;
  tags: Generated<string[]>;
  status: Generated<string>;
  published_at: Date | null;
  create_at: Generated<Date>;
  update_at: Generated<Date>;
}

export interface GaSiteSettings {
  key: string;
  value: unknown;
  updated_at: Generated<Date>;
}

export interface DB {
  ga_projects: {
    id: Generated<number>;
    translations: Record<string, { name: string; desc: string }>;
    icon: string;
    thumbhash: string | null;
    href: string;
    hidden: Generated<boolean>;
    sort_order: Generated<number>;
  };
  ga_card_designs: GaCardDesigns;
  ga_posts: GaPosts;
  ga_site_settings: GaSiteSettings;
}
