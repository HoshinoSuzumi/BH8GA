"use client";

import { useState } from "react";
import {
  BADGE_ICON_PRIMITIVES,
  getBadgeLabel,
  resolveBadgeVisual,
  type BuiltinBadgeIcon,
  type InlineBadgeData,
} from "@/lib/inline-badges";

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
  title,
  className = "",
}: {
  data: InlineBadgeData;
  onClick?: (event: React.MouseEvent<HTMLSpanElement>) => void;
  title?: string;
  className?: string;
}) {
  const label = getBadgeLabel(data);
  const visual = resolveBadgeVisual(data);
  const imgSrc = visual.type === "svg" ? null : visual.src;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imgFailed = Boolean(imgSrc && failedSrc === imgSrc);

  return (
    <span
      role={onClick ? "button" : undefined}
      tabIndex={onClick ? 0 : undefined}
      title={title}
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
              key={visual.src}
              src={visual.src}
              alt=""
              width={16}
              height={16}
              loading="lazy"
              decoding="async"
              data-no-lightbox="true"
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
  );
}
