import type { ComputedGanttItem, GanttProject, Release } from '../types/gantt';
import { extractTicketCode } from './ganttEngine';
import type {
  FreeNote,
  FreeNoteMentionCandidate,
  FreeNoteTemplate,
} from '../types/notes';

export const DEFAULT_NOTE_FOLDERS = ['General', 'Comités', 'Releases', 'Decisiones', 'Seguimiento'];

export const FREE_NOTE_EMOJI_OPTIONS = ['📝', '📋', '🚀', '📊', '🧭', '💡', '⚠️', '✅', '📌', '🛠️', '🗓️', '📣'];

export const FREE_NOTE_TEMPLATES: FreeNoteTemplate[] = [
  {
    id: 'acta-reunion',
    name: 'Acta de reunión',
    description: 'Agenda, acuerdos destacados, tabla de acciones y seguimiento.',
    icon: '📋',
    folder: 'Comités',
    tags: ['comite', 'acta'],
    title: 'Acta de comité de seguimiento',
    contentHtml: `<h2>Objetivo de la sesión</h2><p>Revisión de avances, bloqueos y próximos hitos del plan.</p><div data-type="callout" data-tone="info" data-emoji="💡"><p><strong>Acuerdos clave:</strong> Resume aquí las decisiones tomadas durante la reunión.</p></div><h2>Acciones y responsables</h2><table><thead><tr><th>Acción</th><th>Responsable</th><th>Fecha objetivo</th></tr></thead><tbody><tr><td><p>Confirmar alcance QG4</p></td><td><p>Producto / QA</p></td><td><p>Esta semana</p></td></tr><tr><td><p>Validar dependencias críticas</p></td><td><p>Tech Lead</p></td><td><p>Viernes</p></td></tr></tbody></table><h2>Siguientes pasos</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Compartir resumen en Teams / OneNote</p></li><li data-type="taskItem" data-checked="false"><p>Actualizar estado en el campo Seguimiento del Gantt</p></li></ul>`,
  },
  {
    id: 'checklist-release',
    name: 'Checklist de Release',
    description: 'Control previo a salida, ventana de despliegue y validación post-release.',
    icon: '🚀',
    folder: 'Releases',
    tags: ['release', 'cutover'],
    title: 'Checklist de salida a producción',
    contentHtml: `<h2>Alcance de la Release</h2><p>Usa <code>@</code> para enlazar la release, proyectos o tareas implicadas.</p><div data-type="callout" data-tone="warning" data-emoji="⚠️"><p><strong>Ventana crítica:</strong> Verificar freeze de código y aprobaciones QA antes de iniciar cutover.</p></div><h2>Pre-requisitos</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Cierre de pruebas de regresión (iOS / Android)</p></li><li data-type="taskItem" data-checked="false"><p>Revisión de QG4 / QG5 en verde</p></li><li data-type="taskItem" data-checked="false"><p>Plan de rollback validado con operaciones</p></li></ul><h2>Ventana de despliegue</h2><table><thead><tr><th>Fase</th><th>Horario</th><th>Estado</th></tr></thead><tbody><tr><td><p>Preparación entorno Prepro</p></td><td><p>08:30 - 09:30</p></td><td><p>Pendiente</p></td></tr><tr><td><p>Subida y smoke test 1L</p></td><td><p>10:00 - 11:30</p></td><td><p>Pendiente</p></td></tr></tbody></table>`,
  },
  {
    id: 'resumen-semanal',
    name: 'Resumen semanal',
    description: 'Borrador ejecutivo para copiar a Teams, correo o Seguimiento.',
    icon: '📊',
    folder: 'Seguimiento',
    tags: ['semanal', 'reporte'],
    title: 'Resumen semanal de avance',
    contentHtml: `<h2>Logros de la semana</h2><ul><li><p>Completado el hito principal según fecha comprometida.</p></li><li><p>Cerrados los blockers reportados en QA.</p></li></ul><h2>En curso</h2><p>Detalla aquí los frentes activos y enlázalos con <code>@</code> si quieres navegar rápido luego.</p><div data-type="callout" data-tone="warning" data-emoji="🚧"><p><strong>Riesgos y bloqueos:</strong> Dependencias externas pendientes de confirmación.</p></div><h2>Prioridades próxima semana</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="false"><p>Cerrar validación UAT</p></li><li data-type="taskItem" data-checked="false"><p>Revisar holguras en ruta crítica</p></li></ul>`,
  },
  {
    id: 'registro-decisiones',
    name: 'Registro de decisiones',
    description: 'Contexto, comparativa de opciones e impacto en el cronograma.',
    icon: '🧭',
    folder: 'Decisiones',
    tags: ['decisiones', 'arquitectura'],
    title: 'Registro de decisión (ADR / Alcance)',
    contentHtml: `<h2>Contexto</h2><p>Describe el problema o cambio de alcance que requiere una decisión formal.</p><h2>Comparativa de opciones</h2><table><thead><tr><th>Opción</th><th>Ventajas</th><th>Riesgo / Impacto</th></tr></thead><tbody><tr><td><p>Opción A (Recomendada)</p></td><td><p>Menor impacto en fechas</p></td><td><p>Bajo</p></td></tr><tr><td><p>Opción B</p></td><td><p>Mayor flexibilidad técnica</p></td><td><p>Requiere +5d de QA</p></td></tr></tbody></table><div data-type="callout" data-tone="success" data-emoji="✅"><p><strong>Decisión final:</strong> Indicar opción aprobada, fecha y participantes.</p></div>`,
  },
];

export function createDefaultWelcomeNote(nowIso = new Date().toISOString()): FreeNote {
  return {
    id: 'note-welcome-1',
    title: 'Guía rápida de Notas Libres',
    icon: '📝',
    folder: 'General',
    tags: ['guia', 'atajos'],
    pinned: true,
    createdAt: nowIso,
    updatedAt: nowIso,
    contentHtml: `<h2>Tu espacio de texto libre integrado con el Gantt</h2><p>Usa esta vista para actas de reunión, checklists de release, borradores de seguimiento o decisiones transversales entre proyectos.</p><div data-type="callout" data-tone="info" data-emoji="💡"><p><strong>Atajos rápidos:</strong> Escribe <code>/</code> para insertar bloques (tablas, desplegables, callouts, checklists), <code>@</code> para mencionar elementos del Gantt, o usa <code>+</code> / <code>⋮⋮</code> junto a cualquier bloque o ítem de lista para añadir y reordenar.</p></div><details open=""><summary>¿Cómo usar las listas desplegables (Toggle Lists)?</summary><div data-type="detailsContent"><p>Pulsa el triángulo izquierdo para expandir o contraer detalles largos sin ensuciar la vista.</p><ul><li><p>Créalas rápido escribiendo <code>&gt;&gt; </code> o desde el menú <code>/</code>.</p></li><li><p>Cada viñeta o checkbox individual se puede arrastrar desde su propio <code>⋮⋮</code>.</p></li></ul></div></details><h2>Checklist de funciones incluidas</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Formato completo: <strong>negrita</strong>, <em>cursiva</em>, <u>subrayado</u>, <s>tachado</s>, colores y resaltado</p></li><li data-type="taskItem" data-checked="true"><p>Listas desplegables (Toggle) colapsables y reordenación individual de ítems de lista</p></li><li data-type="taskItem" data-checked="true"><p>Historial robusto <code>Cmd/Ctrl + Z</code> (Deshacer) y <code>Cmd/Ctrl + Shift + Z</code> (Rehacer)</p></li><li data-type="taskItem" data-checked="true"><p>Tablas editables y copia compatible con <strong>Microsoft Teams</strong> y <strong>OneNote</strong> + exportación <code>.md</code></p></li></ul><table><thead><tr><th>Atajo Markdown / Teclado</th><th>Resultado</th></tr></thead><tbody><tr><td><p><code># </code> · <code>## </code> · <code>### </code></p></td><td><p>Títulos H1, H2, H3</p></td></tr><tr><td><p><code>* </code> · <code>1. </code> · <code>[ ] </code></p></td><td><p>Lista, numerada o checklist interactivo</p></td></tr><tr><td><p><code>&gt;&gt; </code> · <code>&gt; </code> · <code>---</code></p></td><td><p>Desplegable (Toggle), cita o separador</p></td></tr><tr><td><p><code>/</code> · <code>@</code></p></td><td><p>Menú de bloques y menciones clicables al Gantt</p></td></tr></tbody></table>`,
  };
}

export function sanitizeFreeNote(raw: unknown): FreeNote | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : null;
  if (!id) return null;

  const nowIso = new Date().toISOString();
  const title = typeof obj.title === 'string' ? obj.title.slice(0, 240) : 'Nota sin título';
  const icon =
    typeof obj.icon === 'string'
      ? obj.icon.trim()
        ? obj.icon.trim().slice(0, 8)
        : ''
      : '📝';
  const parentId =
    typeof obj.parentId === 'string' && obj.parentId.trim() && obj.parentId.trim() !== id
      ? obj.parentId.trim()
      : null;
  const contentHtml =
    typeof obj.contentHtml === 'string'
      ? obj.contentHtml
      : typeof obj.content === 'string'
      ? obj.content
      : '<p></p>';
  const folder =
    typeof obj.folder === 'string' && obj.folder.trim()
      ? obj.folder.trim().slice(0, 48)
      : 'General';
  const tags = Array.isArray(obj.tags)
    ? Array.from(
        new Set(
          obj.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => t.trim())
            .filter(Boolean)
        )
      ).slice(0, 12)
    : [];

  return {
    id,
    title,
    icon,
    ...(parentId ? { parentId } : {}),
    contentHtml,
    folder,
    tags,
    pinned: Boolean(obj.pinned),
    createdAt:
      typeof obj.createdAt === 'string' && !Number.isNaN(Date.parse(obj.createdAt))
        ? obj.createdAt
        : nowIso,
    updatedAt:
      typeof obj.updatedAt === 'string' && !Number.isNaN(Date.parse(obj.updatedAt))
        ? obj.updatedAt
        : nowIso,
  };
}

export function wouldCreateNoteCycle(
  notes: readonly Pick<FreeNote, 'id' | 'parentId'>[],
  noteId: string,
  nextParentId: string | null | undefined
): boolean {
  if (!nextParentId) return false;
  if (nextParentId === noteId) return true;
  const parentMap = new Map<string, string | null | undefined>();
  for (const n of notes) {
    parentMap.set(n.id, n.parentId);
  }
  const visited = new Set<string>([noteId]);
  let cursor: string | null | undefined = nextParentId;
  while (cursor) {
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    cursor = parentMap.get(cursor);
  }
  return false;
}

export function sanitizeFreeNotesList(raw: unknown): FreeNote[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: FreeNote[] = [];
  for (const item of raw) {
    const clean = sanitizeFreeNote(item);
    if (clean && !seen.has(clean.id)) {
      seen.add(clean.id);
      out.push(clean);
    }
  }
  // Drop dangling or circular parentId links so every note stays reachable in the sidebar tree
  const validIds = new Set(out.map((n) => n.id));
  for (const note of out) {
    if (note.parentId && !validIds.has(note.parentId)) {
      delete note.parentId;
    }
  }
  for (const note of out) {
    if (note.parentId && wouldCreateNoteCycle(out, note.id, note.parentId)) {
      delete note.parentId;
    }
  }
  return out;
}

export function sortFreeNotes(notes: FreeNote[]): FreeNote[] {
  return [...notes].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    const tA = Date.parse(a.updatedAt) || 0;
    const tB = Date.parse(b.updatedAt) || 0;
    if (tB !== tA) return tB - tA;
    return a.title.localeCompare(b.title);
  });
}

export function mergeImportedFreeNotes(
  existingNotes: FreeNote[],
  importedRaw: unknown
): { notes: FreeNote[]; addedCount: number; updatedCount: number } {
  const incoming = sanitizeFreeNotesList(importedRaw);
  if (incoming.length === 0) {
    return { notes: existingNotes, addedCount: 0, updatedCount: 0 };
  }

  const byId = new Map<string, FreeNote>();
  for (const n of existingNotes) {
    byId.set(n.id, n);
  }

  let addedCount = 0;
  let updatedCount = 0;

  for (const imp of incoming) {
    const current = byId.get(imp.id);
    if (!current) {
      byId.set(imp.id, imp);
      addedCount += 1;
    } else {
      const impTime = Date.parse(imp.updatedAt) || 0;
      const curTime = Date.parse(current.updatedAt) || 0;
      if (
        impTime >= curTime &&
        (imp.contentHtml !== current.contentHtml ||
          imp.title !== current.title ||
          imp.folder !== current.folder ||
          (imp.parentId ?? null) !== (current.parentId ?? null) ||
          Boolean(imp.pinned) !== Boolean(current.pinned))
      ) {
        byId.set(imp.id, imp);
        updatedCount += 1;
      }
    }
  }

  return {
    notes: sortFreeNotes(Array.from(byId.values())),
    addedCount,
    updatedCount,
  };
}

export function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    });
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface HtmlAstNode {
  kind: 'text' | 'element';
  tag: string;
  attrs: Record<string, string>;
  text: string;
  children: HtmlAstNode[];
}

const VOID_HTML_TAGS = new Set([
  'area',
  'base',
  'br',
  'col',
  'embed',
  'hr',
  'img',
  'input',
  'link',
  'meta',
  'param',
  'source',
  'track',
  'wbr',
]);

function parseHtmlAttrs(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([a-zA-Z0-9_:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g;
  let match: RegExpExecArray | null;
  while ((match = attrRegex.exec(rawAttrs)) !== null) {
    const key = match[1].toLowerCase();
    const val = match[2] ?? match[3] ?? match[4] ?? '';
    attrs[key] = decodeHtmlEntities(val);
  }
  return attrs;
}

export function parseHtmlToAst(html: string): HtmlAstNode {
  const root: HtmlAstNode = { kind: 'element', tag: 'root', attrs: {}, text: '', children: [] };
  const stack: HtmlAstNode[] = [root];
  const tokenRegex = /<!--[\s\S]*?-->|<\/?[a-zA-Z][a-zA-Z0-9:-]*(?:\s+(?:[^"'<>]|"[^"]*"|'[^']*')*)?\s*\/?>|[^<]+|</g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(html)) !== null) {
    const token = match[0];
    if (token.startsWith('<!--')) continue;

    if (token.startsWith('</')) {
      const closeTag = token.slice(2, -1).trim().toLowerCase();
      for (let i = stack.length - 1; i >= 1; i -= 1) {
        if (stack[i].tag === closeTag) {
          stack.length = i;
          break;
        }
      }
      continue;
    }

    if (token.startsWith('<') && token.endsWith('>') && token.length > 2) {
      const selfClosing = token.endsWith('/>');
      const inner = token.slice(1, selfClosing ? -2 : -1).trim();
      const spaceIdx = inner.search(/\s/);
      const tag = (spaceIdx === -1 ? inner : inner.slice(0, spaceIdx)).toLowerCase();
      const rawAttrs = spaceIdx === -1 ? '' : inner.slice(spaceIdx + 1);
      const el: HtmlAstNode = {
        kind: 'element',
        tag,
        attrs: parseHtmlAttrs(rawAttrs),
        text: '',
        children: [],
      };
      stack[stack.length - 1].children.push(el);
      if (!selfClosing && !VOID_HTML_TAGS.has(tag)) {
        stack.push(el);
      }
      continue;
    }

    const decoded = decodeHtmlEntities(token);
    if (decoded) {
      stack[stack.length - 1].children.push({
        kind: 'text',
        tag: '',
        attrs: {},
        text: decoded,
        children: [],
      });
    }
  }

  return root;
}

function collectNodeText(node: HtmlAstNode, skipCheckLabels = true): string {
  if (node.kind === 'text') return node.text;
  if (skipCheckLabels && (node.tag === 'label' || node.tag === 'input')) {
    return '';
  }
  if (node.tag === 'br') return '\n';
  if (node.tag === 'span' && node.attrs['data-type'] === 'gantt-mention') {
    const code = (node.attrs['data-code'] || '').trim();
    const label = (node.attrs['data-label'] || '').trim() || node.children.map((c) => collectNodeText(c)).join('');
    return code ? `@${code} ${label}` : `@${label}`;
  }
  const inner = node.children.map((c) => collectNodeText(c, skipCheckLabels)).join('');
  if (
    node.tag === 'p' ||
    node.tag === 'h1' ||
    node.tag === 'h2' ||
    node.tag === 'h3' ||
    node.tag === 'li' ||
    node.tag === 'tr' ||
    node.tag === 'div' ||
    node.tag === 'details' ||
    node.tag === 'summary' ||
    node.tag === 'blockquote' ||
    node.tag === 'pre'
  ) {
    return inner + '\n';
  }
  if (node.tag === 'td' || node.tag === 'th') {
    return inner.trim() + ' ';
  }
  return inner;
}

export function extractPlainTextFromNoteHtml(html: string): string {
  if (!html) return '';
  const ast = parseHtmlToAst(html);
  return collectNodeText(ast)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function countWordsAndChars(html: string): { words: number; chars: number } {
  const plain = extractPlainTextFromNoteHtml(html);
  if (!plain) return { words: 0, chars: 0 };
  const words = plain
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean).length;
  return { words, chars: plain.length };
}

export function filterFreeNotes(
  notes: FreeNote[],
  query: string,
  folder: string
): FreeNote[] {
  const normalizedFolder = folder.trim();
  const q = query.trim().toLowerCase();

  const filtered = notes.filter((note) => {
    if (normalizedFolder && normalizedFolder !== 'all' && note.folder !== normalizedFolder) {
      return false;
    }
    if (!q) return true;
    const inTitle = note.title.toLowerCase().includes(q);
    const inFolder = note.folder.toLowerCase().includes(q);
    const inTags = note.tags.some((t) => `#${t}`.toLowerCase().includes(q));
    if (inTitle || inFolder || inTags) return true;
    const plain = extractPlainTextFromNoteHtml(note.contentHtml).toLowerCase();
    return plain.includes(q);
  });

  return sortFreeNotes(filtered);
}

export interface FreeNoteTreeNode {
  note: FreeNote;
  children: FreeNoteTreeNode[];
  depth: number;
}

export function buildFreeNoteTree(visibleNotes: readonly FreeNote[]): FreeNoteTreeNode[] {
  const nodeMap = new Map<string, FreeNoteTreeNode>();
  for (const note of visibleNotes) {
    nodeMap.set(note.id, { note, children: [], depth: 0 });
  }

  const roots: FreeNoteTreeNode[] = [];
  for (const note of visibleNotes) {
    const node = nodeMap.get(note.id);
    if (!node) continue;
    const parentNode = note.parentId ? nodeMap.get(note.parentId) : undefined;
    if (parentNode && !wouldCreateNoteCycle(visibleNotes, note.id, note.parentId)) {
      parentNode.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const assignDepth = (nodes: FreeNoteTreeNode[], depth: number) => {
    for (const n of nodes) {
      n.depth = depth;
      if (n.children.length > 0) {
        assignDepth(n.children, depth + 1);
      }
    }
  };
  assignDepth(roots, 0);

  return roots;
}

export function buildMentionCandidates(
  releases: Release[],
  projects: GanttProject[],
  items: ComputedGanttItem[]
): FreeNoteMentionCandidate[] {
  const candidates: FreeNoteMentionCandidate[] = [];
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const projectById = new Map(projects.map((p) => [p.id, p]));

  for (const rel of releases) {
    candidates.push({
      id: rel.id,
      entityType: 'release',
      label: rel.name,
      code: rel.code,
      subtitle: `${rel.projectIds?.length ?? 0} proy · ${rel.milestones?.length ?? 0} hitos`,
      color: rel.color,
    });
  }

  for (const proj of projects) {
    const code =
      extractTicketCode(proj.name) || (proj.projectIndex ? `P${proj.projectIndex}` : undefined);
    const rel = proj.releaseId ? releaseById.get(proj.releaseId) : undefined;
    candidates.push({
      id: proj.id,
      entityType: 'project',
      label: proj.name,
      code,
      subtitle: rel ? `Release ${rel.code}` : 'Sin Release',
      color: proj.color,
    });
  }

  for (const it of items) {
    if (it.hidden) continue;
    const code = extractTicketCode(it.name) || it.displayId || it.wbsCode || String(it.wbs);
    const proj = it.projectId ? projectById.get(it.projectId) : undefined;
    candidates.push({
      id: it.id,
      entityType: it.type === 'milestone' ? 'milestone' : 'task',
      label: it.name,
      code,
      subtitle: proj ? proj.name : 'Tarea suelta',
      color: it.color,
    });
  }

  return candidates;
}

function renderInlineMarkdown(node: HtmlAstNode): string {
  if (node.kind === 'text') return node.text;
  if (node.tag === 'br') return '  \n';
  if (node.tag === 'label' || node.tag === 'input') return '';

  if (node.tag === 'span' && node.attrs['data-type'] === 'gantt-mention') {
    const code = (node.attrs['data-code'] || '').trim();
    const label = (node.attrs['data-label'] || '').trim() || node.children.map(renderInlineMarkdown).join('').trim();
    const display = code ? `@${code} · ${label}` : `@${label}`;
    return `**[${display}]**`;
  }

  const inner = node.children.map(renderInlineMarkdown).join('');
  if (!inner && node.tag !== 'a') return '';

  switch (node.tag) {
    case 'strong':
    case 'b':
      return inner.trim() ? `**${inner}**` : '';
    case 'em':
    case 'i':
      return inner.trim() ? `*${inner}*` : '';
    case 's':
    case 'del':
    case 'strike':
      return inner.trim() ? `~~${inner}~~` : '';
    case 'u':
      return inner;
    case 'code': {
      const cleaned = inner.replace(/`/g, "\\`");
      return cleaned ? `\`${cleaned}\`` : '';
    }
    case 'a': {
      const href = (node.attrs.href || '').trim();
      const label = inner.trim() || href;
      return href ? `[${label}](${href})` : label;
    }
    case 'p':
    case 'div':
    case 'span':
    case 'mark':
      return inner;
    default:
      return inner;
  }
}

function renderListToMarkdown(listNode: HtmlAstNode, depth: number, ordered: boolean, taskList: boolean): string {
  const indent = '  '.repeat(depth);
  const lines: string[] = [];
  let index = 1;

  for (const child of listNode.children) {
    if (child.kind !== 'element' || child.tag !== 'li') continue;
    const isTask = taskList || child.attrs['data-type'] === 'taskitem' || 'data-checked' in child.attrs;
    const checked = child.attrs['data-checked'] === 'true';
    const prefix = isTask ? `- [${checked ? 'x' : ' '}] ` : ordered ? `${index}. ` : '- ';
    if (ordered) index += 1;

    const inlineParts: string[] = [];
    const nestedBlocks: string[] = [];

    const processItemChild = (itemChild: HtmlAstNode) => {
      if (itemChild.kind === 'element' && (itemChild.tag === 'label' || itemChild.tag === 'input')) {
        return;
      }
      if (
        itemChild.kind === 'element' &&
        (itemChild.tag === 'ul' || itemChild.tag === 'ol')
      ) {
        const subTask = itemChild.attrs['data-type'] === 'tasklist';
        nestedBlocks.push(renderListToMarkdown(itemChild, depth + 1, itemChild.tag === 'ol', subTask));
        return;
      }
      if (itemChild.kind === 'element' && itemChild.tag === 'div') {
        for (const grand of itemChild.children) {
          processItemChild(grand);
        }
        return;
      }
      if (itemChild.kind === 'element' && itemChild.tag === 'p') {
        const line = itemChild.children.map(renderInlineMarkdown).join('').trim();
        if (line) inlineParts.push(line);
        return;
      }
      const text = renderInlineMarkdown(itemChild).trim();
      if (text) inlineParts.push(text);
    };

    for (const c of child.children) {
      processItemChild(c);
    }

    lines.push(`${indent}${prefix}${inlineParts.join(' ')}`.trimEnd());
    for (const nb of nestedBlocks) {
      if (nb) lines.push(nb);
    }
  }

  return lines.join('\n');
}

function renderTableToMarkdown(tableNode: HtmlAstNode): string {
  const rows: { cells: string[]; isHeader: boolean }[] = [];

  const walkRows = (node: HtmlAstNode) => {
    if (node.kind !== 'element') return;
    if (node.tag === 'tr') {
      const cells: string[] = [];
      let isHeader = false;
      for (const cell of node.children) {
        if (cell.kind === 'element' && (cell.tag === 'th' || cell.tag === 'td')) {
          if (cell.tag === 'th') isHeader = true;
          const cellText = cell.children
            .map((c) => renderInlineMarkdown(c))
            .join(' ')
            .replace(/\s*\n\s*/g, ' / ')
            .replace(/\|/g, '\\|')
            .replace(/\s{2,}/g, ' ')
            .trim();
          cells.push(cellText);
        }
      }
      if (cells.length > 0) {
        rows.push({ cells, isHeader });
      }
      return;
    }
    for (const c of node.children) walkRows(c);
  };

  walkRows(tableNode);
  if (rows.length === 0) return '';

  const colCount = Math.max(...rows.map((r) => r.cells.length));
  const formatRow = (cells: string[]) => {
    const padded = Array.from({ length: colCount }, (_, i) => cells[i] ?? '');
    return `| ${padded.join(' | ')} |`;
  };

  const lines: string[] = [];
  lines.push(formatRow(rows[0].cells));
  lines.push(`| ${Array.from({ length: colCount }, () => '---').join(' | ')} |`);
  for (let i = 1; i < rows.length; i += 1) {
    lines.push(formatRow(rows[i].cells));
  }
  return lines.join('\n');
}

function extractDetailsParts(node: HtmlAstNode) {
  const summaryNode = node.children.find(
    (c) => c.kind === 'element' && c.tag === 'summary'
  );
  const bodyNodes = node.children.filter(
    (c) => !(c.kind === 'element' && c.tag === 'summary')
  );
  return { summaryNode, bodyNodes };
}

function renderDetailsToMarkdown(node: HtmlAstNode): string {
  const { summaryNode, bodyNodes } = extractDetailsParts(node);
  const summaryText = summaryNode
    ? summaryNode.children.map(renderInlineMarkdown).join('').trim()
    : 'Desplegable';
  const bodyMd = renderBlockNodesToMarkdown(bodyNodes).join('\n\n').trim();
  const inner = bodyMd ? `\n\n${bodyMd}\n\n` : '\n\n';
  return `<details>\n<summary>${summaryText || 'Desplegable'}</summary>${inner}</details>`;
}

function renderBlockNodesToMarkdown(nodes: HtmlAstNode[]): string[] {
  const blocks: string[] = [];

  for (const node of nodes) {
    if (node.kind === 'text') {
      const trimmed = node.text.trim();
      if (trimmed) blocks.push(trimmed);
      continue;
    }

    switch (node.tag) {
      case 'h1': {
        const text = node.children.map(renderInlineMarkdown).join('').trim();
        if (text) blocks.push(`# ${text}`);
        break;
      }
      case 'h2': {
        const text = node.children.map(renderInlineMarkdown).join('').trim();
        if (text) blocks.push(`## ${text}`);
        break;
      }
      case 'h3': {
        const text = node.children.map(renderInlineMarkdown).join('').trim();
        if (text) blocks.push(`### ${text}`);
        break;
      }
      case 'p': {
        const text = node.children.map(renderInlineMarkdown).join('').trim();
        if (text) blocks.push(text);
        break;
      }
      case 'hr': {
        blocks.push('---');
        break;
      }
      case 'ul': {
        const isTask = node.attrs['data-type'] === 'tasklist';
        const md = renderListToMarkdown(node, 0, false, isTask);
        if (md) blocks.push(md);
        break;
      }
      case 'ol': {
        const md = renderListToMarkdown(node, 0, true, false);
        if (md) blocks.push(md);
        break;
      }
      case 'blockquote': {
        const innerLines = renderBlockNodesToMarkdown(node.children).join('\n\n').split('\n');
        const quoted = innerLines.map((l) => `> ${l}`.trimEnd()).join('\n');
        if (quoted) blocks.push(quoted);
        break;
      }
      case 'pre': {
        const codeNode = node.children.find((c) => c.kind === 'element' && c.tag === 'code');
        const langClass = codeNode?.attrs.class || '';
        const langMatch = langClass.match(/language-([a-zA-Z0-9_-]+)/);
        const lang = langMatch ? langMatch[1] : '';
        const rawCode = collectNodeText(codeNode || node, false).replace(/\n$/, '');
        blocks.push(`\`\`\`${lang}\n${rawCode}\n\`\`\``);
        break;
      }
      case 'table': {
        const tableMd = renderTableToMarkdown(node);
        if (tableMd) blocks.push(tableMd);
        break;
      }
      case 'details': {
        blocks.push(renderDetailsToMarkdown(node));
        break;
      }
      case 'div': {
        if ((node.attrs['data-type'] || '').toLowerCase() === 'details') {
          blocks.push(renderDetailsToMarkdown(node));
          break;
        }
        if (node.attrs['data-type'] === 'callout') {
          const emoji = (node.attrs['data-emoji'] || '💡').trim();
          const innerText = renderBlockNodesToMarkdown(node.children).join('\n');
          const lines = innerText.split('\n').filter((l) => l.length > 0);
          if (lines.length > 0) {
            lines[0] = `${emoji} ${lines[0]}`;
            blocks.push(lines.map((l) => `> ${l}`).join('\n'));
          }
          break;
        }
        blocks.push(...renderBlockNodesToMarkdown(node.children));
        break;
      }
      default: {
        const fallback = renderBlockNodesToMarkdown(node.children);
        blocks.push(...fallback);
      }
    }
  }

  return blocks;
}

export function noteHtmlToMarkdown(title: string, html: string): string {
  const ast = parseHtmlToAst(html || '');
  const blocks = renderBlockNodesToMarkdown(ast.children);
  const cleanTitle = title.trim();
  const out = cleanTitle ? [`# ${cleanTitle}`, ...blocks] : blocks;
  return out.join('\n\n').trim() + '\n';
}

function renderDetailsToTeamsHtml(node: HtmlAstNode): string {
  const { summaryNode, bodyNodes } = extractDetailsParts(node);
  const summaryHtml = summaryNode
    ? summaryNode.children.map(renderAstToTeamsHtmlNode).join('').trim() || 'Desplegable'
    : 'Desplegable';
  const bodyHtml = bodyNodes.map(renderAstToTeamsHtmlNode).join('');
  return `<div style="margin:8px 0;padding:4px 0 4px 12px;border-left:2px solid #D1D5DB;"><div style="font-weight:600;color:#111827;margin-bottom:4px;">▾ ${summaryHtml}</div><div>${bodyHtml}</div></div>`;
}

function renderAstToTeamsHtmlNode(node: HtmlAstNode): string {
  if (node.kind === 'text') {
    return escapeHtml(node.text);
  }
  if (node.tag === 'label' || node.tag === 'input') {
    return '';
  }

  const childrenHtml = node.children.map(renderAstToTeamsHtmlNode).join('');

  switch (node.tag) {
    case 'h1':
      return `<h1 style="font-size:20px;font-weight:700;margin:14px 0 6px;color:#111827;">${childrenHtml}</h1>`;
    case 'h2':
      return `<h2 style="font-size:16px;font-weight:700;margin:12px 0 4px;color:#111827;">${childrenHtml}</h2>`;
    case 'h3':
      return `<h3 style="font-size:14px;font-weight:700;margin:10px 0 4px;color:#1F2937;">${childrenHtml}</h3>`;
    case 'p':
      return `<p style="margin:4px 0 8px;line-height:1.5;color:#1F2937;">${childrenHtml || '<br />'}</p>`;
    case 'br':
      return '<br />';
    case 'hr':
      return '<hr style="border:none;border-top:1px solid #D1D5DB;margin:12px 0;" />';
    case 'strong':
    case 'b':
      return `<strong>${childrenHtml}</strong>`;
    case 'em':
    case 'i':
      return `<em>${childrenHtml}</em>`;
    case 'u':
      return `<u>${childrenHtml}</u>`;
    case 's':
    case 'del':
    case 'strike':
      return `<s>${childrenHtml}</s>`;
    case 'code':
      return `<code style="font-family:Consolas,Monaco,monospace;background-color:#F3F4F6;color:#1F2937;padding:1px 4px;border-radius:3px;font-size:90%;">${childrenHtml}</code>`;
    case 'pre':
      return `<pre style="font-family:Consolas,Monaco,monospace;background-color:#F3F4F6;color:#111827;padding:10px 12px;border-radius:6px;border:1px solid #E5E7EB;white-space:pre-wrap;margin:8px 0;">${childrenHtml}</pre>`;
    case 'a': {
      const href = escapeHtml(node.attrs.href || '#');
      return `<a href="${href}" style="color:#4F46E5;text-decoration:underline;">${childrenHtml}</a>`;
    }
    case 'mark': {
      const bg = escapeHtml(node.attrs['data-color'] || '#FEF08A');
      return `<span style="background-color:${bg};color:#111827;padding:0 2px;border-radius:2px;">${childrenHtml}</span>`;
    }
    case 'span': {
      if (node.attrs['data-type'] === 'gantt-mention') {
        const code = (node.attrs['data-code'] || '').trim();
        const label = (node.attrs['data-label'] || '').trim() || collectNodeText(node, true).trim();
        const text = code ? `@${code} · ${label}` : `@${label}`;
        return `<span style="background-color:#EEF2FF;color:#3730A3;border:1px solid #C7D2FE;padding:1px 6px;border-radius:4px;font-weight:600;font-size:92%;">${escapeHtml(text)}</span>`;
      }
      const style = node.attrs.style ? ` style="${escapeHtml(node.attrs.style)}"` : '';
      return `<span${style}>${childrenHtml}</span>`;
    }
    case 'ul': {
      const isTask = node.attrs['data-type'] === 'tasklist';
      if (isTask) {
        return `<ul style="list-style:none;padding-left:4px;margin:6px 0 8px;">${childrenHtml}</ul>`;
      }
      return `<ul style="list-style-type:disc;padding-left:22px;margin:4px 0 8px;">${childrenHtml}</ul>`;
    }
    case 'ol':
      return `<ol style="list-style-type:decimal;padding-left:22px;margin:4px 0 8px;">${childrenHtml}</ol>`;
    case 'li': {
      const isTask = node.attrs['data-type'] === 'taskitem' || 'data-checked' in node.attrs;
      const renderListChildInline = (child: HtmlAstNode): string => {
        if (child.kind === 'element' && child.tag === 'p') {
          return child.children.map(renderAstToTeamsHtmlNode).join('');
        }
        if (child.kind === 'element' && child.tag === 'div') {
          const nonListParts: string[] = [];
          const nestedListParts: string[] = [];
          for (const g of child.children) {
            if (g.kind === 'element' && (g.tag === 'ul' || g.tag === 'ol')) {
              nestedListParts.push(renderAstToTeamsHtmlNode(g));
            } else {
              nonListParts.push(renderListChildInline(g));
            }
          }
          return nonListParts.join('') + nestedListParts.join('');
        }
        return renderAstToTeamsHtmlNode(child);
      };
      const itemInnerHtml = node.children.map(renderListChildInline).join('');
      if (isTask) {
        const checked = node.attrs['data-checked'] === 'true';
        const glyph = checked ? '☑' : '☐';
        const textStyle = checked ? 'text-decoration:line-through;color:#6B7280;' : 'color:#1F2937;';
        return `<li style="margin:3px 0;${textStyle}">${glyph} ${itemInnerHtml}</li>`;
      }
      return `<li style="margin:2px 0;color:#1F2937;">${itemInnerHtml}</li>`;
    }
    case 'blockquote':
      return `<blockquote style="border-left:3px solid #6366F1;padding:4px 0 4px 12px;margin:8px 0;color:#4B5563;">${childrenHtml}</blockquote>`;
    case 'table':
      return `<table style="border-collapse:collapse;width:100%;margin:8px 0 12px;border:1px solid #D1D5DB;font-size:13px;">${childrenHtml}</table>`;
    case 'thead':
    case 'tbody':
    case 'tr':
      return `<${node.tag}>${childrenHtml}</${node.tag}>`;
    case 'th':
      return `<th style="border:1px solid #D1D5DB;background-color:#F3F4F6;color:#111827;font-weight:600;padding:6px 10px;text-align:left;vertical-align:top;">${childrenHtml}</th>`;
    case 'td':
      return `<td style="border:1px solid #D1D5DB;color:#1F2937;padding:6px 10px;text-align:left;vertical-align:top;">${childrenHtml}</td>`;
    case 'details':
      return renderDetailsToTeamsHtml(node);
    case 'summary':
      return `<div style="font-weight:600;color:#111827;margin-bottom:4px;">▾ ${childrenHtml}</div>`;
    case 'div': {
      if ((node.attrs['data-type'] || '').toLowerCase() === 'details') {
        return renderDetailsToTeamsHtml(node);
      }
      if (node.attrs['data-type'] === 'callout') {
        const tone = node.attrs['data-tone'] || 'info';
        const emoji = escapeHtml(node.attrs['data-emoji'] || '💡');
        const palette: Record<string, { bg: string; border: string }> = {
          info: { bg: '#EEF2FF', border: '#6366F1' },
          warning: { bg: '#FFFBEB', border: '#D97706' },
          success: { bg: '#ECFDF5', border: '#059669' },
          neutral: { bg: '#F3F4F6', border: '#6B7280' },
        };
        const chosen = palette[tone] || palette.info;
        return `<div style="background-color:${chosen.bg};border-left:4px solid ${chosen.border};padding:10px 12px;border-radius:4px;margin:8px 0;color:#1F2937;"><strong>${emoji}</strong> ${childrenHtml}</div>`;
      }
      return childrenHtml;
    }
    default:
      return childrenHtml;
  }
}

export function noteHtmlToTeamsFriendlyHtml(title: string, html: string): string {
  const ast = parseHtmlToAst(html || '');
  const bodyHtml = ast.children.map(renderAstToTeamsHtmlNode).join('');
  const titleHtml = title.trim()
    ? `<h1 style="font-size:22px;font-weight:700;margin:0 0 10px;color:#111827;">${escapeHtml(title.trim())}</h1>`
    : '';
  return `<div style="font-family:'Segoe UI',Inter,Arial,sans-serif;font-size:14px;color:#1F2937;line-height:1.5;">${titleHtml}${bodyHtml}</div>`;
}
