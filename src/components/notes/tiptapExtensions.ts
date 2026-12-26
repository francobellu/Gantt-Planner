import { type Editor, Extension, Node, mergeAttributes } from '@tiptap/core';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view';
import type { FreeNoteMentionEntityType } from '../../types/notes';
import { InlineRichToken, tokenizeRichInlineText } from '../../utils/dateDetector';
import {
  findTextMatchesForTerms,
  type SearchPositiveTerm,
} from '../../utils/universalSearchEngine';

export type CalloutTone = 'info' | 'warning' | 'success' | 'neutral';

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    callout: {
      setCallout: (attrs?: { tone?: CalloutTone; emoji?: string }) => ReturnType;
      toggleCallout: (attrs?: { tone?: CalloutTone; emoji?: string }) => ReturnType;
    };
    ganttMention: {
      insertGanttMention: (attrs: {
        id: string;
        entityType: FreeNoteMentionEntityType;
        label: string;
        code?: string;
      }) => ReturnType;
    };
    indentCollapsible: {
      toggleCurrentIndentCollapse: () => ReturnType;
      setCurrentIndentCollapsed: (collapsed: boolean) => ReturnType;
      setAllIndentCollapsed: (collapsed: boolean) => ReturnType;
    };
    searchHighlight: {
      setSearchHighlights: (
        terms: readonly SearchPositiveTerm[],
        activeMatchIdx: number
      ) => ReturnType;
    };
  }
}

export const CalloutNode = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,

  addAttributes() {
    return {
      tone: {
        default: 'info' as CalloutTone,
        parseHTML: (element) =>
          (element.getAttribute('data-tone') as CalloutTone) || 'info',
        renderHTML: (attributes) => ({
          'data-tone': attributes.tone || 'info',
        }),
      },
      emoji: {
        default: '💡',
        parseHTML: (element) => element.getAttribute('data-emoji') || '💡',
        renderHTML: (attributes) => ({
          'data-emoji': attributes.emoji || '💡',
        }),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'div[data-type="callout"]' }];
  },

  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'callout',
        class: 'notion-callout',
      }),
      0,
    ];
  },

  addCommands() {
    return {
      setCallout:
        (attrs) =>
        ({ commands }) => {
          return commands.wrapIn(this.name, attrs);
        },
      toggleCallout:
        (attrs) =>
        ({ commands }) => {
          return commands.toggleWrap(this.name, attrs);
        },
    };
  },

  addKeyboardShortcuts() {
    return {
      Enter: () => {
        const { state } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty) return false;
        for (let d = $from.depth; d > 0; d -= 1) {
          if ($from.node(d).type.name === this.name) {
            const isLastChild = $from.index(d) === $from.node(d).childCount - 1;
            const isEmptyParagraph =
              $from.parent.type.name === 'paragraph' && $from.parent.content.size === 0;
            if (isLastChild && isEmptyParagraph && $from.node(d).childCount > 1) {
              return this.editor.commands.lift(this.name);
            }
            break;
          }
        }
        return false;
      },
    };
  },
});

export const GanttMentionNode = Node.create({
  name: 'ganttMention',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      id: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-entity-id') || '',
        renderHTML: (attributes) => ({ 'data-entity-id': attributes.id }),
      },
      entityType: {
        default: 'task' as FreeNoteMentionEntityType,
        parseHTML: (element) =>
          (element.getAttribute('data-entity-type') as FreeNoteMentionEntityType) || 'task',
        renderHTML: (attributes) => ({ 'data-entity-type': attributes.entityType }),
      },
      label: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-label') || element.textContent || '',
        renderHTML: (attributes) => ({ 'data-label': attributes.label }),
      },
      code: {
        default: '',
        parseHTML: (element) => element.getAttribute('data-code') || '',
        renderHTML: (attributes) => (attributes.code ? { 'data-code': attributes.code } : {}),
      },
    };
  },

  parseHTML() {
    return [{ tag: 'span[data-type="gantt-mention"]' }];
  },

  renderHTML({ node, HTMLAttributes }) {
    const code = typeof node.attrs.code === 'string' ? node.attrs.code.trim() : '';
    const label = typeof node.attrs.label === 'string' ? node.attrs.label.trim() : '';
    const displayText = code ? `@${code} · ${label}` : `@${label}`;
    return [
      'span',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'gantt-mention',
        'data-mention-clickable': 'true',
        class: 'gantt-mention-chip',
        contenteditable: 'false',
      }),
      displayText,
    ];
  },

  renderText({ node }) {
    const code = typeof node.attrs.code === 'string' ? node.attrs.code.trim() : '';
    const label = typeof node.attrs.label === 'string' ? node.attrs.label.trim() : '';
    return code ? `@${code} ${label}` : `@${label}`;
  },

  addCommands() {
    return {
      insertGanttMention:
        (attrs) =>
        ({ commands }) => {
          return commands.insertContent([
            { type: this.name, attrs },
            { type: 'text', text: ' ' },
          ]);
        },
    };
  },
});

const MAX_INDENT_LEVEL = 6;
const INDENT_STEP_PX = 24;
const BLOCK_INDENT_TYPES = new Set(['paragraph', 'heading', 'blockquote', 'callout', 'table']);
const LIST_CONTAINER_TYPES = new Set(['bulletList', 'orderedList', 'taskList']);
const COLLAPSIBLE_NODE_TYPES = new Set(['paragraph', 'heading', 'listItem', 'taskItem']);

function parseCssMarginIndentLevel(element: HTMLElement): number {
  if (element.closest?.('li')) {
    return 0;
  }
  const rawData = element.getAttribute('data-indent');
  if (rawData) {
    const parsed = parseInt(rawData, 10);
    if (Number.isFinite(parsed) && parsed > 0) {
      return Math.min(MAX_INDENT_LEVEL, parsed);
    }
  }
  const tag = element.tagName?.toLowerCase() || '';
  if ((tag === 'ul' || tag === 'ol') && element.parentElement?.tagName?.toLowerCase() === 'li') {
    return 0;
  }
  const style = element.getAttribute('style') || '';
  const match = style.match(/(?:^|;)\s*(?:margin-left|mso-margin-left-alt)\s*:\s*([^;]+)/i);
  if (!match) return 0;
  const valMatch = match[1].trim().match(/^(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|in|rem|em)?$/i);
  if (!valMatch) return 0;
  const num = Number(valMatch[1]);
  if (!Number.isFinite(num) || num <= 0) return 0;
  const unit = (valMatch[2] || 'px').toLowerCase();
  const px =
    unit === 'pt'
      ? num * (96 / 72)
      : unit === 'in'
      ? num * 96
      : unit === 'rem' || unit === 'em'
      ? num * 16
      : num;
  if (px < 16) return 0;
  return Math.min(MAX_INDENT_LEVEL, Math.max(1, Math.round(px / 28)));
}

function adjustSelectionBlockIndent(editor: Editor, delta: 1 | -1): boolean {
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;

  // Map collapsed top-level parents to their descendant node positions so indenting
  // a collapsed parent moves its entire hidden subtree along with it.
  const layout = computeIndentCollapseLayout(state.doc);
  const collapsedChildrenByParentPos = new Map<number, number[]>();
  for (const p of layout.parents) {
    if (p.collapsed && p.kind === 'block') {
      collapsedChildrenByParentPos.set(
        p.pos,
        p.childRanges.map((r) => r.from)
      );
    }
  }

  const targetPositions = new Set<number>();

  state.doc.nodesBetween(from, to, (node, pos) => {
    const isBlock = BLOCK_INDENT_TYPES.has(node.type.name);
    const isList = LIST_CONTAINER_TYPES.has(node.type.name);
    if (!isBlock && !isList) {
      return;
    }
    const $pos = state.doc.resolve(pos);
    const parentName = $pos.parent.type.name;
    if (parentName === 'listItem' || parentName === 'taskItem') {
      return false;
    }
    if ((node.type.name === 'blockquote' || node.type.name === 'callout') && $pos.depth > 0) {
      return false;
    }
    targetPositions.add(pos);
    const collapsedDesc = collapsedChildrenByParentPos.get(pos);
    if (collapsedDesc) {
      for (const childPos of collapsedDesc) {
        targetPositions.add(childPos);
      }
    }
    // Do not recurse into list containers — their list items stay aligned inside the list
    if (isList) {
      return false;
    }
  });

  const sortedPositions = Array.from(targetPositions).sort((a, b) => a - b);
  for (const pos of sortedPositions) {
    const node = state.doc.nodeAt(pos);
    if (!node) continue;
    if (!BLOCK_INDENT_TYPES.has(node.type.name) && !LIST_CONTAINER_TYPES.has(node.type.name)) {
      continue;
    }
    const current = typeof node.attrs.indent === 'number' ? node.attrs.indent : 0;
    const next = Math.max(0, Math.min(MAX_INDENT_LEVEL, current + delta));
    if (next !== current) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      changed = true;
    }
  }

  if (!changed) return false;
  view.dispatch(tr.scrollIntoView());
  return true;
}

function findEnclosingTopLevelListPos(state: Editor['state']): {
  pos: number;
  node: ProseMirrorNode;
  isNestedInsideListItem: boolean;
} | null {
  const { $from } = state.selection;
  let listItemCount = 0;
  let topListDepth = -1;
  for (let d = $from.depth; d >= 1; d -= 1) {
    const name = $from.node(d).type.name;
    if (name === 'listItem' || name === 'taskItem') {
      listItemCount += 1;
    } else if (LIST_CONTAINER_TYPES.has(name)) {
      topListDepth = d;
    }
  }
  if (topListDepth < 1) return null;
  return {
    pos: $from.before(topListDepth),
    node: $from.node(topListDepth),
    isNestedInsideListItem: listItemCount > 1,
  };
}

function getSelectionListEffectiveIndent(state: Editor['state']): {
  effectiveIndent: number;
  listItemDepth: number;
  isAtFirstChildStart: boolean;
} | null {
  const { $from } = state.selection;
  let listItemCount = 0;
  let nearestListItemDepth = -1;
  let outerListIndent = 0;
  for (let d = $from.depth; d >= 1; d -= 1) {
    const node = $from.node(d);
    const name = node.type.name;
    if (name === 'listItem' || name === 'taskItem') {
      listItemCount += 1;
      if (nearestListItemDepth === -1) nearestListItemDepth = d;
    } else if (LIST_CONTAINER_TYPES.has(name)) {
      outerListIndent = getBlockIndentLevel(node);
    }
  }
  if (nearestListItemDepth === -1 || listItemCount === 0) return null;
  const isAtFirstChildStart =
    $from.parentOffset === 0 && $from.index(nearestListItemDepth) === 0;
  return {
    effectiveIndent: Math.min(MAX_INDENT_LEVEL, outerListIndent + (listItemCount - 1)),
    listItemDepth: nearestListItemDepth,
    isAtFirstChildStart,
  };
}

/**
 * Unwraps the selected list item(s) out of bullet/ordered/task lists into plain blocks,
 * preserving each item's effective visual indentation (`outerListIndent + nestingDepth`)
 * as `data-indent` while keeping unselected sibling/descendant items as lists at their
 * original indentation levels.
 */
export function unwrapSelectionFromListPreservingIndent(
  editor: Editor,
  options?: { forceParagraph?: boolean }
): boolean {
  const { state, view } = editor;
  const { from, to, empty } = state.selection;
  const $from = state.doc.resolve(from);
  const $to = state.doc.resolve(to);
  const paragraphType = state.schema.nodes.paragraph;
  if (!paragraphType) return false;

  // Walk up above ALL enclosing list wrappers to find the enclosing non-list container (doc, detailsContent, callout, etc.)
  let outermostListDepth = -1;
  for (let d = $from.depth; d >= 1; d -= 1) {
    const name = $from.node(d).type.name;
    if (LIST_CONTAINER_TYPES.has(name) || name === 'listItem' || name === 'taskItem') {
      outermostListDepth = d;
    }
  }
  for (let d = $to.depth; d >= 1; d -= 1) {
    const name = $to.node(d).type.name;
    if (LIST_CONTAINER_TYPES.has(name) || name === 'listItem' || name === 'taskItem') {
      outermostListDepth = outermostListDepth === -1 ? d : Math.min(outermostListDepth, d);
    }
  }
  let containerDepth =
    outermostListDepth > 0
      ? outermostListDepth - 1
      : Math.max(0, Math.min($from.depth, $to.depth) - 1);
  while (containerDepth > 0 && $from.before(containerDepth) !== $to.before(containerDepth)) {
    containerDepth -= 1;
  }

  const containerNode = containerDepth === 0 ? state.doc : $from.node(containerDepth);
  const containerContentStart = containerDepth === 0 ? 0 : $from.start(containerDepth);

  type Segment =
    | { kind: 'unwrapped'; block: ProseMirrorNode; cursorOffset?: number }
    | {
        kind: 'kept-item';
        listType: ProseMirrorNode['type'];
        listAttrs: Record<string, unknown>;
        liType: ProseMirrorNode['type'];
        liAttrs: Record<string, unknown>;
        header: ProseMirrorNode;
        extraBlocks: ProseMirrorNode[];
        depth: number;
      };

  const buildListsFromKeptRun = (
    run: Array<Extract<Segment, { kind: 'kept-item' }>>,
    baseIndent: number
  ): ProseMirrorNode[] => {
    if (run.length === 0) return [];
    const minDepth = Math.min(...run.map((r) => r.depth));
    const levels: number[] = new Array(run.length).fill(0);
    levels[0] = 0;
    for (let i = 1; i < run.length; i += 1) {
      const rawRel = Math.max(0, run[i].depth - minDepth);
      levels[i] = Math.min(rawRel, levels[i - 1] + 1);
    }

    const buildAtLevel = (
      startIdx: number,
      level: number
    ): { list: ProseMirrorNode; nextIdx: number } => {
      const items: ProseMirrorNode[] = [];
      let idx = startIdx;
      const firstEntry = run[startIdx];
      while (idx < run.length && levels[idx] >= level) {
        if (levels[idx] > level && items.length > 0) {
          const sub = buildAtLevel(idx, level + 1);
          const prevLi = items[items.length - 1];
          items[items.length - 1] = prevLi.type.create(
            prevLi.attrs,
            prevLi.content.append(Fragment.from(sub.list))
          );
          idx = sub.nextIdx;
        } else {
          const entry = run[idx];
          const cleanHeader = entry.header.type.create(
            { ...entry.header.attrs, indent: 0 },
            entry.header.content,
            entry.header.marks
          );
          items.push(entry.liType.create(entry.liAttrs, [cleanHeader, ...entry.extraBlocks]));
          idx += 1;
        }
      }
      const listAttrs =
        level === 0
          ? {
              ...firstEntry.listAttrs,
              indent: Math.min(MAX_INDENT_LEVEL, baseIndent + minDepth),
            }
          : { ...firstEntry.listAttrs, indent: 0 };
      return { list: firstEntry.listType.create(listAttrs, items), nextIdx: idx };
    };

    const result: ProseMirrorNode[] = [];
    let cursor = 0;
    while (cursor < run.length) {
      const built = buildAtLevel(cursor, 0);
      result.push(built.list);
      cursor = built.nextIdx;
    }
    return result;
  };

  const tr = state.tr;
  let anyUnwrapped = false;
  let firstUnwrappedStart = -1;
  let lastUnwrappedEnd = -1;
  let singleCursorTarget = -1;

  // Iterate top-level children of container in reverse so replacements don't invalidate earlier positions
  const containerChildren: Array<{ node: ProseMirrorNode; pos: number; end: number }> = [];
  let offset = containerContentStart;
  for (let i = 0; i < containerNode.childCount; i += 1) {
    const ch = containerNode.child(i);
    containerChildren.push({ node: ch, pos: offset, end: offset + ch.nodeSize });
    offset += ch.nodeSize;
  }

  const replacements: Array<{
    from: number;
    to: number;
    nodes: ProseMirrorNode[];
    firstUnwrappedIdx: number;
    lastUnwrappedIdx: number;
    singleCursorIdx: number;
    singleCursorOffset: number;
  }> = [];

  for (const childEntry of containerChildren) {
    const { node: topList, pos: topListPos, end: topListEnd } = childEntry;
    if (!LIST_CONTAINER_TYPES.has(topList.type.name)) continue;
    const overlapsList = empty
      ? from >= topListPos && from <= topListEnd
      : topListEnd > from && topListPos < to;
    if (!overlapsList) continue;

    const baseIndent = getBlockIndentLevel(topList);
    const segments: Segment[] = [];
    let listHasUnwrapped = false;

    const walkList = (listNode: ProseMirrorNode, listPos: number, depth: number) => {
      let liOffset = listPos + 1;
      for (let i = 0; i < listNode.childCount; i += 1) {
        const li = listNode.child(i);
        const liPos = liOffset;
        liOffset += li.nodeSize;
        if (li.type.name !== 'listItem' && li.type.name !== 'taskItem') continue;

        const firstChild = li.firstChild;
        if (!firstChild) continue;
        const firstChildFrom = liPos + 1;
        const firstChildTo = firstChildFrom + firstChild.nodeSize;

        const headerSelected = empty
          ? from >= firstChildFrom && from <= firstChildTo
          : firstChildTo > from && firstChildFrom < to;

        const extraNonListBlocks: ProseMirrorNode[] = [];
        const nestedLists: Array<{ node: ProseMirrorNode; pos: number }> = [];
        let subOffset = firstChildTo;
        for (let j = 1; j < li.childCount; j += 1) {
          const sub = li.child(j);
          const subPos = subOffset;
          subOffset += sub.nodeSize;
          if (LIST_CONTAINER_TYPES.has(sub.type.name)) {
            nestedLists.push({ node: sub, pos: subPos });
          } else {
            extraNonListBlocks.push(sub);
          }
        }

        if (headerSelected) {
          listHasUnwrapped = true;
          const targetIndent = Math.min(MAX_INDENT_LEVEL, baseIndent + depth);
          const targetType =
            options?.forceParagraph || !BLOCK_INDENT_TYPES.has(firstChild.type.name)
              ? paragraphType
              : firstChild.type;
          const nextAttrs =
            targetType === paragraphType
              ? { indent: targetIndent, collapsed: false }
              : { ...firstChild.attrs, indent: targetIndent, collapsed: false };
          const unwrappedHeader = targetType.create(
            nextAttrs,
            firstChild.content,
            firstChild.marks
          );
          const cursorOffset = empty
            ? Math.max(0, Math.min(from - (firstChildFrom + 1), unwrappedHeader.content.size))
            : undefined;
          segments.push({ kind: 'unwrapped', block: unwrappedHeader, cursorOffset });

          for (const extra of extraNonListBlocks) {
            if (BLOCK_INDENT_TYPES.has(extra.type.name)) {
              const extraIndent = Math.min(MAX_INDENT_LEVEL, targetIndent + 1);
              segments.push({
                kind: 'unwrapped',
                block: extra.type.create(
                  { ...extra.attrs, indent: extraIndent },
                  extra.content,
                  extra.marks
                ),
              });
            } else {
              segments.push({ kind: 'unwrapped', block: extra });
            }
          }
        } else {
          segments.push({
            kind: 'kept-item',
            listType: listNode.type,
            listAttrs: { ...listNode.attrs },
            liType: li.type,
            liAttrs: { ...li.attrs },
            header: firstChild,
            extraBlocks: extraNonListBlocks,
            depth,
          });
        }

        for (const sub of nestedLists) {
          walkList(sub.node, sub.pos, depth + 1);
        }
      }
    };

    walkList(topList, topListPos, 0);
    if (!listHasUnwrapped) continue;

    anyUnwrapped = true;
    const rebuiltNodes: ProseMirrorNode[] = [];
    let pendingKept: Array<Extract<Segment, { kind: 'kept-item' }>> = [];
    let firstUnwrappedIdx = -1;
    let lastUnwrappedIdx = -1;
    let singleCursorIdx = -1;
    let singleCursorOffset = 0;

    const flushKept = () => {
      if (pendingKept.length === 0) return;
      rebuiltNodes.push(...buildListsFromKeptRun(pendingKept, baseIndent));
      pendingKept = [];
    };

    for (const seg of segments) {
      if (seg.kind === 'kept-item') {
        pendingKept.push(seg);
      } else {
        flushKept();
        const idx = rebuiltNodes.length;
        if (firstUnwrappedIdx === -1) firstUnwrappedIdx = idx;
        lastUnwrappedIdx = idx;
        if (typeof seg.cursorOffset === 'number' && singleCursorIdx === -1) {
          singleCursorIdx = idx;
          singleCursorOffset = seg.cursorOffset;
        }
        rebuiltNodes.push(seg.block);
      }
    }
    flushKept();

    replacements.push({
      from: topListPos,
      to: topListEnd,
      nodes: rebuiltNodes,
      firstUnwrappedIdx,
      lastUnwrappedIdx,
      singleCursorIdx,
      singleCursorOffset,
    });
  }

  if (!anyUnwrapped || replacements.length === 0) return false;

  for (let i = replacements.length - 1; i >= 0; i -= 1) {
    const rep = replacements[i];
    tr.replaceWith(rep.from, rep.to, Fragment.fromArray(rep.nodes));
  }

  // Compute selection positions in the updated document
  const firstRep = replacements[0];
  const lastRep = replacements[replacements.length - 1];
  const mappedFirstBase = tr.mapping.map(firstRep.from, -1);
  let acc = mappedFirstBase;
  for (let i = 0; i < firstRep.nodes.length; i += 1) {
    const n = firstRep.nodes[i];
    if (i === firstRep.firstUnwrappedIdx) {
      firstUnwrappedStart = acc + 1;
    }
    if (i === firstRep.singleCursorIdx) {
      singleCursorTarget = acc + 1 + firstRep.singleCursorOffset;
    }
    acc += n.nodeSize;
  }

  const mappedLastBase = tr.mapping.map(lastRep.from, -1);
  let accLast = mappedLastBase;
  for (let i = 0; i < lastRep.nodes.length; i += 1) {
    const n = lastRep.nodes[i];
    if (i === lastRep.lastUnwrappedIdx) {
      lastUnwrappedEnd = accLast + n.nodeSize - 1;
    }
    accLast += n.nodeSize;
  }

  try {
    if (empty && singleCursorTarget >= 0) {
      const safePos = Math.max(1, Math.min(singleCursorTarget, tr.doc.content.size));
      tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
    } else if (firstUnwrappedStart >= 0 && lastUnwrappedEnd >= firstUnwrappedStart) {
      const safeFrom = Math.max(1, Math.min(firstUnwrappedStart, tr.doc.content.size));
      const safeTo = Math.max(safeFrom, Math.min(lastUnwrappedEnd, tr.doc.content.size));
      tr.setSelection(TextSelection.create(tr.doc, safeFrom, safeTo));
    }
  } catch {
    // ignore selection fallback
  }

  view.dispatch(tr.scrollIntoView());
  return true;
}

/**
 * Toggles bulletList / orderedList / taskList while preserving visual indentation:
 * - Turning OFF the active list unwraps selected items with `indent = outerListIndent + nestingDepth`.
 * - Turning ON a list delegates to TipTap (and `appendTransaction` nests relative indents cleanly).
 */
export function toggleListPreservingIndent(
  editor: Editor,
  listType: 'bulletList' | 'orderedList' | 'taskList'
): boolean {
  if (editor.isActive(listType)) {
    return unwrapSelectionFromListPreservingIndent(editor);
  }
  if (listType === 'bulletList') {
    return editor.chain().focus().toggleBulletList().run();
  }
  if (listType === 'orderedList') {
    return editor.chain().focus().toggleOrderedList().run();
  }
  return editor.chain().focus().toggleTaskList().run();
}

function adjustSelectionListIndent(editor: Editor, delta: 1 | -1): boolean {
  const { state, view } = editor;
  const enclosing = findEnclosingTopLevelListPos(state);
  if (!enclosing) return false;
  const current = typeof enclosing.node.attrs.indent === 'number' ? enclosing.node.attrs.indent : 0;
  const next = Math.max(0, Math.min(MAX_INDENT_LEVEL, current + delta));
  if (next === current) return false;
  view.dispatch(
    state.tr
      .setNodeMarkup(enclosing.pos, undefined, { ...enclosing.node.attrs, indent: next })
      .scrollIntoView()
  );
  return true;
}

/**
 * Inserts a ready-to-type Outliner collapsible block (a parent paragraph + an indented child paragraph
 * directly underneath it so the `▾` collapse triangle appears immediately).
 */
export function insertOutlinerCollapsibleBlock(
  editor: Editor,
  deleteRange?: { from: number; to: number }
): boolean {
  const { state, view } = editor;
  const { schema } = state;
  const paragraphType = schema.nodes.paragraph;
  if (!paragraphType) return false;

  const tr = state.tr;
  if (deleteRange) {
    tr.delete(deleteRange.from, deleteRange.to);
  }
  const { $from, $to } = tr.selection;
  const range = $from.blockRange($to);
  if (!range) return false;

  const curNode = tr.doc.nodeAt(range.start);
  const baseIndent = curNode ? getBlockIndentLevel(curNode) : 0;
  const childIndent = Math.min(MAX_INDENT_LEVEL, baseIndent + 1);

  const parentNode = paragraphType.create({ indent: baseIndent, collapsed: false });
  const childNode = paragraphType.create({ indent: childIndent, collapsed: false });

  tr.replaceWith(range.start, range.end, Fragment.fromArray([parentNode, childNode]));
  try {
    const safePos = Math.max(1, Math.min(range.start + 1, tr.doc.content.size));
    tr.setSelection(TextSelection.create(tr.doc, safePos));
  } catch {
    // ignore fallback
  }
  view.dispatch(tr.scrollIntoView());
  editor.commands.focus(undefined, { scrollIntoView: false });
  return true;
}

export const GanttShortcutsExtension = Extension.create({
  name: 'ganttNotesShortcuts',
  priority: 1000,

  addGlobalAttributes() {
    return [
      {
        types: [
          'paragraph',
          'heading',
          'bulletList',
          'orderedList',
          'taskList',
          'blockquote',
          'callout',
          'codeBlock',
          'table',
        ],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => parseCssMarginIndentLevel(element as HTMLElement),
            renderHTML: (attributes) => {
              const level = typeof attributes.indent === 'number' ? attributes.indent : 0;
              if (level <= 0) return {};
              const clamped = Math.min(MAX_INDENT_LEVEL, Math.max(0, level));
              return {
                'data-indent': String(clamped),
                style: `margin-left: ${clamped * INDENT_STEP_PX}px`,
              };
            },
          },
        },
      },
      {
        types: ['paragraph', 'heading', 'listItem', 'taskItem'],
        attributes: {
          collapsed: {
            default: false,
            keepOnSplit: false,
            parseHTML: (element) => element.getAttribute('data-collapsed') === 'true',
            renderHTML: (attributes) =>
              attributes.collapsed ? { 'data-collapsed': 'true' } : {},
          },
        },
      },
    ];
  },

  addKeyboardShortcuts() {
    return {
      'Control--': () => this.editor.commands.toggleStrike(),
      'Mod-Shift-s': () => this.editor.commands.toggleStrike(),
      'Control-.': () => toggleListPreservingIndent(this.editor, 'bulletList'),
      Enter: () => {
        const { $from } = this.editor.state.selection;
        if ($from.depth >= 2) {
          const grandParentName = $from.node(-1).type.name;
          if (grandParentName === 'taskItem') {
            const ok = this.editor.commands.splitListItem('taskItem');
            if (ok) {
              (this.editor.view.dom as HTMLElement & { __lastListEnterAt?: number }).__lastListEnterAt =
                Date.now();
            }
            return ok;
          }
          if (grandParentName === 'listItem') {
            const ok = this.editor.commands.splitListItem('listItem');
            if (ok) {
              (this.editor.view.dom as HTMLElement & { __lastListEnterAt?: number }).__lastListEnterAt =
                Date.now();
            }
            return ok;
          }
        }
        return false;
      },
      Tab: () => {
        if (this.editor.isActive('table')) return false;
        if (this.editor.isActive('codeBlock')) {
          this.editor.commands.insertContent('  ');
          return true;
        }
        if (this.editor.isActive('taskItem')) {
          if (!this.editor.commands.sinkListItem('taskItem')) {
            const enclosing = findEnclosingTopLevelListPos(this.editor.state);
            if (enclosing && !enclosing.isNestedInsideListItem && enclosing.node.childCount === 1) {
              adjustSelectionListIndent(this.editor, 1);
            }
          }
          return true;
        }
        if (this.editor.isActive('listItem')) {
          if (!this.editor.commands.sinkListItem('listItem')) {
            const enclosing = findEnclosingTopLevelListPos(this.editor.state);
            if (enclosing && !enclosing.isNestedInsideListItem && enclosing.node.childCount === 1) {
              adjustSelectionListIndent(this.editor, 1);
            }
          }
          return true;
        }
        adjustSelectionBlockIndent(this.editor, 1);
        return true;
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('table')) return false;
        if (this.editor.isActive('codeBlock')) {
          const { state, view } = this.editor;
          const { $from } = state.selection;
          const blockStart = $from.start();
          const relOffset = Math.max(0, state.selection.from - blockStart);
          const text = $from.parent.textContent;
          const lineStart = text.lastIndexOf('\n', Math.max(0, relOffset - 1)) + 1;
          let removeCount = 0;
          while (removeCount < 2 && text[lineStart + removeCount] === ' ') {
            removeCount += 1;
          }
          if (removeCount > 0) {
            view.dispatch(
              state.tr.delete(blockStart + lineStart, blockStart + lineStart + removeCount)
            );
          }
          return true;
        }
        if (this.editor.isActive('taskItem')) {
          const enclosing = findEnclosingTopLevelListPos(this.editor.state);
          if (
            enclosing &&
            !enclosing.isNestedInsideListItem &&
            Number(enclosing.node.attrs.indent || 0) > 0
          ) {
            adjustSelectionListIndent(this.editor, -1);
            return true;
          }
          this.editor.commands.liftListItem('taskItem');
          return true;
        }
        if (this.editor.isActive('listItem')) {
          const enclosing = findEnclosingTopLevelListPos(this.editor.state);
          if (
            enclosing &&
            !enclosing.isNestedInsideListItem &&
            Number(enclosing.node.attrs.indent || 0) > 0
          ) {
            adjustSelectionListIndent(this.editor, -1);
            return true;
          }
          this.editor.commands.liftListItem('listItem');
          return true;
        }
        adjustSelectionBlockIndent(this.editor, -1);
        return true;
      },
        Backspace: () => {
          const { state } = this.editor;
          const { $from, empty } = state.selection;
          if (!empty || $from.parentOffset !== 0) return false;
          const listInfo = getSelectionListEffectiveIndent(state);
          if (listInfo && listInfo.isAtFirstChildStart && listInfo.effectiveIndent > 0) {
            return unwrapSelectionFromListPreservingIndent(this.editor);
          }
          const name = $from.parent.type.name;
          if ((name === 'paragraph' || name === 'heading') && Number($from.parent.attrs?.indent || 0) > 0) {
            return adjustSelectionBlockIndent(this.editor, -1);
          }
          return false;
        },
      };
    },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('preventDuplicateListEnterBeforeInput'),
        props: {
          handleDOMEvents: {
            beforeinput: (view, event) => {
              const inputEvent = event as InputEvent;
              if (
                inputEvent.inputType === 'insertParagraph' ||
                inputEvent.inputType === 'insertLineBreak'
              ) {
                const lastAt =
                  (view.dom as HTMLElement & { __lastListEnterAt?: number }).__lastListEnterAt ?? 0;
                if (Date.now() - lastAt < 80) {
                  event.preventDefault();
                  return true;
                }
              }
              return false;
            },
          },
        },
      }),
      new Plugin({
        key: new PluginKey('normalizeListInnerIndents'),
        appendTransaction: (transactions, _oldState, newState) => {
          if (!transactions.some((t) => t.docChanged)) return null;

          const listReplacements: Array<{ from: number; to: number; replacement: ProseMirrorNode }> = [];
          const resetPositions: Array<{ pos: number; node: ProseMirrorNode }> = [];

          const buildNestedListFromFlatItems = (
            listNode: ProseMirrorNode,
            allowOuterIndent: boolean
          ): ProseMirrorNode | null => {
            if (listNode.childCount === 0) return null;
            const entries: Array<{
              liNode: ProseMirrorNode;
              headerNode: ProseMirrorNode;
              indent: number;
            }> = [];
            for (let i = 0; i < listNode.childCount; i += 1) {
              const li = listNode.child(i);
              if (
                (li.type.name !== 'listItem' && li.type.name !== 'taskItem') ||
                li.childCount !== 1 ||
                !li.firstChild ||
                (li.firstChild.type.name !== 'paragraph' && li.firstChild.type.name !== 'heading')
              ) {
                return null;
              }
              entries.push({
                liNode: li,
                headerNode: li.firstChild,
                indent: getBlockIndentLevel(li.firstChild),
              });
            }
            if (entries.every((e) => e.indent === 0)) return null;

            const minIndent = Math.min(...entries.map((e) => e.indent));
            const levels: number[] = new Array(entries.length).fill(0);
            levels[0] = 0;
            for (let i = 1; i < entries.length; i += 1) {
              const rawRel = Math.max(0, entries[i].indent - minIndent);
              levels[i] = Math.min(rawRel, levels[i - 1] + 1);
            }

            const buildAtLevel = (
              startIdx: number,
              level: number
            ): { list: ProseMirrorNode; nextIdx: number } => {
              const listItems: ProseMirrorNode[] = [];
              let idx = startIdx;
              while (idx < entries.length && levels[idx] >= level) {
                if (levels[idx] > level && listItems.length > 0) {
                  const sub = buildAtLevel(idx, level + 1);
                  const prevLi = listItems[listItems.length - 1];
                  listItems[listItems.length - 1] = prevLi.type.create(
                    prevLi.attrs,
                    prevLi.content.append(Fragment.from(sub.list))
                  );
                  idx = sub.nextIdx;
                } else {
                  const entry = entries[idx];
                  const cleanHeader = entry.headerNode.type.create(
                    { ...entry.headerNode.attrs, indent: 0 },
                    entry.headerNode.content,
                    entry.headerNode.marks
                  );
                  listItems.push(entry.liNode.type.create(entry.liNode.attrs, [cleanHeader]));
                  idx += 1;
                }
              }
              const listAttrs =
                level === 0
                  ? {
                      ...listNode.attrs,
                      indent: allowOuterIndent
                        ? Math.min(
                            MAX_INDENT_LEVEL,
                            Math.max(getBlockIndentLevel(listNode), minIndent)
                          )
                        : 0,
                    }
                  : { ...listNode.attrs, indent: 0 };
              return { list: listNode.type.create(listAttrs, listItems), nextIdx: idx };
            };

            return buildAtLevel(0, 0).list;
          };

          const scan = (container: ProseMirrorNode, containerContentPos: number, insideLi: boolean) => {
            let offset = containerContentPos;
            for (let i = 0; i < container.childCount; i += 1) {
              const child = container.child(i);
              const pos = offset;
              offset += child.nodeSize;
              const name = child.type.name;

              if (LIST_CONTAINER_TYPES.has(name)) {
                const converted = buildNestedListFromFlatItems(child, !insideLi);
                if (converted) {
                  listReplacements.push({ from: pos, to: pos + child.nodeSize, replacement: converted });
                  continue;
                }
                if (insideLi && getBlockIndentLevel(child) > 0) {
                  resetPositions.push({ pos, node: child });
                }
                scan(child, pos + 1, insideLi);
                continue;
              }

              if (insideLi && BLOCK_INDENT_TYPES.has(name) && getBlockIndentLevel(child) > 0) {
                resetPositions.push({ pos, node: child });
              }

              const nextInsideLi = insideLi || name === 'listItem' || name === 'taskItem';
              if (child.childCount > 0 && !child.isTextblock) {
                scan(child, pos + 1, nextInsideLi);
              }
            }
          };

          scan(newState.doc, 0, false);
          if (listReplacements.length === 0 && resetPositions.length === 0) return null;

          const tr = newState.tr;
          for (const { pos, node } of resetPositions) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: 0 });
          }
          for (let i = listReplacements.length - 1; i >= 0; i -= 1) {
            const rep = listReplacements[i];
            tr.replaceWith(rep.from, rep.to, rep.replacement);
          }
          return tr;
        },
      }),
    ];
  },
});

const NOTE_INLINE_CHIP_SPECS: Record<
  InlineRichToken['kind'],
  { prefix: string; className: string }
> = {
  date: {
    prefix: '📅',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200 font-medium text-[0.92em] leading-snug align-baseline',
  },
  release: {
    prefix: '🚀',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200 font-semibold text-[0.92em] leading-snug align-baseline',
  },
  qg: {
    prefix: '◆',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200 font-semibold text-[0.92em] leading-snug align-baseline',
  },
  hashtag: {
    prefix: '',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 font-semibold text-[0.92em] leading-snug align-baseline',
  },
};

function buildInlineChipDecorations(doc: ProseMirrorNode): DecorationSet {
  const decorations: Decoration[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'codeBlock') return false;
    if (!node.isText || !node.text) return true;
    if (node.marks.some((m) => m.type.name === 'code')) return true;

    const tokens = tokenizeRichInlineText(node.text);
    for (const tok of tokens) {
      const from = pos + tok.match.startIndex;
      const to = pos + tok.match.endIndex;
      if (to <= from) continue;
      const spec = NOTE_INLINE_CHIP_SPECS[tok.kind];
      decorations.push(
        Decoration.inline(from, to, {
          class: spec.className,
          'data-inline-chip': tok.kind,
          'data-chip-prefix': spec.prefix,
        })
      );
    }
    return true;
  });
  return DecorationSet.create(doc, decorations);
}

const inlineRichChipsPluginKey = new PluginKey<DecorationSet>('inlineRichChips');

export const InlineRichChipsExtension = Extension.create({
  name: 'inlineRichChips',

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: inlineRichChipsPluginKey,
        state: {
          init: (_, state) => buildInlineChipDecorations(state.doc),
          apply: (tr, prev) => (tr.docChanged ? buildInlineChipDecorations(tr.doc) : prev),
        },
        props: {
          decorations: (state) => inlineRichChipsPluginKey.getState(state),
        },
      }),
    ];
  },
});

export interface CollapsibleIndentParentInfo {
  pos: number;
  nodeSize: number;
  nodeType: string;
  kind: 'block' | 'listItem' | 'taskItem';
  collapsed: boolean;
  hiddenCount: number;
  widgetPos: number;
  badgePos: number;
  headerNodeFrom: number;
  headerNodeTo: number;
  childRanges: Array<{ from: number; to: number; nodeType: string }>;
}

export interface IndentCollapseLayout {
  parents: CollapsibleIndentParentInfo[];
  hiddenNodes: Array<{ from: number; to: number; nodeType: string }>;
}

function getBlockIndentLevel(node: ProseMirrorNode): number {
  const raw = Number(node.attrs?.indent || 0);
  return Number.isFinite(raw) && raw > 0 ? raw : 0;
}

function countListItemsRecursive(listNode: ProseMirrorNode): number {
  let count = 0;
  for (let i = 0; i < listNode.childCount; i += 1) {
    const li = listNode.child(i);
    if (li.type.name === 'listItem' || li.type.name === 'taskItem') {
      count += 1;
      for (let j = 1; j < li.childCount; j += 1) {
        const sub = li.child(j);
        if (LIST_CONTAINER_TYPES.has(sub.type.name)) {
          count += countListItemsRecursive(sub);
        }
      }
    }
  }
  return count;
}

function countNodeCollapsibleUnits(node: ProseMirrorNode): number {
  if (LIST_CONTAINER_TYPES.has(node.type.name)) {
    return Math.max(1, countListItemsRecursive(node));
  }
  return 1;
}

/** Computes which blocks/list items have indented children and which ranges should collapse visually. */
export function computeIndentCollapseLayout(doc: ProseMirrorNode): IndentCollapseLayout {
  const parents: CollapsibleIndentParentInfo[] = [];
  const hiddenNodes: Array<{ from: number; to: number; nodeType: string }> = [];

  const walkListNode = (listNode: ProseMirrorNode, listPos: number) => {
    let liOffset = listPos + 1;
    for (let i = 0; i < listNode.childCount; i += 1) {
      const li = listNode.child(i);
      const liPos = liOffset;
      liOffset += li.nodeSize;
      if (li.type.name !== 'listItem' && li.type.name !== 'taskItem') continue;

      const firstChild = li.firstChild;
      if (
        !firstChild ||
        (firstChild.type.name !== 'paragraph' && firstChild.type.name !== 'heading')
      ) {
        continue;
      }

      const firstPFrom = liPos + 1;
      const firstPTo = firstPFrom + firstChild.nodeSize;
      const childRanges: Array<{ from: number; to: number; nodeType: string }> = [];
      let nestedCount = 0;
      let childOffset = firstPTo;

      for (let j = 1; j < li.childCount; j += 1) {
        const sub = li.child(j);
        const subFrom = childOffset;
        const subTo = subFrom + sub.nodeSize;
        childOffset = subTo;
        if (sub.type.name === 'paragraph' && sub.content.size === 0) {
          continue;
        }
        childRanges.push({ from: subFrom, to: subTo, nodeType: sub.type.name });
        if (LIST_CONTAINER_TYPES.has(sub.type.name)) {
          nestedCount += countListItemsRecursive(sub);
        } else {
          nestedCount += 1;
        }
      }

      if (nestedCount > 0) {
        const isCollapsed = Boolean(li.attrs?.collapsed);
        const kind = li.type.name === 'taskItem' ? 'taskItem' : 'listItem';
        parents.push({
          pos: liPos,
          nodeSize: li.nodeSize,
          nodeType: li.type.name,
          kind,
          collapsed: isCollapsed,
          hiddenCount: nestedCount,
          widgetPos: firstPFrom + 1,
          badgePos: firstPTo - 1,
          headerNodeFrom: firstPFrom,
          headerNodeTo: firstPTo,
          childRanges,
        });
        if (isCollapsed) {
          hiddenNodes.push(...childRanges);
          continue;
        }
      }

      // Expanded item: recurse into nested lists/containers inside children[1..]
      let innerOffset = firstPTo;
      for (let j = 1; j < li.childCount; j += 1) {
        const sub = li.child(j);
        const subPos = innerOffset;
        innerOffset += sub.nodeSize;
        if (LIST_CONTAINER_TYPES.has(sub.type.name)) {
          walkListNode(sub, subPos);
        }
      }
    }
  };

  const walkBlockContainer = (container: ProseMirrorNode, contentStartPos: number) => {
    const entries: Array<{ node: ProseMirrorNode; pos: number }> = [];
    let offset = contentStartPos;
    for (let i = 0; i < container.childCount; i += 1) {
      const child = container.child(i);
      entries.push({ node: child, pos: offset });
      offset += child.nodeSize;
    }

    let hiddenUntilIdx = -1;
    for (let i = 0; i < entries.length; i += 1) {
      const { node, pos } = entries[i];
      if (i <= hiddenUntilIdx) {
        hiddenNodes.push({ from: pos, to: pos + node.nodeSize, nodeType: node.type.name });
        continue;
      }

      const name = node.type.name;
      if (name === 'paragraph' || name === 'heading') {
        const parentIndent = getBlockIndentLevel(node);
        let endIdx = i;
        const childRanges: Array<{ from: number; to: number; nodeType: string }> = [];
        for (let j = i + 1; j < entries.length; j += 1) {
          const sibling = entries[j];
          if (getBlockIndentLevel(sibling.node) > parentIndent) {
            endIdx = j;
            childRanges.push({
              from: sibling.pos,
              to: sibling.pos + sibling.node.nodeSize,
              nodeType: sibling.node.type.name,
            });
          } else {
            break;
          }
        }

        if (endIdx > i) {
          const isCollapsed = Boolean(node.attrs?.collapsed);
          parents.push({
            pos,
            nodeSize: node.nodeSize,
            nodeType: name,
            kind: 'block',
            collapsed: isCollapsed,
            hiddenCount: endIdx - i,
            widgetPos: pos + 1,
            badgePos: pos + node.nodeSize - 1,
            headerNodeFrom: pos,
            headerNodeTo: pos + node.nodeSize,
            childRanges,
          });
          if (isCollapsed) {
            hiddenUntilIdx = Math.max(hiddenUntilIdx, endIdx);
          }
        }
      } else if (LIST_CONTAINER_TYPES.has(name)) {
        walkListNode(node, pos);

        // If sibling blocks/lists right after this list are indented deeper than this list,
        // attach them to the list's last listItem/taskItem so collapsing that last item hides them too.
        const listIndent = getBlockIndentLevel(node);
        let endIdx = i;
        let trailingUnits = 0;
        const trailingRanges: Array<{ from: number; to: number; nodeType: string }> = [];
        for (let j = i + 1; j < entries.length; j += 1) {
          const sibling = entries[j];
          if (getBlockIndentLevel(sibling.node) > listIndent) {
            endIdx = j;
            trailingUnits += countNodeCollapsibleUnits(sibling.node);
            trailingRanges.push({
              from: sibling.pos,
              to: sibling.pos + sibling.node.nodeSize,
              nodeType: sibling.node.type.name,
            });
          } else {
            break;
          }
        }

        if (endIdx > i && node.childCount > 0) {
          let lastLiOffset = pos + 1;
          for (let c = 0; c < node.childCount - 1; c += 1) {
            lastLiOffset += node.child(c).nodeSize;
          }
          const lastLi = node.child(node.childCount - 1);
          const firstChild = lastLi.firstChild;
          if (
            (lastLi.type.name === 'listItem' || lastLi.type.name === 'taskItem') &&
            firstChild &&
            (firstChild.type.name === 'paragraph' || firstChild.type.name === 'heading')
          ) {
            const isCollapsed = Boolean(lastLi.attrs?.collapsed);
            const existingParent = parents.find((p) => p.pos === lastLiOffset);
            if (existingParent) {
              existingParent.hiddenCount += trailingUnits;
              existingParent.childRanges.push(...trailingRanges);
            } else {
              const firstPFrom = lastLiOffset + 1;
              const firstPTo = firstPFrom + firstChild.nodeSize;
              parents.push({
                pos: lastLiOffset,
                nodeSize: lastLi.nodeSize,
                nodeType: lastLi.type.name,
                kind: lastLi.type.name === 'taskItem' ? 'taskItem' : 'listItem',
                collapsed: isCollapsed,
                hiddenCount: trailingUnits,
                widgetPos: firstPFrom + 1,
                badgePos: firstPTo - 1,
                headerNodeFrom: firstPFrom,
                headerNodeTo: firstPTo,
                childRanges: trailingRanges,
              });
            }
            if (isCollapsed) {
              hiddenUntilIdx = Math.max(hiddenUntilIdx, endIdx);
            }
          }
        }
      } else if (name === 'callout' || name === 'blockquote') {
        walkBlockContainer(node, pos + 1);
      }
    }
  };

  walkBlockContainer(doc, 0);
  return { parents, hiddenNodes };
}

function resolveCollapsibleParentPosFromWidget(
  doc: ProseMirrorNode,
  getPos: (() => number | undefined) | undefined,
  fallbackPos: number,
  kind: CollapsibleIndentParentInfo['kind']
): number | null {
  try {
    const livePos = typeof getPos === 'function' ? getPos() : undefined;
    if (typeof livePos === 'number' && livePos >= 0 && livePos <= doc.content.size) {
      const $pos = doc.resolve(livePos);
      for (let d = $pos.depth; d >= 1; d -= 1) {
        const ancestor = $pos.node(d);
        if (kind === 'listItem' || kind === 'taskItem') {
          if (ancestor.type.name === 'listItem' || ancestor.type.name === 'taskItem') {
            return $pos.before(d);
          }
        } else if (ancestor.type.name === 'paragraph' || ancestor.type.name === 'heading') {
          return $pos.before(d);
        }
      }
    }
  } catch {
    // fallback to recorded block position
  }
  return Number.isFinite(fallbackPos) ? fallbackPos : null;
}

function isWidgetPointerOrClickEvent(event: Event): boolean {
  return /^(?:mousedown|mouseup|click|pointerdown|pointerup|touchstart|touchend)$/.test(event.type);
}

function buildIndentCollapsePluginState(doc: ProseMirrorNode): {
  layout: IndentCollapseLayout;
  decorations: DecorationSet;
} {
  const layout = computeIndentCollapseLayout(doc);
  const decos: Decoration[] = [];

  for (const parent of layout.parents) {
    decos.push(
      Decoration.node(parent.headerNodeFrom, parent.headerNodeTo, {
        class: parent.collapsed
          ? 'indent-collapsible-parent is-indent-collapsed'
          : 'indent-collapsible-parent',
        'data-collapsible-parent': 'true',
      })
    );

    decos.push(
      Decoration.widget(
        parent.widgetPos,
        (view, getPos) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.tabIndex = -1;
          btn.contentEditable = 'false';
          btn.setAttribute('data-indent-collapse-toggle', 'true');
          btn.setAttribute('data-block-pos', String(parent.pos));
          btn.setAttribute('data-block-collapsed', parent.collapsed ? 'true' : 'false');
          btn.setAttribute(
            'aria-label',
            parent.collapsed
              ? `Expandir ${parent.hiddenCount} bloques indentados`
              : `Colapsar ${parent.hiddenCount} bloques indentados`
          );
          btn.setAttribute('aria-expanded', parent.collapsed ? 'false' : 'true');
          btn.title = parent.collapsed
            ? `Expandir contenido indentado (${parent.hiddenCount}) · ⌘⌥→ o ⌘Enter`
            : `Colapsar contenido indentado (${parent.hiddenCount}) · ⌘⌥← o ⌘Enter`;
          btn.className = [
            'indent-collapse-btn',
            parent.kind === 'listItem'
              ? 'indent-collapse-btn--list'
              : parent.kind === 'taskItem'
              ? 'indent-collapse-btn--task'
              : 'indent-collapse-btn--block',
            parent.collapsed ? 'is-collapsed' : 'is-expanded',
          ].join(' ');
          btn.innerHTML =
            '<svg viewBox="0 0 16 16" fill="currentColor" style="pointer-events:none" class="indent-collapse-chevron" aria-hidden="true"><path style="pointer-events:none" d="M5.5 3.5l5.5 4.5-5.5 4.5V3.5z"/></svg>';
          const swallowDown = (e: Event) => {
            e.preventDefault();
            e.stopPropagation();
          };
          btn.addEventListener('pointerdown', swallowDown);
          btn.addEventListener('mousedown', swallowDown);
          btn.addEventListener('click', (e) => {
            e.preventDefault();
            e.stopPropagation();
            const targetPos = resolveCollapsibleParentPosFromWidget(
              view.state.doc,
              getPos,
              parent.pos,
              parent.kind
            );
            if (targetPos !== null) {
              toggleIndentCollapseAtPos(view, targetPos);
            }
          });
          return btn;
        },
        {
          side: -1,
          stopEvent: isWidgetPointerOrClickEvent,
          key: `indent-toggle-${parent.pos}-${parent.kind}-${parent.collapsed ? 'c' : 'e'}-${parent.hiddenCount}`,
        }
      )
    );

    if (parent.collapsed && parent.hiddenCount > 0) {
      decos.push(
        Decoration.widget(
          parent.badgePos,
          (view, getPos) => {
            const badge = document.createElement('button');
            badge.type = 'button';
            badge.tabIndex = -1;
            badge.contentEditable = 'false';
            badge.setAttribute('data-indent-collapse-badge', 'true');
            badge.setAttribute('data-block-pos', String(parent.pos));
            badge.className = 'indent-collapse-badge';
            badge.title = `Mostrar ${parent.hiddenCount} elementos ocultos`;
            badge.textContent = `••• +${parent.hiddenCount}`;
            const swallowDown = (e: Event) => {
              e.preventDefault();
              e.stopPropagation();
            };
            badge.addEventListener('pointerdown', swallowDown);
            badge.addEventListener('mousedown', swallowDown);
            badge.addEventListener('click', (e) => {
              e.preventDefault();
              e.stopPropagation();
              const targetPos = resolveCollapsibleParentPosFromWidget(
                view.state.doc,
                getPos,
                parent.pos,
                parent.kind
              );
              if (targetPos !== null) {
                toggleIndentCollapseAtPos(view, targetPos);
              }
            });
            return badge;
          },
          {
            side: 1,
            stopEvent: isWidgetPointerOrClickEvent,
            key: `indent-badge-${parent.pos}-${parent.hiddenCount}`,
          }
        )
      );
    }
  }

  for (const hidden of layout.hiddenNodes) {
    decos.push(
      Decoration.node(hidden.from, hidden.to, {
        class: 'indent-collapsed-hidden',
        'aria-hidden': 'true',
      })
    );
  }

  return {
    layout,
    decorations: DecorationSet.create(doc, decos),
  };
}

const indentCollapsePluginKey = new PluginKey<ReturnType<typeof buildIndentCollapsePluginState>>(
  'indentCollapsible'
);

export function toggleIndentCollapseAtPos(view: EditorView, blockPos: number): boolean {
  const { state } = view;
  const node = state.doc.nodeAt(blockPos);
  if (!node || !COLLAPSIBLE_NODE_TYPES.has(node.type.name)) return false;

  const nextCollapsed = !Boolean(node.attrs?.collapsed);
  const tr = state.tr.setNodeMarkup(blockPos, undefined, {
    ...node.attrs,
    collapsed: nextCollapsed,
  });

  if (nextCollapsed) {
    const pluginState = indentCollapsePluginKey.getState(state);
    const parentInfo = pluginState?.layout.parents.find((p) => p.pos === blockPos);
    if (parentInfo && parentInfo.childRanges.length > 0) {
      const hiddenFrom = parentInfo.childRanges[0].from;
      const hiddenTo = parentInfo.childRanges[parentInfo.childRanges.length - 1].to;
      const selFrom = state.selection.from;
      if (selFrom >= hiddenFrom && selFrom <= hiddenTo) {
        try {
          tr.setSelection(TextSelection.near(tr.doc.resolve(parentInfo.badgePos)));
        } catch {
          // ignore
        }
      }
    }
  }

  view.dispatch(tr);
  return true;
}

/**
 * Expands any collapsed Outliner ancestor (block or listItem/taskItem) that hides `targetPos`
 * so Universal Search jump-to-match always reveals hidden occurrences.
 */
export function expandCollapsedAncestorsAtPos(view: EditorView, targetPos: number): boolean {
  let expandedAny = false;
  for (let pass = 0; pass < 8; pass += 1) {
    const { state } = view;
    const layout =
      indentCollapsePluginKey.getState(state)?.layout ?? computeIndentCollapseLayout(state.doc);
    const toExpand = layout.parents.filter(
      (p) =>
        p.collapsed &&
        p.childRanges.some((r) => targetPos >= r.from && targetPos <= r.to)
    );
    if (toExpand.length === 0) break;
    const tr = state.tr;
    tr.setMeta('addToHistory', false);
    let changed = false;
    for (const parent of toExpand) {
      const node = state.doc.nodeAt(parent.pos);
      if (node && Boolean(node.attrs?.collapsed)) {
        tr.setNodeMarkup(parent.pos, undefined, { ...node.attrs, collapsed: false });
        changed = true;
      }
    }
    if (!changed) break;
    view.dispatch(tr);
    expandedAny = true;
  }
  return expandedAny;
}

export const IndentCollapsibleExtension = Extension.create({
  name: 'indentCollapsible',

  addCommands() {
    return {
      toggleCurrentIndentCollapse:
        () =>
        ({ state, tr, dispatch }) => {
          const layout =
            indentCollapsePluginKey.getState(state)?.layout ??
            computeIndentCollapseLayout(state.doc);
          if (layout.parents.length === 0) return false;

          const { $from } = state.selection;
          let target = null as (typeof layout.parents)[number] | null;
          // 1. Direct match on enclosing listItem / taskItem / block parent
          for (let d = $from.depth; d >= 1; d -= 1) {
            const candidatePos = $from.before(d);
            const match = layout.parents.find((p) => p.pos === candidatePos);
            if (match) {
              target = match;
              break;
            }
          }
          // 2. If cursor sits inside an indented child block, toggle its collapsible owner
          if (!target) {
            const cursorPos = $from.pos;
            target =
              layout.parents.find((p) =>
                p.childRanges.some((r) => cursorPos >= r.from && cursorPos <= r.to)
              ) ?? null;
          }
          if (!target) return false;
          const node = state.doc.nodeAt(target.pos);
          if (!node) return false;
          const nextCollapsed = !Boolean(node.attrs?.collapsed);
          tr.setNodeMarkup(target.pos, undefined, { ...node.attrs, collapsed: nextCollapsed });
          if (nextCollapsed) {
            try {
              tr.setSelection(TextSelection.near(tr.doc.resolve(target.badgePos)));
            } catch {
              // ignore
            }
          }
          if (dispatch) dispatch(tr);
          return true;
        },
      setCurrentIndentCollapsed:
        (collapsed: boolean) =>
        ({ state, tr, dispatch }) => {
          const layout =
            indentCollapsePluginKey.getState(state)?.layout ??
            computeIndentCollapseLayout(state.doc);
          if (layout.parents.length === 0) return false;

          const { $from } = state.selection;
          let target = null as (typeof layout.parents)[number] | null;
          for (let d = $from.depth; d >= 1; d -= 1) {
            const candidatePos = $from.before(d);
            const match = layout.parents.find((p) => p.pos === candidatePos);
            if (match) {
              target = match;
              break;
            }
          }
          if (!target) {
            const cursorPos = $from.pos;
            target =
              layout.parents.find((p) =>
                p.childRanges.some((r) => cursorPos >= r.from && cursorPos <= r.to)
              ) ?? null;
          }
          if (!target) return false;
          const node = state.doc.nodeAt(target.pos);
          if (!node || Boolean(node.attrs?.collapsed) === collapsed) return false;
          tr.setNodeMarkup(target.pos, undefined, { ...node.attrs, collapsed });
          if (collapsed) {
            try {
              tr.setSelection(TextSelection.near(tr.doc.resolve(target.badgePos)));
            } catch {
              // ignore
            }
          }
          if (dispatch) dispatch(tr);
          return true;
        },
      setAllIndentCollapsed:
        (collapsed: boolean) =>
        ({ state, tr, dispatch }) => {
          const layout =
            indentCollapsePluginKey.getState(state)?.layout ??
            computeIndentCollapseLayout(state.doc);
          if (layout.parents.length === 0) return false;
          let changed = false;
          for (const parent of layout.parents) {
            const node = state.doc.nodeAt(parent.pos);
            if (!node || Boolean(node.attrs?.collapsed) === collapsed) continue;
            tr.setNodeMarkup(parent.pos, undefined, { ...node.attrs, collapsed });
            changed = true;
          }
          if (!changed) return false;
          if (collapsed) {
            const topParent = layout.parents[0];
            const firstHidden = topParent?.childRanges[0]?.from;
            if (
              typeof firstHidden === 'number' &&
              state.selection.from >= firstHidden
            ) {
              try {
                tr.setSelection(TextSelection.near(tr.doc.resolve(topParent.badgePos)));
              } catch {
                // ignore
              }
            }
          }
          if (dispatch) {
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addKeyboardShortcuts() {
    const findEnclosingDetails = (): HTMLDetailsElement | null => {
      const view = this.editor.view;
      if (!view) return null;
      try {
        const domPos = view.domAtPos(view.state.selection.from);
        const startEl =
          domPos.node instanceof HTMLElement ? domPos.node : domPos.node.parentElement;
        return startEl?.closest?.('details') ?? null;
      } catch {
        return null;
      }
    };
    const setCurrentDetails = (collapsed: boolean): boolean => {
      const el = findEnclosingDetails();
      if (!el || el.open === !collapsed) return false;
      el.open = !collapsed;
      return true;
    };
    const toggleCurrentDetails = (): boolean => {
      const el = findEnclosingDetails();
      if (!el) return false;
      el.open = !el.open;
      return true;
    };
    const setAllDetails = (collapsed: boolean) => {
      const dom = this.editor.view?.dom;
      if (!dom) return false;
      const detailsEls = Array.from(dom.querySelectorAll<HTMLDetailsElement>('details'));
      if (detailsEls.length === 0) return false;
      for (const d of detailsEls) {
        d.open = !collapsed;
      }
      return true;
    };
    return {
      'Mod-Shift-.': () =>
        this.editor.commands.toggleCurrentIndentCollapse() || toggleCurrentDetails(),
      'Mod-Enter': () =>
        this.editor.commands.toggleCurrentIndentCollapse() || toggleCurrentDetails(),
      // Same Left=Collapse / Right=Expand convention as Planificación (with Mod so text cursor/selection stay intact)
      'Mod-Shift-ArrowLeft': () => {
        const a = this.editor.commands.setAllIndentCollapsed(true);
        const b = setAllDetails(true);
        return a || b;
      },
      'Mod-Shift-ArrowRight': () => {
        const a = this.editor.commands.setAllIndentCollapsed(false);
        const b = setAllDetails(false);
        return a || b;
      },
      'Mod-Alt-ArrowLeft': () =>
        this.editor.commands.setCurrentIndentCollapsed(true) || setCurrentDetails(true),
      'Mod-Alt-ArrowRight': () =>
        this.editor.commands.setCurrentIndentCollapsed(false) || setCurrentDetails(false),
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: indentCollapsePluginKey,
        state: {
          init: (_, state) => buildIndentCollapsePluginState(state.doc),
          apply: (tr, prev) =>
            tr.docChanged ? buildIndentCollapsePluginState(tr.doc) : prev,
        },
        props: {
          decorations: (state) => indentCollapsePluginKey.getState(state)?.decorations ?? DecorationSet.empty,
          handleDOMEvents: {
            mousedown: (view, event) => {
              const rawTarget = event.target as globalThis.Node | null;
              const elTarget =
                rawTarget instanceof Element ? rawTarget : rawTarget?.parentElement ?? null;
              const trigger = elTarget?.closest?.(
                '[data-indent-collapse-toggle],[data-indent-collapse-badge]'
              ) as HTMLElement | null;
              if (!trigger) return false;
              event.preventDefault();
              event.stopPropagation();
              const rawPos = Number(trigger.getAttribute('data-block-pos'));
              if (!Number.isFinite(rawPos)) return true;
              toggleIndentCollapseAtPos(view, rawPos);
              return true;
            },
          },
        },
      }),
    ];
  },
});

export interface SearchHighlightPluginState {
  terms: readonly SearchPositiveTerm[];
  activeMatchIdx: number;
  matchCount: number;
  decorations: DecorationSet;
}

export const searchHighlightPluginKey = new PluginKey<SearchHighlightPluginState>(
  'universalSearchHighlight'
);

export function buildSearchHighlightPluginState(
  doc: ProseMirrorNode,
  terms: readonly SearchPositiveTerm[],
  activeMatchIdx: number
): SearchHighlightPluginState {
  if (!terms || terms.length === 0) {
    return {
      terms: [],
      activeMatchIdx: 0,
      matchCount: 0,
      decorations: DecorationSet.empty,
    };
  }

  const rawRanges: Array<{ kind: 'inline' | 'node'; from: number; to: number }> = [];

  doc.descendants((node, pos) => {
    if (node.isText && node.text) {
      const matches = findTextMatchesForTerms(node.text, terms);
      for (const m of matches) {
        const from = pos + m.start;
        const to = pos + m.end;
        if (to > from) {
          rawRanges.push({ kind: 'inline', from, to });
        }
      }
      return;
    }
    if (node.type.name === 'ganttMention') {
      const code = typeof node.attrs?.code === 'string' ? node.attrs.code.trim() : '';
      const label = typeof node.attrs?.label === 'string' ? node.attrs.label.trim() : '';
      const displayText = code ? `@${code} · ${label}` : `@${label}`;
      if (findTextMatchesForTerms(displayText, terms).length > 0) {
        rawRanges.push({ kind: 'node', from: pos, to: pos + node.nodeSize });
      }
    }
  });

  const matchCount = rawRanges.length;
  if (matchCount === 0) {
    return {
      terms,
      activeMatchIdx: 0,
      matchCount: 0,
      decorations: DecorationSet.empty,
    };
  }

  const clampedActive = Math.max(0, Math.min(activeMatchIdx, matchCount - 1));
  const decos: Decoration[] = rawRanges.map((r, idx) => {
    const isActive = idx === clampedActive;
    const attrs: Record<string, string> = {
      class: isActive ? 'nv-search-match nv-search-match-active' : 'nv-search-match',
      'data-search-match-idx': String(idx),
    };
    if (isActive) {
      attrs['data-search-match-active'] = 'true';
    }
    return r.kind === 'node'
      ? Decoration.node(r.from, r.to, attrs)
      : Decoration.inline(r.from, r.to, attrs);
  });

  return {
    terms,
    activeMatchIdx: clampedActive,
    matchCount,
    decorations: DecorationSet.create(doc, decos),
  };
}

export function getSearchHighlightMatchCount(editor: Editor | null | undefined): number {
  if (!editor) return 0;
  return searchHighlightPluginKey.getState(editor.state)?.matchCount ?? 0;
}

export const SearchHighlightExtension = Extension.create({
  name: 'searchHighlight',

  addCommands() {
    return {
      setSearchHighlights:
        (terms: readonly SearchPositiveTerm[], activeMatchIdx: number) =>
        ({ tr, dispatch }) => {
          if (dispatch) {
            tr.setMeta('addToHistory', false);
            tr.setMeta(searchHighlightPluginKey, { terms, activeMatchIdx });
            dispatch(tr);
          }
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<SearchHighlightPluginState>({
        key: searchHighlightPluginKey,
        state: {
          init: () => ({
            terms: [],
            activeMatchIdx: 0,
            matchCount: 0,
            decorations: DecorationSet.empty,
          }),
          apply: (tr, prev) => {
            const meta = tr.getMeta(searchHighlightPluginKey) as
              | { terms: readonly SearchPositiveTerm[]; activeMatchIdx: number }
              | undefined;
            if (meta) {
              return buildSearchHighlightPluginState(tr.doc, meta.terms, meta.activeMatchIdx);
            }
            if (tr.docChanged && prev.terms.length > 0) {
              return buildSearchHighlightPluginState(tr.doc, prev.terms, prev.activeMatchIdx);
            }
            return prev;
          },
        },
        props: {
          decorations: (state) =>
            searchHighlightPluginKey.getState(state)?.decorations ?? DecorationSet.empty,
        },
      }),
    ];
  },
});
