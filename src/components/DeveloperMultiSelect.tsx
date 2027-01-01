import React, { useMemo, useRef, useState } from 'react';
import { Plus, UserPlus, X } from 'lucide-react';
import type { Developer, TaskColor } from '../types/gantt';
import { getDeveloperInitials } from '../hooks/useDevelopers';

const DEV_COLOR_CLASSES: Record<TaskColor, string> = {
  indigo: 'bg-indigo-100 text-indigo-800 border-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:border-indigo-800',
  violet: 'bg-violet-100 text-violet-800 border-violet-200 dark:bg-violet-950/60 dark:text-violet-200 dark:border-violet-800',
  emerald: 'bg-emerald-100 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-200 dark:border-emerald-800',
  blue: 'bg-blue-100 text-blue-800 border-blue-200 dark:bg-blue-950/60 dark:text-blue-200 dark:border-blue-800',
  amber: 'bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800',
  rose: 'bg-rose-100 text-rose-800 border-rose-200 dark:bg-rose-950/60 dark:text-rose-200 dark:border-rose-800',
  cyan: 'bg-cyan-100 text-cyan-800 border-cyan-200 dark:bg-cyan-950/60 dark:text-cyan-200 dark:border-cyan-800',
  slate: 'bg-slate-100 text-slate-800 border-slate-200 dark:bg-zinc-800 dark:text-zinc-200 dark:border-zinc-700',
  orange: 'bg-orange-100 text-orange-800 border-orange-200 dark:bg-orange-950/60 dark:text-orange-200 dark:border-orange-800',
  pink: 'bg-pink-100 text-pink-800 border-pink-200 dark:bg-pink-950/60 dark:text-pink-200 dark:border-pink-800',
  teal: 'bg-teal-100 text-teal-800 border-teal-200 dark:bg-teal-950/60 dark:text-teal-200 dark:border-teal-800',
  sky: 'bg-sky-100 text-sky-800 border-sky-200 dark:bg-sky-950/60 dark:text-sky-200 dark:border-sky-800',
  lime: 'bg-lime-100 text-lime-800 border-lime-200 dark:bg-lime-950/60 dark:text-lime-200 dark:border-lime-800',
};

const DEV_AVATAR_CLASSES: Record<TaskColor, string> = {
  indigo: 'bg-indigo-600 text-white',
  violet: 'bg-violet-600 text-white',
  emerald: 'bg-emerald-600 text-white',
  blue: 'bg-blue-600 text-white',
  amber: 'bg-amber-600 text-white',
  rose: 'bg-rose-600 text-white',
  cyan: 'bg-cyan-600 text-white',
  slate: 'bg-slate-600 text-white',
  orange: 'bg-orange-600 text-white',
  pink: 'bg-pink-600 text-white',
  teal: 'bg-teal-600 text-white',
  sky: 'bg-sky-600 text-white',
  lime: 'bg-lime-600 text-white',
};

export interface DeveloperMultiSelectProps {
  developers: Developer[];
  selectedIds: string[];
  onChangeSelectedIds: (nextIds: string[]) => void;
  onCreateDeveloper?: (input: { name: string; role?: string; team?: string; email?: string }) => Developer | null;
  disabled?: boolean;
  compact?: boolean;
  testIdPrefix?: string;
}

export const DeveloperMultiSelect: React.FC<DeveloperMultiSelectProps> = ({
  developers,
  selectedIds,
  onChangeSelectedIds,
  onCreateDeveloper,
  disabled = false,
  compact = false,
  testIdPrefix = 'dev-select',
}) => {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);
  const selectedDevelopers = useMemo(
    () =>
      selectedIds
        .map((id) => developers.find((d) => d.id === id))
        .filter((d): d is Developer => Boolean(d)),
    [selectedIds, developers]
  );

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    return developers.filter((d) => {
      if (selectedSet.has(d.id)) return false;
      if (!q) return true;
      return (
        d.name.toLowerCase().includes(q) ||
        (d.role || '').toLowerCase().includes(q) ||
        (d.team || '').toLowerCase().includes(q)
      );
    });
  }, [developers, selectedSet, query]);

  const trimmedQuery = query.trim();
  const canCreateNew = Boolean(
    onCreateDeveloper &&
      trimmedQuery.length > 0 &&
      !developers.some((d) => d.name.toLowerCase() === trimmedQuery.toLowerCase())
  );

  const addDeveloperId = (id: string) => {
    if (selectedSet.has(id)) return;
    onChangeSelectedIds([...selectedIds, id]);
    setQuery('');
    inputRef.current?.focus();
  };

  const removeDeveloperId = (id: string) => {
    onChangeSelectedIds(selectedIds.filter((x) => x !== id));
  };

  const handleQuickCreate = () => {
    if (!onCreateDeveloper || !trimmedQuery) return;
    const created = onCreateDeveloper({ name: trimmedQuery });
    if (created) {
      addDeveloperId(created.id);
    }
  };

  return (
    <div data-testid={testIdPrefix} className="relative space-y-1.5">
      {/* Assigned developer chips */}
      <div className="flex flex-wrap items-center gap-1.5">
        {selectedDevelopers.map((dev) => {
          const colorKey = (dev.color && DEV_COLOR_CLASSES[dev.color] ? dev.color : 'indigo') as TaskColor;
          return (
            <span
              key={dev.id}
              data-testid={`${testIdPrefix}-chip-${dev.id}`}
              className={`inline-flex items-center gap-1.5 rounded-full border ${
                compact ? 'pl-0.5 pr-1.5 py-0.5 text-[10.5px]' : 'pl-1 pr-2 py-0.5 text-[11.5px]'
              } font-medium ${DEV_COLOR_CLASSES[colorKey]}`}
              title={[dev.name, dev.role, dev.team, dev.email].filter(Boolean).join(' · ')}
            >
              <span
                className={`inline-flex items-center justify-center rounded-full font-mono font-bold shrink-0 ${
                  compact ? 'w-4 h-4 text-[8.5px]' : 'w-5 h-5 text-[9.5px]'
                } ${DEV_AVATAR_CLASSES[colorKey]}`}
              >
                {getDeveloperInitials(dev.name)}
              </span>
              <span className="truncate max-w-[140px]">{dev.name}</span>
              {!compact && dev.role && (
                <span className="opacity-70 text-[10px] font-normal truncate max-w-[90px]">
                  {dev.role}
                </span>
              )}
              {!disabled && (
                <button
                  type="button"
                  data-testid={`${testIdPrefix}-remove-${dev.id}`}
                  onClick={() => removeDeveloperId(dev.id)}
                  className="hover:opacity-100 opacity-65 cursor-pointer rounded-full p-0.5"
                  aria-label={`Quitar a ${dev.name}`}
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              )}
            </span>
          );
        })}

        {!disabled && (
          <div className="relative inline-flex items-center min-w-[150px] flex-1">
            <UserPlus className="w-3 h-3 text-[#8A8A84] dark:text-zinc-500 absolute left-2 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              data-testid={`${testIdPrefix}-input`}
              value={query}
              onFocus={() => setOpen(true)}
              onBlur={() => setTimeout(() => setOpen(false), 150)}
              onChange={(e) => {
                setQuery(e.target.value);
                setOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (suggestions.length > 0 && trimmedQuery) {
                    addDeveloperId(suggestions[0].id);
                  } else if (canCreateNew) {
                    handleQuickCreate();
                  }
                } else if (e.key === 'Escape') {
                  setOpen(false);
                }
              }}
              placeholder={
                selectedDevelopers.length > 0 ? 'Añadir desarrollador…' : 'Asignar desarrollador…'
              }
              className={`w-full pl-6 pr-2 rounded-[5px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 text-[#0C0C09] dark:text-zinc-100 placeholder-[#8A8A84] dark:placeholder-zinc-500 outline-none focus:border-indigo-400 ${
                compact ? 'h-6 text-[11px]' : 'h-7 text-xs'
              }`}
            />
          </div>
        )}
      </div>

      {/* Dropdown suggestions + quick create */}
      {open && !disabled && (suggestions.length > 0 || canCreateNew) && (
        <div
          data-testid={`${testIdPrefix}-dropdown`}
          className="absolute left-0 top-full mt-1 z-50 w-64 max-w-full max-h-56 overflow-y-auto rounded-[7px] border border-[#E2E2DC] dark:border-zinc-700 bg-white dark:bg-zinc-900 shadow-xl py-1 text-xs"
        >
          {suggestions.map((dev) => {
            const colorKey = (dev.color && DEV_AVATAR_CLASSES[dev.color] ? dev.color : 'indigo') as TaskColor;
            return (
              <button
                key={dev.id}
                type="button"
                data-testid={`${testIdPrefix}-option-${dev.id}`}
                onMouseDown={(e) => {
                  e.preventDefault();
                  addDeveloperId(dev.id);
                }}
                className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left hover:bg-[#F4F4F1] dark:hover:bg-zinc-800 cursor-pointer"
              >
                <span
                  className={`w-5 h-5 rounded-full font-mono text-[9.5px] font-bold inline-flex items-center justify-center shrink-0 ${DEV_AVATAR_CLASSES[colorKey]}`}
                >
                  {getDeveloperInitials(dev.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium text-[#0C0C09] dark:text-zinc-100 truncate">
                    {dev.name}
                  </div>
                  {(dev.role || dev.team) && (
                    <div className="text-[10px] text-[#6B6B66] dark:text-zinc-400 truncate">
                      {[dev.role, dev.team].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              </button>
            );
          })}
          {canCreateNew && (
            <button
              type="button"
              data-testid={`${testIdPrefix}-create-btn`}
              onMouseDown={(e) => {
                e.preventDefault();
                handleQuickCreate();
              }}
              className="w-full px-2.5 py-1.5 flex items-center gap-2 text-left text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/50 border-t border-[#E2E2DC] dark:border-zinc-800 cursor-pointer font-medium"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{`Crear "${trimmedQuery}"`}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
