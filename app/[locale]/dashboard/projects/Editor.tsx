"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Button, Checkbox, Input, Label, Modal, Tabs, TextArea, TextField } from "@heroui/react";
import { upload } from "@vercel/blob/client";
import { createThumbhash } from "@/lib/thumbhash";
import {
  BLOB_ACCESS,
  PROJECT_ICON_PREFIX,
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_SIZE,
} from "@/lib/blob-config";
import TablerUpload from "@/components/Icons/TablerUpload";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import { ProjectIcon } from "@/components/ProjectIcon";
import { library, type Project } from "@/lib/projects";
import { locales } from "@/navigation";
import type { changeProject } from "./actions";

const languages: Record<string, string> = { zh: "简体中文", en: "English" };

type Props = {
  project: Project | null;
  order: number;
  maxOrder: number;
  mutate: typeof changeProject;
  close: (saved: boolean) => void;
};
export default function Editor({ project, order, maxOrder, mutate, close }: Props) {
  const t = useTranslations("dash.projects");
  const common = useTranslations("dash.cards");
  const locale = useLocale();
  const [lang, setLang] = useState(locale);
  const [source, setSource] = useState(project ? "keep" : "library");
  const [glyph, setGlyph] = useState(library.find((key) => key === project?.icon) ?? library[0]);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const fileInput = useRef<HTMLInputElement>(null);

  const selected = source === "keep" ? project?.icon : source === "upload" ? preview : glyph;
  useEffect(
    () => () => {
      if (preview) URL.revokeObjectURL(preview);
    },
    [preview],
  );
  function selectFile(next?: File) {
    if (!next) return;
    if (next.size === 0 || next.size > MAX_IMAGE_SIZE || !ALLOWED_IMAGE_TYPES.includes(next.type)) {
      setError(t("badImage"));
      return;
    }
    setError("");

    setFile(next);
    setPreview(URL.createObjectURL(next));
  }
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const data = new FormData(event.currentTarget);
    let complete = false;
    for (const key of locales) {
      const name = String(data.get(`name-${key}`) ?? "").trim(),
        desc = String(data.get(`desc-${key}`) ?? "").trim();
      if (!!name !== !!desc) {
        setLang(key);
        setError(t("invalid"));
        return;
      }
      if (name && desc) complete = true;
    }
    if (!complete || !/^https?:\/\//i.test(String(data.get("href")))) {
      setError(t("invalid"));
      return;
    }
    const rawOrder = String(data.get("sortOrder") ?? "").trim();
    if (!/^[1-9]\d*$/.test(rawOrder) || Number(rawOrder) > 10000) {
      setError(t("invalidOrder"));
      return;
    }
    data.set("action", "save");
    data.set("id", String(project?.id ?? ""));
    data.set("icon", source === "library" ? glyph : source);
    setBusy(true);
    setError("");
    try {
      if (source === "upload") {
        if (!file) {
          setError(t("badImage"));
          return;
        }

        setProgress(0);
        data.set("thumbhash", await createThumbhash(file));
        const blob = await upload(
          `${PROJECT_ICON_PREFIX}${crypto.randomUUID()}.${file.type.split("/")[1]}`,
          file,
          {
            access: BLOB_ACCESS,
            handleUploadUrl: "/api/projects/upload",
            onUploadProgress: ({ percentage }) => setProgress(Math.round(percentage)),
          },
        );
        data.set("pathname", blob.pathname);
      }
      const result = await mutate(data);
      if (result === "ok") close(true);
      else {
        setError(t(result));
      }
    } catch {
      setError(t("error"));
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  }
  return (
    <Modal>
      <Modal.Backdrop
        isOpen
        isDismissable={!busy}
        isKeyboardDismissDisabled={busy}
        onOpenChange={(open) => {
          if (!open && !busy) close(false);
        }}
      >
        <Modal.Container>
          <Modal.Dialog className="sm:max-w-xl">
            <Modal.CloseTrigger aria-label={common("close")} isDisabled={busy} />
            <Modal.Header>
              <Modal.Heading>{t(project ? "editTitle" : "create")}</Modal.Heading>
            </Modal.Header>
            <Modal.Body className="flex flex-col gap-4" data-lenis-prevent="">
              <form id="project-form" className="contents" onSubmit={save}>
                <div className="flex items-center gap-2 sm:gap-4">
                  <div className="size-9 shrink-0 sm:size-12">
                    {selected && (
                      <ProjectIcon
                        icon={selected}
                        thumbhash={source === "keep" ? project?.thumbhash : null}
                      />
                    )}
                  </div>
                  <Tabs
                    className="min-w-0 flex-1"
                    selectedKey={source}
                    onSelectionChange={(key) => {
                      setSource(String(key));
                      setError("");
                    }}
                    isDisabled={busy}
                  >
                    <Tabs.ListContainer>
                      <Tabs.List aria-label={t("icon")}>
                        {(project ? ["keep", "library", "upload"] : ["library", "upload"]).map(
                          (key) => (
                            <Tabs.Tab
                              id={key}
                              key={key}
                              className="whitespace-nowrap px-1 text-xs sm:px-3 sm:text-sm"
                            >
                              {t(key)}
                              <Tabs.Indicator />
                            </Tabs.Tab>
                          ),
                        )}
                      </Tabs.List>
                    </Tabs.ListContainer>
                  </Tabs>
                </div>
                {source === "library" && (
                  <div className="grid grid-cols-4 justify-items-center gap-1 rounded-xl border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-2 min-[420px]:grid-cols-8">
                    {library.map((key) => (
                      <Button
                        key={key}
                        type="button"
                        aria-label={key}
                        aria-pressed={glyph === key}
                        isDisabled={busy}
                        isIconOnly
                        variant="ghost"
                        className={`size-9 min-w-0 rounded-lg p-1.5 sm:size-10 ${glyph === key ? "bg-[var(--bh-surface)] text-[var(--bh-ink)] ring-1 ring-inset ring-[var(--bh-ink)]" : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"}`}
                        onPress={() => setGlyph(key)}
                      >
                        <ProjectIcon icon={key} />
                      </Button>
                    ))}
                  </div>
                )}
                {source === "upload" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="secondary"
                      type="button"
                      isDisabled={busy}
                      onPress={() => fileInput.current?.click()}
                    >
                      <TablerUpload className="text-lg" />
                      {file ? common("change_image") : t("choose")}
                    </Button>
                    <span className="text-xs text-muted">{t("hint")}</span>
                    <input
                      type="file"
                      className="hidden"
                      ref={fileInput}
                      accept={ALLOWED_IMAGE_TYPES.join(",")}
                      onChange={(e) => {
                        selectFile(e.target.files?.[0]);
                        e.target.value = "";
                      }}
                    />
                  </div>
                )}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
                  <TextField
                    name="href"
                    type="url"
                    isRequired
                    fullWidth
                    maxLength={2048}
                    defaultValue={project?.href}
                    isReadOnly={busy}
                  >
                    <Label>{t("href")}</Label>
                    <Input placeholder="https://" />
                  </TextField>
                  <TextField
                    name="sortOrder"
                    type="number"
                    isRequired
                    fullWidth
                    defaultValue={String(order)}
                    isReadOnly={busy}
                  >
                    <Label>{t("order")}</Label>
                    <Input min={1} max={maxOrder} step={1} inputMode="numeric" />
                  </TextField>
                </div>
                <p className="-mt-2 text-xs text-muted">{t("orderHint")}</p>
                <Tabs
                  selectedKey={lang}
                  onSelectionChange={(key) => setLang(String(key))}
                  isDisabled={busy}
                >
                  <Tabs.ListContainer>
                    <Tabs.List aria-label={t("name")}>
                      {locales.map((key) => (
                        <Tabs.Tab id={key} key={key}>
                          {languages[key]}
                          <Tabs.Indicator />
                        </Tabs.Tab>
                      ))}
                    </Tabs.List>
                  </Tabs.ListContainer>
                </Tabs>
                {locales.map((key) => (
                  <div key={key} hidden={key !== lang} className="space-y-3">
                    <TextField
                      name={`name-${key}`}
                      fullWidth
                      maxLength={80}
                      defaultValue={project?.translations[key]?.name}
                      isReadOnly={busy}
                    >
                      <Label>{t("name")}</Label>
                      <Input />
                    </TextField>
                    <TextField
                      name={`desc-${key}`}
                      fullWidth
                      maxLength={300}
                      defaultValue={project?.translations[key]?.desc}
                      isReadOnly={busy}
                    >
                      <Label>{t("desc")}</Label>
                      <TextArea rows={2} />
                    </TextField>
                  </div>
                ))}
                <p className="text-xs text-muted">{t("fallback")}</p>
                <Checkbox
                  name="hidden"
                  value="on"
                  defaultSelected={project?.hidden}
                  isDisabled={busy}
                >
                  <Checkbox.Content>
                    <Checkbox.Control>
                      <Checkbox.Indicator />
                    </Checkbox.Control>
                    <Label>{t("hideHome")}</Label>
                  </Checkbox.Content>
                </Checkbox>
              </form>
              {error && (
                <p role="alert" className="text-sm text-danger">
                  {error}
                </p>
              )}
            </Modal.Body>
            <Modal.Footer>
              <Button slot="close" variant="secondary" isDisabled={busy}>
                {t("cancel")}
              </Button>
              <Button
                type="submit"
                form="project-form"
                isPending={busy}
                isDisabled={source === "upload" && !file}
              >
                <TablerDeviceFloppy className="text-lg" />
                {progress === undefined ? t("save") : `${progress}%`}
              </Button>
            </Modal.Footer>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </Modal>
  );
}
