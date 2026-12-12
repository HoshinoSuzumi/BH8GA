"use client";

import ThumbImage from "@/components/ThumbImage";
import { createThumbhash } from "@/lib/thumbhash";
import type { ChangeEvent, FormEvent, Key, ReactNode } from "react";
import { useCallback, useMemo, useRef, useState } from "react";
import type { SortDescriptor } from "@heroui/react";
import {
  Button,
  Chip,
  Dropdown,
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
import { upload } from "@vercel/blob/client";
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
import { uuidv4 } from "@uniiem/uuid";
import TablerPlayerStop from "@/components/Icons/TablerPlayerStop";
import { useTranslations } from "next-intl";
import { noto_sc, saira } from "@/app/[locale]/fonts";

type ColumnKey = keyof CardDesign | "actions";
type Column = { key: ColumnKey; title: string; sortable?: boolean };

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
  const [statusFilter, setStatusFilter] = useState<string[]>([]);
  const [sortDescriptor, setSortDescriptor] = useState<SortDescriptor>({
    column: "no",
    direction: "ascending",
  });
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const statusOptions = ["disabled", "enabled", "paused"];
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

  const columns = useMemo<Column[]>(
    () => [
      { key: "image", title: "" },
      { key: "no", title: "No.", sortable: true },
      { key: "name", title: t("title"), sortable: true },
      { key: "status", title: t("status"), sortable: true },
      { key: "create_at", title: t("created_at"), sortable: true },
      { key: "actions", title: t("actions") },
    ],
    [t],
  );

  const filteredItems = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return (data || []).filter((card) => {
      const matchesStatus = statusFilter.length === 0 || statusFilter.includes(String(card.status));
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
          await onDelete(item.id);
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
    [modal, onChangeCardStatus, onDelete, t, updateImagePreview],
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
          <ThumbImage
            thumbhash={item.thumbhash}
            alt={item.name || ""}
            className="h-20 w-32 rounded-lg"
            height={80}
            src={item.image_url}
            unoptimized
            width={128}
          />
        ) : (
          <span className="text-xs text-muted">{t("no_image")}</span>
        );
      case "name":
        return (
          <div className="flex max-w-28 flex-col md:max-w-none">
            <p className="text-sm font-semibold capitalize">{item.name}</p>
            <p className="truncate text-xs capitalize text-muted">{item.description}</p>
          </div>
        );
      case "status": {
        const color =
          item.status === "enabled" ? "success" : item.status === "paused" ? "warning" : "default";
        return (
          <Chip color={color} size="sm" variant="soft">
            <Chip.Label>{statusLabel(item.status)}</Chip.Label>
          </Chip>
        );
      }
      case "create_at":
        return dayjs(item.create_at).format("YYYY-MM-DD HH:mm:ss");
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
                <TablerDotsVertical className="text-xl text-muted" />
              </Button>
              <Dropdown.Popover className="min-w-[200px]">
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
    <div className={noto_sc.className}>
      <h1 className={`mb-4 text-2xl font-semibold ${saira.className}`}>{t("page_title")}</h1>
      <div className="mb-4 flex flex-col gap-4">
        <div className="flex items-end justify-between gap-3">
          <TextField
            className="w-full sm:max-w-[44%]"
            name="search"
            value={query}
            onChange={(value) => {
              setQuery(value);
              setPage(1);
            }}
          >
            <Label className="sr-only">{t("search_placeholder")}</Label>
            <span className="relative block">
              <Input className="pl-9" placeholder={t("search_placeholder")} />
              <TablerSearch className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-xl text-muted" />
            </span>
          </TextField>
          <div className="flex gap-3">
            <Select
              className="hidden w-[168px] sm:inline-flex"
              placeholder={t("status_filter")}
              selectionMode="multiple"
              value={statusFilter}
              onChange={(value) => {
                setStatusFilter((value as string[] | null) ?? []);
                setPage(1);
              }}
            >
              <Select.Trigger>
                <Select.Value />
                <Select.Indicator />
              </Select.Trigger>
              <Select.Popover>
                <ListBox selectionMode="multiple">
                  {statusOptions.map((status) => (
                    <ListBox.Item id={status} key={status} textValue={t(status)}>
                      {t(status)}
                      <ListBox.ItemIndicator />
                    </ListBox.Item>
                  ))}
                </ListBox>
              </Select.Popover>
            </Select>
            <Button onPress={modal.open}>
              <TablerPlus className="text-xl" />
              {t("new_card_design")}
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm text-muted">
            {t("total_count", { count: data?.length || 0 })}
          </span>
          <Select
            className="w-[168px]"
            placeholder={t("per_page_count")}
            value={String(rowsPerPage)}
            onChange={(value) => {
              setRowsPerPage(Number(value));
              setPage(1);
            }}
          >
            <Label>{t("per_page_count")}</Label>
            <Select.Trigger>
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
      </div>
      {(error || loadError) && (
        <p aria-live="polite" className="mb-4 text-sm text-danger" role="alert">
          {error || loadError?.message}
        </p>
      )}
      <Table>
        <Table.ScrollContainer>
          <Table.Content
            aria-label={t("page_title")}
            className="min-w-[800px]"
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
                <div className="flex h-32 items-center justify-center">
                  {isLoading ? (
                    <Spinner aria-label={t("loading")} />
                  ) : (
                    <span className="text-muted">{t("no_rows")}</span>
                  )}
                </div>
              )}
            >
              {(item) => (
                <Table.Row id={item.id} key={item.id}>
                  {columns.map((column) => (
                    <Table.Cell key={column.key} className="whitespace-nowrap">
                      {renderCell(item, column.key)}
                    </Table.Cell>
                  ))}
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
        <Table.Footer className="flex items-center justify-between gap-3">
          {isLoading ? (
            <Spinner aria-label={t("loading")} size="sm" />
          ) : (
            <span className="text-sm text-muted">
              {t("page_count", { count: filteredItems.length })}
            </span>
          )}
          <div className="flex items-center gap-2">
            <Button
              aria-label="Previous page"
              isDisabled={page <= 1}
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={() => setPage((value) => value - 1)}
            >
              ‹
            </Button>
            <span className="min-w-12 text-center text-sm text-muted">
              {currentPage} / {pages}
            </span>
            <Button
              aria-label="Next page"
              isDisabled={page >= pages}
              isIconOnly
              size="sm"
              variant="ghost"
              onPress={() => setPage((value) => value + 1)}
            >
              ›
            </Button>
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
                  <p className="text-xs font-semibold text-primary-500">ID: {formData.id}</p>
                )}
              </Modal.Header>
              <Modal.Body className="flex flex-col gap-4">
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
                    <span className="text-sm font-medium">{t("image")}</span>
                    <div className="flex items-center gap-4">
                      <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-lg border border-default-200 bg-default-100">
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
                          <span className="flex h-full items-center justify-center text-xs text-muted">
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
                        <span className="text-xs text-muted">{t("image_hint")}</span>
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
    </div>
  );
}
