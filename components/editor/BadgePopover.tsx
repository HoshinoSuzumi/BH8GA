"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Header, Separator } from "@heroui/react";
import { useTranslations } from "next-intl";
import { Dropdown } from "@/components/Dropdown";
import { IconChevronDown } from "@/components/editor/EditorIcons";
import TablerExternalLink from "@/components/Icons/TablerExternalLink";
import { BadgeSvgIcon, InlineBadgePill } from "@/components/editor/InlineBadgeRenderer";
import { Tooltip } from "@/components/Tooltip";
import {
  BUILTIN_BADGE_ICONS,
  getBadgeHref,
  isBuiltinBadgeIcon,
  isSafeBadgeUrl,
  isValidGitHubRepo,
  isValidGitHubUser,
  isValidSteamAppId,
  parseAutoBadgeFromUrl,
  parseBookInput,
  parseGitHubInput,
  parseMovieInput,
  parseMusicInput,
  parseSteamInput,
  validateInlineBadge,
  type BuiltinBadgeIcon,
  type InlineBadgeData,
  type InlineBadgeKind,
} from "@/lib/inline-badges";

const BADGE_KIND_ICON: Record<InlineBadgeKind, BuiltinBadgeIcon> = {
  gh: "github",
  "gh-repo": "repo",
  steam: "steam",
  music: "music",
  movie: "movie",
  book: "book",
  badge: "link",
};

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
  const [steamAppId, setSteamAppId] = useState("");
  const [steamFetchedName, setSteamFetchedName] = useState<string | null>(null);
  const [steamLookupState, setSteamLookupState] = useState<
    "idle" | "loading" | "found" | "not_found"
  >("idle");
  const [musicUrl, setMusicUrl] = useState("");
  const [musicFetchedLabel, setMusicFetchedLabel] = useState<string | null>(null);
  const [musicLookupState, setMusicLookupState] = useState<
    "idle" | "loading" | "found" | "not_found"
  >("idle");
  const [movieUrl, setMovieUrl] = useState("");
  const [debouncedMovieUrl, setDebouncedMovieUrl] = useState("");
  const [movieFetched, setMovieFetched] = useState<{ url: string; label: string } | null>(null);
  const [movieLookupState, setMovieLookupState] = useState<
    "idle" | "loading" | "found" | "not_found"
  >("idle");
  const [bookUrl, setBookUrl] = useState("");
  const [debouncedBookUrl, setDebouncedBookUrl] = useState("");
  const [bookFetched, setBookFetched] = useState<{ url: string; label: string } | null>(null);
  const [bookLookupState, setBookLookupState] = useState<
    "idle" | "loading" | "found" | "not_found"
  >("idle");
  const [displayLabel, setDisplayLabel] = useState("");
  const [badgeLabel, setBadgeLabel] = useState("");
  const [href, setHref] = useState("");
  const [debouncedHref, setDebouncedHref] = useState("");
  const [icon, setIcon] = useState("");
  const [customIconUrl, setCustomIconUrl] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [kindMenuOpen, setKindMenuOpen] = useState(false);

  const primaryInputRef = useRef<HTMLInputElement>(null);
  const kindMenuClosedAtRef = useRef(0);

  const handleKindMenuOpenChange = (open: boolean) => {
    setKindMenuOpen(open);
    if (!open) {
      kindMenuClosedAtRef.current = performance.now();
    }
  };

  // Auto-resolve Steam app name & icon when entering a valid Steam App ID
  useEffect(() => {
    if (!state || kind !== "steam") {
      setSteamLookupState("idle");
      return;
    }
    const parsedId = parseSteamInput(steamAppId);
    if (!parsedId) {
      setSteamFetchedName(null);
      setSteamLookupState("idle");
      return;
    }

    let cancelled = false;
    setSteamLookupState("loading");
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/steam/app?appid=${encodeURIComponent(parsedId)}`, {
          headers: { Accept: "application/json" },
        });
        if (cancelled) return;
        if (!res.ok) {
          setSteamFetchedName(null);
          setSteamLookupState("not_found");
          return;
        }
        const json = (await res.json()) as { name?: string };
        if (cancelled) return;
        if (json.name) {
          setSteamFetchedName(json.name);
          setSteamLookupState("found");
        } else {
          setSteamFetchedName(null);
          setSteamLookupState("not_found");
        }
      } catch {
        if (!cancelled) {
          setSteamFetchedName(null);
          setSteamLookupState("not_found");
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kind, state, steamAppId]);

  // Auto-resolve Apple Music / NetEase song, album & playlist metadata
  useEffect(() => {
    if (!state || kind !== "music") {
      setMusicLookupState("idle");
      return;
    }
    const parsed = parseMusicInput(musicUrl);
    if (!parsed) {
      setMusicFetchedLabel(null);
      setMusicLookupState("idle");
      return;
    }

    let cancelled = false;
    setMusicLookupState("loading");
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(`/api/music/meta?url=${encodeURIComponent(parsed.canonicalUrl)}`, {
          headers: { Accept: "application/json" },
        });
        if (cancelled) return;
        if (!res.ok) {
          setMusicFetchedLabel(null);
          setMusicLookupState("not_found");
          return;
        }
        const json = (await res.json()) as { displayLabel?: string };
        if (cancelled) return;
        if (json.displayLabel) {
          setMusicFetchedLabel(json.displayLabel);
          setMusicLookupState("found");
        } else {
          setMusicFetchedLabel(null);
          setMusicLookupState("not_found");
        }
      } catch {
        if (!cancelled) {
          setMusicFetchedLabel(null);
          setMusicLookupState("not_found");
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kind, musicUrl, state]);

  // Auto-resolve TMDB / IMDb / Bangumi / NeoDB movie & TV metadata
  useEffect(() => {
    if (!state || kind !== "movie") {
      setMovieLookupState("idle");
      return;
    }
    const parsed = parseMovieInput(movieUrl);
    if (!parsed) {
      setDebouncedMovieUrl("");
      setMovieFetched(null);
      setMovieLookupState("idle");
      return;
    }

    let cancelled = false;
    setMovieLookupState("loading");
    const timer = window.setTimeout(async () => {
      setDebouncedMovieUrl(parsed.canonicalUrl);
      try {
        const res = await fetch(`/api/movie/meta?url=${encodeURIComponent(parsed.canonicalUrl)}`, {
          headers: { Accept: "application/json" },
        });
        if (cancelled) return;
        if (!res.ok) {
          setMovieFetched(null);
          setMovieLookupState("not_found");
          return;
        }
        const json = (await res.json()) as { displayLabel?: string };
        if (cancelled) return;
        if (json.displayLabel) {
          setMovieFetched({ url: parsed.canonicalUrl, label: json.displayLabel });
          setMovieLookupState("found");
        } else {
          setMovieFetched(null);
          setMovieLookupState("not_found");
        }
      } catch {
        if (!cancelled) {
          setMovieFetched(null);
          setMovieLookupState("not_found");
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [kind, movieUrl, state]);

  // Auto-resolve NeoDB / Open Library / ISBN book metadata
  useEffect(() => {
    if (!state || kind !== "book") {
      setBookLookupState("idle");
      return;
    }
    const parsed = parseBookInput(bookUrl);
    if (!parsed) {
      setDebouncedBookUrl("");
      setBookFetched(null);
      setBookLookupState("idle");
      return;
    }

    let cancelled = false;
    setBookLookupState("loading");
    const timer = window.setTimeout(async () => {
      setDebouncedBookUrl(parsed.canonicalUrl);
      try {
        const res = await fetch(`/api/book/meta?url=${encodeURIComponent(parsed.canonicalUrl)}`, {
          headers: { Accept: "application/json" },
        });
        if (cancelled) return;
        if (!res.ok) {
          setBookFetched(null);
          setBookLookupState("not_found");
          return;
        }
        const json = (await res.json()) as { displayLabel?: string };
        if (cancelled) return;
        if (json.displayLabel) {
          setBookFetched({ url: parsed.canonicalUrl, label: json.displayLabel });
          setBookLookupState("found");
        } else {
          setBookFetched(null);
          setBookLookupState("not_found");
        }
      } catch {
        if (!cancelled) {
          setBookFetched(null);
          setBookLookupState("not_found");
        }
      }
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bookUrl, kind, state]);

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
    setKindMenuOpen(false);
    const existing = state.data;

    if (existing) {
      setKind(existing.kind);
      if (existing.kind === "gh") {
        setUser(existing.user);
        setDisplayLabel(existing.label === existing.user ? "" : existing.label);
        setRepo("");
        setSteamAppId("");
        setSteamFetchedName(null);
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "gh-repo") {
        setRepo(existing.repo);
        setDisplayLabel(existing.label === existing.repo ? "" : existing.label);
        setUser("");
        setSteamAppId("");
        setSteamFetchedName(null);
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "steam") {
        setSteamAppId(existing.appId);
        setDisplayLabel(existing.label === existing.appId ? "" : existing.label);
        setSteamFetchedName(existing.label || null);
        setUser("");
        setRepo("");
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "music") {
        setMusicUrl(existing.url);
        setDisplayLabel(existing.label === existing.url ? "" : existing.label);
        setMusicFetchedLabel(existing.label || null);
        setUser("");
        setRepo("");
        setSteamAppId("");
        setSteamFetchedName(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "movie") {
        const parsed = parseMovieInput(existing.url);
        const canonical = parsed?.canonicalUrl ?? existing.url;
        setMovieUrl(existing.url);
        setDebouncedMovieUrl(canonical);
        setDisplayLabel(existing.label === existing.url ? "" : existing.label);
        setMovieFetched(
          existing.label && existing.label !== existing.url
            ? { url: canonical, label: existing.label }
            : null,
        );
        setUser("");
        setRepo("");
        setSteamAppId("");
        setSteamFetchedName(null);
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
        setIcon("");
        setCustomIconUrl("");
      } else if (existing.kind === "book") {
        const parsed = parseBookInput(existing.url);
        const canonical = parsed?.canonicalUrl ?? existing.url;
        setBookUrl(existing.url);
        setDebouncedBookUrl(canonical);
        setDisplayLabel(existing.label === existing.url ? "" : existing.label);
        setBookFetched(
          existing.label && existing.label !== existing.url
            ? { url: canonical, label: existing.label }
            : null,
        );
        setUser("");
        setRepo("");
        setSteamAppId("");
        setSteamFetchedName(null);
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBadgeLabel("");
        setHref("");
        setDebouncedHref("");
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
        setSteamAppId("");
        setSteamFetchedName(null);
        setMusicUrl("");
        setMusicFetchedLabel(null);
        setMovieUrl("");
        setDebouncedMovieUrl("");
        setMovieFetched(null);
        setBookUrl("");
        setDebouncedBookUrl("");
        setBookFetched(null);
        setDisplayLabel("");
      }
    } else {
      setKind(state.initialKind ?? "gh");
      setUser("");
      setRepo("");
      setSteamAppId("");
      setSteamFetchedName(null);
      setMusicUrl("");
      setMusicFetchedLabel(null);
      setMovieUrl("");
      setDebouncedMovieUrl("");
      setMovieFetched(null);
      setBookUrl("");
      setDebouncedBookUrl("");
      setBookFetched(null);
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

  const parsedMoviePreview = useMemo(
    () => (kind === "movie" ? parseMovieInput(movieUrl) : null),
    [kind, movieUrl],
  );
  const movieFetchedLabel =
    parsedMoviePreview && movieFetched?.url === parsedMoviePreview.canonicalUrl
      ? movieFetched.label
      : null;

  const parsedBookPreview = useMemo(
    () => (kind === "book" ? parseBookInput(bookUrl) : null),
    [bookUrl, kind],
  );
  const bookFetchedLabel =
    parsedBookPreview && bookFetched?.url === parsedBookPreview.canonicalUrl
      ? bookFetched.label
      : null;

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
    if (kind === "steam") {
      const resolvedAppId = parseSteamInput(steamAppId) ?? steamAppId.trim();
      return validateInlineBadge({
        kind: "steam",
        appId: resolvedAppId,
        label: displayLabel.trim() || steamFetchedName || "",
      });
    }
    if (kind === "music") {
      const parsed = parseMusicInput(musicUrl);
      if (!parsed) return null;
      return validateInlineBadge({
        kind: "music",
        url: parsed.canonicalUrl,
        label: displayLabel.trim() || musicFetchedLabel || "",
      });
    }
    if (kind === "movie") {
      const parsed = parseMovieInput(debouncedMovieUrl);
      if (!parsed) return null;
      return validateInlineBadge({
        kind: "movie",
        url: parsed.canonicalUrl,
        label: displayLabel.trim() || movieFetchedLabel || "",
      });
    }
    if (kind === "book") {
      const parsed = parseBookInput(debouncedBookUrl);
      if (!parsed) return null;
      return validateInlineBadge({
        kind: "book",
        url: parsed.canonicalUrl,
        label: displayLabel.trim() || bookFetchedLabel || "",
      });
    }
    return validateInlineBadge({
      kind: "badge",
      label: badgeLabel.trim(),
      href: debouncedHref.trim(),
      icon: effectiveBadgeIcon,
    });
  }, [
    badgeLabel,
    bookFetchedLabel,
    debouncedBookUrl,
    debouncedHref,
    debouncedMovieUrl,
    displayLabel,
    effectiveBadgeIcon,
    kind,
    movieFetchedLabel,
    musicFetchedLabel,
    musicUrl,
    repo,
    steamAppId,
    steamFetchedName,
    user,
  ]);

  const selectedKindKeys = useMemo(() => new Set<string>([kind]), [kind]);

  if (!state) return null;

  const isEditing = state.pos !== undefined && Boolean(state.data);

  const focusPrimaryInputToEnd = () => {
    window.requestAnimationFrame(() => {
      const input = primaryInputRef.current;
      if (!input) return;
      input.focus();
      const end = input.value.length;
      input.setSelectionRange(end, end);
    });
  };

  const switchToDetectedBadge = (detected: InlineBadgeData) => {
    setValidationError(null);
    setUser("");
    setRepo("");
    setSteamAppId("");
    setSteamFetchedName(null);
    setSteamLookupState("idle");
    setMusicUrl("");
    setMusicFetchedLabel(null);
    setMusicLookupState("idle");
    setMovieUrl("");
    setDebouncedMovieUrl("");
    setMovieFetched(null);
    setMovieLookupState("idle");
    setBookUrl("");
    setDebouncedBookUrl("");
    setBookFetched(null);
    setBookLookupState("idle");

    if (detected.kind === "gh") {
      setKind("gh");
      setUser(detected.user);
    } else if (detected.kind === "gh-repo") {
      setKind("gh-repo");
      setRepo(detected.repo);
    } else if (detected.kind === "steam") {
      setKind("steam");
      setSteamAppId(detected.appId);
    } else if (detected.kind === "music") {
      setKind("music");
      setMusicUrl(detected.url);
    } else if (detected.kind === "movie") {
      setKind("movie");
      setMovieUrl(detected.url);
      setDebouncedMovieUrl(detected.url);
    } else if (detected.kind === "book") {
      setKind("book");
      setBookUrl(detected.url);
      setDebouncedBookUrl(detected.url);
    }

    focusPrimaryInputToEnd();
  };

  const tryAutoSwitchSmartKind = (raw: string): boolean => {
    if (kind === "badge") return false;
    const detected = parseAutoBadgeFromUrl(raw);
    if (!detected || detected.kind === "badge" || detected.kind === kind) {
      return false;
    }
    switchToDetectedBadge(detected);
    return true;
  };

  const handleUserChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    if (/^https?:\/\//i.test(raw.trim())) {
      const parsed = parseGitHubInput(raw);
      if (parsed?.kind === "gh") {
        setUser(parsed.user);
        return;
      }
      if (parsed?.kind === "gh-repo") {
        switchToDetectedBadge({ kind: "gh-repo", repo: parsed.repo, label: parsed.repo });
        return;
      }
    }
    setUser(raw);
  };

  const handleRepoChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    if (/^https?:\/\//i.test(raw.trim())) {
      const parsed = parseGitHubInput(raw);
      if (parsed?.kind === "gh-repo") {
        setRepo(parsed.repo);
        return;
      }
      if (parsed?.kind === "gh") {
        switchToDetectedBadge({ kind: "gh", user: parsed.user, label: parsed.user });
        return;
      }
    }
    setRepo(raw);
  };

  const handleSteamChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    if (/^https?:\/\//i.test(raw.trim())) {
      const parsed = parseSteamInput(raw);
      if (parsed) {
        setSteamAppId(parsed);
        return;
      }
    }
    setSteamAppId(raw);
  };

  const handleMusicChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    const parsed = parseMusicInput(raw);
    if (parsed && /\s/.test(raw.trim())) {
      setMusicUrl(parsed.canonicalUrl);
      return;
    }
    setMusicUrl(raw);
  };

  const handleMovieChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    const parsed = parseMovieInput(raw);
    if (parsed && /https?:\/\//i.test(raw) && /\s/.test(raw.trim())) {
      setMovieUrl(parsed.canonicalUrl);
      return;
    }
    setMovieUrl(raw);
  };

  const handleBookChange = (raw: string) => {
    setValidationError(null);
    if (tryAutoSwitchSmartKind(raw)) return;
    const parsed = parseBookInput(raw);
    if (parsed && /https?:\/\//i.test(raw) && /\s/.test(raw.trim())) {
      setBookUrl(parsed.canonicalUrl);
      return;
    }
    setBookUrl(raw);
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

    if (kind === "steam") {
      const resolvedAppId = parseSteamInput(steamAppId) ?? steamAppId.trim();
      if (!isValidSteamAppId(resolvedAppId)) {
        setValidationError(t("badge_invalid_steam"));
        return;
      }
      onApply(
        {
          kind: "steam",
          appId: resolvedAppId,
          label: displayLabel.trim() || steamFetchedName || "",
        },
        state,
      );
      return;
    }

    if (kind === "music") {
      const parsed = parseMusicInput(musicUrl);
      if (!parsed) {
        setValidationError(t("badge_invalid_music"));
        return;
      }
      onApply(
        {
          kind: "music",
          url: parsed.canonicalUrl,
          label: displayLabel.trim() || musicFetchedLabel || "",
        },
        state,
      );
      return;
    }

    if (kind === "movie") {
      const parsed = parseMovieInput(movieUrl);
      if (!parsed) {
        setValidationError(t("badge_invalid_movie"));
        return;
      }
      onApply(
        {
          kind: "movie",
          url: parsed.canonicalUrl,
          label: displayLabel.trim() || movieFetchedLabel || "",
        },
        state,
      );
      return;
    }

    if (kind === "book") {
      const parsed = parseBookInput(bookUrl);
      if (!parsed) {
        setValidationError(t("badge_invalid_book"));
        return;
      }
      onApply(
        {
          kind: "book",
          url: parsed.canonicalUrl,
          label: displayLabel.trim() || bookFetchedLabel || "",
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

  const parsedMusicPreview = kind === "music" ? parseMusicInput(musicUrl) : null;
  const musicProviderTag = parsedMusicPreview
    ? t(
        `badge_music_kind_${parsedMusicPreview.provider === "apple-music" ? "apple" : "netease"}_${parsedMusicPreview.itemKind}`,
      )
    : null;

  const movieProviderTag = parsedMoviePreview
    ? parsedMoviePreview.provider === "tmdb"
      ? t(
          parsedMoviePreview.itemKind === "tv"
            ? "badge_movie_kind_tmdb_tv"
            : "badge_movie_kind_tmdb_movie",
        )
      : parsedMoviePreview.provider === "imdb"
        ? t("badge_movie_kind_imdb")
        : parsedMoviePreview.provider === "bangumi"
          ? t("badge_movie_kind_bangumi")
          : t(
              parsedMoviePreview.itemKind === "tv"
                ? "badge_movie_kind_neodb_tv"
                : "badge_movie_kind_neodb_movie",
            )
    : null;

  const bookProviderTag = parsedBookPreview
    ? parsedBookPreview.provider === "neodb"
      ? t("badge_book_kind_neodb")
      : parsedBookPreview.itemKind === "isbn"
        ? t("badge_book_kind_openlibrary_isbn")
        : t("badge_book_kind_openlibrary")
    : null;

  const kindLabelMap: Record<InlineBadgeKind, string> = {
    gh: t("badge_tab_gh"),
    "gh-repo": t("badge_tab_gh_repo"),
    steam: t("badge_tab_steam"),
    music: t("badge_tab_music"),
    movie: t("badge_tab_movie"),
    book: t("badge_tab_book"),
    badge: t("badge_tab_badge"),
  };

  const activeKindLabel = kindLabelMap[kind];

  const devKindItems: { key: InlineBadgeKind; label: string; icon: BuiltinBadgeIcon }[] = [
    { key: "gh", label: kindLabelMap.gh, icon: BADGE_KIND_ICON.gh },
    { key: "gh-repo", label: kindLabelMap["gh-repo"], icon: BADGE_KIND_ICON["gh-repo"] },
  ];

  const mediaKindItems: { key: InlineBadgeKind; label: string; icon: BuiltinBadgeIcon }[] = [
    { key: "steam", label: kindLabelMap.steam, icon: BADGE_KIND_ICON.steam },
    { key: "music", label: kindLabelMap.music, icon: BADGE_KIND_ICON.music },
    { key: "movie", label: kindLabelMap.movie, icon: BADGE_KIND_ICON.movie },
    { key: "book", label: kindLabelMap.book, icon: BADGE_KIND_ICON.book },
  ];

  const otherKindItems: { key: InlineBadgeKind; label: string; icon: BuiltinBadgeIcon }[] = [
    { key: "badge", label: kindLabelMap.badge, icon: BADGE_KIND_ICON.badge },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("badge_title")}
      onClick={() => {
        if (kindMenuOpen || performance.now() - kindMenuClosedAtRef.current < 150) {
          return;
        }
        onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px] dark:bg-black/45"
    >
      <div
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            if (kindMenuOpen || performance.now() - kindMenuClosedAtRef.current < 80) {
              return;
            }
            event.preventDefault();
            onClose();
          }
        }}
        className="w-full max-w-lg rounded-lg border border-[var(--bh-line)] bg-[var(--bh-surface)] p-4 shadow-lg"
      >
        <div className="flex items-center justify-between gap-2">
          <p className="text-xs font-medium text-[var(--bh-ink)]">{t("badge_title")}</p>
          <Dropdown isOpen={kindMenuOpen} onOpenChange={handleKindMenuOpenChange}>
            <Dropdown.Trigger
              aria-label={t("badge_type_picker_aria", { current: activeKindLabel })}
              className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-2.5 text-xs font-medium text-[var(--bh-ink)] transition-colors hover:border-[var(--bh-line-strong)] hover:bg-[var(--bh-subtle)] focus-visible:outline-1 focus-visible:outline-[var(--bh-ink)]"
            >
              <BadgeSvgIcon
                icon={BADGE_KIND_ICON[kind]}
                className="size-3.5 shrink-0 text-[var(--bh-ink-2)]"
              />
              <span>{activeKindLabel}</span>
              <IconChevronDown
                className={`size-3.5 shrink-0 text-[var(--bh-muted)] transition-transform duration-150 ${
                  kindMenuOpen ? "rotate-180" : ""
                }`}
              />
            </Dropdown.Trigger>
            <Dropdown.Popover
              placement="bottom end"
              offset={6}
              className="z-[70] min-w-[216px] font-sans"
            >
              <Dropdown.Menu
                aria-label={t("badge_type_menu_aria")}
                selectionMode="single"
                disallowEmptySelection
                selectedKeys={selectedKindKeys}
                onSelectionChange={(keys) => {
                  if (keys === "all") return;
                  const next = [...keys][0] as InlineBadgeKind | undefined;
                  if (next) {
                    setKind(next);
                    setValidationError(null);
                    focusPrimaryInputToEnd();
                  }
                }}
              >
                <Dropdown.Section>
                  <Header>{t("badge_group_dev")}</Header>
                  {devKindItems.map((item) => (
                    <Dropdown.Item key={item.key} id={item.key} textValue={item.label}>
                      <BadgeSvgIcon icon={item.icon} className="size-4 shrink-0" />
                      <span className="flex-1">{item.label}</span>
                      <Dropdown.ItemIndicator className="static inset-auto translate-y-0 text-[var(--bh-ink)]" />
                    </Dropdown.Item>
                  ))}
                </Dropdown.Section>
                <Separator />
                <Dropdown.Section>
                  <Header>{t("badge_group_media")}</Header>
                  {mediaKindItems.map((item) => (
                    <Dropdown.Item key={item.key} id={item.key} textValue={item.label}>
                      <BadgeSvgIcon icon={item.icon} className="size-4 shrink-0" />
                      <span className="flex-1">{item.label}</span>
                      <Dropdown.ItemIndicator className="static inset-auto translate-y-0 text-[var(--bh-ink)]" />
                    </Dropdown.Item>
                  ))}
                </Dropdown.Section>
                <Separator />
                <Dropdown.Section>
                  <Header>{t("badge_group_other")}</Header>
                  {otherKindItems.map((item) => (
                    <Dropdown.Item key={item.key} id={item.key} textValue={item.label}>
                      <BadgeSvgIcon icon={item.icon} className="size-4 shrink-0" />
                      <span className="flex-1">{item.label}</span>
                      <Dropdown.ItemIndicator className="static inset-auto translate-y-0 text-[var(--bh-ink)]" />
                    </Dropdown.Item>
                  ))}
                </Dropdown.Section>
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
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

          {kind === "steam" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_steam_label")}
                  </label>
                  {steamLookupState === "loading" && (
                    <span className="text-[10.5px] text-[var(--bh-muted)]">
                      {t("badge_steam_fetching")}
                    </span>
                  )}
                  {steamLookupState === "found" && steamFetchedName && (
                    <span className="truncate text-[10.5px] text-[var(--bh-rx)]">
                      {steamFetchedName}
                    </span>
                  )}
                  {steamLookupState === "not_found" && (
                    <span className="text-[10.5px] text-[var(--bh-muted)]">
                      {t("badge_steam_not_found")}
                    </span>
                  )}
                </div>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={steamAppId}
                  onChange={(event) => handleSteamChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_steam_placeholder")}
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
                  placeholder={steamFetchedName || t("badge_steam_display_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {kind === "music" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_music_label")}
                  </label>
                  <span className="truncate text-[10.5px]">
                    {musicLookupState === "loading" ? (
                      <span className="text-[var(--bh-muted)]">{t("badge_music_fetching")}</span>
                    ) : musicLookupState === "found" && musicFetchedLabel ? (
                      <span className="text-[var(--bh-rx)]">
                        {musicProviderTag ? `${musicProviderTag} · ` : ""}
                        {musicFetchedLabel}
                      </span>
                    ) : musicLookupState === "not_found" ? (
                      <span className="text-[var(--bh-muted)]">{t("badge_music_not_found")}</span>
                    ) : musicProviderTag ? (
                      <span className="text-[var(--bh-muted)]">{musicProviderTag}</span>
                    ) : null}
                  </span>
                </div>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={musicUrl}
                  onChange={(event) => handleMusicChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_music_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:font-sans placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
                <p className="mt-1 text-[10.5px] text-[var(--bh-muted)]">
                  {t("badge_music_supported")}
                </p>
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
                  placeholder={musicFetchedLabel || t("badge_music_display_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {kind === "movie" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_movie_label")}
                  </label>
                  <span className="truncate text-[10.5px]">
                    {movieLookupState === "loading" ? (
                      <span className="text-[var(--bh-muted)]">
                        {movieProviderTag ? `${movieProviderTag} · ` : ""}
                        {t("badge_movie_fetching")}
                      </span>
                    ) : movieLookupState === "found" && movieFetchedLabel ? (
                      <span className="text-[var(--bh-rx)]">
                        {movieProviderTag ? `${movieProviderTag} · ` : ""}
                        {movieFetchedLabel}
                      </span>
                    ) : movieLookupState === "not_found" ? (
                      <span className="text-[var(--bh-muted)]">
                        {movieProviderTag ? `${movieProviderTag} · ` : ""}
                        {t("badge_movie_not_found")}
                      </span>
                    ) : movieProviderTag ? (
                      <span className="text-[var(--bh-muted)]">{movieProviderTag}</span>
                    ) : null}
                  </span>
                </div>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={movieUrl}
                  onChange={(event) => handleMovieChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_movie_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:font-sans placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
                <p className="mt-1 text-[10.5px] text-[var(--bh-muted)]">
                  {t("badge_movie_supported")}
                </p>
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
                  placeholder={movieFetchedLabel || t("badge_movie_display_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
              </div>
            </>
          )}

          {kind === "book" && (
            <>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-[11px] font-medium text-[var(--bh-ink-2)]">
                    {t("badge_book_label")}
                  </label>
                  <span className="truncate text-[10.5px]">
                    {bookLookupState === "loading" ? (
                      <span className="text-[var(--bh-muted)]">
                        {bookProviderTag ? `${bookProviderTag} · ` : ""}
                        {t("badge_book_fetching")}
                      </span>
                    ) : bookLookupState === "found" && bookFetchedLabel ? (
                      <span className="text-[var(--bh-rx)]">
                        {bookProviderTag ? `${bookProviderTag} · ` : ""}
                        {bookFetchedLabel}
                      </span>
                    ) : bookLookupState === "not_found" ? (
                      <span className="text-[var(--bh-muted)]">
                        {bookProviderTag ? `${bookProviderTag} · ` : ""}
                        {t("badge_book_not_found")}
                      </span>
                    ) : bookProviderTag ? (
                      <span className="text-[var(--bh-muted)]">{bookProviderTag}</span>
                    ) : null}
                  </span>
                </div>
                <input
                  ref={primaryInputRef}
                  type="text"
                  value={bookUrl}
                  onChange={(event) => handleBookChange(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      submit();
                    }
                  }}
                  placeholder={t("badge_book_placeholder")}
                  className="mt-1 w-full rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2 font-mono text-xs text-[var(--bh-ink)] outline-none transition-colors placeholder:font-sans placeholder:text-[var(--bh-muted)] focus:border-[var(--bh-ink)]"
                />
                <p className="mt-1 text-[10.5px] text-[var(--bh-muted)]">
                  {t("badge_book_supported")}
                </p>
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
                  placeholder={bookFetchedLabel || t("badge_book_display_placeholder")}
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
                      <Tooltip key={iconName} content={iconName} delay={250}>
                        <button
                          type="button"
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
                      </Tooltip>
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
          <div className="rounded-md border border-[var(--bh-line)] bg-[var(--bh-bg)] px-3 py-2.5">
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
                      : kind === "steam"
                        ? ":steam[1245620]"
                        : kind === "music"
                          ? ":music[https://music.apple.com/...]"
                          : kind === "movie"
                            ? ":movie[https://www.themoviedb.org/movie/157336]"
                            : kind === "book"
                              ? ":book[https://openlibrary.org/isbn/9780140328721]"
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
