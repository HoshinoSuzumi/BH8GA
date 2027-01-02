"use client";

import {
  type ComponentType,
  type SVGProps,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useTheme } from "next-themes";
import { useTranslations } from "next-intl";
import { usePathname, useRouter } from "@/navigation";
import { DASHBOARD_NAV_ITEMS, getActiveNavItem } from "@/components/dashboard/nav-config";
import TablerSearch from "@/components/Icons/TablerSearch";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerSunMoon from "@/components/Icons/TablerSunMoon";
import TablerBuildingBroadcastTower from "@/components/Icons/TablerBuildingBroadcastTower";
import TablerArticle from "@/components/Icons/TablerArticle";
import TablerBoxSeam from "@/components/Icons/TablerBoxSeam";
import TablerCards from "@/components/Icons/TablerCards";
import TablerClock from "@/components/Icons/TablerClock";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";

type CommandGroupKey = "quick" | "dashboard" | "site";

type CommandItem = {
  id: string;
  group: CommandGroupKey;
  label: string;
  hint?: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  keywords: readonly string[];
  current?: boolean;
  externalStyle?: boolean;
  perform: () => void;
};

type DashboardCommandPaletteProps = {
  isOpen: boolean;
  disabled?: boolean;
  onOpenChange: (open: boolean) => void;
};

const GROUP_ORDER: readonly CommandGroupKey[] = ["quick", "dashboard", "site"];

export function DashboardCommandPalette({
  isOpen,
  disabled = false,
  onOpenChange,
}: DashboardCommandPaletteProps) {
  const tNav = useTranslations("dash.nav");
  const tCmd = useTranslations("dash.command");
  const router = useRouter();
  const pathname = usePathname();
  const { setTheme } = useTheme();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const activeNav = getActiveNavItem(pathname);

  const close = useCallback(() => {
    onOpenChange(false);
  }, [onOpenChange]);

  const toggleTheme = useCallback(() => {
    const root = document.documentElement;
    const nextIsDark = !root.classList.contains("dark");
    const nextTheme = nextIsDark ? "dark" : "light";
    root.classList.toggle("dark", nextIsDark);
    root.classList.toggle("light", !nextIsDark);
    root.style.colorScheme = nextTheme;
    window.dispatchEvent(new CustomEvent("bh:theme-change", { detail: nextTheme }));
    setTheme(nextTheme);
  }, [setTheme]);

  const allItems = useMemo<CommandItem[]>(() => {
    const quick: CommandItem[] = [
      {
        id: "action:new-post",
        group: "quick",
        label: tCmd("actions.new_post"),
        hint: "/dashboard/posts/new",
        icon: TablerPlus,
        keywords: ["new", "post", "write", "compose", "create", "新建", "写文章", "发布"],
        perform: () => {
          close();
          router.push("/dashboard/posts/new");
        },
      },
      {
        id: "action:toggle-theme",
        group: "quick",
        label: tCmd("actions.toggle_theme"),
        icon: TablerSunMoon,
        keywords: ["theme", "dark", "light", "mode", "color", "主题", "深色", "浅色", "暗黑"],
        perform: () => {
          close();
          toggleTheme();
        },
      },
    ];

    const dashboard: CommandItem[] = DASHBOARD_NAV_ITEMS.map((item) => ({
      id: `dash:${item.id}`,
      group: "dashboard",
      label: tNav(`items.${item.id}`),
      hint: item.href,
      icon: item.icon,
      keywords: [...item.keywords, item.href],
      current: activeNav?.id === item.id,
      perform: () => {
        close();
        router.push(item.href);
      },
    }));

    const site: CommandItem[] = [
      {
        id: "site:home",
        group: "site",
        label: tCmd("actions.site_home"),
        hint: "/",
        icon: TablerBuildingBroadcastTower,
        keywords: ["home", "site", "public", "frontend", "首页", "前台", "返回"],
        externalStyle: true,
        perform: () => {
          close();
          router.push("/");
        },
      },
      {
        id: "site:posts",
        group: "site",
        label: tCmd("actions.site_posts"),
        hint: "/posts",
        icon: TablerArticle,
        keywords: ["blog", "posts", "public", "博客", "前台文章"],
        externalStyle: true,
        perform: () => {
          close();
          router.push("/posts");
        },
      },
      {
        id: "site:now",
        group: "site",
        label: tCmd("actions.site_now"),
        hint: "/now",
        icon: TablerClock,
        keywords: ["now", "status", "timeline", "public", "近况", "动态"],
        externalStyle: true,
        perform: () => {
          close();
          router.push("/now");
        },
      },
      {
        id: "site:projects",
        group: "site",
        label: tCmd("actions.site_projects"),
        hint: "/projects",
        icon: TablerBoxSeam,
        keywords: ["projects", "portfolio", "public", "项目", "作品"],
        externalStyle: true,
        perform: () => {
          close();
          router.push("/projects");
        },
      },
      {
        id: "site:gallery",
        group: "site",
        label: tCmd("actions.site_gallery"),
        hint: "/gallery",
        icon: TablerCards,
        keywords: ["qsl", "gallery", "cards", "public", "展柜", "卡片"],
        externalStyle: true,
        perform: () => {
          close();
          router.push("/gallery");
        },
      },
    ];

    return [...quick, ...dashboard, ...site];
  }, [activeNav?.id, close, router, tCmd, tNav, toggleTheme]);

  const filteredItems = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase();
    if (!normalized) return allItems;
    const tokens = normalized.split(/\s+/).filter(Boolean);
    return allItems.filter((item) => {
      const haystack =
        `${item.label} ${item.hint ?? ""} ${item.keywords.join(" ")}`.toLocaleLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }, [allItems, query]);

  const grouped = useMemo(() => {
    const result: { group: CommandGroupKey; items: { item: CommandItem; flatIndex: number }[] }[] =
      [];
    let cursor = 0;
    for (const group of GROUP_ORDER) {
      const matches = filteredItems.filter((item) => item.group === group);
      if (matches.length === 0) continue;
      result.push({
        group,
        items: matches.map((item) => ({ item, flatIndex: cursor++ })),
      });
    }
    return result;
  }, [filteredItems]);

  const clampedIndex =
    filteredItems.length === 0 ? 0 : Math.min(activeIndex, filteredItems.length - 1);

  // Global Cmd/Ctrl+K binding (explicitly disabled on editor routes and inside rich/code editors so Mod+K stays Insert Link)
  useEffect(() => {
    if (disabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        const target = event.target instanceof Element ? event.target : document.activeElement;
        if (target?.closest(".ProseMirror, .cm-editor")) {
          return;
        }
        event.preventDefault();
        onOpenChange(!isOpen);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [disabled, isOpen, onOpenChange]);

  // Reset search & focus input on open
  useEffect(() => {
    if (!isOpen) return;
    setQuery("");
    setActiveIndex(0);
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [isOpen]);

  // Keep active row visible when navigating with arrow keys
  useEffect(() => {
    if (!isOpen) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-cmd-index="${clampedIndex}"]`);
    el?.scrollIntoView({ block: "nearest" });
  }, [clampedIndex, isOpen]);

  const handlePaletteKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (filteredItems.length === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filteredItems.length) % filteredItems.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      filteredItems[clampedIndex]?.perform();
    }
  };

  if (disabled) return null;

  return (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh] sm:pt-[15vh]"
          role="dialog"
          aria-modal="true"
          aria-label={tNav("open_command")}
          onKeyDown={handlePaletteKeyDown}
        >
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="fixed inset-0 bg-black/30 backdrop-blur-[2px] dark:bg-black/55"
            onClick={close}
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: -8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.98, y: -6 }}
            transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
            className="relative z-10 w-full max-w-[540px] overflow-hidden rounded-xl border border-[var(--bh-line)] bg-[var(--bh-surface)] shadow-[0_20px_60px_-15px_rgba(0,0,0,0.22)] dark:shadow-[0_24px_70px_-15px_rgba(0,0,0,0.68)]"
          >
            <div className="flex items-center gap-2.5 border-b border-[var(--bh-line)] px-3.5 py-3">
              <TablerSearch
                aria-hidden="true"
                className="size-[17px] shrink-0 text-[var(--bh-muted)]"
              />
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                placeholder={tCmd("placeholder")}
                aria-label={tCmd("placeholder")}
                className="w-full bg-transparent text-[14px] text-[var(--bh-ink)] placeholder:text-[var(--bh-muted)] focus:outline-none"
              />
              <kbd className="hidden shrink-0 rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--bh-muted)] sm:inline-block">
                ESC
              </kbd>
            </div>

            <div
              ref={listRef}
              data-lenis-prevent=""
              className="dash-scroll max-h-[340px] overflow-y-auto p-2"
            >
              {grouped.length === 0 ? (
                <p className="py-10 text-center text-[13px] text-[var(--bh-muted)]">
                  {tCmd("empty")}
                </p>
              ) : (
                <div className="space-y-3">
                  {grouped.map(({ group, items }) => (
                    <div key={group}>
                      <p className="px-2.5 pt-1 pb-1.5 font-mono text-[10.5px] font-medium tracking-[0.05em] uppercase text-[var(--bh-muted)]">
                        {tCmd(`groups.${group}`)}
                      </p>
                      <div className="space-y-0.5">
                        {items.map(({ item, flatIndex }) => {
                          const Icon = item.icon;
                          const isSelected = flatIndex === clampedIndex;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              data-cmd-index={flatIndex}
                              onMouseEnter={() => setActiveIndex(flatIndex)}
                              onClick={item.perform}
                              className={`flex w-full cursor-pointer items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-[13.5px] transition-colors ${
                                isSelected
                                  ? "bg-[var(--bh-signal-soft)] text-[var(--bh-ink)]"
                                  : "text-[var(--bh-item)] hover:text-[var(--bh-ink)]"
                              }`}
                            >
                              <span className="flex min-w-0 items-center gap-2.5">
                                <Icon
                                  aria-hidden="true"
                                  className={`size-[16px] shrink-0 ${
                                    isSelected ? "text-[var(--bh-ink)]" : "text-[var(--bh-muted)]"
                                  }`}
                                />
                                <span className="truncate font-medium">{item.label}</span>
                              </span>
                              <span className="flex shrink-0 items-center gap-2">
                                {item.current && (
                                  <span className="rounded border border-[var(--bh-line)] bg-[var(--bh-bg)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--bh-muted)]">
                                    {tCmd("current")}
                                  </span>
                                )}
                                {item.hint && !item.current && (
                                  <span className="hidden font-mono text-[11px] text-[var(--bh-muted)] sm:inline">
                                    {item.hint}
                                  </span>
                                )}
                                {item.externalStyle && (
                                  <TablerArrowUpRight
                                    aria-hidden="true"
                                    className="size-[13px] text-[var(--bh-muted)]"
                                  />
                                )}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex items-center justify-between border-t border-[var(--bh-line)] bg-[var(--bh-subtle)]/55 px-3.5 py-2 text-[11px] text-[var(--bh-muted)]">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                    ↑↓
                  </kbd>
                  <span>{tCmd("hint_navigate")}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <kbd className="rounded border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                    ↵
                  </kbd>
                  <span>{tCmd("hint_open")}</span>
                </span>
              </div>
              <span className="inline-flex items-center gap-1">
                <kbd className="rounded border border-[var(--bh-line)] bg-[var(--bh-surface)] px-1 py-0.5 font-mono text-[10px]">
                  ESC
                </kbd>
                <span>{tCmd("hint_close")}</span>
              </span>
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
