import { useEffect, useRef } from 'react';

export interface TableNavRow {
  kind: 'release' | 'project' | 'item' | 'section' | 'note';
  /** Optional explicit tree depth (0 = root/section, 1 = child, 2 = grandchild, ...).
   *  When omitted, kind-based fallback is used: release (0) → project (1) → item (2). */
  depth?: number;
  isCollapsed?: boolean;
  hasChildren?: boolean;
  hasHiddenChildren?: boolean;
  isShowingHiddenChildren?: boolean;
}

export interface UseTableKeyboardNavigationConfig<T extends TableNavRow> {
  enabled?: boolean;
  rows: T[];
  selectedIndex: number;
  /** Optional lazy row reader (e.g. for DOM-ordered trees like Notas sidebar). */
  getRowsSnapshot?: () => { rows: T[]; selectedIndex: number };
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
  /** Optional activation handler on Enter (used by Notas sidebar). */
  onActivate?: (row: T) => void;
}

/** Returns whether a row can be expanded/collapsed as a tree container. */
export function isExpandableNavRow(row: TableNavRow): boolean {
  if (row.kind === 'item') return false;
  return row.hasChildren !== false;
}

/** Returns whether a row counts as a top-level/group jump target for Alt+↑/↓. */
export function isGroupJumpNavRow(row: TableNavRow): boolean {
  return row.kind === 'section' || row.kind === 'release' || row.kind === 'project';
}

/** Returns the index of the direct parent row, or -1 if already at root level. */
export function findParentNavIndex<T extends TableNavRow>(rows: T[], currentPos: number): number {
  const currentRow = rows[currentPos];
  if (!currentRow) return -1;
  if (typeof currentRow.depth === 'number') {
    const targetDepth = currentRow.depth;
    if (targetDepth <= 0) return -1;
    for (let i = currentPos - 1; i >= 0; i--) {
      const candidateDepth = typeof rows[i].depth === 'number' ? rows[i].depth! : 0;
      if (candidateDepth < targetDepth) {
        return i;
      }
    }
    return -1;
  }
  if (currentRow.kind === 'project') {
    for (let i = currentPos - 1; i >= 0; i--) {
      if (rows[i].kind === 'release') return i;
    }
  } else if (currentRow.kind === 'item') {
    for (let i = currentPos - 1; i >= 0; i--) {
      if (rows[i].kind === 'project') return i;
    }
  }
  return -1;
}

/** Returns true when `rows[currentPos + 1]` is inside `rows[currentPos]`'s subtree. */
export function hasVisibleChildAtNext<T extends TableNavRow>(rows: T[], currentPos: number): boolean {
  const currentRow = rows[currentPos];
  const nextRow = rows[currentPos + 1];
  if (!currentRow || !nextRow) return false;
  if (typeof currentRow.depth === 'number' && typeof nextRow.depth === 'number') {
    return nextRow.depth > currentRow.depth;
  }
  return true;
}

/**
 * Shared keyboard navigation, tree expand/collapse, and contextual row-action hook
 * used identically by Planificación (GanttWorkspace), Informes (ReportsView), and Notas (NotionNotesSidebar).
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
          target.isContentEditable ||
          target.closest?.('[contenteditable="true"], .ProseMirror, [role="dialog"]'))
      ) {
        return;
      }
      if (document.querySelector('[role="dialog"]')) return;

      const ctx = configRef.current;
      if (ctx.enabled === false) return;
      const snapshot = ctx.getRowsSnapshot
        ? ctx.getRowsSnapshot()
        : { rows: ctx.rows, selectedIndex: ctx.selectedIndex };
      const rows = snapshot.rows;
      if (rows.length === 0) return;

      const currentPos = snapshot.selectedIndex;
      const selectAt = (pos: number) => {
        const clamped = Math.max(0, Math.min(rows.length - 1, pos));
        const row = rows[clamped];
        if (row) ctx.onSelectIndex(clamped, row);
      };

      const keyLower = e.key.toLowerCase();

      // Alt + ArrowUp / ArrowDown: jump between group headers (sections, releases & projects) without wrap-around
      if (e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const dir = e.key === 'ArrowDown' ? 1 : -1;
        const start = currentPos === -1 ? (dir > 0 ? -1 : rows.length) : currentPos;
        for (let i = start + dir; i >= 0 && i < rows.length; i += dir) {
          if (isGroupJumpNavRow(rows[i])) {
            selectAt(i);
            return;
          }
        }
        return;
      }
      if (e.altKey) return;

      // Shift + ArrowRight: expand all (or toggle release project tasks when callback provided)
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
        if (isExpandableNavRow(currentRow)) {
          if (currentRow.isCollapsed) {
            ctx.onToggleCollapse(currentRow);
          } else if (
            currentRow.hasHiddenChildren &&
            !currentRow.isShowingHiddenChildren &&
            ctx.onExpandHiddenChildren
          ) {
            ctx.onExpandHiddenChildren(currentRow);
          } else if (hasVisibleChildAtNext(rows, currentPos)) {
            selectAt(currentPos + 1);
          }
        }
        return;
      }

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (isExpandableNavRow(currentRow) && !currentRow.isCollapsed) {
          ctx.onToggleCollapse(currentRow);
        } else {
          const parentIdx = findParentNavIndex(rows, currentPos);
          if (parentIdx >= 0) {
            selectAt(parentIdx);
          }
        }
        return;
      }

      if (e.key === ' ') {
        if (isExpandableNavRow(currentRow)) {
          e.preventDefault();
          ctx.onToggleCollapse(currentRow);
        }
        return;
      }

      if (e.key === 'Enter' && ctx.onActivate) {
        e.preventDefault();
        ctx.onActivate(currentRow);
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
