import React from 'react';
import type { Editor } from '@tiptap/react';
import {
  toggleListPreservingIndent,
  unwrapSelectionFromListPreservingIndent,
} from './tiptapExtensions';
import {
  AtSign,
  Bold,
  CheckSquare,
  ChevronRight,
  Code,
  Ellipsis,
  FileCode2,
  Heading1,
  Heading2,
  Heading3,
  Heading4,
  Italic,
  Link2,
  List,
  ListOrdered,
  MessageSquareQuote,
  Pilcrow,
  Quote,
  RemoveFormatting,
  Strikethrough,
  Trash2,
  Underline as UnderlineIcon,
  ArrowUp,
  ArrowDown,
  Copy,
  X,
} from 'lucide-react';

export interface NotionColorSwatch {
  id: string;
  label: string;
  value: string | null;
  preview: string;
  darkPreview?: string;
}

export interface RecentNotionColor {
  kind: 'text' | 'bg';
  id: string;
  label: string;
  value: string;
  preview: string;
  darkPreview?: string;
}

export const NOTION_TEXT_COLORS: NotionColorSwatch[] = [
  { id: 'default', label: 'Por defecto', value: null, preview: '#0C0C09', darkPreview: '#E4E4E7' },
  { id: 'gray', label: 'Gris', value: '#787774', preview: '#787774', darkPreview: '#9B9A97' },
  { id: 'brown', label: 'Marrón', value: '#9F6B53', preview: '#9F6B53', darkPreview: '#BA856F' },
  { id: 'orange', label: 'Naranja', value: '#D9730D', preview: '#D9730D', darkPreview: '#FFA344' },
  { id: 'yellow', label: 'Amarillo', value: '#CB912F', preview: '#CB912F', darkPreview: '#FFDC49' },
  { id: 'green', label: 'Verde', value: '#448361', preview: '#448361', darkPreview: '#4DAB9A' },
  { id: 'blue', label: 'Azul', value: '#337EA9', preview: '#337EA9', darkPreview: '#529CCA' },
  { id: 'purple', label: 'Violeta', value: '#9065B0', preview: '#9065B0', darkPreview: '#9A6DD7' },
  { id: 'pink', label: 'Rosa', value: '#C14C8A', preview: '#C14C8A', darkPreview: '#E255A1' },
  { id: 'red', label: 'Rojo', value: '#D44C47', preview: '#D44C47', darkPreview: '#FF7369' },
  // Stronger / high-contrast vivid options
  { id: 'black-strong', label: 'Negro intenso', value: '#000000', preview: '#000000', darkPreview: '#FFFFFF' },
  { id: 'gray-strong', label: 'Gris intenso', value: '#3F3F46', preview: '#3F3F46', darkPreview: '#D4D4D8' },
  { id: 'red-strong', label: 'Rojo intenso', value: '#DC2626', preview: '#DC2626', darkPreview: '#F87171' },
  { id: 'orange-strong', label: 'Naranja intenso', value: '#EA580C', preview: '#EA580C', darkPreview: '#FB923C' },
  { id: 'yellow-strong', label: 'Ámbar intenso', value: '#CA8A04', preview: '#CA8A04', darkPreview: '#FACC15' },
  { id: 'green-strong', label: 'Verde intenso', value: '#16A34A', preview: '#16A34A', darkPreview: '#4ADE80' },
  { id: 'blue-strong', label: 'Azul intenso', value: '#2563EB', preview: '#2563EB', darkPreview: '#60A5FA' },
  { id: 'indigo-strong', label: 'Índigo intenso', value: '#4F46E5', preview: '#4F46E5', darkPreview: '#818CF8' },
  { id: 'purple-strong', label: 'Violeta intenso', value: '#9333EA', preview: '#9333EA', darkPreview: '#C084FC' },
  { id: 'pink-strong', label: 'Magenta intenso', value: '#DB2777', preview: '#DB2777', darkPreview: '#F472B6' },
];

export const NOTION_BG_COLORS: NotionColorSwatch[] = [
  { id: 'bg-none', label: 'Sin fondo', value: null, preview: 'transparent', darkPreview: 'transparent' },
  { id: 'bg-gray', label: 'Fondo gris', value: '#EAEAE6', preview: '#EAEAE6', darkPreview: 'rgba(155, 154, 151, 0.25)' },
  { id: 'bg-brown', label: 'Fondo marrón', value: '#F4EEEE', preview: '#F4EEEE', darkPreview: 'rgba(147, 114, 100, 0.30)' },
  { id: 'bg-orange', label: 'Fondo naranja', value: '#FBECDD', preview: '#FBECDD', darkPreview: 'rgba(217, 115, 13, 0.28)' },
  { id: 'bg-yellow', label: 'Fondo amarillo', value: '#FBF3DB', preview: '#FBF3DB', darkPreview: 'rgba(203, 145, 47, 0.28)' },
  { id: 'bg-green', label: 'Fondo verde', value: '#EDF3EC', preview: '#EDF3EC', darkPreview: 'rgba(68, 131, 97, 0.28)' },
  { id: 'bg-blue', label: 'Fondo azul', value: '#E7F3F8', preview: '#E7F3F8', darkPreview: 'rgba(51, 126, 169, 0.32)' },
  { id: 'bg-purple', label: 'Fondo violeta', value: '#F6F3F9', preview: '#F6F3F9', darkPreview: 'rgba(144, 101, 176, 0.30)' },
  { id: 'bg-pink', label: 'Fondo rosa', value: '#FAF1F5', preview: '#FAF1F5', darkPreview: 'rgba(193, 76, 138, 0.28)' },
  { id: 'bg-red', label: 'Fondo rojo', value: '#FDEBEC', preview: '#FDEBEC', darkPreview: 'rgba(212, 76, 71, 0.28)' },
  // Stronger / high-contrast vivid highlight options
  { id: 'bg-gray-strong', label: 'Fondo gris fuerte', value: '#D4D4D8', preview: '#D4D4D8', darkPreview: 'rgba(161, 161, 170, 0.45)' },
  { id: 'bg-red-strong', label: 'Fondo rojo fuerte', value: '#FCA5A5', preview: '#FCA5A5', darkPreview: 'rgba(239, 68, 68, 0.48)' },
  { id: 'bg-orange-strong', label: 'Fondo naranja fuerte', value: '#FDBA74', preview: '#FDBA74', darkPreview: 'rgba(249, 115, 22, 0.48)' },
  { id: 'bg-yellow-strong', label: 'Fondo amarillo fuerte', value: '#FDE047', preview: '#FDE047', darkPreview: 'rgba(234, 179, 8, 0.48)' },
  { id: 'bg-green-strong', label: 'Fondo verde fuerte', value: '#86EFAC', preview: '#86EFAC', darkPreview: 'rgba(34, 197, 94, 0.45)' },
  { id: 'bg-cyan-strong', label: 'Fondo cian fuerte', value: '#67E8F9', preview: '#67E8F9', darkPreview: 'rgba(6, 182, 212, 0.45)' },
  { id: 'bg-blue-strong', label: 'Fondo azul fuerte', value: '#93C5FD', preview: '#93C5FD', darkPreview: 'rgba(59, 130, 246, 0.48)' },
  { id: 'bg-indigo-strong', label: 'Fondo índigo fuerte', value: '#A5B4FC', preview: '#A5B4FC', darkPreview: 'rgba(99, 102, 241, 0.48)' },
  { id: 'bg-purple-strong', label: 'Fondo violeta fuerte', value: '#D8B4FE', preview: '#D8B4FE', darkPreview: 'rgba(168, 85, 247, 0.48)' },
  { id: 'bg-pink-strong', label: 'Fondo rosa fuerte', value: '#F9A8D4', preview: '#F9A8D4', darkPreview: 'rgba(236, 72, 153, 0.48)' },
];

export const RECENT_COLORS_STORAGE_KEY = 'ganttflow_notes_recent_colors_v1';

export function loadRecentNotionColors(): RecentNotionColor[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_COLORS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (c): c is RecentNotionColor =>
          Boolean(
            c &&
              typeof c === 'object' &&
              (c.kind === 'text' || c.kind === 'bg') &&
              typeof c.value === 'string' &&
              c.value.length > 0
          )
      )
      .slice(0, 5);
  } catch {
    return [];
  }
}

export function pushRecentNotionColor(
  prev: RecentNotionColor[],
  entry: RecentNotionColor
): RecentNotionColor[] {
  const deduped = prev.filter(
    (item) => !(item.kind === entry.kind && item.value === entry.value)
  );
  const next = [entry, ...deduped].slice(0, 5);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(RECENT_COLORS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // ignore quota errors
  }
  return next;
}

export interface BlockConvertOption {
  id: string;
  label: string;
  icon: React.ReactNode;
  isActive: (editor: Editor) => boolean;
  apply: (editor: Editor, onInsertToggle: () => void) => void;
}

export const BLOCK_CONVERT_OPTIONS: BlockConvertOption[] = [
  {
    id: 'paragraph',
    label: 'Texto',
    icon: <Pilcrow className="w-3.5 h-3.5" />,
    isActive: (ed) =>
      ed.isActive('paragraph') &&
      !ed.isActive('bulletList') &&
      !ed.isActive('orderedList') &&
      !ed.isActive('taskList') &&
      !ed.isActive('blockquote') &&
      !ed.isActive('callout'),
    apply: (ed) => {
      if (ed.isActive('bulletList') || ed.isActive('orderedList') || ed.isActive('taskList')) {
        if (unwrapSelectionFromListPreservingIndent(ed, { forceParagraph: true })) {
          ed.commands.focus();
          return;
        }
      }
      ed.chain().focus().setParagraph().run();
    },
  },
  {
    id: 'h1',
    label: 'Título 1',
    icon: <Heading1 className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('heading', { level: 1 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 1 }).run(),
  },
  {
    id: 'h2',
    label: 'Título 2',
    icon: <Heading2 className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('heading', { level: 2 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 2 }).run(),
  },
  {
    id: 'h3',
    label: 'Título 3',
    icon: <Heading3 className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('heading', { level: 3 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 3 }).run(),
  },
  {
    id: 'h4',
    label: 'Título 4',
    icon: <Heading4 className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('heading', { level: 4 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 4 }).run(),
  },
  {
    id: 'bullet',
    label: 'Lista con viñetas',
    icon: <List className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('bulletList'),
    apply: (ed) => {
      toggleListPreservingIndent(ed, 'bulletList');
      ed.commands.focus();
    },
  },
  {
    id: 'ordered',
    label: 'Lista numerada',
    icon: <ListOrdered className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('orderedList'),
    apply: (ed) => {
      toggleListPreservingIndent(ed, 'orderedList');
      ed.commands.focus();
    },
  },
  {
    id: 'task',
    label: 'Checklist',
    icon: <CheckSquare className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('taskList'),
    apply: (ed) => {
      toggleListPreservingIndent(ed, 'taskList');
      ed.commands.focus();
    },
  },
  {
    id: 'quote',
    label: 'Cita',
    icon: <Quote className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('blockquote'),
    apply: (ed) => ed.chain().focus().toggleBlockquote().run(),
  },
  {
    id: 'callout',
    label: 'Callout',
    icon: <MessageSquareQuote className="w-3.5 h-3.5 text-indigo-500" />,
    isActive: (ed) => ed.isActive('callout'),
    apply: (ed) => ed.chain().focus().toggleCallout({ tone: 'info', emoji: '💡' }).run(),
  },
  {
    id: 'code',
    label: 'Bloque código',
    icon: <FileCode2 className="w-3.5 h-3.5" />,
    isActive: (ed) => ed.isActive('codeBlock'),
    apply: (ed) => ed.chain().focus().toggleCodeBlock().run(),
  },
];

export function getActiveBlockMeta(editor: Editor): { label: string; icon: React.ReactNode } {
  const matched = BLOCK_CONVERT_OPTIONS.find((opt) => opt.isActive(editor));
  if (matched) return { label: matched.label, icon: matched.icon };
  return { label: 'Texto', icon: <Pilcrow className="w-3.5 h-3.5" /> };
}

export interface NotionColorPickerPanelProps {
  activeTextColor: string | null;
  activeBgColor: string | null;
  recentColors: RecentNotionColor[];
  onPickTextColor: (swatch: NotionColorSwatch) => void;
  onPickBgColor: (swatch: NotionColorSwatch) => void;
}

export const NotionColorPickerPanel: React.FC<NotionColorPickerPanelProps> = ({
  activeTextColor,
  activeBgColor,
  recentColors,
  onPickTextColor,
  onPickBgColor,
}) => {
  return (
    <div
      data-testid="notion-color-picker-panel"
      data-editor-popover="true"
      className="w-[224px] p-2.5 rounded-[10px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-xs space-y-2.5 select-none"
    >
      {recentColors.length > 0 && (
        <div>
          <div className="text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5">
            Usados recientemente
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {recentColors.map((rc) => {
              const isSelected =
                rc.kind === 'text'
                  ? activeTextColor === rc.value
                  : activeBgColor === rc.value;
              return (
                <button
                  key={`${rc.kind}-${rc.value}`}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    if (rc.kind === 'text') {
                      onPickTextColor({
                        id: rc.id,
                        label: rc.label,
                        value: rc.value,
                        preview: rc.preview,
                        darkPreview: rc.darkPreview,
                      });
                    } else {
                      onPickBgColor({
                        id: rc.id,
                        label: rc.label,
                        value: rc.value,
                        preview: rc.preview,
                        darkPreview: rc.darkPreview,
                      });
                    }
                  }}
                  title={rc.label}
                  className={`w-8 h-7 rounded-[6px] border flex items-center justify-center font-semibold text-xs transition cursor-pointer ${
                    isSelected
                      ? 'border-indigo-500 ring-1 ring-indigo-500/60'
                      : 'border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                  } ${rc.kind === 'bg' ? 'notion-bg-swatch' : 'bg-[#F9F9F7] dark:bg-zinc-900'}`}
                  data-bg-color={rc.kind === 'bg' ? rc.value : undefined}
                  style={
                    rc.kind === 'bg'
                      ? { backgroundColor: rc.preview }
                      : { color: rc.preview }
                  }
                >
                  {rc.kind === 'text' ? 'A' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div>
        <div className="text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5">
          Color de texto
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {NOTION_TEXT_COLORS.map((sw) => {
            const isSelected = sw.value === null ? !activeTextColor : activeTextColor === sw.value;
            return (
              <button
                key={sw.id}
                type="button"
                data-testid={`notion-text-color-${sw.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPickTextColor(sw)}
                title={sw.label}
                className={`h-7 rounded-[6px] border flex items-center justify-center font-semibold text-[13px] transition cursor-pointer bg-[#F9F9F7] dark:bg-zinc-900/90 ${
                  isSelected
                    ? 'border-indigo-500 ring-1 ring-indigo-500/70'
                    : 'border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
              >
                <span
                  className="notion-text-swatch"
                  data-text-color={sw.value || 'default'}
                  style={sw.value ? { color: sw.preview } : undefined}
                >
                  A
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5">
          Color de fondo
        </div>
        <div className="grid grid-cols-5 gap-1.5">
          {NOTION_BG_COLORS.map((sw) => {
            const isSelected = sw.value === null ? !activeBgColor : activeBgColor === sw.value;
            return (
              <button
                key={sw.id}
                type="button"
                data-testid={`notion-bg-color-${sw.id}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => onPickBgColor(sw)}
                title={sw.label}
                className={`notion-bg-swatch h-7 rounded-[6px] border flex items-center justify-center transition cursor-pointer ${
                  isSelected
                    ? 'border-indigo-500 ring-1 ring-indigo-500/70'
                    : 'border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500'
                }`}
                data-bg-color={sw.value || 'none'}
                style={sw.value ? { backgroundColor: sw.preview } : undefined}
              >
                {sw.value === null && <X className="w-3 h-3 text-[#8A8A84] dark:text-zinc-500" />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};

export interface NotionSelectionPopupProps {
  editor: Editor;
  top: number;
  left: number;
  subMenu: 'turnInto' | 'color' | 'link' | 'more' | null;
  onChangeSubMenu: (next: 'turnInto' | 'color' | 'link' | 'more' | null) => void;
  recentColors: RecentNotionColor[];
  onPickTextColor: (swatch: NotionColorSwatch) => void;
  onPickBgColor: (swatch: NotionColorSwatch) => void;
  onInsertToggle: () => void;
  onTriggerMention: () => void;
  linkDraftUrl: string;
  onChangeLinkDraftUrl: (url: string) => void;
  onApplyLink: () => void;
  onCopySelection: () => void;
  blockActions?: {
    canMoveUp: boolean;
    canMoveDown: boolean;
    onMoveUp: () => void;
    onMoveDown: () => void;
    onDuplicate: () => void;
    onDelete: () => void;
  };
}

export const NotionSelectionPopup: React.FC<NotionSelectionPopupProps> = ({
  editor,
  top,
  left,
  subMenu,
  onChangeSubMenu,
  recentColors,
  onPickTextColor,
  onPickBgColor,
  onInsertToggle,
  onTriggerMention,
  linkDraftUrl,
  onChangeLinkDraftUrl,
  onApplyLink,
  onCopySelection,
  blockActions,
}) => {
  const activeBlock = getActiveBlockMeta(editor);
  const activeTextColor = (editor.getAttributes('textStyle')?.color as string | undefined) || null;
  const activeBgColor =
    (editor.getAttributes('highlight')?.color as string | undefined) ||
    (editor.getAttributes('textStyle')?.backgroundColor as string | undefined) ||
    null;

  const iconBtnCls = (active: boolean) =>
    `h-7 w-9 rounded-[6px] flex items-center justify-center transition cursor-pointer text-[13px] ${
      active
        ? 'bg-indigo-600 text-white'
        : 'text-[#1C1C19] dark:text-zinc-200 hover:bg-[#EFEFEA] dark:hover:bg-zinc-800'
    }`;

  return (
    <div
      data-testid="notes-selection-bubble"
      data-editor-popover="true"
      style={{ top, left }}
      className="absolute z-40 w-[238px] rounded-[12px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-[#1C1C19] dark:text-zinc-100 select-none"
    >
      {/* Row 1: Turn Into Block Type */}
      <div className="relative p-1.5 border-b border-[#EAEAE5] dark:border-zinc-800">
        <button
          type="button"
          data-testid="notion-popup-turn-into-btn"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onChangeSubMenu(subMenu === 'turnInto' ? null : 'turnInto')}
          className={`w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[7px] text-xs font-medium transition cursor-pointer ${
            subMenu === 'turnInto'
              ? 'bg-[#EFEFEA] dark:bg-zinc-800'
              : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/80'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <span className="text-[#6B6B66] dark:text-zinc-400 shrink-0">{activeBlock.icon}</span>
            <span className="truncate">{activeBlock.label}</span>
          </span>
          <ChevronRight className="w-3.5 h-3.5 text-[#8A8A84] dark:text-zinc-400 shrink-0" />
        </button>

        {subMenu === 'turnInto' && (
          <div
            data-testid="notion-turn-into-submenu"
            data-editor-popover="true"
            className="mt-1 w-full max-h-60 overflow-y-auto p-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-[#262626] shadow-xl space-y-0.5"
          >
            <div className="px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#8A8A84] dark:text-zinc-400">
              Convertir bloque en
            </div>
            {BLOCK_CONVERT_OPTIONS.map((opt) => {
              const active = opt.isActive(editor);
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`notion-convert-${opt.id}`}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    opt.apply(editor, onInsertToggle);
                    onChangeSubMenu(null);
                  }}
                  className={`w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs transition cursor-pointer ${
                    active
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold'
                      : 'hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="shrink-0">{opt.icon}</span>
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Row 2 & 3: 5x2 Formatting Grid */}
      <div className="p-1.5 space-y-1 relative">
        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            data-testid="notion-popup-color-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChangeSubMenu(subMenu === 'color' ? null : 'color')}
            title="Color de texto y fondo"
            className={`h-7 w-9 rounded-[6px] border flex items-center justify-center font-bold text-[13px] transition cursor-pointer ${
              subMenu === 'color' || activeTextColor || activeBgColor
                ? 'border-indigo-500/70 ring-1 ring-indigo-500/40'
                : 'border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#EFEFEA] dark:hover:bg-zinc-800'
            } ${activeBgColor ? 'notion-bg-swatch' : ''}`}
            data-bg-color={activeBgColor || undefined}
            style={{
              backgroundColor: activeBgColor || undefined,
              color: activeTextColor || undefined,
            }}
          >
            A
          </button>
          <button
            type="button"
            data-testid="notion-popup-bold-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleBold().run()}
            title="Negrita (Cmd/Ctrl+B)"
            className={iconBtnCls(editor.isActive('bold'))}
          >
            <Bold className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-italic-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleItalic().run()}
            title="Cursiva (Cmd/Ctrl+I)"
            className={iconBtnCls(editor.isActive('italic'))}
          >
            <Italic className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-underline-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleUnderline().run()}
            title="Subrayado (Cmd/Ctrl+U)"
            className={iconBtnCls(editor.isActive('underline'))}
          >
            <UnderlineIcon className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-clear-format-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().unsetAllMarks().run()}
            title="Limpiar formato"
            className={iconBtnCls(false)}
          >
            <RemoveFormatting className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="grid grid-cols-5 gap-1">
          <button
            type="button"
            data-testid="notion-popup-link-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              onChangeLinkDraftUrl(editor.getAttributes('link').href || '');
              onChangeSubMenu(subMenu === 'link' ? null : 'link');
            }}
            title="Añadir enlace"
            className={iconBtnCls(editor.isActive('link') || subMenu === 'link')}
          >
            <Link2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-strike-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleStrike().run()}
            title="Tachado (Ctrl+-)"
            className={iconBtnCls(editor.isActive('strike'))}
          >
            <Strikethrough className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-code-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => editor.chain().focus().toggleCode().run()}
            title="Código en línea (Cmd/Ctrl+E)"
            className={iconBtnCls(editor.isActive('code'))}
          >
            <Code className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-mention-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={onTriggerMention}
            title="Mencionar elemento del Gantt (@)"
            className={iconBtnCls(false)}
          >
            <AtSign className="w-3.5 h-3.5 text-indigo-500" />
          </button>
          <button
            type="button"
            data-testid="notion-popup-more-btn"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onChangeSubMenu(subMenu === 'more' ? null : 'more')}
            title="Más acciones"
            className={iconBtnCls(subMenu === 'more')}
          >
            <Ellipsis className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Docked Notion Color & Background Picker (matching Notion's stacked card look) */}
        {subMenu === 'color' && (
          <div className="pt-1">
            <NotionColorPickerPanel
              activeTextColor={activeTextColor}
              activeBgColor={activeBgColor}
              recentColors={recentColors}
              onPickTextColor={onPickTextColor}
              onPickBgColor={onPickBgColor}
            />
          </div>
        )}

        {/* Inline URL Input Submenu */}
        {subMenu === 'link' && (
          <div
            data-testid="notion-popup-link-form"
            data-editor-popover="true"
            className="pt-1.5 flex items-center gap-1"
          >
            <input
              type="url"
              value={linkDraftUrl}
              onChange={(e) => onChangeLinkDraftUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  onApplyLink();
                } else if (e.key === 'Escape') {
                  onChangeSubMenu(null);
                }
              }}
              placeholder="https://..."
              autoFocus
              className="flex-1 min-w-0 px-2 py-1 text-xs rounded-[5px] border border-[#D1D1CB] dark:border-zinc-700 bg-[#F9F9F7] dark:bg-zinc-900 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="button"
              onClick={onApplyLink}
              className="px-2 py-1 rounded-[5px] bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer"
            >
              OK
            </button>
          </div>
        )}

        {/* Extra Block / Selection Actions */}
        {subMenu === 'more' && (
          <div
            data-testid="notion-popup-more-submenu"
            data-editor-popover="true"
            className="mt-1 pt-1 border-t border-[#EAEAE5] dark:border-zinc-800 space-y-0.5"
          >
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                onCopySelection();
                onChangeSubMenu(null);
              }}
              className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> Copiar texto
            </button>
            {blockActions && (
              <>
                <button
                  type="button"
                  disabled={!blockActions.canMoveUp}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    blockActions.onMoveUp();
                    onChangeSubMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                >
                  <ArrowUp className="w-3.5 h-3.5" /> Subir bloque
                </button>
                <button
                  type="button"
                  disabled={!blockActions.canMoveDown}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    blockActions.onMoveDown();
                    onChangeSubMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer"
                >
                  <ArrowDown className="w-3.5 h-3.5" /> Bajar bloque
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    blockActions.onDuplicate();
                    onChangeSubMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> Duplicar bloque
                </button>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    blockActions.onDelete();
                    onChangeSubMenu(null);
                  }}
                  className="w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Eliminar bloque
                </button>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
