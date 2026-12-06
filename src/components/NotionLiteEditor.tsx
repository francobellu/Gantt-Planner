import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Editor, EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Placeholder } from '@tiptap/extensions';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { BackgroundColor, Color, TextStyle } from '@tiptap/extension-text-style';
import Highlight from '@tiptap/extension-highlight';
import { TextSelection } from '@tiptap/pm/state';
import {
  ArrowDown,
  ArrowUp,
  AtSign,
  Bold,
  CheckSquare,
  ChevronDown,
  Code,
  Columns,
  Copy,
  FileCode2,
  GripVertical,
  Heading1,
  Heading2,
  Heading3,
  Highlighter,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquareQuote,
  Minus,
  Palette,
  Pilcrow,
  Plus,
  Quote,
  Redo2,
  Rows,
  Slash,
  Strikethrough,
  Table2,
  Trash2,
  Underline as UnderlineIcon,
  Undo2,
  X,
} from 'lucide-react';
import type {
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
} from '../types/notes';
import {
  CalloutNode,
  GanttMentionNode,
  GanttShortcutsExtension,
} from './notes/tiptapExtensions';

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
  icon: React.ReactNode;
  run: (editor: Editor, range: { from: number; to: number }, openMentionAfter: () => void) => void;
}

const TEXT_COLOR_SWATCHES: { label: string; value: string | null; dot: string }[] = [
  { label: 'Por defecto', value: null, dot: '#0C0C09' },
  { label: 'Gris', value: '#6B7280', dot: '#6B7280' },
  { label: 'Índigo', value: '#4F46E5', dot: '#4F46E5' },
  { label: 'Azul', value: '#2563EB', dot: '#2563EB' },
  { label: 'Verde', value: '#059669', dot: '#059669' },
  { label: 'Ámbar', value: '#D97706', dot: '#D97706' },
  { label: 'Rojo', value: '#DC2626', dot: '#DC2626' },
  { label: 'Violeta', value: '#7C3AED', dot: '#7C3AED' },
];

const HIGHLIGHT_SWATCHES: { label: string; value: string | null; dot: string }[] = [
  { label: 'Sin resaltado', value: null, dot: 'transparent' },
  { label: 'Amarillo', value: '#FEF08A', dot: '#FEF08A' },
  { label: 'Verde', value: '#BBF7D0', dot: '#BBF7D0' },
  { label: 'Azul', value: '#BFDBFE', dot: '#BFDBFE' },
  { label: 'Índigo', value: '#E0E7FF', dot: '#E0E7FF' },
  { label: 'Rosa', value: '#FBCFE8', dot: '#FBCFE8' },
  { label: 'Naranja', value: '#FED7AA', dot: '#FED7AA' },
];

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

function moveTopLevelBlock(editor: Editor, fromIndex: number, targetGapIndex: number): boolean {
  const { state, view } = editor;
  const { doc } = state;
  if (fromIndex < 0 || fromIndex >= doc.childCount) return false;
  if (targetGapIndex < 0 || targetGapIndex > doc.childCount) return false;
  if (targetGapIndex === fromIndex || targetGapIndex === fromIndex + 1) return false;

  let fromPos = 0;
  for (let i = 0; i < fromIndex; i += 1) {
    fromPos += doc.child(i).nodeSize;
  }
  const movingNode = doc.child(fromIndex);

  let targetPos = 0;
  for (let i = 0; i < targetGapIndex; i += 1) {
    targetPos += doc.child(i).nodeSize;
  }

  const tr = state.tr;
  tr.delete(fromPos, fromPos + movingNode.nodeSize);
  const mappedPos = tr.mapping.map(targetPos);
  tr.insert(mappedPos, movingNode);
  try {
    const safePos = Math.min(mappedPos + 1, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(safePos)));
  } catch {
    // ignore selection recovery failure
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

function getBlockRangeAtIndex(doc: Editor['state']['doc'], blockIndex: number) {
  let pos = 0;
  for (let i = 0; i < blockIndex && i < doc.childCount; i += 1) {
    pos += doc.child(i).nodeSize;
  }
  const node = doc.child(blockIndex);
  return { pos, end: pos + node.nodeSize, node };
}

export const NotionLiteEditor: React.FC<NotionLiteEditorProps> = ({
  contentHtml,
  onChangeHtml,
  mentionCandidates,
  liveEntityIds,
  onClickMention,
  editorRef,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const lastEmittedHtmlRef = useRef<string>(contentHtml);
  const onChangeHtmlRef = useRef(onChangeHtml);
  onChangeHtmlRef.current = onChangeHtml;
  const onClickMentionRef = useRef(onClickMention);
  onClickMentionRef.current = onClickMention;

  const [, setRenderTick] = useState(0);
  const [triggerState, setTriggerState] = useState<InlineTriggerState | null>(null);
  const [triggerActiveIdx, setTriggerActiveIdx] = useState<number>(0);

  const [openColorMenu, setOpenColorMenu] = useState<'text' | 'highlight' | 'block' | null>(null);
  const [linkPopoverOpen, setLinkPopoverOpen] = useState(false);
  const [linkDraftUrl, setLinkDraftUrl] = useState('');

  const [bubbleCoords, setBubbleCoords] = useState<{ top: number; left: number } | null>(null);

  const [hoveredBlock, setHoveredBlock] = useState<{
    index: number;
    top: number;
    height: number;
  } | null>(null);
  const [blockActionMenuIdx, setBlockActionMenuIdx] = useState<number | null>(null);
  const [dragState, setDragState] = useState<{
    fromIndex: number;
    targetGapIndex: number;
    lineTop: number;
  } | null>(null);

  const slashItems: SlashCommandItem[] = useMemo(
    () => [
      {
        id: 'paragraph',
        label: 'Texto normal',
        description: 'Párrafo de texto estándar',
        keywords: 'texto parrafo p normal',
        icon: <Pilcrow className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setParagraph().run(),
      },
      {
        id: 'h1',
        label: 'Título 1',
        description: 'Encabezado principal de sección',
        keywords: 'titulo 1 h1 heading grande',
        icon: <Heading1 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 1 }).run(),
      },
      {
        id: 'h2',
        label: 'Título 2',
        description: 'Subtítulo de sección',
        keywords: 'titulo 2 h2 heading subtitulo',
        icon: <Heading2 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 2 }).run(),
      },
      {
        id: 'h3',
        label: 'Título 3',
        description: 'Apartado o subsección',
        keywords: 'titulo 3 h3 heading',
        icon: <Heading3 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).setHeading({ level: 3 }).run(),
      },
      {
        id: 'bullet',
        label: 'Lista con viñetas',
        description: 'Lista simple de elementos',
        keywords: 'lista vinetas bullets ul',
        icon: <List className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleBulletList().run(),
      },
      {
        id: 'ordered',
        label: 'Lista numerada',
        description: 'Pasos ordenados 1, 2, 3',
        keywords: 'lista numerada ol pasos',
        icon: <ListOrdered className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleOrderedList().run(),
      },
      {
        id: 'task',
        label: 'Checklist',
        description: 'Lista de tareas marcables [ ]',
        keywords: 'checklist tareas todo checkbox check',
        icon: <CheckSquare className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleTaskList().run(),
      },
      {
        id: 'table',
        label: 'Tabla (3×3)',
        description: 'Tabla editable con fila de cabecera',
        keywords: 'tabla table filas columnas matriz',
        icon: <Table2 className="w-4 h-4" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      },
      {
        id: 'callout-info',
        label: 'Callout (Info)',
        description: 'Bloque destacado para acuerdos o notas',
        keywords: 'callout destacado nota info aviso',
        icon: <MessageSquareQuote className="w-4 h-4 text-indigo-500" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).setCallout({ tone: 'info', emoji: '💡' }).run(),
      },
      {
        id: 'callout-warning',
        label: 'Callout (Alerta)',
        description: 'Bloque destacado para riesgos o bloqueos',
        keywords: 'callout alerta riesgo warning bloqueo',
        icon: <MessageSquareQuote className="w-4 h-4 text-amber-500" />,
        run: (ed, range) =>
          ed.chain().focus().deleteRange(range).setCallout({ tone: 'warning', emoji: '⚠️' }).run(),
      },
      {
        id: 'quote',
        label: 'Cita',
        description: 'Bloque de cita textual',
        keywords: 'cita blockquote quote',
        icon: <Quote className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleBlockquote().run(),
      },
      {
        id: 'code',
        label: 'Bloque de código',
        description: 'Fragmento técnico o comandos',
        keywords: 'codigo code pre snippet',
        icon: <FileCode2 className="w-4 h-4" />,
        run: (ed, range) => ed.chain().focus().deleteRange(range).toggleCodeBlock().run(),
      },
      {
        id: 'hr',
        label: 'Separador horizontal',
        description: 'Línea divisoria de secciones',
        keywords: 'separador linea divisor hr',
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

  // Keep latest trigger handler state in a ref for ProseMirror handleKeyDown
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
      if (ed.isActive('ganttMention')) {
        setBubbleCoords(null);
        return;
      }
      try {
        const cFrom = ed.view.coordsAtPos(from);
        const cTo = ed.view.coordsAtPos(to);
        const canvasRect = canvas.getBoundingClientRect();
        const midX = (cFrom.left + cTo.right) / 2 - canvasRect.left;
        const clampedLeft = Math.max(12, Math.min(midX - 150, Math.max(12, canvasRect.width - 330)));
        const top = Math.max(4, Math.min(cFrom.top, cTo.top) - canvasRect.top - 44);
        setBubbleCoords({ top, left: clampedLeft });
      } catch {
        setBubbleCoords(null);
      }
      return;
    }

    setBubbleCoords(null);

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

  const editor = useEditor({
    immediatelyRender: false,
    content: contentHtml || '<p></p>',
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: {
          openOnClick: false,
          autolink: true,
          HTMLAttributes: {
            class: 'text-indigo-600 dark:text-indigo-400 underline underline-offset-2 cursor-pointer',
          },
        },
        dropcursor: { color: '#4F46E5', width: 2 },
      }),
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading'
            ? 'Título de sección...'
            : "Escribe algo, '/' para bloques o '@' para enlazar al Gantt...",
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Table.configure({ resizable: false }),
      TableRow,
      TableHeader,
      TableCell,
      TextStyle,
      Color,
      BackgroundColor,
      Highlight.configure({ multicolor: true }),
      CalloutNode,
      GanttMentionNode,
      GanttShortcutsExtension,
    ],
    editorProps: {
      attributes: {
        class: 'notion-lite-prosemirror focus:outline-none min-h-[420px] pb-24',
        'data-testid': 'notion-lite-prosemirror',
      },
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

  // Sync external updates (e.g. applying a 1-click template or cross-tab sync)
  useEffect(() => {
    if (!editor) return;
    if (contentHtml !== lastEmittedHtmlRef.current) {
      lastEmittedHtmlRef.current = contentHtml;
      editor.commands.setContent(contentHtml || '<p></p>', { emitUpdate: false });
      setTriggerState(null);
      setRenderTick((t) => t + 1);
    }
  }, [contentHtml, editor]);

  // Visually tag stale/deleted @mentions whose ID no longer exists in the live plan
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

  // Close toolbars popovers on outside click
  useEffect(() => {
    if (!openColorMenu && !linkPopoverOpen && blockActionMenuIdx === null) return;
    const onOutside = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest?.('[data-editor-popover="true"]')) return;
      setOpenColorMenu(null);
      setLinkPopoverOpen(false);
      setBlockActionMenuIdx(null);
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [openColorMenu, linkPopoverOpen, blockActionMenuIdx]);

  // Track hovered top-level block for left-gutter + and drag handle
  const handleCanvasMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (dragState || blockActionMenuIdx !== null) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest?.('[data-block-gutter="true"]')) return;
    const pmEl = canvas.querySelector<HTMLElement>('.ProseMirror');
    if (!pmEl) return;

    const canvasRect = canvas.getBoundingClientRect();
    const children = Array.from(pmEl.children) as HTMLElement[];
    for (let i = 0; i < children.length; i += 1) {
      const rect = children[i].getBoundingClientRect();
      if (e.clientY >= rect.top - 4 && e.clientY <= rect.bottom + 4) {
        setHoveredBlock({
          index: i,
          top: rect.top - canvasRect.top,
          height: rect.height,
        });
        return;
      }
    }
    setHoveredBlock(null);
  };

  // Pointer-based drag-and-drop reordering for top-level blocks
  const handleDragHandlePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    blockIndex: number
  ) => {
    if (!editor || e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();

    const startX = e.clientX;
    const startY = e.clientY;
    let moved = false;
    let latestGap = blockIndex;

    const computeGapFromY = (clientY: number) => {
      const canvas = canvasRef.current;
      const pmEl = canvas?.querySelector<HTMLElement>('.ProseMirror');
      if (!canvas || !pmEl) return null;
      const canvasRect = canvas.getBoundingClientRect();
      const children = Array.from(pmEl.children) as HTMLElement[];
      if (children.length === 0) return null;

      let gap = children.length;
      let lineTop = children[children.length - 1].getBoundingClientRect().bottom - canvasRect.top + 2;
      for (let i = 0; i < children.length; i += 1) {
        const rect = children[i].getBoundingClientRect();
        const mid = (rect.top + rect.bottom) / 2;
        if (clientY < mid) {
          gap = i;
          lineTop = rect.top - canvasRect.top - 2;
          break;
        }
      }
      return { gap, lineTop };
    };

    const onMove = (moveEvt: PointerEvent) => {
      if (!moved && Math.hypot(moveEvt.clientX - startX, moveEvt.clientY - startY) < 5) {
        return;
      }
      moved = true;
      setBlockActionMenuIdx(null);
      const info = computeGapFromY(moveEvt.clientY);
      if (info) {
        latestGap = info.gap;
        setDragState({
          fromIndex: blockIndex,
          targetGapIndex: info.gap,
          lineTop: info.lineTop,
        });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      setDragState(null);

      if (!moved) {
        setBlockActionMenuIdx((prev) => (prev === blockIndex ? null : blockIndex));
        return;
      }
      moveTopLevelBlock(editor, blockIndex, latestGap);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleAddBlockBelow = (blockIndex: number) => {
    if (!editor) return;
    const { doc } = editor.state;
    const { end } = getBlockRangeAtIndex(doc, blockIndex);
    setHoveredBlock(null);
    editor
      .chain()
      .focus()
      .insertContentAt(end, { type: 'paragraph', content: [{ type: 'text', text: '/' }] })
      .setTextSelection(end + 2)
      .run();
    setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
  };

  const handleDuplicateBlock = (blockIndex: number) => {
    if (!editor) return;
    const { doc } = editor.state;
    const { end, node } = getBlockRangeAtIndex(doc, blockIndex);
    editor.chain().focus().insertContentAt(end, node.toJSON()).run();
    setBlockActionMenuIdx(null);
  };

  const handleDeleteBlock = (blockIndex: number) => {
    if (!editor) return;
    const { doc } = editor.state;
    const { pos, end } = getBlockRangeAtIndex(doc, blockIndex);
    if (doc.childCount <= 1) {
      editor.chain().focus().clearContent(true).run();
    } else {
      editor.chain().focus().deleteRange({ from: pos, to: end }).run();
    }
    setBlockActionMenuIdx(null);
  };

  const applyOrClearLink = () => {
    if (!editor) return;
    const trimmed = linkDraftUrl.trim();
    if (!trimmed) {
      editor.chain().focus().unsetLink().run();
    } else {
      const normalized = /^https?:\/\//i.test(trimmed) || trimmed.startsWith('mailto:')
        ? trimmed
        : `https://${trimmed}`;
      editor.chain().focus().extendMarkRange('link').setLink({ href: normalized }).run();
    }
    setLinkPopoverOpen(false);
    setLinkDraftUrl('');
  };

  const activeBlockLabel = !editor
    ? 'Texto'
    : editor.isActive('heading', { level: 1 })
    ? 'H1'
    : editor.isActive('heading', { level: 2 })
    ? 'H2'
    : editor.isActive('heading', { level: 3 })
    ? 'H3'
    : editor.isActive('callout')
    ? 'Callout'
    : editor.isActive('blockquote')
    ? 'Cita'
    : editor.isActive('codeBlock')
    ? 'Código'
    : 'Texto';

  const isInTable = Boolean(editor?.isActive('table'));

  const renderInlineFormatButtons = (compact = false) => {
    if (!editor) return null;
    const btnCls = (active: boolean) =>
      `p-1.5 rounded-[4px] transition cursor-pointer flex items-center justify-center ${
        active
          ? 'bg-indigo-600 text-white'
          : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
      }`;
    return (
      <>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleBold().run()}
          className={btnCls(editor.isActive('bold'))}
          title="Negrita (Cmd/Ctrl+B)"
          aria-label="Negrita"
        >
          <Bold className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleItalic().run()}
          className={btnCls(editor.isActive('italic'))}
          title="Cursiva (Cmd/Ctrl+I)"
          aria-label="Cursiva"
        >
          <Italic className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          className={btnCls(editor.isActive('underline'))}
          title="Subrayado (Cmd/Ctrl+U)"
          aria-label="Subrayado"
        >
          <UnderlineIcon className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleStrike().run()}
          className={btnCls(editor.isActive('strike'))}
          title="Tachado (Ctrl+- o Cmd/Ctrl+Shift+S)"
          aria-label="Tachado"
        >
          <Strikethrough className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor.chain().focus().toggleCode().run()}
          className={btnCls(editor.isActive('code'))}
          title="Código en línea (Cmd/Ctrl+E)"
          aria-label="Código en línea"
        >
          <Code className="w-3.5 h-3.5" />
        </button>
        {!compact && (
          <div className="relative" data-editor-popover="true">
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                setOpenColorMenu(null);
                setLinkDraftUrl(editor.getAttributes('link').href || '');
                setLinkPopoverOpen((v) => !v);
              }}
              className={btnCls(editor.isActive('link'))}
              title="Añadir o editar enlace"
              aria-label="Enlace"
            >
              <Link2 className="w-3.5 h-3.5" />
            </button>
            {linkPopoverOpen && (
              <div className="absolute left-0 top-full mt-1.5 z-50 w-72 p-2 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl flex items-center gap-1.5">
                <input
                  type="url"
                  value={linkDraftUrl}
                  onChange={(e) => setLinkDraftUrl(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      applyOrClearLink();
                    } else if (e.key === 'Escape') {
                      setLinkPopoverOpen(false);
                    }
                  }}
                  placeholder="https://..."
                  autoFocus
                  className="flex-1 px-2 py-1 text-xs rounded-[4px] border border-[#D1D1CB] dark:border-zinc-700 bg-[#F9F9F7] dark:bg-zinc-950 text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
                <button
                  type="button"
                  onClick={applyOrClearLink}
                  className="px-2 py-1 rounded-[4px] bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
                >
                  OK
                </button>
                {editor.isActive('link') && (
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().unsetLink().run();
                      setLinkPopoverOpen(false);
                    }}
                    className="p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded-[4px] cursor-pointer"
                    title="Quitar enlace"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </>
    );
  };

  return (
    <div className="flex flex-col w-full">
      {/* Main Formatting Toolbar */}
      <div
        data-testid="notes-editor-toolbar"
        className="sticky top-0 z-20 flex flex-wrap items-center gap-1 px-3 py-1.5 mb-4 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#F9F9F7]/95 dark:bg-zinc-900/95 backdrop-blur-sm text-xs"
      >
        {/* Undo / Redo */}
        <button
          type="button"
          data-testid="notes-undo-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().undo().run()}
          disabled={!editor || !editor.can().undo()}
          className="p-1.5 rounded-[4px] text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          title="Deshacer (Cmd/Ctrl+Z)"
          aria-label="Deshacer"
        >
          <Undo2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="notes-redo-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().redo().run()}
          disabled={!editor || !editor.can().redo()}
          className="p-1.5 rounded-[4px] text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 disabled:opacity-30 disabled:pointer-events-none transition cursor-pointer"
          title="Rehacer (Cmd/Ctrl+Shift+Z)"
          aria-label="Rehacer"
        >
          <Redo2 className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#E2E2DC] dark:bg-zinc-700 mx-0.5" />

        {/* Block Style Dropdown */}
        <div className="relative" data-editor-popover="true">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenColorMenu((m) => (m === 'block' ? null : 'block'))}
            className="flex items-center gap-1 px-2 py-1 rounded-[4px] hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 font-medium text-[#0C0C09] dark:text-zinc-200 cursor-pointer"
            title="Tipo de bloque"
          >
            <span>{activeBlockLabel}</span>
            <ChevronDown className="w-3 h-3 opacity-60" />
          </button>
          {openColorMenu === 'block' && editor && (
            <div className="absolute left-0 top-full mt-1.5 z-50 w-44 p-1 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl">
              {[
                { label: 'Texto normal', icon: <Pilcrow className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().setParagraph().run() },
                { label: 'Título 1', icon: <Heading1 className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().setHeading({ level: 1 }).run() },
                { label: 'Título 2', icon: <Heading2 className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().setHeading({ level: 2 }).run() },
                { label: 'Título 3', icon: <Heading3 className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().setHeading({ level: 3 }).run() },
                { label: 'Cita', icon: <Quote className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().toggleBlockquote().run() },
                { label: 'Callout', icon: <MessageSquareQuote className="w-3.5 h-3.5 text-indigo-500" />, fn: () => editor.chain().focus().toggleCallout({ tone: 'info', emoji: '💡' }).run() },
                { label: 'Bloque código', icon: <FileCode2 className="w-3.5 h-3.5" />, fn: () => editor.chain().focus().toggleCodeBlock().run() },
              ].map((b) => (
                <button
                  key={b.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    b.fn();
                    setOpenColorMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-left text-xs text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                >
                  {b.icon}
                  <span>{b.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-[#E2E2DC] dark:bg-zinc-700 mx-0.5" />

        {/* Inline Marks */}
        {renderInlineFormatButtons(false)}

        {/* Text Color */}
        <div className="relative" data-editor-popover="true">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenColorMenu((m) => (m === 'text' ? null : 'text'))}
            className="p-1.5 rounded-[4px] text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer flex items-center gap-0.5"
            title="Color de texto"
            aria-label="Color de texto"
          >
            <Palette className="w-3.5 h-3.5" />
          </button>
          {openColorMenu === 'text' && editor && (
            <div className="absolute left-0 top-full mt-1.5 z-50 w-44 p-2 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl grid grid-cols-4 gap-1.5">
              {TEXT_COLOR_SWATCHES.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (sw.value) editor.chain().focus().setColor(sw.value).run();
                    else editor.chain().focus().unsetColor().run();
                    setOpenColorMenu(null);
                  }}
                  className="flex items-center justify-center w-8 h-7 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 hover:scale-105 transition cursor-pointer"
                  title={sw.label}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-black/15"
                    style={{ backgroundColor: sw.dot }}
                  />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Highlight Color */}
        <div className="relative" data-editor-popover="true">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setOpenColorMenu((m) => (m === 'highlight' ? null : 'highlight'))}
            className={`p-1.5 rounded-[4px] transition cursor-pointer ${
              editor?.isActive('highlight')
                ? 'bg-amber-200 text-zinc-900'
                : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
            }`}
            title="Resaltar texto"
            aria-label="Resaltar texto"
          >
            <Highlighter className="w-3.5 h-3.5" />
          </button>
          {openColorMenu === 'highlight' && editor && (
            <div className="absolute left-0 top-full mt-1.5 z-50 w-44 p-2 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl grid grid-cols-4 gap-1.5">
              {HIGHLIGHT_SWATCHES.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (sw.value) editor.chain().focus().setHighlight({ color: sw.value }).run();
                    else editor.chain().focus().unsetHighlight().run();
                    setOpenColorMenu(null);
                  }}
                  className="flex items-center justify-center w-8 h-7 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 hover:scale-105 transition cursor-pointer"
                  title={sw.label}
                >
                  {sw.value ? (
                    <span className="w-4 h-4 rounded-[3px] border border-black/15" style={{ backgroundColor: sw.dot }} />
                  ) : (
                    <X className="w-3.5 h-3.5 text-zinc-400" />
                  )}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="w-px h-4 bg-[#E2E2DC] dark:bg-zinc-700 mx-0.5" />

        {/* Lists & Blocks */}
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
          className={`p-1.5 rounded-[4px] cursor-pointer ${
            editor?.isActive('bulletList')
              ? 'bg-indigo-600 text-white'
              : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
          }`}
          title="Lista con viñetas (Ctrl+.)"
          aria-label="Lista con viñetas"
        >
          <List className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
          className={`p-1.5 rounded-[4px] cursor-pointer ${
            editor?.isActive('orderedList')
              ? 'bg-indigo-600 text-white'
              : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
          }`}
          title="Lista numerada"
          aria-label="Lista numerada"
        >
          <ListOrdered className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().toggleTaskList().run()}
          className={`p-1.5 rounded-[4px] cursor-pointer ${
            editor?.isActive('taskList')
              ? 'bg-indigo-600 text-white'
              : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
          }`}
          title="Checklist interactivo"
          aria-label="Checklist"
        >
          <CheckSquare className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          data-testid="notes-insert-table-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() =>
            editor?.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
          }
          className={`p-1.5 rounded-[4px] cursor-pointer ${
            isInTable
              ? 'bg-indigo-600 text-white'
              : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800'
          }`}
          title="Insertar tabla (3×3)"
          aria-label="Insertar tabla"
        >
          <Table2 className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => editor?.chain().focus().setHorizontalRule().run()}
          className="p-1.5 rounded-[4px] text-[#0C0C09] dark:text-zinc-200 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer"
          title="Separador horizontal"
          aria-label="Separador"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>

        <div className="w-px h-4 bg-[#E2E2DC] dark:bg-zinc-700 mx-0.5" />

        {/* Quick / and @ Triggers */}
        <button
          type="button"
          data-testid="notes-trigger-mention-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!editor) return;
            editor.chain().focus().insertContent('@').run();
            setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 hover:bg-indigo-100 dark:hover:bg-indigo-900/60 font-semibold cursor-pointer"
          title="Mencionar elemento del Gantt (@)"
        >
          <AtSign className="w-3 h-3" />
          <span>Enlazar Gantt</span>
        </button>
        <button
          type="button"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            if (!editor) return;
            editor.chain().focus().insertContent('/').run();
            setTimeout(() => syncInlineTriggerAndBubble(editor), 0);
          }}
          className="flex items-center gap-1 px-2 py-1 rounded-[4px] text-[#6B6B66] dark:text-zinc-400 hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer"
          title="Abrir menú de bloques (/)"
        >
          <Slash className="w-3 h-3" />
          <span>Bloques</span>
        </button>
      </div>

      {/* Contextual Table Controls Bar */}
      {isInTable && editor && (
        <div
          data-testid="notes-table-controls"
          className="flex flex-wrap items-center gap-1 px-2.5 py-1 mb-3 rounded-[5px] border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 text-[11px] text-indigo-950 dark:text-indigo-200"
        >
          <span className="font-semibold mr-1 flex items-center gap-1 text-indigo-700 dark:text-indigo-300">
            <Rows className="w-3 h-3" /> Tabla:
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addRowBefore().run()}
            className="px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            + Fila ↑
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addRowAfter().run()}
            className="px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            + Fila ↓
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteRow().run()}
            className="px-1.5 py-0.5 rounded text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
          >
            − Fila
          </button>
          <div className="w-px h-3.5 bg-indigo-200 dark:bg-indigo-800 mx-0.5" />
          <Columns className="w-3 h-3 text-indigo-500" />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addColumnBefore().run()}
            className="px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            + Col ←
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            className="px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            + Col →
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteColumn().run()}
            className="px-1.5 py-0.5 rounded text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer"
          >
            − Col
          </button>
          <div className="w-px h-3.5 bg-indigo-200 dark:bg-indigo-800 mx-0.5" />
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleHeaderRow().run()}
            className="px-1.5 py-0.5 rounded hover:bg-indigo-100 dark:hover:bg-indigo-900/60 cursor-pointer"
          >
            Cabecera
          </button>
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().deleteTable().run()}
            className="ml-auto px-1.5 py-0.5 rounded text-rose-700 dark:text-rose-300 hover:bg-rose-100 dark:hover:bg-rose-950/60 cursor-pointer flex items-center gap-1"
          >
            <Trash2 className="w-3 h-3" /> Eliminar tabla
          </button>
        </div>
      )}

      {/* Editor Canvas with Left Block Gutter + Floating Bubble + Slash/Mention Popovers */}
      <div
        ref={canvasRef}
        onMouseMove={handleCanvasMouseMove}
        onMouseLeave={() => {
          if (!dragState && blockActionMenuIdx === null) setHoveredBlock(null);
        }}
        className="relative pl-9"
      >
        {/* Left-Gutter Drag Handle & Quick Add Block */}
        {hoveredBlock && editor && (
          <div
            data-block-gutter="true"
            style={{ top: hoveredBlock.top + 2 }}
            className="absolute left-0 z-10 flex items-center gap-0.5 select-none"
          >
            <button
              type="button"
              data-testid="block-add-btn"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => handleAddBlockBelow(hoveredBlock.index)}
              className="w-4 h-5 rounded-[3px] flex items-center justify-center text-[#9E9E96] hover:text-[#0C0C09] dark:hover:text-white hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-pointer"
              title="Añadir bloque debajo (/)"
            >
              <Plus className="w-3 h-3" />
            </button>
            <button
              type="button"
              data-testid="block-drag-handle"
              onPointerDown={(e) => handleDragHandlePointerDown(e, hoveredBlock.index)}
              className="w-4 h-5 rounded-[3px] flex items-center justify-center text-[#9E9E96] hover:text-[#0C0C09] dark:hover:text-white hover:bg-[#EAEAE5] dark:hover:bg-zinc-800 cursor-grab active:cursor-grabbing"
              title="Arrastra para mover bloque o clic para acciones"
            >
              <GripVertical className="w-3.5 h-3.5" />
            </button>

            {blockActionMenuIdx === hoveredBlock.index && (
              <div
                data-editor-popover="true"
                className="absolute left-0 top-6 z-40 w-40 p-1 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl text-xs"
              >
                <button
                  type="button"
                  disabled={hoveredBlock.index === 0}
                  onClick={() => {
                    moveTopLevelBlock(editor, hoveredBlock.index, hoveredBlock.index - 1);
                    setBlockActionMenuIdx(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" /> Subir bloque
                </button>
                <button
                  type="button"
                  disabled={hoveredBlock.index >= editor.state.doc.childCount - 1}
                  onClick={() => {
                    moveTopLevelBlock(editor, hoveredBlock.index, hoveredBlock.index + 2);
                    setBlockActionMenuIdx(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" /> Bajar bloque
                </button>
                <button
                  type="button"
                  onClick={() => handleDuplicateBlock(hoveredBlock.index)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicar bloque
                </button>
                <button
                  type="button"
                  onClick={() => handleDeleteBlock(hoveredBlock.index)}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[4px] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar bloque
                </button>
              </div>
            )}
          </div>
        )}

        {/* Drop Indicator Line during Block Drag */}
        {dragState && (
          <div
            style={{ top: dragState.lineTop }}
            className="pointer-events-none absolute left-8 right-0 z-30 h-0.5 bg-indigo-600 rounded-full"
          >
            <span className="absolute -left-1 -top-1 w-2.5 h-2.5 rounded-full bg-indigo-600" />
          </div>
        )}

        {/* Selection Bubble Toolbar */}
        {bubbleCoords && !triggerState && editor && (
          <div
            data-testid="notes-selection-bubble"
            style={{ top: bubbleCoords.top, left: bubbleCoords.left }}
            className="absolute z-30 flex items-center gap-0.5 px-1.5 py-1 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg"
          >
            {renderInlineFormatButtons(true)}
          </div>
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
      </div>
    </div>
  );
};
