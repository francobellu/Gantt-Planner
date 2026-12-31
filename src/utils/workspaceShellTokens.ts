/**
 * Shared visual scaffolding tokens for both Notas (FreeNotesPage / NotionNotesSidebar)
 * and Planificación (GanttWorkspace) so left sidebar, vertical split divider,
 * top panel headers, and search bar containers share identical colors and borders.
 */
export const WORKSPACE_SHELL_TOKENS = {
  /** Background color of the left sidebar panel (header + search + rail) */
  leftSidebarBg: 'bg-[#F7F7F5] dark:bg-[#202020]',
  /** Text color of the left sidebar panel */
  leftSidebarText: 'text-[#37352F] dark:text-[#D4D4D1]',
  /** Continuous vertical divider separating left sidebar from right pane */
  splitDividerRight: 'border-r border-[#E8E8E4] dark:border-white/[0.07]',
  /** Subtle bottom border under right-pane header bars */
  headerBorderBottom: 'border-b border-[#EAEAE5] dark:border-white/[0.06]',
  /** Background color of the right-pane header bar */
  rightHeaderBg: 'bg-white dark:bg-[#191919]',
  /** Sidebar title label next to the collapse button (e.g. "Notas", "Planificación") */
  sidebarTitle: 'text-[13px] font-medium text-[#787774] dark:text-[#989792] truncate shrink-0',
  /** Collapse/expand left sidebar button (enabled state) */
  collapseBtnEnabled:
    'w-7 h-7 rounded-[6px] flex items-center justify-center text-[#787774] dark:text-[#8E8E8B] hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#191918] dark:hover:text-[#F0F0ED] transition cursor-pointer shrink-0',
  /** Collapse/expand left sidebar button (collapsed/active highlight) */
  collapseBtnCollapsed:
    'w-7 h-7 rounded-[6px] flex items-center justify-center bg-black/[0.06] dark:bg-white/[0.08] text-[#191918] dark:text-[#F0F0ED] hover:bg-black/[0.1] dark:hover:bg-white/[0.12] transition cursor-pointer shrink-0',
  /** Search bar wrapper inside the left sidebar */
  sidebarSearchWrapper:
    'sticky top-0 left-0 z-40 px-2.5 pt-2 pb-1.5 bg-[#F7F7F5] dark:bg-[#202020] border-b border-[#EAEAE5] dark:border-white/[0.06] shrink-0',
} as const;
