import React, { useEffect, useState } from 'react';
import {
  X,
  Settings,
  Sliders,
  Rows,
  Calendar,
  Eye,
  EyeOff,
  Plus,
  RotateCcw,
  RotateCw,
  Rocket,
  History,
  HelpCircle,
  Sparkles,
  Search,
  Tag,
  Users,
  CheckCircle2,
  FolderKanban,
  Lock,
  Trash2,
  HardDrive,
  Database,
  RefreshCw,
  Download,
} from 'lucide-react';
import {
  collectStorageDiagnostics,
  computeStorageDiagnosticsFromEntries,
  ExportModuleId,
  formatBytesEs,
  isIndexedDbAvailable,
  StorageDiagnosticsSnapshot,
} from '../utils/indexedDbStorage';
import {
  DEFAULT_EXPORT_MODULES,
  DEFAULT_EXPORT_OPTIONS,
  EXPORT_MODULE_META,
  ExportBackupOptions,
  formatRelativeBackupDateEs,
  FULL_BACKUP_MODULES,
} from '../utils/backupExportEngine';
import { RELEASE_MILESTONE_DEFINITIONS } from '../utils/releaseEngine';
import {
  APP_VERSION,
  AntiDuplicateConfig,
  DEFAULT_ANTI_DUPLICATE_CONFIG,
  DEFAULT_TICKET_TYPE_RULES,
  DEFAULT_TRUNCATE_CHAR_LIMIT,
  Developer,
  GanttItem,
  GanttProject,
  PlanHistoryEntry,
  PROJECT_COLORS,
  Release,
  ReleaseGuideVisibility,
  TaskColor,
  TicketTypeRule,
  WorkCalendarConfig,
} from '../types/gantt';
import { RELEASE_NOTES } from '../data/releaseNotes';
import type { FreeNote, FreeNoteTemplate } from '../types/notes';
import { FREE_NOTE_TEMPLATES } from '../utils/notesEngine';
import { collectUnifiedTagCatalog, formatDeveloperSystemTag } from '../utils/tagEngine';
import { ReleasesModal } from './ReleasesModal';
import { PlanHistoryPage } from './PlanHistoryPage';
import { HelpPage } from './HelpPage';

export type SettingsCategory = 'general' | 'projects' | 'releases' | 'developers' | 'tags' | 'history' | 'help' | 'changelog';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialCategory?: SettingsCategory;
  onCategoryChange?: (category: SettingsCategory) => void;
  // General settings
  truncateCharLimit: number;
  onChangeTruncateCharLimit: (limit: number) => void;
  showRowSeparators?: boolean;
  onToggleRowSeparators?: () => void;
  showWeekendShading?: boolean;
  onToggleWeekendShading?: () => void;
  hiddenReleaseCount: number;
  onResetHiddenReleases?: () => void;
  onOpenReleaseNotes?: () => void;
  workCalendar?: WorkCalendarConfig;
  onChangeWorkCalendar?: (next: WorkCalendarConfig) => void;
  antiDuplicateConfig?: AntiDuplicateConfig;
  onChangeAntiDuplicateConfig?: (next: AntiDuplicateConfig) => void;
  ticketTypeRules?: TicketTypeRule[];
  onChangeTicketTypeRules?: (next: TicketTypeRule[]) => void;
  // Projects visibility & management category
  selectedProjectIds?: string[];
  hiddenReleaseIds?: string[];
  onToggleSelectProject?: (projectId: string) => void;
  onSelectAllProjects?: () => void;
  onDeselectAllProjects?: () => void;
  onDeleteProject?: (projectId: string) => void;
  onCreateNewProject?: () => void;
  // Releases category (optional for backward compatibility)
  releases?: Release[];
  projects?: GanttProject[];
  items?: GanttItem[];
  guideVisibility?: ReleaseGuideVisibility;
  onChangeGuideVisibility?: (vis: ReleaseGuideVisibility) => void;
  onUpdateReleases?: (releases: Release[]) => void;
  onAssignProjectToRelease?: (projectId: string, releaseId?: string) => void;
  // History category (optional for backward compatibility)
  history?: PlanHistoryEntry[];
  historyIndex?: number;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  onRestoreSnapshot?: (entry: PlanHistoryEntry, index: number) => void;
  onRevertEntry?: (entry: PlanHistoryEntry, index: number) => void;
  onClearHistory?: () => void;
  clearHistoryOnCommit?: boolean;
  onToggleClearHistoryOnCommit?: () => void;
  onExportBackupJSON?: (options?: ExportBackupOptions) => void;
  exportBackupOptions?: ExportBackupOptions;
  onChangeExportBackupOptions?: (next: ExportBackupOptions) => void;
  exportModuleSizes?: Partial<Record<ExportModuleId, number>>;
  getExportPreviewBytes?: (options: ExportBackupOptions) => number;
  lastBackupAt?: string | null;
  commitsCount?: number;
  onClearCommits?: () => void;
  noteTemplates?: FreeNoteTemplate[];
  onChangeNoteTemplates?: (next: FreeNoteTemplate[]) => void;
  showQuickNoteTemplates?: boolean;
  onToggleShowQuickNoteTemplates?: () => void;
  // Tags management category
  notes?: FreeNote[];
  onRenameTagAcrossPlan?: (oldTag: string, newTag: string) => void;
  onDeleteTagAcrossPlan?: (tag: string) => void;
  onOpenTagUsage?: (usage: {
    kind: 'release' | 'project' | 'task' | 'milestone' | 'note';
    id: string;
    label: string;
  }) => void;
  // Developers catalog category
  developers?: Developer[];
  onCreateDeveloper?: (input: { name: string; role?: string; team?: string; email?: string }) => Developer | null;
  onUpdateDeveloper?: (id: string, patch: Partial<Omit<Developer, 'id'>>) => void;
  onDeleteDeveloper?: (id: string) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialCategory = 'general',
  onCategoryChange,
  truncateCharLimit,
  onChangeTruncateCharLimit,
  showRowSeparators = false,
  onToggleRowSeparators,
  showWeekendShading = false,
  onToggleWeekendShading,
  hiddenReleaseCount,
  onResetHiddenReleases,
  onOpenReleaseNotes,
  workCalendar = { workdaysOnly: false, holidays: [] },
  onChangeWorkCalendar,
  antiDuplicateConfig = DEFAULT_ANTI_DUPLICATE_CONFIG,
  onChangeAntiDuplicateConfig,
  ticketTypeRules = DEFAULT_TICKET_TYPE_RULES,
  onChangeTicketTypeRules,
  releases = [],
  projects = [],
  items = [],
  selectedProjectIds,
  hiddenReleaseIds = [],
  onToggleSelectProject,
  onSelectAllProjects,
  onDeselectAllProjects,
  onDeleteProject,
  onCreateNewProject,
  guideVisibility = 'selected',
  onChangeGuideVisibility,
  onUpdateReleases,
  onAssignProjectToRelease,
  history = [],
  historyIndex = 0,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onRestoreSnapshot,
  onRevertEntry,
  onClearHistory,
  clearHistoryOnCommit = true,
  onToggleClearHistoryOnCommit,
  onExportBackupJSON,
  exportBackupOptions = DEFAULT_EXPORT_OPTIONS,
  onChangeExportBackupOptions,
  exportModuleSizes,
  getExportPreviewBytes,
  lastBackupAt = null,
  commitsCount = 0,
  onClearCommits,
  noteTemplates = FREE_NOTE_TEMPLATES,
  onChangeNoteTemplates,
  showQuickNoteTemplates = true,
  onToggleShowQuickNoteTemplates,
  notes = [],
  onRenameTagAcrossPlan,
  onDeleteTagAcrossPlan,
  onOpenTagUsage,
  developers = [],
  onCreateDeveloper,
  onUpdateDeveloper,
  onDeleteDeveloper,
}) => {
  const [activeCategory, setActiveCategory] = useState<SettingsCategory>(initialCategory);
  const [categorySearch, setCategorySearch] = useState('');
  const [projectSearch, setProjectSearch] = useState('');
  const [tagSearch, setTagSearch] = useState('');
  const [tagCategoryFilter, setTagCategoryFilter] = useState<
    'all' | 'system' | 'structured' | 'inline'
  >('all');
  const [renamingTagKey, setRenamingTagKey] = useState<string | null>(null);
  const [renameTagDraft, setRenameTagDraft] = useState('');
  const [expandedTagKeys, setExpandedTagKeys] = useState<Set<string>>(() => new Set());
  const [holidayInput, setHolidayInput] = useState('');
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [tplIcon, setTplIcon] = useState('📝');
  const [tplName, setTplName] = useState('');
  const [tplDescription, setTplDescription] = useState('');
  const [tplContent, setTplContent] = useState('');
  const [storageStats, setStorageStats] = useState<StorageDiagnosticsSnapshot>(() =>
    computeStorageDiagnosticsFromEntries([], [], {
      indexedDbAvailable: isIndexedDbAvailable(),
    })
  );
  const [isRefreshingStorage, setIsRefreshingStorage] = useState(false);

  const refreshStorageStats = React.useCallback(async () => {
    setIsRefreshingStorage(true);
    try {
      const next = await collectStorageDiagnostics();
      setStorageStats(next);
    } finally {
      setIsRefreshingStorage(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setActiveCategory(initialCategory);
    }
  }, [isOpen, initialCategory]);

  useEffect(() => {
    if (!isOpen || activeCategory !== 'general') return;
    void refreshStorageStats();
  }, [isOpen, activeCategory, history.length, items.length, projects.length, refreshStorageStats]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen, onClose]);

  const [newTicketTypeLabel, setNewTicketTypeLabel] = useState('');
  const [newTicketTypePrefixes, setNewTicketTypePrefixes] = useState('');
  const [devSearch, setDevSearch] = useState('');
  const [newDevName, setNewDevName] = useState('');
  const [newDevRole, setNewDevRole] = useState('');
  const [newDevTeam, setNewDevTeam] = useState('');
  const [newDevEmail, setNewDevEmail] = useState('');
  const [editingDevId, setEditingDevId] = useState<string | null>(null);
  const [editingDevDraft, setEditingDevDraft] = useState<{ name: string; role: string; team: string; email: string }>({
    name: '',
    role: '',
    team: '',
    email: '',
  });

  const tagUsages = React.useMemo(
    () =>
      collectUnifiedTagCatalog({
        releases,
        projects,
        items,
        notes,
        developers,
        selectedProjectIds,
        hiddenReleaseIds,
      }),
    [releases, projects, items, notes, developers, selectedProjectIds, hiddenReleaseIds]
  );

  if (!isOpen) return null;

  const presets = [20, 28, 37, 50, 75, 100];
  const sampleName =
    'Proyecto de Integración y Despliegue Continuo Multiplataforma para Clientes Corporativos';

  const categories: {
    id: SettingsCategory;
    label: string;
    subtitle: string;
    icon: React.ReactNode;
    iconBg: string;
    badge?: string | number;
    keywords: string;
  }[] = [
    {
      id: 'general',
      label: 'General',
      subtitle: 'Vista, tabla, calendario y visibilidad',
      icon: <Settings className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-zinc-600 dark:bg-zinc-500',
      keywords: 'general vista truncado separadores fin de semana festivos laborables visibilidad commits historial almacenamiento',
    },
    {
      id: 'projects',
      label: 'Proyectos',
      subtitle: 'Visibilidad, selección y gestión de proyectos',
      icon: <FolderKanban className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-violet-600',
      badge:
        projects.length > 0
          ? `${selectedProjectIds ? selectedProjectIds.length : projects.length}/${projects.length}`
          : undefined,
      keywords: 'proyectos visibilidad ocultar mostrar seleccionar eliminar crear bloqueo',
    },
    {
      id: 'releases',
      label: 'Catálogo Releases',
      subtitle: 'Catálogo, hitos QG y líneas guía',
      icon: <Rocket className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-indigo-600',
      badge: releases.length > 0 ? releases.length : undefined,
      keywords: 'releases catalogo hitos qg calendario excel importar exportar lineas guia proyectos',
    },
    {
      id: 'developers',
      label: 'Desarrolladores',
      subtitle: 'Catálogo de personas y asignaciones',
      icon: <Users className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-sky-600',
      badge: developers.length > 0 ? developers.length : undefined,
      keywords: 'desarrolladores developers devs equipo personas asignar rol email',
    },
    {
      id: 'tags',
      label: 'Etiquetas',
      subtitle: 'Catálogo, usos, renombrar y eliminar',
      icon: <Tag className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-teal-600',
      badge: tagUsages.length > 0 ? tagUsages.length : undefined,
      keywords: 'etiquetas tags hash usos buscar renombrar eliminar release proyecto tarea ocultos',
    },
    {
      id: 'history',
      label: 'Historial',
      subtitle: 'Cambios paso a paso y agrupados',
      icon: <History className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-emerald-600',
      badge: history.length > 0 ? history.length : undefined,
      keywords: 'historial cambios undo redo restaurar cronologico agrupado',
    },
    {
      id: 'help',
      label: 'Ayuda',
      subtitle: 'Guía rápida, atajos y documentación',
      icon: <HelpCircle className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-amber-500',
      keywords: 'ayuda guia manual atajos teclado dependencias cpm holgura enfoque tutorial',
    },
    {
      id: 'changelog',
      label: 'Versiones',
      subtitle: `Changelog · v${APP_VERSION}`,
      icon: <Sparkles className="w-3.5 h-3.5 text-white" />,
      iconBg: 'bg-sky-600',
      badge: `v${APP_VERSION}`,
      keywords: 'versiones changelog novedades notas release notes actualizacion',
    },
  ];

  const filteredCategories = categories.filter((c) => {
    if (!categorySearch.trim()) return true;
    const q = categorySearch.toLowerCase();
    return (
      c.label.toLowerCase().includes(q) ||
      c.subtitle.toLowerCase().includes(q) ||
      c.keywords.includes(q)
    );
  });

  const activeCategoryMeta =
    categories.find((c) => c.id === activeCategory) || categories[0];

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="settings-modal"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className="relative w-full max-w-6xl h-[88vh] bg-white dark:bg-[#141413] border border-[#0C0C09] dark:border-zinc-700 rounded-[12px] shadow-2xl overflow-hidden flex text-xs select-none"
        onClick={(e) => e.stopPropagation()}
      >
        {/* LEFT SIDEBAR: macOS System Settings vertical category list */}
        <aside
          data-testid="settings-sidebar"
          className="w-56 sm:w-64 shrink-0 border-r border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1] dark:bg-zinc-950/90 flex flex-col p-3 gap-3"
        >
          {/* Search input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="settings-category-search"
              value={categorySearch}
              onChange={(e) => setCategorySearch(e.target.value)}
              placeholder="Buscar ajustes..."
              className="w-full pl-8 pr-2.5 py-1.5 rounded-[7px] bg-white dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 text-xs text-[#0C0C09] dark:text-zinc-100 placeholder-[#6B6B66] dark:placeholder-zinc-500 outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>

          {/* App Identity Header */}
          <div className="flex items-center gap-2.5 px-2 py-1.5 rounded-[8px] bg-white/70 dark:bg-zinc-900/60 border border-[#E2E2DC]/80 dark:border-zinc-800/80">
            <div className="w-8 h-8 rounded-full bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] flex items-center justify-center shrink-0">
              <Settings className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <div className="font-bold text-xs text-[#0C0C09] dark:text-white truncate">
                GanttFlow
              </div>
              <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 truncate">
                Configuración · v{APP_VERSION}
              </div>
            </div>
          </div>

          {/* Vertical Category List */}
          <nav className="flex-1 overflow-y-auto space-y-1" aria-label="Categorías de configuración">
            {filteredCategories.map((cat) => {
              const isActive = activeCategory === cat.id;
              const categoryHints: Record<SettingsCategory, string> = {
                general: 'Ajustes generales de visualización, calendario laboral y copias de seguridad (atajo: G)',
                projects: 'Seleccionar proyectos visibles en el espacio de trabajo, crear o eliminar proyectos',
                releases: 'Catálogo de releases oficiales, fechas e hitos Quality Gate',
                developers: 'Catálogo global de desarrolladores para asignar a proyectos (nombre, rol, equipo, email)',
                tags: 'Catálogo completo de etiquetas usadas, elementos asignados, renombrar y eliminar',
                history: 'Historial cronológico y agrupado de todos los cambios del plan (atajo: H)',
                help: 'Manual interactivo, guía de funcionalidades y atajos de teclado (atajo: A)',
                changelog: 'Notas de versión y novedades publicadas en GanttFlow (atajo: V)',
              };
              return (
                <button
                  key={cat.id}
                  type="button"
                  data-testid={`settings-category-${cat.id}`}
                  onClick={() => {
                    setActiveCategory(cat.id);
                    onCategoryChange?.(cat.id);
                  }}
                  title={categoryHints[cat.id]}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-[8px] text-left transition cursor-pointer ${
                    isActive
                      ? 'bg-[#007AFF] text-white shadow-xs'
                      : 'text-[#0C0C09] dark:text-zinc-200 hover:bg-black/5 dark:hover:bg-white/10'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 shadow-xs ${
                        isActive ? 'bg-white/20' : cat.iconBg
                      }`}
                    >
                      {cat.icon}
                    </span>
                    <span className="font-semibold text-xs truncate">{cat.label}</span>
                  </div>
                  {cat.badge !== undefined && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[9.5px] font-mono font-bold shrink-0 ${
                        isActive
                          ? 'bg-white/20 text-white'
                          : 'bg-black/8 dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-400'
                      }`}
                    >
                      {cat.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Bottom Version Shortcut & Reload */}
          <div className="pt-2 border-t border-[#E2E2DC] dark:border-zinc-800 flex flex-col gap-1">
            <button
              type="button"
              data-testid="settings-version-badge"
              onClick={() => {
                setActiveCategory('changelog');
                onCategoryChange?.('changelog');
                if (onOpenReleaseNotes) {
                  // Also allow legacy callback if explicitly inspected
                }
              }}
              className="w-full text-center text-[10px] font-mono font-semibold text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white py-1 rounded transition cursor-pointer"
              title="Ver historial de versiones (Changelog)"
            >
              GanttFlow v{APP_VERSION} · Ver novedades
            </button>
            <button
              type="button"
              data-testid="force-reload-btn"
              onClick={() => {
                if (typeof window !== 'undefined') {
                  window.location.reload();
                }
              }}
              className="w-full flex items-center justify-center gap-1 text-[10px] font-mono text-indigo-600 dark:text-indigo-400 hover:underline py-0.5 cursor-pointer"
              title="Forzar recarga sin caché para garantizar la última versión"
            >
              <RotateCw className="w-3 h-3" />
              <span>Recargar app</span>
            </button>
          </div>
        </aside>

        {/* RIGHT DETAIL PANE */}
        <div className="flex-1 min-w-0 flex flex-col bg-white dark:bg-[#141413]">
          {/* Detail Top Header */}
          <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#E2E2DC] dark:border-zinc-800 bg-white/95 dark:bg-[#141413] shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className={`w-6 h-6 rounded-[6px] flex items-center justify-center shrink-0 ${activeCategoryMeta.iconBg}`}
              >
                {activeCategoryMeta.icon}
              </span>
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[#0C0C09] dark:text-white font-display truncate">
                  {activeCategoryMeta.label}
                </h2>
                <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 truncate">
                  {activeCategoryMeta.subtitle}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                data-testid="settings-modal-done-btn"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-[6px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] text-xs font-semibold transition cursor-pointer"
              >
                Listo
              </button>
              <button
                type="button"
                data-testid="close-settings-modal-btn"
                onClick={onClose}
                className="p-1.5 rounded-[6px] text-[#6B6B66] hover:text-[#0C0C09] dark:hover:text-white hover:bg-black/5 dark:hover:bg-white/10 transition cursor-pointer"
                title="Cerrar (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Detail Body by Active Category */}
          {activeCategory === 'general' && (
            <div
              data-testid="settings-panel-general"
              className="flex-1 overflow-y-auto p-5 space-y-4 select-text"
            >
              {/* Card 0: Ticket Type Classification Rules (DIGI, SCR/HDEV, SSM, custom) */}
              {onChangeTicketTypeRules && (
                <div
                  data-testid="settings-ticket-type-rules-card"
                  className="flex flex-col gap-2.5 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                      <span className="font-bold text-[#0C0C09] dark:text-zinc-100 text-xs">
                        Reglas de clasificación de Tickets (Tipo Ticket)
                      </span>
                    </div>
                    <button
                      type="button"
                      data-testid="settings-ticket-rules-reset-btn"
                      onClick={() =>
                        onChangeTicketTypeRules(
                          DEFAULT_TICKET_TYPE_RULES.map((r) => ({ ...r, prefixes: [...r.prefixes] }))
                        )
                      }
                      className="text-[10px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white flex items-center gap-1 hover:underline cursor-pointer"
                      title="Restablecer reglas por defecto (DIGI, SCR/HDEV, SSM)"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Por defecto</span>
                    </button>
                  </div>

                  <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 leading-relaxed">
                    Define qué prefijos en el nombre de un Proyecto o Tarea asignan cada{' '}
                    <strong>Tipo Ticket</strong> por defecto (p. ej. <code>HDEV</code> →{' '}
                    <code>SCR</code>) y, opcionalmente, el <strong>hito de fin automático</strong>{' '}
                    en su Release asociada (p. ej. <code>SCR</code> → <code>IOP</code>).
                  </p>

                  <div className="space-y-1.5">
                    {ticketTypeRules.map((rule) => (
                      <div
                        key={rule.id}
                        data-testid={`settings-ticket-rule-${rule.id}`}
                        className="flex items-center gap-2 px-2.5 py-1.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 text-xs"
                      >
                        <span className="px-2 py-0.5 rounded-[4px] bg-indigo-50 dark:bg-indigo-950/60 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 font-mono text-[11px] font-bold shrink-0 min-w-[54px] text-center">
                          {rule.label}
                        </span>
                        <input
                          type="text"
                          aria-label={`Prefijos para ${rule.label}`}
                          value={rule.prefixes.join(', ')}
                          onChange={(e) => {
                            const nextPrefixes = e.target.value
                              .split(',')
                              .map((p) => p.trim().toUpperCase())
                              .filter(Boolean);
                            onChangeTicketTypeRules(
                              ticketTypeRules.map((r) =>
                                r.id === rule.id ? { ...r, prefixes: nextPrefixes } : r
                              )
                            );
                          }}
                          placeholder="Prefijos separados por coma (ej. SCR, HDEV)"
                          className="flex-1 min-w-0 px-2 py-1 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900 font-mono text-[11px] text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                        />
                        <select
                          data-testid={`settings-ticket-rule-milestone-${rule.id}`}
                          aria-label={`Hito de fin automático para ${rule.label}`}
                          title="Hito de la Release asignado automáticamente como fecha de fin al crear este tipo"
                          value={rule.defaultEndMilestoneCode || ''}
                          onChange={(e) => {
                            const nextCode = e.target.value;
                            onChangeTicketTypeRules(
                              ticketTypeRules.map((r) =>
                                r.id === rule.id
                                  ? { ...r, defaultEndMilestoneCode: nextCode }
                                  : r
                              )
                            );
                          }}
                          className="w-28 shrink-0 px-1.5 py-1 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900 font-mono text-[10.5px] text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500 cursor-pointer"
                        >
                          <option value="">Fin: sin hito</option>
                          {RELEASE_MILESTONE_DEFINITIONS.map((m) => (
                            <option key={m.id} value={m.code}>
                              Fin: {m.code}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={ticketTypeRules.length <= 1}
                          onClick={() =>
                            onChangeTicketTypeRules(
                              ticketTypeRules.filter((r) => r.id !== rule.id)
                            )
                          }
                          className="p-1 rounded-[4px] text-[#8A8A84] hover:text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 disabled:opacity-30 cursor-pointer"
                          title={`Eliminar tipo ${rule.label}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>

                  {/* Add new custom ticket type rule */}
                  <div className="flex items-center gap-1.5 pt-1">
                    <input
                      type="text"
                      data-testid="settings-ticket-rule-new-label"
                      value={newTicketTypeLabel}
                      onChange={(e) => setNewTicketTypeLabel(e.target.value)}
                      placeholder="Nuevo tipo (ej. HUAT)"
                      className="w-36 px-2 py-1 rounded-[5px] border border-[#D4D4CD] dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-[11px] text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                    />
                    <input
                      type="text"
                      data-testid="settings-ticket-rule-new-prefixes"
                      value={newTicketTypePrefixes}
                      onChange={(e) => setNewTicketTypePrefixes(e.target.value)}
                      placeholder="Prefijos (ej. HUAT, UAT)"
                      className="flex-1 min-w-0 px-2 py-1 rounded-[5px] border border-[#D4D4CD] dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-[11px] text-[#0C0C09] dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      data-testid="settings-ticket-rule-add-btn"
                      onClick={() => {
                        const cleanLabel = newTicketTypeLabel.trim().toUpperCase().slice(0, 16);
                        if (!cleanLabel) return;
                        if (ticketTypeRules.some((r) => r.id === cleanLabel)) return;
                        const prefixes = newTicketTypePrefixes
                          .split(',')
                          .map((p) => p.trim().toUpperCase())
                          .filter(Boolean);
                        const palette: TaskColor[] = [
                          'indigo',
                          'emerald',
                          'teal',
                          'amber',
                          'violet',
                          'sky',
                          'rose',
                        ];
                        onChangeTicketTypeRules([
                          ...ticketTypeRules,
                          {
                            id: cleanLabel,
                            label: cleanLabel,
                            prefixes: prefixes.length > 0 ? prefixes : [cleanLabel],
                            color: palette[ticketTypeRules.length % palette.length],
                          },
                        ]);
                        setNewTicketTypeLabel('');
                        setNewTicketTypePrefixes('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[5px] bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      <Plus className="w-3 h-3" />
                      <span>Añadir</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Card 1: Text Truncation Limit */}
              <div className="flex flex-col gap-2.5 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Sliders className="w-3.5 h-3.5 text-[#0C0C09] dark:text-zinc-300" />
                    <label
                      htmlFor="settings-truncate-char-input"
                      className="font-bold text-[#0C0C09] dark:text-zinc-100 text-xs"
                    >
                      Límite de caracteres para truncar nombres en tabla
                    </label>
                  </div>
                  <button
                    type="button"
                    onClick={() => onChangeTruncateCharLimit(DEFAULT_TRUNCATE_CHAR_LIMIT)}
                    className="text-[10px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white flex items-center gap-1 hover:underline cursor-pointer"
                    title="Restablecer a 37 caracteres"
                  >
                    <RotateCcw className="w-2.5 h-2.5" />
                    <span>Por defecto (37)</span>
                  </button>
                </div>

                <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 leading-relaxed">
                  Número de caracteres a partir del cual los nombres de proyectos y tareas se
                  truncan con puntos suspensivos (…) en la tabla WBS izquierda. Al hacer foco
                  o editar, se muestra siempre el nombre completo.
                </p>

                <div className="flex items-center gap-3 mt-1">
                  <input
                    id="settings-truncate-char-input"
                    type="number"
                    min={10}
                    max={150}
                    data-testid="settings-truncate-char-input"
                    value={truncateCharLimit}
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      if (Number.isFinite(val)) {
                        onChangeTruncateCharLimit(Math.max(5, Math.min(200, val)));
                      }
                    }}
                    className="w-24 px-2.5 py-1.5 rounded-[6px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-950 font-mono text-center text-xs font-bold text-[#0C0C09] dark:text-zinc-100"
                  />
                  <div className="flex items-center gap-1 flex-wrap">
                    {presets.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        data-testid={`settings-preset-btn-${preset}`}
                        onClick={() => onChangeTruncateCharLimit(preset)}
                        className={`px-2 py-1 rounded-[4px] text-[10px] font-mono transition cursor-pointer ${
                          truncateCharLimit === preset
                            ? 'bg-[#007AFF] text-white font-bold shadow-xs'
                            : 'bg-white dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-400 border border-[#E2E2DC] dark:border-zinc-700 hover:text-[#0C0C09]'
                        }`}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-1 p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800">
                  <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400 uppercase font-bold mb-1">
                    Vista previa en tabla ({truncateCharLimit} caracteres):
                  </div>
                  <div className="font-mono text-xs text-[#0C0C09] dark:text-zinc-200 truncate">
                    {sampleName.length > truncateCharLimit
                      ? sampleName.slice(0, truncateCharLimit) + '…'
                      : sampleName}
                  </div>
                </div>
              </div>

              {/* Card 2: Grid & Work Calendar */}
              <div className="flex flex-col gap-2 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800">
                <div className="font-bold text-[#0C0C09] dark:text-zinc-100 text-xs mb-1">
                  Cuadrícula, Separadores y Calendario Laboral
                </div>

                <label className="flex items-center justify-between p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                  <div className="flex items-center gap-2.5">
                    <Rows className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400" />
                    <div>
                      <div className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                        Líneas horizontales separadoras de tareas
                      </div>
                      <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                        Dibuja líneas divisorias sutiles entre filas en la tabla y en el diagrama
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showRowSeparators}
                    onChange={onToggleRowSeparators}
                    data-testid="settings-row-separators-checkbox"
                    className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                  />
                </label>

                <label className="flex items-center justify-between p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                  <div className="flex items-center gap-2.5">
                    <Calendar className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400" />
                    <div>
                      <div className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                        Sombreado de columnas de fines de semana
                      </div>
                      <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                        Resalta visualmente los sábados y domingos a lo largo de todo el calendario
                      </div>
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={showWeekendShading}
                    onChange={onToggleWeekendShading}
                    data-testid="settings-weekend-shading-checkbox"
                    className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                  />
                </label>

                {onChangeWorkCalendar && (
                  <div className="p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 space-y-2.5">
                    <label className="flex items-center justify-between gap-2 text-xs cursor-pointer select-none">
                      <div className="flex items-center gap-2.5">
                        <Calendar className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                        <div>
                          <div className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                            Solo días laborables (Lun–Vie y Festivos)
                          </div>
                          <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                            La duración de las tareas omite sábados, domingos y festivos configurados
                          </div>
                        </div>
                      </div>
                      <input
                        type="checkbox"
                        checked={workCalendar.workdaysOnly}
                        onChange={(e) =>
                          onChangeWorkCalendar({
                            ...workCalendar,
                            workdaysOnly: e.target.checked,
                          })
                        }
                        data-testid="settings-workdays-only-checkbox"
                        className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                      />
                    </label>

                    {workCalendar.workdaysOnly && (
                      <div
                        data-testid="settings-holidays-section"
                        className="pl-6 space-y-1.5"
                      >
                        <div className="flex items-center gap-1.5">
                          <input
                            type="date"
                            data-testid="settings-holiday-date-input"
                            value={holidayInput}
                            onChange={(e) => setHolidayInput(e.target.value)}
                            className="px-2 py-1 text-[11px] rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-100 font-mono"
                          />
                          <button
                            type="button"
                            data-testid="settings-add-holiday-btn"
                            onClick={() => {
                              if (!holidayInput) return;
                              if (workCalendar.holidays.includes(holidayInput)) return;
                              onChangeWorkCalendar({
                                ...workCalendar,
                                holidays: [...workCalendar.holidays, holidayInput].sort(),
                              });
                              setHolidayInput('');
                            }}
                            disabled={!holidayInput}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[4px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] text-[10px] font-semibold disabled:opacity-40 cursor-pointer"
                          >
                            <Plus className="w-3 h-3" />
                            <span>Añadir festivo</span>
                          </button>
                        </div>

                        {workCalendar.holidays.length > 0 && (
                          <div className="flex flex-wrap gap-1 pt-0.5">
                            {workCalendar.holidays.map((h) => (
                              <span
                                key={h}
                                data-testid={`settings-holiday-chip-${h}`}
                                className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-700 text-[10px] font-mono text-[#0C0C09] dark:text-zinc-200"
                              >
                                <span>{h}</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    onChangeWorkCalendar({
                                      ...workCalendar,
                                      holidays: workCalendar.holidays.filter((d) => d !== h),
                                    })
                                  }
                                  className="text-rose-600 hover:text-rose-800 cursor-pointer"
                                  title="Quitar festivo"
                                >
                                  <X className="w-2.5 h-2.5" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Card 2b: Detector Antiduplicado */}
              <div
                data-testid="settings-antidup-card"
                className="flex flex-col gap-2.5 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#0C0C09] dark:text-zinc-100 text-xs">
                    <Sparkles className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                    <span>Detector Antiduplicado</span>
                  </div>
                  {onChangeAntiDuplicateConfig && (
                    <button
                      type="button"
                      onClick={() => onChangeAntiDuplicateConfig({ ...DEFAULT_ANTI_DUPLICATE_CONFIG })}
                      className="text-[10px] text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-white flex items-center gap-1 hover:underline cursor-pointer"
                      title="Restablecer configuración antiduplicado"
                    >
                      <RotateCcw className="w-2.5 h-2.5" />
                      <span>Por defecto</span>
                    </button>
                  )}
                </div>

                <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 leading-relaxed">
                  Analiza el nombre al crear o renombrar proyectos y tareas (ignorando tildes,
                  mayúsculas, orden de palabras y conectores comunes) para avisarte si podría ser
                  un duplicado de un elemento existente.
                </p>

                <label className="flex items-center justify-between p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                  <div>
                    <div className="font-semibold text-[#0C0C09] dark:text-zinc-200 text-xs">
                      Activar avisos antiduplicado
                    </div>
                    <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                      Muestra advertencias en tiempo real en el asistente y al renombrar elementos
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="settings-antidup-enabled-checkbox"
                    checked={antiDuplicateConfig.enabled}
                    onChange={(e) =>
                      onChangeAntiDuplicateConfig?.({
                        ...antiDuplicateConfig,
                        enabled: e.target.checked,
                      })
                    }
                    className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                  />
                </label>

                {antiDuplicateConfig.enabled && (
                  <div className="space-y-2 pt-0.5">
                    <div className="flex items-center justify-between gap-2 p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800">
                      <div>
                        <div className="font-semibold text-[#0C0C09] dark:text-zinc-200 text-xs">
                          Sensibilidad de coincidencia
                        </div>
                        <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                          Umbral mínimo de similitud por palabras clave ({Math.round(antiDuplicateConfig.sensitivity * 100)}%)
                        </div>
                      </div>
                      <div className="flex items-center gap-1">
                        {[
                          { label: 'Alta (35%)', value: 0.35, id: 'high' },
                          { label: 'Media (50%)', value: 0.5, id: 'medium' },
                          { label: 'Estricta (70%)', value: 0.7, id: 'strict' },
                        ].map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            data-testid={`settings-antidup-sensitivity-${opt.id}`}
                            onClick={() =>
                              onChangeAntiDuplicateConfig?.({
                                ...antiDuplicateConfig,
                                sensitivity: opt.value,
                              })
                            }
                            className={`px-2 py-1 rounded-[4px] text-[10px] font-mono transition cursor-pointer ${
                              Math.abs(antiDuplicateConfig.sensitivity - opt.value) < 0.05
                                ? 'bg-[#007AFF] text-white font-bold shadow-xs'
                                : 'bg-[#F4F4F1] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-400 border border-[#E2E2DC] dark:border-zinc-700 hover:text-[#0C0C09]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <label className="flex items-center justify-between p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                        <span className="font-semibold text-[#0C0C09] dark:text-zinc-200 text-xs">
                          Comprobar proyectos
                        </span>
                        <input
                          type="checkbox"
                          data-testid="settings-antidup-projects-checkbox"
                          checked={antiDuplicateConfig.checkProjects}
                          onChange={(e) =>
                            onChangeAntiDuplicateConfig?.({
                              ...antiDuplicateConfig,
                              checkProjects: e.target.checked,
                            })
                          }
                          className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                        />
                      </label>

                      <label className="flex items-center justify-between p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                        <span className="font-semibold text-[#0C0C09] dark:text-zinc-200 text-xs">
                          Comprobar tareas e hitos
                        </span>
                        <input
                          type="checkbox"
                          data-testid="settings-antidup-tasks-checkbox"
                          checked={antiDuplicateConfig.checkTasks}
                          onChange={(e) =>
                            onChangeAntiDuplicateConfig?.({
                              ...antiDuplicateConfig,
                              checkTasks: e.target.checked,
                            })
                          }
                          className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer"
                        />
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* Card 3: Visibility / Hidden Releases */}
              <div className="flex flex-col gap-2 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 font-bold text-[#0C0C09] dark:text-zinc-100 text-xs">
                    <Eye className="w-3.5 h-3.5" />
                    <span>Visibilidad de Releases & Proyectos</span>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                      hiddenReleaseCount > 0
                        ? 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}
                  >
                    {hiddenReleaseCount > 0
                      ? `${hiddenReleaseCount} Oculta(s)`
                      : 'Todas visibles'}
                  </span>
                </div>

                <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 leading-relaxed">
                  {hiddenReleaseCount > 0
                    ? `Hay ${hiddenReleaseCount} release(s) oculta(s). Sus proyectos y tareas no se muestran en el Gantt. Puedes restablecer la visibilidad completa con un clic:`
                    : 'Todas las releases y sus proyectos asociados están actualmente visibles en el diagrama.'}
                </p>

                {hiddenReleaseCount > 0 && onResetHiddenReleases && (
                  <button
                    type="button"
                    data-testid="settings-reset-hidden-releases-btn"
                    onClick={() => {
                      onResetHiddenReleases();
                      onClose();
                    }}
                    className="mt-1 flex items-center justify-center gap-1.5 px-3 py-2 rounded-[6px] bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs shadow-xs transition cursor-pointer"
                  >
                    <EyeOff className="w-3.5 h-3.5" />
                    <span>Restablecer Visibilidad (Mostrar todas las releases)</span>
                  </button>
                )}
              </div>

              {/* Card 3.5: Historial y Commits */}
              <div className="flex flex-col gap-2 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800">
                <div className="flex items-center gap-1.5 font-bold text-[#0C0C09] dark:text-zinc-100 text-xs mb-0.5">
                  <History className="w-3.5 h-3.5" />
                  <span>Historial y Commits</span>
                </div>

                <label className="flex items-center justify-between gap-3 p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 cursor-pointer hover:bg-slate-50 dark:hover:bg-zinc-900">
                  <div>
                    <div className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                      Limpiar historial de cambios al crear un commit
                    </div>
                    <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                      Al guardar un commit, vacía el historial paso a paso (Undo/Redo) y conserva solo el historial de commits.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={clearHistoryOnCommit}
                    onChange={() => onToggleClearHistoryOnCommit?.()}
                    data-testid="settings-clear-history-on-commit-checkbox"
                    className="rounded-[2px] border-[#0C0C09] dark:border-zinc-700 text-[#007AFF] focus:ring-0 cursor-pointer shrink-0"
                  />
                </label>
              </div>

              {/* Card 4: Almacenamiento local y Exportación JSON modular */}
              <div
                data-testid="settings-storage-monitor"
                className="flex flex-col gap-3 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#0C0C09] dark:text-zinc-100 text-xs">
                    <HardDrive className="w-3.5 h-3.5" />
                    <span>Almacenamiento local y exportación JSON</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span
                      data-testid="settings-storage-last-backup"
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono bg-zinc-200/80 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
                      title={
                        lastBackupAt
                          ? `Último backup exportado: ${new Date(lastBackupAt).toLocaleString('es-ES')}`
                          : 'Aún no se ha exportado ningún backup'
                      }
                    >
                      Último backup: {formatRelativeBackupDateEs(lastBackupAt)}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                        storageStats.indexedDbAvailable
                          ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                          : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                      }`}
                    >
                      <Database className="w-2.5 h-2.5" />
                      <span>
                        {storageStats.indexedDbAvailable ? 'IndexedDB activo' : 'Solo localStorage'}
                      </span>
                    </span>
                  </div>
                </div>

                {/* localStorage Progress Bar */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                      Cuota localStorage (límite navegador ~5 MB)
                    </span>
                    <span className="font-mono font-bold text-[#0C0C09] dark:text-zinc-100">
                      {formatBytesEs(storageStats.localStorageBytes)} /{' '}
                      {formatBytesEs(storageStats.localStorageQuotaBytes)} (
                      {storageStats.localStoragePercent}%)
                    </span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-[#E2E2DC] dark:bg-zinc-800 overflow-hidden">
                    <div
                      data-testid="settings-storage-ls-bar"
                      style={{ width: `${Math.min(100, Math.max(2, storageStats.localStoragePercent))}%` }}
                      className={`h-full transition-all duration-300 ${
                        storageStats.localStoragePercent >= 80
                          ? 'bg-rose-500'
                          : storageStats.localStoragePercent >= 50
                          ? 'bg-amber-500'
                          : 'bg-emerald-500'
                      }`}
                    />
                  </div>
                </div>

                {/* IndexedDB Summary */}
                <div
                  data-testid="settings-storage-idb-summary"
                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 text-[11px]"
                >
                  <div className="flex items-center gap-1.5 text-[#0C0C09] dark:text-zinc-200">
                    <Database className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400" />
                    <span>
                      <strong>IndexedDB</strong> (Notas Libres, Historial y Commits):
                    </span>
                  </div>
                  <div className="font-mono font-bold text-[#0C0C09] dark:text-zinc-100">
                    {formatBytesEs(storageStats.indexedDbBytes)}
                    {typeof storageStats.browserQuotaBytes === 'number' &&
                      storageStats.browserQuotaBytes > 0 && (
                        <span className="ml-1.5 text-[10px] font-normal text-[#6B6B66] dark:text-zinc-400">
                          (cuota navegador: {formatBytesEs(storageStats.browserQuotaBytes)})
                        </span>
                      )}
                  </div>
                </div>

                {/* Modular Breakdown & Export Selector (UTF-8 real size, 1:1 with exported JSON) */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-semibold text-[#555550] dark:text-zinc-400">
                      Módulos incluidos en la exportación rápida (⌘S / botón cabecera) y backup · tamaño UTF-8 real
                    </span>
                    {onChangeExportBackupOptions && (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          data-testid="settings-export-preset-plan"
                          onClick={() =>
                            onChangeExportBackupOptions({
                              ...exportBackupOptions,
                              modules: { ...DEFAULT_EXPORT_MODULES },
                            })
                          }
                          className="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 transition cursor-pointer"
                        >
                          Solo cronograma
                        </button>
                        <button
                          type="button"
                          data-testid="settings-export-preset-full"
                          onClick={() =>
                            onChangeExportBackupOptions({
                              ...exportBackupOptions,
                              modules: { ...FULL_BACKUP_MODULES },
                            })
                          }
                          className="px-2 py-0.5 rounded text-[10px] font-semibold border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 transition cursor-pointer"
                        >
                          Backup completo
                        </button>
                      </div>
                    )}
                  </div>

                  <div
                    data-testid="settings-storage-breakdown"
                    className="rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 divide-y divide-[#EAEAE5] dark:divide-zinc-800/80"
                  >
                    {EXPORT_MODULE_META.map((meta) => {
                      const diagEntry = storageStats.breakdown.find((e) => e.moduleId === meta.id);
                      const moduleBytes =
                        typeof exportModuleSizes?.[meta.id] === 'number'
                          ? exportModuleSizes[meta.id]!
                          : diagEntry?.bytes ?? 0;
                      const isChecked = !!exportBackupOptions.modules[meta.id];
                      const selectedCount = Object.values(exportBackupOptions.modules).filter(Boolean).length;
                      const engine =
                        diagEntry?.engine ??
                        (meta.id === 'freeNotes' || meta.id === 'commits' || meta.id === 'history'
                          ? 'indexedDB'
                          : 'localStorage');

                      return (
                        <label
                          key={meta.id}
                          className="flex items-center justify-between gap-2 px-3 py-1.5 text-[11px] hover:bg-[#FAF9F7] dark:hover:bg-zinc-900/60 cursor-pointer"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <input
                              type="checkbox"
                              data-testid={`settings-export-module-${meta.id}`}
                              checked={isChecked}
                              disabled={isChecked && selectedCount <= 1}
                              onChange={(e) => {
                                if (!onChangeExportBackupOptions) return;
                                onChangeExportBackupOptions({
                                  ...exportBackupOptions,
                                  modules: {
                                    ...exportBackupOptions.modules,
                                    [meta.id]: e.target.checked,
                                  },
                                });
                              }}
                              className="w-3.5 h-3.5 accent-indigo-600 rounded cursor-pointer shrink-0"
                            />
                            <span
                              className={`px-1.5 py-0.2 rounded text-[9px] font-mono font-bold uppercase shrink-0 ${
                                engine === 'indexedDB'
                                  ? 'bg-indigo-100 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300'
                                  : 'bg-zinc-100 text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300'
                              }`}
                            >
                              {engine === 'indexedDB' ? 'IDB' : 'LS'}
                            </span>
                            {diagEntry?.hasLocalCache && (
                              <span
                                className="px-1 py-0.2 rounded text-[9px] font-mono bg-zinc-100 text-zinc-500 dark:bg-zinc-800/80 dark:text-zinc-400 shrink-0"
                                title="Copia síncrona en localStorage para evitar pérdida al recargar; no se cuenta dos veces"
                              >
                                +caché LS
                              </span>
                            )}
                            <span className="text-[#0C0C09] dark:text-zinc-200 font-medium truncate">
                              {meta.label}
                            </span>
                            <span className="hidden sm:inline text-[10px] text-[#8A8A84] dark:text-zinc-500 truncate">
                              · {meta.description}
                            </span>
                          </div>
                          <span className="font-mono font-semibold text-[#0C0C09] dark:text-zinc-100 shrink-0">
                            {formatBytesEs(moduleBytes)}
                          </span>
                        </label>
                      );
                    })}
                  </div>

                  {/* Format toggle */}
                  {onChangeExportBackupOptions && (
                    <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[6px] bg-white/70 dark:bg-zinc-950/60 border border-[#E2E2DC] dark:border-zinc-800 text-[11px] cursor-pointer">
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          data-testid="settings-export-pretty-toggle"
                          checked={exportBackupOptions.pretty}
                          onChange={(e) =>
                            onChangeExportBackupOptions({
                              ...exportBackupOptions,
                              pretty: e.target.checked,
                            })
                          }
                          className="w-3.5 h-3.5 accent-indigo-600 rounded cursor-pointer"
                        />
                        <span className="font-medium text-[#0C0C09] dark:text-zinc-200">
                          Formato legible (con sangría)
                        </span>
                      </div>
                      <span className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                        {exportBackupOptions.pretty
                          ? 'Añade ~30-40% de espacios'
                          : 'Compacto · cuadra 1:1 con el desglose'}
                      </span>
                    </label>
                  )}
                </div>

                {/* Action buttons */}
                {(() => {
                  const previewBytes = getExportPreviewBytes
                    ? getExportPreviewBytes(exportBackupOptions)
                    : EXPORT_MODULE_META.reduce((sum, meta) => {
                        if (!exportBackupOptions.modules[meta.id]) return sum;
                        const diagEntry = storageStats.breakdown.find((e) => e.moduleId === meta.id);
                        return (
                          sum +
                          (typeof exportModuleSizes?.[meta.id] === 'number'
                            ? exportModuleSizes[meta.id]!
                            : diagEntry?.bytes ?? 0)
                        );
                      }, 0);

                  return (
                    <div className="flex flex-wrap items-center gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => void refreshStorageStats()}
                        disabled={isRefreshingStorage}
                        className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-semibold text-[#0C0C09] dark:text-zinc-200 transition cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3 h-3 ${isRefreshingStorage ? 'animate-spin' : ''}`}
                        />
                        <span>Actualizar</span>
                      </button>

                      {onExportBackupJSON && (
                        <button
                          type="button"
                          data-testid="settings-storage-export-btn"
                          onClick={() => onExportBackupJSON(exportBackupOptions)}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/40 hover:bg-indigo-100 dark:hover:bg-indigo-950/70 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 transition cursor-pointer"
                        >
                          <Download className="w-3 h-3" />
                          <span>Exportar JSON ({formatBytesEs(previewBytes)})</span>
                        </button>
                      )}

                      {onClearHistory && (
                        <button
                          type="button"
                          data-testid="settings-storage-clear-history-btn"
                          onClick={() => {
                            onClearHistory();
                            window.setTimeout(() => {
                              void refreshStorageStats();
                            }, 120);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 hover:bg-rose-100 dark:hover:bg-rose-950/60 text-[11px] font-semibold text-rose-700 dark:text-rose-300 transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Limpiar historial</span>
                        </button>
                      )}

                      {onClearCommits && (
                        <button
                          type="button"
                          data-testid="settings-storage-clear-commits-btn"
                          disabled={commitsCount === 0}
                          title="Elimina commits antiguos conservando la línea base actual"
                          onClick={() => {
                            onClearCommits();
                            window.setTimeout(() => {
                              void refreshStorageStats();
                            }, 120);
                          }}
                          className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 hover:bg-amber-100 dark:hover:bg-amber-950/60 disabled:opacity-40 disabled:cursor-not-allowed text-[11px] font-semibold text-amber-800 dark:text-amber-300 transition cursor-pointer"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Limpiar commits ({commitsCount})</span>
                        </button>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Card 5: Plantillas rápidas de Notas */}
              <div
                data-testid="settings-note-templates-card"
                className="flex flex-col gap-3 p-4 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-bold text-[#0C0C09] dark:text-zinc-100 text-xs">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-500" />
                    <span>Plantillas rápidas de Notas</span>
                  </div>
                  {onChangeNoteTemplates && (
                    <button
                      type="button"
                      data-testid="settings-reset-note-templates-btn"
                      onClick={() => {
                        onChangeNoteTemplates(FREE_NOTE_TEMPLATES.map((t) => ({ ...t })));
                        setEditingTemplateId(null);
                        setTplName('');
                        setTplDescription('');
                        setTplContent('');
                        setTplIcon('📝');
                      }}
                      className="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#555550] dark:text-zinc-300 transition cursor-pointer"
                    >
                      Restaurar predeterminadas
                    </button>
                  )}
                </div>

                {/* Toggle show/hide quick templates on empty notes */}
                <label className="flex items-center justify-between gap-3 px-3 py-2 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 text-[11px] cursor-pointer">
                  <div>
                    <div className="font-semibold text-[#0C0C09] dark:text-zinc-200">
                      Mostrar plantillas rápidas en notas vacías
                    </div>
                    <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400">
                      Si lo desactivas, las notas nuevas o vacías abrirán directamente el editor limpio.
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    data-testid="settings-show-quick-templates-checkbox"
                    checked={showQuickNoteTemplates}
                    onChange={() => onToggleShowQuickNoteTemplates?.()}
                    className="w-4 h-4 accent-indigo-600 rounded cursor-pointer shrink-0"
                  />
                </label>

                {/* Configured templates list */}
                <div className="rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 divide-y divide-[#EAEAE5] dark:divide-zinc-800/80">
                  {noteTemplates.length === 0 ? (
                    <div className="px-3 py-2.5 text-[11px] text-[#8A8A84] dark:text-zinc-500">
                      No hay plantillas configuradas. Añade una abajo o restaura las predeterminadas.
                    </div>
                  ) : (
                    noteTemplates.map((tpl) => (
                      <div
                        key={tpl.id}
                        data-testid={`settings-note-template-row-${tpl.id}`}
                        className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 font-semibold text-[#0C0C09] dark:text-zinc-100">
                            <span>{tpl.icon}</span>
                            <span className="truncate">{tpl.name}</span>
                          </div>
                          {tpl.description && (
                            <p className="text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                              {tpl.description}
                            </p>
                          )}
                        </div>
                        {onChangeNoteTemplates && (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              data-testid={`settings-edit-note-template-${tpl.id}`}
                              onClick={() => {
                                setEditingTemplateId(tpl.id);
                                setTplIcon(tpl.icon || '📝');
                                setTplName(tpl.name);
                                setTplDescription(tpl.description || '');
                                setTplContent(tpl.contentHtml || '');
                              }}
                              className="px-2 py-0.5 rounded text-[10px] font-semibold border border-[#D8D8D2] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 cursor-pointer"
                            >
                              Editar
                            </button>
                            <button
                              type="button"
                              data-testid={`settings-delete-note-template-${tpl.id}`}
                              onClick={() => {
                                onChangeNoteTemplates(noteTemplates.filter((t) => t.id !== tpl.id));
                                if (editingTemplateId === tpl.id) {
                                  setEditingTemplateId(null);
                                  setTplName('');
                                  setTplDescription('');
                                  setTplContent('');
                                }
                              }}
                              className="p-1 rounded text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                              title="Eliminar plantilla"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>

                {/* Add / Edit Template form */}
                {onChangeNoteTemplates && (
                  <div className="p-2.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-800 space-y-2">
                    <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
                      {editingTemplateId ? 'Editar plantilla' : 'Añadir nueva plantilla'}
                    </div>
                    <div className="grid grid-cols-[56px_1fr] gap-2">
                      <input
                        type="text"
                        value={tplIcon}
                        onChange={(e) => setTplIcon(e.target.value)}
                        placeholder="📝"
                        aria-label="Icono de plantilla"
                        className="px-2 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-center"
                      />
                      <input
                        type="text"
                        data-testid="settings-note-template-name-input"
                        value={tplName}
                        onChange={(e) => setTplName(e.target.value)}
                        placeholder="Nombre de la plantilla (ej. Revisión de Sprint)"
                        className="px-2.5 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100"
                      />
                    </div>
                    <input
                      type="text"
                      value={tplDescription}
                      onChange={(e) => setTplDescription(e.target.value)}
                      placeholder="Descripción breve (opcional)"
                      className="w-full px-2.5 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100"
                    />
                    <textarea
                      rows={3}
                      data-testid="settings-note-template-content-input"
                      value={tplContent}
                      onChange={(e) => setTplContent(e.target.value)}
                      placeholder="Contenido inicial (texto por líneas o HTML básico, ej. <h2>Agenda</h2><ul><li>Punto 1</li></ul>)"
                      className="w-full px-2.5 py-1.5 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs font-mono text-[#0C0C09] dark:text-zinc-100 resize-y"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        data-testid="settings-save-note-template-btn"
                        disabled={!tplName.trim()}
                        onClick={() => {
                          const cleanName = tplName.trim();
                          if (!cleanName) return;
                          const rawBody = tplContent.trim();
                          const contentHtml = !rawBody
                            ? `<h2>${cleanName}</h2><p></p>`
                            : rawBody.startsWith('<')
                            ? rawBody
                            : rawBody
                                .split(/\r?\n/)
                                .map((line) => `<p>${line}</p>`)
                                .join('');
                          if (editingTemplateId) {
                            onChangeNoteTemplates(
                              noteTemplates.map((t) =>
                                t.id === editingTemplateId
                                  ? {
                                      ...t,
                                      icon: tplIcon.trim() || '📝',
                                      name: cleanName,
                                      title: cleanName,
                                      description: tplDescription.trim(),
                                      contentHtml,
                                    }
                                  : t
                              )
                            );
                          } else {
                            onChangeNoteTemplates([
                              ...noteTemplates,
                              {
                                id: `tpl-${Date.now().toString(36)}`,
                                icon: tplIcon.trim() || '📝',
                                name: cleanName,
                                title: cleanName,
                                description: tplDescription.trim(),
                                folder: 'General',
                                tags: [],
                                contentHtml,
                              },
                            ]);
                          }
                          setEditingTemplateId(null);
                          setTplIcon('📝');
                          setTplName('');
                          setTplDescription('');
                          setTplContent('');
                        }}
                        className="px-2.5 py-1 rounded-[4px] bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-[11px] font-semibold cursor-pointer transition"
                      >
                        {editingTemplateId ? 'Guardar cambios' : 'Añadir plantilla'}
                      </button>
                      {editingTemplateId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingTemplateId(null);
                            setTplIcon('📝');
                            setTplName('');
                            setTplDescription('');
                            setTplContent('');
                          }}
                          className="px-2 py-1 rounded-[4px] border border-[#D8D8D2] dark:border-zinc-700 text-[11px] text-[#555550] dark:text-zinc-300 cursor-pointer"
                        >
                          Cancelar
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeCategory === 'projects' && (() => {
            const effectiveSelectedIds = selectedProjectIds ?? projects.map((p) => p.id);
            const selectedSet = new Set(effectiveSelectedIds);
            const hiddenRelSet = new Set(hiddenReleaseIds);
            const releaseById = new Map(releases.map((r) => [r.id, r]));
            const taskCountByProject = new Map<string, number>();
            for (const it of items) {
              if (!it.projectId) continue;
              taskCountByProject.set(it.projectId, (taskCountByProject.get(it.projectId) || 0) + 1);
            }
            const q = projectSearch.trim().toLowerCase();
            const filteredProjects = projects.filter((p) => {
              if (!q) return true;
              const rel = p.releaseId ? releaseById.get(p.releaseId) : undefined;
              return (
                p.name.toLowerCase().includes(q) ||
                (rel?.code || '').toLowerCase().includes(q) ||
                (rel?.name || '').toLowerCase().includes(q)
              );
            });

            return (
              <div
                data-testid="settings-panel-projects"
                data-projects-dropdown-menu="true"
                className="flex-1 overflow-y-auto p-5 space-y-4"
              >
                {/* Toolbar card: search + Todos / Ninguno + Nuevo Proyecto */}
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-3.5 rounded-[8px] bg-[#F4F4F1]/80 dark:bg-zinc-900/70 border border-[#E2E2DC] dark:border-zinc-800">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="settings-projects-search"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder="Buscar proyecto o release..."
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-[6px] bg-white dark:bg-zinc-950 border border-[#E2E2DC] dark:border-zinc-700 text-xs text-[#0C0C09] dark:text-zinc-100 placeholder-[#6B6B66] dark:placeholder-zinc-500 outline-none focus:ring-1 focus:ring-blue-500"
                    />
                  </div>
                  <div className="flex items-center gap-2 shrink-0 flex-wrap">
                    <span className="text-[11px] font-mono text-[#6B6B66] dark:text-zinc-400">
                      Visibles: <strong className="text-[#0C0C09] dark:text-zinc-100">{effectiveSelectedIds.length}/{projects.length}</strong>
                    </span>
                    {onSelectAllProjects && (
                      <button
                        type="button"
                        data-select-all-btn="true"
                        onClick={onSelectAllProjects}
                        className="px-2 py-1 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-semibold cursor-pointer transition"
                      >
                        Todos
                      </button>
                    )}
                    {onDeselectAllProjects && (
                      <button
                        type="button"
                        data-deselect-all-btn="true"
                        onClick={onDeselectAllProjects}
                        className="px-2 py-1 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#6B6B66] dark:text-zinc-400 hover:text-[#0C0C09] dark:hover:text-zinc-200 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-semibold cursor-pointer transition"
                      >
                        Ninguno
                      </button>
                    )}
                    {onCreateNewProject && (
                      <button
                        type="button"
                        data-add-project-dropdown-btn="true"
                        onClick={() => {
                          onClose();
                          onCreateNewProject();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[5px] bg-[#0C0C09] hover:bg-[#312C85] dark:bg-zinc-100 dark:hover:bg-white text-white dark:text-[#0C0C09] text-[11px] font-semibold cursor-pointer transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Nuevo Proyecto</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Hidden releases warning banner */}
                {hiddenReleaseCount > 0 && (
                  <div
                    data-testid="dropdown-hidden-releases-banner"
                    className="flex items-center justify-between px-3 py-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-[8px] text-xs text-amber-800 dark:text-amber-300"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <EyeOff className="w-4 h-4 shrink-0" />
                      <span>Hay {hiddenReleaseCount} release(s) oculta(s) que esconden sus proyectos asociados.</span>
                    </div>
                    {onResetHiddenReleases && (
                      <button
                        type="button"
                        data-testid="dropdown-reset-hidden-releases-btn"
                        onClick={onResetHiddenReleases}
                        className="font-bold underline hover:text-amber-950 dark:hover:text-amber-100 cursor-pointer shrink-0 ml-2"
                      >
                        Mostrar todas
                      </button>
                    )}
                  </div>
                )}

                {/* Full project list without cramped truncation */}
                <div className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 divide-y divide-[#E2E2DC]/70 dark:divide-zinc-800/80 overflow-hidden bg-white dark:bg-zinc-950/40">
                  {filteredProjects.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#6B6B66] dark:text-zinc-400">
                      No hay proyectos que coincidan con «{projectSearch}».
                    </div>
                  ) : (
                    filteredProjects.map((project) => {
                      const isChecked = selectedSet.has(project.id);
                      const rel = project.releaseId ? releaseById.get(project.releaseId) : undefined;
                      const isReleaseHidden = Boolean(project.releaseId && hiddenRelSet.has(project.releaseId));
                      const colorDot =
                        PROJECT_COLORS.find((c) => c.value === project.color)?.bg || 'bg-[#0C0C09]';
                      const count = taskCountByProject.get(project.id) || 0;

                      return (
                        <div
                          key={project.id}
                          data-project-menu-item={project.id}
                          className={`flex items-center justify-between gap-3 px-3.5 py-2.5 transition ${
                            isChecked
                              ? 'bg-white dark:bg-zinc-900/60 text-[#0C0C09] dark:text-zinc-100'
                              : 'bg-[#F4F4F1]/50 dark:bg-zinc-950/60 text-[#6B6B66] dark:text-zinc-500'
                          }`}
                        >
                          <label className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => onToggleSelectProject?.(project.id)}
                              className="rounded-[3px] border-[#0C0C09] dark:border-zinc-600 text-[#0C0C09] focus:ring-0 cursor-pointer shrink-0"
                            />
                            <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${colorDot}`} />
                            <span className="font-semibold text-xs truncate">
                              {project.name}
                            </span>
                            {rel && (
                              <span className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 border border-[#E2E2DC] dark:border-zinc-700 font-mono text-[10px] text-[#6B6B66] dark:text-zinc-300 shrink-0">
                                {rel.code}
                              </span>
                            )}
                            {project.locked && (
                              <span
                                title="Proyecto bloqueado en el cronograma"
                                className="inline-flex items-center shrink-0 text-amber-600 dark:text-amber-400"
                              >
                                <Lock className="w-3.5 h-3.5" />
                              </span>
                            )}
                            {isReleaseHidden && (
                              <span
                                className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 font-mono shrink-0"
                                title="La release asignada a este proyecto está oculta"
                              >
                                Release oculta
                              </span>
                            )}
                          </label>

                          <div className="flex items-center gap-2 shrink-0">
                            <span className="text-[11px] font-mono text-[#6B6B66] dark:text-zinc-400">
                              {count}t
                            </span>
                            {onDeleteProject && (
                              <button
                                type="button"
                                data-testid={`delete-project-menu-btn-${project.id}`}
                                data-delete-project-btn={project.id}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  onDeleteProject(project.id);
                                }}
                                className="p-1.5 rounded-[4px] text-[#6B6B66] hover:text-[#DC2626] hover:bg-rose-500/10 transition cursor-pointer"
                                title={`Eliminar proyecto ${project.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })()}

          {activeCategory === 'releases' && (
            <div
              data-testid="settings-panel-releases"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <ReleasesModal
                isOpen={true}
                embedded={true}
                onClose={onClose}
                releases={releases}
                projects={projects}
                items={items}
                guideVisibility={guideVisibility}
                onChangeGuideVisibility={onChangeGuideVisibility || (() => {})}
                onUpdateReleases={onUpdateReleases || (() => {})}
                onAssignProjectToRelease={onAssignProjectToRelease || (() => {})}
              />
            </div>
          )}

          {activeCategory === 'developers' && (() => {
            const q = devSearch.trim().toLowerCase();
            const filteredDevs = q
              ? developers.filter(
                  (d) =>
                    d.name.toLowerCase().includes(q) ||
                    (d.role || '').toLowerCase().includes(q) ||
                    (d.team || '').toLowerCase().includes(q) ||
                    (d.email || '').toLowerCase().includes(q)
                )
              : developers;
            const handleAddDev = () => {
              if (!onCreateDeveloper || !newDevName.trim()) return;
              onCreateDeveloper({
                name: newDevName.trim(),
                role: newDevRole.trim() || undefined,
                team: newDevTeam.trim() || undefined,
                email: newDevEmail.trim() || undefined,
              });
              setNewDevName('');
              setNewDevRole('');
              setNewDevTeam('');
              setNewDevEmail('');
            };
            return (
              <div data-testid="settings-panel-developers" className="p-5 sm:p-6 space-y-5 max-w-4xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-bold text-[#0C0C09] dark:text-white flex items-center gap-2">
                      <Users className="w-4 h-4 text-sky-600 dark:text-sky-400" />
                      <span>Desarrolladores</span>
                    </h3>
                    <p className="text-xs text-[#6B6B66] dark:text-zinc-400 mt-0.5">
                      Catálogo reutilizable para asociar uno o más desarrolladores a cada proyecto.
                    </p>
                  </div>
                  <div className="relative w-56">
                    <Search className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      data-testid="settings-developers-search-input"
                      value={devSearch}
                      onChange={(e) => setDevSearch(e.target.value)}
                      placeholder="Buscar desarrollador..."
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-[7px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 text-xs text-[#0C0C09] dark:text-zinc-100 outline-none focus:ring-1 focus:ring-sky-500"
                    />
                  </div>
                </div>

                {/* Add developer form */}
                {onCreateDeveloper && (
                  <div className="p-3.5 rounded-[10px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/60 space-y-2.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#6B6B66] dark:text-zinc-400">
                      Añadir desarrollador
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                      <input
                        type="text"
                        data-testid="settings-dev-new-name"
                        value={newDevName}
                        onChange={(e) => setNewDevName(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') handleAddDev();
                        }}
                        placeholder="Nombre *"
                        className="px-2.5 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <input
                        type="text"
                        data-testid="settings-dev-new-role"
                        value={newDevRole}
                        onChange={(e) => setNewDevRole(e.target.value)}
                        placeholder="Rol (ej. Senior iOS)"
                        className="px-2.5 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <input
                        type="text"
                        data-testid="settings-dev-new-team"
                        value={newDevTeam}
                        onChange={(e) => setNewDevTeam(e.target.value)}
                        placeholder="Equipo (ej. Mobile)"
                        className="px-2.5 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 outline-none focus:border-sky-500"
                      />
                      <div className="flex gap-1.5">
                        <input
                          type="email"
                          data-testid="settings-dev-new-email"
                          value={newDevEmail}
                          onChange={(e) => setNewDevEmail(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') handleAddDev();
                          }}
                          placeholder="Email (opcional)"
                          className="min-w-0 flex-1 px-2.5 py-1.5 rounded-[6px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-[#0C0C09] dark:text-zinc-100 outline-none focus:border-sky-500"
                        />
                        <button
                          type="button"
                          data-testid="settings-dev-add-btn"
                          onClick={handleAddDev}
                          disabled={!newDevName.trim()}
                          className="px-3 py-1.5 rounded-[6px] bg-sky-600 hover:bg-sky-500 disabled:opacity-40 text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Añadir</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {/* Developer list */}
                {filteredDevs.length === 0 ? (
                  <div className="p-8 text-center rounded-[10px] border border-dashed border-[#E2E2DC] dark:border-zinc-800 text-xs text-[#6B6B66] dark:text-zinc-400">
                    {developers.length === 0
                      ? 'Todavía no hay desarrolladores en el catálogo. Añade el primero arriba o desde la vista Detalle de un proyecto.'
                      : 'No hay desarrolladores que coincidan con la búsqueda.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredDevs.map((dev) => {
                      const assignedProjects = projects.filter((p) =>
                        (p.developerIds || []).includes(dev.id)
                      );
                      const isEditing = editingDevId === dev.id;
                      return (
                        <div
                          key={dev.id}
                          data-testid={`settings-dev-row-${dev.id}`}
                          className="p-3 rounded-[9px] border border-[#E2E2DC] dark:border-zinc-800 bg-white dark:bg-zinc-900/70 flex flex-col gap-2"
                        >
                          {isEditing ? (
                            <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                              <input
                                type="text"
                                value={editingDevDraft.name}
                                onChange={(e) => setEditingDevDraft((d) => ({ ...d, name: e.target.value }))}
                                className="px-2 py-1 rounded border border-sky-400 bg-white dark:bg-zinc-950 text-xs outline-none"
                                placeholder="Nombre"
                              />
                              <input
                                type="text"
                                value={editingDevDraft.role}
                                onChange={(e) => setEditingDevDraft((d) => ({ ...d, role: e.target.value }))}
                                className="px-2 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs outline-none"
                                placeholder="Rol"
                              />
                              <input
                                type="text"
                                value={editingDevDraft.team}
                                onChange={(e) => setEditingDevDraft((d) => ({ ...d, team: e.target.value }))}
                                className="px-2 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs outline-none"
                                placeholder="Equipo"
                              />
                              <div className="flex gap-1.5">
                                <input
                                  type="email"
                                  value={editingDevDraft.email}
                                  onChange={(e) => setEditingDevDraft((d) => ({ ...d, email: e.target.value }))}
                                  className="min-w-0 flex-1 px-2 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-950 text-xs outline-none"
                                  placeholder="Email"
                                />
                                <button
                                  type="button"
                                  onClick={() => {
                                    onUpdateDeveloper?.(dev.id, editingDevDraft);
                                    setEditingDevId(null);
                                  }}
                                  className="px-2.5 py-1 rounded bg-sky-600 text-white text-xs font-semibold cursor-pointer"
                                >
                                  Guardar
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingDevId(null)}
                                  className="px-2 py-1 rounded border border-[#E2E2DC] dark:border-zinc-700 text-xs cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-3 flex-wrap">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-xs text-[#0C0C09] dark:text-zinc-100">
                                    {dev.name}
                                  </span>
                                  {formatDeveloperSystemTag(dev.name) && (
                                    <span
                                      data-testid={`settings-dev-system-tag-${dev.id}`}
                                      title="Etiqueta de sistema generada automáticamente para este desarrollador"
                                      className="px-1.5 py-0.5 rounded-[3px] bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 font-mono text-[10px] font-semibold"
                                    >
                                      #{formatDeveloperSystemTag(dev.name)}
                                    </span>
                                  )}
                                  {dev.role && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300 border border-sky-200 dark:border-sky-800 text-[10px] font-medium">
                                      {dev.role}
                                    </span>
                                  )}
                                  {dev.team && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-300 text-[10px] font-mono">
                                      {dev.team}
                                    </span>
                                  )}
                                  {dev.email && (
                                    <span className="text-[10.5px] text-[#6B6B66] dark:text-zinc-400">
                                      {dev.email}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-1 flex items-center gap-1.5 flex-wrap text-[10px] text-[#6B6B66] dark:text-zinc-400">
                                  <span className="font-mono font-semibold">
                                    {assignedProjects.length} {assignedProjects.length === 1 ? 'proyecto' : 'proyectos'}
                                  </span>
                                  {assignedProjects.map((p) => (
                                    <span
                                      key={p.id}
                                      className="px-1.5 py-0.5 rounded bg-[#F4F4F1] dark:bg-zinc-800 text-[#0C0C09] dark:text-zinc-200 truncate max-w-[180px]"
                                    >
                                      {p.name}
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {onUpdateDeveloper && (
                                  <button
                                    type="button"
                                    data-testid={`settings-dev-edit-${dev.id}`}
                                    onClick={() => {
                                      setEditingDevId(dev.id);
                                      setEditingDevDraft({
                                        name: dev.name,
                                        role: dev.role || '',
                                        team: dev.team || '',
                                        email: dev.email || '',
                                      });
                                    }}
                                    className="px-2 py-1 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 text-[11px] font-medium cursor-pointer"
                                  >
                                    Editar
                                  </button>
                                )}
                                {onDeleteDeveloper && (
                                  <button
                                    type="button"
                                    data-testid={`settings-dev-delete-${dev.id}`}
                                    onClick={() => onDeleteDeveloper(dev.id)}
                                    className="p-1.5 rounded-[5px] text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                    title={`Eliminar a ${dev.name}`}
                                    aria-label={`Eliminar a ${dev.name}`}
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })()}

          {activeCategory === 'tags' && (() => {
            const q = tagSearch.trim().replace(/^#+/, '').toLowerCase();
            const systemCount = tagUsages.filter((u) => u.isSystem || u.origins.includes('system')).length;
            const structuredCount = tagUsages.filter((u) => u.origins.includes('structured')).length;
            const inlineCount = tagUsages.filter((u) => u.origins.includes('inline')).length;
            const categoryCounts: Record<'all' | 'system' | 'structured' | 'inline', number> = {
              all: tagUsages.length,
              system: systemCount,
              structured: structuredCount,
              inline: inlineCount,
            };
            const filteredByCat =
              tagCategoryFilter === 'all'
                ? tagUsages
                : tagCategoryFilter === 'system'
                ? tagUsages.filter((u) => u.isSystem || u.origins.includes('system'))
                : tagUsages.filter((u) => u.origins.includes(tagCategoryFilter));
            const filteredTags = q
              ? filteredByCat.filter(
                  (u) =>
                    u.tag.toLowerCase().includes(q) ||
                    u.usages.some((e) => e.label.toLowerCase().includes(q))
                )
              : filteredByCat;

            const categoryTabs: Array<{
              key: 'all' | 'system' | 'structured' | 'inline';
              label: string;
              title: string;
              dot?: string;
              activeCls: string;
            }> = [
              {
                key: 'all',
                label: 'Todas',
                title: 'Mostrar todas las etiquetas del catálogo',
                activeCls:
                  'bg-[#0C0C09] text-white border-[#0C0C09] dark:bg-zinc-100 dark:text-zinc-900 dark:border-zinc-100',
              },
              {
                key: 'system',
                label: 'Sistema',
                title:
                  'Automáticas: #proyecto, #tarea, #release, desarrolladores y códigos de release (T_AA.M.1)',
                dot: 'bg-teal-500',
                activeCls:
                  'bg-teal-600 text-white border-teal-600 dark:bg-teal-500 dark:text-zinc-950 dark:border-teal-500',
              },
              {
                key: 'structured',
                label: 'Estructurada',
                title:
                  'Manuales: guardadas en el campo tags[] de releases, proyectos, tareas o notas (renombrables y eliminables)',
                dot: 'bg-indigo-500',
                activeCls:
                  'bg-indigo-600 text-white border-indigo-600 dark:bg-indigo-500 dark:text-white dark:border-indigo-500',
              },
              {
                key: 'inline',
                label: 'Inline',
                title:
                  'Autodetectadas en el texto libre de descripciones y notas (#hashtag, releases, QG y fechas)',
                dot: 'bg-amber-500',
                activeCls:
                  'bg-amber-500 text-white border-amber-500 dark:bg-amber-400 dark:text-zinc-950 dark:border-amber-400',
              },
            ];

            return (
              <div
                data-testid="settings-panel-tags"
                className="flex-1 overflow-y-auto p-5 space-y-4 select-text"
              >
                <div className="space-y-3 pb-3 border-b border-[#E2E2DC] dark:border-zinc-800">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[#0C0C09] dark:text-white flex items-center gap-2">
                        <Tag className="w-4 h-4 text-teal-600 dark:text-teal-400" />
                        <span>Etiquetas unificadas</span>
                      </h3>
                      <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 mt-0.5">
                        <strong className="text-teal-700 dark:text-teal-300">Sistema</strong> (automáticas: tipo, dev y release) ·{' '}
                        <strong className="text-indigo-700 dark:text-indigo-300">Estructurada</strong> (manuales en <code>tags[]</code>) ·{' '}
                        <strong className="text-amber-700 dark:text-amber-300">Inline</strong> (detectadas en texto de notas y descripciones).
                      </p>
                    </div>
                    <div className="relative w-56">
                      <Search className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                      <input
                        type="text"
                        data-testid="settings-tags-search-input"
                        value={tagSearch}
                        onChange={(e) => setTagSearch(e.target.value)}
                        placeholder="Buscar etiqueta o elemento..."
                        className="w-full pl-8 pr-2.5 py-1.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs outline-none focus:border-teal-500"
                      />
                    </div>
                  </div>

                  {/* Category filter pills */}
                  <div
                    data-testid="settings-tags-category-filter"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {categoryTabs.map((tab) => {
                      const isActive = tagCategoryFilter === tab.key;
                      return (
                        <button
                          key={tab.key}
                          type="button"
                          data-testid={`settings-tags-cat-${tab.key}`}
                          title={tab.title}
                          aria-pressed={isActive}
                          onClick={() => setTagCategoryFilter(tab.key)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer transition ${
                            isActive
                              ? tab.activeCls
                              : 'bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-200 border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800'
                          }`}
                        >
                          {tab.dot && (
                            <span
                              className={`w-2 h-2 rounded-full shrink-0 ${
                                isActive ? 'bg-current opacity-85' : tab.dot
                              }`}
                            />
                          )}
                          <span>{tab.label}</span>
                          <span
                            className={`text-[10px] font-mono px-1 rounded ${
                              isActive
                                ? 'bg-white/20 text-current'
                                : 'bg-[#F4F4F1] dark:bg-zinc-800 text-[#6B6B66] dark:text-zinc-400'
                            }`}
                          >
                            {categoryCounts[tab.key]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {filteredTags.length === 0 ? (
                  <div className="py-10 text-center text-xs text-[#6B6B66] dark:text-zinc-400 border border-dashed border-[#E2E2DC] dark:border-zinc-800 rounded-[8px]">
                    {tagSearch.trim()
                      ? `No se encontraron etiquetas que coincidan con «${tagSearch}».`
                      : 'No hay etiquetas en esta categoría.'}
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredTags.map((entry) => {
                      const key = entry.key;
                      const isExpanded = expandedTagKeys.has(key) || filteredTags.length <= 8;
                      const isRenaming = renamingTagKey === key;
                      const hiddenCount = entry.usages.filter((e) => e.isHidden).length;
                      const hasStructured = entry.origins.includes('structured');
                      const hasInline = entry.origins.includes('inline');

                      return (
                        <div
                          key={key}
                          data-testid={`settings-tag-row-${entry.tag}`}
                          className="rounded-[8px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-900/50 overflow-hidden"
                        >
                          <div className="px-3 py-2 flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0 flex-wrap">
                              {isRenaming ? (
                                <form
                                  onSubmit={(e) => {
                                    e.preventDefault();
                                    const nextClean = renameTagDraft.trim().replace(/^#+/, '');
                                    if (nextClean && nextClean.toLowerCase() !== key) {
                                      onRenameTagAcrossPlan?.(entry.tag, nextClean);
                                    }
                                    setRenamingTagKey(null);
                                  }}
                                  className="flex items-center gap-1.5"
                                >
                                  <input
                                    type="text"
                                    autoFocus
                                    value={renameTagDraft}
                                    onChange={(e) => setRenameTagDraft(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Escape') setRenamingTagKey(null);
                                    }}
                                    className="px-2 py-0.5 rounded-[4px] border border-teal-500 bg-white dark:bg-zinc-950 text-xs font-mono outline-none w-36"
                                  />
                                  <button
                                    type="submit"
                                    className="px-2 py-0.5 rounded-[4px] bg-teal-600 text-white text-[11px] font-semibold cursor-pointer"
                                  >
                                    Guardar
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setRenamingTagKey(null)}
                                    className="px-2 py-0.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 text-[11px] cursor-pointer"
                                  >
                                    Cancelar
                                  </button>
                                </form>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedTagKeys((prev) => {
                                        const next = new Set(prev);
                                        if (next.has(key)) next.delete(key);
                                        else next.add(key);
                                        return next;
                                      })
                                    }
                                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-zinc-800 border border-[#D4D4CC] dark:border-zinc-700 font-mono text-[11px] font-semibold text-[#0C0C09] dark:text-zinc-100 cursor-pointer hover:border-teal-500"
                                  >
                                    <span>#{entry.tag}</span>
                                  </button>
                                  {entry.isSystem && (
                                    <span className="px-1.5 py-0.5 rounded-[3px] bg-teal-50 dark:bg-teal-950/50 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-[10px] font-medium">
                                      Sistema
                                    </span>
                                  )}
                                  {entry.isDeveloperTag && (
                                    <span
                                      data-testid={`settings-tag-dev-badge-${entry.tag}`}
                                      title="Etiqueta de sistema de desarrollador (gestionar desde Ajustes → Desarrolladores)"
                                      className="px-1.5 py-0.5 rounded-[3px] bg-sky-50 dark:bg-sky-950/50 border border-sky-200 dark:border-sky-800 text-sky-700 dark:text-sky-300 text-[10px] font-medium"
                                    >
                                      Dev
                                    </span>
                                  )}
                                  {hasStructured && (
                                    <span className="px-1.5 py-0.5 rounded-[3px] bg-indigo-50 dark:bg-indigo-950/50 border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 text-[10px] font-medium">
                                      Estructurada
                                    </span>
                                  )}
                                  {hasInline && (
                                    <span className="px-1.5 py-0.5 rounded-[3px] bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-[10px] font-medium">
                                      Inline
                                    </span>
                                  )}
                                  <span className="text-[11px] text-[#6B6B66] dark:text-zinc-400">
                                    {entry.usageCount} elemento(s)
                                    {hiddenCount > 0 ? ` · ${hiddenCount} oculto(s)` : ''}
                                  </span>
                                </>
                              )}
                            </div>

                            {!entry.isSystem && !isRenaming && (
                              <div className="flex items-center gap-1 shrink-0">
                                {onRenameTagAcrossPlan && (
                                  <button
                                    type="button"
                                    data-testid={`settings-tag-rename-${entry.tag}`}
                                    onClick={() => {
                                      setRenamingTagKey(key);
                                      setRenameTagDraft(entry.tag);
                                    }}
                                    className="px-2 py-1 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 hover:bg-black/5 dark:hover:bg-white/10 text-[11px] cursor-pointer"
                                  >
                                    Renombrar
                                  </button>
                                )}
                                {onDeleteTagAcrossPlan && (
                                  <button
                                    type="button"
                                    data-testid={`settings-tag-delete-${entry.tag}`}
                                    onClick={() => onDeleteTagAcrossPlan(entry.tag)}
                                    className="px-2 py-1 rounded-[4px] border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 hover:bg-rose-100 dark:hover:bg-rose-950/70 text-rose-700 dark:text-rose-300 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3 h-3" />
                                    <span>Eliminar</span>
                                  </button>
                                )}
                              </div>
                            )}
                          </div>

                          {isExpanded && (
                            <div className="px-3 pb-2.5 pt-1 border-t border-[#E2E2DC]/70 dark:border-zinc-800/70 flex flex-wrap gap-1.5">
                              {entry.usages.slice(0, 40).map((ent) => {
                                const badgeCls = `inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border text-[10.5px] transition ${
                                  ent.isHidden
                                    ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                                    : 'border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-950 text-[#0C0C09] dark:text-zinc-200'
                                } ${
                                  onOpenTagUsage
                                    ? 'cursor-pointer hover:border-teal-400 dark:hover:border-teal-500 hover:bg-teal-50/60 dark:hover:bg-teal-950/40'
                                    : ''
                                }`;
                                const inner = (
                                  <>
                                    <span className="font-mono text-[9px] font-bold opacity-70 uppercase">
                                      {ent.kind === 'release'
                                        ? 'REL'
                                        : ent.kind === 'project'
                                        ? 'PROY'
                                        : ent.kind === 'milestone'
                                        ? 'HITO'
                                        : ent.kind === 'note'
                                        ? 'NOTA'
                                        : 'TAREA'}
                                    </span>
                                    <span className="truncate max-w-[220px]">{ent.label}</span>
                                    {ent.origins.includes('inline') && (
                                      <span
                                        className="text-[8.5px] font-semibold uppercase px-1 rounded bg-amber-100 dark:bg-amber-900/50 text-amber-800 dark:text-amber-200"
                                        title="Detectada como #hashtag en texto"
                                      >
                                        inline
                                      </span>
                                    )}
                                    {ent.isHidden && (
                                      <span className="text-[9px] font-semibold uppercase opacity-80">
                                        (oculto)
                                      </span>
                                    )}
                                  </>
                                );
                                if (onOpenTagUsage) {
                                  return (
                                    <button
                                      key={`${ent.kind}:${ent.id}`}
                                      type="button"
                                      data-testid={`settings-tag-usage-${ent.kind}-${ent.id}`}
                                      title={`Abrir vista detalle de «${ent.label}»`}
                                      onClick={() => onOpenTagUsage(ent)}
                                      className={badgeCls}
                                    >
                                      {inner}
                                    </button>
                                  );
                                }
                                return (
                                  <span key={`${ent.kind}:${ent.id}`} className={badgeCls}>
                                    {inner}
                                  </span>
                                );
                              })}
                              {entry.usages.length > 40 && (
                                <span className="text-[10.5px] text-[#6B6B66] dark:text-zinc-400 self-center">
                                  +{entry.usages.length - 40} más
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
          })()}

          {activeCategory === 'history' && (
            <div
              data-testid="settings-panel-history"
              className="flex-1 min-h-0 flex flex-col overflow-hidden"
            >
              <PlanHistoryPage
                embedded={true}
                history={history}
                currentIndex={historyIndex}
                canUndo={canUndo}
                canRedo={canRedo}
                onUndo={onUndo || (() => {})}
                onRedo={onRedo || (() => {})}
                onRestoreSnapshot={onRestoreSnapshot || (() => {})}
                onRevertEntry={onRevertEntry}
                onBackToGantt={onClose}
                onClearHistory={onClearHistory}
                releases={releases}
              />
            </div>
          )}

          {activeCategory === 'help' && (
            <div
              data-testid="settings-panel-help"
              className="flex-1 min-h-0 overflow-y-auto overscroll-contain flex flex-col"
            >
              <HelpPage onBackToGantt={onClose} embedded />
            </div>
          )}

          {activeCategory === 'changelog' && (
            <div
              data-testid="settings-panel-changelog"
              className="flex-1 overflow-y-auto p-5 space-y-4 select-text"
            >
              {/* macOS Software Update style top card */}
              <div className="p-4 rounded-[10px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-[10px] bg-gradient-to-br from-indigo-600 to-sky-500 text-white flex items-center justify-center shadow-sm font-mono font-bold text-sm">
                    v{APP_VERSION.split('.').slice(0, 2).join('.')}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#0C0C09] dark:text-white flex items-center gap-2">
                      <span>GanttFlow v{APP_VERSION}</span>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                        Actualizada
                      </span>
                    </div>
                    <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 mt-0.5">
                      Historial completo de versiones, mejoras y correcciones ({RELEASE_NOTES.length}{' '}
                      versiones registradas)
                    </p>
                  </div>
                </div>
              </div>

              {/* Release Notes Timeline */}
              <div className="space-y-3">
                {RELEASE_NOTES.map((note, idx) => (
                  <div
                    key={note.version}
                    data-testid={`settings-changelog-entry-${note.version}`}
                    className={`p-4 rounded-[8px] border ${
                      idx === 0
                        ? 'bg-indigo-50/40 dark:bg-indigo-950/20 border-indigo-200 dark:border-indigo-900'
                        : 'bg-[#FAFAF8] dark:bg-zinc-900/60 border-[#E2E2DC] dark:border-zinc-800'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-mono text-[10.5px] font-bold">
                          <Tag className="w-3 h-3" />
                          v{note.version}
                        </span>
                        <span className="font-bold text-xs text-[#0C0C09] dark:text-white">
                          {note.title}
                        </span>
                      </div>
                      <span className="text-[10.5px] font-mono text-[#6B6B66] dark:text-zinc-400">
                        {note.date}
                      </span>
                    </div>
                    <div className="space-y-2">
                      {note.features && note.features.length > 0 && (
                        <ul className="space-y-1 pl-1">
                          {note.features.map((chg, ci) => (
                            <li
                              key={`feat-${ci}`}
                              className="flex items-start gap-2 text-[11.5px] text-[#0C0C09] dark:text-zinc-300 leading-relaxed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                              <span>{chg}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {note.improvements && note.improvements.length > 0 && (
                        <ul className="space-y-1 pl-1">
                          {note.improvements.map((chg, ci) => (
                            <li
                              key={`imp-${ci}`}
                              className="flex items-start gap-2 text-[11.5px] text-[#0C0C09] dark:text-zinc-300 leading-relaxed"
                            >
                              <Sparkles className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                              <span>{chg}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                      {note.fixes && note.fixes.length > 0 && (
                        <ul className="space-y-1 pl-1">
                          {note.fixes.map((chg, ci) => (
                            <li
                              key={`fix-${ci}`}
                              className="flex items-start gap-2 text-[11.5px] text-[#0C0C09] dark:text-zinc-300 leading-relaxed"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                              <span>{chg}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
