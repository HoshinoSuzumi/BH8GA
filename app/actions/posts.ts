"use server";

import { createKysely } from "@vercel/postgres-kysely";
import { DB } from "@/types/database";
import { NewPost, PostRecord, PostUpdate } from "@/app/actions/types";
import dayjs from "@/app/dayjs";
import md2html from "@/lib/md2html";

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
  date: dayjs(record.published_at ?? record.create_at).format("YYYY-MM-DD HH:mm:ss"),
  excerpt: record.excerpt,
  tags: record.tags,
  content: record.content,
});

export const getPublishedPosts = async (): Promise<Post[]> => {
  const records = await getDatabase()
    .selectFrom("ga_posts")
    .selectAll()
    .where("status", "=", "published")
    .orderBy("published_at", "desc")
    .execute();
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

export const createPost = async (post: NewPost) => {
  return await getDatabase()
    .insertInto("ga_posts")
    .values(post)
    .returning("id")
    .executeTakeFirstOrThrow();
};

export const updatePost = async (id: string, post: PostUpdate) => {
  return await getDatabase()
    .updateTable("ga_posts")
    .set({ ...post, update_at: new Date() })
    .where("id", "=", id)
    .execute();
};

export const setPostStatus = async (id: string, status: string) => {
  return await getDatabase()
    .updateTable("ga_posts")
    .set({
      status,
      published_at: status === "published" ? new Date() : null,
      update_at: new Date(),
    })
    .where("id", "=", id)
    .execute();
};

export const deletePost = async (id: string) => {
  return await getDatabase().deleteFrom("ga_posts").where("id", "=", id).execute();
};

export const renderMarkdown = async (markdown: string) => md2html(markdown);
