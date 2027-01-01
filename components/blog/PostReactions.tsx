"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { useTranslations } from "next-intl";
import useSWR from "swr";
import { usePathname } from "@/navigation";
import { UniiemSignInButton } from "@/components/auth-components";
import TablerBroadcast from "@/components/Icons/TablerBroadcast";
import TablerCoffee from "@/components/Icons/TablerCoffee";
import TablerHeart from "@/components/Icons/TablerHeart";
import TablerSparkles from "@/components/Icons/TablerSparkles";
import { Tooltip } from "@/components/Tooltip";
import {
  engagementKeys,
  REACTION_TYPES,
  type EngagementErrorResponse,
  type PostReactionsResponse,
  type ReactionItemDTO,
  type ReactionType,
  type ToggleReactionRequest,
  type ToggleReactionResponse,
} from "@/lib/engagement-types";
import { useAuthSession } from "@/lib/use-auth-session";

const EASE_OUT = [0.22, 1, 0.36, 1] as const;

function ReactionGlyph({ type, filled }: { type: ReactionType; filled: boolean }) {
  const iconClass = "size-[15px] shrink-0";
  switch (type) {
    case "like":
      return <TablerHeart aria-hidden="true" filled={filled} className={iconClass} />;
    case "insightful":
      return <TablerSparkles aria-hidden="true" filled={filled} className={iconClass} />;
    case "cheer":
      return <TablerCoffee aria-hidden="true" filled={filled} className={iconClass} />;
    case "qsl":
      return <TablerBroadcast aria-hidden="true" filled={filled} className={iconClass} />;
  }
}

async function fetchReactions(url: string): Promise<PostReactionsResponse> {
  const response = await fetch(url, {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!response.ok) {
    throw new Error(`Failed to load reactions (${response.status})`);
  }
  return response.json();
}

function buildFallbackReactions(slug: string): PostReactionsResponse {
  return {
    postSlug: slug,
    reactions: REACTION_TYPES.map((type) => ({ type, count: 0, reacted: false })),
    totalCount: 0,
    requiresAuth: false,
  };
}

function applyOptimisticToggle(
  current: PostReactionsResponse,
  type: ReactionType,
): PostReactionsResponse {
  let delta = 0;
  const reactions: ReactionItemDTO[] = current.reactions.map((item) => {
    if (item.type !== type) return item;
    const nextReacted = !item.reacted;
    delta = nextReacted ? 1 : -1;
    return {
      ...item,
      reacted: nextReacted,
      count: Math.max(0, item.count + delta),
    };
  });

  return {
    ...current,
    reactions,
    totalCount: Math.max(0, current.totalCount + delta),
  };
}

export function PostReactions({ slug }: { slug: string }) {
  const t = useTranslations("home.blog.reactions");
  const pathname = usePathname();
  const { user } = useAuthSession();

  const key = engagementKeys.reactions(slug);
  const { data, isLoading, mutate } = useSWR<PostReactionsResponse>(key, fetchReactions, {
    revalidateOnFocus: false,
    keepPreviousData: true,
  });

  const [pulseState, setPulseState] = useState<{ type: ReactionType; seq: number } | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [showAuthNudge, setShowAuthNudge] = useState(false);
  const [srAnnouncement, setSrAnnouncement] = useState("");
  const inFlightRef = useRef<Set<ReactionType>>(new Set());
  const feedbackTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (user) {
      setShowAuthNudge(false);
    }
  }, [user]);

  useEffect(() => {
    return () => {
      if (feedbackTimerRef.current !== null) {
        window.clearTimeout(feedbackTimerRef.current);
      }
    };
  }, []);

  const showTransientFeedback = useCallback((message: string) => {
    setFeedback(message);
    if (feedbackTimerRef.current !== null) {
      window.clearTimeout(feedbackTimerRef.current);
    }
    feedbackTimerRef.current = window.setTimeout(() => {
      setFeedback(null);
      feedbackTimerRef.current = null;
    }, 4000);
  }, []);

  const currentData = data ?? buildFallbackReactions(slug);

  const handleToggle = useCallback(
    async (type: ReactionType) => {
      if (inFlightRef.current.has(type)) return;

      if (currentData.requiresAuth && !user) {
        setShowAuthNudge(true);
        return;
      }

      const existing = currentData.reactions.find((item) => item.type === type);
      const willActivate = !(existing?.reacted ?? false);
      const label = t(type);

      if (willActivate) {
        setPulseState((prev) => ({ type, seq: (prev?.seq ?? 0) + 1 }));
      }
      setFeedback(null);
      setSrAnnouncement(willActivate ? t("reacted_sr", { label }) : t("unreacted_sr", { label }));

      const optimistic = applyOptimisticToggle(currentData, type);
      inFlightRef.current.add(type);

      try {
        await mutate(
          async () => {
            const payload: ToggleReactionRequest = { type };
            const response = await fetch(key, {
              method: "POST",
              credentials: "same-origin",
              headers: {
                "Content-Type": "application/json",
                Accept: "application/json",
              },
              body: JSON.stringify(payload),
            });

            if (!response.ok) {
              let errorCode: string | undefined;
              try {
                const body = (await response.json()) as Partial<EngagementErrorResponse>;
                errorCode = body.error?.code;
              } catch {
                // Ignore non-JSON error payloads
              }

              if (response.status === 401 || errorCode === "UNAUTHORIZED") {
                setShowAuthNudge(true);
                throw new Error("UNAUTHORIZED");
              }
              if (response.status === 429 || errorCode === "RATE_LIMITED") {
                showTransientFeedback(t("rate_limited"));
                throw new Error("RATE_LIMITED");
              }
              showTransientFeedback(t("error"));
              throw new Error(errorCode ?? "REACTION_FAILED");
            }

            const result = (await response.json()) as ToggleReactionResponse;
            return {
              postSlug: result.postSlug,
              reactions: result.reactions,
              totalCount: result.totalCount,
              requiresAuth: currentData.requiresAuth,
            };
          },
          {
            optimisticData: optimistic,
            rollbackOnError: true,
            revalidate: false,
          },
        );
      } catch {
        // Optimistic state rolled back by SWR; transient error already surfaced.
      } finally {
        inFlightRef.current.delete(type);
      }
    },
    [currentData, key, mutate, showTransientFeedback, t, user],
  );

  // Preserve canonical REACTION_TYPES ordering even if server order ever varies
  const orderedReactions: ReactionItemDTO[] = REACTION_TYPES.map((type) => {
    const match = currentData.reactions.find((item) => item.type === type);
    return match ?? { type, count: 0, reacted: false };
  });

  return (
    <MotionConfig reducedMotion="user">
      <section aria-label={t("label")} className="mt-12 border-t border-[var(--bh-line)] pt-6">
        <div className="flex flex-wrap items-center gap-2">
          {isLoading && !data ? (
            <div aria-hidden="true" className="flex flex-wrap items-center gap-2">
              {REACTION_TYPES.map((type) => (
                <span
                  key={type}
                  className="inline-block h-8 w-[76px] animate-pulse rounded-full border border-[var(--bh-line)] bg-[var(--bh-subtle)]/55"
                />
              ))}
            </div>
          ) : (
            <div role="group" aria-label={t("label")} className="flex flex-wrap items-center gap-2">
              {orderedReactions.map((item) => {
                const label = t(item.type);
                const isPulsing = pulseState?.type === item.type;
                const ariaLabel =
                  item.count > 0 ? t("pill_aria_count", { label, count: item.count }) : label;

                return (
                  <Tooltip key={item.type} content={t("qsl_hint")} isDisabled={item.type !== "qsl"}>
                    <motion.button
                      type="button"
                      aria-pressed={item.reacted}
                      aria-label={ariaLabel}
                      whileTap={{ scale: 0.95 }}
                      transition={{ duration: 0.12 }}
                      onClick={() => void handleToggle(item.type)}
                      className={`relative inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-xs transition-colors select-none focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--bh-ink)] ${
                        item.reacted
                          ? "border-[var(--bh-ink)]/55 bg-[var(--bh-signal-soft)] font-medium text-[var(--bh-ink)]"
                          : "border-[var(--bh-line)] bg-transparent text-[var(--bh-item)] hover:border-[var(--bh-line-strong)] hover:bg-[var(--bh-subtle)] hover:text-[var(--bh-item-hover)]"
                      }`}
                    >
                      {isPulsing && pulseState && (
                        <motion.span
                          key={`pulse-${pulseState.seq}`}
                          aria-hidden="true"
                          initial={{ opacity: 0.55, scale: 0.98 }}
                          animate={{ opacity: 0, scale: 1.16 }}
                          transition={{ duration: 0.38, ease: EASE_OUT }}
                          className="pointer-events-none absolute -inset-px rounded-full border border-[var(--bh-ink)]/35"
                        />
                      )}
                      <motion.span
                        key={isPulsing ? `icon-${pulseState?.seq}` : "icon-idle"}
                        initial={false}
                        animate={isPulsing ? { scale: [1, 1.24, 1] } : { scale: 1 }}
                        transition={{ type: "spring", stiffness: 520, damping: 24 }}
                        className="inline-flex shrink-0"
                      >
                        <ReactionGlyph type={item.type} filled={item.reacted} />
                      </motion.span>
                      <span>{label}</span>
                      {item.count > 0 && (
                        <span className="inline-flex h-[1.1em] items-center overflow-hidden font-mono text-[11.5px] leading-none tabular-nums opacity-85">
                          <AnimatePresence mode="popLayout" initial={false}>
                            <motion.span
                              key={item.count}
                              initial={{ y: item.reacted ? 6 : -6, opacity: 0 }}
                              animate={{ y: 0, opacity: 1 }}
                              exit={{ y: item.reacted ? -6 : 6, opacity: 0 }}
                              transition={{ duration: 0.18, ease: EASE_OUT }}
                            >
                              {item.count}
                            </motion.span>
                          </AnimatePresence>
                        </span>
                      )}
                    </motion.button>
                  </Tooltip>
                );
              })}
            </div>
          )}
        </div>

        {showAuthNudge && !user && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[var(--bh-line)] bg-[var(--bh-subtle)]/50 px-3.5 py-2.5">
            <p className="text-xs text-[var(--bh-ink-2)]">{t("sign_in_prompt")}</p>
            <UniiemSignInButton size="sm" redirectTo={pathname} />
          </div>
        )}

        {feedback && (
          <p role="alert" className="mt-2.5 text-xs text-danger">
            {feedback}
          </p>
        )}

        <span role="status" aria-live="polite" className="sr-only">
          {srAnnouncement}
        </span>
      </section>
    </MotionConfig>
  );
}
