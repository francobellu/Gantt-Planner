import { RefObject, useCallback, useEffect, useLayoutEffect, useRef } from 'react';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

export const ROW_HEIGHT_TRANSITION_MS = 180;

interface RowTransitionSnapshot {
  anchorRowId: string | null;
  anchorIndex: number;
  anchorOffsetFromTop: number;
  prevHeights: Map<string, number>;
}

interface UseRowHeightTransitionOptions {
  scrollContainerRef: RefObject<HTMLDivElement | null>;
  headerHeight: number;
  fixedRowHeight: number;
  isFixedRowHeight: boolean;
  /** Values that trigger layout reconciliation when changed (e.g. viewFormat, multilineInTable). */
  transitionDeps: readonly unknown[];
  /** Selector for row elements inside scrollContainerRef (must expose data-unified-row-id). */
  rowSelector?: string;
}

/**
 * Preserves the exact visual Y position of the top visible row (0px vertical jump)
 * and runs a smooth 180ms FLIP height animation on visible rows when toggling
 * between multiline Tabla rows and fixed 50px Cronograma rows.
 */
export function useRowHeightTransition({
  scrollContainerRef,
  headerHeight,
  fixedRowHeight,
  isFixedRowHeight,
  transitionDeps,
  rowSelector = '[data-unified-row-id]',
}: UseRowHeightTransitionOptions) {
  const pendingSnapshotRef = useRef<RowTransitionSnapshot | null>(null);
  const animTimerRef = useRef<number | null>(null);
  const animatedElsRef = useRef<HTMLElement[]>([]);

  const captureSnapshot = useCallback(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const containerRect = container.getBoundingClientRect();
    const visibleTopEdge = containerRect.top + headerHeight;
    const rowEls = Array.from(container.querySelectorAll<HTMLElement>(rowSelector));

    let anchorRowId: string | null = null;
    let anchorOffsetFromTop = headerHeight;
    let anchorIndex = -1;
    const prevHeights = new Map<string, number>();

    for (let i = 0; i < rowEls.length; i++) {
      const el = rowEls[i];
      const rowId = el.dataset.unifiedRowId;
      if (!rowId) continue;
      const rect = el.getBoundingClientRect();
      if (anchorIndex === -1 && rect.bottom > visibleTopEdge + 2) {
        anchorIndex = i;
        anchorRowId = rowId;
        anchorOffsetFromTop = rect.top - containerRect.top;
      }
      // Measure only from anchor downward within viewport so rows above anchor
      // snap silently under scrollTop compensation without drifting the anchor.
      if (anchorIndex !== -1 && rect.top <= containerRect.bottom + fixedRowHeight) {
        prevHeights.set(rowId, rect.height);
      }
    }

    pendingSnapshotRef.current = {
      anchorRowId,
      anchorIndex,
      anchorOffsetFromTop,
      prevHeights,
    };
  }, [scrollContainerRef, headerHeight, fixedRowHeight, rowSelector]);

  useIsomorphicLayoutEffect(() => {
    const snapshot = pendingSnapshotRef.current;
    if (!snapshot) return;
    pendingSnapshotRef.current = null;

    if (animTimerRef.current !== null) {
      window.clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }

    // Clear any in-flight inline animation styles so DOM reflects clean post-render heights
    if (animatedElsRef.current.length > 0) {
      for (const el of animatedElsRef.current) {
        el.style.transition = '';
        el.style.overflow = '';
        el.style.height = isFixedRowHeight ? `${fixedRowHeight}px` : '';
      }
      animatedElsRef.current = [];
    }

    const container = scrollContainerRef.current;
    if (!container) return;

    const rowEls = Array.from(container.querySelectorAll<HTMLElement>(rowSelector));
    const rowById = new Map<string, HTMLElement>();
    for (const el of rowEls) {
      if (el.dataset.unifiedRowId) rowById.set(el.dataset.unifiedRowId, el);
    }

    // 1. Scroll-anchor compensation: keep anchor row pinned to exact Y pixel
    if (snapshot.anchorRowId) {
      const anchorEl = rowById.get(snapshot.anchorRowId);
      if (anchorEl) {
        const containerRect = container.getBoundingClientRect();
        const newOffsetFromTop = anchorEl.getBoundingClientRect().top - containerRect.top;
        const delta = newOffsetFromTop - snapshot.anchorOffsetFromTop;
        if (Math.abs(delta) > 0.5) {
          container.scrollTop += delta;
        }
      } else if (isFixedRowHeight && snapshot.anchorIndex >= 0) {
        // Fallback when switching directly from Tabla -> Solo Cronograma (left table unmounted):
        // align fixed 50px timeline rows to the exact visual Y of the anchored row.
        const targetScrollTop = Math.max(
          0,
          headerHeight + snapshot.anchorIndex * fixedRowHeight - snapshot.anchorOffsetFromTop
        );
        if (Math.abs(container.scrollTop - targetScrollTop) > 0.5) {
          container.scrollTop = targetScrollTop;
        }
      }
    }

    // Respect prefers-reduced-motion (keep scroll anchor, skip height animation)
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    // 2. Measure target heights and collect visible rows whose height changed
    const animating: { el: HTMLElement; prevHeight: number; nextHeight: number }[] = [];
    for (const [rowId, prevHeight] of snapshot.prevHeights.entries()) {
      const el = rowById.get(rowId);
      if (!el) continue;
      const nextHeight = el.getBoundingClientRect().height;
      if (Math.abs(prevHeight - nextHeight) > 0.75) {
        animating.push({ el, prevHeight, nextHeight });
      }
    }

    if (animating.length === 0) return;

    // 3. Batch-write start heights, force one reflow, transition to target heights
    for (const { el, prevHeight } of animating) {
      el.style.transition = 'none';
      el.style.overflow = 'hidden';
      el.style.height = `${prevHeight}px`;
    }
    void container.offsetHeight;

    for (const { el, nextHeight } of animating) {
      el.style.transition = `height ${ROW_HEIGHT_TRANSITION_MS}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      el.style.height = `${nextHeight}px`;
    }

    animatedElsRef.current = animating.map((a) => a.el);
    animTimerRef.current = window.setTimeout(() => {
      for (const el of animatedElsRef.current) {
        el.style.transition = '';
        el.style.overflow = '';
        el.style.height = isFixedRowHeight ? `${fixedRowHeight}px` : '';
      }
      animatedElsRef.current = [];
      animTimerRef.current = null;
    }, ROW_HEIGHT_TRANSITION_MS + 25);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isFixedRowHeight, fixedRowHeight, ...transitionDeps]);

  useEffect(() => {
    return () => {
      if (animTimerRef.current !== null) {
        window.clearTimeout(animTimerRef.current);
      }
    };
  }, []);

  return { captureSnapshot };
}
