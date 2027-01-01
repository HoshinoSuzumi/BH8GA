"use client";

import "./auth-components.scss";
import { useState } from "react";
import { Avatar, Separator } from "@heroui/react";
import { Dropdown } from "@/components/Dropdown";
import { useTranslations } from "next-intl";
import { useRouter } from "@/navigation";
import { useAuthSession } from "@/lib/use-auth-session";
import TablerArrowUpRight from "@/components/Icons/TablerArrowUpRight";
import TablerEdit from "@/components/Icons/TablerEdit";
import TablerLayoutDashboard from "@/components/Icons/TablerLayoutDashboard";
import TablerLogout from "@/components/Icons/TablerLogout";
import TablerMailFast from "@/components/Icons/TablerMailFast";
import TablerReload from "@/components/Icons/TablerReload";
import TablerUser from "@/components/Icons/TablerUser";
import UniiemId from "@/components/Icons/UniiemId";

function isNextRedirectError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest?: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}

export function getAvatarInitials(name: string): string {
  const cleaned = name.trim();
  if (!cleaned) return "?";
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0] ?? ""}${parts[1][0] ?? ""}`.toUpperCase();
  }
  const firstChar = cleaned[0] ?? "?";
  // Single character looks cleaner for CJK display names inside small circular avatars
  if (/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(firstChar)) {
    return firstChar;
  }
  return cleaned.slice(0, 2).toUpperCase();
}

export type UniiemSignInButtonProps = {
  redirectTo?: string;
  label?: string;
  fullWidth?: boolean;
  size?: "sm" | "md";
  className?: string;
  onBeforeSignIn?: () => void;
};

export function UniiemSignInButton({
  redirectTo,
  label,
  fullWidth = false,
  size = "md",
  className = "",
  onBeforeSignIn,
}: UniiemSignInButtonProps) {
  const t = useTranslations("menu");
  const { signInWithUniiem } = useAuthSession();
  const [pending, setPending] = useState(false);

  const handlePress = async () => {
    if (pending) return;
    setPending(true);
    onBeforeSignIn?.();
    try {
      await signInWithUniiem(redirectTo);
    } catch (error) {
      if (isNextRedirectError(error)) return;
      setPending(false);
    }
  };

  const sizeClass = size === "sm" ? "h-8 px-3 text-[12.5px]" : "h-9.5 px-3.5 text-[13.5px]";

  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => void handlePress()}
      className={`uniiem-signin-btn ${sizeClass} ${fullWidth ? "w-full" : ""} ${className}`.trim()}
    >
      <UniiemId aria-hidden="true" className="size-4 shrink-0" />
      <span>{label ?? t("sign_in_with_uniiem")}</span>
    </button>
  );
}

export function AccountMenu() {
  const t = useTranslations("menu");
  const router = useRouter();
  const {
    user,
    isAdmin,
    isLoading,
    isSyncingProfile,
    signInWithUniiem,
    openAccountProfile,
    syncProfile,
    signOut,
  } = useAuthSession();
  const [signingIn, setSigningIn] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  if (isLoading) {
    return <span aria-hidden="true" className="action-bar__icon-placeholder" />;
  }

  if (!user) {
    return (
      <Dropdown>
        <Dropdown.Trigger aria-label={t("sign_in")} className="action-bar__icon-btn">
          <TablerUser aria-hidden="true" className="size-[16px]" />
        </Dropdown.Trigger>
        <Dropdown.Popover placement="bottom end" className="min-w-[224px] font-sans">
          <div className="border-b border-[var(--bh-line)] px-3 py-2 text-[11.5px] leading-snug text-[var(--bh-muted)]">
            {t("sign_in_hint")}
          </div>
          <Dropdown.Menu aria-label={t("sign_in")}>
            <Dropdown.Item
              id="uniiem"
              textValue={t("sign_in_with_uniiem")}
              isDisabled={signingIn}
              onAction={() => {
                if (signingIn) return;
                setSigningIn(true);
                void signInWithUniiem().catch((error: unknown) => {
                  if (isNextRedirectError(error)) return;
                  setSigningIn(false);
                });
              }}
            >
              <UniiemId aria-hidden="true" className="size-4 shrink-0" />
              <span>{t("sign_in_with_uniiem")}</span>
            </Dropdown.Item>
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    );
  }

  const displayName = user.name || user.email || t("account");
  const displayEmail = user.email && user.email !== displayName ? user.email : null;
  const initials = getAvatarInitials(displayName);

  const handleLogout = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await signOut();
    } finally {
      setSigningOut(false);
    }
  };

  return (
    <Dropdown>
      <Dropdown.Trigger aria-label={displayName} className="action-bar__avatar-btn">
        <Avatar
          className="size-[22px] rounded-full border border-[var(--bh-line-strong)] transition-colors"
          size="sm"
        >
          <Avatar.Image alt={displayName} src={user.image || undefined} />
          <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[10px] font-medium text-[var(--bh-ink)]">
            {initials}
          </Avatar.Fallback>
        </Avatar>
      </Dropdown.Trigger>
      <Dropdown.Popover placement="bottom end" className="min-w-[232px] font-sans">
        <div className="flex items-center gap-2.5 border-b border-[var(--bh-line)] px-3 py-2.5">
          <Avatar className="size-7 shrink-0 rounded-full border border-[var(--bh-line)]" size="sm">
            <Avatar.Image alt={displayName} src={user.image || undefined} />
            <Avatar.Fallback className="bg-[var(--bh-subtle)] text-[11px] font-medium text-[var(--bh-ink)]">
              {initials}
            </Avatar.Fallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <p className="truncate text-[13px] leading-snug font-medium text-[var(--bh-ink)]">
                {displayName}
              </p>
              {isAdmin && (
                <span className="inline-flex h-[17px] shrink-0 items-center justify-center rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)] px-1.5 font-sans text-[10px] leading-none font-medium text-[var(--bh-ink-2)] select-none">
                  {t("admin_badge")}
                </span>
              )}
            </div>
            {displayEmail && (
              <p className="truncate text-[11.5px] leading-snug text-[var(--bh-muted)]">
                {displayEmail}
              </p>
            )}
          </div>
        </div>

        <Dropdown.Menu aria-label={t("account")}>
          {isAdmin ? (
            <Dropdown.Section>
              <Dropdown.Item
                id="dashboard"
                textValue={t("dashboard")}
                onAction={() => router.push("/dashboard")}
              >
                <TablerLayoutDashboard aria-hidden="true" className="size-[15px] shrink-0" />
                <span>{t("dashboard")}</span>
              </Dropdown.Item>
              <Dropdown.Item
                id="send-card"
                textValue={t("send-card")}
                onAction={() => router.push("/dashboard/send-card")}
              >
                <TablerMailFast aria-hidden="true" className="size-[15px] shrink-0" />
                <span>{t("send-card")}</span>
              </Dropdown.Item>
            </Dropdown.Section>
          ) : null}

          {isAdmin ? <Separator /> : null}
          <Dropdown.Section>
            <Dropdown.Item
              id="edit-profile"
              textValue={t("edit_profile")}
              onAction={openAccountProfile}
            >
              <TablerEdit aria-hidden="true" className="size-[15px] shrink-0" />
              <span className="flex-1">{t("edit_profile")}</span>
              <TablerArrowUpRight aria-hidden="true" className="size-[13px] shrink-0 opacity-60" />
            </Dropdown.Item>
            <Dropdown.Item
              id="sync-profile"
              textValue={t("sync_profile")}
              isDisabled={isSyncingProfile}
              onAction={() => void syncProfile()}
            >
              <TablerReload
                aria-hidden="true"
                className={`size-[15px] shrink-0 ${isSyncingProfile ? "animate-spin" : ""}`}
              />
              <span>{isSyncingProfile ? t("syncing_profile") : t("sync_profile")}</span>
            </Dropdown.Item>
          </Dropdown.Section>

          <Separator />
          <Dropdown.Item
            id="logout"
            textValue={t("sign_out")}
            variant="danger"
            isDisabled={signingOut}
            onAction={() => void handleLogout()}
          >
            <TablerLogout aria-hidden="true" className="size-[15px] shrink-0" />
            <span>{t("sign_out")}</span>
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export const SignIn = AccountMenu;
