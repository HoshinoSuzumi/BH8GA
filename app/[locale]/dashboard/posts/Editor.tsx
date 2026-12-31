"use client";

import { useState } from "react";
import {
  Button,
  Calendar,
  DateField,
  DatePicker,
  Input,
  Label,
  TextArea,
  TextField,
} from "@heroui/react";
import { CalendarDateTime, fromDate, now, toCalendarDateTime } from "@internationalized/date";
import { I18nProvider } from "react-aria-components";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import { createPost, deletePost, updatePost } from "@/app/actions/posts";
import { PostRecord } from "@/app/actions/types";
import { DEFAULT_TIME_ZONE } from "@/app/dayjs";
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

const dateLocales: Record<string, string> = {
  zh: "zh-CN",
  en: "en-US",
  ja: "ja-JP",
};

const toBlogDateTime = (value: Date | string): CalendarDateTime =>
  toCalendarDateTime(fromDate(new Date(value), DEFAULT_TIME_ZONE));

export function Editor({
  post,
  defaultCreatedAt,
}: {
  post?: PostRecord;
  defaultCreatedAt?: Date | string;
}) {
  const t = useTranslations("dash.posts");
  const locale = useLocale();
  const dateLocale = dateLocales[locale] ?? "zh-CN";
  const router = useRouter();
  const [title, setTitle] = useState(post?.title ?? "");
  const [slug, setSlug] = useState(post?.slug ?? "");
  const [slugEdited, setSlugEdited] = useState(Boolean(post));
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? "");
  const [tags, setTags] = useState((post?.tags ?? []).join(", "));
  const [createdAt, setCreatedAt] = useState<CalendarDateTime | null>(() => {
    const initial = post?.create_at ?? defaultCreatedAt;
    return initial ? toBlogDateTime(initial) : null;
  });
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
    if (!createdAt) {
      setError(t("created_at_required"));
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
        published_at:
          nextStatus === "published"
            ? post?.published_at
              ? new Date(post.published_at)
              : new Date()
            : null,
        create_at: createdAt.toDate(DEFAULT_TIME_ZONE),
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

        <div className="grid gap-4 md:grid-cols-2">
          <TextField name="tags" value={tags} onChange={setTags}>
            <Label>{t("tags")}</Label>
            <Input placeholder={t("tags_hint")} />
          </TextField>
          <I18nProvider locale={dateLocale}>
            <DatePicker
              className="w-full"
              granularity="minute"
              hourCycle={24}
              isDisabled={isSaving}
              isRequired
              name="create_at"
              shouldForceLeadingZeros
              value={createdAt}
              onChange={setCreatedAt}
            >
              <div className="flex items-center justify-between gap-2">
                <Label>{t("created_at")}</Label>
                <button
                  className="cursor-pointer text-xs text-muted transition-colors hover:text-foreground focus-visible:underline focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={isSaving}
                  type="button"
                  onClick={() => setCreatedAt(toCalendarDateTime(now(DEFAULT_TIME_ZONE)))}
                >
                  {t("set_now")}
                </button>
              </div>
              <DateField.Group fullWidth>
                <DateField.Input>
                  {(segment) => <DateField.Segment segment={segment} />}
                </DateField.Input>
                <DateField.Suffix>
                  <DatePicker.Trigger>
                    <DatePicker.TriggerIndicator />
                  </DatePicker.Trigger>
                </DateField.Suffix>
              </DateField.Group>
              <DatePicker.Popover data-lenis-prevent="">
                <Calendar aria-label={t("created_at")}>
                  <Calendar.Header>
                    <Calendar.YearPickerTrigger>
                      <Calendar.YearPickerTriggerHeading />
                      <Calendar.YearPickerTriggerIndicator />
                    </Calendar.YearPickerTrigger>
                    <Calendar.NavButton slot="previous" />
                    <Calendar.NavButton slot="next" />
                  </Calendar.Header>
                  <Calendar.Grid>
                    <Calendar.GridHeader>
                      {(day) => <Calendar.HeaderCell>{day}</Calendar.HeaderCell>}
                    </Calendar.GridHeader>
                    <Calendar.GridBody>{(date) => <Calendar.Cell date={date} />}</Calendar.GridBody>
                  </Calendar.Grid>
                  <Calendar.YearPickerGrid>
                    <Calendar.YearPickerGridBody>
                      {({ year }) => <Calendar.YearPickerCell year={year} />}
                    </Calendar.YearPickerGridBody>
                  </Calendar.YearPickerGrid>
                </Calendar>
              </DatePicker.Popover>
            </DatePicker>
          </I18nProvider>
        </div>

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
