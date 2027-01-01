export type InlineBadgeKind = "gh" | "gh-repo" | "badge";

export const BUILTIN_BADGE_ICONS = [
  "github",
  "repo",
  "link",
  "globe",
  "code",
  "box",
  "doc",
  "star",
  "bilibili",
  "telegram",
  "terminal",
] as const;

export type BuiltinBadgeIcon = (typeof BUILTIN_BADGE_ICONS)[number];

export type InlineBadgeData =
  | { kind: "gh"; user: string; label: string }
  | { kind: "gh-repo"; repo: string; label: string }
  | { kind: "badge"; label: string; href: string; icon?: string };

export type BadgeSvgPrimitive = {
  tag: "path" | "circle" | "rect" | "polyline";
  attrs: Record<string, string>;
};

export type ResolvedBadgeVisual =
  | { type: "avatar"; src: string; fallbackIcon: BuiltinBadgeIcon }
  | { type: "image"; src: string; fallbackIcon: BuiltinBadgeIcon }
  | { type: "svg"; icon: BuiltinBadgeIcon };

export const GITHUB_USER_RE = /^[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?$/;
export const GITHUB_REPO_RE =
  /^([a-zA-Z0-9](?:[a-zA-Z0-9-]{0,37}[a-zA-Z0-9])?)\/([a-zA-Z0-9._-]+)$/;

const BUILTIN_ICON_SET = new Set<string>(BUILTIN_BADGE_ICONS);

export const BADGE_ICON_PRIMITIVES: Record<BuiltinBadgeIcon, readonly BadgeSvgPrimitive[]> = {
  github: [
    {
      tag: "path",
      attrs: {
        d: "M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5",
      },
    },
  ],
  repo: [
    {
      tag: "path",
      attrs: {
        d: "M6 4h11a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-11a1 1 0 0 1 -1 -1v-14a1 1 0 0 1 1 -1",
      },
    },
    { tag: "path", attrs: { d: "M9 4v16" } },
    { tag: "path", attrs: { d: "M13 8h2" } },
    { tag: "path", attrs: { d: "M13 12h2" } },
  ],
  link: [
    { tag: "path", attrs: { d: "M9 15l6 -6" } },
    {
      tag: "path",
      attrs: { d: "M11 6l.463 -.536a5 5 0 0 1 7.071 7.072l-.534 .464" },
    },
    {
      tag: "path",
      attrs: {
        d: "M13 18l-.397 .534a5.068 5.068 0 0 1 -7.127 0a4.972 4.972 0 0 1 0 -7.071l.524 -.463",
      },
    },
  ],
  globe: [
    { tag: "circle", attrs: { cx: "12", cy: "12", r: "9" } },
    { tag: "path", attrs: { d: "M3.6 9h16.8" } },
    { tag: "path", attrs: { d: "M3.6 15h16.8" } },
    { tag: "path", attrs: { d: "M11.5 3a17 17 0 0 0 0 18" } },
    { tag: "path", attrs: { d: "M12.5 3a17 17 0 0 1 0 18" } },
  ],
  code: [
    { tag: "path", attrs: { d: "M7 8l-4 4l4 4" } },
    { tag: "path", attrs: { d: "M17 8l4 4l-4 4" } },
    { tag: "path", attrs: { d: "M14 4l-4 16" } },
  ],
  box: [
    { tag: "path", attrs: { d: "M12 3l8 4.5v9l-8 4.5l-8 -4.5v-9l8 -4.5" } },
    { tag: "path", attrs: { d: "M12 12l8 -4.5" } },
    { tag: "path", attrs: { d: "M12 12v9" } },
    { tag: "path", attrs: { d: "M12 12l-8 -4.5" } },
  ],
  doc: [
    { tag: "path", attrs: { d: "M14 3v4a1 1 0 0 0 1 1h4" } },
    {
      tag: "path",
      attrs: { d: "M17 21h-10a2 2 0 0 1 -2 -2v-14a2 2 0 0 1 2 -2h7l5 5v11a2 2 0 0 1 -2 2z" },
    },
    { tag: "path", attrs: { d: "M9 9h1" } },
    { tag: "path", attrs: { d: "M9 13h6" } },
    { tag: "path", attrs: { d: "M9 17h6" } },
  ],
  star: [
    {
      tag: "path",
      attrs: {
        d: "M12 17.75l-6.172 3.245l1.179 -6.873l-5 -4.867l6.9 -1l3.086 -6.253l3.086 6.253l6.9 1l-5 4.867l1.179 6.873z",
      },
    },
  ],
  bilibili: [
    {
      tag: "path",
      attrs: {
        d: "M3 10a4 4 0 0 1 4 -4h10a4 4 0 0 1 4 4v6a4 4 0 0 1 -4 4h-10a4 4 0 0 1 -4 -4v-6z",
      },
    },
    { tag: "path", attrs: { d: "M8 3l2 3" } },
    { tag: "path", attrs: { d: "M16 3l-2 3" } },
    { tag: "path", attrs: { d: "M9 13v-2" } },
    { tag: "path", attrs: { d: "M15 11v2" } },
  ],
  telegram: [{ tag: "path", attrs: { d: "M15 10l-4 4l6 6l4 -16l-18 7l4 2l2 6l3 -4" } }],
  terminal: [
    { tag: "path", attrs: { d: "M5 7l5 5l-5 5" } },
    { tag: "path", attrs: { d: "M12 19h7" } },
  ],
};

export function isBuiltinBadgeIcon(value: string | undefined): value is BuiltinBadgeIcon {
  return Boolean(value && BUILTIN_ICON_SET.has(value));
}

export function isValidGitHubUser(user: string): boolean {
  return GITHUB_USER_RE.test(user.trim());
}

export function isValidGitHubRepo(repo: string): boolean {
  const match = repo.trim().match(GITHUB_REPO_RE);
  if (!match) return false;
  const repoName = match[2];
  return repoName !== "." && repoName !== "..";
}

export function isSafeBadgeUrl(url: string): boolean {
  const trimmed = url.trim();
  if (!trimmed) {
    return false;
  }
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 32 || code === 127) {
      return false;
    }
  }
  if (trimmed.startsWith("/")) {
    return !trimmed.startsWith("//");
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function isExternalBadgeUrl(href: string): boolean {
  const trimmed = href.trim();
  return trimmed.startsWith("https://") || trimmed.startsWith("http://");
}

const LOCAL_HOST_SUFFIXES = [
  ".localhost",
  ".local",
  ".internal",
  ".lan",
  ".home",
  ".home.arpa",
  ".invalid",
  ".test",
  ".example",
];

export function extractPublicFaviconHost(href: string): string | null {
  const trimmed = href.trim();
  if (!isExternalBadgeUrl(trimmed)) return null;
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (!host || !host.includes(".") || host.endsWith(".")) return null;
    if (host.includes(":") || /^\d+(?:\.\d+){3}$/.test(host)) return null;
    if (host === "localhost" || LOCAL_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix))) {
      return null;
    }
    return host;
  } catch {
    return null;
  }
}

export function detectKnownPlatformIcon(href: string): BuiltinBadgeIcon | null {
  const trimmed = href.trim();
  if (trimmed.startsWith("/")) {
    if (trimmed.startsWith("/projects")) return "box";
    if (trimmed.startsWith("/posts")) return "doc";
    return "link";
  }
  try {
    const host = new URL(trimmed).hostname.toLowerCase();
    if (host === "github.com" || host.endsWith(".github.com")) return "github";
    if (host === "bilibili.com" || host.endsWith(".bilibili.com") || host === "b23.tv") {
      return "bilibili";
    }
    if (host === "t.me" || host === "telegram.me" || host.endsWith(".telegram.org")) {
      return "telegram";
    }
    return null;
  } catch {
    return "link";
  }
}

export function detectBadgeIcon(href: string): BuiltinBadgeIcon {
  return detectKnownPlatformIcon(href) ?? "globe";
}

export function getBadgeHref(data: InlineBadgeData): string {
  switch (data.kind) {
    case "gh":
      return `https://github.com/${data.user}`;
    case "gh-repo":
      return `https://github.com/${data.repo}`;
    case "badge":
      return data.href;
  }
}

export function getBadgeLabel(data: InlineBadgeData): string {
  switch (data.kind) {
    case "gh":
      return data.label.trim() || data.user;
    case "gh-repo":
      return data.label.trim() || data.repo;
    case "badge":
      return data.label.trim() || data.href;
  }
}

export function resolveBadgeVisual(data: InlineBadgeData): ResolvedBadgeVisual {
  if (data.kind === "gh") {
    return {
      type: "avatar",
      src: `https://github.com/${data.user}.png?size=48`,
      fallbackIcon: "github",
    };
  }
  if (data.kind === "gh-repo") {
    return {
      type: "svg",
      icon: "github",
    };
  }
  const explicit = data.icon?.trim();
  if (isBuiltinBadgeIcon(explicit)) {
    return { type: "svg", icon: explicit };
  }
  if (explicit && isSafeBadgeUrl(explicit)) {
    return {
      type: "image",
      src: explicit,
      fallbackIcon: detectBadgeIcon(data.href),
    };
  }
  const knownPlatform = detectKnownPlatformIcon(data.href);
  if (knownPlatform) {
    return { type: "svg", icon: knownPlatform };
  }
  const publicHost = extractPublicFaviconHost(data.href);
  if (publicHost) {
    return {
      type: "image",
      src: `/api/favicon?host=${encodeURIComponent(publicHost)}`,
      fallbackIcon: "globe",
    };
  }
  return {
    type: "svg",
    icon: "globe",
  };
}

export function validateInlineBadge(data: InlineBadgeData): InlineBadgeData | null {
  if (data.kind === "gh") {
    const user = data.user.trim();
    if (!isValidGitHubUser(user)) return null;
    const label = data.label.trim() || user;
    return { kind: "gh", user, label };
  }
  if (data.kind === "gh-repo") {
    const repo = data.repo.trim();
    if (!isValidGitHubRepo(repo)) return null;
    const label = data.label.trim() || repo;
    return { kind: "gh-repo", repo, label };
  }
  const label = data.label.trim();
  const href = data.href.trim();
  const icon = data.icon?.trim() || undefined;
  if (!label || !isSafeBadgeUrl(href)) return null;
  if (icon && !isBuiltinBadgeIcon(icon) && !isSafeBadgeUrl(icon)) {
    return null;
  }
  return icon ? { kind: "badge", label, href, icon } : { kind: "badge", label, href };
}

export function parseGitHubInput(
  raw: string,
): { kind: "gh"; user: string } | { kind: "gh-repo"; repo: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      if (host !== "github.com" && host !== "www.github.com") return null;
      const segments = parsed.pathname
        .split("/")
        .map((part) => part.trim())
        .filter(Boolean);
      if (segments.length >= 2) {
        const owner = segments[0];
        const repoName = segments[1].replace(/\.git$/i, "");
        const repo = `${owner}/${repoName}`;
        if (isValidGitHubRepo(repo)) {
          return { kind: "gh-repo", repo };
        }
      }
      if (segments.length === 1 && isValidGitHubUser(segments[0])) {
        return { kind: "gh", user: segments[0] };
      }
      return null;
    } catch {
      return null;
    }
  }

  const withoutAt = trimmed.startsWith("@") ? trimmed.slice(1) : trimmed;
  if (withoutAt.includes("/")) {
    const cleaned = withoutAt.replace(/\.git$/i, "");
    return isValidGitHubRepo(cleaned) ? { kind: "gh-repo", repo: cleaned } : null;
  }
  return isValidGitHubUser(withoutAt) ? { kind: "gh", user: withoutAt } : null;
}

function unescapeBracketLabel(raw: string): string {
  return raw.replace(/\\([[\]\\])/g, "$1");
}

function escapeBracketLabel(value: string): string {
  return value.replace(/([[\]\\])/g, "\\$1");
}

function escapeAttrValue(value: string): string {
  return value.replace(/([\\"])/g, "\\$1");
}

function parseAttributesBlock(
  src: string,
  openBraceIndex: number,
): {
  attrs: Record<string, string>;
  endIndex: number;
} | null {
  if (src[openBraceIndex] !== "{") return null;
  let pos = openBraceIndex + 1;
  const attrs: Record<string, string> = {};

  while (pos < src.length) {
    while (pos < src.length && (src[pos] === " " || src[pos] === "\t")) {
      pos += 1;
    }
    if (src[pos] === "}") {
      return { attrs, endIndex: pos + 1 };
    }

    const keyStart = pos;
    while (pos < src.length && /[a-zA-Z0-9_-]/.test(src[pos])) {
      pos += 1;
    }
    const key = src.slice(keyStart, pos);
    if (!key) return null;

    while (pos < src.length && (src[pos] === " " || src[pos] === "\t")) {
      pos += 1;
    }
    if (src[pos] !== "=") return null;
    pos += 1;
    while (pos < src.length && (src[pos] === " " || src[pos] === "\t")) {
      pos += 1;
    }

    const quote = src[pos];
    if (quote !== '"' && quote !== "'") return null;
    pos += 1;

    let value = "";
    let closed = false;
    while (pos < src.length) {
      const ch = src[pos];
      if (ch === "\\" && pos + 1 < src.length) {
        value += src[pos + 1];
        pos += 2;
        continue;
      }
      if (ch === quote) {
        pos += 1;
        closed = true;
        break;
      }
      if (ch === "\n" || ch === "\r") {
        return null;
      }
      value += ch;
      pos += 1;
    }
    if (!closed) return null;
    attrs[key] = value;
  }

  return null;
}

export type MatchedInlineBadge = {
  raw: string;
  start: number;
  end: number;
  data: InlineBadgeData;
};

const DIRECTIVE_PREFIXES: readonly { prefix: string; kind: InlineBadgeKind }[] = [
  { prefix: ":gh-repo[", kind: "gh-repo" },
  { prefix: ":gh[", kind: "gh" },
  { prefix: ":badge[", kind: "badge" },
];

function isValidBoundaryBefore(src: string, index: number): boolean {
  if (index <= 0) return true;
  const prev = src[index - 1];
  if (prev === "\\") return false;
  return !/[a-zA-Z0-9_:]/.test(prev);
}

/**
 * Attempt to parse an inline badge directive starting at `index` in `src`.
 * Returns null if syntax or security validation fails.
 */
export function matchInlineBadgeAt(src: string, index: number): MatchedInlineBadge | null {
  if (src[index] !== ":" || !isValidBoundaryBefore(src, index)) {
    return null;
  }

  let matchedKind: InlineBadgeKind | null = null;
  let labelStart = -1;

  for (const candidate of DIRECTIVE_PREFIXES) {
    if (src.startsWith(candidate.prefix, index)) {
      matchedKind = candidate.kind;
      labelStart = index + candidate.prefix.length;
      break;
    }
  }

  if (!matchedKind || labelStart < 0) return null;

  let pos = labelStart;
  let labelEnd = -1;
  while (pos < src.length) {
    const ch = src[pos];
    if (ch === "\\" && pos + 1 < src.length) {
      pos += 2;
      continue;
    }
    if (ch === "\n" || ch === "\r") {
      return null;
    }
    if (ch === "]") {
      labelEnd = pos;
      pos += 1;
      break;
    }
    pos += 1;
  }

  if (labelEnd < 0) return null;

  const rawLabel = unescapeBracketLabel(src.slice(labelStart, labelEnd)).trim();
  if (!rawLabel) return null;

  let attrs: Record<string, string> = {};
  let endIndex = pos;

  if (src[pos] === "{") {
    const parsedAttrs = parseAttributesBlock(src, pos);
    if (!parsedAttrs) return null;
    attrs = parsedAttrs.attrs;
    endIndex = parsedAttrs.endIndex;
  }

  let candidateData: InlineBadgeData;
  if (matchedKind === "gh") {
    const user = (attrs.user ?? rawLabel).trim();
    candidateData = { kind: "gh", user, label: rawLabel };
  } else if (matchedKind === "gh-repo") {
    const repo = (attrs.repo ?? rawLabel).trim();
    candidateData = { kind: "gh-repo", repo, label: rawLabel };
  } else {
    if (!attrs.href) return null;
    candidateData = {
      kind: "badge",
      label: rawLabel,
      href: attrs.href,
      icon: attrs.icon,
    };
  }

  const validated = validateInlineBadge(candidateData);
  if (!validated) return null;

  return {
    raw: src.slice(index, endIndex),
    start: index,
    end: endIndex,
    data: validated,
  };
}

/**
 * Find the earliest candidate start index of `:gh[`, `:gh-repo[`, or `:badge[` in `src`.
 */
export function findNextInlineBadgeStart(src: string, fromIndex = 0): number {
  let cursor = fromIndex;
  while (cursor < src.length) {
    const colon = src.indexOf(":", cursor);
    if (colon === -1) return -1;
    if (
      isValidBoundaryBefore(src, colon) &&
      (src.startsWith(":gh-repo[", colon) ||
        src.startsWith(":gh[", colon) ||
        src.startsWith(":badge[", colon))
    ) {
      return colon;
    }
    cursor = colon + 1;
  }
  return -1;
}

export type InlineBadgeTextPart =
  | { type: "text"; value: string }
  | { type: "badge"; data: InlineBadgeData; raw: string };

/**
 * Split a plain text segment into literal text runs and validated inline badge tokens.
 */
export function splitInlineBadges(text: string): InlineBadgeTextPart[] | null {
  let cursor = 0;
  let searchFrom = 0;
  let parts: InlineBadgeTextPart[] | null = null;

  while (searchFrom < text.length) {
    const nextStart = findNextInlineBadgeStart(text, searchFrom);
    if (nextStart === -1) break;

    const match = matchInlineBadgeAt(text, nextStart);
    if (!match) {
      searchFrom = nextStart + 1;
      continue;
    }

    parts ??= [];
    if (match.start > cursor) {
      parts.push({ type: "text", value: text.slice(cursor, match.start) });
    }
    parts.push({ type: "badge", data: match.data, raw: match.raw });
    cursor = match.end;
    searchFrom = match.end;
  }

  if (!parts) return null;
  if (cursor < text.length) {
    parts.push({ type: "text", value: text.slice(cursor) });
  }
  return parts;
}

export function serializeInlineBadge(data: InlineBadgeData): string {
  const validated = validateInlineBadge(data);
  if (!validated) return "";

  if (validated.kind === "gh") {
    if (validated.label === validated.user) {
      return `:gh[${validated.user}]`;
    }
    return `:gh[${escapeBracketLabel(validated.label)}]{user="${escapeAttrValue(validated.user)}"}`;
  }

  if (validated.kind === "gh-repo") {
    if (validated.label === validated.repo) {
      return `:gh-repo[${validated.repo}]`;
    }
    return `:gh-repo[${escapeBracketLabel(validated.label)}]{repo="${escapeAttrValue(validated.repo)}"}`;
  }

  const attrs = [`href="${escapeAttrValue(validated.href)}"`];
  if (validated.icon) {
    attrs.push(`icon="${escapeAttrValue(validated.icon)}"`);
  }
  return `:badge[${escapeBracketLabel(validated.label)}]{${attrs.join(" ")}}`;
}
