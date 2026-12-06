// src/components/notes/NotionPopupMenus.tsx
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
  Italic,
  Link2,
  List,
  ListCollapse,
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
  X
} from "lucide-react";
import { Fragment, jsx, jsxs } from "react/jsx-runtime";
var NOTION_TEXT_COLORS = [
  { id: "default", label: "Por defecto", value: null, preview: "#0C0C09", darkPreview: "#E4E4E7" },
  { id: "gray", label: "Gris", value: "#787774", preview: "#787774", darkPreview: "#9B9A97" },
  { id: "brown", label: "Marr\xF3n", value: "#9F6B53", preview: "#9F6B53", darkPreview: "#BA856F" },
  { id: "orange", label: "Naranja", value: "#D9730D", preview: "#D9730D", darkPreview: "#FFA344" },
  { id: "yellow", label: "Amarillo", value: "#CB912F", preview: "#CB912F", darkPreview: "#FFDC49" },
  { id: "green", label: "Verde", value: "#448361", preview: "#448361", darkPreview: "#4DAB9A" },
  { id: "blue", label: "Azul", value: "#337EA9", preview: "#337EA9", darkPreview: "#529CCA" },
  { id: "purple", label: "Violeta", value: "#9065B0", preview: "#9065B0", darkPreview: "#9A6DD7" },
  { id: "pink", label: "Rosa", value: "#C14C8A", preview: "#C14C8A", darkPreview: "#E255A1" },
  { id: "red", label: "Rojo", value: "#D44C47", preview: "#D44C47", darkPreview: "#FF7369" }
];
var NOTION_BG_COLORS = [
  { id: "bg-none", label: "Sin fondo", value: null, preview: "transparent", darkPreview: "transparent" },
  { id: "bg-gray", label: "Fondo gris", value: "#EAEAE6", preview: "#EAEAE6", darkPreview: "rgba(155, 154, 151, 0.25)" },
  { id: "bg-brown", label: "Fondo marr\xF3n", value: "#F4EEEE", preview: "#F4EEEE", darkPreview: "rgba(147, 114, 100, 0.30)" },
  { id: "bg-orange", label: "Fondo naranja", value: "#FBECDD", preview: "#FBECDD", darkPreview: "rgba(217, 115, 13, 0.28)" },
  { id: "bg-yellow", label: "Fondo amarillo", value: "#FBF3DB", preview: "#FBF3DB", darkPreview: "rgba(203, 145, 47, 0.28)" },
  { id: "bg-green", label: "Fondo verde", value: "#EDF3EC", preview: "#EDF3EC", darkPreview: "rgba(68, 131, 97, 0.28)" },
  { id: "bg-blue", label: "Fondo azul", value: "#E7F3F8", preview: "#E7F3F8", darkPreview: "rgba(51, 126, 169, 0.32)" },
  { id: "bg-purple", label: "Fondo violeta", value: "#F6F3F9", preview: "#F6F3F9", darkPreview: "rgba(144, 101, 176, 0.30)" },
  { id: "bg-pink", label: "Fondo rosa", value: "#FAF1F5", preview: "#FAF1F5", darkPreview: "rgba(193, 76, 138, 0.28)" },
  { id: "bg-red", label: "Fondo rojo", value: "#FDEBEC", preview: "#FDEBEC", darkPreview: "rgba(212, 76, 71, 0.28)" }
];
var RECENT_COLORS_STORAGE_KEY = "ganttflow_notes_recent_colors_v1";
function loadRecentNotionColors() {
  try {
    if (typeof window === "undefined" || !window.localStorage) return [];
    const raw = window.localStorage.getItem(RECENT_COLORS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (c) => Boolean(
        c && typeof c === "object" && (c.kind === "text" || c.kind === "bg") && typeof c.value === "string" && c.value.length > 0
      )
    ).slice(0, 5);
  } catch {
    return [];
  }
}
function pushRecentNotionColor(prev, entry) {
  const deduped = prev.filter(
    (item) => !(item.kind === entry.kind && item.value === entry.value)
  );
  const next = [entry, ...deduped].slice(0, 5);
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(RECENT_COLORS_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
  }
  return next;
}
var BLOCK_CONVERT_OPTIONS = [
  {
    id: "paragraph",
    label: "Texto",
    icon: /* @__PURE__ */ jsx(Pilcrow, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("paragraph") && !ed.isActive("bulletList") && !ed.isActive("orderedList") && !ed.isActive("taskList") && !ed.isActive("blockquote") && !ed.isActive("callout") && !ed.isActive("details"),
    apply: (ed) => ed.chain().focus().setParagraph().run()
  },
  {
    id: "h1",
    label: "T\xEDtulo 1",
    icon: /* @__PURE__ */ jsx(Heading1, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("heading", { level: 1 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 1 }).run()
  },
  {
    id: "h2",
    label: "T\xEDtulo 2",
    icon: /* @__PURE__ */ jsx(Heading2, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("heading", { level: 2 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 2 }).run()
  },
  {
    id: "h3",
    label: "T\xEDtulo 3",
    icon: /* @__PURE__ */ jsx(Heading3, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("heading", { level: 3 }),
    apply: (ed) => ed.chain().focus().setHeading({ level: 3 }).run()
  },
  {
    id: "bullet",
    label: "Lista con vi\xF1etas",
    icon: /* @__PURE__ */ jsx(List, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("bulletList"),
    apply: (ed) => ed.chain().focus().toggleBulletList().run()
  },
  {
    id: "ordered",
    label: "Lista numerada",
    icon: /* @__PURE__ */ jsx(ListOrdered, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("orderedList"),
    apply: (ed) => ed.chain().focus().toggleOrderedList().run()
  },
  {
    id: "task",
    label: "Checklist",
    icon: /* @__PURE__ */ jsx(CheckSquare, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("taskList"),
    apply: (ed) => ed.chain().focus().toggleTaskList().run()
  },
  {
    id: "details",
    label: "Lista desplegable",
    icon: /* @__PURE__ */ jsx(ListCollapse, { className: "w-3.5 h-3.5 text-indigo-500" }),
    isActive: (ed) => ed.isActive("details"),
    apply: (_ed, onInsertToggle) => onInsertToggle()
  },
  {
    id: "quote",
    label: "Cita",
    icon: /* @__PURE__ */ jsx(Quote, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("blockquote"),
    apply: (ed) => ed.chain().focus().toggleBlockquote().run()
  },
  {
    id: "callout",
    label: "Callout",
    icon: /* @__PURE__ */ jsx(MessageSquareQuote, { className: "w-3.5 h-3.5 text-indigo-500" }),
    isActive: (ed) => ed.isActive("callout"),
    apply: (ed) => ed.chain().focus().toggleCallout({ tone: "info", emoji: "\u{1F4A1}" }).run()
  },
  {
    id: "code",
    label: "Bloque c\xF3digo",
    icon: /* @__PURE__ */ jsx(FileCode2, { className: "w-3.5 h-3.5" }),
    isActive: (ed) => ed.isActive("codeBlock"),
    apply: (ed) => ed.chain().focus().toggleCodeBlock().run()
  }
];
function getActiveBlockMeta(editor) {
  const matched = BLOCK_CONVERT_OPTIONS.find((opt) => opt.isActive(editor));
  if (matched) return { label: matched.label, icon: matched.icon };
  return { label: "Texto", icon: /* @__PURE__ */ jsx(Pilcrow, { className: "w-3.5 h-3.5" }) };
}
var NotionColorPickerPanel = ({
  activeTextColor,
  activeBgColor,
  recentColors,
  onPickTextColor,
  onPickBgColor
}) => {
  return /* @__PURE__ */ jsxs(
    "div",
    {
      "data-testid": "notion-color-picker-panel",
      "data-editor-popover": "true",
      className: "w-[224px] p-2.5 rounded-[10px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-xs space-y-2.5 select-none",
      children: [
        recentColors.length > 0 && /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("div", { className: "text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5", children: "Usados recientemente" }),
          /* @__PURE__ */ jsx("div", { className: "flex flex-wrap items-center gap-1.5", children: recentColors.map((rc) => {
            const isSelected = rc.kind === "text" ? activeTextColor === rc.value : activeBgColor === rc.value;
            return /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => {
                  if (rc.kind === "text") {
                    onPickTextColor({
                      id: rc.id,
                      label: rc.label,
                      value: rc.value,
                      preview: rc.preview,
                      darkPreview: rc.darkPreview
                    });
                  } else {
                    onPickBgColor({
                      id: rc.id,
                      label: rc.label,
                      value: rc.value,
                      preview: rc.preview,
                      darkPreview: rc.darkPreview
                    });
                  }
                },
                title: rc.label,
                className: `w-8 h-7 rounded-[6px] border flex items-center justify-center font-semibold text-xs transition cursor-pointer ${isSelected ? "border-indigo-500 ring-1 ring-indigo-500/60" : "border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500"} ${rc.kind === "bg" ? "notion-bg-swatch" : "bg-[#F9F9F7] dark:bg-zinc-900"}`,
                "data-bg-color": rc.kind === "bg" ? rc.value : void 0,
                style: rc.kind === "bg" ? { backgroundColor: rc.preview } : { color: rc.preview },
                children: rc.kind === "text" ? "A" : ""
              },
              `${rc.kind}-${rc.value}`
            );
          }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("div", { className: "text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5", children: "Color de texto" }),
          /* @__PURE__ */ jsx("div", { className: "grid grid-cols-5 gap-1.5", children: NOTION_TEXT_COLORS.map((sw) => {
            const isSelected = sw.value === null ? !activeTextColor : activeTextColor === sw.value;
            return /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": `notion-text-color-${sw.id}`,
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => onPickTextColor(sw),
                title: sw.label,
                className: `h-7 rounded-[6px] border flex items-center justify-center font-semibold text-[13px] transition cursor-pointer bg-[#F9F9F7] dark:bg-zinc-900/90 ${isSelected ? "border-indigo-500 ring-1 ring-indigo-500/70" : "border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500"}`,
                children: /* @__PURE__ */ jsx(
                  "span",
                  {
                    className: "notion-text-swatch",
                    "data-text-color": sw.value || "default",
                    style: sw.value ? { color: sw.preview } : void 0,
                    children: "A"
                  }
                )
              },
              sw.id
            );
          }) })
        ] }),
        /* @__PURE__ */ jsxs("div", { children: [
          /* @__PURE__ */ jsx("div", { className: "text-[11px] font-medium text-[#6B6B66] dark:text-zinc-400 mb-1.5", children: "Color de fondo" }),
          /* @__PURE__ */ jsx("div", { className: "grid grid-cols-5 gap-1.5", children: NOTION_BG_COLORS.map((sw) => {
            const isSelected = sw.value === null ? !activeBgColor : activeBgColor === sw.value;
            return /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": `notion-bg-color-${sw.id}`,
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => onPickBgColor(sw),
                title: sw.label,
                className: `notion-bg-swatch h-7 rounded-[6px] border flex items-center justify-center transition cursor-pointer ${isSelected ? "border-indigo-500 ring-1 ring-indigo-500/70" : "border-[#E2E2DC] dark:border-zinc-700 hover:border-zinc-400 dark:hover:border-zinc-500"}`,
                "data-bg-color": sw.value || "none",
                style: sw.value ? { backgroundColor: sw.preview } : void 0,
                children: sw.value === null && /* @__PURE__ */ jsx(X, { className: "w-3 h-3 text-[#8A8A84] dark:text-zinc-500" })
              },
              sw.id
            );
          }) })
        ] })
      ]
    }
  );
};
var NotionSelectionPopup = ({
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
  blockActions
}) => {
  const activeBlock = getActiveBlockMeta(editor);
  const activeTextColor = editor.getAttributes("textStyle")?.color || null;
  const activeBgColor = editor.getAttributes("highlight")?.color || editor.getAttributes("textStyle")?.backgroundColor || null;
  const iconBtnCls = (active) => `h-7 w-9 rounded-[6px] flex items-center justify-center transition cursor-pointer text-[13px] ${active ? "bg-indigo-600 text-white" : "text-[#1C1C19] dark:text-zinc-200 hover:bg-[#EFEFEA] dark:hover:bg-zinc-800"}`;
  return /* @__PURE__ */ jsxs(
    "div",
    {
      "data-testid": "notes-selection-bubble",
      "data-editor-popover": "true",
      style: { top, left },
      className: "absolute z-40 w-[238px] rounded-[12px] border border-[#DFDFDA] dark:border-zinc-700/90 bg-white dark:bg-[#202020] shadow-2xl text-[#1C1C19] dark:text-zinc-100 select-none",
      children: [
        /* @__PURE__ */ jsxs("div", { className: "relative p-1.5 border-b border-[#EAEAE5] dark:border-zinc-800", children: [
          /* @__PURE__ */ jsxs(
            "button",
            {
              type: "button",
              "data-testid": "notion-popup-turn-into-btn",
              onMouseDown: (e) => e.preventDefault(),
              onClick: () => onChangeSubMenu(subMenu === "turnInto" ? null : "turnInto"),
              className: `w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-[7px] text-xs font-medium transition cursor-pointer ${subMenu === "turnInto" ? "bg-[#EFEFEA] dark:bg-zinc-800" : "hover:bg-[#F4F4F1] dark:hover:bg-zinc-800/80"}`,
              children: [
                /* @__PURE__ */ jsxs("span", { className: "flex items-center gap-2 min-w-0", children: [
                  /* @__PURE__ */ jsx("span", { className: "text-[#6B6B66] dark:text-zinc-400 shrink-0", children: activeBlock.icon }),
                  /* @__PURE__ */ jsx("span", { className: "truncate", children: activeBlock.label })
                ] }),
                /* @__PURE__ */ jsx(ChevronRight, { className: "w-3.5 h-3.5 text-[#8A8A84] dark:text-zinc-400 shrink-0" })
              ]
            }
          ),
          subMenu === "turnInto" && /* @__PURE__ */ jsxs(
            "div",
            {
              "data-testid": "notion-turn-into-submenu",
              "data-editor-popover": "true",
              className: "mt-1 w-full max-h-60 overflow-y-auto p-1 rounded-[8px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-[#262626] shadow-xl space-y-0.5",
              children: [
                /* @__PURE__ */ jsx("div", { className: "px-2 py-1 text-[10px] font-mono uppercase tracking-wider text-[#8A8A84] dark:text-zinc-400", children: "Convertir bloque en" }),
                BLOCK_CONVERT_OPTIONS.map((opt) => {
                  const active = opt.isActive(editor);
                  return /* @__PURE__ */ jsxs(
                    "button",
                    {
                      type: "button",
                      "data-testid": `notion-convert-${opt.id}`,
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => {
                        opt.apply(editor, onInsertToggle);
                        onChangeSubMenu(null);
                      },
                      className: `w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs transition cursor-pointer ${active ? "bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-200 font-semibold" : "hover:bg-[#F4F4F1] dark:hover:bg-zinc-800"}`,
                      children: [
                        /* @__PURE__ */ jsx("span", { className: "shrink-0", children: opt.icon }),
                        /* @__PURE__ */ jsx("span", { children: opt.label })
                      ]
                    },
                    opt.id
                  );
                })
              ]
            }
          )
        ] }),
        /* @__PURE__ */ jsxs("div", { className: "p-1.5 space-y-1 relative", children: [
          /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-5 gap-1", children: [
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-color-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => onChangeSubMenu(subMenu === "color" ? null : "color"),
                title: "Color de texto y fondo",
                className: `h-7 w-9 rounded-[6px] border flex items-center justify-center font-bold text-[13px] transition cursor-pointer ${subMenu === "color" || activeTextColor || activeBgColor ? "border-indigo-500/70 ring-1 ring-indigo-500/40" : "border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#EFEFEA] dark:hover:bg-zinc-800"} ${activeBgColor ? "notion-bg-swatch" : ""}`,
                "data-bg-color": activeBgColor || void 0,
                style: {
                  backgroundColor: activeBgColor || void 0,
                  color: activeTextColor || void 0
                },
                children: "A"
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-bold-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().toggleBold().run(),
                title: "Negrita (Cmd/Ctrl+B)",
                className: iconBtnCls(editor.isActive("bold")),
                children: /* @__PURE__ */ jsx(Bold, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-italic-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().toggleItalic().run(),
                title: "Cursiva (Cmd/Ctrl+I)",
                className: iconBtnCls(editor.isActive("italic")),
                children: /* @__PURE__ */ jsx(Italic, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-underline-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().toggleUnderline().run(),
                title: "Subrayado (Cmd/Ctrl+U)",
                className: iconBtnCls(editor.isActive("underline")),
                children: /* @__PURE__ */ jsx(UnderlineIcon, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-clear-format-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().unsetAllMarks().run(),
                title: "Limpiar formato",
                className: iconBtnCls(false),
                children: /* @__PURE__ */ jsx(RemoveFormatting, { className: "w-3.5 h-3.5" })
              }
            )
          ] }),
          /* @__PURE__ */ jsxs("div", { className: "grid grid-cols-5 gap-1", children: [
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-link-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => {
                  onChangeLinkDraftUrl(editor.getAttributes("link").href || "");
                  onChangeSubMenu(subMenu === "link" ? null : "link");
                },
                title: "A\xF1adir enlace",
                className: iconBtnCls(editor.isActive("link") || subMenu === "link"),
                children: /* @__PURE__ */ jsx(Link2, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-strike-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().toggleStrike().run(),
                title: "Tachado (Ctrl+-)",
                className: iconBtnCls(editor.isActive("strike")),
                children: /* @__PURE__ */ jsx(Strikethrough, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-code-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => editor.chain().focus().toggleCode().run(),
                title: "C\xF3digo en l\xEDnea (Cmd/Ctrl+E)",
                className: iconBtnCls(editor.isActive("code")),
                children: /* @__PURE__ */ jsx(Code, { className: "w-3.5 h-3.5" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-mention-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: onTriggerMention,
                title: "Mencionar elemento del Gantt (@)",
                className: iconBtnCls(false),
                children: /* @__PURE__ */ jsx(AtSign, { className: "w-3.5 h-3.5 text-indigo-500" })
              }
            ),
            /* @__PURE__ */ jsx(
              "button",
              {
                type: "button",
                "data-testid": "notion-popup-more-btn",
                onMouseDown: (e) => e.preventDefault(),
                onClick: () => onChangeSubMenu(subMenu === "more" ? null : "more"),
                title: "M\xE1s acciones",
                className: iconBtnCls(subMenu === "more"),
                children: /* @__PURE__ */ jsx(Ellipsis, { className: "w-3.5 h-3.5" })
              }
            )
          ] }),
          subMenu === "color" && /* @__PURE__ */ jsx("div", { className: "pt-1", children: /* @__PURE__ */ jsx(
            NotionColorPickerPanel,
            {
              activeTextColor,
              activeBgColor,
              recentColors,
              onPickTextColor,
              onPickBgColor
            }
          ) }),
          subMenu === "link" && /* @__PURE__ */ jsxs(
            "div",
            {
              "data-testid": "notion-popup-link-form",
              "data-editor-popover": "true",
              className: "pt-1.5 flex items-center gap-1",
              children: [
                /* @__PURE__ */ jsx(
                  "input",
                  {
                    type: "url",
                    value: linkDraftUrl,
                    onChange: (e) => onChangeLinkDraftUrl(e.target.value),
                    onKeyDown: (e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        onApplyLink();
                      } else if (e.key === "Escape") {
                        onChangeSubMenu(null);
                      }
                    },
                    placeholder: "https://...",
                    autoFocus: true,
                    className: "flex-1 min-w-0 px-2 py-1 text-xs rounded-[5px] border border-[#D1D1CB] dark:border-zinc-700 bg-[#F9F9F7] dark:bg-zinc-900 focus:outline-none focus:border-indigo-500"
                  }
                ),
                /* @__PURE__ */ jsx(
                  "button",
                  {
                    type: "button",
                    onClick: onApplyLink,
                    className: "px-2 py-1 rounded-[5px] bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 cursor-pointer",
                    children: "OK"
                  }
                )
              ]
            }
          ),
          subMenu === "more" && /* @__PURE__ */ jsxs(
            "div",
            {
              "data-testid": "notion-popup-more-submenu",
              "data-editor-popover": "true",
              className: "mt-1 pt-1 border-t border-[#EAEAE5] dark:border-zinc-800 space-y-0.5",
              children: [
                /* @__PURE__ */ jsxs(
                  "button",
                  {
                    type: "button",
                    onMouseDown: (e) => e.preventDefault(),
                    onClick: () => {
                      onCopySelection();
                      onChangeSubMenu(null);
                    },
                    className: "w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer",
                    children: [
                      /* @__PURE__ */ jsx(Copy, { className: "w-3.5 h-3.5" }),
                      " Copiar texto"
                    ]
                  }
                ),
                blockActions && /* @__PURE__ */ jsxs(Fragment, { children: [
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      type: "button",
                      disabled: !blockActions.canMoveUp,
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => {
                        blockActions.onMoveUp();
                        onChangeSubMenu(null);
                      },
                      className: "w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(ArrowUp, { className: "w-3.5 h-3.5" }),
                        " Subir bloque"
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      type: "button",
                      disabled: !blockActions.canMoveDown,
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => {
                        blockActions.onMoveDown();
                        onChangeSubMenu(null);
                      },
                      className: "w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 disabled:opacity-35 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(ArrowDown, { className: "w-3.5 h-3.5" }),
                        " Bajar bloque"
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      type: "button",
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => {
                        blockActions.onDuplicate();
                        onChangeSubMenu(null);
                      },
                      className: "w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(Copy, { className: "w-3.5 h-3.5" }),
                        " Duplicar bloque"
                      ]
                    }
                  ),
                  /* @__PURE__ */ jsxs(
                    "button",
                    {
                      type: "button",
                      onMouseDown: (e) => e.preventDefault(),
                      onClick: () => {
                        blockActions.onDelete();
                        onChangeSubMenu(null);
                      },
                      className: "w-full flex items-center gap-2 px-2 py-1.5 rounded-[6px] text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer",
                      children: [
                        /* @__PURE__ */ jsx(Trash2, { className: "w-3.5 h-3.5" }),
                        " Eliminar bloque"
                      ]
                    }
                  )
                ] })
              ]
            }
          )
        ] })
      ]
    }
  );
};
export {
  BLOCK_CONVERT_OPTIONS,
  NOTION_BG_COLORS,
  NOTION_TEXT_COLORS,
  NotionColorPickerPanel,
  NotionSelectionPopup,
  RECENT_COLORS_STORAGE_KEY,
  getActiveBlockMeta,
  loadRecentNotionColors,
  pushRecentNotionColor
};
