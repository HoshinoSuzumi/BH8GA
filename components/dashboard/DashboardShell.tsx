"use client";

import "./dashboard.scss";
import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from "react";
import { Avatar, Drawer, Separator, useOverlayState } from "@heroui/react";
import { Dropdown } from "@/components/Dropdown";
import { MotionConfig, motion } from "framer-motion";
import { useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/navigation";
import { handleSignOut } from "@/app/actions/auths";
import { Breads } from "@/components/Breads";
import { ThemeToggle } from "@/components/ThemeToggle";
import { Tooltip } from "@/components/Tooltip";
import { DashboardCommandPalette } from "@/components/dashboard/DashboardCommandPalette";
import {
  DASHBOARD_NAV_GROUPS,
  getActiveNavItem,
  isEditorRoute,
} from "@/components/dashboard/nav-config";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerBuildingBroadcastTower from "@/components/Icons/TablerBuildingBroadcastTower";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerLayoutSidebarLeftCollapse from "@/components/Icons/TablerLayoutSidebarLeftCollapse";
import TablerLayoutSidebarLeftExpand from "@/components/Icons/TablerLayoutSidebarLeftExpand";
import TablerLogout from "@/components/Icons/TablerLogout";
import TablerMenu2 from "@/components/Icons/TablerMenu2";
import TablerPlus from "@/components/Icons/TablerPlus";
import TablerReload from "@/components/Icons/TablerReload";
import TablerSearch from "@/components/Icons/TablerSearch";
import { useAuthSession } from "@/lib/use-auth-session";

export type DashboardUser = {
  name?: string | null;
  email?: string | null;
  image?: string | null;
};

const SIDEBAR_STORAGE_KEY = "bh8ga:dash-sidebar-collapsed";
const NAV_SPRING = { type: "spring", stiffness: 460, damping: 36, mass: 0.8 } as const;

export function DashboardShell({
  children,
  user,
}: {
  children: ReactNode;
  user?: DashboardUser | null;
}) {
  const t = useTranslations("dash.nav");
  const tMenu = useTranslations("menu");
  const pathname = usePathname();
  const router = useRouter();
  const drawer = useOverlayState();
  const { user: sessionUser, isSyncingProfile, openAccountProfile, syncProfile } = useAuthSession();
  const activeUser = sessionUser ?? user;

  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [isMac, setIsMac] = useState(false);
  const [commandOpen, setCommandOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const editorCanvas = isEditorRoute(pathname);
  const activeItem = getActiveNavItem(pathname);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
      if (saved === "1") setCollapsed(true);
    } catch {
      // Ignore storage failures in restricted browsing modes
    }
    setIsMac(/Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent));
    setHydrated(true);
  }, []);

  const closeDrawerRef = useRef(drawer.close);
  closeDrawerRef.current = drawer.close;

  // Close mobile drawer whenever route changes
  useEffect(() => {
    closeDrawerRef.current();
  }, [pathname]);

  // Close command palette if entering editor canvas mode
  useEffect(() => {
    if (editorCanvas) setCommandOpen(false);
  }, [editorCanvas]);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        // Ignore storage failures
      }
      return next;
    });
  };

  // Optional Mod+\ shortcut to toggle sidebar cleanly (never conflicts with typing/editor)
  useEffect(() => {
    if (editorCanvas) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === "\\") {
        event.preventDefault();
        toggleCollapsed();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [editorCanvas]);

  const onSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      const result = await handleSignOut();
      if (result?.redirectUrl) {
        window.location.assign(result.redirectUrl);
      } else {
        router.push("/");
        router.refresh();
      }
    } finally {
      setSigningOut(false);
    }
  };

  if (editorCanvas) {
    return (
      <MotionConfig reducedMotion="user">
        <div
          data-dashboard-shell
          data-editor-canvas
          className="min-h-screen bg-[var(--bh-bg)] font-sans text-[var(--bh-ink)]"
        >
          <div data-dashboard-content className="min-h-screen">
            {children}
          </div>
        </div>
      </MotionConfig>
    );
  }

  const displayName = activeUser?.name || activeUser?.email || tMenu("account");
  const displayEmail = activeUser?.email || activeUser?.name || "";
  const initials = displayName.slice(0, 2).toUpperCase();

  const breadcrumbs =
    activeItem && activeItem.href !== "/dashboard"
      ? [{ name: t("title"), href: "/dashboard" }, { name: t(`items.${activeItem.id}`) }]
      : [{ name: t("title") }];

  const sidebarWidth = collapsed ? "64px" : "236px";
  const shellStyle = { "--dash-sidebar-w": sidebarWidth } as CSSProperties;

  const renderNavLinks = (isRail: boolean, inDrawer = false) => (
    <nav aria-label={t("title")} className="space-y-4">
      {DASHBOARD_NAV_GROUPS.map((group, groupIndex) => (
        <div key={group.id} className="space-y-0.5">
          {!isRail ? (
            <p className="px-2.5 pt-1 pb-1 font-mono text-[10.5px] font-medium tracking-[0.06em] uppercase text-[var(--bh-muted)]">
              {t(`groups.${group.id}`)}
            </p>
          ) : (
            groupIndex > 0 && (
              <div aria-hidden="true" className="mx-auto my-2 h-px w-6 bg-[var(--bh-line)]" />
            )
          )}

          {group.items.map((item) => {
            const Icon = item.icon;
            const label = t(`items.${item.id}`);
            const isActive = activeItem?.id === item.id;

            return (
              <Tooltip key={item.id} content={label} placement="right" isDisabled={!isRail}>
                <Link
                  href={item.href}
                  prefetch
                  aria-current={isActive ? "page" : undefined}
                  aria-label={isRail ? label : undefined}
                  onClick={inDrawer ? drawer.close : undefined}
                  className={`group relative flex h-9 items-center rounded-lg text-[13.5px] transition-colors focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                    isRail ? "justify-center px-0" : "gap-2.5 px-2.5"
                  } ${
                    isActive
                      ? "font-medium text-[var(--bh-ink)]"
                      : "text-[var(--bh-item)] hover:bg-[var(--bh-signal-soft)]/50 hover:text-[var(--bh-item-hover)]"
                  }`}
                >
                  {isActive &&
                    (inDrawer ? (
                      <>
                        <span
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--bh-signal-soft)]"
                        />
                        <span
                          aria-hidden="true"
                          className="absolute top-1/2 left-0 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[var(--bh-ink)]"
                        />
                      </>
                    ) : (
                      <>
                        <motion.span
                          layoutId="dash-nav-active"
                          transition={NAV_SPRING}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-lg bg-[var(--bh-signal-soft)]"
                        />
                        <motion.span
                          layoutId="dash-nav-indicator"
                          transition={NAV_SPRING}
                          aria-hidden="true"
                          className="absolute top-1/2 left-0 h-4 w-[2px] -translate-y-1/2 rounded-full bg-[var(--bh-ink)]"
                        />
                      </>
                    ))}
                  <Icon
                    aria-hidden="true"
                    className={`relative z-10 size-[17px] shrink-0 transition-colors ${
                      isActive
                        ? "text-[var(--bh-ink)]"
                        : "text-[var(--bh-muted)] group-hover:text-[var(--bh-item-hover)]"
                    }`}
                  />
                  {!isRail && <span className="relative z-10 truncate">{label}</span>}
                </Link>
              </Tooltip>
            );
          })}
        </div>
      ))}
    </nav>
  );

  const renderAccountMenu = (isRail: boolean) => (
    <Dropdown>
      <Dropdown.Trigger
        aria-label={displayName}
        className={`flex w-full cursor-pointer items-center rounded-lg py-1.5 text-left transition-colors hover:bg-[var(--bh-signal-soft)]/60 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
          isRail ? "justify-center px-0" : "gap-2.5 px-2"
        }`}
      >
        <Avatar className="size-7 shrink-0 rounded-full border border-[var(--bh-line)]" size="sm">
          <Avatar.Image alt={displayName} src={activeUser?.image || undefined} />
          <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[11px] font-medium text-[var(--bh-ink)]">
            {initials}
          </Avatar.Fallback>
        </Avatar>
        {!isRail && (
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] leading-tight font-medium text-[var(--bh-ink)]">
              {displayName}
            </p>
            {displayEmail && displayEmail !== displayName && (
              <p className="truncate text-[11px] leading-tight text-[var(--bh-muted)]">
                {displayEmail}
              </p>
            )}
          </div>
        )}
      </Dropdown.Trigger>
      <Dropdown.Popover placement="top start" className="min-w-[224px] font-sans">
        <div className="border-b border-[var(--bh-line)] px-3 py-2.5">
          <p className="truncate text-[13px] leading-snug font-medium text-[var(--bh-ink)]">
            {displayName}
          </p>
          {displayEmail && (
            <p className="truncate text-[11.5px] leading-snug text-[var(--bh-muted)]">
              {displayEmail}
            </p>
          )}
        </div>
        <Dropdown.Menu aria-label={tMenu("account")}>
          <Dropdown.Section>
            <Dropdown.Item
              id="edit-profile"
              textValue={tMenu("edit_profile")}
              onAction={openAccountProfile}
            >
              <TablerEdit aria-hidden="true" className="size-[15px] shrink-0" />
              <span className="flex-1">{tMenu("edit_profile")}</span>
              <TablerArrowUpRight aria-hidden="true" className="size-[13px] shrink-0 opacity-60" />
            </Dropdown.Item>
            <Dropdown.Item
              id="sync-profile"
              textValue={tMenu("sync_profile")}
              isDisabled={isSyncingProfile}
              onAction={() => void syncProfile()}
            >
              <TablerReload
                aria-hidden="true"
                className={`size-[15px] shrink-0 ${isSyncingProfile ? "animate-spin" : ""}`}
              />
              <span>{isSyncingProfile ? tMenu("syncing_profile") : tMenu("sync_profile")}</span>
            </Dropdown.Item>
          </Dropdown.Section>
          <Separator />
          <Dropdown.Item
            id="sign-out"
            textValue={tMenu("sign_out")}
            variant="danger"
            isDisabled={signingOut}
            onAction={() => void onSignOut()}
          >
            <TablerLogout className="size-[15px] shrink-0" />
            <span>{tMenu("sign_out")}</span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );

  return (
    <MotionConfig reducedMotion="user">
      <div
        data-dashboard-shell
        style={shellStyle}
        className="min-h-screen bg-[var(--bh-bg)] font-sans text-[var(--bh-ink)]"
      >
        {/* Collapsible Desktop Sidebar */}
        <aside
          style={{ width: "var(--dash-sidebar-w)" }}
          className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-[var(--bh-line)] bg-[var(--bh-surface)] md:flex ${
            hydrated ? "transition-[width] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]" : ""
          }`}
        >
          {/* Sidebar Brand Header — flush h-14 with sticky topbar */}
          <div
            className={`flex h-14 shrink-0 items-center border-b border-[var(--bh-line)] ${
              collapsed ? "justify-center px-2" : "justify-between gap-2 px-3.5"
            }`}
          >
            {!collapsed && (
              <Link
                href="/dashboard"
                prefetch
                className="group flex min-w-0 items-center gap-2 rounded-sm focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                <span className="truncate text-[15px] leading-none font-semibold tracking-[-0.02em] text-[var(--bh-ink)] transition-opacity group-hover:opacity-75">
                  Timothy Yin
                </span>
                <span className="shrink-0 rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-medium tracking-[0.08em] uppercase text-[var(--bh-muted)]">
                  {t("studio")}
                </span>
              </Link>
            )}

            <Tooltip
              content={collapsed ? t("expand_sidebar") : t("collapse_sidebar")}
              placement="right"
            >
              <button
                type="button"
                onClick={toggleCollapsed}
                aria-label={collapsed ? t("expand_sidebar") : t("collapse_sidebar")}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
              >
                {collapsed ? (
                  <TablerLayoutSidebarLeftExpand aria-hidden="true" className="size-[17px]" />
                ) : (
                  <TablerLayoutSidebarLeftCollapse aria-hidden="true" className="size-[17px]" />
                )}
              </button>
            </Tooltip>
          </div>

          {/* Primary Navigation */}
          <div data-lenis-prevent="" className="dash-scroll flex-1 overflow-y-auto px-2.5 py-4">
            {renderNavLinks(collapsed, false)}
          </div>

          {/* Sidebar Footer: Back to Site + Account */}
          <div className="shrink-0 space-y-1.5 border-t border-[var(--bh-line)] p-2.5">
            <Tooltip content={t("items.home")} placement="right" isDisabled={!collapsed}>
              <Link
                href="/"
                prefetch
                aria-label={collapsed ? t("items.home") : undefined}
                className={`group flex h-9 items-center rounded-lg text-[13px] text-[var(--bh-item)] transition-colors hover:bg-[var(--bh-signal-soft)]/60 hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                  collapsed ? "justify-center px-0" : "justify-between gap-2 px-2.5"
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <TablerBuildingBroadcastTower
                    aria-hidden="true"
                    className="size-[16px] shrink-0 text-[var(--bh-muted)] transition-colors group-hover:text-[var(--bh-item-hover)]"
                  />
                  {!collapsed && <span className="truncate">{t("items.home")}</span>}
                </span>
                {!collapsed && (
                  <TablerArrowUpRight
                    aria-hidden="true"
                    className="size-[13px] shrink-0 text-[var(--bh-muted)] transition-transform duration-150 group-hover:translate-x-[1.5px] group-hover:-translate-y-[1.5px] group-hover:text-[var(--bh-item-hover)]"
                  />
                )}
              </Link>
            </Tooltip>

            {renderAccountMenu(collapsed)}
          </div>
        </aside>

        {/* Main Workspace Column */}
        <div
          className={`flex min-h-screen flex-col md:pl-[var(--dash-sidebar-w)] ${
            hydrated
              ? "transition-[padding-left] duration-[240ms] ease-[cubic-bezier(0.22,1,0.36,1)]"
              : ""
          }`}
        >
          {/* Sticky Editorial Top Bar */}
          <header className="dash-topbar sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[var(--bh-line)] px-4 sm:px-6 md:px-8">
            <div className="flex min-w-0 items-center gap-2.5">
              <button
                type="button"
                onClick={drawer.open}
                aria-label={t("menu")}
                className="inline-flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] md:hidden"
              >
                <TablerMenu2 aria-hidden="true" className="size-[18px]" />
              </button>
              <Breads breadcrumbs={breadcrumbs} />
            </div>

            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              <Tooltip content={t("open_command")} placement="bottom">
                <button
                  type="button"
                  onClick={() => setCommandOpen(true)}
                  aria-label={t("open_command")}
                  className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] px-2 text-xs text-[var(--bh-muted)] transition-colors hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-item-hover)] focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] sm:px-2.5"
                >
                  <TablerSearch aria-hidden="true" className="size-[14px] shrink-0" />
                  <span className="hidden sm:inline">{t("search_shortcut")}</span>
                  <kbd className="hidden rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1 py-0.5 font-mono text-[10px] leading-none text-[var(--bh-muted)] sm:inline-block">
                    {isMac ? "⌘K" : "Ctrl K"}
                  </kbd>
                </button>
              </Tooltip>

              <Tooltip content={t("new_post")} placement="bottom" hideAbove="sm">
                <Link
                  href="/dashboard/posts/new"
                  prefetch
                  aria-label={t("new_post")}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--bh-signal)] px-2.5 text-xs font-medium text-[var(--bh-bg)] transition-opacity hover:opacity-88 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)]"
                >
                  <TablerPlus aria-hidden="true" className="size-[14px] shrink-0" />
                  <span className="hidden sm:inline">{t("new_post")}</span>
                </Link>
              </Tooltip>

              <div className="ml-0.5 flex items-center">
                <ThemeToggle />
              </div>
            </div>
          </header>

          {/* Main Page Content (preserves data-dashboard-content for RouteContent transitions) */}
          <main
            data-dashboard-content
            className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8"
          >
            {children}
          </main>
        </div>

        {/* Mobile Navigation Drawer */}
        <Drawer state={drawer}>
          <Drawer.Backdrop>
            <Drawer.Content placement="left">
              <Drawer.Dialog className="w-[280px] max-w-[85vw] border-r border-[var(--bh-line)] bg-[var(--bh-surface)] p-5 font-sans text-[var(--bh-ink)] sm:w-[280px]">
                <Drawer.CloseTrigger />
                <Drawer.Header className="border-b border-[var(--bh-line)] pb-3.5">
                  <Drawer.Heading className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.02em] text-[var(--bh-ink)]">
                    <span>Timothy Yin</span>
                    <span className="rounded border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-medium tracking-[0.08em] uppercase text-[var(--bh-muted)]">
                      {t("studio")}
                    </span>
                  </Drawer.Heading>
                </Drawer.Header>
                <Drawer.Body data-lenis-prevent="" className="dash-scroll py-4">
                  {renderNavLinks(false, true)}
                </Drawer.Body>
                <Drawer.Footer className="flex-col items-stretch gap-2 border-t border-[var(--bh-line)] pt-3">
                  <Link
                    href="/"
                    prefetch
                    onClick={drawer.close}
                    className="group flex h-9 items-center justify-between rounded-lg px-2.5 text-[13px] text-[var(--bh-item)] transition-colors hover:bg-[var(--bh-signal-soft)]/60 hover:text-[var(--bh-item-hover)]"
                  >
                    <span className="flex items-center gap-2.5">
                      <TablerBuildingBroadcastTower
                        aria-hidden="true"
                        className="size-[16px] text-[var(--bh-muted)]"
                      />
                      <span>{t("items.home")}</span>
                    </span>
                    <TablerArrowUpRight
                      aria-hidden="true"
                      className="size-[13px] text-[var(--bh-muted)]"
                    />
                  </Link>
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/50 px-2.5 py-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Avatar className="size-7 shrink-0 rounded-full" size="sm">
                        <Avatar.Image alt={displayName} src={activeUser?.image || undefined} />
                        <Avatar.Fallback className="bg-[var(--bh-surface)] text-[11px] font-medium text-[var(--bh-ink)]">
                          {initials}
                        </Avatar.Fallback>
                      </Avatar>
                      <div className="min-w-0">
                        <p className="truncate text-xs font-medium text-[var(--bh-ink)]">
                          {displayName}
                        </p>
                        {displayEmail && displayEmail !== displayName && (
                          <p className="truncate text-[11px] text-[var(--bh-muted)]">
                            {displayEmail}
                          </p>
                        )}
                      </div>
                    </div>
                    <Tooltip content={tMenu("sign_out")}>
                      <button
                        type="button"
                        disabled={signingOut}
                        onClick={() => void onSignOut()}
                        aria-label={tMenu("sign_out")}
                        className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-[var(--bh-muted)] transition-colors hover:bg-[var(--bh-signal-soft)] hover:text-danger"
                      >
                        <TablerLogout aria-hidden="true" className="size-[15px]" />
                      </button>
                    </Tooltip>
                  </div>
                </Drawer.Footer>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>

        {/* Global Quick Command Palette (⌘K / Ctrl+K) */}
        <DashboardCommandPalette
          isOpen={commandOpen}
          disabled={editorCanvas}
          onOpenChange={setCommandOpen}
        />
      </div>
    </MotionConfig>
  );
}

export default DashboardShell;
