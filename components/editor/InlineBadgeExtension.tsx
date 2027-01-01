"use client";

import { NodeSelection, Plugin, PluginKey } from "@tiptap/pm/state";
import type { EditorView } from "@tiptap/pm/view";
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
  parseAutoBadgeFromClipboard,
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
  appId: string;
  href: string;
  icon: string;
};

export function dataToNodeAttrs(data: InlineBadgeData): BadgeNodeAttrs {
  if (data.kind === "gh") {
    return {
      kind: "gh",
      label: data.label,
      user: data.user,
      repo: "",
      appId: "",
      href: "",
      icon: "",
    };
  }
  if (data.kind === "gh-repo") {
    return {
      kind: "gh-repo",
      label: data.label,
      user: "",
      repo: data.repo,
      appId: "",
      href: "",
      icon: "",
    };
  }
  if (data.kind === "steam") {
    return {
      kind: "steam",
      label: data.label,
      user: "",
      repo: "",
      appId: data.appId,
      href: "",
      icon: "",
    };
  }
  if (data.kind === "music" || data.kind === "movie" || data.kind === "book") {
    return {
      kind: data.kind,
      label: data.label,
      user: "",
      repo: "",
      appId: "",
      href: data.url,
      icon: "",
    };
  }
  return {
    kind: "badge",
    label: data.label,
    user: "",
    repo: "",
    appId: "",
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
  if (kind === "steam") {
    const appId = typeof attrs.appId === "string" ? attrs.appId : "";
    return validateInlineBadge({ kind: "steam", appId, label });
  }
  if (kind === "music") {
    const url = typeof attrs.href === "string" ? attrs.href : "";
    return validateInlineBadge({ kind: "music", url, label });
  }
  if (kind === "movie") {
    const url = typeof attrs.href === "string" ? attrs.href : "";
    return validateInlineBadge({ kind: "movie", url, label });
  }
  if (kind === "book") {
    const url = typeof attrs.href === "string" ? attrs.href : "";
    return validateInlineBadge({ kind: "book", url, label });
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
        tooltip={href}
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

export function handleInlineBadgePaste(view: EditorView, event: ClipboardEvent): boolean {
  const clipboard = event.clipboardData;
  if (!clipboard) return false;

  // Let image upload handlers take precedence when files contain images.
  if (clipboard.files && clipboard.files.length > 0) {
    const hasImage = Array.from(clipboard.files).some((file) => file.type.startsWith("image/"));
    if (hasImage) return false;
  }

  const badgeType = view.state.schema.nodes.inlineBadge;
  if (!badgeType) return false;

  const { selection, doc } = view.state;
  if (!selection.empty) {
    // Allow replacing an existing selected badge/node, replacing a full single-line input (Ctrl+A),
    // or replacing a selected URL; preserve standard link-on-paste when wrapping arbitrary text.
    const isNodeSel = selection instanceof NodeSelection;
    const isFullSingleParagraph =
      doc.childCount === 1 && selection.from <= 1 && selection.to >= doc.content.size - 1;
    const selectedText = doc.textBetween(selection.from, selection.to, " ").trim();
    const isReplacingUrl = /^https?:\/\/\S+$/i.test(selectedText);
    if (!isNodeSel && !isFullSingleParagraph && !isReplacingUrl) {
      return false;
    }
  }

  // Never auto-convert inside code blocks or inline code spans.
  const { $from } = selection;
  if ($from.parent.type.spec.code) return false;
  const codeMark = view.state.schema.marks.code;
  if (codeMark) {
    const activeMarks = view.state.storedMarks ?? $from.marks();
    if (codeMark.isInSet(activeMarks)) return false;
  }

  const plainText = clipboard.getData("text/plain") ?? "";
  const htmlText = clipboard.getData("text/html") ?? "";
  const badge = parseAutoBadgeFromClipboard(plainText, htmlText);
  if (!badge) return false;

  event.preventDefault();
  const badgeNode = badgeType.create(dataToNodeAttrs(badge));
  const tr = view.state.tr.replaceSelectionWith(badgeNode, false).scrollIntoView();
  view.dispatch(tr);
  return true;
}

export const InlineBadgeExtension = Node.create<InlineBadgeOptions>({
  name: "inlineBadge",
  priority: 1000,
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
      appId: {
        default: "",
        parseHTML: (el) =>
          el.getAttribute("data-badge-appid") ?? el.getAttribute("data-steam-appid") ?? "",
        renderHTML: (attrs) => (attrs.appId ? { "data-badge-appid": attrs.appId } : {}),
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

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey("inlineBadgeAutoPaste"),
        props: {
          handlePaste(view, event) {
            return handleInlineBadgePaste(view, event);
          },
        },
      }),
    ];
  },

  addNodeView() {
    return ReactNodeViewRenderer(InlineBadgeNodeView);
  },
});
