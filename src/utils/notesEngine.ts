import type { ComputedGanttItem, GanttItem, GanttProject, Release, StatusComment } from '../types/gantt';
import { extractTicketCode, getUnifiedStatusNote, resolveEntityTicketCode } from './ganttEngine';
import { normalizeReleaseTagToCanonical } from './dateDetector';
import type {
  FreeNote,
  FreeNoteLinkedEntity,
  FreeNoteLinkedEntityType,
  FreeNoteMentionCandidate,
  FreeNotePageWidthConfig,
  FreeNotePageWidthMode,
  FreeNotesHierarchyData,
  FreeNotesOrganizationMode,
  FreeNoteTemplate,
} from '../types/notes';
import {
  FREE_NOTE_TEMPLATES_STORAGE_KEY,
  FREE_NOTES_ORG_MODE_STORAGE_KEY,
  FREE_NOTES_PAGE_WIDTH_STORAGE_KEY,
  SHOW_QUICK_NOTE_TEMPLATES_STORAGE_KEY,
} from '../types/notes';

export const DEFAULT_NOTE_FOLDERS = ['General', 'Comités', 'Releases', 'Decisiones', 'Seguimiento'];

export const FREE_NOTE_FOLDERS_STORAGE_KEY = 'ganttflow_free_note_folders_v1';

export const DEFAULT_NOTE_TAGS = ['General', 'Comités', 'Releases', 'Decisiones', 'Seguimiento'];

export const FREE_NOTE_TAGS_STORAGE_KEY = 'ganttflow_free_note_tags_v1';

export function loadFreeNoteTags(): string[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTE_TAGS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const seen = new Set<string>();
          const clean: string[] = [];
          for (const entry of parsed) {
            const name = typeof entry === 'string' ? entry.trim().replace(/^#/, '') : '';
            if (!name || seen.has(name.toLowerCase())) continue;
            seen.add(name.toLowerCase());
            clean.push(name);
          }
          return clean;
        }
      }
    }
  } catch {}
  return [...DEFAULT_NOTE_TAGS];
}

export function saveFreeNoteTags(tags: string[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FREE_NOTE_TAGS_STORAGE_KEY, JSON.stringify(tags));
    }
  } catch {}
}

export function noteMatchesTag(note: Pick<FreeNote, 'tags' | 'contentHtml'>, tag: string): boolean {
  const needle = tag.trim().replace(/^#/, '').toLowerCase();
  if (!needle || needle === 'all') return true;
  if (Array.isArray(note.tags) && note.tags.some((t) => t.trim().replace(/^#/, '').toLowerCase() === needle)) {
    return true;
  }
  const plain = extractPlainTextFromNoteHtml(note.contentHtml || '').toLowerCase();
  return plain.includes(`#${needle}`);
}

export function loadFreeNoteFolders(): string[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTE_FOLDERS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const seen = new Set<string>();
          const clean: string[] = [];
          for (const entry of parsed) {
            const name = typeof entry === 'string' ? entry.trim() : '';
            if (!name || seen.has(name.toLowerCase())) continue;
            seen.add(name.toLowerCase());
            clean.push(name);
          }
          if (!seen.has('general')) clean.unshift('General');
          if (clean.length > 0) return clean;
        }
      }
    }
  } catch {}
  return [...DEFAULT_NOTE_FOLDERS];
}

export function saveFreeNoteFolders(folders: string[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(FREE_NOTE_FOLDERS_STORAGE_KEY, JSON.stringify(folders));
    }
  } catch {}
}

export const FREE_NOTE_EMOJI_OPTIONS = ['📝', '📋', '🚀', '📊', '🧭', '💡', '⚠️', '✅', '📌', '🛠️', '🗓️', '📣'];

export function sanitizeFreeNoteTemplates(raw: unknown): FreeNoteTemplate[] {
  if (!Array.isArray(raw)) return FREE_NOTE_TEMPLATES.map((t) => ({ ...t }));
  const cleaned: FreeNoteTemplate[] = [];
  const seenIds = new Set<string>();
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!entry || typeof entry !== 'object') continue;
    const obj = entry as Record<string, unknown>;
    const name = typeof obj.name === 'string' ? obj.name.trim() : '';
    if (!name) continue;
    const rawId = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : `tpl-custom-${i + 1}`;
    const id = seenIds.has(rawId) ? `${rawId}-${i + 1}` : rawId;
    seenIds.add(id);
    const icon = typeof obj.icon === 'string' && obj.icon.trim() ? obj.icon.trim().slice(0, 8) : '📝';
    const description = typeof obj.description === 'string' ? obj.description.trim() : '';
    const folder = typeof obj.folder === 'string' && obj.folder.trim() ? obj.folder.trim() : 'General';
    const title = typeof obj.title === 'string' && obj.title.trim() ? obj.title.trim() : name;
    const tags = Array.isArray(obj.tags)
      ? Array.from(
          new Set(
            obj.tags
              .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
              .map((t) => normalizeReleaseTagToCanonical(t) || t.trim())
          )
        )
      : [];
    const contentHtml =
      typeof obj.contentHtml === 'string' && obj.contentHtml.trim()
        ? obj.contentHtml
        : `<h2>${name}</h2><p></p>`;
    cleaned.push({ id, name, description, icon, folder, tags, title, contentHtml });
  }
  return cleaned;
}

export function loadFreeNoteTemplates(): FreeNoteTemplate[] {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTE_TEMPLATES_STORAGE_KEY);
      if (raw !== null) {
        return sanitizeFreeNoteTemplates(JSON.parse(raw));
      }
    }
  } catch {
    // ignore storage errors
  }
  return FREE_NOTE_TEMPLATES.map((t) => ({ ...t }));
}

export function saveFreeNoteTemplates(templates: FreeNoteTemplate[]): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        FREE_NOTE_TEMPLATES_STORAGE_KEY,
        JSON.stringify(sanitizeFreeNoteTemplates(templates))
      );
    }
  } catch {
    // ignore storage errors
  }
}

export function loadShowQuickNoteTemplates(): boolean {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(SHOW_QUICK_NOTE_TEMPLATES_STORAGE_KEY);
      if (raw === 'false') return false;
      if (raw === 'true') return true;
    }
  } catch {
    // ignore storage errors
  }
  return true;
}

export function saveShowQuickNoteTemplates(show: boolean): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(SHOW_QUICK_NOTE_TEMPLATES_STORAGE_KEY, String(show));
    }
  } catch {
    // ignore storage errors
  }
}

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
    contentHtml: `<h2>Tu espacio de texto libre integrado con el Gantt</h2><p>Usa esta vista para actas de reunión, checklists de release, borradores de seguimiento o decisiones transversales entre proyectos.</p><div data-type="callout" data-tone="info" data-emoji="💡"><p><strong>Atajos rápidos:</strong> Escribe <code>/</code> para insertar bloques (tablas, desplegables, callouts, checklists), <code>@</code> para mencionar elementos del Gantt, o usa <code>+</code> / <code>⋮⋮</code> junto a cualquier bloque o ítem de lista para añadir y reordenar.</p></div><p><strong>¿Cómo usar los bloques desplegables (Outliner)?</strong></p><p data-indent="1" style="margin-left: 24px">Pulsa <code>Tab</code> en cualquier línea, lista o tabla para anidarla bajo el bloque superior y mostrar automáticamente el triángulo <code>▾</code> de plegado.</p><ul data-indent="1" style="margin-left: 24px"><li><p>También puedes insertar un bloque desplegable listo para escribir desde el menú <code>/</code> o alternar con <code>⌘⇧.</code>.</p></li><li><p>Al arrastrar un padre con <code>⋮⋮</code> se mueve junto con todos sus bloques hijos indentados.</p></li></ul><h2>Checklist de funciones incluidas</h2><ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Formato completo: <strong>negrita</strong>, <em>cursiva</em>, <u>subrayado</u>, <s>tachado</s>, colores y resaltado</p></li><li data-type="taskItem" data-checked="true"><p>Plegado unificado tipo Outliner (<code>Tab</code> / <code>Shift+Tab</code>) para párrafos, títulos, listas y tablas</p></li><li data-type="taskItem" data-checked="true"><p>Historial robusto <code>Cmd/Ctrl + Z</code> (Deshacer) y <code>Cmd/Ctrl + Shift + Z</code> (Rehacer)</p></li><li data-type="taskItem" data-checked="true"><p>Tablas editables y copia compatible con <strong>Microsoft Teams</strong> y <strong>OneNote</strong> + exportación <code>.md</code></p></li></ul><table><thead><tr><th>Atajo Markdown / Teclado</th><th>Resultado</th></tr></thead><tbody><tr><td><p><code># </code> · <code>## </code> · <code>### </code></p></td><td><p>Títulos H1, H2, H3</p></td></tr><tr><td><p><code>* </code> · <code>1. </code> · <code>[ ] </code></p></td><td><p>Lista, numerada o checklist interactivo</p></td></tr><tr><td><p><code>Tab</code> · <code>&gt; </code> · <code>---</code></p></td><td><p>Anidar / desplegar bloque, cita o separador</p></td></tr><tr><td><p><code>/</code> · <code>@</code></p></td><td><p>Menú de bloques y menciones clicables al Gantt</p></td></tr></tbody></table>`,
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
  const rawContentHtml =
    typeof obj.contentHtml === 'string'
      ? obj.contentHtml
      : typeof obj.content === 'string'
      ? obj.content
      : '<p></p>';
  const contentHtml = repairLegacyColorTokensInNoteHtml(rawContentHtml);
  const folder =
    typeof obj.folder === 'string' && obj.folder.trim()
      ? obj.folder.trim().slice(0, 48)
      : 'General';
  const tags = Array.isArray(obj.tags)
    ? Array.from(
        new Set(
          obj.tags
            .filter((t): t is string => typeof t === 'string')
            .map((t) => normalizeReleaseTagToCanonical(t) || t.trim())
            .filter(Boolean)
        )
      ).slice(0, 12)
    : [];

  let linkedEntity: FreeNoteLinkedEntity | undefined;
  if (obj.linkedEntity && typeof obj.linkedEntity === 'object') {
    const le = obj.linkedEntity as Record<string, unknown>;
    const et = le.entityType;
    const eid = typeof le.entityId === 'string' ? le.entityId.trim() : '';
    if ((et === 'release' || et === 'project' || et === 'task') && eid) {
      const code = typeof le.code === 'string' && le.code.trim() ? le.code.trim().slice(0, 48) : undefined;
      linkedEntity = { entityType: et, entityId: eid, ...(code ? { code } : {}) };
    }
  }

  const finalTags =
    linkedEntity && !tags.some((t) => t.toLowerCase() === 'seguimiento')
      ? ['Seguimiento', ...tags].slice(0, 12)
      : tags;

  return {
    id,
    title,
    icon,
    ...(parentId ? { parentId } : {}),
    contentHtml,
    folder,
    tags: finalTags,
    pinned: Boolean(obj.pinned),
    ...(typeof obj.sortOrder === 'number' && Number.isFinite(obj.sortOrder)
      ? { sortOrder: obj.sortOrder }
      : {}),
    ...(linkedEntity ? { linkedEntity } : {}),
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
    const hasOrderA = typeof a.sortOrder === 'number' && Number.isFinite(a.sortOrder);
    const hasOrderB = typeof b.sortOrder === 'number' && Number.isFinite(b.sortOrder);
    if (hasOrderA && hasOrderB) {
      if (a.sortOrder! !== b.sortOrder!) return a.sortOrder! - b.sortOrder!;
    } else if (hasOrderA !== hasOrderB) {
      return hasOrderA ? -1 : 1;
    }
    const tA = Date.parse(a.updatedAt) || 0;
    const tB = Date.parse(b.updatedAt) || 0;
    if (tB !== tA) return tB - tA;
    return a.title.localeCompare(b.title);
  });
}

/**
 * Reorders a note relative to a target note ('before' | 'after' | 'inside').
 * - 'inside': reparents sourceId under targetId (nested subpage).
 * - 'before' / 'after': moves sourceId into targetId's parent and splices it right before/after targetId,
 *   assigning contiguous sortOrder values so the order persists across edits and reloads.
 */
export function reorderFreeNotesList(
  notes: readonly FreeNote[],
  sourceId: string,
  targetId: string,
  position: 'before' | 'after' | 'inside'
): FreeNote[] {
  if (!sourceId || !targetId || sourceId === targetId) return [...notes];
  if (wouldCreateNoteCycle(notes, sourceId, targetId)) return [...notes];

  const sourceNote = notes.find((n) => n.id === sourceId);
  const targetNote = notes.find((n) => n.id === targetId);
  if (!sourceNote || !targetNote) return [...notes];

  if (position === 'inside') {
    const withoutSource = notes.filter((n) => n.id !== sourceId);
    const updatedSource: FreeNote = { ...sourceNote, parentId: targetId };
    return sortFreeNotes([...withoutSource, updatedSource]);
  }

  const nextParentId = targetNote.parentId ?? null;
  const currentSorted = sortFreeNotes([...notes]);
  const nextList = currentSorted.filter((n) => n.id !== sourceId);
  const targetIdx = nextList.findIndex((n) => n.id === targetId);
  if (targetIdx === -1) return [...notes];

  const updatedSource: FreeNote = {
    ...sourceNote,
    ...(nextParentId ? { parentId: nextParentId } : { parentId: null }),
  };
  const insertAt = position === 'after' ? targetIdx + 1 : targetIdx;
  nextList.splice(insertAt, 0, updatedSource);

  return nextList.map((n, idx) => ({
    ...n,
    sortOrder: idx,
  }));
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
    node.tag === 'h4' ||
    node.tag === 'h5' ||
    node.tag === 'h6' ||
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
      resolveEntityTicketCode(proj) || (proj.projectIndex ? `P${proj.projectIndex}` : undefined);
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
    const code = resolveEntityTicketCode(it) || it.displayId || it.wbsCode || String(it.wbs);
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
      if (
        itemChild.kind === 'element' &&
        (itemChild.tag === 'p' || /^h[1-6]$/.test(itemChild.tag))
      ) {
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
      case 'h4':
      case 'h5':
      case 'h6': {
        const text = node.children.map(renderInlineMarkdown).join('').trim();
        if (text) blocks.push(`#### ${text}`);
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
    case 'h4':
    case 'h5':
    case 'h6':
      return `<h4 style="font-size:13px;font-weight:600;margin:8px 0 4px;color:#374151;">${childrenHtml}</h4>`;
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
        if (child.kind === 'element' && /^h[1-6]$/.test(child.tag)) {
          const level = Number(child.tag[1]);
          const px = level === 1 ? 18 : level === 2 ? 15 : 14;
          return `<span style="font-size:${px}px;font-weight:700;">${child.children.map(renderAstToTeamsHtmlNode).join('')}</span>`;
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

export const FREE_NOTE_PAGE_WIDTH_MIN_PX = 560;
export const FREE_NOTE_PAGE_WIDTH_MAX_PX = 2400;
export const FREE_NOTE_PAGE_WIDTH_DEFAULT_PX = 820;

export interface FreeNotePageWidthPreset {
  mode: Exclude<FreeNotePageWidthMode, 'custom'>;
  label: string;
  shortLabel: string;
  description: string;
  widthPx: number | null;
}

export const FREE_NOTE_PAGE_WIDTH_PRESETS: FreeNotePageWidthPreset[] = [
  {
    mode: 'narrow',
    label: 'Estrecho',
    shortLabel: '680px',
    description: 'Lectura enfocada',
    widthPx: 680,
  },
  {
    mode: 'standard',
    label: 'Estándar',
    shortLabel: '820px',
    description: 'Ancho equilibrado',
    widthPx: FREE_NOTE_PAGE_WIDTH_DEFAULT_PX,
  },
  {
    mode: 'wide',
    label: 'Ancho',
    shortLabel: '1120px',
    description: 'Tablas y contenido amplio',
    widthPx: 1120,
  },
  {
    mode: 'full',
    label: 'Borde máximo',
    shortLabel: '100%',
    description: 'Hasta el borde de la pantalla',
    widthPx: null,
  },
];

const VALID_PAGE_WIDTH_MODES = new Set<FreeNotePageWidthMode>([
  'narrow',
  'standard',
  'wide',
  'full',
  'custom',
]);

/** Clamps a custom note page width within safe readable bounds. */
export function clampFreeNotePageWidthPx(value: number): number {
  if (!Number.isFinite(value)) return FREE_NOTE_PAGE_WIDTH_DEFAULT_PX;
  return Math.round(
    Math.min(FREE_NOTE_PAGE_WIDTH_MAX_PX, Math.max(FREE_NOTE_PAGE_WIDTH_MIN_PX, value))
  );
}

/** Normalizes any raw width configuration snapshot to valid bounds and mode. */
export function normalizeFreeNotePageWidthConfig(
  raw?: Partial<FreeNotePageWidthConfig> | null
): FreeNotePageWidthConfig {
  const mode: FreeNotePageWidthMode =
    raw?.mode && VALID_PAGE_WIDTH_MODES.has(raw.mode) ? raw.mode : 'standard';
  const presetMatch = FREE_NOTE_PAGE_WIDTH_PRESETS.find((p) => p.mode === mode);
  const rawPx =
    typeof raw?.customWidthPx === 'number'
      ? raw.customWidthPx
      : presetMatch?.widthPx ?? FREE_NOTE_PAGE_WIDTH_DEFAULT_PX;
  return {
    mode,
    customWidthPx: clampFreeNotePageWidthPx(rawPx),
  };
}

/** Returns fixed max-width in px, or null when set to full edge-to-edge screen width. */
export function resolveFreeNotePageWidthPx(config: FreeNotePageWidthConfig): number | null {
  switch (config.mode) {
    case 'narrow':
      return 680;
    case 'standard':
      return FREE_NOTE_PAGE_WIDTH_DEFAULT_PX;
    case 'wide':
      return 1120;
    case 'full':
      return null;
    case 'custom':
      return clampFreeNotePageWidthPx(config.customWidthPx);
    default:
      return FREE_NOTE_PAGE_WIDTH_DEFAULT_PX;
  }
}

/** Reads persisted Free Notes page width preference from localStorage safely (SSR-safe). */
export function loadFreeNotePageWidthConfig(): FreeNotePageWidthConfig {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      const raw = window.localStorage.getItem(FREE_NOTES_PAGE_WIDTH_STORAGE_KEY);
      if (raw) {
        return normalizeFreeNotePageWidthConfig(JSON.parse(raw) as Partial<FreeNotePageWidthConfig>);
      }
    }
  } catch {
    // Ignore malformed localStorage payloads
  }
  return normalizeFreeNotePageWidthConfig();
}

/** Persists Free Notes page width preference into localStorage safely (SSR-safe). */
export function saveFreeNotePageWidthConfig(config: FreeNotePageWidthConfig): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(
        FREE_NOTES_PAGE_WIDTH_STORAGE_KEY,
        JSON.stringify(normalizeFreeNotePageWidthConfig(config))
      );
    }
  } catch {
    // Ignore quota/private-mode storage errors
  }
}

const SKIPPED_PASTE_TAGS = new Set([
  'head',
  'style',
  'meta',
  'title',
  'link',
  'script',
  'noscript',
  'xml',
]);

const PASTE_BLOCK_TAGS = new Set([
  'p',
  'div',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'table',
  'blockquote',
  'pre',
  'hr',
  'details',
  'section',
  'article',
  'header',
]);

const ONENOTE_ACCENT_HEADING_COLORS = new Set([
  '#1e4e79',
  '#1f4e79',
  '#2e75b5',
  '#2f5496',
  '#2f5597',
  '#5b9bd5',
  '#4472c4',
  '#365f91',
  '#4f81bd',
  '#17365d',
]);

function parseInlineCssMap(styleStr: string): Record<string, string> {
  const map: Record<string, string> = {};
  if (!styleStr) return map;
  for (const decl of styleStr.split(';')) {
    const colon = decl.indexOf(':');
    if (colon <= 0) continue;
    const key = decl.slice(0, colon).trim().toLowerCase();
    const val = decl.slice(colon + 1).trim();
    if (key && val) map[key] = val;
  }
  return map;
}

function serializeInlineCssMap(map: Record<string, string>): string {
  return Object.entries(map)
    .filter(([, v]) => Boolean(v))
    .map(([k, v]) => `${k}:${v}`)
    .join(';');
}

function parseCssLengthToPx(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed === '0' || trimmed === 'auto') return null;
  const m = trimmed.match(/^(-?(?:\d+(?:\.\d+)?|\.\d+))\s*(px|pt|in|cm|mm|rem|em)?$/i);
  if (!m) return null;
  const num = Number(m[1]);
  if (!Number.isFinite(num) || num <= 0) return null;
  const unit = (m[2] || 'px').toLowerCase();
  switch (unit) {
    case 'px':
      return num;
    case 'pt':
      return num * (96 / 72);
    case 'in':
      return num * 96;
    case 'cm':
      return num * (96 / 2.54);
    case 'mm':
      return num * (96 / 25.4);
    case 'em':
    case 'rem':
      return num * 16;
    default:
      return null;
  }
}

function parseCssFontSizeToPt(raw: string | undefined): number | null {
  if (!raw) return null;
  const trimmed = raw.trim().toLowerCase();
  const named: Record<string, number> = {
    medium: 12,
    large: 13.5,
    'x-large': 18,
    'xx-large': 24,
  };
  if (named[trimmed]) return named[trimmed];
  const px = parseCssLengthToPx(trimmed);
  if (px === null) return null;
  return px * 0.75;
}

function parseShorthandFont(raw: string | undefined): {
  fontSizePt?: number;
  isBold?: boolean;
  isItalic?: boolean;
} {
  if (!raw) return {};
  const sizeMatch = raw.match(/(\d+(?:\.\d+)?|\.\d+)\s*(px|pt|rem|em)\b/i);
  const fontSizePt = sizeMatch ? parseCssFontSizeToPt(`${sizeMatch[1]}${sizeMatch[2]}`) ?? undefined : undefined;
  const isBold = /\b(?:bold|700|800|900|600)\b/i.test(raw);
  const isItalic = /\bitalic\b/i.test(raw);
  return { fontSizePt, isBold, isItalic };
}

function normalizeCssColorHex(raw: string | undefined): string {
  if (!raw) return '';
  const trimmed = raw.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(trimmed)) return trimmed;
  if (/^#[0-9a-f]{3}$/.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
  }
  const rgb = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgb) {
    const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0');
    return `#${toHex(Number(rgb[1]))}${toHex(Number(rgb[2]))}${toHex(Number(rgb[3]))}`;
  }
  return trimmed;
}

function isNeutralBlackColor(raw: string | undefined): boolean {
  const norm = normalizeCssColorHex(raw);
  return (
    norm === '#000000' ||
    norm === '#0c0c09' ||
    norm === '#111111' ||
    norm === 'black' ||
    norm === 'windowtext'
  );
}

interface ParsedStyleSheetRules {
  bySelector: Map<string, Record<string, string>>;
}

function extractCssStyleRulesFromAst(node: HtmlAstNode): ParsedStyleSheetRules {
  const bySelector = new Map<string, Record<string, string>>();
  const visit = (n: HtmlAstNode) => {
    if (n.kind !== 'element') return;
    if (n.tag === 'style') {
      const cssText = n.children.map((c) => (c.kind === 'text' ? c.text : '')).join(' ');
      const ruleRegex = /([^{}]+)\{([^}]*)\}/g;
      let match: RegExpExecArray | null;
      while ((match = ruleRegex.exec(cssText)) !== null) {
        const selectors = match[1].split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
        const decls = parseInlineCssMap(match[2]);
        for (const sel of selectors) {
          bySelector.set(sel, { ...(bySelector.get(sel) || {}), ...decls });
        }
      }
      return;
    }
    for (const c of n.children) visit(c);
  };
  visit(node);
  return { bySelector };
}

function getEffectiveStyleMap(
  node: HtmlAstNode,
  sheet: ParsedStyleSheetRules
): Record<string, string> {
  const combined: Record<string, string> = {};
  const tagRule = sheet.bySelector.get(node.tag);
  if (tagRule) Object.assign(combined, tagRule);

  const classes = (node.attrs.class || '')
    .split(/\s+/)
    .map((c) => c.trim().toLowerCase())
    .filter(Boolean);
  for (const cls of classes) {
    const clsRule = sheet.bySelector.get(`.${cls}`);
    if (clsRule) Object.assign(combined, clsRule);
    const tagClsRule = sheet.bySelector.get(`${node.tag}.${cls}`);
    if (tagClsRule) Object.assign(combined, tagClsRule);
  }
  if (node.attrs.style) {
    Object.assign(combined, parseInlineCssMap(node.attrs.style));
  }
  return combined;
}

function headingLevelFromClassOrRole(node: HtmlAstNode): number | null {
  if (node.attrs.role === 'heading') {
    const rawLevel = parseInt(node.attrs['aria-level'] || '2', 10);
    if (Number.isFinite(rawLevel) && rawLevel >= 1) {
      return Math.min(4, Math.max(1, rawLevel));
    }
    return 2;
  }

  const cls = (node.attrs.class || '').toLowerCase();
  if (!cls) return null;
  if (/\b(?:mso)?title\b/.test(cls) && !/\bsubtitle\b/.test(cls)) return 1;
  if (/\b(?:mso)?subtitle\b/.test(cls)) return 2;
  const m = cls.match(/\b(?:mso)?heading[-_ ]?([1-6])\b/);
  if (m) {
    return Math.min(4, Math.max(1, Number(m[1])));
  }
  return null;
}

function inspectInlineFormatting(
  node: HtmlAstNode,
  sheet: ParsedStyleSheetRules
): {
  text: string;
  maxFontSizePt: number | null;
  isBold: boolean;
  isItalic: boolean;
  accentColor: string;
  hasLegacyPtOrOfficeFont: boolean;
} {
  let maxPt: number | null = null;
  let boldChars = 0;
  let italicChars = 0;
  let totalChars = 0;
  let accentColor = '';
  let hasLegacyPtOrOfficeFont = false;

  const walk = (
    cur: HtmlAstNode,
    inheritedPt: number | null,
    inheritedBold: boolean,
    inheritedItalic: boolean,
    inheritedColor: string
  ) => {
    if (cur.kind === 'text') {
      const len = cur.text.trim().length;
      if (len === 0) return;
      totalChars += len;
      if (inheritedPt !== null && (maxPt === null || inheritedPt > maxPt)) {
        maxPt = inheritedPt;
      }
      if (inheritedBold) boldChars += len;
      if (inheritedItalic) italicChars += len;
      if (!accentColor && inheritedColor && !isNeutralBlackColor(inheritedColor)) {
        accentColor = normalizeCssColorHex(inheritedColor);
      }
      return;
    }

    const css = getEffectiveStyleMap(cur, sheet);
    if (/pt\b/i.test(css['font-size'] || '') || /calibri|aptos|cambria|segoe/i.test(css['font-family'] || css.font || '')) {
      hasLegacyPtOrOfficeFont = true;
    }

    let nextPt = inheritedPt;
    const explicitPt = parseCssFontSizeToPt(css['font-size']);
    const shorthand = parseShorthandFont(css.font);
    if (explicitPt !== null) nextPt = explicitPt;
    else if (shorthand.fontSizePt !== undefined) nextPt = shorthand.fontSizePt;
    else if (cur.tag === 'font' && cur.attrs.size) {
      const sizeNum = parseInt(cur.attrs.size, 10);
      const fontTagMap: Record<number, number> = { 3: 12, 4: 13.5, 5: 18, 6: 24, 7: 36 };
      if (fontTagMap[sizeNum]) nextPt = fontTagMap[sizeNum];
    }

    const fw = (css['font-weight'] || '').toLowerCase();
    const fs = (css['font-style'] || '').toLowerCase();
    const nextBold =
      inheritedBold ||
      cur.tag === 'strong' ||
      cur.tag === 'b' ||
      fw === 'bold' ||
      fw === 'bolder' ||
      Number(fw) >= 600 ||
      Boolean(shorthand.isBold);
    const nextItalic =
      inheritedItalic || cur.tag === 'em' || cur.tag === 'i' || fs === 'italic' || Boolean(shorthand.isItalic);
    const nextColor = css.color || cur.attrs.color || inheritedColor;

    for (const child of cur.children) {
      walk(child, nextPt, nextBold, nextItalic, nextColor);
    }
  };

  walk(node, null, false, false, '');
  const text = collectNodeText(node, true).replace(/\u00a0/g, ' ').trim();
  return {
    text,
    maxFontSizePt: maxPt,
    isBold: totalChars > 0 && boldChars >= totalChars * 0.75,
    isItalic: totalChars > 0 && italicChars >= totalChars * 0.75,
    accentColor,
    hasLegacyPtOrOfficeFont,
  };
}

function serializeHtmlAstNode(node: HtmlAstNode): string {
  if (node.kind === 'text') return escapeHtml(node.text);
  if (node.tag === 'root') return node.children.map(serializeHtmlAstNode).join('');

  const attrStr = Object.entries(node.attrs)
    .map(([k, v]) => ` ${k}="${escapeHtml(v)}"`)
    .join('');

  if (VOID_HTML_TAGS.has(node.tag)) {
    return `<${node.tag}${attrStr} />`;
  }
  const inner = node.children.map(serializeHtmlAstNode).join('');
  return `<${node.tag}${attrStr}>${inner}</${node.tag}>`;
}

function foldOrphanSublistsIntoPrevLi(node: HtmlAstNode): void {
  if (node.kind !== 'element') return;
  for (const ch of node.children) {
    foldOrphanSublistsIntoPrevLi(ch);
  }
  if (node.tag === 'ul' || node.tag === 'ol') {
    const folded: HtmlAstNode[] = [];
    let lastLi: HtmlAstNode | null = null;
    for (const ch of node.children) {
      if (ch.kind === 'element' && ch.tag === 'li') {
        folded.push(ch);
        lastLi = ch;
      } else if (ch.kind === 'element' && (ch.tag === 'ul' || ch.tag === 'ol') && lastLi) {
        lastLi.children.push(ch);
      } else if (ch.kind === 'text' && !ch.text.trim()) {
        // drop inter-item formatting whitespace inside <ul>/<ol>
      } else {
        folded.push(ch);
      }
    }
    node.children = folded;
  }
}

function stripLeadingListSpacerInPlace(nodes: HtmlAstNode[]): void {
  let trimmedFirstText = false;
  const cleanWalk = (list: HtmlAstNode[]): HtmlAstNode[] => {
    const out: HtmlAstNode[] = [];
    for (const ch of list) {
      if (ch.kind === 'element') {
        const rawStyle = ch.attrs.style || '';
        if (
          (ch.tag === 'span' || ch.tag === 'font') &&
          /mso-list\s*:\s*ignore|mso-tab-count/i.test(rawStyle)
        ) {
          continue;
        }
        ch.children = cleanWalk(ch.children);
        out.push(ch);
        if (!trimmedFirstText && collectNodeText(ch, true).trim().length > 0) {
          trimmedFirstText = true;
        }
      } else if (ch.kind === 'text') {
        if (!trimmedFirstText) {
          const cleaned = ch.text.replace(/^[\t]+|^(?:\u00a0[ \t]*){2,}/, '');
          ch.text = cleaned;
          if (cleaned.trim().length > 0) {
            trimmedFirstText = true;
          }
          if (cleaned.length === 0) continue;
        }
        out.push(ch);
      }
    }
    return out;
  };
  const next = cleanWalk(nodes);
  nodes.splice(0, nodes.length, ...next);
}

function stripBlockIndentAttrsInLi(attrs: Record<string, string>): Record<string, string> {
  const next = { ...attrs };
  delete next['data-indent'];
  if (next.style) {
    const map = parseInlineCssMap(next.style);
    delete map['margin-left'];
    delete map['mso-margin-left-alt'];
    delete map['padding-left'];
    delete map['text-indent'];
    const serialized = serializeInlineCssMap(map);
    if (serialized) next.style = serialized;
    else delete next.style;
  }
  return next;
}

/**
 * Normalizes clipboard HTML (especially from Microsoft OneNote Desktop/Web/Mac)
 * so heading hierarchy levels (H1..H4), inline accents, and indentation are preserved on paste.
 */
export function normalizePastedClipboardHtml(rawHtml: string): string {
  if (!rawHtml || !rawHtml.trim()) return rawHtml;

  const strippedMetaHtml = rawHtml
    .replace(/<!DOCTYPE[^>]*>/gi, '')
    .replace(/<\?[\s\S]*?\?>/gi, '');

  const ast = parseHtmlToAst(strippedMetaHtml);
  foldOrphanSublistsIntoPrevLi(ast);
  const sheet = extractCssStyleRulesFromAst(ast);
  const isMicrosoftSignature =
    /onenote|urn:schemas-microsoft-com:office|calibri|aptos|mso-|heading[1-6]|border-width:\s*100%/i.test(
      strippedMetaHtml
    );

  // Detect whether fragment uses macOS Cocoa 1pt=1px px sizing (e.g. 11px body, 12/14/16/20px headings)
  const sizeCharCounts = new Map<number, number>();
  const headingSizesSeen = new Set<number>();
  let sawPxSizes = false;
  let minRawPx = Infinity;
  let maxRawPx = 0;

  const inspectRawPx = (n: HtmlAstNode) => {
    if (n.kind !== 'element') return;
    const css = getEffectiveStyleMap(n, sheet);
    const fsVal = css['font-size'] || '';
    const fontVal = css.font || '';
    const pxMatch = (fsVal || fontVal).match(/(\d+(?:\.\d+)?|\.\d+)\s*px\b/i);
    if (pxMatch) {
      const px = Number(pxMatch[1]);
      if (Number.isFinite(px) && px > 0) {
        sawPxSizes = true;
        if (px < minRawPx) minRawPx = px;
        if (px > maxRawPx) maxRawPx = px;
      }
    }
    for (const c of n.children) inspectRawPx(c);
  };
  inspectRawPx(ast);

  const scanSizes = (n: HtmlAstNode, insideSkipBlock: boolean) => {
    if (n.kind !== 'element') return;
    if (SKIPPED_PASTE_TAGS.has(n.tag)) return;
    const nextSkip =
      insideSkipBlock || ['blockquote', 'pre', 'code'].includes(n.tag);

    if (!nextSkip && (n.tag === 'p' || n.tag === 'div')) {
      const hasChildBlock = n.children.some(
        (c) => c.kind === 'element' && PASTE_BLOCK_TAGS.has(c.tag)
      );
      if (!hasChildBlock) {
        const info = inspectInlineFormatting(n, sheet);
        if (info.text.length > 0 && info.maxFontSizePt !== null) {
          const roundedPt = Math.round(info.maxFontSizePt * 2) / 2;
          if (roundedPt >= 15.5) headingSizesSeen.add(roundedPt);
          sizeCharCounts.set(roundedPt, (sizeCharCounts.get(roundedPt) || 0) + info.text.length);
        }
      }
    } else if (!nextSkip && n.tag === 'li') {
      const leadingInline: HtmlAstNode[] = [];
      for (const ch of n.children) {
        if (ch.kind === 'element' && PASTE_BLOCK_TAGS.has(ch.tag)) break;
        leadingInline.push(ch);
      }
      if (leadingInline.length > 0) {
        const syntheticLi: HtmlAstNode = {
          kind: 'element',
          tag: 'p',
          attrs: n.attrs,
          text: '',
          children: leadingInline,
        };
        const info = inspectInlineFormatting(syntheticLi, sheet);
        if (info.text.length > 0 && info.maxFontSizePt !== null) {
          const roundedPt = Math.round(info.maxFontSizePt * 2) / 2;
          if (roundedPt >= 15.5) headingSizesSeen.add(roundedPt);
          sizeCharCounts.set(roundedPt, (sizeCharCounts.get(roundedPt) || 0) + info.text.length);
        }
      }
    }
    for (const c of n.children) scanSizes(c, nextSkip);
  };
  scanSizes(ast, false);

  let rawDominantBodyPt = 11;
  let dominantChars = -1;
  for (const [pt, count] of sizeCharCounts.entries()) {
    if (pt <= 13 && count > dominantChars) {
      dominantChars = count;
      rawDominantBodyPt = pt;
    }
  }

  const useCocoaPxAsPtScale =
    sawPxSizes &&
    (rawDominantBodyPt <= 9.5 ||
      (isMicrosoftSignature && minRawPx <= 12.5 && maxRawPx <= 22));
  const ptScale = useCocoaPxAsPtScale ? 4 / 3 : 1;
  const dominantBodyPt = rawDominantBodyPt * ptScale;

  const effectiveHeadingSizes = Array.from(headingSizesSeen).map((pt) => pt * ptScale);
  if (useCocoaPxAsPtScale) {
    for (const pt of sizeCharCounts.keys()) {
      const scaled = pt * ptScale;
      if (scaled >= 15.5) effectiveHeadingSizes.push(scaled);
    }
  }
  const hasPageTitleAndSubHeadings =
    effectiveHeadingSizes.some((pt) => pt >= 19) &&
    effectiveHeadingSizes.some((pt) => pt >= 15.5 && pt < 19);

  const mapFontPtToHeadingLevel = (
    rawPt: number | null,
    info: ReturnType<typeof inspectInlineFormatting>
  ): number | null => {
    if (info.text.length === 0 || info.text.length > 220) return null;
    const pt = rawPt !== null ? rawPt * ptScale : null;

    if (pt !== null) {
      if (hasPageTitleAndSubHeadings) {
        if (pt >= 19) return 1;
        if (pt >= 15.2) return 2;
        if (pt >= 13.2) return 3;
        if (pt >= 11.6 && (info.isBold || ONENOTE_ACCENT_HEADING_COLORS.has(info.accentColor))) {
          return 4;
        }
      } else {
        if (pt >= 15.2) return 1;
        if (pt >= 13.2) return 2;
        if (
          pt >= 11.6 &&
          (pt > dominantBodyPt + 0.6 ||
            info.isBold ||
            ONENOTE_ACCENT_HEADING_COLORS.has(info.accentColor) ||
            ((isMicrosoftSignature || info.hasLegacyPtOrOfficeFont) && info.accentColor !== ''))
        ) {
          return 3;
        }
      }
    }

    // OneNote Heading 4 signature: ~11pt with accent heading blue & italic/bold short line
    if (
      (isMicrosoftSignature || info.hasLegacyPtOrOfficeFont) &&
      ONENOTE_ACCENT_HEADING_COLORS.has(info.accentColor) &&
      (info.isItalic || info.isBold) &&
      info.text.length <= 120 &&
      !/[.!?]$/.test(info.text)
    ) {
      return 4;
    }

    return null;
  };

  const isSingleColumnBorderlessLayoutTable = (tableNode: HtmlAstNode): boolean => {
    if (tableNode.tag !== 'table') return false;
    const borderAttr = (tableNode.attrs.border || '').trim();
    const css = getEffectiveStyleMap(tableNode, sheet);
    const hasVisibleBorder =
      (borderAttr !== '' && borderAttr !== '0') ||
      Boolean(css.border && !/none|0px/i.test(css.border));
    if (hasVisibleBorder) return false;

    const rows: HtmlAstNode[] = [];
    const collectRows = (n: HtmlAstNode) => {
      for (const ch of n.children) {
        if (ch.kind !== 'element') continue;
        if (ch.tag === 'tr') rows.push(ch);
        else if (ch.tag === 'tbody' || ch.tag === 'thead' || ch.tag === 'tfoot') collectRows(ch);
      }
    };
    collectRows(tableNode);
    if (rows.length === 0) return false;
    return rows.every((tr) => {
      const cells = tr.children.filter(
        (c) => c.kind === 'element' && (c.tag === 'td' || c.tag === 'th')
      );
      const hasTh = cells.some((c) => c.tag === 'th');
      return !hasTh && cells.length <= 1;
    });
  };

  const extractTableLayoutChildren = (tableNode: HtmlAstNode): HtmlAstNode[] => {
    const out: HtmlAstNode[] = [];
    const walk = (n: HtmlAstNode) => {
      for (const ch of n.children) {
        if (ch.kind !== 'element') continue;
        if (ch.tag === 'td') out.push(...ch.children);
        else if (['tr', 'tbody', 'thead', 'tfoot'].includes(ch.tag)) walk(ch);
      }
    };
    walk(tableNode);
    return out;
  };

  const transformNode = (
    node: HtmlAstNode,
    inheritedDivIndent: number,
    insideRestrictedBlock: boolean,
    insideHeading: boolean,
    insideListItem = false
  ): HtmlAstNode[] => {
    if (node.kind === 'text') return [node];
    if (SKIPPED_PASTE_TAGS.has(node.tag) || node.tag === 'o:p') {
      return [];
    }

    const css = getEffectiveStyleMap(node, sheet);
    const marginLeftPx =
      parseCssLengthToPx(css['margin-left']) ??
      parseCssLengthToPx(css['mso-margin-left-alt']) ??
      (!['li', 'td', 'th'].includes(node.tag) ? parseCssLengthToPx(css['padding-left']) : null);
    const ownCssIndent =
      !insideListItem && marginLeftPx !== null && marginLeftPx >= 16
        ? Math.min(6, Math.max(1, Math.round(marginLeftPx / 32)))
        : 0;
    const explicitAttrIndent =
      !insideListItem && node.attrs['data-indent']
        ? parseInt(node.attrs['data-indent'], 10) || 0
        : 0;
    const totalIndent = insideListItem
      ? 0
      : Math.min(6, Math.max(explicitAttrIndent, ownCssIndent + inheritedDivIndent));

    // Unwrap single-column borderless OneNote layout tables
    if (isSingleColumnBorderlessLayoutTable(node)) {
      return extractTableLayoutChildren(node).flatMap((c) =>
        transformNode(c, totalIndent, insideRestrictedBlock, false, insideListItem)
      );
    }

    // Unwrap structural OneNote container divs (preserve callouts / details / toggle divs)
    const dataType = (node.attrs['data-type'] || '').toLowerCase();
    if (
      (node.tag === 'div' ||
        node.tag === 'section' ||
        node.tag === 'article' ||
        node.tag === 'body' ||
        node.tag === 'html') &&
      dataType !== 'callout' &&
      dataType !== 'details' &&
      dataType !== 'detailscontent'
    ) {
      const roleHeading = headingLevelFromClassOrRole(node);
      if (roleHeading) {
        const nextAttrs: Record<string, string> = {};
        if (totalIndent > 0 && !insideListItem) nextAttrs['data-indent'] = String(totalIndent);
        const unwrapped: HtmlAstNode[] = [];
        for (const ch of node.children) {
          if (ch.kind === 'element' && (ch.tag === 'p' || ch.tag === 'div')) {
            unwrapped.push(
              ...ch.children.flatMap((gc) => transformNode(gc, 0, true, true, insideListItem))
            );
          } else {
            unwrapped.push(...transformNode(ch, 0, true, true, insideListItem));
          }
        }
        return [{ kind: 'element', tag: `h${roleHeading}`, attrs: nextAttrs, text: '', children: unwrapped }];
      }

      const hasChildBlocks = node.children.some(
        (c) => c.kind === 'element' && PASTE_BLOCK_TAGS.has(c.tag)
      );
      if (hasChildBlocks || node.tag === 'body' || node.tag === 'html') {
        return node.children.flatMap((c) =>
          transformNode(c, totalIndent, insideRestrictedBlock, false, insideListItem)
        );
      }
    }

    const nextRestricted =
      insideRestrictedBlock || ['blockquote', 'pre', 'code'].includes(node.tag);

    // Handle <li> with direct inline heading text (e.g. OneNote Windows/Edge `<li><span style="font-size:16pt">...</span><ul>...</ul></li>`)
    if (node.tag === 'li') {
      const leadingInline: HtmlAstNode[] = [];
      let splitIdx = 0;
      while (splitIdx < node.children.length) {
        const ch = node.children[splitIdx];
        if (ch.kind === 'element' && PASTE_BLOCK_TAGS.has(ch.tag)) break;
        leadingInline.push(ch);
        splitIdx += 1;
      }
      const trailingBlocks = node.children
        .slice(splitIdx)
        .flatMap((c) => transformNode(c, 0, nextRestricted, false, true));

      let leadingBlock: HtmlAstNode[] = [];
      if (leadingInline.length > 0) {
        const syntheticInlineHolder: HtmlAstNode = {
          kind: 'element',
          tag: 'p',
          attrs: node.attrs,
          text: '',
          children: leadingInline,
        };
        const roleOrClassLevel = headingLevelFromClassOrRole(node);
        const info = inspectInlineFormatting(syntheticInlineHolder, sheet);
        const promotedLevel =
          roleOrClassLevel ??
          (!insideRestrictedBlock ? mapFontPtToHeadingLevel(info.maxFontSizePt, info) : null);
        const transformedInlines = leadingInline.flatMap((c) =>
          transformNode(c, 0, nextRestricted, promotedLevel !== null, true)
        );
        stripLeadingListSpacerInPlace(transformedInlines);
        if (promotedLevel !== null) {
          leadingBlock = [
            {
              kind: 'element',
              tag: `h${promotedLevel}`,
              attrs: {},
              text: '',
              children: transformedInlines,
            },
          ];
        } else if (info.text.length > 0 || trailingBlocks.length === 0) {
          leadingBlock = [
            {
              kind: 'element',
              tag: 'p',
              attrs: {},
              text: '',
              children: transformedInlines,
            },
          ];
        }
      } else if (
        trailingBlocks.length > 0 &&
        trailingBlocks[0].kind === 'element' &&
        /^(?:p|div|h[1-6])$/.test(trailingBlocks[0].tag)
      ) {
        stripLeadingListSpacerInPlace(trailingBlocks[0].children);
      }

      const liAttrs: Record<string, string> = {};
      if (node.attrs['data-type']) liAttrs['data-type'] = node.attrs['data-type'];
      if (node.attrs['data-checked']) liAttrs['data-checked'] = node.attrs['data-checked'];
      if (node.attrs['data-collapsed'] === 'true') liAttrs['data-collapsed'] = 'true';
      return [
        {
          kind: 'element',
          tag: 'li',
          attrs: liAttrs,
          text: '',
          children: [...leadingBlock, ...trailingBlocks],
        },
      ];
    }

    // Strip black color declarations so dark mode stays legible, and normalize span styles
    if (node.tag === 'span' || node.tag === 'font') {
      if (/mso-list\s*:\s*ignore|mso-tab-count/i.test(node.attrs.style || '')) {
        return [];
      }
      const nextAttrs: Record<string, string> = { ...node.attrs };
      const cleanCss = { ...css };
      if (isNeutralBlackColor(cleanCss.color)) delete cleanCss.color;
      delete cleanCss['font-size'];
      delete cleanCss['font-family'];
      delete cleanCss.font;
      if (insideHeading && cleanCss['font-weight'] && /^(normal|400|lighter)$/i.test(cleanCss['font-weight'])) {
        delete cleanCss['font-weight'];
      }
      if (node.tag === 'font') {
        if (nextAttrs.color && !isNeutralBlackColor(nextAttrs.color)) {
          cleanCss.color = nextAttrs.color;
        }
        delete nextAttrs.size;
        delete nextAttrs.face;
        delete nextAttrs.color;
      }
      const nextStyle = serializeInlineCssMap(cleanCss);
      if (nextStyle) nextAttrs.style = nextStyle;
      else delete nextAttrs.style;

      const children = node.children.flatMap((c) =>
        transformNode(c, 0, nextRestricted, insideHeading, insideListItem)
      );
      return [{ kind: 'element', tag: 'span', attrs: nextAttrs, text: '', children }];
    }

    // Explicit semantic heading H1..H6 (map H5/H6 -> H4 and unwrap nested single <p>/<div>)
    if (/^h[1-6]$/.test(node.tag)) {
      const level = Math.min(4, Math.max(1, Number(node.tag[1])));
      const unwrappedChildren: HtmlAstNode[] = [];
      for (const ch of node.children) {
        if (ch.kind === 'element' && (ch.tag === 'p' || ch.tag === 'div')) {
          unwrappedChildren.push(
            ...ch.children.flatMap((gc) => transformNode(gc, 0, true, true, insideListItem))
          );
        } else {
          unwrappedChildren.push(...transformNode(ch, 0, true, true, insideListItem));
        }
      }
      const nextAttrs: Record<string, string> = {};
      if (totalIndent > 0 && !insideListItem) nextAttrs['data-indent'] = String(totalIndent);
      if (node.attrs['data-collapsed'] === 'true') nextAttrs['data-collapsed'] = 'true';
      return [
        {
          kind: 'element',
          tag: `h${level}`,
          attrs: nextAttrs,
          text: '',
          children: unwrappedChildren,
        },
      ];
    }

    // Paragraph or single-line leaf block div: detect heading level by class/role/font size
    if (node.tag === 'p' || node.tag === 'div') {
      const roleOrClassLevel = headingLevelFromClassOrRole(node);
      let promotedLevel = roleOrClassLevel;
      if (promotedLevel === null && !insideRestrictedBlock) {
        const info = inspectInlineFormatting(node, sheet);
        promotedLevel = mapFontPtToHeadingLevel(info.maxFontSizePt, info);
      }

      let nextAttrs: Record<string, string> = insideListItem
        ? stripBlockIndentAttrsInLi(node.attrs)
        : { ...node.attrs };
      if (totalIndent > 0 && !insideListItem) nextAttrs['data-indent'] = String(totalIndent);
      const isHeading = promotedLevel !== null;
      const children = node.children.flatMap((c) =>
        transformNode(c, 0, nextRestricted, isHeading, insideListItem)
      );
      if (!insideListItem && /\bmso-?list/i.test(`${node.attrs.class || ''} ${node.attrs.style || ''}`)) {
        stripLeadingListSpacerInPlace(children);
        nextAttrs = stripBlockIndentAttrsInLi(nextAttrs);
        if (totalIndent > 0) nextAttrs['data-indent'] = String(totalIndent);
      }

      if (promotedLevel !== null) {
        const cleanHeadingAttrs: Record<string, string> = {};
        if (totalIndent > 0 && !insideListItem) cleanHeadingAttrs['data-indent'] = String(totalIndent);
        return [
          {
            kind: 'element',
            tag: `h${promotedLevel}`,
            attrs: cleanHeadingAttrs,
            text: '',
            children,
          },
        ];
      }

      return [
        {
          kind: 'element',
          tag: node.tag,
          attrs: nextAttrs,
          text: '',
          children,
        },
      ];
    }

    const nextAttrs = insideListItem ? stripBlockIndentAttrsInLi(node.attrs) : { ...node.attrs };
    if (
      totalIndent > 0 &&
      !insideListItem &&
      ['ul', 'ol', 'blockquote', 'pre'].includes(node.tag) &&
      !insideRestrictedBlock
    ) {
      nextAttrs['data-indent'] = String(totalIndent);
    }

    return [
      {
        ...node,
        attrs: nextAttrs,
        children: node.children.flatMap((c) =>
          transformNode(c, 0, nextRestricted, insideHeading, insideListItem)
        ),
      },
    ];
  };

  let normalizedChildren = ast.children.flatMap((c) => transformNode(c, 0, false, false));

  // If clipboard fragment was an inline-only selection (e.g. a bare <span> heading without <p> wrapper),
  // wrap it in <h1..h4> if its inline formatting matches a heading tier.
  const hasAnyBlockElement = normalizedChildren.some(
    (c) => c.kind === 'element' && PASTE_BLOCK_TAGS.has(c.tag)
  );
  if (!hasAnyBlockElement && normalizedChildren.length > 0) {
    const syntheticWrap: HtmlAstNode = {
      kind: 'element',
      tag: 'p',
      attrs: {},
      text: '',
      children: ast.children,
    };
    const info = inspectInlineFormatting(syntheticWrap, sheet);
    const promoted = mapFontPtToHeadingLevel(info.maxFontSizePt, info);
    if (promoted !== null) {
      normalizedChildren = [
        {
          kind: 'element',
          tag: `h${promoted}`,
          attrs: {},
          text: '',
          children: normalizedChildren,
        },
      ];
    }
  }

  const normalizedRoot: HtmlAstNode = {
    kind: 'element',
    tag: 'root',
    attrs: {},
    text: '',
    children: normalizedChildren,
  };

  return convertLegacyDetailsToOutlinerHtml(serializeHtmlAstNode(normalizedRoot));
}

/**
 * Losslessly migrates legacy `<details><summary>...</summary><div data-type="detailsContent">...</div></details>`
 * blocks (including nested ones) into unified Outliner blocks (`<p><strong>...</strong></p>` + indented children),
 * preserving collapsed state via `data-collapsed="true"` when `<details>` was closed.
 */
export function convertLegacyDetailsToOutlinerHtml(html: string): string {
  if (!html || !/<details\b|data-type\s*=\s*["']details["']/i.test(html)) {
    return html;
  }

  const ast = parseHtmlToAst(html);

  const applyIndentOffset = (node: HtmlAstNode, addIndent: number): HtmlAstNode => {
    if (node.kind !== 'element' || addIndent <= 0) return node;
    const indentable = new Set([
      'p',
      'h1',
      'h2',
      'h3',
      'h4',
      'h5',
      'h6',
      'ul',
      'ol',
      'blockquote',
      'pre',
      'table',
      'div',
    ]);
    if (!indentable.has(node.tag)) return node;
    const current = node.attrs['data-indent'] ? parseInt(node.attrs['data-indent'], 10) || 0 : 0;
    const nextIndent = Math.min(6, Math.max(1, current + addIndent));
    const nextAttrs: Record<string, string> = { ...node.attrs, 'data-indent': String(nextIndent) };
    const styleMap = parseInlineCssMap(nextAttrs.style || '');
    styleMap['margin-left'] = `${nextIndent * 24}px`;
    nextAttrs.style = serializeInlineCssMap(styleMap);
    return { ...node, attrs: nextAttrs };
  };

  const transformNodes = (nodes: HtmlAstNode[], extraIndent: number): HtmlAstNode[] => {
    const out: HtmlAstNode[] = [];
    for (const node of nodes) {
      if (node.kind !== 'element') {
        out.push(node);
        continue;
      }
      const isDetails =
        node.tag === 'details' ||
        (node.tag === 'div' && (node.attrs['data-type'] || '').toLowerCase() === 'details');
      if (!isDetails) {
        const transformedChild = {
          ...node,
          children:
            node.tag === 'li'
              ? node.children
              : transformNodes(node.children, 0),
        };
        out.push(applyIndentOffset(transformedChild, extraIndent));
        continue;
      }

      const isOpen =
        Object.prototype.hasOwnProperty.call(node.attrs, 'open') ||
        /\bis-open\b/i.test(node.attrs.class || '');
      const ownIndent = node.attrs['data-indent'] ? parseInt(node.attrs['data-indent'], 10) || 0 : 0;
      const baseIndent = Math.min(6, ownIndent + extraIndent);

      let summaryChildren: HtmlAstNode[] = [];
      let contentNodes: HtmlAstNode[] = [];

      const collectFromDetails = (children: HtmlAstNode[]) => {
        for (const ch of children) {
          if (ch.kind !== 'element') continue;
          if (ch.tag === 'button') continue;
          if (ch.tag === 'summary') {
            summaryChildren = ch.children;
          } else if (
            ch.tag === 'div' &&
            (ch.attrs['data-type'] || '').toLowerCase() === 'detailscontent'
          ) {
            contentNodes.push(...ch.children);
          } else if (ch.tag === 'div' && !ch.attrs['data-type']) {
            collectFromDetails(ch.children);
          } else {
            contentNodes.push(ch);
          }
        }
      };
      collectFromDetails(node.children);

      const headerAttrs: Record<string, string> = {};
      if (baseIndent > 0) {
        headerAttrs['data-indent'] = String(baseIndent);
        headerAttrs.style = `margin-left:${baseIndent * 24}px`;
      }
      if (!isOpen) {
        headerAttrs['data-collapsed'] = 'true';
      }
      const hasStrong =
        summaryChildren.length === 1 &&
        summaryChildren[0].kind === 'element' &&
        (summaryChildren[0].tag === 'strong' || summaryChildren[0].tag === 'b');
      const headerInline: HtmlAstNode[] =
        summaryChildren.length === 0
          ? []
          : hasStrong
          ? summaryChildren
          : [{ kind: 'element', tag: 'strong', attrs: {}, text: '', children: summaryChildren }];

      out.push({
        kind: 'element',
        tag: 'p',
        attrs: headerAttrs,
        text: '',
        children: headerInline,
      });

      const migratedBody = transformNodes(contentNodes, baseIndent + 1);
      if (migratedBody.length > 0) {
        out.push(...migratedBody);
      } else {
        const emptyIndent = Math.min(6, baseIndent + 1);
        out.push({
          kind: 'element',
          tag: 'p',
          attrs: {
            'data-indent': String(emptyIndent),
            style: `margin-left:${emptyIndent * 24}px`,
          },
          text: '',
          children: [],
        });
      }
    }
    return out;
  };

  ast.children = transformNodes(ast.children, 0);
  return serializeHtmlAstNode(ast);
}

export function repairLegacyListIndentationInNoteHtml(html: string): string {
  if (
    !html ||
    !/<li[\s>]/i.test(html) ||
    !/(?:data-indent=|margin-left|padding-left|text-indent|mso-list|mso-tab-count|\t|(?:&nbsp;|\u00a0){2,}|<\/li>\s*<(?:ul|ol)\b)/i.test(
      html
    )
  ) {
    return html;
  }

  const ast = parseHtmlToAst(html);
  foldOrphanSublistsIntoPrevLi(ast);

  const cleanWalk = (node: HtmlAstNode, insideLi: boolean) => {
    if (node.kind !== 'element') return;
    if (
      insideLi &&
      (node.tag === 'p' ||
        node.tag === 'div' ||
        node.tag === 'ul' ||
        node.tag === 'ol' ||
        /^h[1-6]$/.test(node.tag))
    ) {
      node.attrs = stripBlockIndentAttrsInLi(node.attrs);
    }
    if (node.tag === 'li') {
      let cleanedFirstHeader = false;
      for (const ch of node.children) {
        if (
          !cleanedFirstHeader &&
          ch.kind === 'element' &&
          (ch.tag === 'p' || ch.tag === 'div' || /^h[1-6]$/.test(ch.tag))
        ) {
          stripLeadingListSpacerInPlace(ch.children);
          cleanedFirstHeader = true;
        }
        cleanWalk(ch, true);
      }
      return;
    }
    for (const ch of node.children) {
      cleanWalk(ch, insideLi);
    }
  };

  cleanWalk(ast, false);
  return serializeHtmlAstNode(ast);
}

/**
 * Repairs legacy statusComments color tokens (`{c:#HEX}...{/c}` or `{color:#HEX}...{/color}`)
 * and heals legacy list-item inner indentation/tab artifacts in a FreeNote's `contentHtml`.
 */
export function repairLegacyColorTokensInNoteHtml(html: string): string {
  if (!html) return html;
  let out = repairLegacyListIndentationInNoteHtml(convertLegacyDetailsToOutlinerHtml(html));
  if (!/\{(?:c|color):#[0-9a-fA-F]{3,6}\}|\{\/(?:c|color)\}/i.test(out)) {
    return out;
  }
  let prev = '';
  let guard = 0;
  while (out !== prev && guard < 10) {
    prev = out;
    guard += 1;
    out = out.replace(
      /\{(?:c|color):(#[0-9a-fA-F]{3,6})\}([\s\S]*?)\{\/(?:c|color)\}/gi,
      (_m, hex: string, inner: string) =>
        `<span style="color:${escapeHtml(hex)}">${inner}</span>`
    );
  }
  // Remove any malformed/unclosed orphan legacy color delimiters
  out = out.replace(/\{(?:c|color):#[0-9a-fA-F]{3,6}\}/gi, '').replace(/\{\/(?:c|color)\}/gi, '');
  return out;
}

/**
 * Converts legacy statusComments markdown text (`**bold**`, `*italic*`, `~~strike~~`,
 * `` `code` ``, `{c:#hex}...{/c}`, `{color:#hex}...{/color}`, `- bullets`, `1. ordered`) into clean TipTap HTML.
 */
function legacyInlineMarkdownToHtml(raw: string): string {
  const tokenRegex =
    /(\{(?:c|color):(#[0-9a-fA-F]{3,6})\}([\s\S]*?)\{\/(?:c|color)\}|\*\*([^*]+)\*\*|~~([^~]+)~~|`([^`]+)`|\*([^*]+)\*)/gi;
  let out = '';
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(raw)) !== null) {
    if (match.index > lastIdx) {
      out += escapeHtml(raw.slice(lastIdx, match.index));
    }
    if (match[2] && match[3] !== undefined) {
      out += `<span style="color:${escapeHtml(match[2])}">${legacyInlineMarkdownToHtml(match[3])}</span>`;
    } else if (match[4] !== undefined) {
      out += `<strong>${legacyInlineMarkdownToHtml(match[4])}</strong>`;
    } else if (match[5] !== undefined) {
      out += `<s>${legacyInlineMarkdownToHtml(match[5])}</s>`;
    } else if (match[6] !== undefined) {
      out += `<code>${escapeHtml(match[6])}</code>`;
    } else if (match[7] !== undefined) {
      out += `<em>${legacyInlineMarkdownToHtml(match[7])}</em>`;
    }
    lastIdx = match.index + match[0].length;
  }
  if (lastIdx < raw.length) {
    out += escapeHtml(raw.slice(lastIdx));
  }
  return out;
}

export function statusMarkdownToNoteHtml(rawMarkdown: string): string {
  const trimmed = (rawMarkdown || '').trim();
  if (!trimmed) return '<p></p>';
  const lines = trimmed.split(/\r?\n/);
  const parts: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i += 1;
      continue;
    }
    const ulMatch = line.match(/^(\s*)[-•*]\s+(.*)$/);
    if (ulMatch) {
      const itemsHtml: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)[-•*]\s+(.*)$/);
        if (!m) break;
        itemsHtml.push(`<li><p>${legacyInlineMarkdownToHtml(m[2])}</p></li>`);
        i += 1;
      }
      parts.push(`<ul>${itemsHtml.join('')}</ul>`);
      continue;
    }
    const olMatch = line.match(/^(\s*)\d+\.\s+(.*)$/);
    if (olMatch) {
      const itemsHtml: string[] = [];
      while (i < lines.length) {
        const m = lines[i].match(/^(\s*)\d+\.\s+(.*)$/);
        if (!m) break;
        itemsHtml.push(`<li><p>${legacyInlineMarkdownToHtml(m[2])}</p></li>`);
        i += 1;
      }
      parts.push(`<ol>${itemsHtml.join('')}</ol>`);
      continue;
    }
    const indentSpaces = line.match(/^(\s*)/)?.[1].length ?? 0;
    const indentLevel = Math.min(6, Math.floor(indentSpaces / 2));
    const body = line.trim();
    if (indentLevel > 0) {
      parts.push(
        `<p data-indent="${indentLevel}" style="margin-left: ${indentLevel * 24}px">${legacyInlineMarkdownToHtml(body)}</p>`
      );
    } else {
      parts.push(`<p>${legacyInlineMarkdownToHtml(body)}</p>`);
    }
    i += 1;
  }
  return parts.length > 0 ? parts.join('') : '<p></p>';
}

export function statusCommentsToNoteHtml(comments?: StatusComment[]): string {
  const unified = getUnifiedStatusNote(comments);
  if (!unified.text) return '<p></p>';
  return statusMarkdownToNoteHtml(unified.text);
}

export function getLinkedEntityLookupKey(
  entityType: FreeNoteLinkedEntityType,
  entityId: string
): string {
  return `${entityType}:${entityId}`;
}

export function buildLinkedNoteLookupMap(notes: readonly FreeNote[]): Map<string, FreeNote> {
  const map = new Map<string, FreeNote>();
  for (const n of notes) {
    map.set(n.id, n);
    if (n.linkedEntity) {
      map.set(getLinkedEntityLookupKey(n.linkedEntity.entityType, n.linkedEntity.entityId), n);
    }
  }
  return map;
}

export function resolveLinkedNoteForEntity(
  notesOrMap: readonly FreeNote[] | Map<string, FreeNote> | undefined,
  entityType: FreeNoteLinkedEntityType,
  entityId: string,
  linkedNoteId?: string
): FreeNote | undefined {
  if (!notesOrMap) return undefined;
  const isOwnedByOtherEntity = (note: FreeNote): boolean =>
    Boolean(
      note.linkedEntity &&
        (note.linkedEntity.entityType !== entityType || note.linkedEntity.entityId !== entityId)
    );
  if (notesOrMap instanceof Map) {
    if (linkedNoteId) {
      const byId = notesOrMap.get(linkedNoteId);
      if (byId && !isOwnedByOtherEntity(byId)) return byId;
    }
    return notesOrMap.get(getLinkedEntityLookupKey(entityType, entityId));
  }
  if (linkedNoteId) {
    const byId = notesOrMap.find((n) => n.id === linkedNoteId);
    if (byId && !isOwnedByOtherEntity(byId)) return byId;
  }
  return notesOrMap.find(
    (n) => n.linkedEntity?.entityType === entityType && n.linkedEntity?.entityId === entityId
  );
}

export function buildDefaultLinkedNoteId(
  entityType: FreeNoteLinkedEntityType,
  entityId: string
): string {
  return `note-seg-${entityType}-${entityId}`;
}

export interface LegacySeguimientoMigrationResult {
  migratedCount: number;
  createdNotes: FreeNote[];
  nextReleases: Release[];
  nextProjects: GanttProject[];
  nextItems: GanttItem[];
}

function mergeLegacyTextIntoNoteHtml(existingHtml: string, legacyText?: string): string {
  const trimmed = (legacyText || '').trim();
  if (!trimmed) return existingHtml;
  const existingPlain = extractPlainTextFromNoteHtml(existingHtml).trim();
  if (existingPlain && existingPlain.toLowerCase().includes(trimmed.toLowerCase())) {
    return existingHtml;
  }
  const legacyHtml = statusMarkdownToNoteHtml(trimmed);
  if (!existingPlain && !existingHtml.includes('<table') && !existingHtml.includes('<details')) {
    return legacyHtml;
  }
  return `${legacyHtml}${existingHtml}`;
}

/**
 * Ensures every planning element (Release, Project, Task/Milestone) has a linked FreeNote page
 * and losslessly migrates legacy `statusComments`, `project.description`, and `item.notes`
 * into that single linked FreeNote, clearing legacy fields to prevent duplication.
 */
export function migrateLegacyStatusCommentsToNotes(params: {
  releases?: readonly Release[];
  projects: readonly GanttProject[];
  items: readonly GanttItem[];
  notes: readonly FreeNote[];
  nowIso?: string;
  ensureAllEntities?: boolean;
}): LegacySeguimientoMigrationResult {
  const {
    releases = [],
    projects,
    items,
    notes,
    nowIso = new Date().toISOString(),
    ensureAllEntities = true,
  } = params;
  const lookup = buildLinkedNoteLookupMap(notes);
  const createdNotes: FreeNote[] = [];
  let migratedCount = 0;

  const nextReleases = releases.map((rel) => {
    if (!rel.id || rel.id === '__unassigned__') return rel;
    const existing = resolveLinkedNoteForEntity(lookup, 'release', rel.id, rel.linkedNoteId);
    if (existing) {
      const repairedHtml = repairLegacyColorTokensInNoteHtml(existing.contentHtml);
      if (repairedHtml !== existing.contentHtml) {
        createdNotes.push({ ...existing, contentHtml: repairedHtml });
      }
      if (rel.linkedNoteId !== existing.id) {
        migratedCount += 1;
        return { ...rel, linkedNoteId: existing.id };
      }
      return rel;
    }
    if (!ensureAllEntities) return rel;

    const noteId = buildDefaultLinkedNoteId('release', rel.id);
    const note: FreeNote = {
      id: noteId,
      title: (rel.name || rel.code || 'Release').trim(),
      icon: '🚀',
      contentHtml: '<p></p>',
      folder: 'Seguimiento',
      tags: ['Seguimiento'],
      pinned: false,
      linkedEntity: { entityType: 'release', entityId: rel.id, code: rel.code },
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    createdNotes.push(note);
    lookup.set(note.id, note);
    lookup.set(getLinkedEntityLookupKey('release', rel.id), note);
    migratedCount += 1;
    return { ...rel, linkedNoteId: noteId };
  });

  const nextProjects = projects.map((proj, idx) => {
    const existing = resolveLinkedNoteForEntity(lookup, 'project', proj.id, proj.linkedNoteId);
    const hasLegacyComments = Array.isArray(proj.statusComments) && proj.statusComments.length > 0;
    const legacyDesc = (proj.description || '').trim();
    const hasLegacyDesc = legacyDesc.length > 0;

    if (existing) {
      let nextHtml = repairLegacyColorTokensInNoteHtml(existing.contentHtml);
      if (hasLegacyComments) {
        const legacyUnified = getUnifiedStatusNote(proj.statusComments);
        nextHtml = mergeLegacyTextIntoNoteHtml(nextHtml, legacyUnified.text);
      }
      if (hasLegacyDesc) {
        nextHtml = mergeLegacyTextIntoNoteHtml(nextHtml, legacyDesc);
      }
      if (nextHtml !== existing.contentHtml) {
        createdNotes.push({ ...existing, contentHtml: nextHtml });
      }
      if (hasLegacyComments || hasLegacyDesc || proj.linkedNoteId !== existing.id) {
        migratedCount += 1;
        return {
          ...proj,
          linkedNoteId: existing.id,
          statusComments: undefined,
          description: undefined,
        };
      }
      return proj;
    }

    if (!ensureAllEntities && !hasLegacyComments && !hasLegacyDesc) return proj;

    const unified = getUnifiedStatusNote(proj.statusComments);
    const ticket = resolveEntityTicketCode(proj);
    const code = ticket || `P${proj.projectIndex ?? idx + 1}`;
    const noteId = buildDefaultLinkedNoteId('project', proj.id);
    let initialHtml = hasLegacyComments ? statusCommentsToNoteHtml(proj.statusComments) : '<p></p>';
    if (hasLegacyDesc) {
      initialHtml = mergeLegacyTextIntoNoteHtml(initialHtml, legacyDesc);
    }
    const note: FreeNote = {
      id: noteId,
      title: proj.name.trim() || code,
      icon: '📁',
      contentHtml: initialHtml,
      folder: 'Seguimiento',
      tags: ['Seguimiento'],
      pinned: false,
      linkedEntity: { entityType: 'project', entityId: proj.id, code },
      createdAt: unified.createdAt || nowIso,
      updatedAt: unified.updatedAt || unified.createdAt || nowIso,
    };
    createdNotes.push(note);
    lookup.set(note.id, note);
    lookup.set(getLinkedEntityLookupKey('project', proj.id), note);
    migratedCount += 1;
    return {
      ...proj,
      linkedNoteId: noteId,
      statusComments: undefined,
      description: undefined,
    };
  });

  const nextItems = items.map((item) => {
    const existing = resolveLinkedNoteForEntity(lookup, 'task', item.id, item.linkedNoteId);
    const hasLegacyComments = Array.isArray(item.statusComments) && item.statusComments.length > 0;
    const legacyNotes = (item.notes || '').trim();
    const hasLegacyNotes = legacyNotes.length > 0;

    if (existing) {
      let nextHtml = repairLegacyColorTokensInNoteHtml(existing.contentHtml);
      if (hasLegacyComments) {
        const legacyUnified = getUnifiedStatusNote(item.statusComments);
        nextHtml = mergeLegacyTextIntoNoteHtml(nextHtml, legacyUnified.text);
      }
      if (hasLegacyNotes) {
        nextHtml = mergeLegacyTextIntoNoteHtml(nextHtml, legacyNotes);
      }
      if (nextHtml !== existing.contentHtml) {
        createdNotes.push({ ...existing, contentHtml: nextHtml });
      }
      if (hasLegacyComments || hasLegacyNotes || item.linkedNoteId !== existing.id) {
        migratedCount += 1;
        return {
          ...item,
          linkedNoteId: existing.id,
          statusComments: undefined,
          notes: undefined,
        };
      }
      return item;
    }

    if (!ensureAllEntities && !hasLegacyComments && !hasLegacyNotes) return item;

    const unified = getUnifiedStatusNote(item.statusComments);
    const ticket = extractTicketCode(item.name);
    const code = ticket || (item.taskIndex ? `T${item.taskIndex}` : undefined);
    const noteId = buildDefaultLinkedNoteId('task', item.id);
    let initialHtml = hasLegacyComments ? statusCommentsToNoteHtml(item.statusComments) : '<p></p>';
    if (hasLegacyNotes) {
      initialHtml = mergeLegacyTextIntoNoteHtml(initialHtml, legacyNotes);
    }
    const note: FreeNote = {
      id: noteId,
      title: item.name.trim() || code || 'Tarea sin título',
      icon: item.type === 'milestone' ? '◆' : '✅',
      contentHtml: initialHtml,
      folder: 'Seguimiento',
      tags: ['Seguimiento'],
      pinned: false,
      linkedEntity: { entityType: 'task', entityId: item.id, ...(code ? { code } : {}) },
      createdAt: unified.createdAt || nowIso,
      updatedAt: unified.updatedAt || unified.createdAt || nowIso,
    };
    createdNotes.push(note);
    lookup.set(note.id, note);
    lookup.set(getLinkedEntityLookupKey('task', item.id), note);
    migratedCount += 1;
    return {
      ...item,
      linkedNoteId: noteId,
      statusComments: undefined,
      notes: undefined,
    };
  });

  return {
    migratedCount,
    createdNotes,
    nextReleases,
    nextProjects,
    nextItems,
  };
}

/**
 * Synchronizes linked FreeNote titles & entity codes from the live Cronograma plan
 * (Releases, Projects, Tasks/Milestones). Compares trimmed titles so active typing
 * with trailing spaces does not fight the user's cursor.
 */
export function syncLinkedNoteTitlesFromPlan(params: {
  releases: readonly Release[];
  projects: readonly GanttProject[];
  items: readonly GanttItem[];
  notes: readonly FreeNote[];
}): FreeNote[] {
  const { releases, projects, items, notes } = params;
  const releaseById = new Map(releases.map((r) => [r.id, r]));
  const projectById = new Map(projects.map((p, idx) => [p.id, { project: p, idx }]));
  const itemById = new Map(items.map((it) => [it.id, it]));

  const updated: FreeNote[] = [];

  for (const note of notes) {
    if (!note.linkedEntity) continue;
    const { entityType, entityId, code: prevCode } = note.linkedEntity;
    let expectedTitle: string | null = null;
    let expectedCode: string | undefined = prevCode;

    if (entityType === 'release') {
      const rel = releaseById.get(entityId);
      if (!rel) continue;
      expectedTitle = (rel.name || rel.code || '').trim();
      expectedCode = rel.code || undefined;
    } else if (entityType === 'project') {
      const entry = projectById.get(entityId);
      if (!entry) continue;
      const { project, idx } = entry;
      expectedTitle = (project.name || '').trim();
      expectedCode = resolveEntityTicketCode(project) || `P${project.projectIndex ?? idx + 1}`;
    } else if (entityType === 'task') {
      const item = itemById.get(entityId);
      if (!item) continue;
      expectedTitle = (item.name || '').trim();
      expectedCode =
        resolveEntityTicketCode(item) || (item.taskIndex ? `T${item.taskIndex}` : undefined);
    }

    if (!expectedTitle) continue;
    const titleChanged = note.title.trim() !== expectedTitle;
    const codeChanged = (prevCode || undefined) !== (expectedCode || undefined);
    if (titleChanged || codeChanged) {
      updated.push({
        ...note,
        title: titleChanged ? expectedTitle : note.title,
        linkedEntity: {
          ...note.linkedEntity,
          ...(expectedCode ? { code: expectedCode } : { code: undefined }),
        },
      });
    }
  }

  return updated;
}

export function normalizeFreeNotesOrgMode(raw?: string | null): FreeNotesOrganizationMode {
  if (raw === 'list' || raw === 'manual') return 'list';
  return 'hierarchy';
}

export function loadFreeNotesOrgMode(): FreeNotesOrganizationMode {
  if (typeof window === 'undefined') return 'hierarchy';
  try {
    const raw = window.localStorage.getItem(FREE_NOTES_ORG_MODE_STORAGE_KEY);
    return normalizeFreeNotesOrgMode(raw);
  } catch {
    return 'hierarchy';
  }
}

export function saveFreeNotesOrgMode(mode: FreeNotesOrganizationMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(FREE_NOTES_ORG_MODE_STORAGE_KEY, normalizeFreeNotesOrgMode(mode));
  } catch {
    // ignore storage quota errors
  }
}

export interface HierarchicalTaskNoteNode {
  entityId: string;
  label: string;
  code?: string;
  color?: string;
  isMilestone: boolean;
  isExternal?: boolean;
  note: FreeNote;
}

export interface HierarchicalProjectNoteGroup {
  entityId: string;
  label: string;
  code?: string;
  color?: string;
  collapsed?: boolean;
  locked?: boolean;
  note?: FreeNote;
  tasks: HierarchicalTaskNoteNode[];
}

export interface HierarchicalReleaseNoteGroup {
  entityId: string;
  code: string;
  label: string;
  color?: string;
  collapsed?: boolean;
  note?: FreeNote;
  projects: HierarchicalProjectNoteGroup[];
}

export interface HierarchicalNotesViewData {
  releaseGroups: HierarchicalReleaseNoteGroup[];
  unassignedProjects: HierarchicalProjectNoteGroup[];
  freeNotesTree: FreeNoteTreeNode[];
}

/**
 * Organizes displayed notes into the live Cronograma hierarchy:
 * Release -> Project -> Task/Milestone, plus a separate tree for unlinked free notes.
 * Only Releases/Projects that own a note (directly or via descendants) are included.
 */
export function buildHierarchicalNoteGroups(
  displayedNotes: readonly FreeNote[],
  hierarchy?: FreeNotesHierarchyData
): HierarchicalNotesViewData {
  if (!hierarchy) {
    return {
      releaseGroups: [],
      unassignedProjects: [],
      freeNotesTree: buildFreeNoteTree(displayedNotes),
    };
  }

  const displayedById = new Map(displayedNotes.map((n) => [n.id, n]));
  const lookup = buildLinkedNoteLookupMap(displayedNotes);
  const consumedNoteIds = new Set<string>();

  const pickNote = (
    entityType: FreeNoteLinkedEntityType,
    entityId: string,
    linkedNoteId?: string
  ): FreeNote | undefined => {
    const resolved = resolveLinkedNoteForEntity(lookup, entityType, entityId, linkedNoteId);
    if (!resolved || !displayedById.has(resolved.id)) return undefined;
    consumedNoteIds.add(resolved.id);
    return resolved;
  };

  const itemsByProject = new Map<string, FreeNotesHierarchyData['items']>();
  for (const item of hierarchy.items) {
    const arr = itemsByProject.get(item.projectId) || [];
    arr.push(item);
    itemsByProject.set(item.projectId, arr);
  }

  const buildProjectGroup = (
    proj: FreeNotesHierarchyData['projects'][number],
    idx: number
  ): HierarchicalProjectNoteGroup | null => {
    const projNote = pickNote('project', proj.id, proj.linkedNoteId);
    const projItems = itemsByProject.get(proj.id) || [];
    const taskNodes: HierarchicalTaskNoteNode[] = [];
    for (const it of projItems) {
      const itNote = pickNote('task', it.id, it.linkedNoteId);
      if (itNote) {
        const projNum = proj.projectIndex ?? idx + 1;
        const fallbackDisplayId =
          it.displayId ||
          (it.taskIndex ? `P${projNum}-T${it.taskIndex}` : undefined);
        taskNodes.push({
          entityId: it.id,
          label: itNote.title || it.name,
          code:
            extractTicketCode(it.name) ||
            fallbackDisplayId ||
            itNote.linkedEntity?.code,
          color: it.color || proj.color,
          isMilestone: it.type === 'milestone',
          isExternal: it.isExternal,
          note: itNote,
        });
      }
    }
    if (!projNote && taskNodes.length === 0) return null;
    return {
      entityId: proj.id,
      label: projNote?.title || proj.name,
      code:
        projNote?.linkedEntity?.code ||
        extractTicketCode(proj.name) ||
        `P${proj.projectIndex ?? idx + 1}`,
      color: proj.color,
      collapsed: Boolean(proj.collapsed),
      locked: Boolean(proj.locked),
      note: projNote,
      tasks: taskNodes,
    };
  };

  const releaseIds = new Set(hierarchy.releases.map((r) => r.id));
  const releaseGroups: HierarchicalReleaseNoteGroup[] = [];

  for (const rel of hierarchy.releases) {
    const relNote = pickNote('release', rel.id, rel.linkedNoteId);
    const relProjects: HierarchicalProjectNoteGroup[] = [];
    hierarchy.projects.forEach((proj, idx) => {
      if (proj.releaseId !== rel.id) return;
      const pg = buildProjectGroup(proj, idx);
      if (pg) relProjects.push(pg);
    });
    if (relProjects.length === 0 && !hasVisibleNoteContent(relNote)) continue;
    releaseGroups.push({
      entityId: rel.id,
      code: rel.code,
      label: relNote?.title || rel.name || rel.code,
      color: rel.color,
      collapsed: Boolean(rel.collapsed),
      note: relNote,
      projects: relProjects,
    });
  }

  const unassignedProjects: HierarchicalProjectNoteGroup[] = [];
  hierarchy.projects.forEach((proj, idx) => {
    if (proj.releaseId && releaseIds.has(proj.releaseId)) return;
    const pg = buildProjectGroup(proj, idx);
    if (pg) unassignedProjects.push(pg);
  });

  const remainingNotes = displayedNotes.filter((n) => !consumedNoteIds.has(n.id));
  const freeNotesTree = buildFreeNoteTree(remainingNotes);

  return {
    releaseGroups,
    unassignedProjects,
    freeNotesTree,
  };
}

export interface SubElementNoteEntry {
  entityType: 'project' | 'task';
  entityId: string;
  title: string;
  code?: string;
  color?: string;
  isMilestone?: boolean;
  note?: FreeNote;
  children: SubElementNoteEntry[];
}

export function hasVisibleNoteContent(note: FreeNote | undefined): boolean {
  if (!note) return false;
  const html = note.contentHtml || '';
  if (extractPlainTextFromNoteHtml(html).trim().length > 0) return true;
  return html.includes('<table') || html.includes('<details') || html.includes('<img');
}

/**
 * Collects live linked notes of descendant sub-elements for a Release (Projects -> Tasks)
 * or a Project (Tasks/Milestones), reading directly from the single-source-of-truth FreeNotes list.
 */
export function collectSubElementNotes(params: {
  entityType: FreeNoteLinkedEntityType;
  entityId: string;
  notes: readonly FreeNote[] | Map<string, FreeNote>;
  hierarchy?: FreeNotesHierarchyData;
}): { entries: SubElementNoteEntry[]; totalNotesCount: number } {
  const { entityType, entityId, notes, hierarchy } = params;
  if (!hierarchy || entityType === 'task') {
    return { entries: [], totalNotesCount: 0 };
  }

  const lookup = notes instanceof Map ? notes : buildLinkedNoteLookupMap(notes);
  let totalNotesCount = 0;

  const collectProjectTasks = (projectId: string): SubElementNoteEntry[] => {
    const out: SubElementNoteEntry[] = [];
    for (const item of hierarchy.items) {
      if (item.projectId !== projectId) continue;
      const itemNote = resolveLinkedNoteForEntity(lookup, 'task', item.id, item.linkedNoteId);
      if (!hasVisibleNoteContent(itemNote)) continue;
      totalNotesCount += 1;
      out.push({
        entityType: 'task',
        entityId: item.id,
        title: itemNote!.title || item.name,
        code:
          itemNote!.linkedEntity?.code ||
          extractTicketCode(item.name) ||
          (item.taskIndex ? `T${item.taskIndex}` : undefined),
        isMilestone: item.type === 'milestone',
        note: itemNote,
        children: [],
      });
    }
    return out;
  };

  if (entityType === 'project') {
    const entries = collectProjectTasks(entityId);
    return { entries, totalNotesCount };
  }

  // entityType === 'release'
  const entries: SubElementNoteEntry[] = [];
  hierarchy.projects.forEach((proj, idx) => {
    if (proj.releaseId !== entityId) return;
    const rawProjNote = resolveLinkedNoteForEntity(lookup, 'project', proj.id, proj.linkedNoteId);
    const projNote = hasVisibleNoteContent(rawProjNote) ? rawProjNote : undefined;
    if (projNote) totalNotesCount += 1;
    const taskChildren = collectProjectTasks(proj.id);
    if (!projNote && taskChildren.length === 0) return;
    entries.push({
      entityType: 'project',
      entityId: proj.id,
      title: projNote?.title || proj.name,
      code:
        projNote?.linkedEntity?.code ||
        extractTicketCode(proj.name) ||
        `P${proj.projectIndex ?? idx + 1}`,
      color: proj.color,
      note: projNote,
      children: taskChildren,
    });
  });

  return { entries, totalNotesCount };
}

/**
 * Guarantees a non-empty, unique note title across `existingNotes` (case-insensitive).
 * Empty or generic "Sin título" titles become "Sin título 1", "Sin título 2", etc.
 * Colliding custom titles receive an incrementing numeric suffix ("Nota 2", "Nota 3", ...).
 */
export function ensureUniqueNoteTitle(
  desiredTitle: string,
  existingNotes: readonly FreeNote[],
  excludeNoteId?: string
): string {
  const taken = new Set<string>();
  for (const n of existingNotes) {
    if (excludeNoteId && n.id === excludeNoteId) continue;
    const norm = (n.title || '').trim().toLowerCase();
    if (norm) taken.add(norm);
  }
  const trimmed = (desiredTitle || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'sin título') {
    let idx = 1;
    while (taken.has(`sin título ${idx}`)) {
      idx += 1;
    }
    return `Sin título ${idx}`;
  }
  if (!taken.has(trimmed.toLowerCase())) {
    return trimmed;
  }
  let idx = 2;
  while (taken.has(`${trimmed.toLowerCase()} ${idx}`)) {
    idx += 1;
  }
  return `${trimmed} ${idx}`;
}
