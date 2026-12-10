import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpRight,
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Hash,
  Search,
  X,
} from 'lucide-react';
import { CalendarDateEntry } from '../utils/dateDetector';
import { formatDateDisplay } from '../utils/ganttEngine';

export interface CalendarPageProps {
  entries: CalendarDateEntry[];
  focusedDate?: string | null;
  activeTagFilter?: string | null;
  onChangeTagFilter?: (tag: string | null) => void;
  onBackToGantt: () => void;
  onNavigateToEntity: (target: {
    id: string;
    entityType: 'release' | 'project' | 'task' | 'milestone';
    label: string;
  }) => void;
}

const MONTH_NAMES_ES = [
  'Enero',
  'Febrero',
  'Marzo',
  'Abril',
  'Mayo',
  'Junio',
  'Julio',
  'Agosto',
  'Septiembre',
  'Octubre',
  'Noviembre',
  'Diciembre',
];

const WEEKDAYS_ES = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

function parseIsoYearMonth(iso?: string | null): { year: number; month: number } | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m] = iso.split('-').map(Number);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  return { year: y, month: m - 1 };
}

function getTodayIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export const CalendarPage: React.FC<CalendarPageProps> = ({
  entries,
  focusedDate = null,
  activeTagFilter = null,
  onChangeTagFilter,
  onBackToGantt,
  onNavigateToEntity,
}) => {
  const initialYm = useMemo(() => {
    const fromFocused = parseIsoYearMonth(focusedDate);
    if (fromFocused) return fromFocused;
    const fromFirst = entries.length > 0 ? parseIsoYearMonth(entries[0].isoDate) : null;
    if (fromFirst) return fromFirst;
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }, [focusedDate, entries]);

  const [viewYear, setViewYear] = useState<number>(initialYm.year);
  const [viewMonth, setViewMonth] = useState<number>(initialYm.month);
  const [selectedDay, setSelectedDay] = useState<string | null>(focusedDate || null);
  const [kindFilter, setKindFilter] = useState<'all' | 'date' | 'qg'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  useEffect(() => {
    const parsed = parseIsoYearMonth(focusedDate);
    if (!parsed) return;
    setViewYear(parsed.year);
    setViewMonth(parsed.month);
    setSelectedDay(focusedDate || null);
  }, [focusedDate]);

  const allHashtags = useMemo(() => {
    const set = new Set<string>();
    entries.forEach((e) => e.hashtags?.forEach((t) => set.add(t)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [entries]);

  const filteredEntries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return entries.filter((e) => {
      if (kindFilter !== 'all' && e.kind !== kindFilter) return false;
      if (
        activeTagFilter &&
        !(e.hashtags || []).some((t) => t.toLowerCase() === activeTagFilter.toLowerCase())
      ) {
        return false;
      }
      if (q) {
        const hay = `${e.rawText} ${e.entityName} ${e.entityCode} ${e.projectName} ${e.contextText} ${e.qgLabel || ''} ${(e.hashtags || []).map((t) => `#${t}`).join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [entries, kindFilter, activeTagFilter, searchQuery]);

  const entriesByDay = useMemo(() => {
    const map = new Map<string, CalendarDateEntry[]>();
    for (const entry of filteredEntries) {
      const list = map.get(entry.isoDate);
      if (list) list.push(entry);
      else map.set(entry.isoDate, [entry]);
    }
    return map;
  }, [filteredEntries]);

  const calendarCells = useMemo(() => {
    const firstDay = new Date(viewYear, viewMonth, 1);
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const startOffset = (firstDay.getDay() + 6) % 7; // Monday = 0
    const cells: Array<{ iso: string; day: number } | null> = [];
    for (let i = 0; i < startOffset; i++) cells.push(null);
    const monthStr = String(viewMonth + 1).padStart(2, '0');
    for (let d = 1; d <= daysInMonth; d++) {
      cells.push({
        iso: `${viewYear}-${monthStr}-${String(d).padStart(2, '0')}`,
        day: d,
      });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const monthPrefix = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-`;
  const agendaEntries = useMemo(() => {
    if (selectedDay) {
      return filteredEntries.filter((e) => e.isoDate === selectedDay);
    }
    const inMonth = filteredEntries.filter((e) => e.isoDate.startsWith(monthPrefix));
    return inMonth;
  }, [filteredEntries, selectedDay, monthPrefix]);

  const handleChangeMonth = (delta: number) => {
    setSelectedDay(null);
    const d = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
  };

  const handleGoToday = () => {
    const now = new Date();
    setViewYear(now.getFullYear());
    setViewMonth(now.getMonth());
    setSelectedDay(getTodayIso());
  };

  const todayIso = getTodayIso();

  return (
    <div
      data-testid="calendar-page"
      className="flex-1 flex flex-col gap-3 w-full max-w-[1440px] mx-auto"
    >
      {/* Top Toolbar */}
      <div className="bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            data-testid="calendar-back-to-gantt-btn"
            onClick={onBackToGantt}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[4px] border border-[#0C0C09] dark:border-zinc-700 bg-[#F4F4F1] dark:bg-zinc-800 hover:bg-[#EAEAE5] dark:hover:bg-zinc-700 text-xs font-semibold cursor-pointer transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Volver al Cronograma</span>
          </button>

          <div className="h-4 w-px bg-[#E2E2DC] dark:bg-zinc-700" />

          <div className="flex items-center gap-1">
            <button
              type="button"
              data-testid="calendar-prev-month-btn"
              onClick={() => handleChangeMonth(-1)}
              className="p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Mes anterior"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span
              data-testid="calendar-month-title"
              className="text-sm font-display font-bold min-w-[148px] text-center"
            >
              {`${MONTH_NAMES_ES[viewMonth]} ${viewYear}`}
            </span>
            <button
              type="button"
              data-testid="calendar-next-month-btn"
              onClick={() => handleChangeMonth(1)}
              className="p-1.5 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              aria-label="Mes siguiente"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={handleGoToday}
              className="ml-1 px-2 py-1 rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 text-[11px] font-mono font-semibold hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
            >
              Hoy
            </button>
          </div>
        </div>

        {/* Search + Kind Filters */}
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#6B6B66] dark:text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              data-testid="calendar-search-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar fecha, QG, elemento o #etiqueta..."
              className="pl-8 pr-3 py-1.5 w-60 max-w-full rounded-[4px] border border-[#E2E2DC] dark:border-zinc-700 bg-[#F4F4F1]/60 dark:bg-zinc-950 text-xs outline-none focus:border-sky-500"
            />
          </div>

          <div className="flex items-center gap-1">
            {(
              [
                { id: 'all', label: `Todo (${entries.length})` },
                { id: 'date', label: 'Fechas' },
                { id: 'qg', label: 'Quality Gates' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                data-testid={`calendar-kind-filter-${opt.id}`}
                onClick={() => setKindFilter(opt.id)}
                className={`px-2.5 py-1 rounded-[4px] border text-xs font-semibold cursor-pointer transition ${
                  kindFilter === opt.id
                    ? 'bg-[#0C0C09] border-[#0C0C09] text-white dark:bg-zinc-100 dark:border-white dark:text-[#0C0C09]'
                    : 'bg-white dark:bg-zinc-800 border-[#E2E2DC] dark:border-zinc-700 text-[#6B6B66] dark:text-zinc-300 hover:border-[#0C0C09]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Hashtags strip when tags exist or active tag filter */}
      {(allHashtags.length > 0 || activeTagFilter) && (
        <div className="bg-white dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 rounded-[6px] px-3 py-2 flex items-center gap-1.5 flex-wrap text-xs">
          <span className="text-[11px] font-mono font-bold uppercase text-[#6B6B66] dark:text-zinc-400 mr-1">
            Etiquetas:
          </span>
          {activeTagFilter && (
            <button
              type="button"
              data-testid="calendar-clear-tag-filter-btn"
              onClick={() => onChangeTagFilter?.(null)}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-[4px] bg-violet-600 text-white text-[11px] font-semibold cursor-pointer"
            >
              <Hash className="w-2.5 h-2.5" />
              <span>{activeTagFilter}</span>
              <X className="w-3 h-3" />
            </button>
          )}
          {allHashtags
            .filter((t) => t.toLowerCase() !== activeTagFilter?.toLowerCase())
            .map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onChangeTagFilter?.(tag)}
                className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-[4px] bg-violet-50 dark:bg-violet-950/50 border border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 hover:bg-violet-100 text-[11px] font-medium cursor-pointer"
              >
                <Hash className="w-2.5 h-2.5 opacity-75" />
                <span>{tag}</span>
              </button>
            ))}
        </div>
      )}

      {/* Main Content: Calendar Grid + Agenda Sidebar */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 flex-1 min-h-0">
        {/* Monthly Grid */}
        <div className="lg:col-span-8 bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] p-3 flex flex-col gap-2">
          <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-mono font-bold uppercase text-[#6B6B66] dark:text-zinc-400 pb-1.5 border-b border-[#E2E2DC] dark:border-zinc-800">
            {WEEKDAYS_ES.map((w) => (
              <div key={w}>{w}</div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1.5 flex-1">
            {calendarCells.map((cell, idx) => {
              if (!cell) {
                return (
                  <div
                    key={`empty-${idx}`}
                    className="min-h-[82px] rounded-[4px] bg-[#F4F4F1]/40 dark:bg-zinc-950/30"
                  />
                );
              }
              const dayItems = entriesByDay.get(cell.iso) || [];
              const isSelected = selectedDay === cell.iso;
              const isToday = todayIso === cell.iso;
              return (
                <div
                  key={cell.iso}
                  role="button"
                  tabIndex={0}
                  data-testid={`calendar-day-${cell.iso}`}
                  onClick={() => setSelectedDay((prev) => (prev === cell.iso ? null : cell.iso))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedDay((prev) => (prev === cell.iso ? null : cell.iso));
                    }
                  }}
                  className={`min-h-[82px] p-1.5 rounded-[4px] border text-left flex flex-col gap-1 cursor-pointer transition ${
                    isSelected
                      ? 'border-sky-600 dark:border-sky-400 bg-sky-50/70 dark:bg-sky-950/30 ring-1 ring-sky-500/40'
                      : isToday
                      ? 'border-[#0C0C09] dark:border-zinc-400 bg-[#FAFAF8] dark:bg-zinc-950'
                      : 'border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8]/70 dark:bg-zinc-950/60 hover:border-sky-400'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span
                      className={`text-[11px] font-mono font-bold ${
                        isToday
                          ? 'px-1.5 py-0 rounded bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09]'
                          : dayItems.length > 0
                          ? 'text-[#0C0C09] dark:text-zinc-100'
                          : 'text-[#6B6B66] dark:text-zinc-500'
                      }`}
                    >
                      {cell.day}
                    </span>
                    {dayItems.length > 0 && (
                      <span className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400">
                        {dayItems.length}
                      </span>
                    )}
                  </div>

                  {dayItems.slice(0, 2).map((ev) => (
                    <div
                      key={ev.id}
                      title={`${ev.entityCode} · ${ev.entityName}: ${ev.rawText}`}
                      className={`px-1 py-0.5 rounded-[3px] border text-[10px] font-semibold truncate flex items-center gap-1 ${
                        ev.kind === 'qg'
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                          : 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200'
                      }`}
                    >
                      {ev.kind === 'qg' ? (
                        <Diamond className="w-2.5 h-2.5 shrink-0 fill-current" />
                      ) : (
                        <CalendarIcon className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span className="truncate">{`${ev.entityCode} · ${ev.rawText}`}</span>
                    </div>
                  ))}
                  {dayItems.length > 2 && (
                    <div className="text-[10px] font-mono text-[#6B6B66] dark:text-zinc-400">
                      {`+${dayItems.length - 2} más`}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Agenda Sidebar */}
        <div className="lg:col-span-4 bg-white dark:bg-zinc-900 border border-[#0C0C09] dark:border-zinc-700 rounded-[6px] p-3 flex flex-col gap-2.5">
          <div className="flex items-center justify-between pb-2 border-b border-[#E2E2DC] dark:border-zinc-800">
            <div>
              <div className="text-[10.5px] font-mono font-bold uppercase text-[#6B6B66] dark:text-zinc-400">
                Agenda vinculada
              </div>
              <div className="text-xs font-bold text-[#0C0C09] dark:text-zinc-100 mt-0.5">
                {selectedDay
                  ? `${formatDateDisplay(selectedDay, 'dd/MM/yyyy')} (${agendaEntries.length})`
                  : `${MONTH_NAMES_ES[viewMonth]} ${viewYear} (${agendaEntries.length})`}
              </div>
            </div>
            {selectedDay && (
              <button
                type="button"
                onClick={() => setSelectedDay(null)}
                className="text-[11px] font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Ver todo el mes
              </button>
            )}
          </div>

          <div className="space-y-2 max-h-[560px] overflow-y-auto pr-0.5">
            {agendaEntries.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#6B6B66] dark:text-zinc-400 space-y-1">
                <p className="font-semibold">Sin fechas detectadas en este período.</p>
                <p className="text-[11px]">
                  Escribe fechas, Quality Gates (p. ej. <code>QG4</code>, <code>QG5</code>) o{' '}
                  <code>#etiquetas</code> en Seguimiento o Notas.
                </p>
              </div>
            ) : (
              agendaEntries.map((ev) => (
                <div
                  key={ev.id}
                  data-testid={`calendar-agenda-entry-${ev.id}`}
                  className="p-2.5 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-800 bg-[#FAFAF8] dark:bg-zinc-950 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-[4px] border text-[11px] font-semibold ${
                        ev.kind === 'qg'
                          ? 'bg-amber-50 dark:bg-amber-950/50 border-amber-300 dark:border-amber-700 text-amber-800 dark:text-amber-200'
                          : 'bg-sky-50 dark:bg-sky-950/50 border-sky-300 dark:border-sky-700 text-sky-800 dark:text-sky-200'
                      }`}
                    >
                      {ev.kind === 'qg' ? (
                        <Diamond className="w-2.5 h-2.5 fill-current shrink-0" />
                      ) : (
                        <CalendarIcon className="w-2.5 h-2.5 shrink-0" />
                      )}
                      <span>{`${ev.rawText} · ${formatDateDisplay(ev.isoDate, 'dd/MM/yyyy')}`}</span>
                    </span>

                    <button
                      type="button"
                      data-testid={`calendar-jump-entity-${ev.entityId}`}
                      onClick={() =>
                        onNavigateToEntity({
                          id: ev.entityId,
                          entityType: ev.entityType,
                          label: ev.entityName,
                        })
                      }
                      className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-indigo-700 dark:text-indigo-400 hover:underline cursor-pointer shrink-0"
                    >
                      <span>Ir al elemento</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-xs">
                    <span className="px-1.5 py-0.2 rounded bg-zinc-200/70 dark:bg-zinc-800 font-mono text-[10px] font-bold">
                      {ev.entityCode}
                    </span>
                    <span className="font-bold text-[#0C0C09] dark:text-zinc-100 truncate">
                      {ev.entityName}
                    </span>
                    <span className="text-[10px] font-mono uppercase text-[#6B6B66] dark:text-zinc-400">
                      {ev.entityType === 'release'
                        ? 'Release'
                        : ev.entityType === 'project'
                        ? 'Proyecto'
                        : ev.entityType === 'milestone'
                        ? 'Hito'
                        : 'Tarea'}
                    </span>
                  </div>

                  {ev.qgLabel && (
                    <div className="text-[11px] text-amber-800 dark:text-amber-300 font-medium">
                      {`${ev.qgLabel}${ev.releaseCode ? ` (${ev.releaseCode})` : ''}`}
                    </div>
                  )}

                  {ev.driftWarning && (
                    <div className="flex items-start gap-1 text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 rounded px-1.5 py-1">
                      <AlertTriangle className="w-3 h-3 shrink-0 mt-0.5" />
                      <span>{ev.driftWarning}</span>
                    </div>
                  )}

                  {ev.contextText && (
                    <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 leading-snug">
                      {ev.contextText}
                    </p>
                  )}

                  {ev.hashtags && ev.hashtags.length > 0 && (
                    <div className="flex items-center gap-1 flex-wrap">
                      {ev.hashtags.map((tag) => (
                        <button
                          key={tag}
                          type="button"
                          onClick={() => onChangeTagFilter?.(tag)}
                          className="inline-flex items-center gap-0.5 px-1.5 py-0 rounded bg-violet-50 dark:bg-violet-950/50 border border-violet-300/80 dark:border-violet-700/80 text-violet-800 dark:text-violet-200 text-[10.5px] font-medium cursor-pointer"
                        >
                          <Hash className="w-2.5 h-2.5 opacity-75" />
                          <span>{tag}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
