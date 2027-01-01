"use client";

import {
  InputRule,
  Node,
  NodeViewWrapper,
  PasteRule,
  ReactNodeViewRenderer,
  mergeAttributes,
  type Editor,
  type ReactNodeViewProps,
} from "@tiptap/react";
import {
  findNextInlineBadgeStart,
  getBadgeHref,
  matchInlineBadgeAt,
  serializeInlineBadge,
  validateInlineBadge,
  type InlineBadgeData,
  type InlineBadgeKind,
} from "@/lib/inline-badges";
import { InlineBadgePill } from "@/components/editor/InlineBadgeRenderer";

export type InlineBadgeOptions = {
  onClick?: (data: InlineBadgeData, pos: number) => void;
};

type BadgeNodeAttrs = {
  kind: InlineBadgeKind;
  label: string;
  user: string;
  repo: string;
  href: string;
  icon: string;
};

export function dataToNodeAttrs(data: InlineBadgeData): BadgeNodeAttrs {
  if (data.kind === "gh") {
    return { kind: "gh", label: data.label, user: data.user, repo: "", href: "", icon: "" };
  }
  if (data.kind === "gh-repo") {
    return { kind: "gh-repo", label: data.label, user: "", repo: data.repo, href: "", icon: "" };
  }
  return {
    kind: "badge",
    label: data.label,
    user: "",
    repo: "",
    href: data.href,
    icon: data.icon ?? "",
  };
}

function nodeAttrsToData(attrs: Record<string, unknown> | undefined): InlineBadgeData | null {
  if (!attrs) return null;
  const kind = attrs.kind;
  const label = typeof attrs.label === "string" ? attrs.label : "";

  if (kind === "gh") {
    const user = typeof attrs.user === "string" ? attrs.user : "";
    return validateInlineBadge({ kind: "gh", user, label });
  }
  if (kind === "gh-repo") {
    const repo = typeof attrs.repo === "string" ? attrs.repo : "";
    return validateInlineBadge({ kind: "gh-repo", repo, label });
  }
  if (kind === "badge") {
    const href = typeof attrs.href === "string" ? attrs.href : "";
    const icon =
      typeof attrs.icon === "string" && attrs.icon.trim() ? attrs.icon.trim() : undefined;
    return validateInlineBadge({ kind: "badge", label, href, icon });
  }
  return null;
}

export function insertInlineBadgeInEditor(editor: Editor, data: InlineBadgeData): boolean {
  const validated = validateInlineBadge(data);
  if (!validated) return false;
  return editor
    .chain()
    .focus()
    .insertContent({
      type: "inlineBadge",
      attrs: dataToNodeAttrs(validated),
    })
    .run();
}

export function updateInlineBadgeInEditor(
  editor: Editor,
  data: InlineBadgeData,
  pos: number,
): boolean {
  const validated = validateInlineBadge(data);
  if (!validated) return false;
  return editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const node = tr.doc.nodeAt(pos);
      const badgeType = state.schema.nodes.inlineBadge;
      if (!node || !badgeType || node.type !== badgeType) return false;
      tr.setNodeMarkup(pos, badgeType, dataToNodeAttrs(validated));
      return true;
    })
    .run();
}

export function deleteInlineBadgeInEditor(editor: Editor, pos: number): boolean {
  return editor
    .chain()
    .focus()
    .command(({ tr, state }) => {
      const node = tr.doc.nodeAt(pos);
      const badgeType = state.schema.nodes.inlineBadge;
      if (!node || !badgeType || node.type !== badgeType) return false;
      tr.delete(pos, pos + node.nodeSize);
      return true;
    })
    .run();
}

function InlineBadgeNodeView({ node, getPos, selected, extension }: ReactNodeViewProps) {
  const data = nodeAttrsToData(node.attrs);
  if (!data) return null;

  const href = getBadgeHref(data);
  const onClick = (extension.options as InlineBadgeOptions).onClick;

  return (
    <NodeViewWrapper
      as="span"
      className={`bh-inline-badge-node ${selected ? "is-selected" : ""}`}
      contentEditable={false}
    >
      <InlineBadgePill
        data={data}
        title={href}
        onClick={(event) => {
          event.preventDefault();
          event.stopPropagation();
          const pos = typeof getPos === "function" ? getPos() : undefined;
          if (typeof pos === "number") {
            onClick?.(data, pos);
          }
        }}
      />
    </NodeViewWrapper>
  );
}

const INPUT_RULE_FINDER = (text: string) => {
  const lastChar = text[text.length - 1];
  if (lastChar !== "]" && lastChar !== "}") return null;

  let searchFrom = 0;
  let lastMatch: ReturnType<typeof matchInlineBadgeAt> = null;
  while (searchFrom < text.length) {
    const idx = findNextInlineBadgeStart(text, searchFrom);
    if (idx === -1) break;
    const matched = matchInlineBadgeAt(text, idx);
    if (matched && matched.end === text.length) {
      lastMatch = matched;
      break;
    }
    searchFrom = idx + 1;
  }

  if (!lastMatch) return null;
  return {
    index: lastMatch.start,
    text: lastMatch.raw,
    data: { badge: lastMatch.data },
  };
};

const PASTE_RULE_FINDER = (text: string) => {
  const matches: Array<{ index: number; text: string; data: { badge: InlineBadgeData } }> = [];
  let searchFrom = 0;
  while (searchFrom < text.length) {
    const idx = findNextInlineBadgeStart(text, searchFrom);
    if (idx === -1) break;
    const matched = matchInlineBadgeAt(text, idx);
    if (matched) {
      matches.push({
        index: matched.start,
        text: matched.raw,
        data: { badge: matched.data },
      });
      searchFrom = matched.end;
    } else {
      searchFrom = idx + 1;
    }
  }
  return matches.length > 0 ? matches : null;
};

export const InlineBadgeExtension = Node.create<InlineBadgeOptions>({
  name: "inlineBadge",
  group: "inline",
  inline: true,
  atom: true,
  selectable: true,

  addOptions() {
    return {
      onClick: undefined,
    };
  },

  addAttributes() {
    return {
      kind: {
        default: "badge",
        parseHTML: (el) => el.getAttribute("data-inline-badge") ?? "badge",
        renderHTML: (attrs) => ({ "data-inline-badge": attrs.kind }),
      },
      label: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-badge-label") ?? el.textContent ?? "",
        renderHTML: (attrs) => ({ "data-badge-label": attrs.label }),
      },
      user: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-badge-user") ?? "",
        renderHTML: (attrs) => (attrs.user ? { "data-badge-user": attrs.user } : {}),
      },
      repo: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-badge-repo") ?? "",
        renderHTML: (attrs) => (attrs.repo ? { "data-badge-repo": attrs.repo } : {}),
      },
      href: {
        default: "",
        parseHTML: (el) => el.getAttribute("href") ?? "",
        renderHTML: (attrs) => (attrs.href ? { href: attrs.href } : {}),
      },
      icon: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-badge-icon") ?? "",
        renderHTML: (attrs) => (attrs.icon ? { "data-badge-icon": attrs.icon } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: "a[data-inline-badge]" }, { tag: "span[data-inline-badge]" }];
  },

  renderHTML({ HTMLAttributes }) {
    const data = nodeAttrsToData(HTMLAttributes);
    const label = data ? data.label : String(HTMLAttributes["data-badge-label"] ?? "");
    return ["span", mergeAttributes(HTMLAttributes, { class: "post-inline-badge" }), label];
  },

  markdownTokenizer: {
    name: "inlineBadge",
    level: "inline",
    start: (src: string) => findNextInlineBadgeStart(src),
    tokenize: (src: string) => {
      const matched = matchInlineBadgeAt(src, 0);
      if (!matched) return undefined;
      return {
        type: "inlineBadge",
        raw: matched.raw,
        badge: matched.data,
      };
    },
  },

  parseMarkdown: (token) => {
    const raw = (token as { badge?: InlineBadgeData }).badge;
    if (!raw) return [];
    const validated = validateInlineBadge(raw);
    if (!validated) return [];
    return {
      type: "inlineBadge",
      attrs: dataToNodeAttrs(validated),
    };
  },

  renderMarkdown: (node) => {
    const data = nodeAttrsToData(node.attrs);
    return data ? serializeInlineBadge(data) : "";
  },

  addInputRules() {
    return [
      new InputRule({
        find: INPUT_RULE_FINDER,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.spec.code) return null;
          if (state.schema.marks.code && state.schema.marks.code.isInSet($from.marks())) {
            return null;
          }
          const badge = (match.data as { badge?: InlineBadgeData } | undefined)?.badge;
          if (!badge) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create(dataToNodeAttrs(badge)));
        },
      }),
    ];
  },

  addPasteRules() {
    return [
      new PasteRule({
        find: PASTE_RULE_FINDER,
        handler: ({ state, range, match }) => {
          const $from = state.doc.resolve(range.from);
          if ($from.parent.type.spec.code) return null;
          if (state.schema.marks.code && state.schema.marks.code.isInSet($from.marks())) {
            return null;
          }
          const badge = (match.data as { badge?: InlineBadgeData } | undefined)?.badge;
          if (!badge) return null;
          state.tr.replaceWith(range.from, range.to, this.type.create(dataToNodeAttrs(badge)));
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineBadgeNodeView);
  },
});
