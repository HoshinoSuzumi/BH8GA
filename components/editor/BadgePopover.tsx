"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@heroui/react";
import { useTranslations } from "next-intl";
import TablerExternalLink from "@/components/Icons/TablerExternalLink";
import { BadgeSvgIcon, InlineBadgePill } from "@/components/editor/InlineBadgeRenderer";
import {
  BUILTIN_BADGE_ICONS,
  getBadgeHref,
  isBuiltinBadgeIcon,
  isSafeBadgeUrl,
  isValidGitHubRepo,
  isValidGitHubUser,
  parseGitHubInput,
  validateInlineBadge,
  type InlineBadgeData,
  type InlineBadgeKind,
} from "@/lib/inline-badges";

export type BadgeEditState = {
  initialKind?: InlineBadgeKind;
  data?: InlineBadgeData;
  pos?: number;
};

export type BadgePopoverProps = {
  state: BadgeEditState | null;
  onApply: (data: InlineBadgeData, state: BadgeEditState) => void;
  onDelete?: (state: BadgeEditState) => void;
  onClose: () => void;
};

export function BadgePopover({ state, onApply, onDelete, onClose }: BadgePopoverProps) {
  const t = useTranslations("postEditor.popovers");
  const [kind, setKind] = useState<InlineBadgeKind>("gh");
  const [user, setUser] = useState("");
  const [repo, setRepo] = useState("");
  const [displayLabel, setDisplayLabel] = useState("");
  const [badgeLabel, setBadgeLabel] = useState("");
  const [href, setHref] = useState("");
  const [debouncedHref, setDebouncedHref] = useState("");
  const [icon, setIcon] = useState("");
  const [customIconUrl, setCustomIconUrl] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const primaryInputRef = useRef<HTMLInputElement>(null);

  // Debounce href for live favicon preview so typing partial hostnames does not spam /api/favicon.
  useEffect(() => {
    if (!state) return;
    if (!href.trim()) {
      setDebouncedHref("");
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedHref(href);
    }, 300);
    return () => window.clearTimeout(timer);
  }, [href, state]);

  useEffect(() => {
    if (!state) return;
    setValidationError(null);
    const existing = state.data;

    if (existing) {
      setKind(existing.kind);
      if (existing.kind === "gh") {
        setUser(existing.user);
        setDisplayLabel(existing.label === existing.user ? "" : existing.label);
        setRepo("");
        setBadgeLabel("");
        setHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "gh-repo") {
        setRepo(existing.repo);
        setDisplayLabel(existing.label === existing.repo ? "" : existing.label);
        setUser("");
        setBadgeLabel("");
        setHref("");
        setIcon("");
        setCustomIconUrl("");
      } else {
        setBadgeLabel(existing.label);
        setHref(existing.href);
        setDebouncedHref(existing.href);
        if (existing.icon && isBuiltinBadgeIcon(existing.icon)) {
          setIcon(existing.icon);
          setCustomIconUrl("");
        } else if (existing.icon) {
          setIcon("");
          setCustomIconUrl(existing.icon);
        } else {
          setIcon("");
          setCustomIconUrl("");
        }
        setUser("");
        setRepo("");
        setDisplayLabel("");
      }
    } else {
      setKind(state.initialKind ?? "gh");
      setUser("");
      setRepo("");
      setDisplayLabel("");
      setBadgeLabel("");
      setHref("");
      setDebouncedHref("");
      setIcon("");
      setCustomIconUrl("");
    }

    const frame = window.requestAnimationFrame(() => {
      primaryInputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [state]);

  const effectiveBadgeIcon = customIconUrl.trim() || icon || undefined;

  const previewData = useMemo<InlineBadgeData | null>(() => {
    if (kind === "gh") {
      const normalized = parseGitHubInput(user);
      const resolvedUser = normalized?.kind === "gh" ? normalized.user : user.trim();
      return validateInlineBadge({
        kind: "gh",
        user: resolvedUser,
        label: displayLabel.trim() || resolvedUser,
      });
    }
    if (kind === "gh-repo") {
      const normalized = parseGitHubInput(repo);
      const resolvedRepo = normalized?.kind === "gh-repo" ? normalized.repo : repo.trim();
      return validateInlineBadge({
        kind: "gh-repo",
        repo: resolvedRepo,
        label: displayLabel.trim() || resolvedRepo,
      });
    }
    return validateInlineBadge({
      kind: "badge",
      label: badgeLabel.trim(),
      href: debouncedHref.trim(),
      icon: effectiveBadgeIcon,
    });
  }, [badgeLabel, debouncedHref, displayLabel, effectiveBadgeIcon, kind, repo, user]);

  if (!state) return null;

  const isEditing = state.pos !== undefined && Boolean(state.data);

  const handleUserChange = (raw: string) => {
    setValidationError(null);
    if (/^https?:\/\//i.test(raw.trim())) {
      const parsed = parseGitHubInput(raw);
      if (parsed?.kind === "gh") {
        setUser(parsed.user);
        return;
      }
      if (parsed?.kind === "gh-repo") {
        setKind("gh-repo");
        setRepo(parsed.repo);
        return;
      }
    }
    setUser(raw);
  };

  const handleRepoChange = (raw: string) => {
    setValidationError(null);
    if (/^https?:\/\//i.test(raw.trim())) {
      const parsed = parseGitHubInput(raw);
      if (parsed?.kind === "gh-repo") {
        setRepo(parsed.repo);
        return;
      }
      if (parsed?.kind === "gh") {
        setKind("gh");
        setUser(parsed.user);
        return;
      }
    }
    setRepo(raw);
  };

  const submit = () => {
    setValidationError(null);

    if (kind === "gh") {
      const parsed = parseGitHubInput(user);
      const resolvedUser = parsed?.kind === "gh" ? parsed.user : user.trim();
      if (!isValidGitHubUser(resolvedUser)) {
        setValidationError(t("badge_invalid_user"));
        return;
      }
      onApply(
        {
          kind: "gh",
          user: resolvedUser,
          label: displayLabel.trim() || resolvedUser,
        },
        state,
      );
      return;
    }

    if (kind === "gh-repo") {
      const parsed = parseGitHubInput(repo);
      const resolvedRepo = parsed?.kind === "gh-repo" ? parsed.repo : repo.trim();
      if (!isValidGitHubRepo(resolvedRepo)) {
        setValidationError(t("badge_invalid_repo"));
        return;
      }
      onApply(
        {
          kind: "gh-repo",
          repo: resolvedRepo,
          label: displayLabel.trim() || resolvedRepo,
        },
        state,
      );
      return;
    }

    if (!badgeLabel.trim() || !isSafeBadgeUrl(href)) {
      setValidationError(t("badge_invalid_badge"));
      return;
    }
    if (
      customIconUrl.trim() &&
      !isBuiltinBadgeIcon(customIconUrl.trim()) &&
      !isSafeBadgeUrl(customIconUrl)
    ) {
      setValidationError(t("badge_invalid_icon"));
      return;
    }

    onApply(
      {
        kind: "badge",
        label: badgeLabel.trim(),
        href: href.trim(),
        icon: effectiveBadgeIcon,
      },
      state,
    );
  };

  const existingHref = previewData ? getBadgeHref(previewData) : null;

  const tabs: { key: InlineBadgeKind; label: string }[] = [
    { key: "gh", label: t("badge_tab_gh") },
    { key: "gh-repo", label: t("badge_tab_gh_repo") },
    { key: "badge", label: t("badge_tab_badge") },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("badge_title")}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/45"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        className="w-full max-w-lg rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 shadow-lg"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--bh-ink)]">{t("badge_title")}</p>
          <div className="inline-flex rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)] p-0.5 text-[11px]">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setKind(tab.key);
                  setValidationError(null);
                }}
                className={`cursor-pointer rounded-xs px-2 py-0.5 transition-colors ${
                  kind === tab.key
                    ? "bg-[var(--bh-surface)] font-medium text-[var(--bh-ink)]"
                    : "text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-3 space-y-3">
          {kind === "gh" && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                  {t("badge_user_label")}
                </label>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={user}
                  onChange={(event) => handleUserChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_user_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                  {t("badge_display_label")}
                </label>
                <input
                  type="text"
                  value={displayLabel}
                  onChange={(event) => setDisplayLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_display_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {kind === "gh-repo" && (
            <>
              <div>
                <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                  {t("badge_repo_label")}
                </label>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={repo}
                  onChange={(event) => handleRepoChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_repo_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                  {t("badge_display_label")}
                </label>
                <input
                  type="text"
                  value={displayLabel}
                  onChange={(event) => setDisplayLabel(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_display_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {kind === "badge" && (
            <>
              <div className="grid gap-2.5 sm:grid-cols-2">
                <div>
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_text_label")}
                  </label>
                  <input
                    ref={primaryInputRef}
                    type="text"
                    value={badgeLabel}
                    onChange={(event) => {
                      setBadgeLabel(event.target.value);
                      setValidationError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        submit();
                      }
                    }}
                    placeholder={t("badge_text_placeholder")}
                    className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_href_label")}
                  </label>
                  <input
                    type="url"
                    value={href}
                    onChange={(event) => {
                      setHref(event.target.value);
                      setValidationError(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        event.preventDefault();
                        submit();
                      }
                    }}
                    placeholder={t("badge_href_placeholder")}
                    className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                  {t("badge_icon_label")}
                </label>
                <div className="mt-1.5 flex flex-wrap items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setIcon("");
                      setCustomIconUrl("");
                    }}
                    className={`inline-flex h-7 cursor-pointer items-center rounded-md border px-2 text-[11px] transition-colors ${
                      !icon && !customIconUrl.trim()
                        ? "border-[var(--bh-ink)] bg-[var(--bh-signal)] font-medium text-[var(--bh-bg)]"
                        : "border-[var(--bh-line)] bg-[var(--bh-bg)] text-[var(--bh-muted)] hover:text-[var(--bh-ink)]"
                    }`}
                  >
                    {t("badge_icon_auto")}
                  </button>
                  {BUILTIN_BADGE_ICONS.map((iconName) => {
                    const active = icon === iconName && !customIconUrl.trim();
                    return (
                      <button
                        key={iconName}
                        type="button"
                        title={iconName}
                        aria-label={iconName}
                        aria-pressed={active}
                        onClick={() => {
                          setIcon(iconName);
                          setCustomIconUrl("");
                          setValidationError(null);
                        }}
                        className={`inline-flex size-7 cursor-pointer items-center justify-center rounded-md border transition-colors ${
                          active
                            ? "border-[var(--bh-ink)] bg-[var(--bh-signal)] text-[var(--bh-bg)]"
                            : "border-[var(--bh-line)] bg-[var(--bh-bg)] text-[var(--bh-ink-2)] hover:border-[var(--bh-line-strong)] hover:text-[var(--bh-ink)]"
                        }`}
                      >
                        <BadgeSvgIcon icon={iconName} className="size-3.5" />
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  value={customIconUrl}
                  onChange={(event) => {
                    setCustomIconUrl(event.target.value);
                    setValidationError(null);
                  }}
                  placeholder={t("badge_custom_icon_placeholder")}
                  className="mt-2 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-1.5 font-mono text-[11px] text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {/* Live Pill Preview inside real .post-prose styling */}
          <div className="rounded-md border border-[var(--bh-line)] bg-[var(--bh-subtle)]/60 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[10px] font-medium tracking-wide text-[var(--bh-muted)] uppercase">
                {t("badge_preview")}
              </p>
              {existingHref && (
                <a
                  href={existingHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-[11px] text-[var(--bh-muted)] transition-colors hover:text-[var(--bh-ink)]"
                >
                  <span>{t("badge_open_link")}</span>
                  <TablerExternalLink className="size-3" />
                </a>
              )}
            </div>
            <div className="post-prose mt-1.5 flex min-h-[2rem] items-center">
              {previewData ? (
                <InlineBadgePill data={previewData} />
              ) : (
                <span className="text-xs text-[var(--bh-muted)]">
                  {kind === "gh"
                    ? ":gh[username]"
                    : kind === "gh-repo"
                      ? ":gh-repo[owner/repo]"
                      : ':badge[Label]{href="https://..."}'}
                </span>
              )}
            </div>
          </div>

          {validationError && (
            <p role="alert" className="text-xs text-danger">
              {validationError}
            </p>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2">
          <div>
            {isEditing && onDelete && (
              <Button
                size="sm"
                variant="ghost"
                className="text-danger"
                onPress={() => onDelete(state)}
              >
                {t("remove")}
              </Button>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <Button size="sm" variant="ghost" onPress={onClose}>
              {t("cancel")}
            </Button>
            <Button size="sm" variant="primary" onPress={submit}>
              {isEditing ? t("apply") : t("insert")}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
