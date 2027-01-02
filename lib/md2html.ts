import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeShiki, { type RehypeShikiOptions } from "@shikijs/rehype";
import rehypeStringify from "rehype-stringify";
import { thumbHashToApproximateAspectRatio, thumbHashToDataURL } from "thumbhash";
import {
  BADGE_ICON_PRIMITIVES,
  getBadgeHref,
  getBadgeLabel,
  isExternalBadgeUrl,
  parseBookInput,
  parseMovieInput,
  parseMusicInput,
  resolveBadgeVisual,
  splitInlineBadges,
  type BuiltinBadgeIcon,
  type InlineBadgeData,
} from "@/lib/inline-badges";
import { resolveBookLink } from "@/lib/book";
import { getMediaAssetsByUrls, type MediaAsset } from "@/lib/media-store";
import { resolveMovieLink } from "@/lib/movie";
import { resolveMusicLink } from "@/lib/music";
import { resolveSteamApp } from "@/lib/steam";
import { decodeThumbhash } from "@/lib/thumbhash";

export type TocHeading = {
  id: string;
  text: string;
  level: 1 | 2 | 3 | 4;
};

export type RenderedMarkdown = {
  html: string;
  headings: TocHeading[];
  hasUnresolvedBadges?: boolean;
};

export type RenderPostMarkdownOptions = {
  mediaAssets?: ReadonlyMap<string, MediaAsset>;
};

type HastText = {
  type: "text";
  value: string;
};

type HastElement = {
  type: "element";
  tagName: string;
  properties?: Record<string, unknown>;
  children?: HastNode[];
};

type HastRoot = {
  type: "root";
  children?: HastNode[];
};

type HastNode = HastText | HastElement | HastRoot | { type: string; children?: HastNode[] };

const HEADING_LEVELS: Record<string, 1 | 2 | 3 | 4> = {
  h1: 1,
  h2: 2,
  h3: 3,
  h4: 4,
};

function extractPlainText(node: HastNode): string {
  if (node.type === "text" && "value" in node && typeof node.value === "string") {
    return node.value;
  }
  if (node.type === "element" && "tagName" in node) {
    const el = node as HastElement;
    if (el.tagName === "annotation") {
      return "";
    }
    const classes = el.properties?.className;
    if (Array.isArray(classes) && classes.includes("katex-html")) {
      return "";
    }
  }
  if ("children" in node && Array.isArray(node.children)) {
    return node.children.map(extractPlainText).join("");
  }
  return "";
}

function slugifyHeading(text: string): string {
  const normalized = text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return normalized || "section";
}

function rehypeHeadingIds() {
  return (tree: HastRoot, file: { data: Record<string, unknown> }) => {
    const headings: TocHeading[] = [];
    const usedIds = new Set<string>();

    const makeUniqueId = (base: string): string => {
      if (!usedIds.has(base)) {
        usedIds.add(base);
        return base;
      }
      let suffix = 2;
      while (usedIds.has(`${base}-${suffix}`)) {
        suffix += 1;
      }
      const unique = `${base}-${suffix}`;
      usedIds.add(unique);
      return unique;
    };

    const walk = (node: HastNode) => {
      if (node.type === "element" && "tagName" in node) {
        const el = node as HastElement;
        const level = HEADING_LEVELS[el.tagName];
        if (level) {
          const text = extractPlainText(el).replace(/\s+/g, " ").trim();
          const id = makeUniqueId(slugifyHeading(text));
          el.properties ??= {};
          el.properties.id = id;
          el.properties["data-heading-anchor"] = id;
          if (text) {
            headings.push({ id, text, level });
          }
          return;
        }
      }

      if ("children" in node && Array.isArray(node.children)) {
        for (const child of node.children) {
          walk(child);
        }
      }
    };

    walk(tree);
    file.data.headings = headings;
  };
}

function rehypeWrapTablesAndCleanInlineCode() {
  return (tree: HastRoot) => {
    const walk = (node: HastNode) => {
      if (!("children" in node) || !Array.isArray(node.children)) {
        return;
      }

      for (let i = 0; i < node.children.length; i++) {
        const child = node.children[i];
        if (child.type === "element" && "tagName" in child) {
          const el = child as HastElement;
          if (el.tagName === "table") {
            node.children[i] = {
              type: "element",
              tagName: "div",
              properties: { className: ["post-table-wrap"] },
              children: [el],
            };
            continue;
          }
          // Inline Shiki snippets convert <pre> into <span class="shiki"> after the pre transformer runs.
          if (el.tagName === "span" && el.properties && "data-code-block" in el.properties) {
            delete el.properties["data-code-block"];
          }
        }
        walk(child);
      }
    };

    walk(tree);
  };
}

type ImageItem = {
  node: HastElement;
  img: HastElement;
};

function isHastElement(node: HastNode): node is HastElement {
  return node.type === "element" && "tagName" in node && typeof node.tagName === "string";
}

function isWhitespaceText(node: HastNode): boolean {
  return (
    node.type === "text" && "value" in node && typeof node.value === "string" && !node.value.trim()
  );
}

function hasHastClass(el: HastElement, target: string): boolean {
  const raw = el.properties?.className;
  if (Array.isArray(raw)) {
    return raw.includes(target);
  }
  if (typeof raw === "string") {
    return raw.split(/\s+/).includes(target);
  }
  return false;
}

function isInlineBadgeContainer(el: HastElement): boolean {
  return hasHastClass(el, "post-inline-badge");
}

function isSkippedBadgeImage(el: HastElement, insideBadge: boolean): boolean {
  if (insideBadge) return true;
  const noLightbox = el.properties?.["data-no-lightbox"] ?? el.properties?.dataNoLightbox;
  if (noLightbox === "true" || noLightbox === true) return true;
  return (
    hasHastClass(el, "post-inline-badge__avatar") || hasHastClass(el, "post-inline-badge__icon-img")
  );
}

function applyDefaultImageAttrs(img: HastElement): void {
  img.properties ??= {};
  if (
    img.properties.loading === undefined ||
    img.properties.loading === null ||
    img.properties.loading === ""
  ) {
    img.properties.loading = "lazy";
  }
  if (
    img.properties.decoding === undefined ||
    img.properties.decoding === null ||
    img.properties.decoding === ""
  ) {
    img.properties.decoding = "async";
  }
}

function getTrimmedImageTitle(img: HastElement): string {
  const raw = img.properties?.title;
  return typeof raw === "string" ? raw.trim() : "";
}

function transferTitleToCaption(img: HastElement, caption: string): void {
  img.properties ??= {};
  img.properties["data-caption"] = caption;
  delete img.properties.title;
}

function extractImageItem(node: HastNode, insideBadge: boolean): ImageItem | null {
  if (!isHastElement(node)) return null;

  if (node.tagName === "img") {
    if (isSkippedBadgeImage(node, insideBadge)) return null;
    return { node, img: node };
  }

  if (node.tagName === "a") {
    if (insideBadge || isInlineBadgeContainer(node)) return null;
    const children = node.children;
    if (!Array.isArray(children) || children.length === 0) return null;

    let foundImg: HastElement | null = null;
    for (const child of children) {
      if (isWhitespaceText(child)) continue;
      if (isHastElement(child) && child.tagName === "img") {
        if (foundImg !== null || isSkippedBadgeImage(child, false)) {
          return null;
        }
        foundImg = child;
        continue;
      }
      return null;
    }

    if (foundImg) {
      return { node, img: foundImg };
    }
  }

  return null;
}

function extractParagraphImageItems(
  paragraph: HastElement,
  insideBadge: boolean,
): ImageItem[] | null {
  const children = paragraph.children;
  if (!Array.isArray(children) || children.length === 0) return null;

  const items: ImageItem[] = [];
  for (const child of children) {
    if (isWhitespaceText(child)) continue;
    if (isHastElement(child) && child.tagName === "br") continue;
    const item = extractImageItem(child, insideBadge);
    if (!item) return null;
    items.push(item);
  }

  return items.length > 0 ? items : null;
}

type ResolvedThumbData = {
  placeholderUrl: string;
  width: number | null;
  height: number | null;
  frameStyle: string;
};

function addHastClass(el: HastElement, className: string): void {
  el.properties ??= {};
  const raw = el.properties.className;
  if (Array.isArray(raw)) {
    if (!raw.includes(className)) {
      raw.push(className);
    }
    return;
  }
  if (typeof raw === "string") {
    const tokens = raw.split(/\s+/).filter(Boolean);
    if (!tokens.includes(className)) {
      tokens.push(className);
    }
    el.properties.className = tokens;
    return;
  }
  el.properties.className = [className];
}

function getImageSrc(img: HastElement): string | null {
  const raw = img.properties?.src;
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function resolveThumbData(asset: MediaAsset): ResolvedThumbData | null {
  const bytes = decodeThumbhash(asset.thumbhash);
  if (!bytes) return null;

  try {
    const placeholderUrl = thumbHashToDataURL(bytes);
    if (!placeholderUrl || !placeholderUrl.startsWith("data:image/png;base64,")) {
      return null;
    }

    const hasDimensions =
      typeof asset.width === "number" &&
      typeof asset.height === "number" &&
      Number.isFinite(asset.width) &&
      Number.isFinite(asset.height) &&
      asset.width > 0 &&
      asset.height > 0;

    if (hasDimensions) {
      const width = asset.width as number;
      const height = asset.height as number;
      const ratio = Number((width / height).toFixed(6));
      return {
        placeholderUrl,
        width,
        height,
        frameStyle: `--thumb-w:${width}px;--thumb-ratio:${ratio};aspect-ratio:${width} / ${height}`,
      };
    }

    const rawRatio = thumbHashToApproximateAspectRatio(bytes);
    const clampedRatio =
      Number.isFinite(rawRatio) && rawRatio > 0 ? Math.min(10, Math.max(0.1, rawRatio)) : 1;
    const ratio = Number(clampedRatio.toFixed(6));
    return {
      placeholderUrl,
      width: null,
      height: null,
      frameStyle: `--thumb-w:100%;--thumb-ratio:${ratio};aspect-ratio:${ratio}`,
    };
  } catch {
    return null;
  }
}

function wrapImageItemWithThumbFrame(
  item: ImageItem,
  assetMap: ReadonlyMap<string, MediaAsset>,
  resolvedCache: Map<string, ResolvedThumbData | null>,
  inGrid: boolean,
): HastElement {
  const src = getImageSrc(item.img);
  if (!src) return item.node;

  let resolved = resolvedCache.get(src);
  if (resolved === undefined) {
    const asset = assetMap.get(src);
    resolved = asset ? resolveThumbData(asset) : null;
    resolvedCache.set(src, resolved);
  }
  if (!resolved) return item.node;

  item.img.properties ??= {};
  if (resolved.width !== null && resolved.height !== null) {
    if (
      item.img.properties.width === undefined ||
      item.img.properties.width === null ||
      item.img.properties.width === ""
    ) {
      item.img.properties.width = resolved.width;
    }
    if (
      item.img.properties.height === undefined ||
      item.img.properties.height === null ||
      item.img.properties.height === ""
    ) {
      item.img.properties.height = resolved.height;
    }
  }

  addHastClass(item.img, "post-thumb-original");

  if (item.node !== item.img && item.node.tagName === "a") {
    addHastClass(item.node, "post-thumb-link");
  }

  const frameProperties: Record<string, unknown> = {
    className: ["post-thumb-frame"],
    "data-thumb-frame": "true",
    "data-ready": "false",
  };
  if (!inGrid) {
    frameProperties.style = resolved.frameStyle;
  }

  return {
    type: "element",
    tagName: "span",
    properties: frameProperties,
    children: [
      {
        type: "element",
        tagName: "span",
        properties: {
          ariaHidden: "true",
          className: ["post-thumb-preview"],
          style: `background-image:url("${resolved.placeholderUrl}")`,
        },
        children: [],
      },
      item.node,
    ],
  };
}

function rehypeEnhanceImages() {
  return async (tree: HastRoot, file: { data: Record<string, unknown> }) => {
    // Pass 1: Collect unique non-badge <img> src URLs across the HAST tree.
    const urls = new Set<string>();
    const collectUrls = (node: HastNode, insideBadge: boolean) => {
      if (!("children" in node) || !Array.isArray(node.children)) {
        return;
      }

      for (const child of node.children) {
        if (!isHastElement(child)) continue;

        if (insideBadge || isInlineBadgeContainer(child)) {
          continue;
        }

        if (child.tagName === "img") {
          if (!isSkippedBadgeImage(child, false)) {
            const src = getImageSrc(child);
            if (src) {
              urls.add(src);
            }
          }
          continue;
        }

        collectUrls(child, false);
      }
    };

    collectUrls(tree, false);

    // Pass 2: Look up stored ThumbHash assets (or use injected map for tests).
    let assetMap: ReadonlyMap<string, MediaAsset>;
    const injected = file.data.mediaAssets;
    if (
      injected &&
      typeof injected === "object" &&
      typeof (injected as ReadonlyMap<string, MediaAsset>).get === "function"
    ) {
      assetMap = injected as ReadonlyMap<string, MediaAsset>;
    } else if (urls.size > 0) {
      try {
        assetMap = await getMediaAssetsByUrls([...urls]);
      } catch {
        assetMap = new Map();
      }
    } else {
      assetMap = new Map();
    }

    const resolvedCache = new Map<string, ResolvedThumbData | null>();

    // Pass 3: Perform figure / multi-image grid / default-attrs transforms and ThumbHash wrapping.
    const walk = (node: HastNode, insideBadge: boolean) => {
      if (!("children" in node) || !Array.isArray(node.children)) {
        return;
      }

      for (let i = 0; i < node.children.length; i++) {
        const child: HastNode = node.children[i];
        if (!isHastElement(child)) continue;

        if (insideBadge || isInlineBadgeContainer(child)) {
          continue;
        }

        if (child.tagName === "p") {
          const imageItems = extractParagraphImageItems(child, false);
          if (imageItems !== null) {
            if (imageItems.length === 1) {
              const [only] = imageItems;
              applyDefaultImageAttrs(only.img);
              const caption = getTrimmedImageTitle(only.img);
              if (caption) {
                transferTitleToCaption(only.img, caption);
                const wrapped = wrapImageItemWithThumbFrame(only, assetMap, resolvedCache, false);
                node.children[i] = {
                  type: "element",
                  tagName: "figure",
                  properties: { className: ["post-figure"] },
                  children: [
                    wrapped,
                    {
                      type: "element",
                      tagName: "figcaption",
                      properties: { className: ["post-figcaption"] },
                      children: [{ type: "text", value: caption }],
                    },
                  ],
                };
              } else {
                const wrapped = wrapImageItemWithThumbFrame(only, assetMap, resolvedCache, false);
                if (wrapped !== only.node && Array.isArray(child.children)) {
                  const idx = child.children.indexOf(only.node);
                  if (idx !== -1) {
                    child.children[idx] = wrapped;
                  }
                }
              }
              continue;
            }

            const count = imageItems.length;
            const cols = count === 2 || count === 4 ? "2" : "3";
            const gridChildren: HastElement[] = imageItems.map((item) => {
              applyDefaultImageAttrs(item.img);
              const caption = getTrimmedImageTitle(item.img);
              if (caption) {
                transferTitleToCaption(item.img, caption);
              }
              const wrapped = wrapImageItemWithThumbFrame(item, assetMap, resolvedCache, true);
              return {
                type: "element",
                tagName: "div",
                properties: { className: ["post-img-grid__item"] },
                children: [wrapped],
              };
            });
            node.children[i] = {
              type: "element",
              tagName: "div",
              properties: {
                className: ["post-img-grid"],
                "data-img-count": String(count),
                "data-img-cols": cols,
              },
              children: gridChildren,
            };
            continue;
          }
        }

        if (child.tagName === "a") {
          const linkedItem = extractImageItem(child, false);
          if (linkedItem) {
            applyDefaultImageAttrs(linkedItem.img);
            const caption = getTrimmedImageTitle(linkedItem.img);
            if (
              caption &&
              linkedItem.img.properties &&
              linkedItem.img.properties["data-caption"] === undefined
            ) {
              linkedItem.img.properties["data-caption"] = caption;
            }
            node.children[i] = wrapImageItemWithThumbFrame(
              linkedItem,
              assetMap,
              resolvedCache,
              false,
            );
            continue;
          }
        }

        if (child.tagName === "img") {
          if (!isSkippedBadgeImage(child, false)) {
            applyDefaultImageAttrs(child);
            const caption = getTrimmedImageTitle(child);
            if (caption && child.properties && child.properties["data-caption"] === undefined) {
              child.properties["data-caption"] = caption;
            }
            node.children[i] = wrapImageItemWithThumbFrame(
              { node: child, img: child },
              assetMap,
              resolvedCache,
              false,
            );
          }
          continue;
        }

        walk(child, false);
      }
    };

    walk(tree, false);
  };
}

const shikiOptions: RehypeShikiOptions = {
  themes: {
    light: "github-light-default",
    dark: "github-dark-default",
  },
  langs: [],
  lazy: true,
  defaultColor: "light",
  defaultLanguage: "text",
  fallbackLanguage: "text",
  addLanguageClass: true,
  inline: "tailing-curly-colon",
  transformers: [
    {
      name: "bh8ga:code-block-meta",
      pre(node) {
        node.properties["data-language"] = this.options.lang || "text";
        node.properties["data-code-block"] = "";
      },
    },
  ],
};

type MdastNode = {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
};

const SKIPPED_MDAST_CONTAINERS = new Set([
  "code",
  "inlineCode",
  "link",
  "linkReference",
  "definition",
  "html",
  "math",
  "inlineMath",
]);

function buildBadgeSvgHast(icon: BuiltinBadgeIcon, className: string): HastElement {
  return {
    type: "element",
    tagName: "svg",
    properties: {
      className: [className],
      viewBox: "0 0 24 24",
      fill: "none",
      stroke: "currentColor",
      strokeWidth: "1.9",
      strokeLinecap: "round",
      strokeLinejoin: "round",
      ariaHidden: "true",
    },
    children: BADGE_ICON_PRIMITIVES[icon].map((primitive) => ({
      type: "element",
      tagName: primitive.tag,
      properties: { ...primitive.attrs },
      children: [],
    })),
  };
}

function buildInlineBadgeMdastNode(
  data: InlineBadgeData,
  steamNames?: ReadonlyMap<string, string>,
  musicLabels?: ReadonlyMap<string, string>,
  movieLabels?: ReadonlyMap<string, string>,
  bookLabels?: ReadonlyMap<string, string>,
): MdastNode {
  let effectiveData: InlineBadgeData = data;
  if (data.kind === "steam" && !data.label.trim() && steamNames?.has(data.appId)) {
    effectiveData = { ...data, label: steamNames.get(data.appId)! };
  } else if (data.kind === "music" && !data.label.trim() && musicLabels?.has(data.url)) {
    effectiveData = { ...data, label: musicLabels.get(data.url)! };
  } else if (data.kind === "movie" && !data.label.trim() && movieLabels?.has(data.url)) {
    effectiveData = { ...data, label: movieLabels.get(data.url)! };
  } else if (data.kind === "book" && !data.label.trim() && bookLabels?.has(data.url)) {
    effectiveData = { ...data, label: bookLabels.get(data.url)! };
  }

  const href = getBadgeHref(effectiveData);
  const label = getBadgeLabel(effectiveData);
  const external = isExternalBadgeUrl(href);
  const visual = resolveBadgeVisual(effectiveData);

  const mediaChildren: HastElement[] =
    visual.type === "svg"
      ? [buildBadgeSvgHast(visual.icon, "post-inline-badge__svg")]
      : [
          {
            type: "element",
            tagName: "img",
            properties: {
              className: [
                visual.type === "avatar"
                  ? "post-inline-badge__avatar"
                  : "post-inline-badge__icon-img",
              ],
              src: visual.src,
              alt: "",
              width: 16,
              height: 16,
              decoding: "async",
              "data-no-lightbox": "true",
            },
            children: [],
          },
          buildBadgeSvgHast(visual.fallbackIcon, "post-inline-badge__fallback"),
        ];

  const hProperties: Record<string, unknown> = {
    className: ["post-inline-badge", `post-inline-badge--${effectiveData.kind}`],
    "data-inline-badge": effectiveData.kind,
    href,
  };
  if (effectiveData.kind === "steam") {
    hProperties["data-steam-appid"] = effectiveData.appId;
  } else if (effectiveData.kind === "music") {
    const musicRef = parseMusicInput(effectiveData.url);
    if (musicRef) {
      hProperties["data-music-provider"] = musicRef.provider;
      hProperties["data-music-kind"] = musicRef.itemKind;
    }
  } else if (effectiveData.kind === "movie") {
    const movieRef = parseMovieInput(effectiveData.url);
    if (movieRef) {
      hProperties["data-movie-provider"] = movieRef.provider;
      hProperties["data-movie-kind"] = movieRef.itemKind;
    }
  } else if (effectiveData.kind === "book") {
    const bookRef = parseBookInput(effectiveData.url);
    if (bookRef) {
      hProperties["data-book-provider"] = bookRef.provider;
      hProperties["data-book-kind"] = bookRef.itemKind;
    }
  }
  if (external) {
    hProperties.target = "_blank";
    hProperties.rel = "noopener noreferrer";
  }

  return {
    type: "inlineBadge",
    data: {
      hName: "a",
      hProperties,
      hChildren: [
        {
          type: "element",
          tagName: "span",
          properties: {
            className: ["post-inline-badge__media"],
            ariaHidden: "true",
          },
          children: mediaChildren,
        },
        {
          type: "element",
          tagName: "span",
          properties: {
            className: ["post-inline-badge__label"],
          },
          children: [{ type: "text", value: label }],
        },
      ],
    },
  };
}

function getGfmAutolinkRawText(node: MdastNode): string | null {
  if (node.type !== "link") return null;
  if (!Array.isArray(node.children) || node.children.length !== 1) return null;
  const only = node.children[0];
  if (only.type !== "text" || typeof only.value !== "string") return null;
  if (!/^https?:\/\//i.test(only.value)) return null;
  return only.value;
}

function hasPendingDirective(text: string): boolean {
  const lastBadge = Math.max(
    text.lastIndexOf(":badge["),
    text.lastIndexOf(":gh["),
    text.lastIndexOf(":gh-repo["),
    text.lastIndexOf(":steam["),
    text.lastIndexOf(":music["),
    text.lastIndexOf(":movie["),
    text.lastIndexOf(":book["),
  );
  if (lastBadge === -1) return false;
  const tail = text.slice(lastBadge);
  const closeBracket = tail.indexOf("]");
  if (closeBracket === -1) {
    // Handle `:music[https://...]`, `:movie[https://...]`, `:book[https://...]`
    // split by remark-gfm autolink inside `[...]`
    return tail.startsWith(":music[") || tail.startsWith(":movie[") || tail.startsWith(":book[");
  }
  const afterBracket = tail.slice(closeBracket + 1);
  return afterBracket.startsWith("{") && !afterBracket.includes("}");
}

function remarkInlineBadges() {
  return async (tree: MdastNode, file: { data: Record<string, unknown> }) => {
    // Pass 1: Reassemble inline badge directives split by remark-gfm autolink literals.
    const reassembleAutolinks = (node: MdastNode) => {
      if (SKIPPED_MDAST_CONTAINERS.has(node.type) || !Array.isArray(node.children)) {
        return;
      }

      const children = node.children;
      const nextChildren: MdastNode[] = [];
      let changed = false;

      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];
        if (
          child.type === "text" &&
          typeof child.value === "string" &&
          hasPendingDirective(child.value) &&
          i + 1 < children.length
        ) {
          let combined = child.value;
          let endIdx = i;
          let sawAutolink = false;

          while (endIdx + 1 < children.length) {
            const peek = children[endIdx + 1];
            const autolinkRaw = getGfmAutolinkRawText(peek);
            if (autolinkRaw !== null) {
              sawAutolink = true;
              combined += autolinkRaw;
              endIdx += 1;
              if (!hasPendingDirective(combined)) break;
              continue;
            }
            if (peek.type === "text" && typeof peek.value === "string") {
              combined += peek.value;
              endIdx += 1;
              if (!hasPendingDirective(combined)) break;
              continue;
            }
            break;
          }

          if (sawAutolink && splitInlineBadges(combined)) {
            changed = true;
            nextChildren.push({ type: "text", value: combined });
            i = endIdx;
            continue;
          }
        }

        reassembleAutolinks(child);
        nextChildren.push(child);
      }

      if (changed) {
        node.children = nextChildren;
      }
    };

    reassembleAutolinks(tree);

    // Pass 2: Collect unresolved Steam App IDs & Music/Movie/Book URLs for parallel SSR metadata lookup.
    const unresolvedSteamIds = new Set<string>();
    const unresolvedMusicUrls = new Set<string>();
    const unresolvedMovieUrls = new Set<string>();
    const unresolvedBookUrls = new Set<string>();

    const collectUnresolved = (node: MdastNode) => {
      if (SKIPPED_MDAST_CONTAINERS.has(node.type) || !Array.isArray(node.children)) {
        return;
      }
      for (const child of node.children) {
        if (
          child.type === "text" &&
          typeof child.value === "string" &&
          (child.value.includes(":steam[") ||
            child.value.includes(":music[") ||
            child.value.includes(":movie[") ||
            child.value.includes(":book["))
        ) {
          const parts = splitInlineBadges(child.value);
          if (parts) {
            for (const part of parts) {
              if (part.type === "badge" && part.data.kind === "steam" && !part.data.label.trim()) {
                unresolvedSteamIds.add(part.data.appId);
              } else if (
                part.type === "badge" &&
                part.data.kind === "music" &&
                !part.data.label.trim()
              ) {
                unresolvedMusicUrls.add(part.data.url);
              } else if (
                part.type === "badge" &&
                part.data.kind === "movie" &&
                !part.data.label.trim()
              ) {
                unresolvedMovieUrls.add(part.data.url);
              } else if (
                part.type === "badge" &&
                part.data.kind === "book" &&
                !part.data.label.trim()
              ) {
                unresolvedBookUrls.add(part.data.url);
              }
            }
          }
        } else {
          collectUnresolved(child);
        }
      }
    };

    collectUnresolved(tree);

    const steamNames = new Map<string, string>();
    const musicLabels = new Map<string, string>();
    const movieLabels = new Map<string, string>();
    const bookLabels = new Map<string, string>();
    let unresolvedBadgeCount = 0;

    await Promise.all([
      ...[...unresolvedSteamIds].map(async (appId) => {
        const meta = await resolveSteamApp(appId, "zh").catch(() => null);
        if (meta?.name) {
          steamNames.set(appId, meta.name);
        } else {
          unresolvedBadgeCount += 1;
        }
      }),
      ...[...unresolvedMusicUrls].map(async (url) => {
        const meta = await resolveMusicLink(url, "zh").catch(() => null);
        if (meta?.displayLabel) {
          musicLabels.set(url, meta.displayLabel);
        } else {
          unresolvedBadgeCount += 1;
        }
      }),
      ...[...unresolvedMovieUrls].map(async (url) => {
        const meta = await resolveMovieLink(url, "zh").catch(() => null);
        if (meta?.displayLabel) {
          movieLabels.set(url, meta.displayLabel);
        } else {
          unresolvedBadgeCount += 1;
        }
      }),
      ...[...unresolvedBookUrls].map(async (url) => {
        const meta = await resolveBookLink(url, "zh").catch(() => null);
        if (meta?.displayLabel) {
          bookLabels.set(url, meta.displayLabel);
        } else {
          unresolvedBadgeCount += 1;
        }
      }),
    ]);

    file.data.hasUnresolvedBadges = unresolvedBadgeCount > 0;

    // Pass 3: Replace badge directives with rendered HAST inline badge nodes.
    const walk = (node: MdastNode) => {
      if (SKIPPED_MDAST_CONTAINERS.has(node.type) || !Array.isArray(node.children)) {
        return;
      }

      const children = node.children;
      const nextChildren: MdastNode[] = [];
      let changed = false;

      for (const child of children) {
        if (child.type === "text" && typeof child.value === "string" && child.value.includes(":")) {
          const parts = splitInlineBadges(child.value);
          if (parts) {
            changed = true;
            for (const part of parts) {
              if (part.type === "text") {
                nextChildren.push({ type: "text", value: part.value });
              } else {
                nextChildren.push(
                  buildInlineBadgeMdastNode(
                    part.data,
                    steamNames,
                    musicLabels,
                    movieLabels,
                    bookLabels,
                  ),
                );
              }
            }
            continue;
          }
        }

        walk(child);
        nextChildren.push(child);
      }

      if (changed) {
        node.children = nextChildren;
      }
    };

    walk(tree);
  };
}

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
  .use(remarkInlineBadges)
  .use(remarkRehype)
  .use(rehypeKatex)
  .use(rehypeShiki, shikiOptions)
  .use(rehypeHeadingIds)
  .use(rehypeWrapTablesAndCleanInlineCode)
  .use(rehypeEnhanceImages)
  .use(rehypeStringify);

export async function renderPostMarkdown(
  markdown: string,
  options?: RenderPostMarkdownOptions,
): Promise<RenderedMarkdown> {
  const file =
    options?.mediaAssets !== undefined
      ? await processor.process({
          value: markdown,
          data: { mediaAssets: options.mediaAssets },
        })
      : await processor.process(markdown);
  const headings = Array.isArray(file.data.headings) ? (file.data.headings as TocHeading[]) : [];
  return {
    html: String(file),
    headings,
    hasUnresolvedBadges: Boolean(file.data.hasUnresolvedBadges),
  };
}

export default async function md2html(markdown: string): Promise<string> {
  const { html } = await renderPostMarkdown(markdown);
  return html;
}
