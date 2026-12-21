import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import { ListItem, TaskItem, TaskList } from '@tiptap/extension-list';
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details';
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
  GanttMentionNode,
  GanttShortcutsExtension,
  getSearchHighlightMatchCount,
  IndentCollapsibleExtension,
  InlineRichChipsExtension,
  SearchHighlightExtension,
  toggleIndentCollapseAtPos,
  toggleListPreservingIndent,
} from './notes/tiptapExtensions';
import type { SearchPositiveTerm } from '../utils/universalSearchEngine';
import { normalizePastedClipboardHtml } from '../utils/notesEngine';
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
}

interface InlineTriggerState {
  kind: 'slash' | 'mention';
  query: string;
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
  top: number;
  bottom: number;
  height: number;
  rowLeft: number;
}

interface DropGapTarget {
  kind: 'line' | 'into-details';
  pos: number;
  lineTop: number;
  lineLeft: number;
  wrapsAsList: boolean;
  detailsFrom?: number;
  detailsOpen?: boolean;
  boxTop?: number;
  boxLeft?: number;
  boxHeight?: number;
  replaceEmptyChildRange?: { from: number; to: number } | null;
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
  'detailsSummary',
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
  kindHint: 'li' | 'details' | 'block'
): DraggableRowUnit | null {
  try {
    const posTarget =
      kindHint === 'li'
        ? (wrapperEl.querySelector(
            ':scope > p, :scope > h1, :scope > h2, :scope > h3, :scope > h4, :scope > div > p, :scope > div > h1, :scope > div > h2, :scope > div > h3, :scope > div > h4'
          ) as HTMLElement | null) || wrapperEl
        : kindHint === 'details'
        ? (wrapperEl.querySelector(':scope > div > summary, :scope > summary') as HTMLElement | null) || wrapperEl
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
      } else if (kindHint === 'details') {
        if (name === 'details') {
          targetDepth = d;
          break;
        }
      } else if (node.isBlock && !NON_BLOCK_DRAG_ANCESTORS.has(name) && name !== 'detailsContent') {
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
      } else if (child.getAttribute('data-type') === 'details') {
        const sumEl = child.querySelector(
          ':scope > div > summary, :scope > summary'
        ) as HTMLElement | null;
        const unit = resolveUnitFromDom(editor, child, sumEl || child, canvasRect, 'details');
        if (unit) rows.push(unit);
        const contentEl = child.querySelector(
          ':scope > div > [data-type="detailsContent"], :scope > [data-type="detailsContent"]'
        ) as HTMLElement | null;
        if (
          child.classList.contains('is-open') &&
          contentEl &&
          !contentEl.hasAttribute('hidden')
        ) {
          walkDomContainer(contentEl);
        }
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

function collectDropGapsForUnit(
  editor: Editor,
  fromUnit: DraggableRowUnit,
  rows: DraggableRowUnit[],
  canvasRect: DOMRect
): DropGapTarget[] {
  const gaps: DropGapTarget[] = [];
  const seenKey = new Set<string>();
  const addLineGap = (pos: number, lineTop: number, lineLeft: number, wrapsAsList: boolean) => {
    const key = `line-${pos}-${wrapsAsList ? 1 : 0}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    gaps.push({ kind: 'line', pos, lineTop, lineLeft, wrapsAsList });
  };

  const isDraggingListItem = fromUnit.nodeType === 'listItem' || fromUnit.nodeType === 'taskItem';

  // 1. Always allow dropping ANY block or list item directly INTO any toggle (collapsed or open)
  for (const row of rows) {
    if (row.nodeType !== 'details') continue;
    // Cannot drop a toggle inside itself or inside one of its own descendants
    if (row.from >= fromUnit.from && row.to <= fromUnit.to) continue;
    const detailsNode = editor.state.doc.nodeAt(row.from);
    if (!detailsNode || detailsNode.type.name !== 'details' || detailsNode.childCount < 2) continue;

    const summaryNode = detailsNode.child(0);
    const contentNode = detailsNode.child(1);
    if (contentNode.type.name !== 'detailsContent') continue;

    const contentNodeFrom = row.from + 1 + summaryNode.nodeSize;
    // If already a direct child of this exact detailsContent, sibling line gaps handle reordering
    if (fromUnit.parentFrom === contentNodeFrom) continue;

    const contentInnerStart = contentNodeFrom + 1;
    const contentInnerEnd = contentNodeFrom + contentNode.nodeSize - 1;
    const firstChild = contentNode.childCount === 1 ? contentNode.firstChild : null;
    const isSingleEmptyParagraph =
      Boolean(firstChild) &&
      firstChild?.type.name === 'paragraph' &&
      firstChild.content.size === 0;

    gaps.push({
      kind: 'into-details',
      pos: contentInnerEnd,
      lineTop: row.top + row.height / 2,
      lineLeft: Math.max(44, row.rowLeft),
      wrapsAsList: isDraggingListItem,
      detailsFrom: row.from,
      detailsOpen: Boolean(detailsNode.attrs?.open),
      boxTop: row.top - 2,
      boxLeft: Math.max(44, row.rowLeft - 4),
      boxHeight: Math.max(26, row.height + 4),
      replaceEmptyChildRange:
        isSingleEmptyParagraph && firstChild
          ? { from: contentInnerStart, to: contentInnerStart + firstChild.nodeSize }
          : null,
    });
  }

  // 2. Collect horizontal insertion lines between blocks / list items / open toggle children
  if (isDraggingListItem) {
    for (const row of rows) {
      if (row.nodeType !== fromUnit.nodeType) continue;
      if (row.from >= fromUnit.from && row.to <= fromUnit.to) continue;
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
    // Also allow dropping between children of any open toggle
    for (const row of rows) {
      if (row.parentDepth <= 0) continue;
      if (row.from >= fromUnit.from && row.to <= fromUnit.to) continue;
      const parentNode = editor.state.doc.nodeAt(row.parentFrom);
      if (parentNode?.type.name !== 'detailsContent') continue;
      const lineLeft = Math.max(48, row.rowLeft);
      addLineGap(row.from, row.top - 2, lineLeft, true);
      if (row.indexInParent === row.parentChildCount - 1) {
        addLineGap(row.to, row.bottom + 2, lineLeft, true);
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
      if (domEl) {
        const rect = domEl.getBoundingClientRect();
        if (!(docPos >= fromUnit.from && childEnd <= fromUnit.to)) {
          addLineGap(docPos, rect.top - canvasRect.top - 2, 44, false);
          if (i === doc.childCount - 1) {
            addLineGap(childEnd, rect.bottom - canvasRect.top + 2, 44, false);
          }
        }
      }
      docPos = childEnd;
    }

    // Allow dropping between children inside ANY open detailsContent (or current parent container)
    for (const row of rows) {
      if (row.parentDepth <= 0) continue;
      if (row.from >= fromUnit.from && row.to <= fromUnit.to) continue;
      const parentNode = editor.state.doc.nodeAt(row.parentFrom);
      const isSiblingInSameParent =
        row.parentFrom === fromUnit.parentFrom && row.depth === fromUnit.depth;
      const isInsideOpenDetails = parentNode?.type.name === 'detailsContent';
      if (!isSiblingInSameParent && !isInsideOpenDetails) continue;
      const lineLeft = Math.max(48, row.rowLeft);
      addLineGap(row.from, row.top - 2, lineLeft, false);
      if (row.indexInParent === row.parentChildCount - 1) {
        addLineGap(row.to, row.bottom + 2, lineLeft, false);
      }
    }
  }

  gaps.sort((a, b) => a.lineTop - b.lineTop);
  return gaps;
}

function executeMoveUnitToGap(
  editor: Editor,
  fromUnit: DraggableRowUnit,
  gap: DropGapTarget
): boolean {
  const { state, view } = editor;
  const movingNode = state.doc.nodeAt(fromUnit.from);
  if (!movingNode) return false;
  if (gap.pos >= fromUnit.from && gap.pos <= fromUnit.to) return false;

  let deleteFrom = fromUnit.from;
  let deleteTo = fromUnit.to;
  let leaveEmptyParagraphInSource = false;

  const $parent = state.doc.resolve(fromUnit.parentFrom);
  const parentNode =
    fromUnit.parentDepth === 0 ? state.doc : state.doc.nodeAt(fromUnit.parentFrom) || $parent.nodeAfter;

  const isCollapsibleWrapper =
    parentNode &&
    ['bulletList', 'orderedList', 'taskList', 'callout'].includes(parentNode.type.name);
  if (isCollapsibleWrapper && parentNode.childCount <= 1) {
    deleteFrom = fromUnit.parentFrom;
    deleteTo = fromUnit.parentTo;
  } else if (
    parentNode &&
    parentNode.type.name === 'detailsContent' &&
    parentNode.childCount <= 1
  ) {
    // Keep detailsContent schema-valid (block+) when dragging out its last remaining child
    leaveEmptyParagraphInSource = true;
  }

  let nodeToInsert: ProseMirrorNode = movingNode;
  if (
    (fromUnit.nodeType === 'listItem' || fromUnit.nodeType === 'taskItem') &&
    gap.wrapsAsList &&
    parentNode
  ) {
    nodeToInsert = parentNode.type.create(parentNode.attrs, movingNode);
  }

  const tr = state.tr;
  const paragraphType = state.schema.nodes.paragraph;
  if (leaveEmptyParagraphInSource && paragraphType) {
    tr.replaceWith(deleteFrom, deleteTo, paragraphType.create());
  } else {
    tr.delete(deleteFrom, deleteTo);
  }

  let focusAnchorPos: number;
  if (gap.kind === 'into-details' && gap.replaceEmptyChildRange) {
    const rFrom = tr.mapping.map(gap.replaceEmptyChildRange.from);
    const rTo = tr.mapping.map(gap.replaceEmptyChildRange.to);
    tr.replaceWith(rFrom, rTo, nodeToInsert);
    focusAnchorPos =
      !gap.detailsOpen && typeof gap.detailsFrom === 'number'
        ? tr.mapping.map(gap.detailsFrom) + 2
        : rFrom + 1;
  } else {
    const mappedPos = tr.mapping.map(gap.pos);
    tr.insert(mappedPos, nodeToInsert);
    focusAnchorPos =
      gap.kind === 'into-details' && !gap.detailsOpen && typeof gap.detailsFrom === 'number'
        ? tr.mapping.map(gap.detailsFrom) + 2
        : mappedPos + 1;
  }

  try {
    const safePos = Math.max(1, Math.min(focusAnchorPos, tr.doc.content.size));
    tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
  } catch {
    // ignore selection fallback
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

function swapWithSiblingUnit(
  editor: Editor,
  unit: DraggableRowUnit,
  direction: 'up' | 'down'
): boolean {
  const { state, view } = editor;
  const parentNode =
    unit.parentDepth === 0 ? state.doc : state.doc.nodeAt(unit.parentFrom);
  if (!parentNode) return false;

  const targetIndex = direction === 'up' ? unit.indexInParent - 1 : unit.indexInParent + 1;
  if (targetIndex < 0 || targetIndex >= parentNode.childCount) return false;

  const childBasePos = unit.parentDepth === 0 ? 0 : unit.parentFrom + 1;
  let targetPos = childBasePos;
  for (let i = 0; i < targetIndex; i += 1) {
    targetPos += parentNode.child(i).nodeSize;
  }
  const siblingNode = parentNode.child(targetIndex);
  const insertPos = direction === 'up' ? targetPos : targetPos + siblingNode.nodeSize;

  const movingNode = state.doc.nodeAt(unit.from);
  if (!movingNode) return false;

  const tr = state.tr;
  tr.delete(unit.from, unit.to);
  const mappedPos = tr.mapping.map(insertPos);
  tr.insert(mappedPos, movingNode);
  try {
    const safePos = Math.min(mappedPos + 1, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
  } catch {
    // ignore
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

function insertOpenToggleList(
  editor: Editor,
  deleteRange?: { from: number; to: number }
): boolean {
  const { state, view } = editor;
  const { schema } = state;
  const detailsType = schema.nodes.details;
  const summaryType = schema.nodes.detailsSummary;
  const contentType = schema.nodes.detailsContent;
  const paragraphType = schema.nodes.paragraph;
  if (!detailsType || !summaryType || !contentType || !paragraphType) return false;

  // Slash command or `>> ` trigger: insert a clean empty open toggle
  if (deleteRange) {
    const tr = state.tr;
    tr.delete(deleteRange.from, deleteRange.to);
    const { $from, $to } = tr.selection;
    const range = $from.blockRange($to);
    if (!range) return false;
    const detailsNode = detailsType.create({ open: true }, [
      summaryType.create(),
      contentType.create(null, [paragraphType.create()]),
    ]);
    tr.replaceRangeWith(range.start, range.end, detailsNode);
    try {
      tr.setSelection(TextSelection.create(tr.doc, range.start + 2));
    } catch {
      // ignore
    }
    view.dispatch(tr.scrollIntoView());
    editor.commands.focus(undefined, { scrollIntoView: false });
    return true;
  }

  // Notion-style conversion: transform each selected list item / paragraph / heading into its own Toggle
  const { from, to } = state.selection;
  const $from = state.doc.resolve(from);
  const $to = state.doc.resolve(to);
  const baseRange = $from.blockRange($to);
  if (!baseRange) return false;

  // Walk up out of list wrappers so details nodes are inserted into a schema-valid container (doc, detailsContent, etc.)
  let containerDepth = baseRange.depth;
  const listWrapperNames = new Set(['bulletList', 'orderedList', 'taskList', 'listItem', 'taskItem']);
  while (containerDepth > 0 && listWrapperNames.has($from.node(containerDepth).type.name)) {
    containerDepth -= 1;
  }

  const containerNode = containerDepth === 0 ? state.doc : $from.node(containerDepth);
  const containerStartPos = containerDepth === 0 ? 0 : $from.start(containerDepth);
  const startIndex = $from.index(containerDepth);
  const endIndex = Math.max(startIndex + 1, $to.indexAfter(containerDepth));

  const convertNodeToDetails = (
    node: ProseMirrorNode,
    nodeFrom: number
  ): ProseMirrorNode[] => {
    const name = node.type.name;
    if (name === 'bulletList' || name === 'orderedList' || name === 'taskList') {
      const beforeItems: ProseMirrorNode[] = [];
      const selectedToggles: ProseMirrorNode[] = [];
      const afterItems: ProseMirrorNode[] = [];
      let itemPos = nodeFrom + 1;
      for (let idx = 0; idx < node.childCount; idx += 1) {
        const li = node.child(idx);
        const itemEnd = itemPos + li.nodeSize;
        const overlaps =
          from === to
            ? from >= itemPos && from <= itemEnd
            : itemEnd > from && itemPos < to;

        if (!overlaps) {
          if (selectedToggles.length === 0) beforeItems.push(li);
          else afterItems.push(li);
        } else {
          const firstChild = li.firstChild;
          const summaryContent =
            firstChild && firstChild.isTextblock ? firstChild.content : Fragment.empty;
          const bodyChildren: ProseMirrorNode[] = [];
          if (firstChild && !firstChild.isTextblock) {
            bodyChildren.push(firstChild);
          }
          for (let c = 1; c < li.childCount; c += 1) {
            bodyChildren.push(li.child(c));
          }
          if (bodyChildren.length === 0) {
            bodyChildren.push(paragraphType.create());
          }
          selectedToggles.push(
            detailsType.create({ open: true }, [
              summaryType.create(null, summaryContent),
              contentType.create(null, bodyChildren),
            ])
          );
        }
        itemPos = itemEnd;
      }
      if (selectedToggles.length === 0) return [node];
      const result: ProseMirrorNode[] = [];
      if (beforeItems.length > 0) result.push(node.type.create(node.attrs, beforeItems));
      result.push(...selectedToggles);
      if (afterItems.length > 0) result.push(node.type.create(node.attrs, afterItems));
      return result;
    }

    if (name === 'details') {
      return [node];
    }

    if (node.isTextblock) {
      return [
        detailsType.create({ open: true }, [
          summaryType.create(null, node.content),
          contentType.create(null, [paragraphType.create()]),
        ]),
      ];
    }

    const canWrap = contentType.contentMatch.matchFragment(Fragment.from(node));
    if (canWrap) {
      return [
        detailsType.create({ open: true }, [
          summaryType.create(),
          contentType.create(null, [node]),
        ]),
      ];
    }
    return [node];
  };

  let childPos = containerStartPos;
  let replaceFrom = -1;
  let replaceTo = -1;
  const convertedNodes: ProseMirrorNode[] = [];

  for (let i = 0; i < containerNode.childCount; i += 1) {
    const child = containerNode.child(i);
    const childEnd = childPos + child.nodeSize;
    if (i >= startIndex && i < endIndex) {
      if (replaceFrom < 0) replaceFrom = childPos;
      replaceTo = childEnd;
      convertedNodes.push(...convertNodeToDetails(child, childPos));
    }
    childPos = childEnd;
  }

  if (replaceFrom < 0 || replaceTo < replaceFrom || convertedNodes.length === 0) {
    return false;
  }

  const tr = state.tr;
  tr.replaceWith(replaceFrom, replaceTo, Fragment.fromArray(convertedNodes));
  try {
    const firstNode = convertedNodes[0];
    const focusOffset =
      firstNode && firstNode.type.name === 'details' && firstNode.firstChild
        ? replaceFrom + 1 + firstNode.firstChild.nodeSize - 1
        : replaceFrom + 2;
    const safePos = Math.max(1, Math.min(focusOffset, tr.doc.content.size));
    tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
  } catch {
    // ignore
  }
  view.dispatch(tr.scrollIntoView());
  editor.commands.focus(undefined, { scrollIntoView: false });
  return true;
}

function renderToggleDisclosureIcon({
  element,
  isOpen,
}: {
  element: HTMLButtonElement;
  isOpen: boolean;
}) {
  element.setAttribute('aria-label', isOpen ? 'Contraer lista desplegable' : 'Expandir lista desplegable');
  element.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  element.innerHTML =
    '<svg viewBox="0 0 16 16" fill="currentColor" class="notion-toggle-chevron" aria-hidden="true"><path d="M5.5 3.5l5.5 4.5-5.5 4.5V3.5z"/></svg>';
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
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const lastEmittedHtmlRef = useRef<string>(contentHtml);
  const onChangeHtmlRef = useRef(onChangeHtml);
  onChangeHtmlRef.current = onChangeHtml;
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
    kind: 'line' | 'into-details';
    lineTop: number;
    lineLeft: number;
    boxTop?: number;
    boxLeft?: number;
    boxHeight?: number;
  } | null>(null);

  const triggerToggleDetails = useCallback((ed: Editor) => {
    const { $from, $to } = ed.state.selection;
    // Unwrap a toggle ONLY when both endpoints sit inside that exact toggle's summary header.
    // Selections inside detailsContent must wrap into nested toggles instead of unwrapping the parent.
    let fromSummaryPos: number | null = null;
    for (let d = $from.depth; d >= 1; d -= 1) {
      if ($from.node(d).type.name === 'detailsSummary') {
        fromSummaryPos = $from.before(d);
        break;
      }
    }
    let toSummaryPos: number | null = null;
    for (let d = $to.depth; d >= 1; d -= 1) {
      if ($to.node(d).type.name === 'detailsSummary') {
        toSummaryPos = $to.before(d);
        break;
      }
    }
    const isInsideList = ed.isActive('bulletList') || ed.isActive('orderedList') || ed.isActive('taskList');
    if (fromSummaryPos !== null && fromSummaryPos === toSummaryPos && !isInsideList) {
      ed.chain().focus().unsetDetails().run();
      return;
    }
    insertOpenToggleList(ed);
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
        label: 'Lista desplegable (Toggle)',
        description: 'Bloque colapsable tipo Notion (>> )',
        keywords: 'toggle desplegable colapsable acordeon details lista',
        liftEmptyListItem: true,
        icon: <ListCollapse className="w-4 h-4 text-indigo-600" />,
        run: (ed, range) => {
          insertOpenToggleList(ed, range);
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

  const keyboardNavRef = useRef<{
    triggerState: InlineTriggerState | null;
    triggerActiveIdx: number;
    filteredSlashItems: SlashCommandItem[];
    filteredMentionItems: FreeNoteMentionCandidate[];
    applySlashItem: (item: SlashCommandItem) => void;
    applyMentionItem: (candidate: FreeNoteMentionCandidate) => void;
    dismissTrigger: () => void;
  }>({
    triggerState: null,
    triggerActiveIdx: 0,
    filteredSlashItems: [],
    filteredMentionItems: [],
    applySlashItem: () => {},
    applyMentionItem: () => {},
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
    if (!activeMatch) {
      setTriggerState(null);
      return;
    }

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
  }, []);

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
          if (node.type.name === 'detailsSummary') return 'Título desplegable...';
          if (node.type.name === 'heading') return 'Título de sección...';
          if (node.type.name === 'paragraph') {
            return "Escribe algo, '/' para bloques, '>> ' para desplegable o '@' para Gantt...";
          }
          return '';
        },
      }),
      Details.configure({
        persist: true,
        openWithoutDelay: true,
        openClassName: 'is-open',
        HTMLAttributes: { class: 'notion-toggle' },
        renderToggleButton: renderToggleDisclosureIcon,
      }),
      DetailsSummary,
      DetailsContent,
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
      handleKeyDown: (_view, event) => {
        const nav = keyboardNavRef.current;
        if (!nav.triggerState) return false;
        const listLen =
          nav.triggerState.kind === 'slash'
            ? nav.filteredSlashItems.length
            : nav.filteredMentionItems.length;

        if (event.key === 'Escape') {
          event.preventDefault();
          nav.dismissTrigger();
          return true;
        }
        if (listLen === 0) return false;

        if (event.key === 'ArrowDown') {
          event.preventDefault();
          setTriggerActiveIdx((idx) => (idx + 1) % listLen);
          return true;
        }
        if (event.key === 'ArrowUp') {
          event.preventDefault();
          setTriggerActiveIdx((idx) => (idx - 1 + listLen) % listLen);
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          event.preventDefault();
          const safeIdx = Math.min(nav.triggerActiveIdx, listLen - 1);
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
      onChangeHtmlRef.current(nextHtml);
      syncInlineTriggerAndBubble(ed);
      setRenderTick((t) => t + 1);
      onSearchMatchCountChangeRef.current?.(getSearchHighlightMatchCount(ed));
    },
    onSelectionUpdate: ({ editor: ed }) => {
      syncInlineTriggerAndBubble(ed);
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
    if (contentHtml !== lastEmittedHtmlRef.current) {
      lastEmittedHtmlRef.current = contentHtml;
      editor.commands.setContent(contentHtml || '<p></p>', { emitUpdate: false });
      setTriggerState(null);
      setHoveredUnit(null);
      setActionMenuUnit(null);
      setRenderTick((t) => t + 1);
    }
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
        // Expand any closed ancestor <details> or Tiptap detailsContent so the occurrence is visible
        let ancestor: HTMLElement | null = el.parentElement;
        while (ancestor && ancestor !== editor.view.dom) {
          if (ancestor.tagName === 'DETAILS' && !(ancestor as HTMLDetailsElement).open) {
            (ancestor as HTMLDetailsElement).open = true;
          }
          if (ancestor.getAttribute('data-type') === 'detailsContent' && ancestor.hasAttribute('hidden')) {
            const toggleBtn = ancestor.parentElement?.querySelector<HTMLButtonElement>('button');
            toggleBtn?.click();
          }
          ancestor = ancestor.parentElement;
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

  keyboardNavRef.current = {
    triggerState,
    triggerActiveIdx,
    filteredSlashItems,
    filteredMentionItems,
    applySlashItem,
    applyMentionItem,
    dismissTrigger: () => setTriggerState(null),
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

    const canvasRect = canvas.getBoundingClientRect();
    const rowsSnapshot = collectInteractiveRows(editor, pmEl, canvasRect);
    const dropGaps = collectDropGapsForUnit(editor, unit, rowsSnapshot, canvasRect);

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let latestGap: DropGapTarget | null = null;

    const pickClosestGap = (clientY: number): DropGapTarget | null => {
      if (dropGaps.length === 0) return null;
      const relY = clientY - canvasRect.top;

      // 1. Check if pointer hovers directly over the body of a Toggle summary to nest inside it
      let bestInto: DropGapTarget | null = null;
      let bestIntoCenterDist = Infinity;
      for (const gap of dropGaps) {
        if (
          gap.kind === 'into-details' &&
          typeof gap.boxTop === 'number' &&
          typeof gap.boxHeight === 'number'
        ) {
          const innerTop = gap.boxTop + 6;
          const innerBottom = gap.boxTop + gap.boxHeight - 4;
          if (relY >= innerTop && relY <= innerBottom) {
            const centerDist = Math.abs(relY - (gap.boxTop + gap.boxHeight / 2));
            if (centerDist < bestIntoCenterDist) {
              bestInto = gap;
              bestIntoCenterDist = centerDist;
            }
          }
        }
      }
      if (bestInto) return bestInto;

      // 2. Otherwise pick closest horizontal drop line
      const lineGaps = dropGaps.filter((g) => g.kind === 'line');
      if (lineGaps.length === 0) return dropGaps[0];
      let best = lineGaps[0];
      let bestDist = Math.abs(relY - best.lineTop);
      for (let i = 1; i < lineGaps.length; i += 1) {
        const dist = Math.abs(relY - lineGaps[i].lineTop);
        if (dist < bestDist) {
          best = lineGaps[i];
          bestDist = dist;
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
      const chosen = pickClosestGap(moveEvt.clientY);
      if (chosen) {
        latestGap = chosen;
        setDragState({
          fromUnit: unit,
          kind: chosen.kind,
          lineTop: chosen.lineTop,
          lineLeft: chosen.lineLeft,
          boxTop: chosen.boxTop,
          boxLeft: chosen.boxLeft,
          boxHeight: chosen.boxHeight,
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragState(null);

      if (!moved) {
        setActionMenuUnit((prev) => (prev?.uid === unit.uid ? null : unit));
        return;
      }
      if (latestGap) {
        executeMoveUnitToGap(editor, unit, latestGap);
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
    const node = editor.state.doc.nodeAt(unit.from);
    if (!node) return;
    editor.chain().focus().insertContentAt(unit.to, node.toJSON()).run();
    setActionMenuUnit(null);
  };

  const handleDeleteUnit = (unit: DraggableRowUnit) => {
    if (!editor) return;
    const { doc } = editor.state;
    const parentNode = unit.parentDepth === 0 ? doc : doc.nodeAt(unit.parentFrom);
    if (unit.depth === 1 && doc.childCount <= 1) {
      editor.chain().focus().clearContent(true).run();
    } else if (
      parentNode &&
      ['bulletList', 'orderedList', 'taskList', 'callout'].includes(parentNode.type.name) &&
      parentNode.childCount <= 1
    ) {
      if (unit.parentDepth === 1 && doc.childCount <= 1) {
        editor.chain().focus().clearContent(true).run();
      } else {
        editor.chain().focus().deleteRange({ from: unit.parentFrom, to: unit.parentTo }).run();
      }
    } else {
      editor.chain().focus().deleteRange({ from: unit.from, to: unit.to }).run();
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
              title="Arrastra para mover o clic para menú de bloque"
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
                  <button
                    type="button"
                    disabled={hoveredUnit.indexInParent === 0}
                    onClick={() => {
                      swapWithSiblingUnit(editor, hoveredUnit, 'up');
                      setActionMenuUnit(null);
                      setBlockMenuSub(null);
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
                    disabled={hoveredUnit.indexInParent >= hoveredUnit.parentChildCount - 1}
                    onClick={() => {
                      swapWithSiblingUnit(editor, hoveredUnit, 'down');
                      setActionMenuUnit(null);
                      setBlockMenuSub(null);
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

        {/* Drop Indicator Line or Drop-Into-Toggle Highlight Box during Drag */}
        {dragState && dragState.kind === 'into-details' && typeof dragState.boxTop === 'number' ? (
          <div
            data-testid="notes-drop-into-toggle-box"
            style={{
              top: dragState.boxTop,
              left: dragState.boxLeft ?? 44,
              height: dragState.boxHeight ?? 30,
            }}
            className="pointer-events-none absolute right-0 z-30 rounded-[6px] border-2 border-indigo-500 bg-indigo-500/12 dark:bg-indigo-400/15 flex items-center justify-end pr-2"
          >
            <span className="px-1.5 py-0.5 rounded bg-indigo-600 text-white text-[10px] font-semibold shadow-sm">
              Soltar dentro
            </span>
          </div>
        ) : dragState ? (
          <div
            data-testid="notes-drop-line"
            style={{ top: dragState.lineTop, left: dragState.lineLeft }}
            className="pointer-events-none absolute right-0 z-30 h-0.5 bg-indigo-600 rounded-full"
          >
            <span className="absolute -left-1 -top-1 w-2.5 h-2.5 rounded-full bg-indigo-600" />
          </div>
        ) : null}

        {/* Notion-Style Selection Pop-Up Menu */}
        {bubbleCoords && !triggerState && editor && (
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
            blockActions={
              hoveredUnit
                ? {
                    canMoveUp: hoveredUnit.indexInParent > 0,
                    canMoveDown: hoveredUnit.indexInParent < hoveredUnit.parentChildCount - 1,
                    onMoveUp: () => swapWithSiblingUnit(editor, hoveredUnit, 'up'),
                    onMoveDown: () => swapWithSiblingUnit(editor, hoveredUnit, 'down'),
                    onDuplicate: () => handleDuplicateUnit(hoveredUnit),
                    onDelete: () => handleDeleteUnit(hoveredUnit),
                  }
                : undefined
            }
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
