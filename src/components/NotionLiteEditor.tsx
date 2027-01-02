import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { Fragment, type Node as ProseMirrorNode } from '@tiptap/pm/model';
import { TextSelection } from '@tiptap/pm/state';
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  CheckSquare,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Columns,
  Copy,
  FileCode2,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  List,
  ListCollapse,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  PaintBucket,
  Palette,
  Pilcrow,
  Plus,
  Quote,
  Rows,
  Table2,
  Trash2,
} from 'lucide-react';
import type {
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
} from '../types/notes';
import {
  CalloutNode,
  computeIndentCollapseLayout,
  expandCollapsedAncestorsAtPos,
  GanttMentionNode,
  GanttShortcutsExtension,
  getSearchHighlightMatchCount,
  IndentCollapsibleExtension,
  InlineRichChipsExtension,
  insertOutlinerCollapsibleBlock,
  SearchHighlightExtension,
  toggleIndentCollapseAtPos,
  toggleListPreservingIndent,
} from './notes/tiptapExtensions';
import type { SearchPositiveTerm } from '../utils/universalSearchEngine';
import { normalizePastedClipboardHtml, noteHtmlToTeamsFriendlyHtml } from '../utils/notesEngine';
import {
  type TagSuggestionLike,
  extractTrailingTagToken,
  filterTagSuggestionsForToken,
} from '../utils/tagEngine';
import {
  BLOCK_CONVERT_OPTIONS,
  NotionColorPickerPanel,
  NotionColorSwatch,
  NotionSelectionPopup,
  RecentNotionColor,
  loadRecentNotionColors,
  pushRecentNotionColor,
} from './notes/NotionPopupMenus';

export interface NotionLiteEditorProps {
  contentHtml: string;
  onChangeHtml: (html: string) => void;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  onClickMention: (mention: {
    id: string;
    entityType: FreeNoteMentionEntityType;
    label: string;
  }) => void;
  editorRef?: React.MutableRefObject<Editor | null>;
  compact?: boolean;
  /** Reduces vertical blank space below empty/short notes (e.g. before sub-element notes) */
  compactHeight?: boolean;
  searchHighlightTerms?: readonly SearchPositiveTerm[];
  activeSearchMatchIdx?: number;
  searchScrollSeq?: number;
  onSearchMatchCountChange?: (count: number) => void;
  /** Optional unified tag catalog for # and bare-word (≥3 chars, no generic system tags) autocomplete */
  tagSuggestions?: TagSuggestionLike[];
}

interface InlineTriggerState {
  kind: 'slash' | 'mention' | 'tag';
  query: string;
  hasHash?: boolean;
  from: number;
  to: number;
  top: number;
  left: number;
}

interface SlashCommandItem {
  id: string;
  label: string;
  description: string;
  keywords: string;
  liftEmptyListItem?: boolean;
  icon: React.ReactNode;
  run: (editor: Editor, range: { from: number; to: number }, openMentionAfter: () => void) => void;
}

interface DraggableRowUnit {
  uid: string;
  from: number;
  to: number;
  depth: number;
  nodeType: string;
  parentFrom: number;
  parentTo: number;
  parentDepth: number;
  parentChildCount: number;
  indexInParent: number;
  /** Optional inclusive end index in parentNode when multiple sibling blocks/items are selected */
  selectedEndIndex?: number;
  /** Optional cross-level list selection (e.g. starting in a nested sublist and ending at a shallower sibling) */
  crossLevelSelection?: {
    nodes: ProseMirrorNode[];
    deleteRanges: Array<{ from: number; to: number }>;
    spanFrom: number;
    spanTo: number;
  };
  top: number;
  bottom: number;
  height: number;
  rowLeft: number;
}

interface DropGapTarget {
  kind: 'line';
  pos: number;
  lineTop: number;
  lineLeft: number;
  wrapsAsList: boolean;
  targetIndent?: number;
}

interface DragGhostLine {
  text: string;
  indent: number;
  bullet: 'dot' | 'check' | 'chevron' | 'none';
}

function buildDragGhostLines(nodes: ProseMirrorNode[]): {
  lines: DragGhostLine[];
  totalCount: number;
} {
  const all: DragGhostLine[] = [];
  const pushList = (listNode: ProseMirrorNode, baseIndent: number) => {
    for (let i = 0; i < listNode.childCount; i += 1) {
      const li = listNode.child(i);
      const firstText = (li.firstChild?.textContent || '').trim() || 'Elemento';
      const hasSub = li.childCount > 1;
      all.push({
        text: firstText,
        indent: baseIndent,
        bullet:
          li.type.name === 'taskItem'
            ? 'check'
            : hasSub
            ? 'chevron'
            : 'dot',
      });
      for (let j = 1; j < li.childCount; j += 1) {
        const sub = li.child(j);
        if (
          sub.type.name === 'bulletList' ||
          sub.type.name === 'orderedList' ||
          sub.type.name === 'taskList'
        ) {
          pushList(sub, baseIndent + 1);
        } else {
          const subText = (sub.textContent || '').trim();
          if (subText) {
            all.push({ text: subText, indent: baseIndent + 1, bullet: 'none' });
          }
        }
      }
    }
  };

  const rawMinIndent = nodes.reduce((min, n) => {
    const ind = Number(n.attrs?.indent || 0);
    return ind < min ? ind : min;
  }, Infinity);
  const baseBlockIndent = Number.isFinite(rawMinIndent) ? rawMinIndent : 0;

  for (let i = 0; i < nodes.length; i += 1) {
    const n = nodes[i];
    const relIndent = Math.max(0, Number(n.attrs?.indent || 0) - baseBlockIndent);
    if (
      n.type.name === 'bulletList' ||
      n.type.name === 'orderedList' ||
      n.type.name === 'taskList'
    ) {
      pushList(n, relIndent);
    } else if (n.type.name === 'listItem' || n.type.name === 'taskItem') {
      const firstText = (n.firstChild?.textContent || '').trim() || 'Elemento';
      const hasSub = n.childCount > 1;
      all.push({
        text: firstText,
        indent: 0,
        bullet: n.type.name === 'taskItem' ? 'check' : hasSub ? 'chevron' : 'dot',
      });
      for (let j = 1; j < n.childCount; j += 1) {
        const sub = n.child(j);
        if (
          sub.type.name === 'bulletList' ||
          sub.type.name === 'orderedList' ||
          sub.type.name === 'taskList'
        ) {
          pushList(sub, 1);
        }
      }
    } else {
      const nextNode = nodes[i + 1];
      const hasIndentedNext =
        nextNode != null &&
        Number(nextNode.attrs?.indent || 0) > Number(n.attrs?.indent || 0);
      const text = (n.textContent || '').trim() || 'Bloque';
      all.push({
        text,
        indent: relIndent,
        bullet: hasIndentedNext ? 'chevron' : 'none',
      });
    }
  }

  return {
    lines: all.slice(0, 6),
    totalCount: all.length,
  };
}

const TABLE_CELL_BG_SWATCHES: Array<{
  id: string;
  label: string;
  color: string | null;
  preview: string;
}> = [
  { id: 'none', label: 'Sin color', color: null, preview: '#FFFFFF' },
  { id: 'gray', label: 'Gris', color: '#F1F5F9', preview: '#CBD5E1' },
  { id: 'amber', label: 'Amarillo', color: '#FEF3C7', preview: '#FCD34D' },
  { id: 'orange', label: 'Naranja', color: '#FFEDD5', preview: '#FDBA74' },
  { id: 'green', label: 'Verde', color: '#DCFCE7', preview: '#86EFAC' },
  { id: 'blue', label: 'Azul', color: '#DBEAFE', preview: '#93C5FD' },
  { id: 'purple', label: 'Morado', color: '#EDE9FE', preview: '#C4B5FD' },
  { id: 'pink', label: 'Rosa', color: '#FCE7F3', preview: '#F9A8D4' },
  { id: 'red', label: 'Rojo', color: '#FEE2E2', preview: '#FCA5A5' },
];

const tableCellBackgroundAttr = {
  backgroundColor: {
    default: null as string | null,
    parseHTML: (element: HTMLElement) =>
      element.getAttribute('data-bg-color') || element.style.backgroundColor || null,
    renderHTML: (attributes: Record<string, unknown>) => {
      const bg =
        typeof attributes.backgroundColor === 'string' ? attributes.backgroundColor.trim() : '';
      if (!bg) return {};
      return {
        'data-bg-color': bg,
        style: `background-color: ${bg}`,
      };
    },
  },
};

const CustomTableCell = TableCell.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...tableCellBackgroundAttr,
    };
  },
});

const CustomTableHeader = TableHeader.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      ...tableCellBackgroundAttr,
    };
  },
});

const NON_BLOCK_DRAG_ANCESTORS = new Set([
  'listItem',
  'taskItem',
  'bulletList',
  'orderedList',
  'taskList',
  'tableRow',
  'tableCell',
  'tableHeader',
]);

const MENTION_BADGE_MAP: Record<
  FreeNoteMentionEntityType,
  { badge: string; label: string; cls: string }
> = {
  release: {
    badge: '🚀',
    label: 'Release',
    cls: 'bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900',
  },
  project: {
    badge: '📁',
    label: 'Proyecto',
    cls: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/70 dark:text-indigo-300',
  },
  task: {
    badge: '■',
    label: 'Tarea',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  milestone: {
    badge: '◆',
    label: 'Hito',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
};

function resolveUnitFromDom(
  editor: Editor,
  wrapperEl: HTMLElement,
  anchorVisualEl: HTMLElement,
  canvasRect: DOMRect,
  kindHint: 'li' | 'block'
): DraggableRowUnit | null {
  try {
    const posTarget =
      kindHint === 'li'
        ? (wrapperEl.querySelector(
            ':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > div > p, :scope > div > h1, :scope > div > h2, :scope > div > h3, :scope > div > h4'
          ) as HTMLElement | null) || wrapperEl
        : wrapperEl;
    const rawPos = editor.view.posAtDOM(posTarget, 0);
    if (typeof rawPos !== 'number' || rawPos < 0 || rawPos > editor.state.doc.content.size) {
      return null;
    }
    const $pos = editor.state.doc.resolve(rawPos);
    let targetDepth = -1;

    for (let d = $pos.depth; d >= 1; d -= 1) {
      const node = $pos.node(d);
      const name = node.type.name;
      if (kindHint === 'li') {
        if (name === 'listItem' || name === 'taskItem') {
          targetDepth = d;
          break;
        }
      } else if (node.isBlock && !NON_BLOCK_DRAG_ANCESTORS.has(name)) {
        targetDepth = d;
        break;
      }
    }

    if (targetDepth < 1) return null;
    const node = $pos.node(targetDepth);
    const parentDepth = targetDepth - 1;
    const parentNode = parentDepth === 0 ? editor.state.doc : $pos.node(parentDepth);
    const from = $pos.before(targetDepth);
    const to = $pos.after(targetDepth);
    const parentFrom = parentDepth === 0 ? 0 : $pos.before(parentDepth);
    const parentTo = parentDepth === 0 ? editor.state.doc.content.size : $pos.after(parentDepth);
    const indexInParent = $pos.index(parentDepth);

    const visualRect = anchorVisualEl.getBoundingClientRect();
    const wrapperRect = wrapperEl.getBoundingClientRect();
    return {
      uid: `${node.type.name}-${from}-${to}`,
      from,
      to,
      depth: targetDepth,
      nodeType: node.type.name,
      parentFrom,
      parentTo,
      parentDepth,
      parentChildCount: parentNode.childCount,
      indexInParent,
      top: visualRect.top - canvasRect.top,
      bottom: wrapperRect.bottom - canvasRect.top,
      height: Math.max(20, visualRect.height),
      rowLeft: Math.max(0, wrapperRect.left - canvasRect.left),
    };
  } catch {
    return null;
  }
}

function collectInteractiveRows(
  editor: Editor,
  pmEl: HTMLElement,
  canvasRect: DOMRect
): DraggableRowUnit[] {
  const rows: DraggableRowUnit[] = [];

  const walkListDom = (listEl: HTMLElement) => {
    const items = Array.from(listEl.children) as HTMLElement[];
    for (const li of items) {
      if (li.tagName !== 'LI' || li.classList.contains('indent-collapsed-hidden')) continue;
      const labelEl =
        (li.querySelector(
          ':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > div > p, :scope > div > h1, :scope > div > h2, :scope > div > h3, :scope > div > h4'
        ) as HTMLElement | null) || li;
      const unit = resolveUnitFromDom(editor, li, labelEl, canvasRect, 'li');
      if (unit) rows.push(unit);
      if (li.getAttribute('data-collapsed') === 'true') continue;
      const subLists = Array.from(
        li.querySelectorAll(':scope > ul, :scope > ol, :scope > div > ul, :scope > div > ol')
      ) as HTMLElement[];
      for (const sub of subLists) {
        if (sub.classList.contains('indent-collapsed-hidden')) continue;
        walkListDom(sub);
      }
    }
  };

  const walkDomContainer = (container: HTMLElement) => {
    const kids = Array.from(container.children) as HTMLElement[];
    for (const child of kids) {
      if (child.classList.contains('indent-collapsed-hidden')) continue;
      const tag = child.tagName;
      if (tag === 'UL' || tag === 'OL') {
        walkListDom(child);
      } else if (child.getAttribute('data-type') === 'callout') {
        const unit = resolveUnitFromDom(editor, child, child, canvasRect, 'block');
        if (unit) rows.push(unit);
        walkDomContainer(child);
      } else {
        const unit = resolveUnitFromDom(editor, child, child, canvasRect, 'block');
        if (unit) rows.push(unit);
      }
    }
  };

  walkDomContainer(pmEl);
  return rows;
}

/**
 * Resolves the full ProseMirror range for a draggable block unit.
 * If the unit is an Outliner collapsible block parent (`paragraph`/`heading` with indented children),
 * returns the parent + all of its indented descendants so drag/move/duplicate act atomically.
 */
function safeNodeAt(doc: ProseMirrorNode, pos: number): ProseMirrorNode | null {
  if (pos < 0 || pos > doc.content.size) return null;
  try {
    return doc.nodeAt(pos);
  } catch {
    return null;
  }
}

function resolveUnitSubtreeRange(
  doc: ProseMirrorNode,
  unit: DraggableRowUnit
): { from: number; to: number; nodes: ProseMirrorNode[] } {
  if (unit.crossLevelSelection && unit.crossLevelSelection.nodes.length > 0) {
    return {
      from: unit.crossLevelSelection.spanFrom,
      to: unit.crossLevelSelection.spanTo,
      nodes: unit.crossLevelSelection.nodes,
    };
  }

  const layout = computeIndentCollapseLayout(doc);

  if (unit.selectedEndIndex != null && unit.selectedEndIndex > unit.indexInParent) {
    const parentNode = unit.parentDepth === 0 ? doc : safeNodeAt(doc, unit.parentFrom);
    if (parentNode) {
      const childBasePos = unit.parentDepth === 0 ? 0 : unit.parentFrom + 1;
      const clampedEnd = Math.min(unit.selectedEndIndex, parentNode.childCount - 1);
      let cursor = childBasePos;
      let rangeFrom = unit.from;
      let rangeTo = unit.to;
      let lastNodePos = unit.from;
      const nodes: ProseMirrorNode[] = [];
      for (let i = 0; i < parentNode.childCount; i += 1) {
        const ch = parentNode.child(i);
        const chFrom = cursor;
        const chTo = cursor + ch.nodeSize;
        cursor = chTo;
        if (i === unit.indexInParent) {
          rangeFrom = chFrom;
        }
        if (i >= unit.indexInParent && i <= clampedEnd) {
          nodes.push(ch);
          lastNodePos = chFrom;
          rangeTo = chTo;
        }
      }
      if (unit.parentDepth === 0 && nodes.length > 0) {
        const lastParentMatch = layout.parents.find(
          (p) => p.pos === lastNodePos && p.kind === 'block'
        );
        if (lastParentMatch && lastParentMatch.childRanges.length > 0) {
          for (const r of lastParentMatch.childRanges) {
            if (r.from >= rangeTo) {
              const extra = safeNodeAt(doc, r.from);
              if (extra) {
                nodes.push(extra);
                rangeTo = r.to;
              }
            }
          }
        }
      }
      if (nodes.length > 0) {
        return { from: rangeFrom, to: rangeTo, nodes };
      }
    }
  }

  const parentMatch = layout.parents.find((p) => p.pos === unit.from && p.kind === 'block');
  if (parentMatch && parentMatch.childRanges.length > 0) {
    const endTo = parentMatch.childRanges[parentMatch.childRanges.length - 1].to;
    const nodes: ProseMirrorNode[] = [];
    const head = safeNodeAt(doc, unit.from);
    if (head) nodes.push(head);
    for (const r of parentMatch.childRanges) {
      const ch = safeNodeAt(doc, r.from);
      if (ch) nodes.push(ch);
    }
    if (nodes.length > 0) {
      return { from: unit.from, to: endTo, nodes };
    }
  }
  const single = safeNodeAt(doc, unit.from);
  return { from: unit.from, to: unit.to, nodes: single ? [single] : [] };
}

function collectDropGapsForUnit(
  editor: Editor,
  fromUnit: DraggableRowUnit,
  rows: DraggableRowUnit[],
  canvasRect: DOMRect
): DropGapTarget[] {
  const gaps: DropGapTarget[] = [];
  const seenKey = new Set<string>();
  const addLineGap = (
    pos: number,
    lineTop: number,
    lineLeft: number,
    wrapsAsList: boolean,
    targetIndent?: number
  ) => {
    const key = `line-${pos}-${wrapsAsList ? 1 : 0}-${targetIndent ?? 'x'}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    gaps.push({ kind: 'line', pos, lineTop, lineLeft, wrapsAsList, targetIndent });
  };

  const subtree = resolveUnitSubtreeRange(editor.state.doc, fromUnit);
  const isDraggingListItem = fromUnit.nodeType === 'listItem' || fromUnit.nodeType === 'taskItem';

  // Collect horizontal insertion lines between blocks / list items
  if (isDraggingListItem) {
    for (const row of rows) {
      if (row.nodeType !== fromUnit.nodeType) continue;
      if (row.from >= subtree.from && row.to <= subtree.to) continue;
      const lineLeft = Math.max(48, row.rowLeft);
      addLineGap(row.from, row.top - 2, lineLeft, false);
      if (row.indexInParent === row.parentChildCount - 1) {
        addLineGap(row.to, row.bottom + 2, lineLeft, false);
      }
    }
    const topBlocks = rows.filter((r) => r.depth === 1);
    for (const block of topBlocks) {
      const parentContainsBlock =
        fromUnit.parentDepth === 1 &&
        block.from === fromUnit.parentFrom &&
        fromUnit.parentChildCount === 1;
      if (parentContainsBlock) continue;
      addLineGap(block.from, block.top - 2, 44, true);
      if (block.indexInParent === block.parentChildCount - 1) {
        addLineGap(block.to, block.bottom + 2, 44, true);
      }
    }
  } else {
    const pmEl = editor.view.dom as HTMLElement;
    const topKids = Array.from(pmEl.children) as HTMLElement[];
    const { doc } = editor.state;
    let docPos = 0;
    for (let i = 0; i < doc.childCount; i += 1) {
      const childNode = doc.child(i);
      const childEnd = docPos + childNode.nodeSize;
      const domEl = topKids[i];
      if (domEl && !domEl.classList.contains('indent-collapsed-hidden')) {
        const rect = domEl.getBoundingClientRect();
        if (!(docPos >= subtree.from && childEnd <= subtree.to)) {
          const childIndent = Math.max(0, Number(childNode.attrs?.indent || 0));
          addLineGap(docPos, rect.top - canvasRect.top - 2, 44 + childIndent * 24, false, childIndent);
          if (childIndent > 0) {
            addLineGap(docPos, rect.top - canvasRect.top - 2, 44, false, 0);
          }
          // Allow dropping nested inside/under a paragraph or heading (like Notion toggles)
          if (childNode.type.name === 'paragraph' || childNode.type.name === 'heading') {
            const nestedIndent = Math.min(6, childIndent + 1);
            addLineGap(
              childEnd,
              rect.bottom - canvasRect.top + 2,
              44 + nestedIndent * 24,
              false,
              nestedIndent
            );
            addLineGap(childEnd, rect.bottom - canvasRect.top + 2, 44, false, 0);
          } else if (i === doc.childCount - 1) {
            addLineGap(childEnd, rect.bottom - canvasRect.top + 2, 44, false, 0);
          }
        }
      }
      docPos = childEnd;
    }

    for (const row of rows) {
      if (row.parentDepth <= 0) continue;
      if (row.from >= subtree.from && row.to <= subtree.to) continue;
      const isSiblingInSameParent =
        row.parentFrom === fromUnit.parentFrom && row.depth === fromUnit.depth;
      if (!isSiblingInSameParent) continue;
      const lineLeft = Math.max(48, row.rowLeft);
      addLineGap(row.from, row.top - 2, lineLeft, false);
      if (row.indexInParent === row.parentChildCount - 1) {
        addLineGap(row.to, row.bottom + 2, lineLeft, false);
      }
    }
  }

  gaps.sort((a, b) => a.lineTop - b.lineTop || a.lineLeft - b.lineLeft);
  return gaps;
}

function executeMoveUnitToGap(
  editor: Editor,
  fromUnit: DraggableRowUnit,
  gap: DropGapTarget
): { movedFrom: number; movedTo: number } | null {
  const { state, view } = editor;
  const subtree = resolveUnitSubtreeRange(state.doc, fromUnit);
  if (subtree.nodes.length === 0) return null;

  if (fromUnit.crossLevelSelection) {
    const { deleteRanges, nodes } = fromUnit.crossLevelSelection;
    if (deleteRanges.some((r) => gap.pos > r.from && gap.pos < r.to)) return null;
    const parentNode =
      fromUnit.parentDepth === 0 ? state.doc : safeNodeAt(state.doc, fromUnit.parentFrom);
    let nodesToInsert: ProseMirrorNode[] = nodes;
    const isListItemUnit = fromUnit.nodeType === 'listItem' || fromUnit.nodeType === 'taskItem';
    if (isListItemUnit && gap.wrapsAsList && parentNode && nodes.length >= 1) {
      nodesToInsert = [parentNode.type.create(parentNode.attrs, Fragment.fromArray(nodes))];
    }
    const tr = state.tr;
    const insertedFrag = Fragment.fromArray(nodesToInsert);
    const sortedDeletes = [...deleteRanges].sort((a, b) => b.from - a.from);
    for (const r of sortedDeletes) {
      tr.delete(r.from, r.to);
    }
    const mappedPos = tr.mapping.map(gap.pos);
    tr.insert(mappedPos, insertedFrag);
    try {
      const startSel = TextSelection.near(
        tr.doc.resolve(Math.max(1, Math.min(mappedPos + 1, tr.doc.content.size))),
        1
      );
      const endSel = TextSelection.near(
        tr.doc.resolve(
          Math.max(1, Math.min(mappedPos + insertedFrag.size - 1, tr.doc.content.size))
        ),
        -1
      );
      tr.setSelection(TextSelection.create(tr.doc, startSel.from, endSel.to));
    } catch {
      // ignore selection fallback
    }
    view.dispatch(tr.scrollIntoView());
    return { movedFrom: mappedPos, movedTo: mappedPos + insertedFrag.size };
  }

  if (gap.pos >= subtree.from && gap.pos <= subtree.to) return null;

  let deleteFrom = subtree.from;
  let deleteTo = subtree.to;

  const $parent = state.doc.resolve(fromUnit.parentFrom);
  const parentNode =
    fromUnit.parentDepth === 0
      ? state.doc
      : safeNodeAt(state.doc, fromUnit.parentFrom) || $parent.nodeAfter;

  const isCollapsibleWrapper =
    parentNode &&
    ['bulletList', 'orderedList', 'taskList', 'callout'].includes(parentNode.type.name);
  if (isCollapsibleWrapper && subtree.nodes.length >= parentNode.childCount) {
    deleteFrom = fromUnit.parentFrom;
    deleteTo = fromUnit.parentTo;
  }

  let nodesToInsert: ProseMirrorNode[] = subtree.nodes;
  const isListItemUnit = fromUnit.nodeType === 'listItem' || fromUnit.nodeType === 'taskItem';
  if (isListItemUnit && gap.wrapsAsList && parentNode && subtree.nodes.length >= 1) {
    nodesToInsert = [
      parentNode.type.create(parentNode.attrs, Fragment.fromArray(subtree.nodes)),
    ];
  } else if (!isListItemUnit && typeof gap.targetIndent === 'number') {
    const baseIndent = Number(subtree.nodes[0]?.attrs?.indent || 0);
    const deltaIndent = gap.targetIndent - baseIndent;
    if (deltaIndent !== 0) {
      nodesToInsert = subtree.nodes.map((n) => {
        if (typeof n.attrs?.indent === 'number' || 'indent' in n.attrs) {
          const nextIndent = Math.max(0, Math.min(6, Number(n.attrs?.indent || 0) + deltaIndent));
          return n.type.create({ ...n.attrs, indent: nextIndent }, n.content, n.marks);
        }
        return n;
      });
    }
  }

  const tr = state.tr;
  const insertedFrag = Fragment.fromArray(nodesToInsert);
  tr.delete(deleteFrom, deleteTo);
  const mappedPos = tr.mapping.map(gap.pos);
  tr.insert(mappedPos, insertedFrag);

  try {
    if (fromUnit.selectedEndIndex != null && fromUnit.selectedEndIndex > fromUnit.indexInParent) {
      const startSel = TextSelection.near(
        tr.doc.resolve(Math.max(1, Math.min(mappedPos + 1, tr.doc.content.size))),
        1
      );
      const endSel = TextSelection.near(
        tr.doc.resolve(
          Math.max(1, Math.min(mappedPos + insertedFrag.size - 1, tr.doc.content.size))
        ),
        -1
      );
      tr.setSelection(TextSelection.create(tr.doc, startSel.from, endSel.to));
    } else {
      const safePos = Math.max(1, Math.min(mappedPos + 1, tr.doc.content.size));
      tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
    }
  } catch {
    // ignore selection fallback
  }
  view.dispatch(tr.scrollIntoView());
  return { movedFrom: mappedPos, movedTo: mappedPos + insertedFrag.size };
}

function promoteSingleItemListUnit(
  doc: ProseMirrorNode,
  unit: DraggableRowUnit
): DraggableRowUnit {
  if (
    (unit.nodeType === 'listItem' || unit.nodeType === 'taskItem') &&
    unit.parentDepth === 1 &&
    unit.parentChildCount === 1
  ) {
    try {
      const $parent = doc.resolve(Math.min(unit.parentFrom + 1, doc.content.size));
      const listNode = safeNodeAt(doc, unit.parentFrom);
      if (listNode) {
        return {
          ...unit,
          uid: `${listNode.type.name}-${unit.parentFrom}-${unit.parentTo}`,
          from: unit.parentFrom,
          to: unit.parentTo,
          depth: 1,
          nodeType: listNode.type.name,
          parentFrom: 0,
          parentTo: doc.content.size,
          parentDepth: 0,
          parentChildCount: doc.childCount,
          indexInParent: $parent.index(0),
        };
      }
    } catch {
      // fall back to original unit
    }
  }
  return unit;
}

function resolveUnitFromSelection(editor: Editor): DraggableRowUnit | null {
  try {
    const { state } = editor;
    const { $from, $to } = state.selection;
    if ($from.depth < 1) return null;

    if ($from.pos < $to.pos) {
      const effectiveToPos =
        $to.parentOffset === 0 && $to.pos > $from.pos
          ? Math.max($from.pos, $to.pos - 1)
          : $to.pos;
      const $toEff = state.doc.resolve(effectiveToPos);
      let containerDepth = $from.sharedDepth(effectiveToPos);
      while (containerDepth > 0) {
        const name = $from.node(containerDepth).type.name;
        if (
          name === 'bulletList' ||
          name === 'orderedList' ||
          name === 'taskList' ||
          name === 'callout'
        ) {
          break;
        }
        containerDepth -= 1;
      }

      const startIdx = $from.index(containerDepth);
      const endIdx = $toEff.index(containerDepth);
      if (endIdx > startIdx) {
        const parentNode = containerDepth === 0 ? state.doc : $from.node(containerDepth);
        const parentFrom = containerDepth === 0 ? 0 : $from.before(containerDepth);
        const parentTo =
          containerDepth === 0 ? state.doc.content.size : $from.after(containerDepth);
        const childBasePos = containerDepth === 0 ? 0 : parentFrom + 1;
        let firstFrom = childBasePos;
        for (let i = 0; i < startIdx; i += 1) {
          firstFrom += parentNode.child(i).nodeSize;
        }
        const firstNode = parentNode.child(startIdx);

        // Cross-level partial list selection: e.g. selection starts inside a nested sublist
        // of item `startIdx` (after its own header text) and ends at sibling item `endIdx`.
        // Move ONLY the selected nested items + trailing sibling items, leaving parent `startIdx` intact!
        const isContainerList =
          containerDepth > 0 &&
          (parentNode.type.name === 'bulletList' ||
            parentNode.type.name === 'orderedList' ||
            parentNode.type.name === 'taskList');
        if (isContainerList && $from.depth >= containerDepth + 3) {
          const outerFirstLi = $from.node(containerDepth + 1);
          const outerHeaderEnd =
            $from.start(containerDepth + 1) + (outerFirstLi.firstChild?.nodeSize ?? 0);
          if ($from.pos >= outerHeaderEnd) {
            let nestedListDepth = -1;
            for (let d = containerDepth + 2; d <= $from.depth; d += 1) {
              const nName = $from.node(d).type.name;
              if (nName === 'bulletList' || nName === 'orderedList' || nName === 'taskList') {
                nestedListDepth = d;
                break;
              }
            }
            if (nestedListDepth > 0) {
              const nestedList = $from.node(nestedListDepth);
              const nestedStartIdx = $from.index(nestedListDepth);
              const nestedListFrom = $from.before(nestedListDepth);
              const nestedListTo = $from.after(nestedListDepth);
              const selectedNodes: ProseMirrorNode[] = [];
              let nestedFirstItemFrom = nestedListFrom + 1;
              for (let i = 0; i < nestedStartIdx; i += 1) {
                nestedFirstItemFrom += nestedList.child(i).nodeSize;
              }
              for (let i = nestedStartIdx; i < nestedList.childCount; i += 1) {
                selectedNodes.push(nestedList.child(i));
              }
              const nestedDeleteRange =
                nestedStartIdx === 0
                  ? { from: nestedListFrom, to: nestedListTo }
                  : { from: nestedFirstItemFrom, to: nestedListTo - 1 };

              let sibCursor = firstFrom + firstNode.nodeSize;
              const sibStartFrom = sibCursor;
              let sibEndTo = sibCursor;
              for (let i = startIdx + 1; i <= endIdx; i += 1) {
                const sib = parentNode.child(i);
                selectedNodes.push(sib);
                sibCursor += sib.nodeSize;
                sibEndTo = sibCursor;
              }

              if (selectedNodes.length > 0 && sibEndTo > sibStartFrom) {
                const deleteRanges = [nestedDeleteRange, { from: sibStartFrom, to: sibEndTo }];
                return {
                  uid: `sel-cross-${containerDepth}-${nestedStartIdx}-${endIdx}`,
                  from: nestedDeleteRange.from,
                  to: sibEndTo,
                  depth: containerDepth + 1,
                  nodeType: selectedNodes[0].type.name,
                  parentFrom,
                  parentTo,
                  parentDepth: containerDepth,
                  parentChildCount: parentNode.childCount,
                  indexInParent: startIdx + 1,
                  selectedEndIndex: endIdx,
                  crossLevelSelection: {
                    nodes: selectedNodes,
                    deleteRanges,
                    spanFrom: nestedDeleteRange.from,
                    spanTo: sibEndTo,
                  },
                  top: 0,
                  bottom: 0,
                  height: 24,
                  rowLeft: 0,
                };
              }
            }
          }
        }

        return {
          uid: `sel-${containerDepth}-${startIdx}-${endIdx}`,
          from: firstFrom,
          to: firstFrom + firstNode.nodeSize,
          depth: containerDepth + 1,
          nodeType: firstNode.type.name,
          parentFrom,
          parentTo,
          parentDepth: containerDepth,
          parentChildCount: parentNode.childCount,
          indexInParent: startIdx,
          selectedEndIndex: endIdx,
          top: 0,
          bottom: 0,
          height: 24,
          rowLeft: 0,
        };
      }
    }

    let targetDepth = 1;
    for (let d = $from.depth; d >= 1; d -= 1) {
      const name = $from.node(d).type.name;
      if (name === 'listItem' || name === 'taskItem') {
        targetDepth = d;
        break;
      }
      if (d > 1 && $from.node(d - 1).type.name === 'callout') {
        targetDepth = d;
        break;
      }
    }

    const node = $from.node(targetDepth);
    const parentDepth = targetDepth - 1;
    const parentNode = parentDepth === 0 ? state.doc : $from.node(parentDepth);
    const from = $from.before(targetDepth);
    const to = $from.after(targetDepth);
    const parentFrom = parentDepth === 0 ? 0 : $from.before(parentDepth);
    const parentTo = parentDepth === 0 ? state.doc.content.size : $from.after(parentDepth);
    const indexInParent = $from.index(parentDepth);

    return promoteSingleItemListUnit(state.doc, {
      uid: `${node.type.name}-${from}-${to}`,
      from,
      to,
      depth: targetDepth,
      nodeType: node.type.name,
      parentFrom,
      parentTo,
      parentDepth,
      parentChildCount: parentNode.childCount,
      indexInParent,
      top: 0,
      bottom: 0,
      height: 24,
      rowLeft: 0,
    });
  } catch {
    return null;
  }
}

function resolveMoveUnitCapabilities(
  doc: ProseMirrorNode,
  rawUnit: DraggableRowUnit
): { canMoveUp: boolean; canMoveDown: boolean } {
  const unit = promoteSingleItemListUnit(doc, rawUnit);
  const parentNode =
    unit.parentDepth === 0 ? doc : safeNodeAt(doc, unit.parentFrom);
  if (!parentNode) return { canMoveUp: false, canMoveDown: false };
  const subtree = resolveUnitSubtreeRange(doc, unit);
  const spanCount = Math.max(1, subtree.nodes.length);
  return {
    canMoveUp: unit.indexInParent > 0,
    canMoveDown: unit.indexInParent + spanCount < parentNode.childCount,
  };
}

function swapWithSiblingUnit(
  editor: Editor,
  rawUnit: DraggableRowUnit,
  direction: 'up' | 'down'
): boolean {
  const { state, view } = editor;
  const unit = promoteSingleItemListUnit(state.doc, rawUnit);
  const parentNode =
    unit.parentDepth === 0 ? state.doc : safeNodeAt(state.doc, unit.parentFrom);
  if (!parentNode) return false;

  const subtree = resolveUnitSubtreeRange(state.doc, unit);
  if (subtree.nodes.length === 0) return false;

  const spanCount = subtree.nodes.length;
  const targetIndex =
    direction === 'up' ? unit.indexInParent - 1 : unit.indexInParent + spanCount;
  if (targetIndex < 0 || targetIndex >= parentNode.childCount) return false;

  const childBasePos = unit.parentDepth === 0 ? 0 : unit.parentFrom + 1;
  let targetPos = childBasePos;
  for (let i = 0; i < targetIndex; i += 1) {
    targetPos += parentNode.child(i).nodeSize;
  }
  const siblingNode = parentNode.child(targetIndex);
  let insertPos = direction === 'up' ? targetPos : targetPos + siblingNode.nodeSize;

  if (unit.parentDepth === 0) {
    const layout = computeIndentCollapseLayout(state.doc);
    if (direction === 'down') {
      const siblingParent = layout.parents.find(
        (p) => p.kind === 'block' && p.pos === targetPos && p.childRanges.length > 0
      );
      if (siblingParent) {
        insertPos = siblingParent.childRanges[siblingParent.childRanges.length - 1].to;
      }
    } else {
      const movingIndent = Number(subtree.nodes[0]?.attrs?.indent || 0);
      const enclosingParent = layout.parents.find(
        (p) =>
          p.kind === 'block' &&
          p.childRanges.some((r) => r.from === targetPos)
      );
      if (enclosingParent) {
        const enclosingNode = safeNodeAt(state.doc, enclosingParent.pos);
        const enclosingIndent = Number(enclosingNode?.attrs?.indent || 0);
        if (movingIndent <= enclosingIndent) {
          insertPos = enclosingParent.pos;
        }
      }
    }
  }

  const tr = state.tr;
  const insertedFrag = Fragment.fromArray(subtree.nodes);
  tr.delete(subtree.from, subtree.to);
  const mappedPos = tr.mapping.map(insertPos);
  tr.insert(mappedPos, insertedFrag);
  try {
    if (unit.selectedEndIndex != null && unit.selectedEndIndex > unit.indexInParent) {
      const startSel = TextSelection.near(
        tr.doc.resolve(Math.max(1, Math.min(mappedPos + 1, tr.doc.content.size))),
        1
      );
      const endSel = TextSelection.near(
        tr.doc.resolve(
          Math.max(1, Math.min(mappedPos + insertedFrag.size - 1, tr.doc.content.size))
        ),
        -1
      );
      tr.setSelection(TextSelection.create(tr.doc, startSel.from, endSel.to));
    } else {
      const safePos = Math.max(1, Math.min(mappedPos + 1, tr.doc.content.size));
      tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
    }
  } catch {
    // ignore
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const NotionLiteEditor: React.FC<NotionLiteEditorProps> = ({
  contentHtml,
  onChangeHtml,
  mentionCandidates,
  liveEntityIds,
  onClickMention,
  editorRef,
  compact = false,
  compactHeight = false,
  searchHighlightTerms,
  activeSearchMatchIdx = 0,
  searchScrollSeq = 0,
  onSearchMatchCountChange,
  tagSuggestions = [],
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const lastEmittedHtmlRef = useRef<string>(contentHtml);
  const inFlightEmittedHtmlsRef = useRef<Set<string>>(new Set());
  const pendingHtmlRef = useRef<string | null>(null);
  const pendingChangeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onChangeHtmlRef = useRef(onChangeHtml);
  onChangeHtmlRef.current = onChangeHtml;

  const flushPendingHtml = () => {
    if (pendingChangeTimerRef.current !== null) {
      clearTimeout(pendingChangeTimerRef.current);
      pendingChangeTimerRef.current = null;
    }
    if (pendingHtmlRef.current !== null) {
      const htmlToEmit = pendingHtmlRef.current;
      pendingHtmlRef.current = null;
      inFlightEmittedHtmlsRef.current.add(htmlToEmit);
      onChangeHtmlRef.current(htmlToEmit);
    }
  };

  useEffect(() => {
    return () => {
      flushPendingHtml();
    };
  }, []);
  const onClickMentionRef = useRef(onClickMention);
  onClickMentionRef.current = onClickMention;

  const [renderTick, setRenderTick] = useState(0);
  const [triggerState, setTriggerState] = useState<InlineTriggerState | null>(null);
  const [triggerActiveIdx, setTriggerActiveIdx] = useState<number>(0);

  const [recentColors, setRecentColors] = useState<RecentNotionColor[]>(() =>
    loadRecentNotionColors()
  );
  const [linkDraftUrl, setLinkDraftUrl] = useState('');

  const [bubbleCoords, setBubbleCoords] = useState<{ top: number; left: number } | null>(null);
  const [popupSubMenu, setPopupSubMenu] = useState<'turnInto' | 'color' | 'link' | 'more' | null>(
    null
  );
  const isMouseSelectingRef = useRef<boolean>(false);

  const [hoveredUnit, setHoveredUnit] = useState<DraggableRowUnit | null>(null);
  const [actionMenuUnit, setActionMenuUnit] = useState<DraggableRowUnit | null>(null);
  const [blockMenuSub, setBlockMenuSub] = useState<'turnInto' | 'color' | null>(null);

  const [activeTableCoords, setActiveTableCoords] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);
  const [tableCellColorOpen, setTableCellColorOpen] = useState(false);

  const [dragState, setDragState] = useState<{
    fromUnit: DraggableRowUnit;
    kind: 'line';
    lineTop: number;
    lineLeft: number;
    ghostX: number;
    ghostY: number;
    ghostLines: DragGhostLine[];
    totalCount: number;
  } | null>(null);
  const [droppedHighlightRect, setDroppedHighlightRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const droppedHighlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!droppedHighlightRect) return;
    const clear = () => setDroppedHighlightRect(null);
    window.addEventListener('pointerdown', clear, { capture: true, once: true });
    window.addEventListener('keydown', clear, { capture: true, once: true });
    return () => {
      window.removeEventListener('pointerdown', clear, { capture: true });
      window.removeEventListener('keydown', clear, { capture: true });
    };
  }, [droppedHighlightRect]);

  const triggerToggleDetails = useCallback((ed: Editor) => {
    insertOutlinerCollapsibleBlock(ed);
  }, []);

  const slashItems: SlashCommandItem[] = useMemo(
    () => [
      {
        id: 'paragraph',
        label: 'Texto normal',
        description: 'Párrafo de texto estándar',
        keywords: 'texto parrafo p normal',
        liftEmptyListItem: true,
        icon: <Pilcrow className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setParagraph().run(),
      },
      {
        id: 'h1',
        label: 'Título 1',
        description: 'Encabezado principal de sección',
        keywords: 'titulo 1 h1 heading grande',
        liftEmptyListItem: true,
        icon: <Heading1 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
      },
      {
        id: 'h2',
        label: 'Título 2',
        description: 'Subtítulo de sección',
        keywords: 'titulo 2 h2 heading subtitulo',
        liftEmptyListItem: true,
        icon: <Heading2 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
      },
      {
        id: 'h3',
        label: 'Título 3',
        description: 'Apartado o subsección',
        keywords: 'titulo 3 h3 heading',
        liftEmptyListItem: true,
        icon: <Heading3 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
      },
      {
        id: 'h4',
        label: 'Título 4',
        description: 'Subapartado o nivel inferior',
        keywords: 'titulo 4 h4 heading',
        liftEmptyListItem: true,
        icon: <Heading4 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 4 }).run(),
      },
      {
        id: 'bullet',
        label: 'Lista con viñetas',
        description: 'Lista simple de elementos',
        keywords: 'lista vinetas bullets ul',
        icon: <List className="w-4 h-4" />,
        run: (ed, range) => {
          ed.chain().focus().deleteRange(range).run();
          toggleListPreservingIndent(ed, 'bulletList');
        },
      },
      {
        id: 'ordered',
        label: 'Lista numerada',
        description: 'Pasos ordenados 1, 2, 3',
        keywords: 'lista numerada ol pasos',
        icon: <ListOrdered className="w-4 h-4" />,
        run: (ed, range) => {
          ed.chain().focus().deleteRange(range).run();
          toggleListPreservingIndent(ed, 'orderedList');
        },
      },
      {
        id: 'task',
        label: 'Checklist',
        description: 'Lista de tareas marcables [ ]',
        keywords: 'checklist tareas todo checkbox check',
        icon: <CheckSquare className="w-4 h-4" />,
        run: (ed, range) => {
          ed.chain().focus().deleteRange(range).run();
          toggleListPreservingIndent(ed, 'taskList');
        },
      },
      {
        id: 'toggle',
        label: 'Bloque desplegable (Outliner)',
        description: 'Inserta bloque padre e hijo indentado colapsable',
        keywords: 'toggle desplegable colapsable acordeon outliner lista',
        liftEmptyListItem: true,
        icon: <ListCollapse className="w-4 h-4 text-indigo-600" />,
        run: (ed, range) => {
          insertOutlinerCollapsibleBlock(ed, range);
        },
      },
      {
        id: 'table',
        label: 'Tabla (3×3)',
        description: 'Tabla editable con fila de cabecera',
        keywords: 'tabla table filas columnas matriz',
        liftEmptyListItem: true,
        icon: <Table2 className="w-4 h-4" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        id: 'callout-info',
        label: 'Callout (Info)',
        description: 'Bloque destacado para acuerdos o notas',
        keywords: 'callout destacado nota info aviso',
        liftEmptyListItem: true,
        icon: <MessageSquareQuote className="w-4 h-4 text-indigo-500" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).setCallout({ tone: 'info', emoji: '💡' }).run(),
      },
      {
        id: 'callout-warning',
        label: 'Callout (Alerta)',
        description: 'Bloque destacado para riesgos o bloqueos',
        keywords: 'callout alerta riesgo warning bloqueo',
        liftEmptyListItem: true,
        icon: <MessageSquareQuote className="w-4 h-4 text-amber-500" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).setCallout({ tone: 'warning', emoji: '⚠️' }).run(),
      },
      {
        id: 'quote',
        label: 'Cita',
        description: 'Bloque de cita textual',
        keywords: 'cita blockquote quote',
        liftEmptyListItem: true,
        icon: <Quote className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleBlockquote().run(),
      },
      {
        id: 'code',
        label: 'Bloque de código',
        description: 'Fragmento técnico o comandos',
        keywords: 'codigo code pre snippet',
        liftEmptyListItem: true,
        icon: <FileCode2 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleCodeBlock().run(),
      },
      {
        id: 'hr',
        label: 'Separador horizontal',
        description: 'Línea divisoria de secciones',
        keywords: 'separador linea divisor hr',
        liftEmptyListItem: true,
        icon: <Minus className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHorizontalRule().run(),
      },
      {
        id: 'mention',
        label: 'Mencionar elemento (@)',
        description: 'Enlazar Release, Proyecto, Tarea o Hito',
        keywords: 'mencion mention @ gantt enlace release proyecto tarea',
        icon: <AtSign className="w-4 h-4 text-indigo-600" />,
        run: (ed, range, openMentionAfter) => {
          ed.chain().focus().deleteRange(range).insertContent('@').run();
          openMentionAfter();
        },
      },
    ],
    []
  );

  const filteredSlashItems = useMemo(() => {
    if (!triggerState || triggerState.kind !== 'slash') return [];
    const q = triggerState.query.trim().toLowerCase();
    if (!q) return slashItems;
    return slashItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [triggerState, slashItems]);

  const filteredMentionItems = useMemo(() => {
    if (!triggerState || triggerState.kind !== 'mention') return [];
    const q = triggerState.query.trim().toLowerCase();
    const list = !q
      ? mentionCandidates
      : mentionCandidates.filter(
          (c) =>
            c.label.toLowerCase().includes(q) ||
            (c.code || '').toLowerCase().includes(q) ||
            (c.subtitle || '').toLowerCase().includes(q)
        );
    return list.slice(0, 14);
  }, [triggerState, mentionCandidates]);

  const dismissedTagKeyRef = useRef<string | null>(null);

  const filteredTagItems = useMemo(() => {
    if (!triggerState || triggerState.kind !== 'tag' || tagSuggestions.length === 0) return [];
    return filterTagSuggestionsForToken(
      tagSuggestions,
      {
        hasHash: Boolean(triggerState.hasHash),
        query: triggerState.query,
        rawLength: triggerState.to - triggerState.from,
      },
      undefined,
      8
    );
  }, [triggerState, tagSuggestions]);

  const pastePlainNextRef = useRef<number>(0);

  const keyboardNavRef = useRef<{
    triggerState: InlineTriggerState | null;
    triggerActiveIdx: number;
    filteredSlashItems: SlashCommandItem[];
    filteredMentionItems: FreeNoteMentionCandidate[];
    filteredTagItems: TagSuggestionLike[];
    applySlashItem: (item: SlashCommandItem) => void;
    applyMentionItem: (candidate: FreeNoteMentionCandidate) => void;
    applyTagItem: (tag: string) => void;
    dismissTrigger: () => void;
  }>({
    triggerState: null,
    triggerActiveIdx: 0,
    filteredSlashItems: [],
    filteredMentionItems: [],
    filteredTagItems: [],
    applySlashItem: () => {},
    applyMentionItem: () => {},
    applyTagItem: () => {},
    dismissTrigger: () => {},
  });

  const syncInlineTriggerAndBubble = useCallback((ed: Editor) => {
    const canvas = canvasRef.current;
    if (!canvas) {
      setTriggerState(null);
      setBubbleCoords(null);
      return;
    }

    const { selection, doc } = ed.state;
    const { from, to, empty, $from } = selection;

    if (!empty) {
      setTriggerState(null);
      if (isMouseSelectingRef.current || ed.isActive('ganttMention')) {
        if (isMouseSelectingRef.current) {
          setBubbleCoords(null);
          setPopupSubMenu(null);
        } else {
          setBubbleCoords(null);
        }
        return;
      }
      try {
        const cFrom = ed.view.coordsAtPos(from);
        const cTo = ed.view.coordsAtPos(to);
        const canvasRect = canvas.getBoundingClientRect();
        const anchorLeft = Math.min(cFrom.left, cTo.left) - canvasRect.left;
        const clampedLeft = Math.max(
          16,
          Math.min(anchorLeft, Math.max(16, canvasRect.width - 256))
        );
        const spaceBelow =
          typeof window !== 'undefined' ? window.innerHeight - cTo.bottom : 400;
        const spaceAbove = cFrom.top;
        const top =
          spaceBelow < 220 && spaceAbove > 210
            ? Math.max(4, cFrom.top - canvasRect.top - 134)
            : Math.max(4, cTo.bottom - canvasRect.top + 8);
        setBubbleCoords({ top, left: clampedLeft });
      } catch {
        setBubbleCoords(null);
      }
      return;
    }

    setBubbleCoords(null);
    setPopupSubMenu(null);

    if (!$from.parent.isTextblock || ed.isActive('codeBlock')) {
      setTriggerState(null);
      return;
    }

    const blockStart = $from.start();
    const textBefore = doc.textBetween(blockStart, from, '\n', '\ufffc');
    const slashMatch = textBefore.match(/(?:^|\s)(\/)([^\s/@\ufffc]{0,20})$/);
    const mentionMatch = !slashMatch
      ? textBefore.match(/(?:^|\s)(@)([^/@\n\ufffc]{0,28})$/)
      : null;

    const activeMatch = slashMatch || mentionMatch;
    if (activeMatch) {
      dismissedTagKeyRef.current = null;
      const marker = activeMatch[1];
      const query = activeMatch[2] || '';
      const triggerFrom = from - query.length - 1;
      try {
        const coords = ed.view.coordsAtPos(from);
        const canvasRect = canvas.getBoundingClientRect();
        const top = coords.bottom - canvasRect.top + 6;
        const left = Math.max(16, Math.min(coords.left - canvasRect.left, Math.max(16, canvasRect.width - 300)));
        setTriggerState((prev) => {
          const nextKind: 'slash' | 'mention' = marker === '/' ? 'slash' : 'mention';
          if (!prev || prev.kind !== nextKind || prev.query !== query) {
            setTriggerActiveIdx(0);
          }
          return {
            kind: nextKind,
            query,
            from: triggerFrom,
            to: from,
            top,
            left,
          };
        });
      } catch {
        setTriggerState(null);
      }
      return;
    }

    // Tag auto-detection (Option 1): `#...` always triggers; bare word >= 3 chars triggers without generic system tags.
    if (tagSuggestions.length > 0) {
      const tagToken = extractTrailingTagToken(textBefore, 3);
      if (tagToken) {
        const tokenKey = `${from - tagToken.rawLength}:${tagToken.hasHash ? '#' : ''}${tagToken.query}`;
        if (dismissedTagKeyRef.current !== tokenKey) {
          const preview = filterTagSuggestionsForToken(tagSuggestions, tagToken, undefined, 1);
          if (preview.length > 0) {
            const triggerFrom = from - tagToken.rawLength;
            try {
              const coords = ed.view.coordsAtPos(from);
              const canvasRect = canvas.getBoundingClientRect();
              const top = coords.bottom - canvasRect.top + 6;
              const left = Math.max(16, Math.min(coords.left - canvasRect.left, Math.max(16, canvasRect.width - 300)));
              setTriggerState((prev) => {
                if (
                  !prev ||
                  prev.kind !== 'tag' ||
                  prev.query !== tagToken.query ||
                  Boolean(prev.hasHash) !== tagToken.hasHash
                ) {
                  // With `#`, pre-select 0 so Enter accepts; without `#`, start at -1 so plain Enter inserts newline.
                  setTriggerActiveIdx(tagToken.hasHash ? 0 : -1);
                }
                return {
                  kind: 'tag',
                  query: tagToken.query,
                  hasHash: tagToken.hasHash,
                  from: triggerFrom,
                  to: from,
                  top,
                  left,
                };
              });
              return;
            } catch {
              setTriggerState(null);
              return;
            }
          }
        }
      } else {
        dismissedTagKeyRef.current = null;
      }
    }

    setTriggerState(null);
  }, [tagSuggestions]);

  const CustomListItem = useMemo(
    () => ListItem.extend({ content: '(paragraph|heading) block*' }),
    []
  );
  const CustomTaskItem = useMemo(
    () => TaskItem.extend({ content: '(paragraph|heading) block*' }),
    []
  );

  const editor = useEditor({
    immediatelyRender: false,
    content: contentHtml || '<p></p>',
    extensions: [
      StarterKit.configure({
        listItem: false,
        heading: { levels: [1, 2, 3, 4] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            class: 'text-indigo-600 dark:text-indigo-400 underline underline-offset-2 cursor-pointer',
          },
        },
        dropcursor: { color: '#4F46E5', width: 2 },
      }),
      CustomListItem,
      Placeholder.configure({
        includeChildren: true,
        placeholder: ({ node }) => {
          if (node.type.name === 'heading') return 'Título de sección...';
          if (node.type.name === 'paragraph') {
            return "Escribe algo, '/' para bloques, Tab para anidar o '@' para Gantt...";
          }
          return '';
        },
      }),
      TaskList,
      CustomTaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      CustomTableHeader,
      CustomTableCell,
      TextStyle,
      Color,
      BackgroundColor,
      Highlight.configure({ multicolor: true }),
      CalloutNode,
      GanttMentionNode,
      GanttShortcutsExtension,
      IndentCollapsibleExtension,
      InlineRichChipsExtension,
      SearchHighlightExtension,
    ],
    editorProps: {
      attributes: {
        class: `notion-lite-prosemirror focus:outline-none ${
          compactHeight
            ? 'min-h-[64px] pb-1'
            : compact
            ? 'min-h-[150px] pb-3'
            : 'min-h-[340px] pb-8'
        }`,
        'data-testid': 'notion-lite-prosemirror',
      },
      transformPastedHTML: (html) => normalizePastedClipboardHtml(html),
      handleDOMEvents: {
        copy: (view, event) => {
          const { selection } = view.state;
          if (selection.empty || !event.clipboardData) return false;
          try {
            const slice = selection.content();
            const { dom, text } = view.serializeForClipboard(slice);
            const formattedHtml = noteHtmlToTeamsFriendlyHtml('', dom.innerHTML);
            event.clipboardData.setData('text/html', formattedHtml);
            event.clipboardData.setData('text/plain', text);
            event.preventDefault();
            return true;
          } catch {
            return false;
          }
        },
        paste: (view, event) => {
          if (
            pastePlainNextRef.current > 0 &&
            Date.now() - pastePlainNextRef.current < 1000 &&
            event.clipboardData
          ) {
            pastePlainNextRef.current = 0;
            const plain = event.clipboardData.getData('text/plain');
            event.preventDefault();
            if (plain) {
              view.dispatch(view.state.tr.insertText(plain));
            }
            return true;
          }
          return false;
        },
      },
      handleKeyDown: (_view, event) => {
        if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === 'v') {
          pastePlainNextRef.current = Date.now();
          return false;
        }
        const nav = keyboardNavRef.current;
        if (!nav.triggerState) return false;
        const listLen =
          nav.triggerState.kind === 'slash'
            ? nav.filteredSlashItems.length
            : nav.triggerState.kind === 'mention'
            ? nav.filteredMentionItems.length
            : nav.filteredTagItems.length;

        if (event.key === 'Escape') {
          event.preventDefault();
          nav.dismissTrigger();
          return true;
        }
        if (nav.triggerState.kind === 'tag' && event.key === ' ') {
          nav.dismissTrigger();
          return false;
        }
        if (listLen === 0) return false;

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setTriggerActiveIdx((idx) => (idx < 0 ? 0 : (idx + 1) % listLen));
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setTriggerActiveIdx((idx) => (idx < 0 ? listLen - 1 : (idx - 1 + listLen) % listLen));
          return true;
        }
        if (nav.triggerState.kind === 'tag') {
          const isBareTag = !nav.triggerState.hasHash;
          if (event.key === 'Tab') {
            event.preventDefault();
            if (event.shiftKey) {
              setTriggerActiveIdx((idx) => (idx < 0 ? listLen - 1 : (idx - 1 + listLen) % listLen));
            } else {
              setTriggerActiveIdx((idx) => (idx < 0 ? 0 : (idx + 1) % listLen));
            }
            return true;
          }
          if (event.key === 'Enter' && (!isBareTag || nav.triggerActiveIdx >= 0)) {
            event.preventDefault();
            const safeIdx = Math.min(Math.max(nav.triggerActiveIdx, 0), listLen - 1);
            nav.applyTagItem(nav.filteredTagItems[safeIdx].tag);
            return true;
          }
          return false;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          const safeIdx = Math.min(Math.max(nav.triggerActiveIdx, 0), listLen - 1);
          if (nav.triggerState.kind === 'slash') {
            nav.applySlashItem(nav.filteredSlashItems[safeIdx]);
          } else {
            nav.applyMentionItem(nav.filteredMentionItems[safeIdx]);
          }
          return true;
        }
        return false;
      },
      handleClick: (_view, _pos, event) => {
        const target = event.target as HTMLElement | null;
        const mentionEl = target?.closest?.('[data-type="gantt-mention"]') as HTMLElement | null;
        if (mentionEl) {
          event.preventDefault();
          const id = mentionEl.getAttribute('data-entity-id') || '';
          const entityType =
            (mentionEl.getAttribute('data-entity-type') as FreeNoteMentionEntityType) || 'task';
          const label = mentionEl.getAttribute('data-label') || mentionEl.textContent || '';
          if (id) {
            onClickMentionRef.current({ id, entityType, label });
          }
          return true;
        }
        const linkEl = target?.closest?.('a[href]') as HTMLAnchorElement | null;
        if (linkEl && (event.metaKey || event.ctrlKey)) {
          const href = linkEl.getAttribute('href');
          if (href && /^https?:\/\//i.test(href)) {
            window.open(href, '_blank', 'noopener,noreferrer');
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      const nextHtml = ed.getHTML();
      lastEmittedHtmlRef.current = nextHtml;
      pendingHtmlRef.current = nextHtml;
      // Avoid blocking fast typing (especially on Windows Edge) with full App re-renders per keystroke;
      // flush on a short debounce, blur, or unmount.
      if (pendingChangeTimerRef.current !== null) {
        clearTimeout(pendingChangeTimerRef.current);
      }
      pendingChangeTimerRef.current = setTimeout(() => {
        pendingChangeTimerRef.current = null;
        if (pendingHtmlRef.current !== null) {
          const htmlToEmit = pendingHtmlRef.current;
          pendingHtmlRef.current = null;
          inFlightEmittedHtmlsRef.current.add(htmlToEmit);
          onChangeHtmlRef.current(htmlToEmit);
        }
      }, 120);
      syncInlineTriggerAndBubble(ed);
      setHoveredUnit((prev) =>
        prev && (prev.from > ed.state.doc.content.size || prev.to > ed.state.doc.content.size)
          ? null
          : prev
      );
      setActionMenuUnit((prev) =>
        prev && (prev.from > ed.state.doc.content.size || prev.to > ed.state.doc.content.size)
          ? null
          : prev
      );
      setRenderTick((t) => t + 1);
      onSearchMatchCountChangeRef.current?.(getSearchHighlightMatchCount(ed));
    },
    onBlur: () => {
      flushPendingHtml();
    },
    onSelectionUpdate: ({ editor: ed }) => {
      syncInlineTriggerAndBubble(ed);
      setHoveredUnit((prev) =>
        prev && (prev.from > ed.state.doc.content.size || prev.to > ed.state.doc.content.size)
          ? null
          : prev
      );
      setActionMenuUnit((prev) =>
        prev && (prev.from > ed.state.doc.content.size || prev.to > ed.state.doc.content.size)
          ? null
          : prev
      );
      setRenderTick((t) => t + 1);
    },
  });

  useEffect(() => {
    if (editorRef) {
      editorRef.current = editor;
    }
  }, [editor, editorRef]);

  const onSearchMatchCountChangeRef = useRef(onSearchMatchCountChange);
  onSearchMatchCountChangeRef.current = onSearchMatchCountChange;

  useEffect(() => {
    if (!editor) return;
    if (contentHtml === lastEmittedHtmlRef.current) {
      // Parent has caught up to our latest local edit — safe to clear in-flight echoes
      inFlightEmittedHtmlsRef.current.clear();
      return;
    }
    // Ignore stale React echoes of HTML that this editor instance recently emitted while typing rapidly
    if (inFlightEmittedHtmlsRef.current.has(contentHtml)) {
      return;
    }
    // If there are still unflushed local keystrokes in the debounce buffer and the editor is focused,
    // never overwrite the user's active typing with an older parent snapshot.
    if (pendingHtmlRef.current !== null && editor.isFocused) {
      return;
    }
    lastEmittedHtmlRef.current = contentHtml;
    pendingHtmlRef.current = null;
    if (pendingChangeTimerRef.current !== null) {
      clearTimeout(pendingChangeTimerRef.current);
      pendingChangeTimerRef.current = null;
    }
    inFlightEmittedHtmlsRef.current.clear();
    editor.commands.setContent(contentHtml || '<p></p>', { emitUpdate: false });
    setTriggerState(null);
    setHoveredUnit(null);
    setActionMenuUnit(null);
    setRenderTick((t) => t + 1);
  }, [contentHtml, editor]);

  useEffect(() => {
    if (!editor) return;
    const terms = searchHighlightTerms ?? [];
    editor.commands.setSearchHighlights(terms, activeSearchMatchIdx);
    const count = getSearchHighlightMatchCount(editor);
    onSearchMatchCountChangeRef.current?.(count);

    if (terms.length === 0 || count === 0) return;

    const clampedIdx = Math.max(0, Math.min(activeSearchMatchIdx, count - 1));
    let raf1 = 0;
    let raf2 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el =
          editor.view.dom.querySelector<HTMLElement>(
            `[data-search-match-idx="${clampedIdx}"]`
          ) ||
          editor.view.dom.querySelector<HTMLElement>(
            '[data-search-match-active="true"], .nv-search-match'
          );
        if (!el) return;
        // Auto-expand any collapsed Outliner ancestor (block or nested list) hiding this match
        try {
          const matchPos = editor.view.posAtDOM(el, 0);
          if (typeof matchPos === 'number' && matchPos >= 0) {
            expandCollapsedAncestorsAtPos(editor.view, matchPos);
          }
        } catch {
          // ignore fallback
        }
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    });

    return () => {
      if (raf1) window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [editor, searchHighlightTerms, activeSearchMatchIdx, searchScrollSeq, contentHtml]);

  useEffect(() => {
    if (!editor || typeof document === 'undefined') return;
    const pmEl = editor.view.dom;
    const mentionNodes = pmEl.querySelectorAll<HTMLElement>('[data-type="gantt-mention"]');
    mentionNodes.forEach((el) => {
      const eid = el.getAttribute('data-entity-id') || '';
      const exists = liveEntityIds.has(eid);
      if (!exists) {
        el.setAttribute('data-mention-missing', 'true');
        el.setAttribute('title', 'Elemento no presente en el plan actual');
      } else {
        el.removeAttribute('data-mention-missing');
        el.setAttribute('title', 'Clic para abrir y resaltar en el Gantt');
      }
    });
  }, [editor, liveEntityIds, contentHtml]);

  const applySlashItem = useCallback(
    (item: SlashCommandItem) => {
      if (!editor || !triggerState) return;
      const range = { from: triggerState.from, to: triggerState.to };
      setTriggerState(null);
      if (item.liftEmptyListItem) {
        const $from = editor.state.doc.resolve(range.from);
        const paragraphTextLen = $from.parent.textContent.length;
        const slashLen = range.to - range.from;
        if (paragraphTextLen === slashLen) {
          if (editor.isActive('taskItem')) {
            editor.chain().focus().deleteRange(range).liftListItem('taskItem').run();
            const cur = editor.state.selection.from;
            item.run(editor, { from: cur, to: cur }, () => {
              setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
            });
            return;
          }
          if (editor.isActive('listItem')) {
            editor.chain().focus().deleteRange(range).liftListItem('listItem').run();
            const cur = editor.state.selection.from;
            item.run(editor, { from: cur, to: cur }, () => {
              setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
            });
            return;
          }
        }
      }
      item.run(editor, range, () => {
        setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
      });
    },
    [editor, triggerState, syncInlineTriggerAndBubble]
  );

  const applyMentionItem = useCallback(
    (candidate: FreeNoteMentionCandidate) => {
      if (!editor || !triggerState) return;
      const range = { from: triggerState.from, to: triggerState.to };
      setTriggerState(null);
      editor
        .chain()
        .focus()
        .deleteRange(range)
        .insertGanttMention({
          id: candidate.id,
          entityType: candidate.entityType,
          label: candidate.label,
          code: candidate.code,
        })
        .run();
    },
    [editor, triggerState]
  );

  const applyTagItem = useCallback(
    (tag: string) => {
      if (!editor || !triggerState) return;
      const clean = tag.trim().replace(/^#+/, '');
      if (!clean) return;
      const range = { from: triggerState.from, to: triggerState.to };
      dismissedTagKeyRef.current = null;
      setTriggerState(null);
      editor.chain().focus().deleteRange(range).insertContent(`#${clean} `).run();
    },
    [editor, triggerState]
  );

  keyboardNavRef.current = {
    triggerState,
    triggerActiveIdx,
    filteredSlashItems,
    filteredMentionItems,
    filteredTagItems,
    applySlashItem,
    applyMentionItem,
    applyTagItem,
    dismissTrigger: () => {
      if (triggerState?.kind === 'tag') {
        dismissedTagKeyRef.current = `${triggerState.from}:${triggerState.hasHash ? '#' : ''}${triggerState.query}`;
      }
      setTriggerState(null);
    },
  };

  const syncActiveTableCoords = useCallback((ed: Editor | null) => {
    const canvas = canvasRef.current;
    if (!ed || !canvas || !ed.isActive('table')) {
      setActiveTableCoords(null);
      setTableCellColorOpen(false);
      return;
    }
    try {
      const domAt = ed.view.domAtPos(ed.state.selection.$from.pos);
      const baseNode =
        domAt.node.nodeType === 1 ? (domAt.node as HTMLElement) : domAt.node.parentElement;
      const tableEl = baseNode?.closest?.('table') as HTMLTableElement | null;
      if (!tableEl) {
        setActiveTableCoords(null);
        return;
      }
      const tableRect = tableEl.getBoundingClientRect();
      const canvasRect = canvas.getBoundingClientRect();
      setActiveTableCoords({
        top: tableRect.top - canvasRect.top,
        left: tableRect.left - canvasRect.left,
        width: tableRect.width,
      });
    } catch {
      setActiveTableCoords(null);
    }
  }, []);

  useEffect(() => {
    if (!actionMenuUnit && !tableCellColorOpen && !popupSubMenu) {
      return;
    }
    const onOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-editor-popover="true"]')) return;
      setActionMenuUnit(null);
      setBlockMenuSub(null);
      setTableCellColorOpen(false);
      setPopupSubMenu(null);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [actionMenuUnit, tableCellColorOpen, popupSubMenu]);

  useEffect(() => {
    if (!editor || typeof window === 'undefined') return;
    syncActiveTableCoords(editor);
    const onResize = () => syncActiveTableCoords(editor);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [editor, renderTick, syncActiveTableCoords]);

  useEffect(() => {
    if (!editor || typeof window === 'undefined') return;
    const onMouseUp = () => {
      if (!isMouseSelectingRef.current) return;
      isMouseSelectingRef.current = false;
      requestAnimationFrame(() => {
        if (editor && !editor.isDestroyed) {
          syncInlineTriggerAndBubble(editor);
          syncActiveTableCoords(editor);
        }
      });
    };
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [editor, syncInlineTriggerAndBubble, syncActiveTableCoords]);

  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragState || actionMenuUnit || tableCellColorOpen || !editor) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const target = e.target as HTMLElement | null;
    if (
      target?.closest?.('[data-block-gutter="true"]') ||
      target?.closest?.('[data-table-floating-bar="true"]') ||
      target?.closest?.('[data-indent-collapse-toggle]')
    ) {
      return;
    }
    const pmEl = canvas.querySelector<HTMLElement>('.ProseMirror');
    if (!pmEl) return;

    // Do not show left-gutter drag/+ handles on tables (table has its own floating bar)
    if (target?.closest?.('table')) {
      setHoveredUnit(null);
      return;
    }

    const canvasRect = canvas.getBoundingClientRect();
    const relY = e.clientY - canvasRect.top;

    const rows = collectInteractiveRows(editor, pmEl, canvasRect);
    if (rows.length === 0) {
      setHoveredUnit(null);
      return;
    }

    // Match deepest / innermost row first so nested list items & toggle children win cleanly
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const row = rows[i];
      if (relY >= row.top - 5 && relY <= row.top + row.height + 5) {
        setHoveredUnit(row);
        return;
      }
    }

    // Fallback: if cursor sits over expanded content container or trailing area, match closest container or last row
    for (let i = rows.length - 1; i >= 0; i -= 1) {
      const row = rows[i];
      if (relY >= row.top - 5 && relY <= row.bottom + 5) {
        setHoveredUnit(row);
        return;
      }
    }
    setHoveredUnit(rows[rows.length - 1]);
  };

  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    unit: DraggableRowUnit
  ) => {
    if (!editor || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const canvas = canvasRef.current;
    const pmEl = canvas?.querySelector<HTMLElement>('.ProseMirror');
    if (!canvas || !pmEl) return;

    const selUnit = resolveUnitFromSelection(editor);
    const selSubtree =
      selUnit &&
      (selUnit.crossLevelSelection ||
        (selUnit.selectedEndIndex != null && selUnit.selectedEndIndex > selUnit.indexInParent))
        ? resolveUnitSubtreeRange(editor.state.doc, selUnit)
        : null;
    const isUnitInsideMultiSelection = Boolean(
      selUnit &&
        selSubtree &&
        selSubtree.nodes.length > 1 &&
        unit.from >= selSubtree.from &&
        unit.to <= selSubtree.to
    );
    const dragUnit =
      isUnitInsideMultiSelection && selUnit
        ? {
            ...unit,
            ...selUnit,
            top: unit.top,
            bottom: unit.bottom,
            height: unit.height,
            rowLeft: unit.rowLeft,
          }
        : unit;

    const canvasRect = canvas.getBoundingClientRect();
    const rowsSnapshot = collectInteractiveRows(editor, pmEl, canvasRect);
    const dropGaps = collectDropGapsForUnit(editor, dragUnit, rowsSnapshot, canvasRect);
    const dragSubtree = resolveUnitSubtreeRange(editor.state.doc, dragUnit);
    const ghostPreview = buildDragGhostLines(dragSubtree.nodes);

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let latestGap: DropGapTarget | null = null;

    const pickClosestGap = (clientX: number, clientY: number): DropGapTarget | null => {
      if (dropGaps.length === 0) return null;
      const relY = clientY - canvasRect.top;
      const relX = clientX - canvasRect.left;
      let minVert = Infinity;
      for (let i = 0; i < dropGaps.length; i += 1) {
        const d = Math.abs(relY - dropGaps[i].lineTop);
        if (d < minVert) minVert = d;
      }
      // Among gaps within 6px vertically of the closest row boundary, choose the horizontal level
      // (root vs nested) closest to the pointer X — matching Notion's nested drop indicator.
      let best = dropGaps[0];
      let bestScore = Infinity;
      for (let i = 0; i < dropGaps.length; i += 1) {
        const g = dropGaps[i];
        const vertDist = Math.abs(relY - g.lineTop);
        if (vertDist > minVert + 6) continue;
        const horizDist = Math.abs(relX - (g.lineLeft + 24));
        const score = vertDist * 2 + horizDist;
        if (score < bestScore) {
          best = g;
          bestScore = score;
        }
      }
      return best;
    };

    const onMove = (moveEvt: PointerEvent) => {
      if (!moved && Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY) < 5) {
        return;
      }
      moved = true;
      setActionMenuUnit(null);
      setBubbleCoords(null);
      setPopupSubMenu(null);
      setDroppedHighlightRect(null);
      const chosen = pickClosestGap(moveEvt.clientX, moveEvt.clientY);
      if (chosen) {
        latestGap = chosen;
        setDragState({
          fromUnit: dragUnit,
          kind: chosen.kind,
          lineTop: chosen.lineTop,
          lineLeft: chosen.lineLeft,
          ghostX: moveEvt.clientX,
          ghostY: moveEvt.clientY,
          ghostLines: ghostPreview.lines,
          totalCount: ghostPreview.totalCount,
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragState(null);

      if (!moved) {
        try {
          const range = resolveUnitSubtreeRange(editor.state.doc, unit);
          const tr = editor.state.tr;
          const maxPos = tr.doc.content.size;
          const safeFrom = Math.max(0, Math.min(range.from, maxPos));
          const safeTo = Math.max(safeFrom, Math.min(range.to, maxPos));
          const startSel = TextSelection.near(tr.doc.resolve(safeFrom), 1);
          const endSel = TextSelection.near(tr.doc.resolve(safeTo), -1);
          const selFrom = Math.min(startSel.from, endSel.to);
          const selTo = Math.max(startSel.from, endSel.to);
          tr.setSelection(TextSelection.create(tr.doc, selFrom, selTo));
          editor.view.dispatch(tr);
          editor.view.focus();
        } catch {
          // ignore selection edge cases
        }
        setActionMenuUnit((prev) => (prev?.uid === unit.uid ? null : unit));
        return;
      }
      if (latestGap) {
        const moveRes = executeMoveUnitToGap(editor, dragUnit, latestGap);
        if (moveRes) {
          requestAnimationFrame(() => {
            const cEl = canvasRef.current;
            if (!cEl || !editor.view) return;
            const cRect = cEl.getBoundingClientRect();
            let top = Infinity;
            let bottom = -Infinity;
            let left = Infinity;
            let right = -Infinity;
            try {
              const doc = editor.state.doc;
              const startPos = Math.max(0, Math.min(moveRes.movedFrom, doc.content.size));
              const endPos = Math.max(startPos, Math.min(moveRes.movedTo, doc.content.size));
              doc.nodesBetween(startPos, endPos, (_node, pos) => {
                if (pos < startPos || pos >= endPos) return true;
                const dom = editor.view.nodeDOM(pos);
                if (dom instanceof HTMLElement) {
                  const r = dom.getBoundingClientRect();
                  if (r.width > 0 && r.height > 0) {
                    top = Math.min(top, r.top);
                    bottom = Math.max(bottom, r.bottom);
                    left = Math.min(left, r.left);
                    right = Math.max(right, r.right);
                  }
                }
                return false;
              });
            } catch {
              // ignore
            }
            if (Number.isFinite(top) && bottom > top) {
              setDroppedHighlightRect({
                top: Math.max(0, top - cRect.top - 2),
                left: Math.max(36, left - cRect.left - 6),
                width: Math.max(80, right - left + 12),
                height: Math.max(22, bottom - top + 4),
              });
              if (droppedHighlightTimerRef.current) {
                clearTimeout(droppedHighlightTimerRef.current);
              }
              droppedHighlightTimerRef.current = setTimeout(() => {
                setDroppedHighlightRect(null);
                droppedHighlightTimerRef.current = null;
              }, 2400);
            }
          });
        }
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleAddBelowUnit = (unit: DraggableRowUnit) => {
    if (!editor) return;
    setHoveredUnit(null);
    setActionMenuUnit(null);

    if (unit.nodeType === 'listItem' || unit.nodeType === 'taskItem') {
      const attrs = unit.nodeType === 'taskItem' ? { checked: false } : {};
      editor
        .chain()
        .focus()
        .insertContentAt(unit.to, {
          type: unit.nodeType,
          attrs,
          content: [{ type: 'paragraph', content: [{ type: 'text', text: '/' }] }],
        })
        .setTextSelection(unit.to + 3)
        .run();
      setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
      return;
    }

    editor
      .chain()
      .focus()
      .insertContentAt(unit.to, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
      .setTextSelection(unit.to + 2)
      .run();
    setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
  };

  const handleAddBlockAtEnd = () => {
    if (!editor) return;
    const endPos = editor.state.doc.content.size;
    editor
      .chain()
      .focus()
      .insertContentAt(endPos, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
      .setTextSelection(endPos + 2)
      .run();
    setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
  };

  const handleDuplicateUnit = (unit: DraggableRowUnit) => {
    if (!editor) return;
    const subtree = resolveUnitSubtreeRange(editor.state.doc, unit);
    if (subtree.nodes.length === 0) return;
    editor
      .chain()
      .focus()
      .insertContentAt(
        subtree.to,
        subtree.nodes.map((n) => n.toJSON())
      )
      .run();
    setActionMenuUnit(null);
  };

  const handleDeleteUnit = (unit: DraggableRowUnit) => {
    if (!editor) return;
    const { doc } = editor.state;
    const subtree = resolveUnitSubtreeRange(doc, unit);
    const parentNode = unit.parentDepth === 0 ? doc : safeNodeAt(doc, unit.parentFrom);
    if (unit.parentDepth === 0 && subtree.nodes.length >= doc.childCount) {
      editor.chain().focus().clearContent(true).run();
    } else if (
      parentNode &&
      ['bulletList', 'orderedList', 'taskList', 'callout'].includes(parentNode.type.name) &&
      subtree.nodes.length >= parentNode.childCount
    ) {
      if (unit.parentDepth === 1 && doc.childCount <= 1) {
        editor.chain().focus().clearContent(true).run();
      } else {
        editor.chain().focus().deleteRange({ from: unit.parentFrom, to: unit.parentTo }).run();
      }
    } else {
      editor.chain().focus().deleteRange({ from: subtree.from, to: subtree.to }).run();
    }
    setActionMenuUnit(null);
    setHoveredUnit(null);
  };

  const applyNotionTextColor = useCallback(
    (sw: NotionColorSwatch) => {
      if (!editor) return;
      if (sw.value) {
        editor.chain().focus().setColor(sw.value).run();
        setRecentColors((prev) =>
          pushRecentNotionColor(prev, {
            kind: 'text',
            id: sw.id,
            label: sw.label,
            value: sw.value!,
            preview: sw.preview,
            darkPreview: sw.darkPreview,
          })
        );
      } else {
        editor.chain().focus().unsetColor().run();
      }
      setRenderTick((t) => t + 1);
    },
    [editor]
  );

  const applyNotionBgColor = useCallback(
    (sw: NotionColorSwatch) => {
      if (!editor) return;
      if (sw.value) {
        editor.chain().focus().setHighlight({ color: sw.value }).run();
        setRecentColors((prev) =>
          pushRecentNotionColor(prev, {
            kind: 'bg',
            id: sw.id,
            label: sw.label,
            value: sw.value!,
            preview: sw.preview,
            darkPreview: sw.darkPreview,
          })
        );
      } else {
        editor.chain().focus().unsetHighlight().unsetBackgroundColor().run();
      }
      setRenderTick((t) => t + 1);
    },
    [editor]
  );

  const selectUnitForStyling = useCallback(
    (unit: DraggableRowUnit) => {
      if (!editor) return;
      const fromPos = Math.min(unit.from + 1, editor.state.doc.content.size);
      const toPos = Math.max(fromPos, Math.min(unit.to - 1, editor.state.doc.content.size));
      editor.chain().focus().setTextSelection({ from: fromPos, to: toPos }).run();
    },
    [editor]
  );

  const applyOrClearLink = () => {
    if (!editor) return;
    const trimmed = linkDraftUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      const normalized =
        /^https?:\/\//i.test(trimmed) || trimmed.startsWith('mailto:')
          ? trimmed
          : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setPopupSubMenu(null);
    setLinkDraftUrl('');
  };

  const handleCopyCurrentSelection = useCallback(() => {
    if (!editor || typeof navigator === 'undefined') return;
    const { from, to } = editor.state.selection;
    if (from === to) return;
    const text = editor.state.doc.textBetween(from, to, '\n', ' ');
    navigator.clipboard?.writeText(text).catch(() => {});
  }, [editor]);

  const isInTable = Boolean(editor?.isActive('table'));
  const activeCellBgColor: string | null = editor
    ? ((editor.getAttributes('tableCell')?.backgroundColor as string | undefined) ||
        (editor.getAttributes('tableHeader')?.backgroundColor as string | undefined) ||
        null)
    : null;

  return (
    <div className="flex flex-col w-full">
      {/* Editor Canvas with Left Row/List-Item Gutter + Floating Table Toolbar + Notion Popups */}
      <div
        ref={canvasRef}
        onMouseDown={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest?.('.ProseMirror')) {
            isMouseSelectingRef.current = true;
          }
        }}
        onContextMenu={(e) => {
          if (!editor || e.shiftKey) return;
          const { empty } = editor.state.selection;
          if (!empty && canvasRef.current) {
            e.preventDefault();
            const rect = canvasRef.current.getBoundingClientRect();
            setBubbleCoords({
              top: Math.max(4, e.clientY - rect.top + 8),
              left: Math.max(16, Math.min(e.clientX - rect.left, Math.max(16, rect.width - 256))),
            });
          }
        }}
        onMouseMove={handleCanvasMouseMove}
        onMouseLeave={(e) => {
          const related = e.relatedTarget as HTMLElement | null;
          if (related?.closest?.('[data-table-floating-bar="true"]')) {
            return;
          }
          if (!dragState && !actionMenuUnit) setHoveredUnit(null);
        }}
        className={compact ? 'relative pl-11 pr-3' : 'relative pl-16 pr-7'}
      >
        {/* Left-Gutter + Add & Drag Handle (blocks AND individual list/checklist items) */}
        {hoveredUnit && editor && (() => {
          const hasCollapseToggle = computeIndentCollapseLayout(editor.state.doc).parents.some(
            (p) => p.pos === hoveredUnit.from
          );
          const baseOffset =
            hoveredUnit.nodeType === 'listItem'
              ? hasCollapseToggle
                ? compact
                  ? 68
                  : 74
                : compact
                ? 50
                : 56
              : hoveredUnit.nodeType === 'taskItem'
              ? hasCollapseToggle
                ? compact
                  ? 54
                  : 58
                : compact
                ? 36
                : 40
              : hasCollapseToggle
              ? compact
                ? 54
                : 60
              : compact
              ? 36
              : 42;
          const gutterLeft = Math.max(0, Math.round(hoveredUnit.rowLeft - baseOffset));
          return (
          <div
            data-block-gutter="true"
            style={{
              top: Math.max(0, hoveredUnit.top + 1),
              left: gutterLeft,
            }}
            className="absolute z-10 flex items-center gap-0.5 select-none transition-[left,top] duration-75"
          >
            <button
              type="button"
              data-testid="block-add-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleAddBelowUnit(hoveredUnit)}
              className="w-4 h-5 rounded-[4px] border border-transparent hover:border-[#D8D8D2] dark:hover:border-zinc-700 flex items-center justify-center text-[#787872] hover:text-[#0C0C09] dark:text-zinc-400 dark:hover:text-white hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 transition cursor-pointer"
              title={
                hoveredUnit.nodeType === 'listItem' || hoveredUnit.nodeType === 'taskItem'
                  ? 'Añadir elemento o bloque debajo (/)'
                  : 'Añadir bloque debajo (/)'
              }
              aria-label="Añadir debajo"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="block-drag-handle"
              onPointerDown={(e) => handleDragHandlePointerDown(e, hoveredUnit)}
              className="w-4 h-5 rounded-[4px] border border-transparent hover:border-[#D8D8D2] dark:hover:border-zinc-700 flex items-center justify-center text-[#787872] hover:text-[#0C0C09] dark:text-zinc-400 dark:hover:text-white hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 transition cursor-grab active:cursor-grabbing"
              title="Arrastra para mover · Clic para seleccionar el bloque y abrir menú"
              aria-label="Mover elemento"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>

            {actionMenuUnit?.uid === hoveredUnit.uid && (
              <div
                data-testid="notion-block-action-menu"
                data-editor-popover="true"
                className="absolute left-0 top-6 z-40 flex items-start gap-1.5"
              >
                <div className="w-48 p-1.5 rounded-[10px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-xs space-y-0.5">
                  <button
                    type="button"
                    data-testid="block-menu-turn-into-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setBlockMenuSub((s) => (s === 'turnInto' ? null : 'turnInto'))}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-[6px] transition cursor-pointer ${
                      blockMenuSub === 'turnInto'
                        ? 'bg-[#EFEFEA] dark:bg-zinc-800'
                        : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Pilcrow className="w-3.5 h-3.5" /> Convertir en
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                  <button
                    type="button"
                    data-testid="block-menu-color-btn"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => setBlockMenuSub((s) => (s === 'color' ? null : 'color'))}
                    className={`w-full flex items-center justify-between px-2 py-1.5 rounded-[6px] transition cursor-pointer ${
                      blockMenuSub === 'color'
                        ? 'bg-[#EFEFEA] dark:bg-zinc-800'
                        : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Palette className="w-3.5 h-3.5" /> Color y fondo
                    </span>
                    <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                  </button>
                  {(() => {
                    const layout = computeIndentCollapseLayout(editor.state.doc);
                    const parentMatch = layout.parents.find((p) => p.pos === hoveredUnit.from);
                    if (!parentMatch) return null;
                    return (
                      <button
                        type="button"
                        data-testid="block-menu-collapse-toggle-btn"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          toggleIndentCollapseAtPos(editor.view, parentMatch.pos);
                          setActionMenuUnit(null);
                          setBlockMenuSub(null);
                        }}
                        className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        <span className="flex items-center gap-2">
                          {parentMatch.collapsed ? (
                            <ChevronsUpDown className="w-3.5 h-3.5 text-indigo-600" />
                          ) : (
                            <ChevronsDownUp className="w-3.5 h-3.5 text-indigo-600" />
                          )}
                          <span>
                            {parentMatch.collapsed ? 'Expandir hijos' : 'Colapsar hijos'}
                          </span>
                        </span>
                        <span className="text-[10px] font-mono opacity-60">⌘⇧.</span>
                      </button>
                    );
                  })()}
                  <div className="my-1 border-t border-[#EAEAE5] dark:border-zinc-800" />
                  {(() => {
                    const moveCaps = resolveMoveUnitCapabilities(editor.state.doc, hoveredUnit);
                    return (
                      <>
                        <button
                          type="button"
                          disabled={!moveCaps.canMoveUp}
                          onClick={() => {
                            swapWithSiblingUnit(editor, hoveredUnit, 'up');
                            setActionMenuUnit(null);
                            setBlockMenuSub(null);
                            setHoveredUnit(null);
                          }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                          <span>
                            {hoveredUnit.nodeType === 'listItem' || hoveredUnit.nodeType === 'taskItem'
                              ? 'Subir elemento'
                              : 'Subir bloque'}
                          </span>
                        </button>
                        <button
                          type="button"
                          disabled={!moveCaps.canMoveDown}
                          onClick={() => {
                            swapWithSiblingUnit(editor, hoveredUnit, 'down');
                            setActionMenuUnit(null);
                            setBlockMenuSub(null);
                            setHoveredUnit(null);
                          }}
                          className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                          <span>
                            {hoveredUnit.nodeType === 'listItem' || hoveredUnit.nodeType === 'taskItem'
                              ? 'Bajar elemento'
                              : 'Bajar bloque'}
                          </span>
                        </button>
                      </>
                    );
                  })()}
                  <button
                    type="button"
                    onClick={() => {
                      handleDuplicateUnit(hoveredUnit);
                      setBlockMenuSub(null);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" /> Duplicar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      handleDeleteUnit(hoveredUnit);
                      setBlockMenuSub(null);
                    }}
                    className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Eliminar
                  </button>
                </div>

                {blockMenuSub === 'turnInto' && (
                  <div className="w-48 max-h-64 overflow-y-auto p-1.5 rounded-[10px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-xs space-y-0.5">
                    {BLOCK_CONVERT_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          editor.chain().focus().setTextSelection(Math.min(hoveredUnit.from + 2, editor.state.doc.content.size)).run();
                          opt.apply(editor, () => triggerToggleDetails(editor));
                          setActionMenuUnit(null);
                          setBlockMenuSub(null);
                        }}
                        className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-left cursor-pointer"
                      >
                        {opt.icon}
                        <span>{opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}

                {blockMenuSub === 'color' && (
                  <NotionColorPickerPanel
                    activeTextColor={(editor.getAttributes('textStyle')?.color as string | undefined) || null}
                    activeBgColor={(editor.getAttributes('highlight')?.color as string | undefined) || null}
                    recentColors={recentColors}
                    onPickTextColor={(sw) => {
                      selectUnitForStyling(hoveredUnit);
                      applyNotionTextColor(sw);
                      setActionMenuUnit(null);
                      setBlockMenuSub(null);
                    }}
                    onPickBgColor={(sw) => {
                      selectUnitForStyling(hoveredUnit);
                      applyNotionBgColor(sw);
                      setActionMenuUnit(null);
                      setBlockMenuSub(null);
                    }}
                  />
                )}
              </div>
            )}
          </div>
          );
        })()}

        {/* Floating Table Options Bar positioned directly above the active table */}
        {isInTable && activeTableCoords && editor && !dragState && (
          <div
            data-testid="notes-table-controls"
            data-table-floating-bar="true"
            data-editor-popover="true"
            style={{
              top: activeTableCoords.top - 36,
              left: Math.max(8, activeTableCoords.left),
            }}
            className="absolute z-30 flex flex-wrap items-center gap-0.5 px-2 py-1 rounded-[6px] border border-[#D8D8D2] dark:border-zinc-700 bg-white/95 dark:bg-zinc-900/95 backdrop-blur-sm shadow-lg text-[11px] text-[#0C0C09] dark:text-zinc-100 select-none"
          >
            <span className="font-semibold mr-1 flex items-center gap-1 text-indigo-600 dark:text-indigo-400">
              <Rows className="w-3 h-3" />
            </span>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().addRowBefore().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              title="Añadir fila arriba"
            >
              + Fila ↑
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().addRowAfter().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              title="Añadir fila abajo"
            >
              + Fila ↓
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().deleteRow().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
              title="Eliminar fila actual"
            >
              − Fila
            </button>

            <div className="w-px h-3.5 bg-[#E2E2DC] dark:bg-zinc-700 mx-1" />

            <Columns className="w-3 h-3 text-indigo-500 mr-0.5" />
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().addColumnBefore().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              title="Añadir columna a la izquierda"
            >
              + Col ←
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().addColumnAfter().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              title="Añadir columna a la derecha"
            >
              + Col →
            </button>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().deleteColumn().run();
                requestAnimationFrame(() => syncActiveTableCoords(editor));
              }}
              className="px-1.5 py-0.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer"
              title="Eliminar columna actual"
            >
              − Col
            </button>

            <div className="w-px h-3.5 bg-[#E2E2DC] dark:bg-zinc-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => editor.chain().focus().toggleHeaderRow().run()}
              className="px-1.5 py-0.5 rounded hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              title="Alternar fila de cabecera"
            >
              Cabecera
            </button>

            {/* Cell Background Color Picker */}
            <div className="relative" data-editor-popover="true">
              <button
                type="button"
                data-testid="table-cell-color-btn"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setTableCellColorOpen((v) => !v)}
                className={`px-1.5 py-0.5 rounded flex items-center gap-1 cursor-pointer transition ${
                  tableCellColorOpen || activeCellBgColor
                    ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                    : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                }`}
                title="Color de fondo de celda"
                aria-label="Color de celda"
              >
                <PaintBucket className="w-3 h-3" />
                <span>Celda</span>
                {activeCellBgColor && (
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                    style={{ backgroundColor: activeCellBgColor }}
                  />
                )}
              </button>
              {tableCellColorOpen && (
                <div
                  data-testid="table-cell-color-popover"
                  data-editor-popover="true"
                  className="absolute left-0 top-full mt-1.5 z-40 p-2 rounded-[8px] border border-[#DFDFDA] dark:border-zinc-700 bg-white dark:bg-[#202020] shadow-xl w-44"
                >
                  <div className="text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400 mb-1.5">
                    Color de celda
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {TABLE_CELL_BG_SWATCHES.map((sw) => {
                      const isActive =
                        (sw.color === null && !activeCellBgColor) ||
                        (sw.color !== null &&
                          activeCellBgColor?.toLowerCase() === sw.color.toLowerCase());
                      return (
                        <button
                          key={sw.id}
                          type="button"
                          data-testid={`table-cell-color-${sw.id}`}
                          onMouseDown={(e) => e.preventDefault()}
                          onClick={() => {
                            editor
                              .chain()
                              .focus()
                              .setCellAttribute('backgroundColor', sw.color)
                              .run();
                            setTableCellColorOpen(false);
                            setRenderTick((t) => t + 1);
                          }}
                          className={`flex items-center gap-1 px-1.5 py-1 rounded-[4px] border text-[10px] cursor-pointer transition ${
                            isActive
                              ? 'border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/50 font-semibold'
                              : 'border-[#E6E6E0] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                          }`}
                          title={sw.label}
                        >
                          <span
                            className="w-3 h-3 rounded-[3px] border border-black/15 shrink-0"
                            style={{ backgroundColor: sw.preview }}
                          />
                          <span className="truncate">{sw.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="w-px h-3.5 bg-[#E2E2DC] dark:bg-zinc-700 mx-1" />

            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                editor.chain().focus().deleteTable().run();
                setActiveTableCoords(null);
                setTableCellColorOpen(false);
              }}
              className="px-1.5 py-0.5 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/50 cursor-pointer flex items-center gap-1"
              title="Eliminar tabla"
            >
              <Trash2 className="w-3 h-3" />
            </button>
          </div>
        )}

        {/* Notion-style highlight overlay on freshly dropped block(s) */}
        {droppedHighlightRect && !dragState && (
          <div
            data-testid="notes-drag-dropped-highlight"
            style={{
              top: droppedHighlightRect.top,
              left: droppedHighlightRect.left,
              width: droppedHighlightRect.width,
              height: droppedHighlightRect.height,
            }}
            className="pointer-events-none absolute z-10 rounded-[5px] bg-sky-500/15 dark:bg-sky-400/20 ring-1 ring-sky-500/35 dark:ring-sky-400/40 transition-opacity duration-200"
          />
        )}

        {/* Drop Indicator Line during Drag (Notion sky-blue with dynamic indent level) */}
        {dragState && (
          <div
            data-testid="notes-drop-line"
            style={{ top: dragState.lineTop, left: dragState.lineLeft }}
            className="pointer-events-none absolute right-2 z-30 h-[2.5px] bg-sky-500 dark:bg-sky-400 rounded-full transition-[left] duration-75"
          >
            <span className="absolute -left-1 -top-[3px] w-2 h-2 rounded-full bg-sky-500 dark:bg-sky-400" />
          </div>
        )}

        {/* Floating Semi-Transparent Ghost Preview following the cursor during Drag */}
        {dragState && dragState.ghostLines.length > 0 && (
          <div
            data-testid="notes-drag-ghost"
            style={{
              left: dragState.ghostX + 16,
              top: dragState.ghostY - 12,
            }}
            className="pointer-events-none fixed z-50 max-w-[320px] px-3 py-2 rounded-[6px] bg-white/85 dark:bg-zinc-900/85 border border-sky-400/50 dark:border-sky-500/40 shadow-lg backdrop-blur-[2px] opacity-80 text-xs text-[#2F2F2B] dark:text-zinc-200 space-y-0.5"
          >
            {dragState.ghostLines.map((line, idx) => (
              <div
                key={`${idx}-${line.text.slice(0, 12)}`}
                style={{ paddingLeft: `${line.indent * 14}px` }}
                className="flex items-center gap-1.5 truncate leading-snug"
              >
                {line.bullet === 'chevron' && (
                  <span className="text-[10px] opacity-60 shrink-0">▾</span>
                )}
                {line.bullet === 'dot' && (
                  <span className="text-[11px] opacity-60 shrink-0">•</span>
                )}
                {line.bullet === 'check' && (
                  <span className="text-[10px] opacity-60 shrink-0">☐</span>
                )}
                <span className="truncate">{line.text}</span>
              </div>
            ))}
            {dragState.totalCount > dragState.ghostLines.length && (
              <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400 pt-0.5">
                +{dragState.totalCount - dragState.ghostLines.length} más…
              </div>
            )}
          </div>
        )}

        {/* Notion-Style Selection Pop-Up Menu */}
        {bubbleCoords && !triggerState && !actionMenuUnit && editor && (
          <NotionSelectionPopup
            editor={editor}
            top={bubbleCoords.top}
            left={bubbleCoords.left}
            subMenu={popupSubMenu}
            onChangeSubMenu={setPopupSubMenu}
            recentColors={recentColors}
            onPickTextColor={(sw) => {
              applyNotionTextColor(sw);
              setPopupSubMenu(null);
            }}
            onPickBgColor={(sw) => {
              applyNotionBgColor(sw);
              setPopupSubMenu(null);
            }}
            onInsertToggle={() => triggerToggleDetails(editor)}
            onTriggerMention={() => {
              const { to } = editor.state.selection;
              setBubbleCoords(null);
              setPopupSubMenu(null);
              editor.chain().focus().setTextSelection(to).insertContent(' @').run();
              setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
            }}
            linkDraftUrl={linkDraftUrl}
            onChangeLinkDraftUrl={setLinkDraftUrl}
            onApplyLink={applyOrClearLink}
            onCopySelection={handleCopyCurrentSelection}
            blockActions={(() => {
              const activeUnit = resolveUnitFromSelection(editor) || hoveredUnit;
              if (!activeUnit) return undefined;
              const moveCaps = resolveMoveUnitCapabilities(editor.state.doc, activeUnit);
              return {
                canMoveUp: moveCaps.canMoveUp,
                canMoveDown: moveCaps.canMoveDown,
                onMoveUp: () => {
                  const latestUnit = resolveUnitFromSelection(editor) || activeUnit;
                  swapWithSiblingUnit(editor, latestUnit, 'up');
                  setHoveredUnit(null);
                  setBubbleCoords(null);
                },
                onMoveDown: () => {
                  const latestUnit = resolveUnitFromSelection(editor) || activeUnit;
                  swapWithSiblingUnit(editor, latestUnit, 'down');
                  setHoveredUnit(null);
                  setBubbleCoords(null);
                },
                onDuplicate: () => {
                  const latestUnit = resolveUnitFromSelection(editor) || activeUnit;
                  handleDuplicateUnit(latestUnit);
                  setBubbleCoords(null);
                },
                onDelete: () => {
                  const latestUnit = resolveUnitFromSelection(editor) || activeUnit;
                  handleDeleteUnit(latestUnit);
                  setBubbleCoords(null);
                },
              };
            })()}
          />
        )}

        {/* / Slash Command Popover */}
        {triggerState?.kind === 'slash' && (
          <div
            data-testid="notes-slash-menu"
            style={{ top: triggerState.top, left: triggerState.left }}
            className="absolute z-40 w-72 max-h-72 overflow-y-auto p-1.5 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl text-xs"
          >
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
              Insertar bloque
            </div>
            {filteredSlashItems.length === 0 ? (
              <div className="px-2 py-3 text-center text-[#6B6B66] dark:text-zinc-400">
                Sin bloques que coincidan con &ldquo;/{triggerState.query}&rdquo;
              </div>
            ) : (
              filteredSlashItems.map((item, idx) => (
                <button
                  key={item.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onMouseEnter={() => setTriggerActiveIdx(idx)}
                  onClick={() => applySlashItem(item)}
                  className={`w-full flex items-center gap-2.5 px-2 py-1.5 rounded-[4px] text-left cursor-pointer transition ${
                    idx === triggerActiveIdx
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                      : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="shrink-0 w-6 h-6 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-950 flex items-center justify-center">
                    {item.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold truncate">{item.label}</span>
                    <span className="block text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                      {item.description}
                    </span>
                  </span>
                </button>
              ))
            )}
          </div>
        )}

        {/* @ Mention Popover */}
        {triggerState?.kind === 'mention' && (
          <div
            data-testid="notes-mention-menu"
            style={{ top: triggerState.top, left: triggerState.left }}
            className="absolute z-40 w-80 max-h-72 overflow-y-auto p-1.5 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-2xl text-xs"
          >
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
              Mencionar elemento del Gantt
            </div>
            {filteredMentionItems.length === 0 ? (
              <div className="px-2 py-3 text-center text-[#6B6B66] dark:text-zinc-400">
                No se encontraron elementos para &ldquo;@{triggerState.query}&rdquo;
              </div>
            ) : (
              filteredMentionItems.map((cand, idx) => {
                const badge = MENTION_BADGE_MAP[cand.entityType];
                return (
                  <button
                    key={`${cand.entityType}-${cand.id}`}
                    type="button"
                    data-testid={`mention-option-${cand.entityType}-${cand.id}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setTriggerActiveIdx(idx)}
                    onClick={() => applyMentionItem(cand)}
                    className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-left cursor-pointer transition ${
                      idx === triggerActiveIdx
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span
                      className={`shrink-0 px-1.5 py-0.5 rounded-[3px] text-[10px] font-mono font-bold ${badge.cls}`}
                    >
                      {badge.badge} {cand.code || badge.label}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium truncate">{cand.label}</span>
                      {cand.subtitle && (
                        <span className="block text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                          {cand.subtitle}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* # / bare-word Tag Suggestion Popover */}
        {triggerState?.kind === 'tag' && filteredTagItems.length > 0 && (
          <div
            data-testid="notes-tag-menu"
            style={{ top: triggerState.top, left: triggerState.left }}
            className="absolute z-40 w-72 max-h-60 overflow-y-auto p-1 rounded-[6px] border border-[#DFDFDA] dark:border-zinc-700 bg-white dark:bg-[#252524] shadow-xl text-xs"
          >
            <div className="px-2 py-1 text-[10px] font-medium text-[#8A8A84] dark:text-zinc-400 flex items-center justify-between border-b border-[#EFEFEB] dark:border-zinc-800">
              <span>{triggerState.hasHash ? 'Etiquetas' : 'Etiqueta sugerida'}</span>
              <span className="font-mono text-[9px] opacity-80">
                {triggerState.hasHash ? '↑↓ / Tab · Enter' : 'Tab / ↓ + Enter · Esc'}
              </span>
            </div>
            <div className="py-0.5">
              {filteredTagItems.map((item, idx) => {
                const isActive = idx === triggerActiveIdx;
                const originBadge = item.isSystem
                  ? {
                      label: item.isDeveloperTag ? 'Sistema · Dev' : 'Sistema',
                      cls: item.isDeveloperTag
                        ? 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800'
                        : 'bg-teal-50 dark:bg-teal-950/60 text-teal-700 dark:text-teal-300 border-teal-200 dark:border-teal-800',
                    }
                  : item.origins?.includes('inline') && !item.origins?.includes('structured')
                  ? {
                      label: 'Inline',
                      cls: 'bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border-amber-200 dark:border-amber-800',
                    }
                  : item.origins?.includes('structured')
                  ? {
                      label: 'Estructurada',
                      cls: 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
                    }
                  : null;
                return (
                  <button
                    key={item.tag.toLowerCase()}
                    type="button"
                    data-testid={`notes-tag-option-${item.tag}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setTriggerActiveIdx(idx)}
                    onClick={() => applyTagItem(item.tag)}
                    className={`w-full px-2 py-1.5 rounded-[4px] flex items-center justify-between gap-2 text-left cursor-pointer transition-colors ${
                      isActive
                        ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-900 dark:text-indigo-100'
                        : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                    }`}
                  >
                    <span className="font-mono font-semibold text-[11px] truncate">#{item.tag}</span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {originBadge && (
                        <span className={`px-1 py-0 rounded border text-[9px] font-medium ${originBadge.cls}`}>
                          {originBadge.label}
                        </span>
                      )}
                      {typeof item.usageCount === 'number' && (
                        <span className="text-[10px] font-mono text-[#8A8A84] dark:text-zinc-400">
                          {item.usageCount}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        <div className="notion-lite-editor">
          <EditorContent editor={editor} />
        </div>

        {/* Always-accessible + Añadir bloque button at the bottom of the canvas */}
        <div className={compact ? 'mt-1.5 pb-4' : 'mt-2 pb-16'}>
          <button
            type="button"
            data-testid="notes-bottom-add-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={handleAddBlockAtEnd}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] text-xs font-medium text-[#8A8A84] dark:text-zinc-500 hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-900 transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Añadir bloque</span>
          </button>
        </div>
      </div>
    </div>
  );
};
