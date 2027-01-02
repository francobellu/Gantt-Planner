import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CheckSquare,
  ChevronRight,
  Copy,
  Diamond,
  ExternalLink,
  FileText,
  FolderKanban,
  PanelLeft,
  Pin,
  PinOff,
  Plus,
  Rocket,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ComputedGanttItem,
  Developer,
  GanttProject,
  ProjectAlertLevel,
  ProjectPlatform,
  Release,
} from '../types/gantt';
import type {
  FreeNote,
  FreeNoteLinkedEntityType,
  FreeNoteMentionCandidate,
  FreeNoteMentionEntityType,
} from '../types/notes';
import {
  ALL_GANTT_SEARCH_FIELDS,
  SearchFilterBar,
  type GanttSearchFieldsConfig,
  type UnifiedRowTypeFilter,
} from './SearchFilterBar';
import { ProjectDetailView } from './notes/ProjectDetailView';
import { NotionLiteEditor } from './NotionLiteEditor';
import { SearchContextBanner } from './notes/SearchContextBanner';
import { RowSearchMatchBadge, SearchHighlightText } from './PlanSearchMatchOverlay';
import { WORKSPACE_SHELL_TOKENS } from '../utils/workspaceShellTokens';
import {
  buildLinkedNoteLookupMap,
  extractPlainTextFromNoteHtml,
  FREE_NOTE_EMOJI_OPTIONS,
} from '../utils/notesEngine';
import {
  collectUnifiedTagCatalog,
  extractAutoDetectedTagsFromHtml,
  extractQueryHashtagKeys,
  formatDeveloperSystemTag,
  getEffectiveNoteTags,
  matchesTagFilters,
  mergeTagsPreservingCase,
  splitQueryHashtags,
} from '../utils/tagEngine';
import {
  collectAvailableTeams,
  evaluateTableHierarchyFilter,
} from '../utils/tableFilterEngine';
import {
  buildPlanHighlightTerms,
  collectEntitySearchMatches,
  type EntitySearchMatchSummary,
} from '../utils/planSearchHighlights';
import {
  findTextMatchesForTerms,
  matchesBooleanSearchQuery,
} from '../utils/universalSearchEngine';
import { resolveEntityTicketCode } from '../utils/ganttEngine';
import {
  useTableKeyboardNavigation,
  type TableNavRow,
} from '../hooks/useTableKeyboardNavigation';

export interface UniversalSearchPageProps {
  releases: Release[];
  projects: GanttProject[];
  items: ComputedGanttItem[];
  notes: FreeNote[];
  developers: Developer[];
  hiddenReleaseIds?: string[];
  focusSeq?: number;
  mentionCandidates: FreeNoteMentionCandidate[];
  liveEntityIds: Set<string>;
  onUpdateProject: (proj: GanttProject) => void;
  onUpdateItems: (nextItems: ComputedGanttItem[]) => void;
  onCreateDeveloper?: (input: { name: string; role?: string; team?: string; email?: string }) => Developer | null;
  onCreateTaskInProject?: (projectId: string) => void;
  onUpdateNote: (id: string, patch: Partial<FreeNote>) => void;
  onDuplicateNote?: (id: string) => FreeNote | null | undefined;
  onDeleteNote?: (id: string) => void;
  onTogglePinNote?: (id: string) => void;
  onEnsureLinkedNote: (target: {
    entityType: FreeNoteLinkedEntityType;
    entityId: string;
    title: string;
    code?: string;
  }) => FreeNote;
  onOpenPlanningEntity: (
    target: { type: 'release' | 'project' | 'task'; id: string; name: string },
    viewFormat?: 'gantt' | 'table'
  ) => void;
  onOpenNoteInNotesPage: (noteId: string) => void;
}

type PlanResultItem =
  | {
      key: string;
      entityType: 'release';
      id: string;
      name: string;
      code: string;
      badgeLabel: 'REL';
      badgeCls: string;
      subtitle?: string;
      release: Release;
      summary: EntitySearchMatchSummary;
    }
  | {
      key: string;
      entityType: 'project';
      id: string;
      name: string;
      code: string;
      badgeLabel: 'PROY';
      badgeCls: string;
      subtitle?: string;
      project: GanttProject;
      summary: EntitySearchMatchSummary;
    }
  | {
      key: string;
      entityType: 'task';
      id: string;
      name: string;
      code: string;
      badgeLabel: 'TAREA' | 'HITO';
      badgeCls: string;
      subtitle?: string;
      item: ComputedGanttItem;
      summary: EntitySearchMatchSummary;
    };

type FreeNoteResultItem = {
  key: string;
  note: FreeNote;
  title: string;
  matchCount: number;
};

type SelectedSearchResult =
  | { kind: 'planning'; entityType: 'release' | 'project' | 'task'; id: string; name: string }
  | { kind: 'note'; id: string };

const EMPTY_VISIBLE_COLS = new Set<string>(['name']);

function renderNoteIcon(icon?: string) {
  if (!icon || icon === '📄') {
    return (
      <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
        <FileText className="w-3.5 h-3.5 text-[#8A8A84] dark:text-[#7D7C78]" />
      </span>
    );
  }
  return (
    <span className="w-4 h-4 inline-flex items-center justify-center shrink-0 text-[13px] leading-none">
      {icon}
    </span>
  );
}

export const UniversalSearchPage: React.FC<UniversalSearchPageProps> = ({
  releases,
  projects,
  items,
  notes,
  developers,
  hiddenReleaseIds = [],
  focusSeq = 0,
  mentionCandidates,
  liveEntityIds,
  onUpdateProject,
  onUpdateItems,
  onCreateDeveloper,
  onCreateTaskInProject,
  onUpdateNote,
  onDuplicateNote,
  onDeleteNote,
  onTogglePinNote,
  onEnsureLinkedNote,
  onOpenPlanningEntity,
  onOpenNoteInNotesPage,
}) => {
  // Independent search & filter state (does not clobber Planificación or Notas)
  const [searchQuery, setSearchQuery] = useState('');
  const [excludeQuery, setExcludeQuery] = useState('');
  const [searchFields, setSearchFields] = useState<GanttSearchFieldsConfig>({
    ...ALL_GANTT_SEARCH_FIELDS,
  });
  const [selectedType, setSelectedType] = useState<UnifiedRowTypeFilter>('all');
  const [selectedPlatform, setSelectedPlatform] = useState<'all' | ProjectPlatform>('all');
  const [selectedAlert, setSelectedAlert] = useState<'all' | ProjectAlertLevel>('all');
  const [selectedRelease, setSelectedRelease] = useState<string>('all');
  const [selectedTeam, setSelectedTeam] = useState<string>('all');
  const [selectedTag, setSelectedTag] = useState<string>('all');
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const [tagMatchMode, setTagMatchMode] = useState<'and' | 'or'>('and');

  // Layout state matching WORKSPACE_SHELL_TOKENS
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [sidebarWidth, setSidebarWidth] = useState(320);
  const [planningExpanded, setPlanningExpanded] = useState(true);
  const [notesExpanded, setNotesExpanded] = useState(true);

  // Selection & match jumping state
  const [selectedResult, setSelectedResult] = useState<SelectedSearchResult | null>(null);
  const [detailMatchFocus, setDetailMatchFocus] = useState<{
    id: string;
    matchIndex: number;
    seq: number;
  } | null>(null);

  // Free Note right-pane local UI state (mirrors FreeNotesPage)
  const [noteActiveMatchIdx, setNoteActiveMatchIdx] = useState(0);
  const [noteScrollSeq, setNoteScrollSeq] = useState(0);
  const [noteRenderedMatchCount, setNoteRenderedMatchCount] = useState(0);
  const [emojiMenuOpen, setEmojiMenuOpen] = useState(false);
  const [addingTag, setAddingTag] = useState(false);
  const [tagDraft, setTagDraft] = useState('');

  const searchInputRef = useRef<HTMLInputElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);

  // Focus input on mount and whenever Cmd+F / Ctrl+F / Cmd+Shift+F triggers focusSeq
  useEffect(() => {
    setSidebarCollapsed(false);
    const frame = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [focusSeq]);

  const linkedNotesMap = useMemo(() => buildLinkedNoteLookupMap(notes), [notes]);
  const freeNotesOnly = useMemo(() => notes.filter((n) => !n.linkedEntity), [notes]);
  const availableTeams = useMemo(() => collectAvailableTeams(items), [items]);
  const availableTagCatalog = useMemo(
    () =>
      collectUnifiedTagCatalog({
        releases,
        projects,
        items,
        notes,
        developers,
        hiddenReleaseIds,
      }),
    [releases, projects, items, notes, developers, hiddenReleaseIds]
  );
  const availableTags = useMemo(
    () => availableTagCatalog.map((e) => e.tag),
    [availableTagCatalog]
  );

  const highlightTerms = useMemo(
    () => buildPlanHighlightTerms(searchQuery, selectedTags, selectedTag),
    [searchQuery, selectedTags, selectedTag]
  );

  const hasPlanOnlyStructuredFilters =
    selectedType !== 'all' ||
    selectedRelease !== 'all' ||
    selectedPlatform !== 'all' ||
    selectedAlert !== 'all' ||
    selectedTeam !== 'all';

  const hasAnySearchOrFilter =
    Boolean(searchQuery.trim()) ||
    Boolean(excludeQuery.trim()) ||
    selectedTags.length > 0 ||
    selectedTag !== 'all' ||
    hasPlanOnlyStructuredFilters;

  // 1. Flat Planning Results (NO hierarchy parents/children pulled in for context)
  const planningResults = useMemo<PlanResultItem[]>(() => {
    const projById = new Map(projects.map((p) => [p.id, p]));
    const relById = new Map(releases.map((r) => [r.id, r]));
    const hiddenRelSet = new Set(hiddenReleaseIds);

    let matchedRelIds: Set<string>;
    let matchedProjIds: Set<string>;
    let matchedItemIds: Set<string>;

    if (!hasAnySearchOrFilter) {
      matchedRelIds = new Set(releases.filter((r) => !hiddenRelSet.has(r.id)).map((r) => r.id));
      matchedProjIds = new Set(
        projects.filter((p) => !p.releaseId || !hiddenRelSet.has(p.releaseId)).map((p) => p.id)
      );
      matchedItemIds = new Set(
        items
          .filter((it) => {
            if (it.hidden) return false;
            const proj = it.projectId ? projById.get(it.projectId) : undefined;
            const relId = it.releaseId || proj?.releaseId;
            return !relId || !hiddenRelSet.has(relId);
          })
          .map((it) => it.id)
      );
    } else {
      const res = evaluateTableHierarchyFilter({
        releases,
        projects,
        items,
        hiddenReleaseIds,
        freeNotes: notes,
        developers,
        criteria: {
          typeFilter: selectedType,
          releaseCode: selectedRelease,
          team: selectedTeam,
          tag: selectedTag,
          tags: selectedTags,
          tagMatchMode,
          alertLevel: selectedAlert,
          platform: selectedPlatform,
          searchQuery,
          excludeQuery,
          searchFields,
          showSubtasksOnFilter: false,
          showParentsOnFilter: false,
        },
      });
      matchedRelIds = res.matchedReleaseIds;
      matchedProjIds = res.directlyMatchedProjectIds;
      matchedItemIds = res.matchedItemIds;
    }

    const out: PlanResultItem[] = [];

    for (const proj of projects) {
      if (!matchedProjIds.has(proj.id)) continue;
      const code = resolveEntityTicketCode(proj) || proj.name.slice(0, 8);
      const rel = proj.releaseId ? relById.get(proj.releaseId) : undefined;
      const summary = collectEntitySearchMatches({
        entityType: 'project',
        project: proj,
        displayId: code,
        linkedNotesMap,
        developers,
        highlightTerms,
        searchFields,
      });
      out.push({
        key: `project:${proj.id}`,
        entityType: 'project',
        id: proj.id,
        name: proj.name,
        code,
        badgeLabel: 'PROY',
        badgeCls:
          'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 dark:border-indigo-800',
        subtitle: rel?.code,
        project: proj,
        summary,
      });
    }

    for (const it of items) {
      if (!matchedItemIds.has(it.id)) continue;
      const code = resolveEntityTicketCode(it) || it.displayId || it.wbsCode || '';
      const parentProj = it.projectId ? projById.get(it.projectId) : undefined;
      const isMilestone = it.type === 'milestone';
      const summary = collectEntitySearchMatches({
        entityType: 'task',
        item: it,
        displayId: code,
        linkedNotesMap,
        highlightTerms,
        searchFields,
      });
      out.push({
        key: `task:${it.id}`,
        entityType: 'task',
        id: it.id,
        name: it.name,
        code,
        badgeLabel: isMilestone ? 'HITO' : 'TAREA',
        badgeCls: isMilestone
          ? 'bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border-amber-200 dark:border-amber-800'
          : 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border-sky-200 dark:border-sky-800',
        subtitle: parentProj?.name,
        item: it,
        summary,
      });
    }

    for (const rel of releases) {
      if (!matchedRelIds.has(rel.id)) continue;
      const summary = collectEntitySearchMatches({
        entityType: 'release',
        release: rel,
        linkedNotesMap,
        highlightTerms,
        searchFields,
      });
      out.push({
        key: `release:${rel.id}`,
        entityType: 'release',
        id: rel.id,
        name: rel.name && rel.name !== rel.code ? rel.name : rel.code,
        code: rel.code,
        badgeLabel: 'REL',
        badgeCls:
          'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800',
        release: rel,
        summary,
      });
    }

    // Sort by occurrence count descending when searching, then Projects -> Tasks -> Releases -> alphabetical
    const typeWeight: Record<PlanResultItem['entityType'], number> = {
      project: 0,
      task: 1,
      release: 2,
    };
    out.sort((a, b) => {
      if (highlightTerms.length > 0 && b.summary.totalCount !== a.summary.totalCount) {
        return b.summary.totalCount - a.summary.totalCount;
      }
      if (typeWeight[a.entityType] !== typeWeight[b.entityType]) {
        return typeWeight[a.entityType] - typeWeight[b.entityType];
      }
      return a.name.localeCompare(b.name, 'es');
    });

    return out;
  }, [
    releases,
    projects,
    items,
    hiddenReleaseIds,
    notes,
    developers,
    hasAnySearchOrFilter,
    selectedType,
    selectedRelease,
    selectedTeam,
    selectedTag,
    selectedTags,
    tagMatchMode,
    selectedAlert,
    selectedPlatform,
    searchQuery,
    excludeQuery,
    searchFields,
    linkedNotesMap,
    highlightTerms,
  ]);

  // 2. Flat Free Notes Results (same matching semantics as Notas)
  const noteResults = useMemo<FreeNoteResultItem[]>(() => {
    if (hasPlanOnlyStructuredFilters) return [];
    const rawQ = searchQuery.trim();
    const excludeQ = excludeQuery.trim();
    const queryTagKeys = extractQueryHashtagKeys(rawQ);
    const { tagTokens, textQuery, queryTagMode } = splitQueryHashtags(rawQ);

    // Chip tags not already explicitly governed by boolean searchQuery
    const chipTagsToEnforce = mergeTagsPreservingCase(
      selectedTag && selectedTag !== 'all' ? [selectedTag] : undefined,
      selectedTags.filter((t) => !queryTagKeys.has(t.trim().replace(/^#+/, '').toLowerCase()))
    );

    const out: FreeNoteResultItem[] = [];
    for (const note of freeNotesOnly) {
      const title = note.title.trim() || 'Sin título';
      const plainBody = extractPlainTextFromNoteHtml(note.contentHtml);
      const effectiveTags = getEffectiveNoteTags(note);
      const searchableText = [
        title,
        plainBody,
        effectiveTags.map((t) => `#${t}`).join(' '),
      ]
        .filter(Boolean)
        .join('\n');

      if (excludeQ && matchesBooleanSearchQuery(searchableText, excludeQ)) {
        continue;
      }
      if (chipTagsToEnforce.length > 0 && !matchesTagFilters(effectiveTags, chipTagsToEnforce, tagMatchMode)) {
        continue;
      }
      if (rawQ) {
        const hasBooleanOrWithTags = tagTokens.length >= 2 && queryTagMode === 'or' && !textQuery;
        if (hasBooleanOrWithTags) {
          if (!matchesTagFilters(effectiveTags, tagTokens, 'or')) continue;
        } else if (tagTokens.length > 0 && !/\b(OR|NOT)\b|[()]/i.test(rawQ)) {
          if (!matchesTagFilters(effectiveTags, tagTokens, 'and')) continue;
          if (textQuery && !matchesBooleanSearchQuery(searchableText, textQuery)) continue;
        } else if (!matchesBooleanSearchQuery(searchableText, rawQ)) {
          continue;
        }
      }

      const matchCount =
        highlightTerms.length > 0
          ? findTextMatchesForTerms(`${title}\n${plainBody}`, highlightTerms).length
          : 0;

      out.push({
        key: `note:${note.id}`,
        note,
        title,
        matchCount,
      });
    }

    out.sort((a, b) => {
      if (highlightTerms.length > 0 && b.matchCount !== a.matchCount) {
        return b.matchCount - a.matchCount;
      }
      if (Boolean(a.note.pinned) !== Boolean(b.note.pinned)) {
        return a.note.pinned ? -1 : 1;
      }
      return String(b.note.updatedAt || '').localeCompare(String(a.note.updatedAt || ''));
    });

    return out;
  }, [
    freeNotesOnly,
    hasPlanOnlyStructuredFilters,
    searchQuery,
    excludeQuery,
    selectedTag,
    selectedTags,
    tagMatchMode,
    highlightTerms,
  ]);

  // Keep selection valid whenever filters narrow the result lists
  useEffect(() => {
    if (selectedResult) {
      if (selectedResult.kind === 'planning') {
        const stillExists = planningResults.some(
          (r) => r.entityType === selectedResult.entityType && r.id === selectedResult.id
        );
        if (stillExists) return;
      } else {
        const stillExists = noteResults.some((r) => r.note.id === selectedResult.id);
        if (stillExists) return;
      }
    }
    if (planningResults.length > 0) {
      const first = planningResults[0];
      setSelectedResult({
        kind: 'planning',
        entityType: first.entityType,
        id: first.id,
        name: first.name,
      });
    } else if (noteResults.length > 0) {
      setSelectedResult({ kind: 'note', id: noteResults[0].note.id });
    } else {
      setSelectedResult(null);
    }
  }, [selectedResult, planningResults, noteResults]);

  const activeFreeNote = useMemo(() => {
    if (selectedResult?.kind !== 'note') return null;
    return freeNotesOnly.find((n) => n.id === selectedResult.id) || null;
  }, [selectedResult, freeNotesOnly]);

  const activeFreeNoteInlineTags = useMemo(() => {
    if (!activeFreeNote) return [];
    const structuredKeys = new Set(activeFreeNote.tags.map((t) => t.toLowerCase()));
    return extractAutoDetectedTagsFromHtml(activeFreeNote.contentHtml).filter(
      (t) => !structuredKeys.has(t.tag.toLowerCase())
    );
  }, [activeFreeNote]);

  // Reset Free Note occurrence counter when switching selected note or search terms
  useEffect(() => {
    setNoteActiveMatchIdx(0);
    setEmojiMenuOpen(false);
    setAddingTag(false);
    setTagDraft('');
    if (highlightTerms.length > 0) {
      setNoteScrollSeq((s) => s + 1);
    }
  }, [activeFreeNote?.id, searchQuery, selectedTags.length, selectedTag]);

  // F3 / Cmd+G occurrence navigation when viewing a Free Note in the right pane
  useEffect(() => {
    if (!activeFreeNote || highlightTerms.length === 0 || noteRenderedMatchCount <= 0) return;
    const handleKey = (e: KeyboardEvent) => {
      const isF3 = e.key === 'F3';
      const isCmdG = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'g';
      if (!isF3 && !isCmdG) return;
      e.preventDefault();
      const delta = e.shiftKey ? -1 : 1;
      setNoteActiveMatchIdx((prev) => (prev + delta + noteRenderedMatchCount) % noteRenderedMatchCount);
      setNoteScrollSeq((s) => s + 1);
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [activeFreeNote, highlightTerms.length, noteRenderedMatchCount]);

  // Shared unified keyboard navigation for the left results sidebar (same rules as Planificación & Notas)
  type SearchNavRow = TableNavRow & { el: HTMLElement };
  useTableKeyboardNavigation<SearchNavRow>({
    enabled: !sidebarCollapsed,
    rows: [],
    selectedIndex: -1,
    getRowsSnapshot: () => {
      const root = sidebarRef.current;
      if (!root) return { rows: [], selectedIndex: -1 };
      const els = Array.from(
        root.querySelectorAll<HTMLElement>('[data-search-nav-item="true"]')
      ).filter((el) => el.offsetParent !== null);
      const rows: SearchNavRow[] = els.map((el) => {
        const isSection = el.dataset.searchNavSection === 'true';
        return {
          kind: isSection ? 'section' : 'note',
          depth: isSection ? 0 : 1,
          hasChildren: isSection,
          isCollapsed: isSection && el.getAttribute('aria-expanded') === 'false',
          el,
        };
      });
      const activeEl = document.activeElement as HTMLElement | null;
      const selectedIndex = activeEl
        ? els.findIndex((el) => el === activeEl || el.contains(activeEl))
        : -1;
      return { rows, selectedIndex };
    },
    onSelectIndex: (_idx, row) => {
      row.el.focus({ preventScroll: true });
      row.el.scrollIntoView({ block: 'nearest' });
      if (row.kind !== 'section') {
        row.el.click();
      }
    },
    onToggleCollapse: (row) => {
      if (row.kind === 'section') row.el.click();
    },
    onExpandAll: () => {
      setPlanningExpanded(true);
      setNotesExpanded(true);
    },
    onCollapseAll: () => {
      setPlanningExpanded(false);
      setNotesExpanded(false);
    },
    onActivate: (row) => {
      row.el.click();
    },
  });

  const handleJumpToPlanningOccurrence = useCallback(
    (
      item: Pick<PlanResultItem, 'entityType' | 'id' | 'name'>,
      matchIndex: number
    ) => {
      setSelectedResult({
        kind: 'planning',
        entityType: item.entityType,
        id: item.id,
        name: item.name,
      });
      setDetailMatchFocus((prev) => ({
        id: item.id,
        matchIndex,
        seq: (prev?.seq ?? 0) + 1,
      }));
    },
    []
  );

  const handleClearFilters = () => {
    setSearchQuery('');
    setExcludeQuery('');
    setSearchFields({ ...ALL_GANTT_SEARCH_FIELDS });
    setSelectedType('all');
    setSelectedPlatform('all');
    setSelectedAlert('all');
    setSelectedRelease('all');
    setSelectedTeam('all');
    setSelectedTag('all');
    setSelectedTags([]);
    setTagMatchMode('and');
  };

  const handleAddNoteTag = () => {
    if (!activeFreeNote) return;
    const clean = tagDraft.trim().replace(/^#+/, '');
    if (clean && !activeFreeNote.tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      onUpdateNote(activeFreeNote.id, { tags: [...activeFreeNote.tags, clean] });
    }
    setTagDraft('');
    setAddingTag(false);
  };

  const handleStartResize = (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = sidebarWidth;
    const onMove = (ev: MouseEvent) => {
      const next = Math.max(240, Math.min(560, startW + (ev.clientX - startX)));
      setSidebarWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const totalResultsCount = planningResults.length + noteResults.length;

  return (
    <div
      data-testid="universal-search-page"
      className="flex-1 min-h-0 flex overflow-hidden bg-white dark:bg-[#191918]"
    >
      {/* Left Results Panel (unified WORKSPACE_SHELL_TOKENS scaffolding) */}
      {!sidebarCollapsed && (
        <div className="relative flex h-full shrink-0">
          <aside
            ref={sidebarRef}
            data-testid="universal-search-sidebar"
            style={{ width: `${sidebarWidth}px` }}
            className={`h-full shrink-0 ${WORKSPACE_SHELL_TOKENS.splitDividerRight} ${WORKSPACE_SHELL_TOKENS.leftSidebarBg} ${WORKSPACE_SHELL_TOKENS.leftSidebarText} flex flex-col select-none`}
          >
            {/* Top Header Row — matches Planificación & Notas pixel-for-pixel */}
            <div className="min-h-[42px] h-[42px] px-3 flex items-center justify-between gap-1 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <button
                  type="button"
                  data-testid="universal-search-collapse-btn"
                  onClick={() => setSidebarCollapsed(true)}
                  className={WORKSPACE_SHELL_TOKENS.collapseBtnEnabled}
                  title="Ocultar panel de resultados"
                >
                  <PanelLeft className="w-[17px] h-[17px]" />
                </button>
                <span className={WORKSPACE_SHELL_TOKENS.sidebarTitle}>Buscar</span>
              </div>
              <span
                data-testid="universal-search-total-count"
                className="text-[10.5px] font-mono text-[#787774] dark:text-zinc-400 shrink-0"
              >
                {totalResultsCount} {totalResultsCount === 1 ? 'resultado' : 'resultados'}
              </span>
            </div>

            {/* Unified SearchFilterBar with #tag autocomplete + Y/O chips + advanced filters */}
            <div className="px-2.5 pb-2 shrink-0 space-y-1.5">
              <SearchFilterBar
                testIdPrefix="table"
                searchInputVariant="sidebar"
                inputRef={searchInputRef}
                searchInputTestId="universal-search-page-input"
                searchQuery={searchQuery}
                onChangeSearchQuery={setSearchQuery}
                excludeQuery={excludeQuery}
                onChangeExcludeQuery={setExcludeQuery}
                searchFields={searchFields}
                defaultSearchFields={ALL_GANTT_SEARCH_FIELDS}
                onChangeSearchFields={setSearchFields}
                selectedType={selectedType}
                onChangeSelectedType={setSelectedType}
                selectedPlatform={selectedPlatform}
                onChangeSelectedPlatform={setSelectedPlatform}
                selectedAlert={selectedAlert}
                onChangeSelectedAlert={setSelectedAlert}
                releases={releases.filter((r) => !hiddenReleaseIds.includes(r.id))}
                selectedRelease={selectedRelease}
                onChangeSelectedRelease={setSelectedRelease}
                teams={availableTeams}
                selectedTeam={selectedTeam}
                onChangeSelectedTeam={setSelectedTeam}
                tags={availableTags}
                tagSuggestions={availableTagCatalog}
                selectedTag={selectedTag}
                onChangeSelectedTag={setSelectedTag}
                selectedTags={selectedTags}
                onChangeSelectedTags={setSelectedTags}
                tagMatchMode={tagMatchMode}
                onChangeTagMatchMode={setTagMatchMode}
                showSubtasksOnFilter={false}
                onChangeShowSubtasksOnFilter={() => {}}
                showSubtasksToggle={false}
                showParentsOnFilter={false}
                onChangeShowParentsOnFilter={() => {}}
                showParentsToggle={false}
                searchPlaceholder='Buscar en Planificación y Notas… #tag, "exacta", OR'
                shortcutHint="⌘F"
                shortcutTitle="Enfocar Búsqueda Universal (⌘F / Ctrl+F)"
                onClearFilters={handleClearFilters}
              />
            </div>

            {/* Scrollable Flat Results List: Section 1 (Planificación) + Section 2 (Notas) */}
            <div
              data-testid="universal-search-results-list"
              className="flex-1 min-h-0 overflow-y-auto px-2 pb-4 space-y-3"
            >
              {totalResultsCount === 0 ? (
                <div className="px-3 py-10 text-center text-xs text-[#8A8A84] dark:text-zinc-400 space-y-2">
                  <Search className="w-6 h-6 mx-auto opacity-35" />
                  <p>No se encontraron resultados para los criterios actuales.</p>
                  {hasAnySearchOrFilter && (
                    <button
                      type="button"
                      onClick={handleClearFilters}
                      className="px-2.5 py-1 rounded-[5px] border border-[#DFDFDA] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium text-[#191918] dark:text-zinc-200 cursor-pointer"
                    >
                      Limpiar búsqueda y filtros
                    </button>
                  )}
                </div>
              ) : (
                <>
                  {/* SECTION 1: Planificación (flat, NO hierarchy) */}
                  <div className="space-y-0.5">
                    <button
                      type="button"
                      data-testid="universal-search-planning-section-toggle"
                      data-search-nav-item="true"
                      data-search-nav-section="true"
                      aria-expanded={planningExpanded}
                      onClick={() => setPlanningExpanded((v) => !v)}
                      className="w-full px-1.5 py-1 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70"
                    >
                      <span className="inline-flex items-center gap-1">
                        <ChevronRight
                          className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                            planningExpanded ? 'rotate-90' : ''
                          }`}
                        />
                        <span>Planificación</span>
                      </span>
                      <span
                        data-testid="universal-search-planning-count"
                        className="text-[10px] font-mono opacity-75"
                      >
                        {planningResults.length}
                      </span>
                    </button>

                    {planningExpanded && (
                      <div className="space-y-0.5">
                        {planningResults.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-[#8A8A84] dark:text-zinc-500 italic">
                            Sin coincidencias en Planificación
                          </div>
                        ) : (
                          planningResults.map((row) => {
                            const isSelected =
                              selectedResult?.kind === 'planning' &&
                              selectedResult.entityType === row.entityType &&
                              selectedResult.id === row.id;
                            return (
                              <div
                                key={row.key}
                                role="button"
                                tabIndex={0}
                                data-testid={`universal-search-plan-row-${row.entityType}-${row.id}`}
                                data-search-nav-item="true"
                                onClick={() =>
                                  setSelectedResult({
                                    kind: 'planning',
                                    entityType: row.entityType,
                                    id: row.id,
                                    name: row.name,
                                  })
                                }
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedResult({
                                      kind: 'planning',
                                      entityType: row.entityType,
                                      id: row.id,
                                      name: row.name,
                                    });
                                  }
                                }}
                                className={`group min-h-[32px] px-2 py-1 rounded-[6px] flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 ${
                                  isSelected
                                    ? 'bg-white dark:bg-[#2A2A28] border border-indigo-400 dark:border-indigo-600 text-[#191918] dark:text-[#F2F2EF] shadow-xs font-medium'
                                    : 'border border-transparent text-[#37352F] dark:text-[#D5D5D0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055]'
                                }`}
                              >
                                {/* Kind icon */}
                                <span className="w-4 h-4 inline-flex items-center justify-center shrink-0">
                                  {row.entityType === 'release' ? (
                                    <Rocket className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                                  ) : row.entityType === 'project' ? (
                                    <FolderKanban className="w-3 h-3 text-indigo-600 dark:text-indigo-400" />
                                  ) : row.badgeLabel === 'HITO' ? (
                                    <Diamond className="w-2.5 h-2.5 fill-current text-amber-600 dark:text-amber-400" />
                                  ) : (
                                    <CheckSquare className="w-3 h-3 text-sky-600 dark:text-sky-400" />
                                  )}
                                </span>

                                {/* Type / Code badge */}
                                <span
                                  className={`px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 ${row.badgeCls}`}
                                  title={row.code || row.badgeLabel}
                                >
                                  {row.badgeLabel}
                                </span>

                                {/* Highlighted flat title + optional parent subtitle */}
                                <div className="flex-1 min-w-0">
                                  <div className="truncate text-[12.5px] leading-snug">
                                    <SearchHighlightText text={row.name} terms={highlightTerms} />
                                  </div>
                                  {(row.code && row.code !== row.name) || row.subtitle ? (
                                    <div className="truncate text-[10px] font-mono text-[#8A8A84] dark:text-zinc-500">
                                      {row.code && row.code !== row.name ? (
                                        <SearchHighlightText text={row.code} terms={highlightTerms} />
                                      ) : null}
                                      {row.code && row.code !== row.name && row.subtitle ? ' · ' : ''}
                                      {row.subtitle || ''}
                                    </div>
                                  ) : null}
                                </div>

                                {/* Exact same hover/click occurrence badge + portaled popover as Planificación */}
                                {row.summary.totalCount > 0 && (
                                  <RowSearchMatchBadge
                                    testId={`universal-search-plan-badge-${row.entityType}-${row.id}`}
                                    entityLabel={row.name}
                                    summary={row.summary}
                                    terms={highlightTerms}
                                    visibleColKeys={EMPTY_VISIBLE_COLS}
                                    isSeguimientoHidden={true}
                                    onJumpToOccurrence={(matchIdx) =>
                                      handleJumpToPlanningOccurrence(row, matchIdx)
                                    }
                                  />
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>

                  {/* SECTION 2: Notas libres (flat, NO hierarchy) */}
                  <div className="space-y-0.5 pt-1 border-t border-[#E6E6E0] dark:border-zinc-800">
                    <button
                      type="button"
                      data-testid="universal-search-notes-section-toggle"
                      data-search-nav-item="true"
                      data-search-nav-section="true"
                      aria-expanded={notesExpanded}
                      onClick={() => setNotesExpanded((v) => !v)}
                      className="w-full px-1.5 py-1 rounded-[5px] flex items-center justify-between text-[11px] font-medium text-[#8A8A84] dark:text-[#7D7C78] hover:text-[#37352F] dark:hover:text-[#C8C8C3] hover:bg-black/[0.03] dark:hover:bg-white/[0.03] transition cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70"
                    >
                      <span className="inline-flex items-center gap-1">
                        <ChevronRight
                          className={`w-3 h-3 shrink-0 transition-transform duration-150 ${
                            notesExpanded ? 'rotate-90' : ''
                          }`}
                        />
                        <span>Notas</span>
                      </span>
                      <span
                        data-testid="universal-search-notes-count"
                        className="text-[10px] font-mono opacity-75"
                      >
                        {noteResults.length}
                      </span>
                    </button>

                    {notesExpanded && (
                      <div className="space-y-0.5">
                        {noteResults.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-[#8A8A84] dark:text-zinc-500 italic">
                            Sin coincidencias en Notas
                          </div>
                        ) : (
                          noteResults.map((row) => {
                            const isSelected =
                              selectedResult?.kind === 'note' && selectedResult.id === row.note.id;
                            return (
                              <div
                                key={row.key}
                                role="button"
                                tabIndex={0}
                                data-testid={`universal-search-note-row-${row.note.id}`}
                                data-search-nav-item="true"
                                onClick={() => setSelectedResult({ kind: 'note', id: row.note.id })}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    setSelectedResult({ kind: 'note', id: row.note.id });
                                  }
                                }}
                                className={`group min-h-[30px] px-2 py-1 rounded-[6px] flex items-center gap-1.5 cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/70 ${
                                  isSelected
                                    ? 'bg-white dark:bg-[#2A2A28] border border-indigo-400 dark:border-indigo-600 text-[#191918] dark:text-[#F2F2EF] shadow-xs font-medium'
                                    : 'border border-transparent text-[#37352F] dark:text-[#D5D5D0] hover:bg-black/[0.04] dark:hover:bg-white/[0.055]'
                                }`}
                              >
                                {renderNoteIcon(row.note.icon)}
                                <span className="px-1 py-0 rounded-[3px] text-[9px] font-mono font-bold border shrink-0 bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700">
                                  NOTA
                                </span>
                                <span className="flex-1 min-w-0 truncate text-[12.5px] leading-snug">
                                  <SearchHighlightText text={row.title} terms={highlightTerms} />
                                </span>
                                {row.note.pinned && (
                                  <Pin className="w-3 h-3 text-amber-500 shrink-0" />
                                )}
                                {row.matchCount > 0 && (
                                  <span
                                    data-testid={`universal-search-note-count-${row.note.id}`}
                                    className="px-1.5 py-0 rounded-full bg-amber-100 dark:bg-amber-950/70 text-amber-800 dark:text-amber-300 border border-amber-300/70 dark:border-amber-800 text-[9.5px] font-mono font-bold shrink-0"
                                  >
                                    {row.matchCount}
                                  </span>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </aside>

          {/* Resizable divider handle */}
          <div
            role="separator"
            aria-orientation="vertical"
            onMouseDown={handleStartResize}
            className="w-1.5 -ml-0.5 cursor-col-resize hover:bg-indigo-500/35 active:bg-indigo-500/60 transition-colors shrink-0 z-10"
            title="Arrastra para ajustar el ancho de la lista de resultados"
          />
        </div>
      )}

      {/* Right Detail Panel: ProjectDetailView for Planning OR Free Note Editor for Notes */}
      <div
        data-testid="universal-search-detail-container"
        className="flex-1 min-w-0 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#191918]"
      >
        {/* Slim right top bar when sidebar is collapsed */}
        {sidebarCollapsed && (
          <div className="min-h-[42px] h-[42px] px-3 border-b border-[#E6E6E0] dark:border-zinc-800 flex items-center gap-2 shrink-0 bg-[#FAFAF8] dark:bg-[#1E1E1D]">
            <button
              type="button"
              data-testid="universal-search-expand-btn"
              onClick={() => setSidebarCollapsed(false)}
              className={WORKSPACE_SHELL_TOKENS.collapseBtnEnabled}
              title="Mostrar panel de resultados"
            >
              <PanelLeft className="w-[17px] h-[17px]" />
            </button>
            <span className={WORKSPACE_SHELL_TOKENS.sidebarTitle}>Buscar</span>
          </div>
        )}

        {selectedResult?.kind === 'planning' ? (
          <ProjectDetailView
            selectedEntity={{
              type: selectedResult.entityType,
              id: selectedResult.id,
              name: selectedResult.name,
            }}
            releases={releases}
            projects={projects}
            items={items}
            notes={notes}
            developers={developers}
            mentionCandidates={mentionCandidates}
            liveEntityIds={liveEntityIds}
            searchHighlightTerms={highlightTerms}
            initialSearchMatchIdx={
              detailMatchFocus?.id === selectedResult.id ? detailMatchFocus.matchIndex : 0
            }
            searchScrollSeq={
              detailMatchFocus?.id === selectedResult.id ? detailMatchFocus.seq : 0
            }
            onUpdateProject={onUpdateProject}
            onUpdateItems={onUpdateItems}
            onCreateDeveloper={onCreateDeveloper}
            onCreateTaskInProject={onCreateTaskInProject}
            onUpdateNote={onUpdateNote}
            onEnsureLinkedNote={onEnsureLinkedNote}
            onClickMention={(mention) => {
              const targetType: 'release' | 'project' | 'task' =
                mention.entityType === 'milestone' ? 'task' : mention.entityType;
              setSelectedResult({
                kind: 'planning',
                entityType: targetType,
                id: mention.id,
                name: mention.label,
              });
            }}
            onSelectEntity={(nextEntity) => {
              setSelectedResult({
                kind: 'planning',
                entityType: nextEntity.type,
                id: nextEntity.id,
                name: nextEntity.name,
              });
            }}
            onSwitchViewFormat={(fmt) => {
              onOpenPlanningEntity(
                {
                  type: selectedResult.entityType,
                  id: selectedResult.id,
                  name: selectedResult.name,
                },
                fmt
              );
            }}
            onOpenNoteInNotesPage={onOpenNoteInNotesPage}
          />
        ) : activeFreeNote ? (
          <div
            data-testid="universal-search-note-detail"
            data-note-id={activeFreeNote.id}
            className="flex-1 min-h-0 flex flex-col overflow-hidden bg-white dark:bg-[#191918] text-[#191918] dark:text-[#ECECE9]"
          >
            {/* Same SearchContextBanner + F3 / ⌘G occurrence navigation as Notas */}
            {highlightTerms.length > 0 && (
              <SearchContextBanner
                result={null}
                positiveTerms={highlightTerms}
                activeMatchIdx={noteActiveMatchIdx}
                matchCount={noteRenderedMatchCount}
                onChangeActiveMatchIdx={(nextIdx) => {
                  setNoteActiveMatchIdx(nextIdx);
                  setNoteScrollSeq((s) => s + 1);
                }}
              />
            )}

            {/* Slim Note Action Header (mirrors Notas page) */}
            <div className="min-h-[42px] px-4 py-1.5 border-b border-[#EAEAE5] dark:border-zinc-800 flex items-center justify-between gap-2 shrink-0 bg-[#FAFAF8]/80 dark:bg-[#1E1E1D]">
              <div className="flex items-center gap-1.5 min-w-0 text-xs text-[#6B6B66] dark:text-zinc-400">
                {renderNoteIcon(activeFreeNote.icon)}
                <span className="truncate font-medium text-[#191918] dark:text-zinc-100">
                  {activeFreeNote.title.trim() || 'Sin título'}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {onTogglePinNote && (
                  <button
                    type="button"
                    onClick={() => onTogglePinNote(activeFreeNote.id)}
                    className="p-1.5 rounded-[5px] hover:bg-black/5 dark:hover:bg-white/10 text-[#6B6B66] dark:text-zinc-400 cursor-pointer"
                    title={activeFreeNote.pinned ? 'Quitar de Fijadas' : 'Fijar nota'}
                  >
                    {activeFreeNote.pinned ? (
                      <PinOff className="w-3.5 h-3.5 text-amber-500" />
                    ) : (
                      <Pin className="w-3.5 h-3.5" />
                    )}
                  </button>
                )}
                {onDuplicateNote && (
                  <button
                    type="button"
                    onClick={() => {
                      const dup = onDuplicateNote(activeFreeNote.id);
                      if (dup) setSelectedResult({ kind: 'note', id: dup.id });
                    }}
                    className="p-1.5 rounded-[5px] hover:bg-black/5 dark:hover:bg-white/10 text-[#6B6B66] dark:text-zinc-400 cursor-pointer"
                    title="Duplicar nota"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                )}
                {onDeleteNote && (
                  <button
                    type="button"
                    onClick={() => onDeleteNote(activeFreeNote.id)}
                    className="p-1.5 rounded-[5px] hover:bg-rose-50 dark:hover:bg-rose-950/50 text-[#6B6B66] hover:text-rose-600 dark:text-zinc-400 dark:hover:text-rose-400 cursor-pointer"
                    title="Eliminar nota"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  data-testid="universal-search-open-in-notes-btn"
                  onClick={() => onOpenNoteInNotesPage(activeFreeNote.id)}
                  className="px-2 py-1 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 inline-flex items-center gap-1 text-[11px] font-medium text-[#191918] dark:text-zinc-100 cursor-pointer"
                  title="Abrir esta nota en la página Notas"
                >
                  <span>Abrir en Notas</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </div>

            {/* Editable Note Body (same NotionLiteEditor + title + tags as Notas page) */}
            <div className="flex-1 min-h-0 overflow-y-auto">
              <div className="max-w-3xl mx-auto px-6 sm:px-10 py-6 space-y-4">
                <div className="flex items-start gap-2.5">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setEmojiMenuOpen((v) => !v)}
                      className="w-9 h-9 rounded-[8px] hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-2xl cursor-pointer transition"
                      title="Cambiar icono"
                    >
                      {activeFreeNote.icon || '📄'}
                    </button>
                    {emojiMenuOpen && (
                      <div className="absolute left-0 top-10 z-30 p-2 rounded-[8px] border border-[#DFDFDA] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl grid grid-cols-6 gap-1 w-52">
                        {FREE_NOTE_EMOJI_OPTIONS.map((em) => (
                          <button
                            key={em}
                            type="button"
                            onClick={() => {
                              onUpdateNote(activeFreeNote.id, { icon: em });
                              setEmojiMenuOpen(false);
                            }}
                            className="w-7 h-7 rounded hover:bg-black/5 dark:hover:bg-white/10 flex items-center justify-center text-base cursor-pointer"
                          >
                            {em}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                  <input
                    type="text"
                    data-testid="universal-search-note-title-input"
                    value={activeFreeNote.title}
                    onChange={(e) => onUpdateNote(activeFreeNote.id, { title: e.target.value })}
                    placeholder="Sin título"
                    className="flex-1 min-w-0 bg-transparent text-2xl sm:text-3xl font-bold tracking-tight outline-none text-[#191918] dark:text-[#F2F2EF] placeholder:text-[#C5C5BF] dark:placeholder:text-zinc-600"
                  />
                </div>

                {/* Tags Strip (structured + inline + add tag) */}
                <div className="flex items-center gap-1.5 flex-wrap text-xs pb-2 border-b border-[#EFEFEB] dark:border-zinc-800/80">
                  <Tag className="w-3.5 h-3.5 text-[#8A8A84] shrink-0" />
                  {activeFreeNote.tags.map((tag) => (
                    <span
                      key={tag}
                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[10.5px] font-semibold"
                    >
                      <span>#{tag}</span>
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateNote(activeFreeNote.id, {
                            tags: activeFreeNote.tags.filter((t) => t !== tag),
                          })
                        }
                        className="hover:text-rose-600 cursor-pointer"
                        title={`Quitar #${tag}`}
                      >
                        <X className="w-2.5 h-2.5" />
                      </button>
                    </span>
                  ))}
                  {activeFreeNoteInlineTags.map((item) => {
                    const prefix =
                      item.kind === 'release'
                        ? '🚀 '
                        : item.kind === 'qg'
                        ? '◆ '
                        : item.kind === 'date'
                        ? '📅 '
                        : '#';
                    const cls =
                      item.kind === 'release'
                        ? 'bg-emerald-50 dark:bg-emerald-950/50 border-emerald-300/80 dark:border-emerald-700/80 text-emerald-800 dark:text-emerald-200'
                        : item.kind === 'qg'
                        ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300/80 dark:border-amber-700/80 text-amber-800 dark:text-amber-200'
                        : item.kind === 'date'
                        ? 'bg-sky-50 dark:bg-sky-950/50 border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200'
                        : 'bg-violet-50 dark:bg-violet-950/50 border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200';
                    return (
                      <span
                        key={`inline-${item.kind}-${item.tag}`}
                        className={`inline-flex items-center px-1.5 py-0.5 rounded-[4px] border font-mono text-[10.5px] font-semibold ${cls}`}
                        title={`Etiqueta autodetectada (${item.kind}) en el texto`}
                      >
                        {`${prefix}${item.tag}`}
                      </span>
                    );
                  })}
                  {addingTag ? (
                    <>
                      <input
                        type="text"
                        list="universal-search-note-tags-datalist"
                        autoFocus
                        value={tagDraft}
                        onChange={(e) => setTagDraft(e.target.value)}
                        onBlur={handleAddNoteTag}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddNoteTag();
                          } else if (e.key === 'Escape') {
                            setAddingTag(false);
                            setTagDraft('');
                          }
                        }}
                        placeholder="etiqueta"
                        className="w-28 px-1.5 py-0.5 rounded-[4px] border border-indigo-400 bg-white dark:bg-zinc-900 font-mono text-[10.5px] outline-none"
                      />
                      <datalist id="universal-search-note-tags-datalist">
                        {mergeTagsPreservingCase(
                          availableTags,
                          developers.map((d) => formatDeveloperSystemTag(d.name))
                        ).map((t) => (
                          <option key={t} value={t} />
                        ))}
                      </datalist>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setAddingTag(true)}
                      className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-[4px] border border-dashed border-[#D8D8D2] dark:border-zinc-700 text-[10.5px] text-[#787774] dark:text-zinc-400 hover:border-indigo-400 hover:text-indigo-600 dark:hover:text-indigo-300 cursor-pointer"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Etiqueta</span>
                    </button>
                  )}
                </div>

                {/* Live NotionLiteEditor with Search Highlighting + F3 / ⌘G */}
                <NotionLiteEditor
                  key={activeFreeNote.id}
                  contentHtml={activeFreeNote.contentHtml}
                  onChangeHtml={(nextHtml) =>
                    onUpdateNote(activeFreeNote.id, { contentHtml: nextHtml })
                  }
                  mentionCandidates={mentionCandidates}
                  liveEntityIds={liveEntityIds}
                  onClickMention={(mention) => {
                    const targetType: 'release' | 'project' | 'task' =
                      mention.entityType === 'milestone' ? 'task' : mention.entityType;
                    setSelectedResult({
                      kind: 'planning',
                      entityType: targetType,
                      id: mention.id,
                      name: mention.label,
                    });
                  }}
                  searchHighlightTerms={highlightTerms}
                  activeSearchMatchIdx={noteActiveMatchIdx}
                  searchScrollSeq={noteScrollSeq}
                  onSearchMatchCountChange={setNoteRenderedMatchCount}
                  tagSuggestions={availableTagCatalog}
                />
              </div>
            </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-[#8A8A84] dark:text-zinc-500 space-y-2">
            <Search className="w-10 h-10 opacity-30" />
            <p className="text-sm font-medium text-[#55544E] dark:text-zinc-300">
              Selecciona un resultado de Planificación o Notas
            </p>
            <p className="text-xs max-w-sm">
              Usa <kbd className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 font-mono text-[10px]">⌘F</kbd> para buscar por texto libre, frases exactas, operadores <code className="font-mono">AND/OR</code> o <code className="font-mono">#etiquetas</code>.
            </p>
          </div>
        )}
      </div>
    </div>
  );
};
