import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeKatex from "rehype-katex";
import rehypeShiki, { type RehypeShikiOptions } from "@shikijs/rehype";
import rehypeStringify from "rehype-stringify";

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

const processor = unified()
  .use(remarkParse)
  .use(remarkGfm)
  .use(remarkMath)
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
