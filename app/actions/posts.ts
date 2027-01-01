"use server";

import { revalidatePath } from "next/cache";
import { NewPost, PostRecord, PostUpdate } from "@/app/actions/types";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import { requireAdmin } from "@/lib/auth-guards";
import { getDb } from "@/lib/db";
import md2html, { renderPostMarkdown, type RenderedMarkdown } from "@/lib/md2html";

export type Post = {
  tags?: string[];
  slug: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
  commentsEnabled: boolean;
  reactionsEnabled: boolean;
  external?: boolean;
};

const toPost = (record: PostRecord): Post => ({
  slug: record.slug,
  title: record.title,
  date: dayjs(record.create_at).tz(DEFAULT_TIME_ZONE).format(),
  excerpt: record.excerpt,
  tags: record.tags,
  content: record.content,
  commentsEnabled: record.comments_enabled ?? true,
  reactionsEnabled: record.reactions_enabled ?? true,
});

export const getPublishedSlugs = async () =>
  getDb().selectFrom("ga_posts").select("slug").where("status", "=", "published").execute();

export const getPublishedPosts = async (limit?: number): Promise<Post[]> => {
  const query = getDb()
    .selectFrom("ga_posts")
    .selectAll()
    .where("status", "=", "published")
    .orderBy("create_at", "desc");
  const records = await (limit ? query.limit(limit) : query).execute();
  return records.map(toPost);
};

export const getPublishedPostBySlug = async (slug: string): Promise<Post | null> => {
  const record = await getDb()
    .selectFrom("ga_posts")
    .selectAll()
    .where("slug", "=", slug)
    .where("status", "=", "published")
    .executeTakeFirst();
  return record ? toPost(record) : null;
};

export const getAllPosts = async (): Promise<PostRecord[]> => {
  await requireAdmin();
  return await getDb().selectFrom("ga_posts").selectAll().orderBy("create_at", "desc").execute();
};

export const getPostById = async (id: string) => {
  await requireAdmin();
  return await getDb().selectFrom("ga_posts").selectAll().where("id", "=", id).executeTakeFirst();
};

function refreshPosts() {
  revalidatePath("/[locale]", "page");
  revalidatePath("/[locale]/posts", "page");
  revalidatePath("/[locale]/posts/[slug]", "page");
  revalidatePath("/[locale]/dashboard/posts/[id]", "page");
}

function normalizeDate(value: unknown, field: string): Date | undefined {
  if (value === undefined) return undefined;
  const date = value instanceof Date ? value : new Date(String(value));
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${field}`);
  }
  return date;
}

export const createPost = async (post: NewPost) => {
  await requireAdmin();
  const create_at = normalizeDate(post.create_at, "create_at");
  const values: NewPost = { ...post };
  if (create_at) {
    values.create_at = create_at;
  } else {
    delete values.create_at;
  }
  const result = await getDb()
    .insertInto("ga_posts")
    .values(values)
    .returning("id")
    .executeTakeFirstOrThrow();
  refreshPosts();
  return { id: result.id };
};

export const updatePost = async (id: string, post: PostUpdate) => {
  await requireAdmin();
  const create_at = normalizeDate(post.create_at, "create_at");
  const values: PostUpdate = { ...post, update_at: new Date() };
  if (create_at) {
    values.create_at = create_at;
  } else {
    delete values.create_at;
  }
  await getDb().updateTable("ga_posts").set(values).where("id", "=", id).execute();
  refreshPosts();
  return { ok: true as const };
};

export const setPostStatus = async (id: string, status: string) => {
  await requireAdmin();
  await getDb()
    .updateTable("ga_posts")
    .set({
      status,
      published_at: status === "published" ? new Date() : null,
      update_at: new Date(),
    })
    .where("id", "=", id)
    .execute();
  refreshPosts();
  return { ok: true as const };
};

export const setPostEngagement = async (
  id: string,
  settings: { comments_enabled?: boolean; reactions_enabled?: boolean },
) => {
  await requireAdmin();
  const patch: PostUpdate = {};
  if (typeof settings.comments_enabled === "boolean") {
    patch.comments_enabled = settings.comments_enabled;
  }
  if (typeof settings.reactions_enabled === "boolean") {
    patch.reactions_enabled = settings.reactions_enabled;
  }
  if (Object.keys(patch).length === 0) {
    return { ok: true as const };
  }
  await getDb().updateTable("ga_posts").set(patch).where("id", "=", id).execute();
  refreshPosts();
  return { ok: true as const };
};

export const deletePost = async (id: string) => {
  await requireAdmin();
  await getDb().deleteFrom("ga_posts").where("id", "=", id).execute();
  refreshPosts();
  return { ok: true as const };
};

export const renderMarkdown = async (markdown: string) => {
  await requireAdmin();
  return md2html(markdown);
};

export const renderPostPreview = async (markdown: string): Promise<RenderedMarkdown> => {
  await requireAdmin();
  return renderPostMarkdown(markdown);
};
