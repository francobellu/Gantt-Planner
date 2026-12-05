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
  Send,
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
  StatusComment,
} from '../types/gantt';
import {
  addStatusCommentToItem,
  addStatusCommentToProject,
  collectProjectRollupComments,
  deleteStatusCommentFromEntity,
  ProjectRollupComment,
  updateStatusCommentInEntity,
} from '../utils/ganttEngine';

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
    if (tag === 'strong' || tag === 'b') inner = `**${inner}**`;
    else if (tag === 'em' || tag === 'i') inner = `*${inner}*`;
    else if (tag === 'del' || tag === 's' || tag === 'strike') inner = `~~${inner}~~`;
    else if (tag === 'code') inner = `\`${inner}\``;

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

function statusInlineMarkdownToHtml(line: string): string {
  const tokenRe = /(\{c:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/c\}|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
  let out = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      out += escapeHtml(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    if (token.startsWith('{c:') && token.endsWith('{/c}')) {
      const closeBrace = token.indexOf('}');
      const hex = token.slice(3, closeBrace);
      const inner = token.slice(closeBrace + 1, -4);
      out += `<span data-status-color="${escapeHtml(hex)}" style="color:${escapeHtml(hex)}">${statusInlineMarkdownToHtml(inner)}</span>`;
    } else if (token.startsWith('**') && token.endsWith('**')) {
      out += `<strong>${statusInlineMarkdownToHtml(token.slice(2, -2))}</strong>`;
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      out += `<del>${statusInlineMarkdownToHtml(token.slice(2, -2))}</del>`;
    } else if (token.startsWith('`') && token.endsWith('`')) {
      out += `<code>${escapeHtml(token.slice(1, -1))}</code>`;
    } else if (token.startsWith('*') && token.endsWith('*')) {
      out += `<em>${statusInlineMarkdownToHtml(token.slice(1, -1))}</em>`;
    } else {
      out += escapeHtml(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    out += escapeHtml(line.slice(lastIdx));
  }
  return out;
}

/**
 * Converts our Markdown subset into clean semantic HTML for formatted clipboard copy/paste.
 */
export function statusMarkdownToHtml(markdown: string): string {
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
        itemsHtml.push(`<li>${statusInlineMarkdownToHtml(m[2])}</li>`);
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
        itemsHtml.push(`<li>${statusInlineMarkdownToHtml(m[2])}</li>`);
        i++;
      }
      const olHtml = `<ol>${itemsHtml.join('')}</ol>`;
      parts.push(indent > 0 ? `${'<blockquote>'.repeat(indent)}${olHtml}${'</blockquote>'.repeat(indent)}` : olHtml);
      continue;
    }
    const indentMatch = line.match(/^(\s*)(.*)$/);
    const indent = Math.floor((indentMatch?.[1].length ?? 0) / 2);
    const body = indentMatch?.[2] ?? line;
    const pHtml = `<div>${body ? statusInlineMarkdownToHtml(body) : '<br>'}</div>`;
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

function renderInlineFormattedText(line: string, keyPrefix: string): React.ReactNode[] {
  const tokenRe = /(\{c:#[0-9a-fA-F]{6}\}[\s\S]*?\{\/c\}|\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`)/g;
  const nodes: React.ReactNode[] = [];
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;
  while ((match = tokenRe.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(line.slice(lastIdx, match.index));
    }
    const token = match[0];
    const key = `${keyPrefix}-${tokenIdx++}`;
    if (token.startsWith('{c:') && token.endsWith('{/c}')) {
      const closeBrace = token.indexOf('}');
      const hex = token.slice(3, closeBrace);
      const inner = token.slice(closeBrace + 1, -4);
      nodes.push(
        <span key={key} data-status-color={hex} style={{ color: hex }}>
          {renderInlineFormattedText(inner, `${key}-c`)}
        </span>
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={key} className="font-semibold text-[#0C0C09] dark:text-white">
          {renderInlineFormattedText(token.slice(2, -2), `${key}-b`)}
        </strong>
      );
    } else if (token.startsWith('~~') && token.endsWith('~~')) {
      nodes.push(
        <del key={key} className="line-through opacity-75">
          {renderInlineFormattedText(token.slice(2, -2), `${key}-s`)}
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
          {renderInlineFormattedText(token.slice(1, -1), `${key}-i`)}
        </em>
      );
    } else {
      nodes.push(token);
    }
    lastIdx = match.index + token.length;
  }
  if (lastIdx < line.length) {
    nodes.push(line.slice(lastIdx));
  }
  return nodes.length > 0 ? nodes : [line];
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
}> = ({ text, compact = false, className = '' }) => {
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
        {renderInlineFormattedText(text.replace(/\r?\n+/g, ' · ').trim(), 'inline')}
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
              <span className="flex-1 break-words">{renderInlineFormattedText(ulMatch[1], `ul-${idx}`)}</span>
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
              <span className="flex-1 break-words">{renderInlineFormattedText(olMatch[2], `ol-${idx}`)}</span>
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
            {body ? renderInlineFormattedText(body, `p-${idx}`) : '\u00A0'}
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
  defaultScope = 'own',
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

  const [text, setText] = useState('');
  const [draftAlert, setDraftAlert] = useState<ProjectAlertLevel>(currentAlert);
  const [draftProgress, setDraftProgress] = useState<number>(currentProgress);
  const [scope, setScope] = useState<'all' | 'own'>(defaultScope);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [showColorMenu, setShowColorMenu] = useState<boolean>(false);
  const [copiedCommentId, setCopiedCommentId] = useState<string | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editDraftText, setEditDraftText] = useState<string>('');
  const [editShowColorMenu, setEditShowColorMenu] = useState<boolean>(false);
  const editorRef = useRef<HTMLDivElement | null>(null);
  const editEditorRef = useRef<HTMLDivElement | null>(null);

  const entityId = isItem ? item?.id : project?.id;

  useEffect(() => {
    setDraftAlert(currentAlert);
    setDraftProgress(currentProgress);
    setConfirmDeleteId(null);
    setEditingCommentId(null);
    setEditDraftText('');
    setEditShowColorMenu(false);
    setText('');
    if (editorRef.current) {
      editorRef.current.innerHTML = '';
    }
  }, [entityId, currentAlert, currentProgress]);

  useEffect(() => {
    setScope(defaultScope);
  }, [entityId, defaultScope]);

  useEffect(() => {
    if (autoFocus && editorRef.current) {
      editorRef.current.focus();
    }
  }, [autoFocus, entityId]);

  const ownComments: StatusComment[] = useMemo(() => {
    const raw = isItem ? item?.statusComments : project?.statusComments;
    return Array.isArray(raw) ? raw : [];
  }, [isItem, item?.statusComments, project?.statusComments]);

  const rollupComments: ProjectRollupComment[] = useMemo(() => {
    if (isItem || !project) return [];
    return collectProjectRollupComments(project, projectItems, projectIndex);
  }, [isItem, project, projectItems, projectIndex]);

  const hasSubtaskComments = !isItem && rollupComments.length > ownComments.length;

  const displayedComments: ProjectRollupComment[] = useMemo(() => {
    if (!isItem && hasSubtaskComments && scope === 'all') {
      return rollupComments;
    }
    return ownComments.map((c) => ({
      ...c,
      ownerType: isItem ? 'item' : 'project',
      ownerId: entityId || '',
    }));
  }, [isItem, hasSubtaskComments, scope, rollupComments, ownComments, entityId]);

  const alertChanged = draftAlert !== currentAlert;
  const progressChanged = isItem && draftProgress !== currentProgress;
  const canPublish = text.trim().length > 0;

  const handlePublish = () => {
    const trimmed = text.trim();
    if (!trimmed) return;

    if (isItem && item && onUpdateItem) {
      const updated = addStatusCommentToItem(item, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
        nextProgress: progressChanged ? draftProgress : undefined,
      });
      onUpdateItem(updated, false);
      setText('');
      if (editorRef.current) editorRef.current.innerHTML = '';
      return;
    }

    if (!isItem && project && onUpdateProject) {
      const updated = addStatusCommentToProject(project, {
        text: trimmed,
        nextAlertLevel: alertChanged ? draftAlert : undefined,
      });
      onUpdateProject(updated);
      setText('');
      if (editorRef.current) editorRef.current.innerHTML = '';
    }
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

  const handleCopyFormattedComment = async (comment: ProjectRollupComment) => {
    const copied = await copyFormattedStatusText(comment.text);
    if (copied) {
      setCopiedCommentId(comment.id);
      setTimeout(() => setCopiedCommentId((prev) => (prev === comment.id ? null : prev)), 1500);
    }
  };

  const handleDelete = (comment: ProjectRollupComment) => {
    if (comment.ownerType === 'project' && project && onUpdateProject) {
      onUpdateProject(deleteStatusCommentFromEntity(project, comment.id));
    } else if (comment.ownerType === 'item' && onUpdateItem) {
      const targetItem =
        isItem && item && item.id === comment.ownerId
          ? item
          : projectItems.find((it) => it.id === comment.ownerId);
      if (targetItem) {
        onUpdateItem(deleteStatusCommentFromEntity(targetItem, comment.id), false);
      }
    }
    if (editingCommentId === comment.id) {
      setEditingCommentId(null);
      setEditDraftText('');
      setEditShowColorMenu(false);
    }
    setConfirmDeleteId(null);
  };

  const syncEditEditorToMarkdown = () => {
    const el = editEditorRef.current;
    if (!el) return;
    const md = serializeRichEditorDomToMarkdown(el);
    setEditDraftText(md);
  };

  const handleStartEdit = (comment: ProjectRollupComment) => {
    setConfirmDeleteId(null);
    setEditShowColorMenu(false);
    setEditingCommentId(comment.id);
    setEditDraftText(comment.text);
    requestAnimationFrame(() => {
      const el = editEditorRef.current;
      if (!el) return;
      el.innerHTML = statusMarkdownToHtml(comment.text);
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

  const handleCancelEdit = () => {
    setEditingCommentId(null);
    setEditDraftText('');
    setEditShowColorMenu(false);
  };

  const applyEditFormat = (action: StatusFormatAction) => {
    const el = editEditorRef.current;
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
      syncEditEditorToMarkdown();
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
      document.execCommand(cmdMap[action], false);
    }
    syncEditEditorToMarkdown();
  };

  const applyEditColor = (hex: string | null) => {
    const el = editEditorRef.current;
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
    setEditShowColorMenu(false);
    syncEditEditorToMarkdown();
  };

  const handleSaveEdit = (comment: ProjectRollupComment) => {
    const rawMd = editEditorRef.current
      ? serializeRichEditorDomToMarkdown(editEditorRef.current)
      : editDraftText;
    const trimmed = rawMd.trim();
    if (!trimmed) return;
    if (comment.ownerType === 'project' && project && onUpdateProject) {
      onUpdateProject(updateStatusCommentInEntity(project, comment.id, trimmed));
    } else if (comment.ownerType === 'item' && onUpdateItem) {
      const targetItem =
        isItem && item && item.id === comment.ownerId
          ? item
          : projectItems.find((it) => it.id === comment.ownerId);
      if (targetItem) {
        onUpdateItem(updateStatusCommentInEntity(targetItem, comment.id, trimmed), false);
      }
    }
    handleCancelEdit();
  };

  return (
    <div
      data-testid={`status-comments-section-${entityType}-${entityId || 'none'}`}
      className="flex flex-col gap-2.5"
    >
      {/* Scope switch when project has subtask comments */}
      {hasSubtaskComments && (
        <div
          data-testid="status-comments-scope-tabs"
          className="flex items-center gap-1 p-1 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-800/80 border border-[#E2E2DC] dark:border-zinc-700"
        >
          <button
            type="button"
            data-testid="status-comments-scope-all"
            onClick={() => setScope('all')}
            className={`flex-1 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              scope === 'all'
                ? 'bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-200 dark:border-indigo-800'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            {`Todo (${rollupComments.length})`}
          </button>
          <button
            type="button"
            data-testid="status-comments-scope-own"
            onClick={() => setScope('own')}
            className={`flex-1 px-2 py-1 rounded-[3px] text-[11px] font-semibold transition cursor-pointer ${
              scope === 'own'
                ? 'bg-white dark:bg-zinc-900 text-indigo-700 dark:text-indigo-300 shadow-xs border border-indigo-200 dark:border-indigo-800'
                : 'text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200'
            }`}
          >
            {`Solo proyecto (${ownComments.length})`}
          </button>
        </div>
      )}

      {/* Composer */}
      <div className="rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#FCFCFA] dark:bg-zinc-900/60 p-2.5 space-y-2">
        {/* Basic Text Formatting Toolbar */}
        <div
          data-testid="status-comment-format-toolbar"
          className="flex items-center gap-0.5 flex-wrap pb-1 border-b border-[#E2E2DC]/80 dark:border-zinc-800"
        >
          {(
            [
              { action: 'bold', icon: Bold, title: 'Negrita (⌘/Ctrl + B)' },
              { action: 'italic', icon: Italic, title: 'Cursiva (⌘/Ctrl + I)' },
              { action: 'strike', icon: Strikethrough, title: 'Tachado' },
              { action: 'code', icon: Code, title: 'Código en línea' },
              { action: 'ul', icon: List, title: 'Lista con viñetas' },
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
              Escribe una actualización de seguimiento... (⌘/Ctrl + Enter)
            </div>
          )}
          <div
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            aria-label="Actualización de seguimiento"
            data-testid="status-comment-input"
            contentEditable={true}
            suppressContentEditableWarning={true}
            onInput={syncEditorToMarkdown}
            onPaste={(e) => {
              e.preventDefault();
              const htmlData = e.clipboardData?.getData('text/html');
              const plain = e.clipboardData?.getData('text/plain') || '';
              if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
                if (htmlData && htmlData.trim()) {
                  const cleanHtml = sanitizePastedHtml(htmlData);
                  document.execCommand('insertHTML', false, cleanHtml);
                } else if (/(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`|\{c:#[0-9a-fA-F]{6}\}|^\s*[-•*]\s+|^\s*\d+\.\s+)/m.test(plain)) {
                  document.execCommand('insertHTML', false, statusMarkdownToHtml(plain));
                } else {
                  document.execCommand('insertText', false, plain);
                }
              }
              syncEditorToMarkdown();
            }}
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handlePublish();
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                e.preventDefault();
                applyEditorFormat('bold');
              } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                e.preventDefault();
                applyEditorFormat('italic');
              } else if (e.key === 'Tab') {
                e.preventDefault();
                applyEditorFormat(e.shiftKey ? 'outdent' : 'indent');
              }
            }}
            className={`w-full px-2.5 py-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500 focus:ring-1 focus:ring-indigo-500/30 overflow-y-auto break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:pl-4 [&_blockquote]:m-0 [&_code]:px-1 [&_code]:rounded [&_code]:bg-zinc-100 dark:[&_code]:bg-zinc-800 [&_code]:border [&_code]:border-zinc-200 dark:[&_code]:border-zinc-700 [&_code]:font-mono [&_code]:text-[10.5px] [&_s]:line-through [&_del]:line-through ${
              compact ? 'min-h-[44px] max-h-[140px]' : 'min-h-[64px] max-h-[200px]'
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
            <span>Al publicar se actualizará:</span>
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
            ⌘/Ctrl + Enter
          </span>
          <button
            type="button"
            data-testid="status-comment-publish-btn"
            disabled={!canPublish}
            onClick={handlePublish}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[4px] bg-[#0C0C09] dark:bg-indigo-600 text-white text-[11px] font-semibold hover:bg-zinc-800 dark:hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
          >
            <Send className="w-3 h-3" />
            <span>Publicar</span>
          </button>
        </div>
      </div>

      {/* Chronological Timeline */}
      {displayedComments.length === 0 ? (
        <div
          data-testid="status-comments-empty"
          className="text-center py-5 px-3 rounded-[4px] border border-dashed border-[#E2E2DC] dark:border-zinc-700 text-[11px] text-[#6B6B66] dark:text-zinc-400"
        >
          Sin comentarios de seguimiento todavía.
        </div>
      ) : (
        <div data-testid="status-comments-list" className="space-y-2">
          {displayedComments.map((c, idx) => {
            const isConfirming = confirmDeleteId === c.id;
            const isEditing = editingCommentId === c.id;
            const canEditThis =
              (c.ownerType === 'project' && Boolean(project && onUpdateProject)) ||
              (c.ownerType === 'item' && Boolean(onUpdateItem));
            return (
              <div
                key={`${c.ownerId}-${c.id}`}
                data-testid={`status-comment-card-${c.id}`}
                className={`rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900 p-2.5 space-y-1.5 ${
                  idx === 0 ? 'border-l-2 border-l-indigo-500' : ''
                }`}
              >
                {c.sourceCode && (
                  <div
                    data-testid={`status-comment-origin-${c.id}`}
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-[10px] font-mono font-bold text-indigo-700 dark:text-indigo-300 max-w-full"
                  >
                    <span className="truncate">
                      {`↳ ${c.sourceCode}${c.sourceName ? ` · ${c.sourceName}` : ''}`}
                    </span>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] text-[#6B6B66] dark:text-zinc-400">
                    {formatCommentDateTime(c.createdAt)}
                    {idx === 0 ? ' · Último' : ''}
                    {c.updatedAt ? ' · editado' : ''}
                  </span>
                  {isConfirming ? (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-testid={`status-comment-confirm-delete-${c.id}`}
                        onClick={() => handleDelete(c)}
                        className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-600 text-white hover:bg-rose-700 cursor-pointer"
                      >
                        Eliminar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="px-1.5 py-0.5 rounded text-[10px] text-[#6B6B66] hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : !isEditing ? (
                    <div className="flex items-center gap-1">
                      {canEditThis && (
                        <button
                          type="button"
                          data-testid={`status-comment-edit-${c.id}`}
                          onClick={() => handleStartEdit(c)}
                          className="p-0.5 rounded text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                          title="Editar comentario"
                          aria-label="Editar comentario"
                        >
                          <Pencil className="w-3 h-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        data-testid={`status-comment-copy-${c.id}`}
                        onClick={() => void handleCopyFormattedComment(c)}
                        className="p-0.5 rounded text-zinc-400 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition cursor-pointer"
                        title="Copiar comentario con formato"
                        aria-label="Copiar comentario con formato"
                      >
                        {copiedCommentId === c.id ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                      <button
                        type="button"
                        data-testid={`status-comment-delete-${c.id}`}
                        onClick={() => setConfirmDeleteId(c.id)}
                        className="p-0.5 rounded text-zinc-400 hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition cursor-pointer"
                        title="Eliminar comentario"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  ) : null}
                </div>

                {isEditing ? (
                  <div className="space-y-1.5 pt-0.5">
                    <div className="flex items-center gap-0.5 flex-wrap">
                      {(
                        [
                          { action: 'bold' as const, icon: Bold, label: 'Negrita (⌘/Ctrl+B)' },
                          { action: 'italic' as const, icon: Italic, label: 'Cursiva (⌘/Ctrl+I)' },
                          { action: 'strike' as const, icon: Strikethrough, label: 'Tachado' },
                          { action: 'code' as const, icon: Code, label: 'Código' },
                          { action: 'ul' as const, icon: List, label: 'Lista con viñetas' },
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
                          onClick={() => applyEditFormat(action)}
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
                          onClick={() => setEditShowColorMenu((prev) => !prev)}
                          className="p-1 rounded-[3px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-100 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 transition cursor-pointer"
                        >
                          <Palette className="w-3 h-3" />
                        </button>
                        {editShowColorMenu && (
                          <div className="absolute left-0 top-full mt-1 z-30 flex items-center gap-1 p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-lg">
                            {STATUS_TEXT_COLORS.map((col) => (
                              <button
                                key={col.id}
                                type="button"
                                title={col.label}
                                aria-label={`Color ${col.label}`}
                                onMouseDown={(e) => e.preventDefault()}
                                onClick={() => applyEditColor(col.hex)}
                                className={`w-4 h-4 rounded-full ${col.swatch} border border-black/15 dark:border-white/20 hover:scale-110 transition cursor-pointer`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      ref={editEditorRef}
                      role="textbox"
                      aria-multiline="true"
                      aria-label="Editar comentario de seguimiento"
                      data-testid={`status-comment-edit-input-${c.id}`}
                      contentEditable={true}
                      suppressContentEditableWarning={true}
                      onInput={syncEditEditorToMarkdown}
                      onPaste={(e) => {
                        e.preventDefault();
                        const htmlData = e.clipboardData?.getData('text/html');
                        const plain = e.clipboardData?.getData('text/plain') || '';
                        if (typeof document !== 'undefined' && typeof document.execCommand === 'function') {
                          if (htmlData && htmlData.trim()) {
                            const cleanHtml = sanitizePastedHtml(htmlData);
                            document.execCommand('insertHTML', false, cleanHtml);
                          } else if (/(\*\*[^*\n]+?\*\*|\*[^*\n]+?\*|~~[^~\n]+?~~|`[^`\n]+?`|\{c:#[0-9a-fA-F]{6}\}|^\s*[-•*]\s+|^\s*\d+\.\s+)/m.test(plain)) {
                            document.execCommand('insertHTML', false, statusMarkdownToHtml(plain));
                          } else {
                            document.execCommand('insertText', false, plain);
                          }
                        }
                        syncEditEditorToMarkdown();
                      }}
                      onKeyDown={(e) => {
                        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                          e.preventDefault();
                          handleSaveEdit(c);
                        } else if (e.key === 'Escape') {
                          e.preventDefault();
                          handleCancelEdit();
                        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'b') {
                          e.preventDefault();
                          applyEditFormat('bold');
                        } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'i') {
                          e.preventDefault();
                          applyEditFormat('italic');
                        } else if (e.key === 'Tab') {
                          e.preventDefault();
                          applyEditFormat(e.shiftKey ? 'outdent' : 'indent');
                        }
                      }}
                      className="w-full min-h-[52px] max-h-[200px] px-2.5 py-1.5 rounded-[4px] border border-indigo-400 dark:border-indigo-600 bg-white dark:bg-zinc-950 text-xs text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:ring-1 focus:ring-indigo-500/40 overflow-y-auto break-words [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_blockquote]:pl-4 [&_blockquote]:m-0 [&_code]:px-1 [&_code]:rounded [&_code]:bg-zinc-100 dark:[&_code]:bg-zinc-800 [&_code]:border [&_code]:border-zinc-200 dark:[&_code]:border-zinc-700 [&_code]:font-mono [&_code]:text-[10.5px] [&_s]:line-through [&_del]:line-through"
                    />

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                        ⌘/Ctrl + Enter guardar · Esc cancelar
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid={`status-comment-cancel-edit-${c.id}`}
                          onClick={handleCancelEdit}
                          className="px-2 py-0.5 rounded-[3px] text-[10.5px] text-[#6B6B66] dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          data-testid={`status-comment-save-edit-${c.id}`}
                          disabled={editDraftText.trim().length === 0}
                          onClick={() => handleSaveEdit(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-[3px] bg-indigo-600 text-white text-[10.5px] font-semibold hover:bg-indigo-500 disabled:opacity-40 disabled:cursor-not-allowed transition cursor-pointer"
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
                      if (canEditThis) handleStartEdit(c);
                    }}
                    title={canEditThis ? 'Doble clic para editar' : undefined}
                  >
                    <FormattedStatusText text={c.text} />
                  </div>
                )}

                {(c.alertLevelAfter !== undefined || c.progressAfter !== undefined) && (
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {c.alertLevelAfter !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-orange-50 dark:bg-orange-950/40 border border-orange-200 dark:border-orange-800 text-orange-800 dark:text-orange-300 font-mono text-[10px] font-bold">
                        {`Alerta ${ALERT_SHORT_LABELS[(c.alertLevelBefore ?? 0) as ProjectAlertLevel]} → ${ALERT_SHORT_LABELS[c.alertLevelAfter]}`}
                      </span>
                    )}
                    {c.progressAfter !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-[3px] bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 font-mono text-[10px] font-bold">
                        {`Progreso ${c.progressBefore ?? 0}% → ${c.progressAfter}%`}
                      </span>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

export interface StatusCommentsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  entityType: 'project' | 'item';
  code?: string;
  project?: GanttProject;
  item?: ComputedGanttItem;
  projectItems?: ComputedGanttItem[];
  projectIndex?: number;
  projectProgress?: number;
  defaultScope?: 'all' | 'own';
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, cascade: boolean) => void;
}

export const StatusCommentsDrawer: React.FC<StatusCommentsDrawerProps> = ({
  isOpen,
  onClose,
  entityType,
  code,
  project,
  item,
  projectItems = [],
  projectIndex,
  projectProgress,
  defaultScope = 'own',
  onUpdateProject,
  onUpdateItem,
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
  const isItem = entityType === 'item' && Boolean(item);
  const title = isItem ? item?.name || '' : project?.name || '';
  const levelLabel = isItem
    ? item?.type === 'milestone'
      ? 'HITO'
      : 'TAREA'
    : 'PROYECTO';
  const alertLevel = (isItem ? item?.alertLevel ?? 0 : project?.alertLevel ?? 0) as ProjectAlertLevel;
  const progress = isItem ? item?.progress ?? 0 : projectProgress ?? 0;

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
        className="w-full max-w-md h-full bg-white dark:bg-zinc-950 border-l border-[#E2E2DC] dark:border-zinc-800 shadow-2xl flex flex-col overflow-hidden"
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
              <span
                className={`px-1.5 py-0.5 rounded-[3px] border font-mono text-[10px] font-bold ${getAlertChipClasses(
                  alertLevel,
                  alertLevel > 0
                )}`}
              >
                {ALERT_FULL_LABELS[alertLevel]}
              </span>
              <span className="font-mono text-[10px] font-bold text-[#6B6B66] dark:text-zinc-400">
                {`${progress}%`}
              </span>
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
          <StatusCommentsSection
            entityType={entityType}
            project={project}
            item={item}
            projectItems={projectItems}
            projectIndex={projectIndex}
            defaultScope={defaultScope}
            onUpdateProject={onUpdateProject}
            onUpdateItem={onUpdateItem}
            autoFocus
          />
        </div>
      </aside>
    </div>
  );
};

export interface EntityCommentsDrawerTarget {
  entityType: 'project' | 'item';
  id: string;
  code?: string;
  defaultScope?: 'own' | 'all';
}

interface EntityCommentsDrawerProps {
  target: EntityCommentsDrawerTarget | null;
  projects: GanttProject[];
  items: ComputedGanttItem[];
  defaultProjectScope?: 'own' | 'all';
  onClose: () => void;
  onUpdateProject?: (project: GanttProject) => void;
  onUpdateItem?: (item: GanttItem, autoCascade: boolean) => void;
}

/**
 * Shared EntityCommentsDrawer wrapper that resolves project/item target + progress
 * identically for both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export const EntityCommentsDrawer: React.FC<EntityCommentsDrawerProps> = ({
  target,
  projects,
  items,
  defaultProjectScope = 'all',
  onClose,
  onUpdateProject,
  onUpdateItem,
}) => {
  if (!target) return null;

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
    />
  );
};
