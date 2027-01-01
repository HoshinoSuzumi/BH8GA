import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeShiki, { type RehypeShikiOptions } from "@shikijs/rehype";
import rehypeStringify from "rehype-stringify";
import {
  BADGE_ICON_PRIMITIVES,
  getBadgeHref,
  getBadgeLabel,
  isExternalBadgeUrl,
  resolveBadgeVisual,
  splitInlineBadges,
  type BuiltinBadgeIcon,
  type InlineBadgeData,
} from "@/lib/inline-badges";

export type TocHeading = {
  id: string;
  text: string;
  level: 1 | 2 | 3 | 4;
};

export type RenderedMarkdown = {
  html: string;
  headings: TocHeading[];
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

const shikiOptions: RehypeShikiOptions = {
  themes: {
    light: "github-light-default",
    dark: "github-dark-default",
  },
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

function buildInlineBadgeMdastNode(data: InlineBadgeData): MdastNode {
  const href = getBadgeHref(data);
  const label = getBadgeLabel(data);
  const external = isExternalBadgeUrl(href);
  const visual = resolveBadgeVisual(data);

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
              loading: "lazy",
              decoding: "async",
              "data-no-lightbox": "true",
            },
            children: [],
          },
          buildBadgeSvgHast(visual.fallbackIcon, "post-inline-badge__fallback"),
        ];

  const hProperties: Record<string, unknown> = {
    className: ["post-inline-badge", `post-inline-badge--${data.kind}`],
    "data-inline-badge": data.kind,
    href,
  };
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

function hasPendingDirectiveBrace(text: string): boolean {
  const lastBadge = Math.max(
    text.lastIndexOf(":badge["),
    text.lastIndexOf(":gh["),
    text.lastIndexOf(":gh-repo["),
  );
  if (lastBadge === -1) return false;
  const tail = text.slice(lastBadge);
  const closeBracket = tail.indexOf("]");
  if (closeBracket === -1) return false;
  const afterBracket = tail.slice(closeBracket + 1);
  return afterBracket.startsWith("{") && !afterBracket.includes("}");
}

function remarkInlineBadges() {
  return (tree: MdastNode) => {
    const walk = (node: MdastNode) => {
      if (SKIPPED_MDAST_CONTAINERS.has(node.type) || !Array.isArray(node.children)) {
        return;
      }

      const children = node.children;
      const nextChildren: MdastNode[] = [];
      let changed = false;

      for (let i = 0; i < children.length; i += 1) {
        const child = children[i];

        if (child.type === "text" && typeof child.value === "string" && child.value.includes(":")) {
          // remark-gfm autolink literals split `href="https://..."` inside `{...}` into sibling link nodes.
          if (hasPendingDirectiveBrace(child.value) && i + 1 < children.length) {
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
                if (!hasPendingDirectiveBrace(combined)) break;
                continue;
              }
              if (peek.type === "text" && typeof peek.value === "string") {
                combined += peek.value;
                endIdx += 1;
                if (!hasPendingDirectiveBrace(combined)) break;
                continue;
              }
              break;
            }

            if (sawAutolink) {
              const parts = splitInlineBadges(combined);
              if (parts) {
                changed = true;
                for (const part of parts) {
                  if (part.type === "text") {
                    nextChildren.push({ type: "text", value: part.value });
                  } else {
                    nextChildren.push(buildInlineBadgeMdastNode(part.data));
                  }
                }
                i = endIdx;
                continue;
              }
            }
          }

          const parts = splitInlineBadges(child.value);
          if (parts) {
            changed = true;
            for (const part of parts) {
              if (part.type === "text") {
                nextChildren.push({ type: "text", value: part.value });
              } else {
                nextChildren.push(buildInlineBadgeMdastNode(part.data));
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
  .use(rehypeStringify);

export async function renderPostMarkdown(markdown: string): Promise<RenderedMarkdown> {
  const file = await processor.process(markdown);
  const headings = Array.isArray(file.data.headings) ? (file.data.headings as TocHeading[]) : [];
  return {
    html: String(file),
    headings,
  };
}

export default async function md2html(markdown: string): Promise<string> {
  const { html } = await renderPostMarkdown(markdown);
  return html;
}
