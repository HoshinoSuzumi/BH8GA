"use client";

import { useEffect, useState } from "react";
import { Tooltip } from "@/components/Tooltip";
import {
  BADGE_ICON_PRIMITIVES,
  getBadgeLabel,
  resolveBadgeVisual,
  type BuiltinBadgeIcon,
  type InlineBadgeData,
} from "@/lib/inline-badges";

const steamNameCache = new Map<string, string>();
const musicLabelCache = new Map<string, string>();
const movieLabelCache = new Map<string, string>();
const bookLabelCache = new Map<string, string>();

export function BadgeSvgIcon({
  icon,
  className = "post-inline-badge__svg",
}: {
  icon: BuiltinBadgeIcon;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {BADGE_ICON_PRIMITIVES[icon].map((primitive, index) => {
        if (primitive.tag === "circle") {
          return <circle key={index} {...primitive.attrs} />;
        }
        if (primitive.tag === "rect") {
          return <rect key={index} {...primitive.attrs} />;
        }
        if (primitive.tag === "polyline") {
          return <polyline key={index} {...primitive.attrs} />;
        }
        return <path key={index} {...primitive.attrs} />;
      })}
    </svg>
  );
}

export function InlineBadgePill({
  data,
  onClick,
  tooltip,
  className = "",
}: {
  data: InlineBadgeData;
  onClick?: (event: React.MouseEvent<HTMLSpanElement>) => void;
  tooltip?: string;
  className?: string;
}) {
  const needsSteamLookup =
    data.kind === "steam" && (!data.label.trim() || data.label.trim() === data.appId);
  const steamAppId = data.kind === "steam" ? data.appId : null;

  const needsMusicLookup =
    data.kind === "music" && (!data.label.trim() || data.label.trim() === data.url);
  const musicUrl = data.kind === "music" ? data.url : null;

  const needsMovieLookup =
    data.kind === "movie" && (!data.label.trim() || data.label.trim() === data.url);
  const movieUrl = data.kind === "movie" ? data.url : null;

  const needsBookLookup =
    data.kind === "book" && (!data.label.trim() || data.label.trim() === data.url);
  const bookUrl = data.kind === "book" ? data.url : null;

  const [resolvedSteamName, setResolvedSteamName] = useState<string | null>(() =>
    steamAppId ? (steamNameCache.get(steamAppId) ?? null) : null,
  );
  const [resolvedMusicLabel, setResolvedMusicLabel] = useState<string | null>(() =>
    musicUrl ? (musicLabelCache.get(musicUrl) ?? null) : null,
  );
  const [resolvedMovie, setResolvedMovie] = useState<{ url: string; label: string } | null>(() => {
    if (!movieUrl) return null;
    const cached = movieLabelCache.get(movieUrl);
    return cached ? { url: movieUrl, label: cached } : null;
  });
  const [resolvedBook, setResolvedBook] = useState<{ url: string; label: string } | null>(() => {
    if (!bookUrl) return null;
    const cached = bookLabelCache.get(bookUrl);
    return cached ? { url: bookUrl, label: cached } : null;
  });

  useEffect(() => {
    if (!needsSteamLookup || !steamAppId) return;
    const cached = steamNameCache.get(steamAppId);
    if (cached) {
      setResolvedSteamName(cached);
      return;
    }

    let cancelled = false;
    fetch(`/api/steam/app?appid=${encodeURIComponent(steamAppId)}`, {
      headers: { Accept: "application/json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { name?: string } | null) => {
        if (cancelled || !json?.name) return;
        steamNameCache.set(steamAppId, json.name);
        setResolvedSteamName(json.name);
      })
      .catch(() => {
        // Keep Steam #<id> fallback on network error.
      });

    return () => {
      cancelled = true;
    };
  }, [needsSteamLookup, steamAppId]);

  useEffect(() => {
    if (!needsMusicLookup || !musicUrl) return;
    const cached = musicLabelCache.get(musicUrl);
    if (cached) {
      setResolvedMusicLabel(cached);
      return;
    }

    let cancelled = false;
    fetch(`/api/music/meta?url=${encodeURIComponent(musicUrl)}`, {
      headers: { Accept: "application/json" },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { displayLabel?: string } | null) => {
        if (cancelled || !json?.displayLabel) return;
        musicLabelCache.set(musicUrl, json.displayLabel);
        setResolvedMusicLabel(json.displayLabel);
      })
      .catch(() => {
        // Keep default provider fallback on network error.
      });

    return () => {
      cancelled = true;
    };
  }, [musicUrl, needsMusicLookup]);

  useEffect(() => {
    if (!needsMovieLookup || !movieUrl) return;
    const cached = movieLabelCache.get(movieUrl);
    if (cached) {
      setResolvedMovie({ url: movieUrl, label: cached });
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/movie/meta?url=${encodeURIComponent(movieUrl)}`, {
        headers: { Accept: "application/json" },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { displayLabel?: string } | null) => {
          if (cancelled || !json?.displayLabel) return;
          movieLabelCache.set(movieUrl, json.displayLabel);
          setResolvedMovie({ url: movieUrl, label: json.displayLabel });
        })
        .catch(() => {
          // Keep default provider fallback on network error.
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [movieUrl, needsMovieLookup]);

  useEffect(() => {
    if (!needsBookLookup || !bookUrl) return;
    const cached = bookLabelCache.get(bookUrl);
    if (cached) {
      setResolvedBook({ url: bookUrl, label: cached });
      return;
    }

    let cancelled = false;
    const timer = window.setTimeout(() => {
      fetch(`/api/book/meta?url=${encodeURIComponent(bookUrl)}`, {
        headers: { Accept: "application/json" },
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((json: { displayLabel?: string } | null) => {
          if (cancelled || !json?.displayLabel) return;
          bookLabelCache.set(bookUrl, json.displayLabel);
          setResolvedBook({ url: bookUrl, label: json.displayLabel });
        })
        .catch(() => {
          // Keep default provider fallback on network error.
        });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [bookUrl, needsBookLookup]);

  const resolvedMovieLabel =
    movieUrl && resolvedMovie?.url === movieUrl
      ? resolvedMovie.label
      : movieUrl
        ? (movieLabelCache.get(movieUrl) ?? null)
        : null;
  const resolvedBookLabel =
    bookUrl && resolvedBook?.url === bookUrl
      ? resolvedBook.label
      : bookUrl
        ? (bookLabelCache.get(bookUrl) ?? null)
        : null;

  const label =
    needsSteamLookup && resolvedSteamName
      ? resolvedSteamName
      : needsMusicLookup && resolvedMusicLabel
        ? resolvedMusicLabel
        : needsMovieLookup && resolvedMovieLabel
          ? resolvedMovieLabel
          : needsBookLookup && resolvedBookLabel
            ? resolvedBookLabel
            : getBadgeLabel(data);
  const visual = resolveBadgeVisual(data);
  const imgSrc = visual.type === "svg" ? null : visual.src;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [retryState, setRetryState] = useState<{ src: string; attempt: number } | null>(null);
  const imgFailed = Boolean(imgSrc && failedSrc === imgSrc);

  // If a proxied Steam/Music/Movie/Book/Favicon image hit a transient upstream timeout, silently retry once.
  useEffect(() => {
    if (!imgSrc || failedSrc !== imgSrc) return;
    if (
      !imgSrc.startsWith("/api/steam/icon") &&
      !imgSrc.startsWith("/api/music/cover") &&
      !imgSrc.startsWith("/api/movie/cover") &&
      !imgSrc.startsWith("/api/book/cover") &&
      !imgSrc.startsWith("/api/favicon")
    ) {
      return;
    }
    const currentAttempt = retryState?.src === imgSrc ? retryState.attempt : 0;
    if (currentAttempt >= 1) return;

    const timer = window.setTimeout(() => {
      setFailedSrc(null);
      setRetryState({ src: imgSrc, attempt: currentAttempt + 1 });
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [failedSrc, imgSrc, retryState]);

  const effectiveImgSrc =
    imgSrc && retryState?.src === imgSrc && retryState.attempt > 0
      ? `${imgSrc}${imgSrc.includes("?") ? "&" : "?"}r=${retryState.attempt}`
      : imgSrc;

  return (
    <Tooltip content={tooltip}>
      <span
        role={onClick ? "button" : undefined}
        tabIndex={onClick ? 0 : undefined}
        data-inline-badge={data.kind}
        onClick={onClick}
        onKeyDown={
          onClick
            ? (event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onClick(event as unknown as React.MouseEvent<HTMLSpanElement>);
                }
              }
            : undefined
        }
        className={`post-inline-badge post-inline-badge--${data.kind} ${className}`}
      >
        <span
          className="post-inline-badge__media"
          aria-hidden="true"
          data-img-error={imgFailed ? "true" : undefined}
        >
          {visual.type === "svg" ? (
            <BadgeSvgIcon icon={visual.icon} className="post-inline-badge__svg" />
          ) : (
            <>
              <img
                key={effectiveImgSrc ?? visual.src}
                src={effectiveImgSrc ?? visual.src}
                alt=""
                width={data.kind === "movie" || data.kind === "book" ? 12 : 16}
                height={16}
                decoding="async"
                data-no-lightbox="true"
                onLoad={() => {
                  if (failedSrc === visual.src) {
                    setFailedSrc(null);
                  }
                }}
                onError={() => setFailedSrc(visual.src)}
                className={
                  visual.type === "avatar"
                    ? "post-inline-badge__avatar"
                    : "post-inline-badge__icon-img"
                }
              />
              <BadgeSvgIcon icon={visual.fallbackIcon} className="post-inline-badge__fallback" />
            </>
          )}
        </span>
        <span className="post-inline-badge__label">{label}</span>
      </span>
    </Tooltip>
  );
}
