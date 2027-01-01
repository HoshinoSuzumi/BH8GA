"use client";

import ThumbImage from "@/components/ThumbImage";
import { createThumbhash } from "@/lib/thumbhash";
import type { ChangeEvent, FormEvent, Key, ReactNode } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import type { SortDescriptor } from "@heroui/react";
import {
  AlertDialog,
  Button,
  Input,
  Label,
  ListBox,
  Modal,
  Select,
  Spinner,
  Table,
  TextArea,
  TextField,
  useOverlayState,
} from "@heroui/react";
import { Dropdown } from "@/components/Dropdown";
import { upload } from "@vercel/blob/client";
import { DashboardPageHeader } from "@/components/dashboard/DashboardPageHeader";
import { DashboardFilterTabs } from "@/components/dashboard/DashboardFilterTabs";
import TablerArrowLeft from "@/components/Icons/TablerArrowLeft";
import TablerArrowRight from "@/components/Icons/TablerArrowRight";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerUpload from "@/components/Icons/TablerUpload";
import TablerDeviceFloppy from "@/components/Icons/TablerDeviceFloppy";
import { CardDesign, CardDesignWithImageUrl, NewCardDesign } from "@/app/actions/types";
import { BLOB_ACCESS, CARD_IMAGE_PREFIX } from "@/lib/blob-config";
import useSWR from "swr";
import dayjs from "@/app/dayjs";
import TablerDotsVertical from "@/components/Icons/TablerDotsVertical";
import TablerPlay from "@/components/Icons/TablerPlay";
import TablerPause from "@/components/Icons/TablerPause";
import TablerReload from "@/components/Icons/TablerReload";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerTrash from "@/components/Icons/TablerTrash";
import TablerX from "@/components/Icons/TablerX";
import { uuidv4 } from "@uniiem/uuid";
import TablerPlayerStop from "@/components/Icons/TablerPlayerStop";
import { useTranslations } from "next-intl";

type StatusFilter = "all" | "enabled" | "paused" | "disabled";
type ColumnKey = keyof CardDesign | "actions";
type Column = { key: ColumnKey; title: string; sortable?: boolean; className?: string };

export default function Main() {
  const t = useTranslations("dash.cards");
  const modal = useOverlayState();
  const [formData, setFormData] = useState<Partial<NewCardDesign>>({});
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const imagePreviewRef = useRef<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isEdit, setIsEdit] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: "no",
    direction: "ascending",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deleting, setDeleting] = useState<CardDesignWithImageUrl | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const {
    data,
    isLoading,
    mutate,
    error: loadError,
  } = useSWR<CardDesignWithImageUrl[]>("card-designs", async () => {
    const response = await fetch("/api/card/design");
    if (!response.ok) throw new Error(`Failed to load cards: ${response.status}`);
    return response.json();
  });

  const counts = useMemo(() => {
    const list = data ?? [];
    return {
      all: list.length,
      enabled: list.filter((c) => c.status === "enabled").length,
      paused: list.filter((c) => c.status === "paused").length,
      disabled: list.filter((c) => c.status === "disabled").length,
    };
  }, [data]);

  const columns = useMemo<Column[]>(
    () => [
      { key: "image", title: "" },
      { key: "no", title: "No.", sortable: true },
      { key: "name", title: t("title"), sortable: true },
      { key: "status", title: t("status"), sortable: true },
      {
        key: "create_at",
        title: t("created_at"),
        sortable: true,
        className: "hidden lg:table-cell",
      },
      { key: "actions", title: t("actions"), className: "text-right" },
    ],
    [t],
  );

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return (data || []).filter((card) => {
      const matchesStatus = statusFilter === "all" || String(card.status) === statusFilter;
      const matchesQuery =
        !normalizedQuery ||
        `${card.name} ${card.description} ${card.no}`.toLocaleLowerCase().includes(normalizedQuery);
      return matchesStatus && matchesQuery;
    });
  }, [data, query, statusFilter]);

  const pages = Math.max(1, Math.ceil(filteredItems.length / rowsPerPage));
  const currentPage = Math.min(page, pages);
  const sortedItems = useMemo(
    () =>
      [...filteredItems].sort((a, b) => {
        const first = a[sortDescriptor.column as keyof CardDesign];
        const second = b[sortDescriptor.column as keyof CardDesign];
        const comparison = String(first ?? "").localeCompare(String(second ?? ""), undefined, {
          numeric: true,
        });
        return sortDescriptor.direction === "descending" ? -comparison : comparison;
      }),
    [filteredItems, sortDescriptor],
  );
  const items = useMemo(() => {
    const start = (currentPage - 1) * rowsPerPage;
    return sortedItems.slice(start, start + rowsPerPage);
  }, [currentPage, rowsPerPage, sortedItems]);

  const updateImagePreview = useCallback((value: string | null) => {
    if (imagePreviewRef.current?.startsWith("blob:")) {
      URL.revokeObjectURL(imagePreviewRef.current);
    }
    imagePreviewRef.current = value;
    setImagePreview(value);
  }, []);

  const resetForm = useCallback(() => {
    setFormData({});
    setIsEdit(false);
    setImageFile(null);
    setUploadProgress(null);
    updateImagePreview(null);
  }, [updateImagePreview]);

  const onSelectImage = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setImageFile(file);
    updateImagePreview(URL.createObjectURL(file));
    event.target.value = "";
  };

  const onChangeCardStatus = useCallback(
    async (id: CardDesign["id"], status: CardDesign["status"]) => {
      const response = await fetch(
        `/api/card/design?id=${encodeURIComponent(id)}&status=${encodeURIComponent(status)}`,
        {
          method: "PATCH",
        },
      );
      if (!response.ok) throw new Error(`Failed to update status: ${response.status}`);
      await mutate();
    },
    [mutate],
  );

  const onDelete = useCallback(
    async (id: CardDesign["id"]) => {
      const response = await fetch(`/api/card/design?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(`Failed to delete card: ${response.status}`);
      await mutate();
    },
    [mutate],
  );

  const confirmDelete = async () => {
    if (!deleting || isDeleting) return;
    setError(null);
    setIsDeleting(true);
    try {
      await onDelete(deleting.id);
      setDeleting(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("request_failed"));
    } finally {
      setIsDeleting(false);
    }
  };

  const onAction = useCallback(
    async (key: Key, item: CardDesignWithImageUrl) => {
      const action = String(key);
      setError(null);
      try {
        if (action === "toggle") {
          await onChangeCardStatus(item.id, item.status === "enabled" ? "paused" : "enabled");
        } else if (action === "disable") {
          await onChangeCardStatus(item.id, "disabled");
        } else if (action === "delete") {
          setDeleting(item);
        } else if (action === "edit") {
          setFormData({
            id: item.id,
            no: item.no,
            name: item.name,
            description: item.description,
            image: item.image,
            thumbhash: item.thumbhash,
          });
          setImageFile(null);
          updateImagePreview(item.image_url);
          setIsEdit(true);
          modal.open();
        }
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : t("request_failed"));
      }
    },
    [modal, onChangeCardStatus, t, updateImagePreview],
  );

  const onSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError(null);
    try {
      let image = formData.image ?? "";
      let thumbhash = formData.thumbhash;
      if (imageFile) {
        const extension = imageFile.name.includes(".")
          ? `.${imageFile.name.split(".").pop()!.toLowerCase()}`
          : "";
        setUploadProgress(0);
        try {
          thumbhash = await createThumbhash(imageFile);
          const uploaded = await upload(`${CARD_IMAGE_PREFIX}${uuidv4()}${extension}`, imageFile, {
            access: BLOB_ACCESS,
            handleUploadUrl: "/api/card/design/upload",
            onUploadProgress: ({ percentage }) => setUploadProgress(percentage),
          });
          image = uploaded.url;
        } finally {
          setUploadProgress(null);
        }
      }
      if (!image) throw new Error(t("image_required"));

      const editingId = formData.id;
      const response = await fetch(
        isEdit
          ? `/api/card/design?id=${encodeURIComponent(String(editingId))}`
          : "/api/card/design",
        {
          method: isEdit ? "PUT" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...formData,
            image,
            thumbhash,
            id: isEdit ? editingId : uuidv4(),
          }),
        },
      );
      if (!response.ok) throw new Error(`Failed to save card: ${response.status}`);
      resetForm();
      modal.close();
      await mutate();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t("request_failed"));
    } finally {
      setIsSubmitting(false);
    }
  };

  const updateField = (name: keyof NewCardDesign, value: string) => {
    setFormData((previous) => ({ ...previous, [name]: value }));
  };

  const statusLabel = (status: CardDesign["status"]) => {
    return ["disabled", "enabled", "paused"].includes(String(status))
      ? t(String(status))
      : String(status);
  };

  const renderCell = (item: CardDesignWithImageUrl, columnKey: ColumnKey): ReactNode => {
    const value = item[columnKey as keyof CardDesign];
    switch (columnKey) {
      case "image":
        return item.image_url ? (
          <div className="relative h-16 w-28 overflow-hidden rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)]">
            <ThumbImage
              thumbhash={item.thumbhash}
              alt={item.name || ""}
              className="object-cover"
              fill
              sizes="112px"
              src={item.image_url}
              unoptimized
            />
          </div>
        ) : (
          <span className="text-xs text-[var(--bh-muted)]">{t("no_image")}</span>
        );
      case "no":
        return (
          <span className="font-mono text-xs tabular-nums text-[var(--bh-muted)]">
            #{String(item.no || 0).padStart(3, "0")}
          </span>
        );
      case "name":
        return (
          <div className="flex max-w-48 flex-col gap-0.5 md:max-w-xs">
            <p className="truncate text-[14px] font-medium text-[var(--bh-ink)]">{item.name}</p>
            {item.description && (
              <p className="truncate text-xs text-[var(--bh-muted)]">{item.description}</p>
            )}
          </div>
        );
      case "status": {
        const dotColor =
          item.status === "enabled"
            ? "bg-[var(--bh-rx)]"
            : item.status === "paused"
              ? "bg-warning"
              : "bg-[var(--bh-line-strong)]";
        return (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--bh-ink-2)]">
            <span aria-hidden="true" className={`size-1.5 rounded-full ${dotColor}`} />
            {statusLabel(item.status)}
          </span>
        );
      }
      case "create_at":
        return (
          <span className="text-xs tabular-nums text-[var(--bh-muted)]">
            {dayjs(item.create_at).format("YYYY-MM-DD HH:mm")}
          </span>
        );
      case "actions": {
        const toggleLabel =
          item.status === "disabled"
            ? t("enable")
            : item.status === "enabled"
              ? t("pause")
              : t("resume");
        const ToggleIcon =
          item.status === "disabled"
            ? TablerPlay
            : item.status === "enabled"
              ? TablerPause
              : TablerReload;
        return (
          <div className="relative flex items-center justify-end gap-2">
            <Dropdown>
              <Button
                aria-label={t("row_actions", { name: item.name })}
                isIconOnly
                size="sm"
                variant="ghost"
              >
                <TablerDotsVertical className="text-lg text-[var(--bh-muted)]" />
              </Button>
              <Dropdown.Popover className="min-w-[196px]">
                <Dropdown.Menu
                  aria-label={t("row_actions", { name: item.name })}
                  onAction={(key) => void onAction(key, item)}
                >
                  <Dropdown.Section>
                    <Dropdown.Item id="toggle" textValue={toggleLabel}>
                      <ToggleIcon className="shrink-0 text-lg" />
                      <Label>{toggleLabel}</Label>
                    </Dropdown.Item>
                  </Dropdown.Section>
                  <Dropdown.Item id="edit" textValue={t("edit")}>
                    <TablerEdit className="shrink-0 text-lg" />
                    <Label>{t("edit")}</Label>
                  </Dropdown.Item>
                  <Dropdown.Item
                    id="disable"
                    isDisabled={item.status === "disabled"}
                    textValue={t("disable")}
                    variant="danger"
                  >
                    <TablerPlayerStop className="shrink-0 text-lg text-danger" />
                    <Label>{t("disable")}</Label>
                  </Dropdown.Item>
                  <Dropdown.Item id="delete" textValue={t("delete")} variant="danger">
                    <TablerTrash className="shrink-0 text-lg text-danger" />
                    <Label>{t("delete")}</Label>
                  </Dropdown.Item>
                </Dropdown.Menu>
              </Dropdown.Popover>
            </Dropdown>
          </div>
        );
      }
      default:
        return String(value ?? "");
    }
  };

  return (
    <div className="font-sans">
      <DashboardPageHeader
        title={t("page_title")}
        description={t("subtitle")}
        count={data ? data.length : undefined}
        actions={
          <Button onPress={modal.open}>
            <TablerPlus className="size-[16px]" />
            {t("new_card_design")}
          </Button>
        }
      />

      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <TextField
          className="w-full lg:max-w-[320px]"
          name="search"
          value={query}
          onChange={(value) => {
            setQuery(value);
            setPage(1);
          }}
        >
          <Label className="sr-only">{t("search_placeholder")}</Label>
          <span className="relative block">
            <Input className="pr-8 pl-9" placeholder={t("search_placeholder")} />
            <TablerSearch className="pointer-events-none absolute top-1/2 left-3 size-[16px] -translate-y-1/2 text-[var(--bh-muted)]" />
            {query && (
              <button
                type="button"
                aria-label={t("close")}
                onClick={() => {
                  setQuery("");
                  setPage(1);
                }}
                className="absolute top-1/2 right-2.5 inline-flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
              >
                <TablerX aria-hidden="true" className="size-[13px]" />
              </button>
            )}
          </span>
        </TextField>

        <DashboardFilterTabs
          ariaLabel={t("status_filter")}
          layoutId="cards-status-filter"
          value={statusFilter}
          onChange={(next) => {
            setStatusFilter(next);
            setPage(1);
          }}
          options={[
            { id: "all", label: t("all"), count: counts.all },
            { id: "enabled", label: t("enabled"), count: counts.enabled },
            { id: "paused", label: t("paused"), count: counts.paused },
            { id: "disabled", label: t("disabled"), count: counts.disabled },
          ]}
        />
      </div>

      {(error || loadError) && !deleting && (
        <p aria-live="polite" className="mb-4 text-sm text-danger" role="alert">
          {error || loadError?.message}
        </p>
      )}

      <Table>
        <Table.ScrollContainer>
          <Table.Content
            aria-label={t("page_title")}
            className="min-w-[640px]"
            sortDescriptor={sortDescriptor}
            onSortChange={setSortDescriptor}
          >
            <Table.Header>
              {columns.map((column) => (
                <Table.Column
                  id={column.key}
                  isRowHeader={column.key === "name"}
                  key={column.key}
                  allowsSorting={column.sortable}
                  className={column.className}
                >
                  {({ sortDirection }) =>
                    column.sortable ? (
                      <Table.SortableColumnHeader sortDirection={sortDirection}>
                        {column.title}
                      </Table.SortableColumnHeader>
                    ) : (
                      column.title
                    )
                  }
                </Table.Column>
              ))}
            </Table.Header>
            <Table.Body
              items={items}
              renderEmptyState={() => (
                <div className="flex h-36 items-center justify-center">
                  {isLoading ? (
                    <Spinner aria-label={t("loading")} />
                  ) : (
                    <span className="text-sm text-[var(--bh-muted)]">{t("no_rows")}</span>
                  )}
                </div>
              )}
            >
              {(item) => (
                <Table.Row id={item.id} key={item.id}>
                  {columns.map((column) => (
                    <Table.Cell
                      key={column.key}
                      className={`whitespace-nowrap ${column.className ?? ""}`}
                    >
                      {renderCell(item, column.key)}
                    </Table.Cell>
                  ))}
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
        <Table.Footer className="flex flex-wrap items-center justify-between gap-3">
          {isLoading ? (
            <Spinner aria-label={t("loading")} size="sm" />
          ) : (
            <span className="text-xs tabular-nums text-[var(--bh-muted)]">
              {t("page_count", { count: filteredItems.length })}
            </span>
          )}
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2">
              <span className="hidden text-xs text-[var(--bh-muted)] sm:inline">
                {t("per_page_count")}
              </span>
              <Select
                aria-label={t("per_page_count")}
                className="w-[82px]"
                value={String(rowsPerPage)}
                onChange={(value) => {
                  setRowsPerPage(Number(value));
                  setPage(1);
                }}
              >
                <Select.Trigger className="h-8 min-h-8 text-xs">
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {[10, 20, 50].map((value) => (
                      <ListBox.Item id={String(value)} key={value} textValue={String(value)}>
                        {value}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
            </div>
            <div className="flex items-center gap-1.5">
              <Button
                aria-label="Previous page"
                isDisabled={currentPage <= 1}
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => setPage((value) => Math.max(1, value - 1))}
              >
                <TablerArrowLeft aria-hidden="true" className="size-4" />
              </Button>
              <span className="min-w-12 text-center font-mono text-xs tabular-nums text-[var(--bh-muted)]">
                {currentPage} / {pages}
              </span>
              <Button
                aria-label="Next page"
                isDisabled={currentPage >= pages}
                isIconOnly
                size="sm"
                variant="ghost"
                onPress={() => setPage((value) => Math.min(pages, value + 1))}
              >
                <TablerArrowRight aria-hidden="true" className="size-4" />
              </Button>
            </div>
          </div>
        </Table.Footer>
      </Table>

      <Modal state={modal}>
        <Modal.Backdrop
          isOpen={modal.isOpen}
          onOpenChange={(open) => {
            modal.setOpen(open);
            if (!open) resetForm();
          }}
        >
          <Modal.Container>
            <Modal.Dialog className="sm:max-w-2xl">
              <Modal.CloseTrigger aria-label={t("close")} />
              <Modal.Header className="flex flex-col gap-1">
                <Modal.Heading>{isEdit ? t("edit_card") : t("create_card")}</Modal.Heading>
                {isEdit && (
                  <p className="font-mono text-xs text-[var(--bh-muted)]">ID: {formData.id}</p>
                )}
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4" data-lenis-prevent="">
                <form className="contents" id="card-design-form" onSubmit={onSubmit}>
                  <div className="flex gap-3">
                    {isEdit && (
                      <TextField
                        isRequired
                        name="no"
                        type="number"
                        value={String(formData.no ?? "")}
                        onChange={(value) => updateField("no", value)}
                      >
                        <Label>No.</Label>
                        <Input />
                      </TextField>
                    )}
                    <TextField
                      fullWidth
                      isRequired
                      name="name"
                      value={String(formData.name ?? "")}
                      onChange={(value) => updateField("name", value)}
                    >
                      <Label>{t("title")}</Label>
                      <Input />
                    </TextField>
                  </div>
                  <TextField
                    fullWidth
                    name="description"
                    value={String(formData.description ?? "")}
                    onChange={(value) => updateField("description", value)}
                  >
                    <Label>{t("description")}</Label>
                    <TextArea rows={4} />
                  </TextField>
                  <div className="flex flex-col gap-2">
                    <span className="text-sm font-medium text-[var(--bh-ink)]">{t("image")}</span>
                    <div className="flex items-center gap-4">
                      <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]">
                        {imagePreview ? (
                          <ThumbImage
                            thumbhash={imageFile ? null : formData.thumbhash}
                            alt={String(formData.name ?? "")}
                            className="object-cover"
                            fill
                            sizes="160px"
                            src={imagePreview}
                            unoptimized
                          />
                        ) : (
                          <span className="flex h-full items-center justify-center text-xs text-[var(--bh-muted)]">
                            {t("no_image")}
                          </span>
                        )}
                        {uploadProgress !== null && (
                          <span className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 text-xs font-medium text-white">
                            <Spinner size="sm" />
                            {Math.round(uploadProgress)}%
                          </span>
                        )}
                      </div>
                      <div className="flex flex-col items-start gap-2">
                        <Button
                          isDisabled={isSubmitting}
                          type="button"
                          variant="secondary"
                          onPress={() => fileInputRef.current?.click()}
                        >
                          <TablerUpload className="text-lg" />
                          {imagePreview ? t("change_image") : t("select_image")}
                        </Button>
                        <span className="text-xs text-[var(--bh-muted)]">{t("image_hint")}</span>
                      </div>
                    </div>
                    <input
                      ref={fileInputRef}
                      accept="image/png,image/jpeg,image/webp,image/gif,image/avif"
                      className="hidden"
                      type="file"
                      onChange={onSelectImage}
                    />
                  </div>
                </form>
              </Modal.Body>
              <Modal.Footer>
                <Button slot="close" type="button" variant="secondary">
                  {t("cancel")}
                </Button>
                <Button form="card-design-form" isPending={isSubmitting} type="submit">
                  {isEdit ? (
                    <TablerDeviceFloppy className="text-lg" />
                  ) : (
                    <TablerPlus className="text-lg" />
                  )}
                  {isEdit ? t("save") : t("create")}
                </Button>
              </Modal.Footer>
            </Modal.Dialog>
          </Modal.Container>
        </Modal.Backdrop>
      </Modal>

      {deleting && (
        <AlertDialog>
          <AlertDialog.Backdrop
            isOpen
            onOpenChange={(open) => {
              if (!open && !isDeleting) {
                setDeleting(null);
                setError(null);
              }
            }}
          >
            <AlertDialog.Container>
              <AlertDialog.Dialog>
                <AlertDialog.Header>
                  <AlertDialog.Heading>{t("delete_title")}</AlertDialog.Heading>
                </AlertDialog.Header>
                <AlertDialog.Body>
                  <p className="text-sm text-[var(--bh-ink-2)]">
                    {t("delete_confirm", { name: deleting.name })}
                  </p>
                  {error && (
                    <p role="alert" className="mt-2 text-sm text-danger">
                      {error}
                    </p>
                  )}
                </AlertDialog.Body>
                <AlertDialog.Footer>
                  <Button slot="close" variant="secondary" isDisabled={isDeleting}>
                    {t("cancel")}
                  </Button>
                  <Button
                    variant="danger"
                    isPending={isDeleting}
                    onPress={() => void confirmDelete()}
                  >
                    {t("delete")}
                  </Button>
                </AlertDialog.Footer>
              </AlertDialog.Dialog>
            </AlertDialog.Container>
          </AlertDialog.Backdrop>
        </AlertDialog>
      )}
    </div>
  );
}
