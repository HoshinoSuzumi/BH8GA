"use client";

import { useState } from "react";
import { Button, Input, Label, TextArea, TextField } from "@heroui/react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import { createPost, deletePost, updatePost } from "@/app/actions/posts";
import { PostRecord } from "@/app/actions/types";
import { MarkdownEditor } from "@/components/MarkdownEditor";
import { noto_sc, saira } from "@/app/[locale]/fonts";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerTrash from "@/components/Icons/TablerTrash";

const slugify = (value: string) =>
  value
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 96);

export function Editor({ post }: { post?: PostRecord }) {
  const t = useTranslations("dash.posts");
  const router = useRouter();
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [tags, setTags] = useState((post?.tags ?? []).join(", "));
  const [content, setContent] = useState(post?.content ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const effectiveSlug = slugEdited ? slug : slugify(title);

  const save = async (nextStatus: string) => {
    setError(null);

    if (!title.trim()) {
      setError(t("title_required"));
      return;
    }
    if (!effectiveSlug) {
      setError(t("slug_required"));
      return;
    }
    if (!/^[\p{L}\p{N}-]+$/u.test(effectiveSlug)) {
      setError(t("slug_invalid"));
      return;
    }

    setIsSaving(true);
    try {
      const payload = {
        title: title.trim(),
        slug: effectiveSlug,
        excerpt: excerpt.trim(),
        content,
        tags: tags
          .split(",")
          .map((tag) => tag.trim())
          .filter(Boolean),
        status: nextStatus,
        published_at: nextStatus === "published" ? (post?.published_at ?? new Date()) : null,
      };

      if (post) {
        await updatePost(post.id, payload);
      } else {
        await createPost(payload);
      }

      router.push("/dashboard/posts");
    } catch {
      setError(t("request_failed"));
    } finally {
      setIsSaving(false);
    }
  };

  const remove = async () => {
    if (!post || !window.confirm(t("delete_confirm"))) {
      return;
    }
    setError(null);
    try {
      await deletePost(post.id);
      router.push("/dashboard/posts");
    } catch {
      setError(t("request_failed"));
    }
  };

  return (
    <div className={`space-y-4 ${noto_sc.className}`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className={`text-2xl font-semibold ${saira.className}`}>
            {post ? t("edit_post") : t("new_post")}
          </h1>
          {post && <p className="mt-1 text-xs text-muted">{post.slug}</p>}
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" onPress={() => router.push("/dashboard/posts")}>
            {t("back")}
          </Button>
          {post && (
            <Button className="text-danger" variant="ghost" onPress={remove}>
              <TablerTrash className="text-lg" />
              {t("delete")}
            </Button>
          )}
        </div>
      </div>

      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save(post?.status ?? "draft");
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <TextField isRequired name="title" value={title} onChange={setTitle}>
            <Label>{t("title")}</Label>
            <Input placeholder={t("title")} />
          </TextField>
          <TextField
            name="slug"
            value={effectiveSlug}
            onChange={(value) => {
              setSlugEdited(true);
              setSlug(value);
            }}
          >
            <Label>{t("slug")}</Label>
            <Input placeholder={t("slug")} />
          </TextField>
        </div>

        <TextField name="excerpt" value={excerpt} onChange={setExcerpt}>
          <Label>{t("excerpt")}</Label>
          <TextArea placeholder={t("excerpt")} rows={2} />
        </TextField>

        <TextField name="tags" value={tags} onChange={setTags}>
          <Label>{t("tags")}</Label>
          <Input placeholder={t("tags_hint")} />
        </TextField>

        <div className="space-y-2">
          <span className="text-sm font-medium">{t("content")}</span>
          <MarkdownEditor value={content} onChange={setContent} />
        </div>

        {error && (
          <p aria-live="polite" className="text-sm text-danger" role="alert">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button isDisabled={isSaving} type="submit">
            <TablerDeviceFloppy className="text-lg" />
            {t("save")}
          </Button>
          <Button isDisabled={isSaving} variant="primary" onPress={() => save("published")}>
            <TablerPlay className="text-lg" />
            {t("publish")}
          </Button>
          {post?.status === "published" && (
            <Button isDisabled={isSaving} variant="ghost" onPress={() => save("draft")}>
              <TablerPause className="text-lg" />
              {t("unpublish")}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}

export default Editor;
