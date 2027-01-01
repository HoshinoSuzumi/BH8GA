import { isNowStatusIcon, type BuiltinNowStatusIcon, type NowStatusIcon } from "@/lib/now-icons";

export const NOW_STATUS_PRESETS = [
  "building",
  "working",
  "traveling",
  "recharging",
  "on_air",
  "learning",
  "gaming",
  "coffee",
  "photography",
  "night_coding",
  "vacation",
  "custom",
] as const;

export type NowStatusPreset = (typeof NOW_STATUS_PRESETS)[number];

export interface NowStatusPresetOption {
  id: NowStatusPreset;
  icon: BuiltinNowStatusIcon;
  label: { zh: string; en: string };
}

export const NOW_STATUS_PRESET_OPTIONS: readonly NowStatusPresetOption[] = [
  { id: "building", icon: "code", label: { zh: "专注开发中", en: "Building" } },
  { id: "working", icon: "briefcase", label: { zh: "日常工作", en: "Working" } },
  { id: "traveling", icon: "plane", label: { zh: "旅途中", en: "Traveling" } },
  { id: "recharging", icon: "battery", label: { zh: "放空充电", en: "Recharging" } },
  { id: "on_air", icon: "antenna", label: { zh: "空中守听", en: "On the Air" } },
  { id: "learning", icon: "book", label: { zh: "潜心学习", en: "Learning" } },
  { id: "gaming", icon: "gamepad", label: { zh: "沉迷游戏", en: "Gaming" } },
  { id: "coffee", icon: "coffee", label: { zh: "咖啡续命", en: "Coffee Break" } },
  { id: "photography", icon: "camera", label: { zh: "扫街摄影", en: "Out Shooting" } },
  { id: "night_coding", icon: "moon", label: { zh: "深夜写码", en: "Late-Night Coding" } },
  { id: "vacation", icon: "sun", label: { zh: "休假中", en: "On Vacation" } },
  { id: "custom", icon: "circle-dot", label: { zh: "在线", en: "Online" } },
] as const;

const PRESET_DEFAULT_ICON: Record<NowStatusPreset, BuiltinNowStatusIcon> = Object.fromEntries(
  NOW_STATUS_PRESET_OPTIONS.map((item) => [item.id, item.icon]),
) as Record<NowStatusPreset, BuiltinNowStatusIcon>;

export function getDefaultIconForPreset(preset: NowStatusPreset): BuiltinNowStatusIcon {
  return PRESET_DEFAULT_ICON[preset] ?? "circle-dot";
}

export const NOW_ENTRY_MAX_LENGTH = 5000;
export const NOW_META_FIELD_MAX_LENGTH = 600;
export const NOW_TAG_MAX_LENGTH = 32;
export const NOW_LOCATION_MAX_LENGTH = 64;

export interface LocalizedNowText {
  zh: string;
  en: string;
}

export interface NowMetadataConfig {
  statusPreset: NowStatusPreset;
  statusIcon: NowStatusIcon;
  statusText: LocalizedNowText;
  location: LocalizedNowText;
  focus: LocalizedNowText;
  reading: LocalizedNowText;
  playing: LocalizedNowText;
  listening: LocalizedNowText;
  updatedAt: string | null;
}

export interface NowEntryDTO {
  id: string;
  content: string;
  html?: string;
  tag: string;
  location: string;
  hidden: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface AdminNowData {
  metadata: NowMetadataConfig;
  entries: NowEntryDTO[];
}

export const DEFAULT_NOW_METADATA: NowMetadataConfig = {
  statusPreset: "building",
  statusIcon: "code",
  statusText: { zh: "", en: "" },
  location: { zh: "重庆 · OL39", en: "Chongqing · OL39" },
  focus: { zh: "", en: "" },
  reading: { zh: "", en: "" },
  playing: { zh: "", en: "" },
  listening: { zh: "", en: "" },
  updatedAt: null,
};

function sanitizeShortText(value: unknown, maxLength: number): string {
  if (typeof value !== "string") return "";
  return value.replaceAll("\u0000", "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

function sanitizeLocalized(raw: unknown, fallback: LocalizedNowText): LocalizedNowText {
  if (!raw || typeof raw !== "object") {
    return { ...fallback };
  }
  const record = raw as Record<string, unknown>;
  return {
    zh:
      typeof record.zh === "string"
        ? sanitizeShortText(record.zh, NOW_META_FIELD_MAX_LENGTH)
        : fallback.zh,
    en:
      typeof record.en === "string"
        ? sanitizeShortText(record.en, NOW_META_FIELD_MAX_LENGTH)
        : fallback.en,
  };
}

export function isNowStatusPreset(value: unknown): value is NowStatusPreset {
  return typeof value === "string" && (NOW_STATUS_PRESETS as readonly string[]).includes(value);
}

export function sanitizeNowMetadata(raw: unknown): NowMetadataConfig {
  if (!raw || typeof raw !== "object") {
    return {
      ...DEFAULT_NOW_METADATA,
      statusText: { ...DEFAULT_NOW_METADATA.statusText },
      location: { ...DEFAULT_NOW_METADATA.location },
      focus: { ...DEFAULT_NOW_METADATA.focus },
      reading: { ...DEFAULT_NOW_METADATA.reading },
      playing: { ...DEFAULT_NOW_METADATA.playing },
      listening: { ...DEFAULT_NOW_METADATA.listening },
    };
  }

  const record = raw as Record<string, unknown>;
  const updatedAt =
    typeof record.updatedAt === "string" && !Number.isNaN(Date.parse(record.updatedAt))
      ? new Date(record.updatedAt).toISOString()
      : null;

  const statusPreset = isNowStatusPreset(record.statusPreset)
    ? record.statusPreset
    : DEFAULT_NOW_METADATA.statusPreset;

  const statusIcon: NowStatusIcon = isNowStatusIcon(record.statusIcon)
    ? record.statusIcon
    : getDefaultIconForPreset(statusPreset);

  return {
    statusPreset,
    statusIcon,
    statusText: sanitizeLocalized(record.statusText, DEFAULT_NOW_METADATA.statusText),
    location: sanitizeLocalized(record.location, DEFAULT_NOW_METADATA.location),
    focus: sanitizeLocalized(record.focus, DEFAULT_NOW_METADATA.focus),
    reading: sanitizeLocalized(record.reading, DEFAULT_NOW_METADATA.reading),
    playing: sanitizeLocalized(record.playing, DEFAULT_NOW_METADATA.playing),
    listening: sanitizeLocalized(record.listening, DEFAULT_NOW_METADATA.listening),
    updatedAt,
  };
}

export function pickNowLocalized(field: LocalizedNowText, locale: string): string {
  const primary = locale === "zh" ? field.zh : field.en;
  const secondary = locale === "zh" ? field.en : field.zh;
  return primary.trim() || secondary.trim();
}

export function normalizeNowEntryContent(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.replaceAll("\u0000", "").replace(/\r\n?/g, "\n").trim();
}

export function normalizeNowTag(raw: unknown): string {
  return sanitizeShortText(raw, NOW_TAG_MAX_LENGTH);
}

export function normalizeNowLocation(raw: unknown): string {
  return sanitizeShortText(raw, NOW_LOCATION_MAX_LENGTH);
}
