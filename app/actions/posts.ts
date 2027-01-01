"use server";

import { createKysely } from "@vercel/postgres-kysely";
import { DB } from "@/types/database";
import { NewPost, PostRecord, PostUpdate } from "@/app/actions/types";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import dayjs, { DEFAULT_TIME_ZONE } from "@/app/dayjs";
import md2html, { renderPostMarkdown, type RenderedMarkdown } from "@/lib/md2html";

export type Post = {
  tags?: string[];
  slug: string;
  title: string;
  date: string;
  excerpt: string;
  content: string;
  external?: boolean;
};

let database: ReturnType<typeof createKysely<DB>> | undefined;

function getDatabase() {
  // Defer connection creation until a request so builds do not require live credentials.
  database ??= createKysely<DB>();
  return database;
}

const toPost = (record: PostRecord): Post => ({
  slug: record.slug,
  title: record.title,
  date: dayjs(record.create_at).tz(DEFAULT_TIME_ZONE).format(),
  excerpt: record.excerpt,
  tags: record.tags,
  content: record.content,
});

export const getPublishedSlugs = async () =>
  getDatabase().selectFrom("ga_posts").select("slug").where("status", "=", "published").execute();

export const getPublishedPosts = async (limit?: number): Promise<Post[]> => {
  const query = getDatabase()
    .selectFrom("ga_posts")
    .selectAll()
    .where("status", "=", "published")
    .orderBy("create_at", "desc");
  const records = await (limit ? query.limit(limit) : query).execute();
  return records.map(toPost);
};

export const getPublishedPostBySlug = async (slug: string): Promise<Post | null> => {
  const record = await getDatabase()
    .selectFrom("ga_posts")
    .selectAll()
    .where("slug", "=", slug)
    .where("status", "=", "published")
    .executeTakeFirst();
  return record ? toPost(record) : null;
};

export const getAllPosts = async (): Promise<PostRecord[]> => {
  return await getDatabase()
    .selectFrom("ga_posts")
    .selectAll()
    .orderBy("update_at", "desc")
    .execute();
};

export const getPostById = async (id: string) => {
  return await getDatabase()
    .selectFrom("ga_posts")
    .selectAll()
    .where("id", "=", id)
    .executeTakeFirst();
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
  const create_at = normalizeDate(post.create_at, "create_at");
  const values: NewPost = { ...post };
  if (create_at) {
    values.create_at = create_at;
  } else {
    delete values.create_at;
  }
  const result = await getDatabase()
    .insertInto("ga_posts")
    .values(values)
    .returning("id")
    .executeTakeFirstOrThrow();
  refreshPosts();
  return result;
};

export const updatePost = async (id: string, post: PostUpdate) => {
  const create_at = normalizeDate(post.create_at, "create_at");
  const values: PostUpdate = { ...post, update_at: new Date() };
  if (create_at) {
    values.create_at = create_at;
  } else {
    delete values.create_at;
  }
  const result = await getDatabase()
    .updateTable("ga_posts")
    .set(values)
    .where("id", "=", id)
    .execute();
  refreshPosts();
  return result;
};

export const setPostStatus = async (id: string, status: string) => {
  const result = await getDatabase()
    .updateTable("ga_posts")
    .set({
      status,
      published_at: status === "published" ? new Date() : null,
      update_at: new Date(),
    })
    .where("id", "=", id)
    .execute();
  refreshPosts();
  return result;
};

export const deletePost = async (id: string) => {
  const result = await getDatabase().deleteFrom("ga_posts").where("id", "=", id).execute();
  refreshPosts();
  return result;
};

export const renderMarkdown = async (markdown: string) => {
  const session = await auth();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return md2html(markdown);
};

export const renderPostPreview = async (markdown: string): Promise<RenderedMarkdown> => {
  const session = await auth();
  if (!session) {
    throw new Error("Unauthorized");
  }
  return renderPostMarkdown(markdown);
};
