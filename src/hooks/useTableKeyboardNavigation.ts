import { useEffect, useRef } from 'react';

export interface TableNavRow {
  kind: 'release' | 'project' | 'item';
  isCollapsed?: boolean;
  hasChildren?: boolean;
  hasHiddenChildren?: boolean;
  isShowingHiddenChildren?: boolean;
}

export interface UseTableKeyboardNavigationConfig<T extends TableNavRow> {
  enabled?: boolean;
  rows: T[];
  selectedIndex: number;
  onSelectIndex: (index: number, row: T) => void;
  onToggleCollapse: (row: T) => void;
  onExpandHiddenChildren?: (row: T) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
  onToggleShiftArrowRight?: (row: T | null) => void;
  onToggleFocus?: (row: T) => void;
  onEdit?: (row: T) => void;
  onOpenOptions?: (row: T) => void;
  onCreateChild?: (row: T) => void;
}

/**
 * Shared keyboard navigation, tree expand/collapse, and contextual row-action hook
 * used identically by both Cronograma (GanttWorkspace) and Planificación (ReportsView).
 */
export function useTableKeyboardNavigation<T extends TableNavRow>(
  config: UseTableKeyboardNavigationConfig<T>
): void {
  const configRef = useRef(config);
  configRef.current = config;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;

      const ctx = configRef.current;
      if (ctx.enabled === false) return;
      const rows = ctx.rows;
      if (rows.length === 0) return;

      const currentPos = ctx.selectedIndex;
      const selectAt = (pos: number) => {
        const clamped = Math.max(0, Math.min(rows.length - 1, pos));
        const row = rows[clamped];
        if (row) ctx.onSelectIndex(clamped, row);
      };

      const keyLower = e.key.toLowerCase();

      // Alt + ArrowUp / ArrowDown: jump between releases & projects
      if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const start = currentPos === -1 ? (dir > 0 ? -1 : rows.length) : currentPos;
        for (let i = start + dir; i >= 0 && i < rows.length; i += dir) {
          if (rows[i].kind === 'release' || rows[i].kind === 'project') {
            selectAt(i);
            return;
          }
        }
        return;
      }
      if (e.altKey) return;

      // Shift + ArrowRight: toggle release project tasks (or expand/collapse all)
      if (e.shiftKey && e.key === 'ArrowRight') {
        e.preventDefault();
        if (ctx.onToggleShiftArrowRight) {
          ctx.onToggleShiftArrowRight(currentPos >= 0 ? rows[currentPos] : null);
        } else {
          ctx.onExpandAll();
        }
        return;
      }
      if (e.shiftKey && e.key === 'ArrowLeft') {
        e.preventDefault();
        ctx.onCollapseAll();
        return;
      }

      if (e.key === 'ArrowDown' || keyLower === 'j') {
        e.preventDefault();
        selectAt(currentPos === -1 ? 0 : currentPos + 1);
        return;
      }
      if (e.key === 'ArrowUp' || keyLower === 'k') {
        e.preventDefault();
        selectAt(currentPos === -1 ? rows.length - 1 : currentPos - 1);
        return;
      }
      if (e.key === 'Home') {
        e.preventDefault();
        selectAt(0);
        return;
      }
      if (e.key === 'End') {
        e.preventDefault();
        selectAt(rows.length - 1);
        return;
      }

      if (currentPos === -1) return;
      const currentRow = rows[currentPos];
      if (!currentRow) return;

      if (e.key === 'ArrowRight') {
        e.preventDefault();
        if (currentRow.kind === 'release' || currentRow.kind === 'project') {
          if (currentRow.isCollapsed) {
            ctx.onToggleCollapse(currentRow);
          } else if (
            currentRow.hasHiddenChildren &&
            !currentRow.isShowingHiddenChildren &&
            ctx.onExpandHiddenChildren
          ) {
            ctx.onExpandHiddenChildren(currentRow);
          } else if (currentPos + 1 < rows.length) {
            selectAt(currentPos + 1);
          }
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentRow.kind === 'release') {
          if (!currentRow.isCollapsed && currentRow.hasChildren !== false) {
            ctx.onToggleCollapse(currentRow);
          }
        } else if (currentRow.kind === 'project') {
          if (!currentRow.isCollapsed && currentRow.hasChildren !== false) {
            ctx.onToggleCollapse(currentRow);
          } else {
            for (let i = currentPos - 1; i >= 0; i--) {
              if (rows[i].kind === 'release') {
                selectAt(i);
                return;
              }
            }
          }
        } else if (currentRow.kind === 'item') {
          for (let i = currentPos - 1; i >= 0; i--) {
            if (rows[i].kind === 'project') {
              selectAt(i);
              return;
            }
          }
        }
        return;
      }

      if (e.key === ' ') {
        if (
          (currentRow.kind === 'release' || currentRow.kind === 'project') &&
          currentRow.hasChildren !== false
        ) {
          e.preventDefault();
          ctx.onToggleCollapse(currentRow);
        }
        return;
      }

      if (keyLower === 'f' && ctx.onToggleFocus) {
        if (currentRow.kind === 'release' || currentRow.kind === 'project') {
          e.preventDefault();
          ctx.onToggleFocus(currentRow);
        }
        return;
      }

      if ((keyLower === 'o' || e.key === '.') && ctx.onOpenOptions) {
        e.preventDefault();
        ctx.onOpenOptions(currentRow);
        return;
      }

      if (keyLower === 'e' && ctx.onEdit) {
        e.preventDefault();
        ctx.onEdit(currentRow);
        return;
      }

      if (keyLower === 'n' && ctx.onCreateChild) {
        e.preventDefault();
        ctx.onCreateChild(currentRow);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);
}
