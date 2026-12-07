import { type Editor, Extension, InputRule, Node, mergeAttributes } from '@tiptap/core';
import type { Node as ProseMirrorNode } from '@tiptap/pm/model';
import { Plugin, PluginKey, TextSelection } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { FreeNoteMentionEntityType } from '../../types/notes';
import { InlineRichToken, tokenizeRichInlineText } from '../../utils/dateDetector';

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

function adjustSelectionBlockIndent(editor: Editor, delta: 1 | -1): boolean {
  const { state, view } = editor;
  const { from, to } = state.selection;
  const tr = state.tr;
  let changed = false;

  state.doc.nodesBetween(from, to, (node, pos) => {
    if (node.type.name !== 'paragraph' && node.type.name !== 'heading') {
      return;
    }
    const $pos = state.doc.resolve(pos);
    const parentName = $pos.parent.type.name;
    if (parentName === 'listItem' || parentName === 'taskItem') {
      return;
    }
    const current = typeof node.attrs.indent === 'number' ? node.attrs.indent : 0;
    const next = Math.max(0, Math.min(MAX_INDENT_LEVEL, current + delta));
    if (next !== current) {
      tr.setNodeMarkup(pos, undefined, { ...node.attrs, indent: next });
      changed = true;
    }
  });

  if (!changed) return false;
  view.dispatch(tr.scrollIntoView());
  return true;
}

function tryNestBlockIntoPreviousDetails(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, $to, from } = state.selection;
  if (!$from.sameParent($to)) return false;

  // Resolve target movable block: if cursor is in detailsSummary, target its parent details node;
  // otherwise find the direct child block of doc or an enclosing detailsContent.
  let targetDepth = -1;
  for (let d = $from.depth; d >= 1; d -= 1) {
    const nodeName = $from.node(d).type.name;
    if (nodeName === 'detailsSummary') {
      if (d - 1 >= 1 && $from.node(d - 1).type.name === 'details') {
        targetDepth = d - 1;
      }
      break;
    }
    const parentName = d - 1 === 0 ? 'doc' : $from.node(d - 1).type.name;
    if (parentName === 'doc' || parentName === 'detailsContent') {
      targetDepth = d;
      break;
    }
  }
  if (targetDepth < 1) return false;

  const parentDepth = targetDepth - 1;
  const parentNode = parentDepth === 0 ? state.doc : $from.node(parentDepth);
  const indexInParent = $from.index(parentDepth);
  if (indexInParent <= 0) return false;

  const movingNode = $from.node(targetDepth);
  if (movingNode.type.name !== 'details' && Number(movingNode.attrs?.indent || 0) > 0) {
    return false;
  }

  const prevNode = parentNode.child(indexInParent - 1);
  if (prevNode.type.name !== 'details' || prevNode.childCount < 2) return false;

  const summaryNode = prevNode.child(0);
  const detailsContentNode = prevNode.child(1);
  if (detailsContentNode.type.name !== 'detailsContent') return false;
  if (
    !detailsContentNode.canReplaceWith(
      detailsContentNode.childCount,
      detailsContentNode.childCount,
      movingNode.type
    )
  ) {
    return false;
  }

  const movingFrom = $from.before(targetDepth);
  const movingTo = $from.after(targetDepth);
  const offsetInsideMoving = Math.max(1, from - movingFrom);
  const prevDetailsFrom = movingFrom - prevNode.nodeSize;
  const contentNodeFrom = prevDetailsFrom + 1 + summaryNode.nodeSize;
  const contentInnerStart = contentNodeFrom + 1;
  const contentInnerEnd = contentNodeFrom + detailsContentNode.nodeSize - 1;

  const firstChild = detailsContentNode.childCount === 1 ? detailsContentNode.firstChild : null;
  const isSingleEmptyParagraph =
    Boolean(firstChild) &&
    firstChild?.type.name === 'paragraph' &&
    firstChild.content.size === 0;

  const tr = state.tr;
  if (!prevNode.attrs?.open) {
    tr.setNodeMarkup(prevDetailsFrom, undefined, { ...prevNode.attrs, open: true });
  }

  tr.delete(movingFrom, movingTo);

  let insertedStart: number;
  if (isSingleEmptyParagraph && firstChild) {
    const rFrom = tr.mapping.map(contentInnerStart);
    const rTo = tr.mapping.map(contentInnerStart + firstChild.nodeSize);
    tr.replaceWith(rFrom, rTo, movingNode);
    insertedStart = rFrom;
  } else {
    const insertPos = tr.mapping.map(contentInnerEnd);
    tr.insert(insertPos, movingNode);
    insertedStart = insertPos;
  }

  try {
    const targetCursor = Math.min(insertedStart + offsetInsideMoving, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(targetCursor)));
  } catch {
    // ignore fallback
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

function tryLiftBlockOutOfDetails(editor: Editor): boolean {
  const { state, view } = editor;
  const { $from, $to, from } = state.selection;
  if (!$from.sameParent($to)) return false;

  let contentDepth = -1;
  for (let d = $from.depth; d >= 2; d -= 1) {
    if ($from.node(d).type.name === 'detailsContent') {
      contentDepth = d;
      break;
    }
  }
  if (contentDepth < 2 || contentDepth + 1 > $from.depth) return false;

  const detailsDepth = contentDepth - 1;
  if ($from.node(detailsDepth).type.name !== 'details') return false;

  const childDepth = contentDepth + 1;
  const contentNode = $from.node(contentDepth);
  const movingNode = $from.node(childDepth);
  const movingFrom = $from.before(childDepth);
  const movingTo = $from.after(childDepth);
  const detailsEnd = $from.after(detailsDepth);
  const offsetInsideMoving = Math.max(1, from - movingFrom);

  const tr = state.tr;
  const paragraphType = state.schema.nodes.paragraph;
  if (contentNode.childCount <= 1 && paragraphType) {
    tr.replaceWith(movingFrom, movingTo, paragraphType.create());
  } else {
    tr.delete(movingFrom, movingTo);
  }

  const insertPos = tr.mapping.map(detailsEnd);
  tr.insert(insertPos, movingNode);
  try {
    const targetCursor = Math.min(insertPos + offsetInsideMoving, tr.doc.content.size);
    tr.setSelection(TextSelection.near(tr.doc.resolve(targetCursor)));
  } catch {
    // ignore fallback
  }
  view.dispatch(tr.scrollIntoView());
  return true;
}

export const GanttShortcutsExtension = Extension.create({
  name: 'ganttNotesShortcuts',
  priority: 1000,

  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const raw = element.getAttribute('data-indent');
              const parsed = raw ? parseInt(raw, 10) : 0;
              if (!Number.isFinite(parsed) || parsed <= 0) return 0;
              return Math.min(MAX_INDENT_LEVEL, parsed);
            },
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
    ];
  },

  addInputRules() {
    return [
      new InputRule({
        find: /^\s*>>\s$/,
        handler: ({ state, range }) => {
          const { schema } = state;
          const detailsType = schema.nodes.details;
          const summaryType = schema.nodes.detailsSummary;
          const contentType = schema.nodes.detailsContent;
          const paragraphType = schema.nodes.paragraph;
          if (!detailsType || !summaryType || !contentType || !paragraphType) return null;

          const $start = state.doc.resolve(range.from);
          if ($start.parent.type !== paragraphType) return null;

          const blockStart = $start.before();
          const blockEnd = $start.after();
          const remaining = state.doc.slice(range.to, blockEnd - 1);
          const bodyParagraph =
            remaining.content.size > 0
              ? paragraphType.create(null, remaining.content)
              : paragraphType.create();
          const detailsNode = detailsType.create({ open: true }, [
            summaryType.create(),
            contentType.create(null, [bodyParagraph]),
          ]);

          const { tr } = state;
          tr.replaceWith(blockStart, blockEnd, detailsNode);
          try {
            tr.setSelection(TextSelection.create(tr.doc, blockStart + 2));
          } catch {
            // fallback
          }
        },
      }),
    ];
  },

  addKeyboardShortcuts() {
    return {
      'Control--': () => this.editor.commands.toggleStrike(),
      'Mod-Shift-s': () => this.editor.commands.toggleStrike(),
      'Control-.': () => this.editor.commands.toggleBulletList(),
      Tab: () => {
        if (this.editor.isActive('table')) return false;
        if (this.editor.isActive('codeBlock')) {
          this.editor.commands.insertContent('  ');
          return true;
        }
        if (this.editor.isActive('taskItem')) {
          this.editor.commands.sinkListItem('taskItem');
          return true;
        }
        if (this.editor.isActive('listItem')) {
          this.editor.commands.sinkListItem('listItem');
          return true;
        }
        if (tryNestBlockIntoPreviousDetails(this.editor)) {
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
          this.editor.commands.liftListItem('taskItem');
          return true;
        }
        if (this.editor.isActive('listItem')) {
          this.editor.commands.liftListItem('listItem');
          return true;
        }
        if (adjustSelectionBlockIndent(this.editor, -1)) {
          return true;
        }
        tryLiftBlockOutOfDetails(this.editor);
        return true;
      },
      Backspace: () => {
        const { state } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty || $from.parentOffset !== 0) return false;
        const name = $from.parent.type.name;
        if ((name === 'paragraph' || name === 'heading') && Number($from.parent.attrs?.indent || 0) > 0) {
          return adjustSelectionBlockIndent(this.editor, -1);
        }
        return false;
      },
    };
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
