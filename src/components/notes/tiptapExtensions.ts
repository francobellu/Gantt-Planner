import { Extension, InputRule, Node, mergeAttributes } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import type { FreeNoteMentionEntityType } from '../../types/notes';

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

export const GanttShortcutsExtension = Extension.create({
  name: 'ganttNotesShortcuts',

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
        if (this.editor.isActive('taskItem')) {
          return this.editor.commands.sinkListItem('taskItem');
        }
        if (this.editor.isActive('listItem')) {
          return this.editor.commands.sinkListItem('listItem');
        }
        return false;
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('table')) return false;
        if (this.editor.isActive('taskItem')) {
          return this.editor.commands.liftListItem('taskItem');
        }
        if (this.editor.isActive('listItem')) {
          return this.editor.commands.liftListItem('listItem');
        }
        return false;
      },
    };
  },
});
