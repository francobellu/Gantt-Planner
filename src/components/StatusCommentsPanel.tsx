import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  Check,
  Code,
  Copy,
  IndentDecrease,
  IndentIncrease,
  Italic,
  List,
  ListOrdered,
  MessageSquare,
  Palette,
  Pencil,
  Save,
  Strikethrough,
  Trash2,
  X,
  Zap,
} from 'lucide-react';
import {
  ComputedGanttItem,
  GanttItem,
  GanttProject,
  ProjectAlertLevel,
  Release,
  StatusComment,
} from '../types/gantt';
import {
  extractTicketCode,
  getUnifiedStatusNote,
  saveUnifiedStatusNoteForItem,
  saveUnifiedStatusNoteForProject,
} from '../utils/ganttEngine';
import { InlineRichToken, tokenizeRichInlineText } from '../utils/dateDetector';
import { statusCommentsToNoteHtml } from '../utils/notesEngine';
import { TextWithDateChips } from './DateChipBadge';
import {
  LinkedNoteBridge,
  LinkedNoteSeguimientoEditor,
} from './notes/LinkedNoteSeguimientoEditor';

type StatusFormatAction = 'bold' | 'italic' | 'strike' | 'code' | 'ul' | 'ol' | 'indent' | 'outdent';

export const STATUS_TEXT_COLORS: Array<{ id: string; label: string; hex: string | null; swatch: string }> = [
  { id: 'default', label: 'Predeterminado', hex: null, swatch: 'bg-[#0C0C09] dark:bg-zinc-200' },
  { id: 'indigo', label: 'Índigo', hex: '#4F46E5', swatch: 'bg-indigo-600' },
  { id: 'blue', label: 'Azul', hex: '#2563EB', swatch: 'bg-blue-600' },
  { id: 'emerald', label: 'Verde', hex: '#059669', swatch: 'bg-emerald-600' },
  { id: 'amber', label: 'Ámbar', hex: '#D97706', swatch: 'bg-amber-600' },
  { id: 'rose', label: 'Rojo / Rosa', hex: '#E11D48', swatch: 'bg-rose-600' },
  { id: 'violet', label: 'Violeta', hex: '#7C3AED', swatch: 'bg-violet-600' },
  { id: 'slate', label: 'Gris', hex: '#475569', swatch: 'bg-slate-600' },
];

export function normalizeStatusColorToHex(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const val = raw.trim().toLowerCase();
  if (!val || val === 'inherit' || val === 'initial' || val === 'currentcolor') return null;
  if (/^#[0-9a-f]{6}$/i.test(val)) {
    const up = val.toUpperCase();
    if (
      up === '#0C0C09' ||
      up === '#000000' ||
      up === '#18181B' ||
      up === '#F4F4F5' ||
      up === '#E4E4E7' ||
      up === '#D4D4D8' ||
      up === '#FFFFFF'
    ) {
      return null;
    }
    return up;
  }
  if (/^#[0-9a-f]{3}$/i.test(val)) {
    const r = val[1];
    const g = val[2];
    const b = val[3];
    return normalizeStatusColorToHex(`#${r}${r}${g}${g}${b}${b}`);
  }
  const rgbMatch = val.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    const hex = [rgbMatch[1], rgbMatch[2], rgbMatch[3]]
      .map((n) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0'))
      .join('');
    return normalizeStatusColorToHex(`#${hex}`);
  }
  return null;
}

/**
 * Serializes a contentEditable DOM subtree into the Markdown subset supported by
 * `FormattedStatusText` (**bold**, *italic*, ~~strike~~, `code`, {c:#HEX}color{/c},
 * 2-space indents, `- ` lists, `1. ` lists).
 */
export function serializeRichEditorDomToMarkdown(root: HTMLElement): string {
  const serializeInline = (node: Node): string => {
    if (node.nodeType === 3) {
      return (node.textContent || '').replace(/\u00A0/g, ' ');
    }
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    if (el.getAttribute('data-status-marker') === 'true') return '';
    const tag = el.tagName.toLowerCase();
    if (tag === 'br') return '\n';
    let inner = Array.from(el.childNodes).map(serializeInline).join('');
    if (!inner) return '';
    if (el.hasAttribute('data-inline-chip')) return inner;
    if (tag === 'strong' || tag === 'b') inner = `**${inner}**`;
    else if (tag === 'em' || tag === 'i') inner = `*${inner}*`;
    else if (
      tag === 'del' ||
      tag === 's' ||
      tag === 'strike' ||
      (el.style?.textDecoration || '').includes('line-through') ||
      (el.style?.textDecorationLine || '').includes('line-through')
    ) {
      inner = `~~${inner}~~`;
    } else if (tag === 'code') inner = `\`${inner}\``;

    const hexColor = normalizeStatusColorToHex(
      el.getAttribute('data-status-color') || el.style?.color || (tag === 'font' ? el.getAttribute('color') : null)
    );
    if (hexColor && !inner.startsWith('{c:')) {
      inner = `{c:${hexColor}}${inner}{/c}`;
    }
    return inner;
  };

  const lines: string[] = [];
  const pushInlineLines = (raw: string, indentLevel: number) => {
    const prefix = '  '.repeat(indentLevel);
    const cleaned = raw.replace(/\n+$/, '');
    if (cleaned.includes('\n')) {
      cleaned.split('\n').forEach((l) => lines.push(`${prefix}${l}`));
    } else {
      lines.push(`${prefix}${cleaned}`);
    }
  };

  const walkBlock = (node: Node, indentLevel = 0) => {
    if (node.nodeType === 3) {
      const txt = (node.textContent || '').replace(/\u00A0/g, ' ');
      if (txt) pushInlineLines(txt, indentLevel);
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();

    if (tag === 'blockquote') {
      Array.from(el.childNodes).forEach((child) => walkBlock(child, indentLevel + 1));
      return;
    }

    if (tag === 'ul') {
      const prefix = '  '.repeat(indentLevel);
      for (const child of Array.from(el.children)) {
        const cTag = child.tagName.toLowerCase();
        if (cTag === 'li') {
          const nestedLists = Array.from(child.children).filter((c) => {
            const ct = c.tagName.toLowerCase();
            return ct === 'ul' || ct === 'ol';
          });
          const inlineParts: string[] = [];
          for (const cn of Array.from(child.childNodes)) {
            if (cn.nodeType === 1) {
              const ct = (cn as HTMLElement).tagName.toLowerCase();
              if (ct === 'ul' || ct === 'ol') continue;
            }
            inlineParts.push(serializeInline(cn));
          }
          const liText = inlineParts.join('').trim();
          if (liText || nestedLists.length === 0) {
            lines.push(`${prefix}- ${liText}`);
          }
          nestedLists.forEach((nl) => walkBlock(nl, indentLevel + 1));
        } else if (cTag === 'ul' || cTag === 'ol') {
          walkBlock(child, indentLevel + 1);
        }
      }
      return;
    }

    if (tag === 'ol') {
      const prefix = '  '.repeat(indentLevel);
      let idx = 1;
      for (const child of Array.from(el.children)) {
        const cTag = child.tagName.toLowerCase();
        if (cTag === 'li') {
          const nestedLists = Array.from(child.children).filter((c) => {
            const ct = c.tagName.toLowerCase();
            return ct === 'ul' || ct === 'ol';
          });
          const inlineParts: string[] = [];
          for (const cn of Array.from(child.childNodes)) {
            if (cn.nodeType === 1) {
              const ct = (cn as HTMLElement).tagName.toLowerCase();
              if (ct === 'ul' || ct === 'ol') continue;
            }
            inlineParts.push(serializeInline(cn));
          }
          const liText = inlineParts.join('').trim();
          if (liText || nestedLists.length === 0) {
            lines.push(`${prefix}${idx++}. ${liText}`);
          }
          nestedLists.forEach((nl) => walkBlock(nl, indentLevel + 1));
        } else if (cTag === 'ul' || cTag === 'ol') {
          walkBlock(child, indentLevel + 1);
        }
      }
      return;
    }

    if (tag === 'div' || tag === 'p') {
      const lineKind = el.getAttribute('data-status-line-kind');
      const extraIndent = Math.max(0, Number(el.getAttribute('data-status-indent') || '0') || 0);
      const effectiveIndent = indentLevel + extraIndent;
      if (lineKind === 'ul') {
        const inlineText = Array.from(el.childNodes).map(serializeInline).join('').trim();
        lines.push(`${'  '.repeat(effectiveIndent)}- ${inlineText}`);
        return;
      }
      if (lineKind === 'ol') {
        const olNum = el.getAttribute('data-status-ol-num') || '1';
        const inlineText = Array.from(el.childNodes).map(serializeInline).join('').trim();
        lines.push(`${'  '.repeat(effectiveIndent)}${olNum}. ${inlineText}`);
        return;
      }
      const hasBlockKids = Array.from(el.children).some((c) => {
        const t = c.tagName.toLowerCase();
        return t === 'ul' || t === 'ol' || t === 'div' || t === 'p' || t === 'blockquote';
      });
      if (hasBlockKids) {
        Array.from(el.childNodes).forEach((child) => walkBlock(child, effectiveIndent));
      } else {
        const inlineText = Array.from(el.childNodes).map(serializeInline).join('');
        pushInlineLines(inlineText, effectiveIndent);
      }
      return;
    }

    if (tag === 'br') {
      lines.push('');
      return;
    }

    pushInlineLines(serializeInline(el), indentLevel);
  };

  Array.from(root.childNodes).forEach((child) => walkBlock(child, 0));
  return lines.join('\n').replace(/\n+$/, '');
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

const INLINE_CHIP_SPECS: Record<
  InlineRichToken['kind'],
  { prefix: string; className: string }
> = {
  date: {
    prefix: '📅',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200 font-medium text-[11px] leading-snug align-baseline',
  },
  release: {
    prefix: '🚀',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200 font-semibold text-[11px] leading-snug align-baseline',
  },
  qg: {
    prefix: '◆',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200 font-semibold text-[11px] leading-snug align-baseline',
  },
  hashtag: {
    prefix: '',
    className:
      'status-inline-chip inline-flex items-center px-1.5 py-0 mx-0.5 rounded-[4px] border bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 font-semibold text-[11px] leading-snug align-baseline',
  },
};

function decorateInlineHtmlTokens(plainSegment: string): string {
  const tokens = tokenizeRichInlineText(plainSegment);
  if (tokens.length === 0) return escapeHtml(plainSegment);
  let out = '';
  let cursor = 0;
  for (const tok of tokens) {
    const start = tok.match.startIndex;
    const end = tok.match.endIndex;
    if (start > cursor) {
      out += escapeHtml(plainSegment.slice(cursor, start));
    }
    const spec = INLINE_CHIP_SPECS[tok.kind];
    out += `<span data-inline-chip="${tok.kind}" data-chip-prefix="${spec.prefix}" class="${spec.className}">${escapeHtml(tok.match.rawText)}</span>`;
    cursor = end;
  }
  if (cursor < plainSegment.length) {
    out += escapeHtml(plainSegment.slice(cursor));
  }
  return out;
}

function saveEditorCaretOffset(root: HTMLElement): {
  charOffset: number | null;
  emptyBlockEl: HTMLElement | null;
} {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return { charOffset: null, emptyBlockEl: null };
  }
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0) {
    return { charOffset: null, emptyBlockEl: null };
  }
  const range = sel.getRangeAt(0);
  if (!root.contains(range.startContainer)) {
    return { charOffset: null, emptyBlockEl: null };
  }
  if (
    range.startContainer.nodeType === 1 &&
    (range.startContainer as HTMLElement) !== root &&
    !(range.startContainer as HTMLElement).textContent
  ) {
    return { charOffset: null, emptyBlockEl: range.startContainer as HTMLElement };
  }
  const pre = document.createRange();
  pre.selectNodeContents(root);
  pre.setEnd(range.startContainer, range.startOffset);
  return { charOffset: pre.toString().length, emptyBlockEl: null };
}

function restoreEditorCaretOffset(
  root: HTMLElement,
  saved: { charOffset: number | null; emptyBlockEl: HTMLElement | null }
) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const sel = window.getSelection();
  if (!sel) return;

  if (saved.emptyBlockEl && root.contains(saved.emptyBlockEl)) {
    const range = document.createRange();
    range.setStart(saved.emptyBlockEl, 0);
    range.collapse(true);
    sel.removeAllRanges();
    sel.addRange(range);
    return;
  }

  if (saved.charOffset === null) return;
  let remaining = saved.charOffset;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node: Node | null;
  while ((node = walker.nextNode())) {
    const textNode = node as Text;
    const len = textNode.length;
    if (remaining <= len) {
      const range = document.createRange();
      range.setStart(textNode, Math.max(0, remaining));
      range.collapse(true);
      sel.removeAllRanges();
      sel.addRange(range);
      return;
    }
    remaining -= len;
  }

  const endRange = document.createRange();
  endRange.selectNodeContents(root);
  endRange.collapse(false);
  sel.removeAllRanges();
  sel.addRange(endRange);
}

/**
 * Decorates dates, releases, Quality Gates, and #hashtags inside a live contentEditable
 * editor while preserving selection/caret position.
 */
export function decorateEditorElementChipsInPlace(root: HTMLElement): void {
  if (typeof document === 'undefined') return;
  const savedCaret = saveEditorCaretOffset(root);

  // Unwrap existing inline chips so edited tokens (e.g. 27/3 -> 27/3/2027) re-tokenize cleanly
  const existingChips = Array.from(root.querySelectorAll('span[data-inline-chip]'));
  for (const chip of existingChips) {
    const parent = chip.parentNode;
    if (!parent) continue;
    while (chip.firstChild) {
      parent.insertBefore(chip.firstChild, chip);
    }
    parent.removeChild(chip);
  }
  root.normalize();

  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let current: Node | null;
  while ((current = walker.nextNode())) {
    const parentEl = current.parentElement;
    if (parentEl?.closest('code, [data-status-marker="true"]')) continue;
    if ((current.textContent || '').length > 0) {
      textNodes.push(current as Text);
    }
  }

  for (const textNode of textNodes) {
    const raw = textNode.textContent || '';
    const tokens = tokenizeRichInlineText(raw);
    if (tokens.length === 0) continue;

    const frag = document.createDocumentFragment();
    let cursor = 0;
    for (const tok of tokens) {
      const start = tok.match.startIndex;
      const end = tok.match.endIndex;
      if (start > cursor) {
        frag.appendChild(document.createTextNode(raw.slice(cursor, start)));
      }
      const spec = INLINE_CHIP_SPECS[tok.kind];
      const span = document.createElement('span');
      span.setAttribute('data-inline-chip', tok.kind);
      span.setAttribute('data-chip-prefix', spec.prefix);
      span.className = spec.className;
      span.textContent = tok.match.rawText;
      frag.appendChild(span);
      cursor = end;
    }
    if (cursor < raw.length) {
      frag.appendChild(document.createTextNode(raw.slice(cursor)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }

  restoreEditorCaretOffset(root, savedCaret);
}

function statusInlineMarkdownToHtml(line: string, decorateChips = false): string {
  const tokenRe = /(\{c:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/c\}|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
  const renderPlain = (seg: string) =>
    decorateChips ? decorateInlineHtmlTokens(seg) : escapeHtml(seg);
  let out = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      out += renderPlain(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('{c:') && token.endsWith('{/c}')) {
      const closeBrace = token.indexOf('}');
      const hex = token.slice(3, closeBrace);
      const inner = token.slice(closeBrace + 1, -4);
      out += `<span data-status-color="${escapeHtml(hex)}" style="color:${escapeHtml(hex)}">${statusInlineMarkdownToHtml(inner, decorateChips)}</span>`;
    } else if (token.startsWith('**') && token.endsWith('**')) {
      out += `<strong>${statusInlineMarkdownToHtml(token.slice(2, -2), decorateChips)}</strong>`;
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      out += `<del>${statusInlineMarkdownToHtml(token.slice(2, -2), decorateChips)}</del>`;
    } else if (token.startsWith('`') && token.endsWith('`')) {
      out += `<code>${escapeHtml(token.slice(1, -1))}</code>`;
    } else if (token.startsWith('*') && token.endsWith('*')) {
      out += `<em>${statusInlineMarkdownToHtml(token.slice(1, -1), decorateChips)}</em>`;
    } else {
      out += renderPlain(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    out += renderPlain(line.slice(lastIdx));
  }
  return out;
}

/**
 * Converts our Markdown subset into clean semantic HTML for formatted clipboard copy/paste
 * or live editor hydration (when `options.decorateChips` is true).
 */
export function statusMarkdownToHtml(
  markdown: string,
  options?: { decorateChips?: boolean }
): string {
  const decorateChips = Boolean(options?.decorateChips);
  const lines = markdown.split(/\r?\n/);
  const parts: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const ulMatch = line.match(/^(\s*)[•*-]\s+(.*)$/);
    if (ulMatch) {
      const indent = Math.floor(ulMatch[1].length / 2);
      const itemsHtml: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)[•*-]\s+(.*)$/);
        if (!m || Math.floor(m[1].length / 2) !== indent) break;
        itemsHtml.push(`<li>${statusInlineMarkdownToHtml(m[2], decorateChips)}</li>`);
        i++;
      }
      const ulHtml = `<ul>${itemsHtml.join('')}</ul>`;
      parts.push(indent > 0 ? `${'<blockquote>'.repeat(indent)}${ulHtml}${'</blockquote>'.repeat(indent)}` : ulHtml);
      continue;
    }
    const olMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);
    if (olMatch) {
      const indent = Math.floor(olMatch[1].length / 2);
      const itemsHtml: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)\d+\.\s+(.*)$/);
        if (!m || Math.floor(m[1].length / 2) !== indent) break;
        itemsHtml.push(`<li>${statusInlineMarkdownToHtml(m[2], decorateChips)}</li>`);
        i++;
      }
      const olHtml = `<ol>${itemsHtml.join('')}</ol>`;
      parts.push(indent > 0 ? `${'<blockquote>'.repeat(indent)}${olHtml}${'</blockquote>'.repeat(indent)}` : olHtml);
      continue;
    }
    const indentMatch = line.match(/^(\s*)(.*)$/);
    const indent = Math.floor((indentMatch?.[1].length ?? 0) / 2);
    const body = indentMatch?.[2] ?? line;
    const pHtml = `<div>${body ? statusInlineMarkdownToHtml(body, decorateChips) : '<br>'}</div>`;
    parts.push(indent > 0 ? `${'<blockquote>'.repeat(indent)}${pHtml}${'</blockquote>'.repeat(indent)}` : pHtml);
    i++;
  }
  return parts.join('');
}

/**
 * Sanitizes pasted external HTML keeping only safe formatting tags and text colors.
 */
export function sanitizePastedHtml(rawHtml: string): string {
  if (typeof DOMParser === 'undefined') return escapeHtml(rawHtml);
  const doc = new DOMParser().parseFromString(rawHtml, 'text/html');
  const allowedTags = new Set([
    'strong', 'b', 'em', 'i', 'del', 's', 'strike', 'code',
    'ul', 'ol', 'li', 'blockquote', 'p', 'div', 'br', 'span', 'font',
  ]);
  const cleanNode = (node: Node): string => {
    if (node.nodeType === 3) {
      return escapeHtml(node.textContent || '');
    }
    if (node.nodeType !== 1) return '';
    const el = node as HTMLElement;
    if (el.getAttribute('data-status-marker') === 'true') return '';
    const tag = el.tagName.toLowerCase();
    if (tag === 'script' || tag === 'style' || tag === 'meta' || tag === 'link') return '';
    const inner = Array.from(el.childNodes).map(cleanNode).join('');
    if (tag === 'br') return '<br>';
    if (el.hasAttribute('data-inline-chip')) return inner;
    if (!allowedTags.has(tag)) return inner;
    const color = normalizeStatusColorToHex(
      el.getAttribute('data-status-color') || el.style?.color || (tag === 'font' ? el.getAttribute('color') : null)
    );
    const normalizedTag = tag === 'font' ? 'span' : tag;
    const colorAttr = color ? ` data-status-color="${escapeHtml(color)}" style="color:${escapeHtml(color)}"` : '';
    return `<${normalizedTag}${colorAttr}>${inner}</${normalizedTag}>`;
  };
  return Array.from(doc.body.childNodes).map(cleanNode).join('');
}

function renderInlineFormattedText(
  line: string,
  keyPrefix: string,
  releaseId?: string
): React.ReactNode[] {
  const tokenRe = /(\{c:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/c\}|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(
        <TextWithDateChips
          key={`${keyPrefix}-txt-${tokenIdx++}`}
          text={line.slice(lastIdx, match.index)}
          releaseId={releaseId}
        />
      );
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;
    if (token.startsWith('{c:') && token.endsWith('{/c}')) {
      const closeBrace = token.indexOf('}');
      const hex = token.slice(3, closeBrace);
      const inner = token.slice(closeBrace + 1, -4);
      nodes.push(
        <span key={key} data-status-color={hex} style={{ color: hex }}>
          {renderInlineFormattedText(inner, `${key}-c`, releaseId)}
        </span>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold">
          {renderInlineFormattedText(token.slice(2, -2), `${key}-b`, releaseId)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInlineFormattedText(token.slice(2, -2), `${key}-s`, releaseId)}
        </del>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={key}
          className="px-1 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10.5px]"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(
        <em key={key} className="italic">
          {renderInlineFormattedText(token.slice(1, -1), `${key}-i`, releaseId)}
        </em>
      );
    } else {
      nodes.push(<TextWithDateChips key={key} text={token} releaseId={releaseId} />);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    nodes.push(
      <TextWithDateChips
        key={`${keyPrefix}-tail-${tokenIdx++}`}
        text={line.slice(lastIdx)}
        releaseId={releaseId}
      />
    );
  }
  return nodes.length > 0
    ? nodes
    : [<TextWithDateChips key={`${keyPrefix}-full`} text={line} releaseId={releaseId} />];
}

/**
 * Copies a status Markdown string to the clipboard with both rich HTML (for formatted paste
 * into another Seguimiento note or rich editors) and Markdown plain text fallback.
 */
export async function copyFormattedStatusText(markdown: string): Promise<boolean> {
  const html = statusMarkdownToHtml(markdown);
  const plain = markdown;
  try {
    if (
      typeof navigator !== 'undefined' &&
      navigator.clipboard &&
      typeof ClipboardItem !== 'undefined' &&
      typeof navigator.clipboard.write === 'function'
    ) {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': new Blob([html], { type: 'text/html' }),
          'text/plain': new Blob([plain], { type: 'text/plain' }),
        }),
      ]);
      return true;
    }
  } catch {
    // Fall through to execCommand / writeText fallbacks
  }
  try {
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      const onCopy = (ev: ClipboardEvent) => {
        ev.preventDefault();
        ev.clipboardData?.setData('text/html', html);
        ev.clipboardData?.setData('text/plain', plain);
      };
      document.addEventListener('copy', onCopy, { once: true });
      const ok = document.execCommand('copy');
      document.removeEventListener('copy', onCopy);
      if (ok) return true;
    }
  } catch {
    // Fall through to writeText
  }
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(plain);
      return true;
    }
  } catch {
    // Ignore clipboard permission errors
  }
  return false;
}

/**
 * Serializes a user text selection inside `FormattedStatusText` into both rich semantic HTML
 * and our canonical Markdown subset, preserving inline styles (bold, italic, strike, code, color),
 * lists, and indentation even for partial selections.
 */
export function serializeFormattedSelectionToClipboard(
  container: HTMLElement,
  selection: Selection
): { html: string; markdown: string } | null {
  if (!selection || selection.rangeCount === 0 || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0);
  if (!container.contains(range.commonAncestorContainer)) return null;

  const wrapper = document.createElement('div');
  wrapper.appendChild(range.cloneContents());

  // If the selection started/ended inside an inline formatting ancestor (e.g. <strong>, color <span>),
  // wrap the cloned contents with those enclosing inline ancestors so formatting isn't lost.
  const inlineAncestors: HTMLElement[] = [];
  let cur: Node | null = range.commonAncestorContainer;
  if (cur.nodeType === 3) cur = cur.parentNode;
  while (cur && cur !== container && cur.nodeType === 1) {
    const el = cur as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (
      tag === 'strong' ||
      tag === 'b' ||
      tag === 'em' ||
      tag === 'i' ||
      tag === 'del' ||
      tag === 's' ||
      tag === 'strike' ||
      tag === 'code' ||
      el.hasAttribute('data-status-color')
    ) {
      inlineAncestors.push(el);
    }
    cur = cur.parentNode;
  }

  let contentRoot: HTMLElement = wrapper;
  if (inlineAncestors.length > 0) {
    let innerNodes = Array.from(wrapper.childNodes);
    for (const anc of inlineAncestors) {
      const cloneTag = document.createElement(anc.tagName.toLowerCase());
      const colorAttr = anc.getAttribute('data-status-color');
      if (colorAttr) {
        cloneTag.setAttribute('data-status-color', colorAttr);
        cloneTag.style.color = colorAttr;
      }
      innerNodes.forEach((n) => cloneTag.appendChild(n));
      innerNodes = [cloneTag];
    }
    const outer = document.createElement('div');
    innerNodes.forEach((n) => outer.appendChild(n));
    contentRoot = outer;
  }

  const markdown = serializeRichEditorDomToMarkdown(contentRoot);
  if (!markdown) return null;

  const isSingleInlineLine =
    !markdown.includes('\n') &&
    !/^\s*(?:[-•*]|\d+\.)\s+/.test(markdown) &&
    !markdown.startsWith('  ');
  const html = isSingleInlineLine
    ? statusInlineMarkdownToHtml(markdown)
    : statusMarkdownToHtml(markdown);
  return { html, markdown };
}

export const FormattedStatusText: React.FC<{
  text: string;
  compact?: boolean;
  className?: string;
  releaseId?: string;
}> = ({ text, compact = false, className = '', releaseId }) => {
  const handleCopy = (e: React.ClipboardEvent<HTMLDivElement>) => {
    if (typeof window === 'undefined') return;
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) return;
    const payload = serializeFormattedSelectionToClipboard(e.currentTarget, sel);
    if (!payload) return;
    e.preventDefault();
    e.clipboardData.setData('text/html', payload.html);
    e.clipboardData.setData('text/plain', payload.markdown);
  };

  if (compact) {
    return (
      <div
        onCopy={handleCopy}
        className={`text-[11.5px] text-[#0C0C09] dark:text-zinc-200 leading-snug truncate select-text ${className}`}
      >
        {renderInlineFormattedText(text.replace(/\r?\n+/g, ' · ').trim(), 'inline', releaseId)}
      </div>
    );
  }
  const lines = text.split(/\r?\n/);
  return (
    <div
      onCopy={handleCopy}
      className={`text-xs text-[#0C0C09] dark:text-zinc-100 leading-relaxed space-y-0.5 select-text ${className}`}
    >
      {lines.map((line, idx) => {
        const leadingSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
        const indentLevel = Math.floor(leadingSpaces / 2);
        const indentStyle = indentLevel > 0 ? { paddingLeft: `${indentLevel * 14}px` } : undefined;
        const ulMatch = line.match(/^\s*[-•*]\s+(.*)$/);
        if (ulMatch) {
          return (
            <div
              key={idx}
              data-status-line-kind="ul"
              data-status-indent={indentLevel}
              style={indentStyle}
              className="flex items-start gap-1.5 pl-1"
            >
              <span data-status-marker="true" className="text-indigo-500 dark:text-indigo-400 font-bold select-none">•</span>
              <span className="flex-1 break-words">{renderInlineFormattedText(ulMatch[1], `ul-${idx}`, releaseId)}</span>
            </div>
          );
        }
        const olMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
        if (olMatch) {
          return (
            <div
              key={idx}
              data-status-line-kind="ol"
              data-status-indent={indentLevel}
              data-status-ol-num={olMatch[1]}
              style={indentStyle}
              className="flex items-start gap-1.5 pl-1"
            >
              <span data-status-marker="true" className="font-mono text-[11px] font-bold text-indigo-600 dark:text-indigo-400 select-none">
                {`${olMatch[1]}.`}
              </span>
              <span className="flex-1 break-words">{renderInlineFormattedText(olMatch[2], `ol-${idx}`, releaseId)}</span>
            </div>
          );
        }
        const body = line.slice(leadingSpaces);
        return (
          <div
            key={idx}
            data-status-line-kind="p"
            data-status-indent={indentLevel}
            style={indentStyle}
            className="whitespace-pre-wrap break-words min-h-[1em]"
          >
            {body ? renderInlineFormattedText(body, `p-${idx}`, releaseId) : '\u00A0'}
          </div>
        );
      })}
    </div>
  );
};

const ALERT_SHORT_LABELS: Record<ProjectAlertLevel, string> = {
  0: 'Normal',
  1: 'N1',
  2: 'N2',
  3: 'N3',
};

const ALERT_FULL_LABELS: Record<ProjectAlertLevel, string> = {
  0: 'Normal',
  1: 'N1 Baja',
  2: 'N2 Media',
  3: 'N3 Alta',
};

export function formatCommentDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const datePart = d.toLocaleDateString('es-ES', {
      day: '2-digit',
      month: 'short',
      year: d.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });
    const timePart = d.toLocaleTimeString('es-ES', {
      hour: '2-digit',
      minute: '2-digit',
    });
    return `${datePart} · ${timePart}`;
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function formatCommentShortDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' });
  } catch {
    return iso.slice(0, 10);
  }
}

function getAlertChipClasses(level: ProjectAlertLevel, active: boolean): string {
  if (!active) {
    return 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 hover:border-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200';
  }
  if (level === 1) {
    return 'border-amber-400 bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-300';
  }
  if (level === 2) {
    return 'border-orange-400 bg-orange-100 dark:bg-orange-950/60 text-orange-900 dark:text-orange-300';
  }
  if (level === 3) {
    return 'border-rose-500 bg-rose-100 dark:bg-rose-950/60 text-rose-900 dark:text-rose-300';
  }
  return 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300';
}

export interface StatusCommentsSectionProps {
  entityType: 'project' | 'item';
  project?: GanttProject;
  item?: ComputedGanttItem;
  projectItems?: ComputedGanttItem[];
  projectIndex?: number;
  defaultScope?: 'all' | 'own';
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, cascade: boolean) => void;
  compact?: boolean;
  autoFocus?: boolean;
}

export const StatusCommentsSection: React.FC<StatusCommentsSectionProps> = ({
  entityType,
  project,
  item,
  projectItems = [],
  projectIndex,
  onUpdateProject,
  onUpdateItem,
  compact = false,
  autoFocus = false,
}) => {
  const isItem = entityType === 'item' && Boolean(item);
  const currentAlert: ProjectAlertLevel = isItem
    ? ((item?.alertLevel ?? 0) as ProjectAlertLevel)
    : ((project?.alertLevel ?? 0) as ProjectAlertLevel);
  const currentProgress: number = isItem ? item?.progress ?? 0 : 0;
  const entityId = isItem ? item?.id : project?.id;

  const ownComments: StatusComment[] = useMemo(() => {
    const raw = isItem ? item?.statusComments : project?.statusComments;
    return Array.isArray(raw) ? raw : [];
  }, [isItem, item?.statusComments, project?.statusComments]);

  const unifiedNote = useMemo(() => getUnifiedStatusNote(ownComments), [ownComments]);

  const [text, setText] = useState<string>(unifiedNote.text);
  const [draftAlert, setDraftAlert] = useState<ProjectAlertLevel>(currentAlert);
  const [draftProgress, setDraftProgress] = useState<number>(currentProgress);
  const [showColorMenu, setShowColorMenu] = useState<boolean>(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState<boolean>(false);
  const [confirmClear, setConfirmClear] = useState<boolean>(false);
  const [editingSubtaskId, setEditingSubtaskId] = useState<string | null>(null);
  const [subtaskDraftText, setSubtaskDraftText] = useState<string>('');
  const [subtaskShowColorMenu, setSubtaskShowColorMenu] = useState<boolean>(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const subtaskEditorRef = useRef<HTMLDivElement | null>(null);
  const lastLoadedKeyRef = useRef<string>('');
  const isComposingRef = useRef<boolean>(false);
  const decorateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (decorateTimerRef.current) clearTimeout(decorateTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setDraftAlert(currentAlert);
    setDraftProgress(currentProgress);
    setConfirmClear(false);
    setEditingSubtaskId(null);
    setSubtaskDraftText('');
    setSubtaskShowColorMenu(false);
    const loadKey = `${entityId || ''}::${unifiedNote.text}`;
    if (lastLoadedKeyRef.current !== loadKey) {
      lastLoadedKeyRef.current = loadKey;
      setText(unifiedNote.text);
      if (editorRef.current) {
        editorRef.current.innerHTML = unifiedNote.text
          ? statusMarkdownToHtml(unifiedNote.text, { decorateChips: true })
          : '';
      }
    }
  }, [entityId, currentAlert, currentProgress, unifiedNote.text]);

  useEffect(() => {
    if (autoFocus && editorRef.current) {
      editorRef.current.focus();
    }
  }, [autoFocus, entityId]);

  const subtaskNotes = useMemo(() => {
    if (isItem || !project) return [];
    const pPrefix = projectIndex ? `P${projectIndex}` : 'P';
    let taskCounter = 0;
    let milestoneCounter = 0;
    const entries: Array<{
      item: ComputedGanttItem;
      code: string;
      note: { id?: string; text: string; createdAt?: string; updatedAt?: string };
    }> = [];
    for (const it of projectItems) {
      if (it.projectId !== project.id) continue;
      if (it.type === 'milestone') milestoneCounter += 1;
      else taskCounter += 1;
      const fallbackCode = it.type === 'milestone' ? `${pPrefix}-M${milestoneCounter}` : `${pPrefix}-T${taskCounter}`;
      const code = extractTicketCode(it.name) || fallbackCode;
      const note = getUnifiedStatusNote(it.statusComments);
      if (note.text.trim()) {
        entries.push({ item: it, code, note });
      }
    }
    entries.sort(
      (a, b) =>
        new Date(b.note.updatedAt || b.note.createdAt || 0).getTime() -
        new Date(a.note.updatedAt || a.note.createdAt || 0).getTime()
    );
    return entries;
  }, [isItem, project, projectItems, projectIndex]);

  const alertChanged = draftAlert !== currentAlert;
  const progressChanged = isItem && draftProgress !== currentProgress;
  const textChanged = text.trim() !== unifiedNote.text.trim();
  const hasChanges = textChanged || alertChanged || progressChanged;

  const handleSave = (overrideText?: string) => {
    const rawMd =
      overrideText !== undefined
        ? overrideText
        : editorRef.current
        ? serializeRichEditorDomToMarkdown(editorRef.current)
        : text;
    const trimmed = rawMd.trim();
    const isTextDifferent = trimmed !== unifiedNote.text.trim();
    if (!isTextDifferent && !alertChanged && !progressChanged) return;

    if (isItem && item && onUpdateItem) {
      const updated = saveUnifiedStatusNoteForItem(item, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
        nextProgress: progressChanged ? draftProgress : undefined,
      });
      lastLoadedKeyRef.current = `${entityId || ''}::${trimmed}`;
      setText(trimmed);
      onUpdateItem(updated, false);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1400);
      return;
    }

    if (!isItem && project && onUpdateProject) {
      const updated = saveUnifiedStatusNoteForProject(project, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
      });
      lastLoadedKeyRef.current = `${entityId || ''}::${trimmed}`;
      setText(trimmed);
      onUpdateProject(updated);
      setJustSaved(true);
      setTimeout(() => setJustSaved(false), 1400);
    }
  };

  const handleClearNote = () => {
    setConfirmClear(false);
    if (editorRef.current) editorRef.current.innerHTML = '';
    setText('');
    handleSave('');
  };

  const scheduleEditorChipDecoration = (el: HTMLDivElement | null, immediate = false) => {
    if (!el || isComposingRef.current) return;
    if (decorateTimerRef.current) {
      clearTimeout(decorateTimerRef.current);
      decorateTimerRef.current = null;
    }
    if (immediate) {
      decorateEditorElementChipsInPlace(el);
    } else {
      decorateTimerRef.current = setTimeout(() => {
        decorateTimerRef.current = null;
        if (!isComposingRef.current) decorateEditorElementChipsInPlace(el);
      }, 220);
    }
  };

  const handleRichEditorInput = (
    e: React.FormEvent<HTMLDivElement>,
    el: HTMLDivElement | null,
    syncFn: () => void
  ) => {
    const nativeEv = e.nativeEvent as InputEvent | undefined;
    const isBoundary =
      Boolean(nativeEv?.data && /[\s,.;:/]/.test(nativeEv.data)) ||
      nativeEv?.inputType === 'insertParagraph';
    scheduleEditorChipDecoration(el, isBoundary);
    syncFn();
  };

  const handleRichEditorPaste = (
    e: React.ClipboardEvent<HTMLDivElement>,
    el: HTMLDivElement | null,
    syncFn: () => void
  ) => {
    e.preventDefault();
    const htmlData = e.clipboardData?.getData('text/html');
    const plain = e.clipboardData?.getData('text/plain') || '';
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      if (htmlData && htmlData.trim()) {
        document.execCommand('insertHTML', false, sanitizePastedHtml(htmlData));
      } else if (/(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`|\{c:#[0-9a-fA-F]{6}\}|^\s*[-•*]\s+|^\s*\d+\.\s+)/m.test(plain)) {
        document.execCommand(
          'insertHTML',
          false,
          statusMarkdownToHtml(plain, { decorateChips: true })
        );
      } else {
        document.execCommand('insertText', false, plain);
      }
    }
    scheduleEditorChipDecoration(el, true);
    syncFn();
  };

  const syncEditorToMarkdown = () => {
    const el = editorRef.current;
    if (!el) return;
    setText(serializeRichEditorDomToMarkdown(el));
  };

  const applyEditorFormat = (action: StatusFormatAction) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();

    if (action === 'code') {
      const sel = typeof window !== 'undefined' ? window.getSelection() : null;
      if (sel && sel.rangeCount > 0) {
        const range = sel.getRangeAt(0);
        if (el.contains(range.commonAncestorContainer)) {
          const ancestorEl =
            range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const existingCode = ancestorEl?.closest('code');
          if (existingCode && el.contains(existingCode)) {
            const txtNode = document.createTextNode(existingCode.textContent || '');
            existingCode.replaceWith(txtNode);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(txtNode);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } else {
            const codeEl = document.createElement('code');
            codeEl.className =
              'px-1 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10.5px]';
            const selectedText = range.toString() || 'código';
            codeEl.textContent = selectedText;
            range.deleteContents();
            range.insertNode(codeEl);
            const nextRange = document.createRange();
            nextRange.setStartAfter(codeEl);
            nextRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
        }
      }
      syncEditorToMarkdown();
      return;
    }

    const cmdMap: Record<Exclude<StatusFormatAction, 'code'>, string> = {
      bold: 'bold',
      italic: 'italic',
      strike: 'strikeThrough',
      ul: 'insertUnorderedList',
      ol: 'insertOrderedList',
      indent: 'indent',
      outdent: 'outdent',
    };
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand(cmdMap[action], false);
    }
    syncEditorToMarkdown();
  };

  const applyEditorColor = (hex: string | null) => {
    const el = editorRef.current;
    if (!el) return;
    el.focus();
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      if (hex) {
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, hex);
      } else {
        document.execCommand('removeFormat', false);
      }
    }
    setShowColorMenu(false);
    syncEditorToMarkdown();
  };

  const handleCopyFormattedText = async (rawText: string, copyKey: string) => {
    if (!rawText.trim()) return;
    const copied = await copyFormattedStatusText(rawText);
    if (copied) {
      setCopiedId(copyKey);
      setTimeout(() => setCopiedId((prev) => (prev === copyKey ? null : prev)), 1500);
    }
  };

  const syncSubtaskEditorToMarkdown = () => {
    const el = subtaskEditorRef.current;
    if (!el) return;
    setSubtaskDraftText(serializeRichEditorDomToMarkdown(el));
  };

  const handleStartEditSubtask = (targetItem: ComputedGanttItem, initialText: string) => {
    setSubtaskShowColorMenu(false);
    setEditingSubtaskId(targetItem.id);
    setSubtaskDraftText(initialText);
    requestAnimationFrame(() => {
      const el = subtaskEditorRef.current;
      if (!el) return;
      el.innerHTML = initialText ? statusMarkdownToHtml(initialText, { decorateChips: true }) : '';
      el.focus();
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        const range = document.createRange();
        range.selectNodeContents(el);
        range.collapse(false);
        const sel = window.getSelection();
        sel?.removeAllRanges();
        sel?.addRange(range);
      }
    });
  };

  const handleCancelEditSubtask = () => {
    setEditingSubtaskId(null);
    setSubtaskDraftText('');
    setSubtaskShowColorMenu(false);
  };

  const applySubtaskFormat = (action: StatusFormatAction) => {
    const el = subtaskEditorRef.current;
    if (!el) return;
    el.focus();
    if (action === 'code') {
      if (typeof window !== 'undefined' && typeof document !== 'undefined') {
        const sel = window.getSelection();
        if (sel && sel.rangeCount > 0) {
          const range = sel.getRangeAt(0);
          const containerEl =
            range.commonAncestorContainer.nodeType === 1
              ? (range.commonAncestorContainer as HTMLElement)
              : range.commonAncestorContainer.parentElement;
          const existingCode = containerEl?.closest('code');
          if (existingCode && el.contains(existingCode)) {
            const txtNode = document.createTextNode(existingCode.textContent || '');
            existingCode.replaceWith(txtNode);
            const nextRange = document.createRange();
            nextRange.selectNodeContents(txtNode);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          } else {
            const codeEl = document.createElement('code');
            codeEl.className =
              'px-1 py-0.2 rounded bg-zinc-100 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700 font-mono text-[10.5px]';
            codeEl.textContent = range.toString() || 'código';
            range.deleteContents();
            range.insertNode(codeEl);
            const nextRange = document.createRange();
            nextRange.setStartAfter(codeEl);
            nextRange.collapse(true);
            sel.removeAllRanges();
            sel.addRange(nextRange);
          }
        }
      }
      syncSubtaskEditorToMarkdown();
      return;
    }
    const cmdMap: Record<Exclude<StatusFormatAction, 'code'>, string> = {
      bold: 'bold',
      italic: 'italic',
      strike: 'strikeThrough',
      ul: 'insertUnorderedList',
      ol: 'insertOrderedList',
      indent: 'indent',
      outdent: 'outdent',
    };
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand(cmdMap[action], false);
    }
    syncSubtaskEditorToMarkdown();
  };

  const applySubtaskColor = (hex: string | null) => {
    const el = subtaskEditorRef.current;
    if (!el) return;
    el.focus();
    if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
      if (hex) {
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, hex);
      } else {
        document.execCommand('removeFormat', false);
      }
    }
    setSubtaskShowColorMenu(false);
    syncSubtaskEditorToMarkdown();
  };

  const handleSaveSubtaskNote = (targetItem: ComputedGanttItem, overrideText?: string) => {
    if (!onUpdateItem) return;
    const rawMd =
      overrideText !== undefined
        ? overrideText
        : subtaskEditorRef.current
        ? serializeRichEditorDomToMarkdown(subtaskEditorRef.current)
        : subtaskDraftText;
    onUpdateItem(saveUnifiedStatusNoteForItem(targetItem, { text: rawMd.trim() }), false);
    handleCancelEditSubtask();
  };

  const tryToggleBulletFromAsteriskSpace = (
    editorEl: HTMLDivElement | null,
    applyFormat: (action: StatusFormatAction) => void
  ): boolean => {
    if (!editorEl || typeof window === 'undefined' || typeof document === 'undefined') return false;
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0 || !sel.isCollapsed) return false;
    const range = sel.getRangeAt(0);
    if (!editorEl.contains(range.startContainer)) return false;

    let blockEl: HTMLElement = editorEl;
    let cur: Node | null = range.startContainer;
    while (cur && cur !== editorEl) {
      if (cur.nodeType === 1) {
        const tag = (cur as HTMLElement).tagName.toLowerCase();
        if (tag === 'li' || tag === 'div' || tag === 'p') {
          blockEl = cur as HTMLElement;
          break;
        }
      }
      cur = cur.parentNode;
    }

    const prefixRange = document.createRange();
    prefixRange.selectNodeContents(blockEl);
    prefixRange.setEnd(range.startContainer, range.startOffset);
    const prefixText = prefixRange.toString().replace(/\u00A0/g, ' ');
    if (prefixText !== '*' && prefixText !== '-') return false;

    prefixRange.deleteContents();
    applyFormat('ul');
    return true;
  };

  const handleRichEditorKeyDown = (
    e: React.KeyboardEvent<HTMLDivElement>,
    opts: {
      editorEl: HTMLDivElement | null;
      applyFormat: (action: StatusFormatAction) => void;
      onSave: () => void;
      onCancel?: () => void;
    }
  ) => {
    const mod = e.metaKey || e.ctrlKey;
    const isMinusKey =
      e.key === '-' ||
      e.key === '_' ||
      e.key === '\u001f' ||
      e.code === 'Minus' ||
      e.code === 'NumpadSubtract' ||
      e.code === 'Slash' ||
      e.keyCode === 189 ||
      e.keyCode === 173;
    const isPeriodKey =
      e.key === '.' || e.code === 'Period' || e.code === 'NumpadDecimal' || e.keyCode === 190;

    if (mod && e.key === 'Enter') {
      e.preventDefault();
      opts.onSave();
    } else if (e.key === 'Escape' && opts.onCancel) {
      e.preventDefault();
      opts.onCancel();
    } else if (mod && !e.altKey && e.key.toLowerCase() === 'b') {
      e.preventDefault();
      opts.applyFormat('bold');
    } else if (mod && !e.altKey && e.key.toLowerCase() === 'i') {
      e.preventDefault();
      opts.applyFormat('italic');
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && isMinusKey) {
      e.preventDefault();
      e.stopPropagation();
      opts.applyFormat('strike');
    } else if (e.ctrlKey && !e.metaKey && !e.altKey && isPeriodKey) {
      e.preventDefault();
      e.stopPropagation();
      opts.applyFormat('ul');
    } else if (e.key === 'Tab') {
      e.preventDefault();
      opts.applyFormat(e.shiftKey ? 'outdent' : 'indent');
    } else if (e.key === ' ' && !mod && !e.altKey) {
      if (tryToggleBulletFromAsteriskSpace(opts.editorEl, opts.applyFormat)) {
        e.preventDefault();
      }
    }
  };

  const primaryCopyKey = unifiedNote.id || 'note';

  return (
    <div
      data-testid={`status-comments-section-${entityType}-${entityId || 'none'}`}
      className="flex flex-col gap-2.5"
    >
      {/* Single Unified Editable Seguimiento Note */}
      <div className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#FCFCFA] dark:bg-zinc-900/60 p-2.5 space-y-2">
        {/* Header: Last edited timestamp + Copy formatted + Clear */}
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[#E2E2DC]/80 dark:border-zinc-800">
          <span
            data-testid="status-note-last-edited"
            className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate"
          >
            {unifiedNote.updatedAt
              ? `Última edición: ${formatCommentDateTime(unifiedNote.updatedAt)}`
              : 'Sin nota de seguimiento'}
          </span>
          <div className="flex items-center gap-1 shrink-0">
            {text.trim().length > 0 && (
              <button
                type="button"
                data-testid={
                  unifiedNote.id ? `status-comment-copy-${unifiedNote.id}` : 'status-comment-copy-note'
                }
                onClick={() => void handleCopyFormattedText(text, primaryCopyKey)}
                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] text-[10px] text-[#6B6B66] dark:text-zinc-400 hover:text-indigo-600 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                title="Copiar nota con formato"
                aria-label="Copiar nota con formato"
              >
                {copiedId === primaryCopyKey ? (
                  <Check className="w-3 h-3 text-emerald-600" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
              </button>
            )}
            {unifiedNote.text.trim().length > 0 &&
              (confirmClear ? (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    data-testid="status-note-confirm-clear-btn"
                    onClick={handleClearNote}
                    className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                  >
                    Vaciar
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmClear(false)}
                    className="px-1.5 py-0.5 rounded text-[10px] text-[#6B6B66] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  data-testid="status-note-clear-btn"
                  onClick={() => setConfirmClear(true)}
                  className="p-0.5 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                  title="Vaciar nota de seguimiento"
                  aria-label="Vaciar nota de seguimiento"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              ))}
          </div>
        </div>

        {/* Basic Text Formatting Toolbar */}
        <div
          data-testid="status-comment-format-toolbar"
          className="flex items-center gap-0.5 flex-wrap pb-1 border-b border-[#E2E2DC]/80 dark:border-zinc-800"
        >
          {(
            [
              { action: 'bold', icon: Bold, title: 'Negrita (⌘/Ctrl + B)' },
              { action: 'italic', icon: Italic, title: 'Cursiva (⌘/Ctrl + I)' },
              { action: 'strike', icon: Strikethrough, title: 'Tachado (Ctrl + -)' },
              { action: 'code', icon: Code, title: 'Código en línea' },
              { action: 'ul', icon: List, title: 'Lista con viñetas (Ctrl + . o * + Espacio)' },
              { action: 'ol', icon: ListOrdered, title: 'Lista numerada' },
              { action: 'indent', icon: IndentIncrease, title: 'Aumentar sangría (Tab)' },
              { action: 'outdent', icon: IndentDecrease, title: 'Reducir sangría (Shift + Tab)' },
            ] as const
          ).map(({ action, icon: Icon, title }) => (
            <button
              key={action}
              type="button"
              data-testid={`status-format-${action}-btn`}
              title={title}
              aria-label={title}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyEditorFormat(action)}
              className="p-1 rounded-[3px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
            >
              <Icon className="w-3.5 h-3.5" />
            </button>
          ))}

          <div className="relative">
            <button
              type="button"
              data-testid="status-format-color-btn"
              title="Color de texto"
              aria-label="Color de texto"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setShowColorMenu((prev) => !prev)}
              className={`p-1 rounded-[3px] transition cursor-pointer ${
                showColorMenu
                  ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-300'
                  : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              <Palette className="w-3.5 h-3.5" />
            </button>
            {showColorMenu && (
              <div
                data-testid="status-format-color-menu"
                onMouseDown={(e) => e.preventDefault()}
                className="absolute left-0 top-full mt-1 z-30 p-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg flex items-center gap-1"
              >
                {STATUS_TEXT_COLORS.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    data-testid={`status-format-color-swatch-${c.id}`}
                    title={c.label}
                    aria-label={`Color ${c.label}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => applyEditorColor(c.hex)}
                    className={`w-4 h-4 rounded-full ${c.swatch} border border-black/15 dark:border-white/20 hover:scale-110 transition cursor-pointer`}
                  />
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="relative">
          {text.length === 0 && (
            <div className="pointer-events-none absolute left-2.5 top-1.5 text-xs text-[#9A9A94] select-none">
              Escribe o edita la nota de seguimiento... (⌘/Ctrl + Enter para guardar)
            </div>
          )}
          <div
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            aria-label="Nota de seguimiento"
            data-testid="status-comment-input"
            contentEditable={true}
            suppressContentEditableWarning={true}
            {...(typeof window === 'undefined'
              ? {
                  dangerouslySetInnerHTML: {
                    __html: unifiedNote.text
                      ? statusMarkdownToHtml(unifiedNote.text, { decorateChips: true })
                      : '',
                  },
                }
              : {})}
            onCompositionStart={() => {
              isComposingRef.current = true;
            }}
            onCompositionEnd={() => {
              isComposingRef.current = false;
              scheduleEditorChipDecoration(editorRef.current, true);
              syncEditorToMarkdown();
            }}
            onInput={(e) => handleRichEditorInput(e, editorRef.current, syncEditorToMarkdown)}
            onBlur={() => {
              scheduleEditorChipDecoration(editorRef.current, true);
              if (textChanged) handleSave();
            }}
            onPaste={(e) => handleRichEditorPaste(e, editorRef.current, syncEditorToMarkdown)}
            onKeyDown={(e) =>
              handleRichEditorKeyDown(e, {
                editorEl: editorRef.current,
                applyFormat: applyEditorFormat,
                onSave: () => handleSave(),
              })
            }
            className={`w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 overflow-y-auto break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:pl-4 [&_blockquote]:m-0 [&_code]:px-1 [&_code]:rounded [&_code]:bg-zinc-100 dark:[&_code]:bg-zinc-800 [&_code]:border [&_code]:border-zinc-200 dark:[&_code]:border-zinc-700 [&_code]:font-mono [&_code]:text-[10.5px] [&_s]:line-through [&_del]:line-through ${
              compact ? 'min-h-[84px] max-h-[220px]' : 'min-h-[120px] max-h-[320px]'
            }`}
          />
        </div>

        {/* Optional Alert Level selector */}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
            Alerta
          </span>
          <div className="flex items-center gap-1 flex-wrap">
            {([0, 1, 2, 3] as ProjectAlertLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                data-testid={`status-comment-alert-chip-${lvl}`}
                onClick={() => setDraftAlert(lvl)}
                className={`px-2 py-0.5 rounded-[3px] border text-[10px] font-mono font-bold transition cursor-pointer ${getAlertChipClasses(
                  lvl,
                  draftAlert === lvl
                )}`}
              >
                {ALERT_SHORT_LABELS[lvl]}
              </button>
            ))}
          </div>
        </div>

        {/* Optional Progress selector (items only) */}
        {isItem && (
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <span className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400">
              Progreso
            </span>
            <div className="flex items-center gap-1 flex-wrap">
              {[0, 25, 50, 75, 100].map((p) => (
                <button
                  key={p}
                  type="button"
                  data-testid={`status-comment-progress-chip-${p}`}
                  onClick={() => setDraftProgress(p)}
                  className={`px-1.5 py-0.5 rounded-[3px] border text-[10px] font-mono font-bold transition cursor-pointer ${
                    draftProgress === p
                      ? 'border-indigo-500 bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300'
                      : 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 hover:border-zinc-400'
                  }`}
                >
                  {`${p}%`}
                </button>
              ))}
              <input
                type="number"
                data-testid="status-comment-progress-input"
                min={0}
                max={100}
                step={5}
                value={draftProgress}
                onChange={(e) =>
                  setDraftProgress(Math.min(100, Math.max(0, Number(e.target.value) || 0)))
                }
                className="w-12 px-1.5 py-0.5 rounded-[3px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 font-mono text-[10px] text-[#0C0C09] dark:text-zinc-100"
              />
            </div>
          </div>
        )}

        {/* Atomic delta preview */}
        {(alertChanged || progressChanged) && (
          <div
            data-testid="status-comment-delta-preview"
            className="flex items-center gap-1.5 flex-wrap px-2 py-1 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 text-[10px] text-indigo-800 dark:text-indigo-300"
          >
            <Zap className="w-3 h-3 shrink-0" />
            <span>Al guardar se actualizará:</span>
            {alertChanged && (
              <span className="font-mono font-bold">
                {`Alerta ${ALERT_SHORT_LABELS[currentAlert]} → ${ALERT_SHORT_LABELS[draftAlert]}`}
              </span>
            )}
            {progressChanged && (
              <span className="font-mono font-bold">
                {`Progreso ${currentProgress}% → ${draftProgress}%`}
              </span>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5">
          <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
            {justSaved ? 'Guardado ✓' : 'Auto-guardado al salir · ⌘/Ctrl + Enter'}
          </span>
          <button
            type="button"
            data-testid="status-comment-publish-btn"
            disabled={!hasChanges}
            onClick={() => handleSave()}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#0C0C09] dark:bg-indigo-600 text-white text-[11px] font-semibold hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            {justSaved ? <Check className="w-3 h-3" /> : <Save className="w-3 h-3" />}
            <span>{justSaved ? 'Guardado' : 'Guardar'}</span>
          </button>
        </div>
      </div>

      {/* Subtask Seguimiento notes rollup when viewing a project (1 unified editable note per subtask) */}
      {subtaskNotes.length > 0 && (
        <div className="space-y-1.5">
          <div className="text-[10px] font-mono uppercase font-bold text-[#6B6B66] dark:text-zinc-400 px-0.5">
            {`Seguimiento de subtareas (${subtaskNotes.length})`}
          </div>
          <div data-testid="status-comments-list" className="space-y-1.5">
            {subtaskNotes.map(({ item: subItem, code, note }) => {
              const isEditingSub = editingSubtaskId === subItem.id;
              const copyKey = note.id || subItem.id;
              return (
                <div
                  key={subItem.id}
                  data-testid={`status-comment-card-${subItem.id}`}
                  className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="inline-flex items-center px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[9.5px] font-mono font-bold text-indigo-700 dark:text-indigo-300 truncate">
                        {`↳ ${code} · ${subItem.name}`}
                      </span>
                      {note.updatedAt && (
                        <span className="font-mono text-[9.5px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
                          {formatCommentDateTime(note.updatedAt)}
                        </span>
                      )}
                    </div>
                    {!isEditingSub && (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {onUpdateItem && (
                          <button
                            type="button"
                            data-testid={`status-subtask-edit-${subItem.id}`}
                            onClick={() => handleStartEditSubtask(subItem, note.text)}
                            className="p-0.5 rounded text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                            title="Editar seguimiento de tarea"
                            aria-label="Editar seguimiento de tarea"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          data-testid={`status-comment-copy-${copyKey}`}
                          onClick={() => void handleCopyFormattedText(note.text, copyKey)}
                          className="p-0.5 rounded text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                          title="Copiar seguimiento con formato"
                          aria-label="Copiar seguimiento con formato"
                        >
                          {copiedId === copyKey ? (
                            <Check className="w-3 h-3 text-emerald-600" />
                          ) : (
                            <Copy className="w-3 h-3" />
                          )}
                        </button>
                      </div>
                    )}
                  </div>

                  {isEditingSub ? (
                    <div className="space-y-1.5 pt-0.5">
                      <div className="flex items-center gap-0.5 flex-wrap">
                        {(
                          [
                            { action: 'bold' as const, icon: Bold, label: 'Negrita (⌘/Ctrl+B)' },
                            { action: 'italic' as const, icon: Italic, label: 'Cursiva (⌘/Ctrl+I)' },
                            { action: 'strike' as const, icon: Strikethrough, label: 'Tachado (Ctrl+-)' },
                            { action: 'code' as const, icon: Code, label: 'Código' },
                            { action: 'ul' as const, icon: List, label: 'Lista con viñetas (Ctrl+. o * )' },
                            { action: 'ol' as const, icon: ListOrdered, label: 'Lista numerada' },
                            { action: 'indent' as const, icon: IndentIncrease, label: 'Aumentar sangría (Tab)' },
                            { action: 'outdent' as const, icon: IndentDecrease, label: 'Reducir sangría (Shift+Tab)' },
                          ]
                        ).map(({ action, icon: Icon, label }) => (
                          <button
                            key={action}
                            type="button"
                            title={label}
                            aria-label={label}
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => applySubtaskFormat(action)}
                            className="p-1 rounded-[3px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer"
                          >
                            <Icon className="w-3 h-3" />
                          </button>
                        ))}
                        <div className="relative">
                          <button
                            type="button"
                            title="Color de texto"
                            aria-label="Color de texto"
                            onMouseDown={(e) => e.preventDefault()}
                            onClick={() => setSubtaskShowColorMenu((prev) => !prev)}
                            className="p-1 rounded-[3px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer"
                          >
                            <Palette className="w-3 h-3" />
                          </button>
                          {subtaskShowColorMenu && (
                            <div className="absolute left-0 top-full mt-1 z-30 flex items-center gap-1 p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
                              {STATUS_TEXT_COLORS.map((col) => (
                                <button
                                  key={col.id}
                                  type="button"
                                  title={col.label}
                                  aria-label={`Color ${col.label}`}
                                  onMouseDown={(e) => e.preventDefault()}
                                  onClick={() => applySubtaskColor(col.hex)}
                                  className={`w-4 h-4 rounded-full ${col.swatch} border border-black/15 dark:border-white/20 hover:scale-110 transition cursor-pointer`}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      <div
                        ref={subtaskEditorRef}
                        role="textbox"
                        aria-multiline="true"
                        aria-label={`Editar seguimiento de ${subItem.name}`}
                        data-testid={`status-subtask-edit-input-${subItem.id}`}
                        contentEditable={true}
                        suppressContentEditableWarning={true}
                        onCompositionStart={() => {
                          isComposingRef.current = true;
                        }}
                        onCompositionEnd={() => {
                          isComposingRef.current = false;
                          scheduleEditorChipDecoration(subtaskEditorRef.current, true);
                          syncSubtaskEditorToMarkdown();
                        }}
                        onInput={(e) =>
                          handleRichEditorInput(e, subtaskEditorRef.current, syncSubtaskEditorToMarkdown)
                        }
                        onBlur={() => {
                          scheduleEditorChipDecoration(subtaskEditorRef.current, true);
                        }}
                        onPaste={(e) =>
                          handleRichEditorPaste(e, subtaskEditorRef.current, syncSubtaskEditorToMarkdown)
                        }
                        onKeyDown={(e) =>
                          handleRichEditorKeyDown(e, {
                            editorEl: subtaskEditorRef.current,
                            applyFormat: applySubtaskFormat,
                            onSave: () => handleSaveSubtaskNote(subItem),
                            onCancel: handleCancelEditSubtask,
                          })
                        }
                        className="w-full min-h-[56px] max-h-[200px] px-2.5 py-1.5 rounded-[4px] border border-indigo-400 dark:border-indigo-600 bg-white dark:bg-zinc-950 text-xs text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/40 overflow-y-auto break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:pl-4 [&_blockquote]:m-0 [&_code]:px-1 [&_code]:rounded [&_code]:bg-zinc-100 dark:[&_code]:bg-zinc-800 [&_code]:border [&_code]:border-zinc-200 dark:[&_code]:border-zinc-700 [&_code]:font-mono [&_code]:text-[10.5px] [&_s]:line-through [&_del]:line-through"
                      />

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                          ⌘/Ctrl + Enter guardar · Esc cancelar
                        </span>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={handleCancelEditSubtask}
                            className="px-2 py-0.5 rounded-[3px] text-[10.5px] text-[#6B6B66] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                          >
                            Cancelar
                          </button>
                          <button
                            type="button"
                            data-testid={`status-subtask-save-${subItem.id}`}
                            onClick={() => handleSaveSubtaskNote(subItem)}
                            className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[3px] bg-indigo-600 text-white text-[10.5px] font-semibold hover:bg-indigo-500 transition cursor-pointer"
                          >
                            <Check className="w-3 h-3" />
                            <span>Guardar</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      onDoubleClick={() => {
                        if (onUpdateItem) handleStartEditSubtask(subItem, note.text);
                      }}
                      title={onUpdateItem ? 'Doble clic para editar seguimiento de esta tarea' : undefined}
                    >
                      <FormattedStatusText text={note.text} releaseId={subItem.releaseId || project?.releaseId} />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export interface StatusCommentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'release' | 'project' | 'item';
  code?: string;
  release?: Release;
  project?: GanttProject;
  item?: ComputedGanttItem;
  projectItems?: ComputedGanttItem[];
  projectIndex?: number;
  projectProgress?: number;
  defaultScope?: 'all' | 'own';
  onUpdateRelease?: (release: Release) => void;
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, cascade: boolean) => void;
  linkedNoteBridge?: LinkedNoteBridge;
}

export const StatusCommentsDrawer: React.FC<StatusCommentsDrawerProps> = ({
  isOpen,
  onClose,
  entityType,
  code,
  release,
  project,
  item,
  projectItems = [],
  projectIndex,
  projectProgress,
  defaultScope = 'own',
  onUpdateRelease,
  onUpdateProject,
  onUpdateItem,
  linkedNoteBridge,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const isRelease = entityType === 'release' && Boolean(release);
  const isItem = entityType === 'item' && Boolean(item);
  const title = isRelease ? release?.name || '' : isItem ? item?.name || '' : project?.name || '';
  const levelLabel = isRelease
    ? 'RELEASE'
    : isItem
    ? item?.type === 'milestone'
      ? 'HITO'
      : 'TAREA'
    : 'PROYECTO';
  const alertLevel = (
    isRelease ? 0 : isItem ? item?.alertLevel ?? 0 : project?.alertLevel ?? 0
  ) as ProjectAlertLevel;
  const progress = isRelease ? undefined : isItem ? item?.progress ?? 0 : projectProgress ?? 0;

  return (
    <div
      data-testid="status-comments-drawer-overlay"
      className="fixed inset-0 z-50 flex justify-end bg-black/25 backdrop-blur-[1px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        data-testid="status-comments-drawer"
        className={`w-full ${
          linkedNoteBridge ? 'max-w-xl' : 'max-w-md'
        } h-full bg-white dark:bg-zinc-950 border-l border-[#E2E2DC] dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden`}
      >
        <div className="px-4 py-3 bg-[#F4F4F1] dark:bg-zinc-900 border-b border-[#E2E2DC] dark:border-zinc-800 flex items-start justify-between gap-3 shrink-0">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[10px] font-bold">
                <MessageSquare className="w-3 h-3" />
                <span>Seguimiento</span>
              </span>
              <span className="px-1.5 py-0.5 rounded-[3px] bg-[#E4E4DE] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 font-mono text-[10px] font-bold">
                {levelLabel}
              </span>
              {code && (
                <span className="font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400">
                  {`#${code}`}
                </span>
              )}
              {!isRelease && (
                <span
                  className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold ${getAlertChipClasses(
                    alertLevel,
                    alertLevel > 0
                  )}`}
                >
                  {ALERT_FULL_LABELS[alertLevel]}
                </span>
              )}
              {progress !== undefined && (
                <span className="font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400">
                  {`${progress}%`}
                </span>
              )}
            </div>
            <h2 className="mt-1.5 text-sm font-bold text-[#0C0C09] dark:text-zinc-100 leading-snug break-words">
              {title}
            </h2>
          </div>
          <button
            type="button"
            data-testid="status-comments-drawer-close"
            onClick={onClose}
            className="p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] hover:text-[#0C0C09] dark:hover:text-zinc-100 cursor-pointer shrink-0"
            title="Cerrar (Esc)"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {linkedNoteBridge && isRelease && release ? (
            <LinkedNoteSeguimientoEditor
              entityType="release"
              entityId={release.id}
              entityTitle={release.name}
              entityCode={release.code}
              entityIcon="🚀"
              linkedNoteId={release.linkedNoteId}
              bridge={linkedNoteBridge}
              onAttachLinkedNoteId={(noteId) => {
                if (onUpdateRelease && release.linkedNoteId !== noteId) {
                  onUpdateRelease({ ...release, linkedNoteId: noteId });
                }
              }}
              compact={true}
            />
          ) : linkedNoteBridge && isItem && item ? (
            <LinkedNoteSeguimientoEditor
              entityType="task"
              entityId={item.id}
              entityTitle={item.name}
              entityCode={code || extractTicketCode(item.name)}
              entityIcon={item.type === 'milestone' ? '◆' : '✅'}
              linkedNoteId={item.linkedNoteId}
              legacyInitialHtml={
                item.statusComments?.length ? statusCommentsToNoteHtml(item.statusComments) : undefined
              }
              bridge={linkedNoteBridge}
              onAttachLinkedNoteId={(noteId) => {
                if (onUpdateItem) {
                  onUpdateItem({ ...item, linkedNoteId: noteId, statusComments: undefined }, false);
                }
              }}
              compact={true}
            />
          ) : linkedNoteBridge && project ? (
            <LinkedNoteSeguimientoEditor
              entityType="project"
              entityId={project.id}
              entityTitle={project.name}
              entityCode={code || extractTicketCode(project.name)}
              entityIcon="📁"
              linkedNoteId={project.linkedNoteId}
              legacyInitialHtml={
                project.statusComments?.length
                  ? statusCommentsToNoteHtml(project.statusComments)
                  : undefined
              }
              bridge={linkedNoteBridge}
              onAttachLinkedNoteId={(noteId) => {
                if (onUpdateProject) {
                  onUpdateProject({ ...project, linkedNoteId: noteId, statusComments: undefined });
                }
              }}
              compact={true}
            />
          ) : !isRelease ? (
            <StatusCommentsSection
              entityType={entityType === 'item' ? 'item' : 'project'}
              project={project}
              item={item}
              projectItems={projectItems}
              projectIndex={projectIndex}
              defaultScope={defaultScope}
              onUpdateProject={onUpdateProject}
              onUpdateItem={onUpdateItem}
              autoFocus
            />
          ) : null}
        </div>
      </aside>
    </div>
  );
};

export interface EntityCommentsDrawerTarget {
  entityType: 'release' | 'project' | 'item';
  id: string;
  code?: string;
  defaultScope?: 'own' | 'all';
}

interface EntityCommentsDrawerProps {
  target: EntityCommentsDrawerTarget | null;
  releases?: Release[];
  projects: GanttProject[];
  items: ComputedGanttItem[];
  defaultProjectScope?: 'own' | 'all';
  onClose: () => void;
  onUpdateRelease?: (release: Release) => void;
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, autoCascade: boolean) => void;
  linkedNoteBridge?: LinkedNoteBridge;
}

/**
 * Shared EntityCommentsDrawer wrapper that resolves release/project/item target + progress
 * identically for both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export const EntityCommentsDrawer: React.FC<EntityCommentsDrawerProps> = ({
  target,
  releases = [],
  projects,
  items,
  defaultProjectScope = 'all',
  onClose,
  onUpdateRelease,
  onUpdateProject,
  onUpdateItem,
  linkedNoteBridge,
}) => {
  if (!target) return null;

  if (target.entityType === 'release') {
    const targetRel = releases.find((r) => r.id === target.id);
    if (!targetRel) return null;
    return (
      <StatusCommentsDrawer
        isOpen={true}
        onClose={onClose}
        entityType="release"
        code={target.code || targetRel.code}
        release={targetRel}
        onUpdateRelease={onUpdateRelease}
        linkedNoteBridge={linkedNoteBridge}
      />
    );
  }

  if (target.entityType === 'project') {
    const targetProj = projects.find((p) => p.id === target.id);
    if (!targetProj) return null;
    const projItems = items.filter((it) => it.projectId === targetProj.id);
    const avgProg =
      projItems.length > 0
        ? Math.round(projItems.reduce((acc, it) => acc + (it.progress || 0), 0) / projItems.length)
        : 0;
    return (
      <StatusCommentsDrawer
        isOpen={true}
        onClose={onClose}
        entityType="project"
        code={target.code}
        project={targetProj}
        projectItems={projItems}
        projectIndex={targetProj.projectIndex}
        projectProgress={avgProg}
        defaultScope={target.defaultScope || defaultProjectScope}
        onUpdateProject={onUpdateProject}
        onUpdateItem={onUpdateItem}
        linkedNoteBridge={linkedNoteBridge}
      />
    );
  }

  const targetItem = items.find((it) => it.id === target.id);
  if (!targetItem) return null;
  return (
    <StatusCommentsDrawer
      isOpen={true}
      onClose={onClose}
      entityType="item"
      code={target.code}
      item={targetItem}
      onUpdateItem={onUpdateItem}
      linkedNoteBridge={linkedNoteBridge}
    />
  );
};
