import type { Developer, GanttItem, GanttProject, Release } from '../types/gantt';
import type { FreeNote } from '../types/notes';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  resolveLinkedNoteForEntity,
} from './notesEngine';

export type TagOrigin = 'system' | 'structured' | 'inline';

export interface TagCatalogUsage {
  kind: 'release' | 'project' | 'task' | 'milestone' | 'note';
  id: string;
  label: string;
  isHidden?: boolean;
  origins: TagOrigin[];
}

export interface TagCatalogEntry {
  tag: string;
  key: string;
  isSystem: boolean;
  isDeveloperTag?: boolean;
  developerId?: string;
  origins: TagOrigin[];
  usageCount: number;
  usages: TagCatalogUsage[];
}

/**
 * Converts a developer's display name into a valid, canonical system #hashtag label (without `#`).
 * Spaces become `_`, disallowed punctuation is stripped, and leading non-letters get a `dev_` prefix.
 * Examples: "Ana López" -> "Ana_López", "Franco" -> "Franco".
 */
export function formatDeveloperSystemTag(name?: string | null): string {
  const cleaned = String(name || '')
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-zÀ-ÿ0-9_-]/g, '')
    .replace(/_+/g, '_')
    .replace(/^[_-]+|[_-]+$/g, '');
  if (!cleaned) return '';
  return /^[A-Za-zÀ-ÿ]/.test(cleaned) ? cleaned : `dev_${cleaned}`;
}

/** Resolves deduplicated system tag labels for a project's assigned developerIds. */
export function resolveProjectDeveloperTags(
  developerIds?: readonly string[],
  developers?: readonly Developer[]
): string[] {
  if (!developerIds?.length || !developers?.length) return [];
  const devById = new Map(developers.map((d) => [d.id, d]));
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const id of developerIds) {
    const dev = devById.get(id);
    if (!dev) continue;
    const tag = formatDeveloperSystemTag(dev.name);
    if (!tag) continue;
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      tags.push(tag);
    }
  }
  return tags;
}

/** Strips leading # chars and whitespace while preserving original casing. */
export function cleanTagLabel(raw?: string | null): string {
  return String(raw || '')
    .trim()
    .replace(/^#+/, '')
    .trim();
}

/** Canonical case-insensitive key for deduplicating and comparing tags. */
export function normalizeTagKey(raw?: string | null): string {
  return cleanTagLabel(raw).toLowerCase();
}

const INLINE_HASHTAG_RE = /(^|[\s([{"'«,:;])#([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_-]*)/g;

/**
 * Extracts inline #hashtags from plain text.
 * Ignores bare hex colors (#0C0C09, #fff), numbers-only (#123), and mid-word hashes (URLs/anchors).
 */
export function extractInlineHashtagsFromText(text?: string | null): string[] {
  if (!text) return [];
  const seen = new Map<string, string>();
  INLINE_HASHTAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = INLINE_HASHTAG_RE.exec(text)) !== null) {
    const label = match[2];
    if (!label) continue;
    const key = label.toLowerCase();
    if (!seen.has(key)) {
      seen.set(key, label);
    }
  }
  return Array.from(seen.values());
}

/** Extracts inline #hashtags from a note's HTML content safely via plain-text stripping. */
export function extractInlineHashtagsFromHtml(html?: string | null): string[] {
  if (!html) return [];
  const plain = extractPlainTextFromNoteHtml(html);
  return extractInlineHashtagsFromText(plain);
}

/** Deduplicates a list of tags case-insensitively while preserving the first-seen casing. */
export function mergeTagsPreservingCase(
  ...lists: Array<readonly (string | undefined | null)[] | undefined>
): string[] {
  const seen = new Map<string, string>();
  for (const list of lists) {
    if (!list) continue;
    for (const raw of list) {
      const cleaned = cleanTagLabel(raw);
      if (!cleaned) continue;
      const key = cleaned.toLowerCase();
      if (!seen.has(key)) {
        seen.set(key, cleaned);
      }
    }
  }
  return Array.from(seen.values());
}

/** Returns all effective tags (structured + inline from body HTML) for a FreeNote. */
export function getEffectiveNoteTags(note?: FreeNote | null): string[] {
  if (!note) return [];
  return mergeTagsPreservingCase(note.tags, extractInlineHashtagsFromHtml(note.contentHtml));
}

/**
 * Returns unified effective tags for a Release / Project / Task:
 * system default tag + structured tags + linked note tags + inline #hashtags from note/description HTML.
 */
export function getUnifiedEntityTags(params: {
  entityType: 'release' | 'project' | 'task';
  structuredTags?: string[];
  descriptionOrNotes?: string;
  linkedNote?: FreeNote | null;
  developerIds?: readonly string[];
  developers?: readonly Developer[];
}): string[] {
  const systemTag =
    params.entityType === 'release'
      ? 'release'
      : params.entityType === 'project'
      ? 'proyecto'
      : 'tarea';
  const devSystemTags =
    params.entityType === 'project'
      ? resolveProjectDeveloperTags(params.developerIds, params.developers)
      : [];
  const descInline = extractInlineHashtagsFromText(params.descriptionOrNotes);
  const noteStructured = params.linkedNote?.tags;
  const noteInline = extractInlineHashtagsFromHtml(params.linkedNote?.contentHtml);
  return mergeTagsPreservingCase(
    [systemTag],
    devSystemTags,
    params.structuredTags,
    descInline,
    noteStructured,
    noteInline
  );
}

/**
 * Builds the full unified tag catalog across Releases, Projects, Tasks/Milestones, Free Notes, and Developers,
 * tracking each tag's origin(s) (system / structured / inline) and sorting by usage frequency descending.
 */
export function collectUnifiedTagCatalog(params: {
  releases: readonly Release[];
  projects: readonly GanttProject[];
  items: readonly GanttItem[];
  notes: readonly FreeNote[];
  developers?: readonly Developer[];
  selectedProjectIds?: readonly string[];
  hiddenReleaseIds?: readonly string[];
}): TagCatalogEntry[] {
  const { releases, projects, items, notes, developers = [], selectedProjectIds, hiddenReleaseIds } = params;
  const linkedMap = buildLinkedNoteLookupMap(notes);
  const devById = new Map(developers.map((d) => [d.id, d]));
  const selectedProjSet = new Set(
    selectedProjectIds && selectedProjectIds.length > 0
      ? selectedProjectIds
      : projects.map((p) => p.id)
  );
  const hiddenRelSet = new Set(hiddenReleaseIds || []);
  const projNameById = new Map(projects.map((p) => [p.id, p.name]));
  const consumedNoteIds = new Set<string>();

  const catalog = new Map<string, TagCatalogEntry>();

  const ensureDeveloperSystemTag = (dev: Developer): TagCatalogEntry | null => {
    const label = formatDeveloperSystemTag(dev.name);
    if (!label) return null;
    const key = label.toLowerCase();
    let entry = catalog.get(key);
    if (!entry) {
      entry = {
        tag: label,
        key,
        isSystem: true,
        isDeveloperTag: true,
        developerId: dev.id,
        origins: ['system'],
        usageCount: 0,
        usages: [],
      };
      catalog.set(key, entry);
    } else {
      entry.isSystem = true;
      entry.isDeveloperTag = true;
      if (!entry.developerId) entry.developerId = dev.id;
      if (!entry.origins.includes('system')) entry.origins.unshift('system');
    }
    return entry;
  };

  // Register every catalog developer as a first-class system tag (even before assigned to a project)
  for (const dev of developers) {
    ensureDeveloperSystemTag(dev);
  }

  const addEntry = (
    rawTag: string,
    origin: TagOrigin,
    usage: Omit<TagCatalogUsage, 'origins'>
  ) => {
    const label = cleanTagLabel(rawTag);
    if (!label) return;
    const key = label.toLowerCase();
    let entry = catalog.get(key);
    if (!entry) {
      entry = {
        tag: label,
        key,
        isSystem: origin === 'system',
        origins: [origin],
        usageCount: 0,
        usages: [],
      };
      catalog.set(key, entry);
    } else {
      if (origin === 'system') entry.isSystem = true;
      if (!entry.origins.includes(origin)) entry.origins.push(origin);
    }
    const existingUsage = entry.usages.find(
      (u) => u.kind === usage.kind && u.id === usage.id
    );
    if (existingUsage) {
      if (!existingUsage.origins.includes(origin)) {
        existingUsage.origins.push(origin);
      }
    } else {
      entry.usages.push({ ...usage, origins: [origin] });
      entry.usageCount = entry.usages.length;
    }
  };

  for (const rel of releases) {
    const isHidden = hiddenRelSet.has(rel.id);
    const label = `${rel.code}${rel.name ? ` · ${rel.name}` : ''}`;
    addEntry('release', 'system', { kind: 'release', id: rel.id, label, isHidden });
    for (const t of rel.tags || []) {
      addEntry(t, 'structured', { kind: 'release', id: rel.id, label, isHidden });
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'release', rel.id, rel.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind: 'release', id: rel.id, label, isHidden });
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind: 'release', id: rel.id, label, isHidden });
      }
    }
  }

  for (const proj of projects) {
    const isHidden =
      !selectedProjSet.has(proj.id) || (proj.releaseId ? hiddenRelSet.has(proj.releaseId) : false);
    addEntry('proyecto', 'system', { kind: 'project', id: proj.id, label: proj.name, isHidden });
    for (const devId of proj.developerIds || []) {
      const dev = devById.get(devId);
      if (!dev) continue;
      const devTag = formatDeveloperSystemTag(dev.name);
      if (devTag) {
        ensureDeveloperSystemTag(dev);
        addEntry(devTag, 'system', { kind: 'project', id: proj.id, label: proj.name, isHidden });
      }
    }
    for (const t of proj.tags || []) {
      addEntry(t, 'structured', { kind: 'project', id: proj.id, label: proj.name, isHidden });
    }
    for (const t of extractInlineHashtagsFromText(proj.description)) {
      addEntry(t, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden });
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'project', proj.id, proj.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind: 'project', id: proj.id, label: proj.name, isHidden });
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind: 'project', id: proj.id, label: proj.name, isHidden });
      }
    }
  }

  for (const it of items) {
    const projName = it.projectId ? projNameById.get(it.projectId) : undefined;
    const isHidden = Boolean(it.hidden || (it.projectId && !selectedProjSet.has(it.projectId)));
    const label = projName ? `${projName} › ${it.name}` : it.name;
    const kind = it.type === 'milestone' ? 'milestone' : 'task';
    addEntry('tarea', 'system', { kind, id: it.id, label, isHidden });
    for (const t of it.tags || []) {
      addEntry(t, 'structured', { kind, id: it.id, label, isHidden });
    }
    for (const t of extractInlineHashtagsFromText(it.notes)) {
      addEntry(t, 'inline', { kind, id: it.id, label, isHidden });
    }
    const linked = resolveLinkedNoteForEntity(linkedMap, 'task', it.id, it.linkedNoteId);
    if (linked) {
      consumedNoteIds.add(linked.id);
      for (const t of linked.tags || []) {
        addEntry(t, 'structured', { kind, id: it.id, label, isHidden });
      }
      for (const t of extractInlineHashtagsFromHtml(linked.contentHtml)) {
        addEntry(t, 'inline', { kind, id: it.id, label, isHidden });
      }
    }
  }

  for (const note of notes) {
    if (consumedNoteIds.has(note.id) || note.linkedEntity) continue;
    const label = note.title.trim() || 'Nota sin título';
    for (const t of note.tags || []) {
      addEntry(t, 'structured', { kind: 'note', id: note.id, label });
    }
    for (const t of extractInlineHashtagsFromHtml(note.contentHtml)) {
      addEntry(t, 'inline', { kind: 'note', id: note.id, label });
    }
  }

  return Array.from(catalog.values()).sort((a, b) => {
    if (a.isSystem !== b.isSystem) return a.isSystem ? -1 : 1;
    if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
    return a.tag.localeCompare(b.tag, 'es');
  });
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Renames or removes inline #tag occurrences strictly inside HTML text nodes
 * (never touching HTML tag attributes, URLs, or hex colors).
 */
export function transformInlineTagInHtml(
  html: string,
  oldTag: string,
  newTag: string | null
): { html: string; changed: boolean } {
  if (!html) return { html, changed: false };
  const target = cleanTagLabel(oldTag);
  if (!target) return { html, changed: false };
  const replacementLabel = newTag !== null ? cleanTagLabel(newTag) : null;
  if (newTag !== null && !replacementLabel) return { html, changed: false };

  const pattern = new RegExp(
    `(^|[\\s([{"'«,:;])#${escapeRegex(target)}(?=$|[\\s)\\]}"'».,;:!?<])`,
    'gi'
  );
  let changed = false;
  // Split into alternating text and <tag> segments so HTML attributes are untouched
  const parts = html.split(/(<[^>]+>)/g);
  const nextParts = parts.map((part, idx) => {
    if (idx % 2 === 1) return part; // HTML tag
    return part.replace(pattern, (full, prefix) => {
      changed = true;
      if (replacementLabel === null) {
        return prefix;
      }
      return `${prefix}#${replacementLabel}`;
    });
  });

  return { html: changed ? nextParts.join('') : html, changed };
}

/**
 * Splits a search query into exact #tag tokens (outside double quotes), the remaining free-text query,
 * and an inferred tag match mode (`'or'` when #tag tokens are joined with boolean OR and no AND).
 * Example: `#testTagX OR #testTagY` -> `{ tagTokens: ['testTagX', 'testTagY'], textQuery: '', queryTagMode: 'or' }`
 * Example: `#proyecto #iOS login` -> `{ tagTokens: ['proyecto', 'iOS'], textQuery: 'login', queryTagMode: 'and' }`
 */
export function splitQueryHashtags(rawQuery?: string | null): {
  tagTokens: string[];
  textQuery: string;
  queryTagMode: 'and' | 'or';
} {
  if (!rawQuery) return { tagTokens: [], textQuery: '', queryTagMode: 'and' };
  const tagMap = new Map<string, string>();
  let inQuotes = false;
  let out = '';
  let i = 0;
  const s = rawQuery;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
      out += ch;
      i += 1;
      continue;
    }
    const prev = i > 0 ? s[i - 1] : '';
    const isStart = i === 0 || /[\s([{"'«,:;]/.test(prev);
    if (!inQuotes && isStart && ch === '#') {
      const rest = s.slice(i + 1);
      const m = rest.match(/^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9_-]*)/);
      if (m) {
        const label = m[1];
        const key = label.toLowerCase();
        if (!tagMap.has(key)) {
          tagMap.set(key, label);
        }
        i += 1 + label.length;
        // Keep a single separator space
        if (s[i] === ' ' && out.endsWith(' ')) {
          i += 1;
        }
        continue;
      }
    }
    out += ch;
    i += 1;
  }

  const tagTokens = Array.from(tagMap.values());
  let textQuery = out.replace(/\s{2,}/g, ' ').trim();
  let queryTagMode: 'and' | 'or' = 'and';

  if (tagTokens.length > 0) {
    const strippedUpper = textQuery.replace(/\([^)]*\)/g, ' ');
    const hasOr = /\bOR\b/i.test(strippedUpper);
    const hasAnd = /\bAND\b/i.test(strippedUpper);
    if (tagTokens.length >= 2 && hasOr && !hasAnd) {
      queryTagMode = 'or';
    }
    // Remove dangling boolean operators left behind after stripping #tag tokens
    textQuery = textQuery
      .replace(/^(?:\s*\b(?:AND|OR)\b\s*)+/i, '')
      .replace(/(?:\s*\b(?:AND|OR)\b\s*)+$/i, '')
      .replace(/\s*\b(?:OR|AND)\b\s*(?=\b(?:OR|AND)\b)/gi, ' ')
      .replace(/\(\s*\)/g, '')
      .replace(/\s{2,}/g, ' ')
      .trim();
  }

  return {
    tagTokens,
    textQuery,
    queryTagMode,
  };
}

/** Returns lowercase keys of standalone #tag tokens present in a query outside quotes. */
export function extractQueryHashtagKeys(rawQuery?: string | null): Set<string> {
  const { tagTokens } = splitQueryHashtags(rawQuery);
  return new Set(tagTokens.map((t) => t.toLowerCase()));
}

/**
 * Checks whether an entity's unified tag list matches one or more selected tags
 * under AND (all must match) or OR (at least one must match) semantics.
 */
export function matchesTagFilters(
  entityTags: readonly string[] | undefined,
  selectedTags: readonly string[],
  mode: 'and' | 'or' = 'and'
): boolean {
  const required = selectedTags
    .map((t) => normalizeTagKey(t))
    .filter((t) => t && t !== 'all');
  if (required.length === 0) return true;
  const entitySet = new Set((entityTags || []).map((t) => normalizeTagKey(t)).filter(Boolean));
  if (mode === 'or') {
    return required.some((req) => entitySet.has(req));
  }
  return required.every((req) => entitySet.has(req));
}
