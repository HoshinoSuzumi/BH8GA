import type { Generated } from "kysely";

/**
 * Database contract for BH8GA PostgreSQL tables.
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
  comments_enabled: Generated<boolean>;
  reactions_enabled: Generated<boolean>;
  published_at: Date | null;
  create_at: Generated<Date>;
  update_at: Generated<Date>;
}

export interface GaSiteSettings {
  key: string;
  value: unknown;
  updated_at: Generated<Date>;
}

export type GaUserRole = "admin" | "user";

export interface GaUsers {
  id: Generated<string>;
  identra_sub: string;
  name: string;
  email: string | null;
  email_verified: Generated<boolean>;
  image: string | null;
  role: Generated<GaUserRole>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
  last_login_at: Generated<Date>;
}

export interface GaPostComments {
  id: Generated<string>;
  post_id: string;
  user_id: string;
  parent_id: string | null;
  reply_to_id: string | null;
  content: string;
  hidden_at: Date | null;
  hidden_by: string | null;
  deleted_at: Date | null;
  deleted_by: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export type PostReactionType = "like" | "insightful" | "cheer" | "qsl";

export interface GaPostReactions {
  id: Generated<string>;
  post_id: string;
  reaction_type: PostReactionType;
  actor_key: string;
  user_id: string | null;
  created_at: Generated<Date>;
}

export interface GaNowEntries {
  id: Generated<string>;
  content: string;
  tag: Generated<string>;
  location: Generated<string>;
  hidden: Generated<boolean>;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface GaNowComments {
  id: Generated<string>;
  entry_id: string;
  user_id: string;
  parent_id: string | null;
  reply_to_id: string | null;
  content: string;
  hidden_at: Date | null;
  hidden_by: string | null;
  deleted_at: Date | null;
  deleted_by: string | null;
  created_at: Generated<Date>;
  updated_at: Generated<Date>;
}

export interface GaNowReactions {
  id: Generated<string>;
  entry_id: string;
  reaction_type: PostReactionType;
  actor_key: string;
  user_id: string | null;
  created_at: Generated<Date>;
}

export interface GaMediaAssets {
  url: string;
  thumbhash: string;
  width: number | null;
  height: number | null;
  created_at: Generated<Date>;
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
  ga_users: GaUsers;
  ga_post_comments: GaPostComments;
  ga_post_reactions: GaPostReactions;
  ga_now_entries: GaNowEntries;
  ga_now_comments: GaNowComments;
  ga_now_reactions: GaNowReactions;
  ga_media_assets: GaMediaAssets;
}
