import { test, expect, type Page } from '@playwright/test';

async function createProjectViaWizard(page: Page, projectName: string) {
  await page.getByTestId('header-new-project-wizard-btn').click();
  await expect(page.getByTestId('project-wizard-modal')).toBeVisible();
  await expect(page.getByTestId('wizard-step-1')).toBeVisible();

  await page.getByTestId('wizard-project-name-input').fill(projectName);
  await page.getByTestId('wizard-next-btn').click();
  await expect(page.getByTestId('wizard-step-2')).toBeVisible();

  await page.getByTestId('wizard-next-btn').click();
  await expect(page.getByTestId('wizard-step-3')).toBeVisible();

  await page.getByTestId('wizard-confirm-create-btn').click();
  await expect(page.getByTestId('project-wizard-modal')).toBeHidden();
}

test.describe('Gantt-Planner E2E Smoke Suite', () => {
  test('1. Initial load renders Header, WBS table, and Gantt timeline with no console/page errors', async ({ page }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];

    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });
    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });

    await page.goto('/');

    // Barra superior (Header)
    await expect(page.locator('header')).toBeVisible();
    await expect(page.getByTestId('header-notes-btn')).toBeVisible();
    await expect(page.getByTestId('header-calendar-btn')).toBeVisible();

    // Cronograma: Tabla WBS + Lienzo Gantt
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await expect(page.getByTestId('wbs-table-header')).toBeVisible();
    await expect(page.getByTestId('gantt-timeline-pane')).toBeVisible();
    await expect(page.getByTestId('timeline-calendar-header')).toBeVisible();

    expect(consoleErrors, `Unexpected console errors: ${consoleErrors.join('; ')}`).toEqual([]);
    expect(pageErrors, `Unexpected page errors: ${pageErrors.join('; ')}`).toEqual([]);
  });

  test('2. Create a new project, verify it in the WBS table, reload, and verify localStorage persistence', async ({ page }) => {
    const projectName = 'E2E Smoke Persistence Project';

    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    await createProjectViaWizard(page, projectName);

    const projectInput = page.locator(
      `[data-testid^="project-name-container-"] input[value="${projectName}"]`
    );
    await expect(projectInput).toBeVisible();

    // Verify it is persisted in localStorage before reload
    await expect
      .poll(async () => {
        return page.evaluate((name) => {
          return Object.values(window.localStorage).some((val) => val.includes(name));
        }, projectName);
      })
      .toBe(true);

    // Reload and verify persistence in the WBS table
    await page.reload();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await expect(
      page.locator(`[data-testid^="project-name-container-"] input[value="${projectName}"]`)
    ).toBeVisible();
  });

  test('3. Open RightSidePanel -> Commits, save a commit, activate Baseline, and verify Banner de Línea Base', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    // Create a change so there are pending changes eligible to commit
    await createProjectViaWizard(page, 'E2E Baseline Project');

    // Open Panel lateral derecho (wizard may already open it on project selection) -> Cambios -> Commits
    const rightPanel = page.getByTestId('right-side-panel');
    if (!(await rightPanel.isVisible())) {
      await page.getByTestId('toggle-commits-sidebar-btn').click();
    }
    await expect(rightPanel).toBeVisible();

    const commitsTab = page.getByTestId('sidebar-tab-commits');
    if (!(await commitsTab.isVisible())) {
      await page.getByTestId('sidebar-tab-changes').click();
    }
    await commitsTab.click();
    await expect(page.getByTestId('commit-history-sidebar')).toBeVisible();

    // Save a commit
    const commitMsg = 'E2E Smoke Baseline Commit';
    await page.getByTestId('commit-message-input').fill(commitMsg);
    const createCommitBtn = page.getByTestId('create-commit-btn');
    await expect(createCommitBtn).toBeEnabled();
    await createCommitBtn.click();

    const commitEntry = page.locator('[data-testid^="commit-entry-"]', { hasText: commitMsg }).first();
    await expect(commitEntry).toBeVisible();

    // Activate Línea Base on the saved commit
    const baselineToggleBtn = commitEntry.locator('[data-testid^="commit-baseline-toggle-"]');
    await baselineToggleBtn.click();

    // Verify Banner de Línea Base appears
    await expect(page.getByTestId('active-baseline-banner')).toBeVisible();
    await expect(page.getByTestId('active-baseline-banner')).toContainText(commitMsg);

    // Close sidebar and verify clearing Línea Base dismisses the banner
    await page.getByTestId('close-right-sidebar-btn').click();
    await expect(rightPanel).toBeHidden();
    await page.getByTestId('clear-baseline-btn').click();
    await expect(page.getByTestId('active-baseline-banner')).toBeHidden();
  });

  test('4. Search/filter in SearchFilterBar, verify filtered state, and clear filter', async ({ page }) => {
    const uniqueProjectName = 'E2E Filterable Alpha';
    const otherProjectName = 'E2E Other Beta';

    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    await createProjectViaWizard(page, uniqueProjectName);
    await createProjectViaWizard(page, otherProjectName);

    const alphaRow = page.locator(
      `[data-testid^="project-name-container-"] input[value="${uniqueProjectName}"]`
    );
    const betaRow = page.locator(
      `[data-testid^="project-name-container-"] input[value="${otherProjectName}"]`
    );
    await expect(alphaRow).toBeVisible();
    await expect(betaRow).toBeVisible();

    // Apply search filter
    const searchInput = page.getByTestId('table-search-input');
    await searchInput.fill(uniqueProjectName);

    // Verify filtered state: matching row remains, non-matching row is hidden, status bar shows active filters
    await expect(alphaRow).toBeVisible();
    await expect(betaRow).toBeHidden();
    await expect(page.getByTestId('gantt-status-active-filters')).toBeVisible();

    // Clear filter via status bar "Limpiar" button
    await page.getByTestId('gantt-status-active-filters').getByRole('button', { name: 'Limpiar' }).click();

    // Verify filter cleared and both rows are visible again
    await expect(searchInput).toHaveValue('');
    await expect(page.getByTestId('gantt-status-active-filters')).toBeHidden();
    await expect(alphaRow).toBeVisible();
    await expect(betaRow).toBeVisible();
  });

  test('5. Navigate to Página de Notas, Página de Calendario, and back to Cronograma', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    // Navigate to Página de Notas
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();
    await expect(page.getByTestId('gantt-workspace-root')).toBeHidden();

    // Navigate to Página de Calendario
    await page.getByTestId('header-calendar-btn').click();
    await expect(page.getByTestId('calendar-page')).toBeVisible();
    await expect(page.getByTestId('free-notes-page')).toBeHidden();

    // Navigate back to Cronograma
    await page.getByTestId('calendar-back-to-gantt-btn').click();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await expect(page.getByTestId('calendar-page')).toBeHidden();
  });

  test('6. Preserves vertical & horizontal scroll positions across Planificación <-> Notas switches', async ({ page }) => {
    // Use compact viewport height and add projects so both Planificación and Notas have reliable vertical scroll overflow
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    await createProjectViaWizard(page, 'E2E Scroll Project A');
    await createProjectViaWizard(page, 'E2E Scroll Project B');
    await createProjectViaWizard(page, 'E2E Scroll Project C');
    // Close right side panel if wizard opened it so viewport stays clean
    const closeRightBtn = page.getByTestId('close-right-sidebar-btn');
    if (await closeRightBtn.isVisible()) {
      await closeRightBtn.click();
    }

    const ganttVertical = page.getByTestId('unified-scroll-container');
    const ganttHorizontal = page.getByTestId('gantt-timeline-pane');
    await expect(ganttVertical).toBeVisible();
    await expect(ganttHorizontal).toBeVisible();

    // Wait briefly for initial layout/mount effects to settle
    await page.waitForTimeout(150);

    // Scroll Planificación both vertically and horizontally
    const targetGanttScroll = await page.evaluate(() => {
      const vEl = document.querySelector<HTMLElement>('[data-testid="unified-scroll-container"]');
      const hEl = document.querySelector<HTMLElement>('[data-testid="gantt-timeline-pane"]');
      if (!vEl || !hEl) return { top: 0, left: 0 };
      const maxTop = Math.max(0, vEl.scrollHeight - vEl.clientHeight);
      const maxLeft = Math.max(0, hEl.scrollWidth - hEl.clientWidth);
      const desiredTop = Math.min(260, Math.floor(maxTop * 0.6));
      const desiredLeft = Math.min(480, Math.floor(maxLeft * 0.4));
      vEl.scrollTop = desiredTop;
      hEl.scrollLeft = desiredLeft;
      vEl.dispatchEvent(new Event('scroll'));
      hEl.dispatchEvent(new Event('scroll'));
      return { top: vEl.scrollTop, left: hEl.scrollLeft };
    });

    expect(targetGanttScroll.top).toBeGreaterThan(20);
    expect(targetGanttScroll.left).toBeGreaterThan(20);

    // Switch Planificación -> Notas
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    // Ensure Jerarquía mode is active so notes-hierarchy-scroll-container is mounted
    const hierarchyModeBtn = page.getByTestId('notes-org-mode-hierarchy');
    if (await hierarchyModeBtn.isVisible()) {
      await hierarchyModeBtn.click();
    }

    // Ensure there is an active note with tall content so the editor pane scrolls
    const notesEditorScroll = page.getByTestId('notes-editor-scroll-container');
    const notesHierarchyScroll = page.getByTestId('notes-hierarchy-scroll-container');
    await expect(notesHierarchyScroll).toBeVisible();

    // If editor isn't visible yet (e.g. timeline mode), switch to Note mode
    const noteModeBtn = page.getByTestId('notes-detail-mode-note');
    if (await noteModeBtn.isVisible()) {
      await noteModeBtn.click();
    }
    await expect(notesEditorScroll).toBeVisible();

    // Create a note with long content so editor has vertical overflow
    await page.getByTestId('notes-create-btn').click();
    const proseMirror = page.locator('.ProseMirror').first();
    await expect(proseMirror).toBeVisible();
    await proseMirror.click();
    const longText = Array.from({ length: 45 }, (_, i) => `Linea de prueba de scroll ${i + 1}`).join('\n');
    await page.keyboard.insertText(longText);
    await page.waitForTimeout(150);

    // Scroll both Notes sidebar (hierarchy) and Notes editor pane
    const targetNotesScroll = await page.evaluate(() => {
      const sideEl = document.querySelector<HTMLElement>('[data-testid="notes-hierarchy-scroll-container"]');
      const edEl = document.querySelector<HTMLElement>('[data-testid="notes-editor-scroll-container"]');
      if (!sideEl || !edEl) return { sideTop: 0, edTop: 0 };
      const maxSide = Math.max(0, sideEl.scrollHeight - sideEl.clientHeight);
      const maxEd = Math.max(0, edEl.scrollHeight - edEl.clientHeight);
      const desiredSide = Math.min(180, Math.floor(maxSide * 0.6));
      const desiredEd = Math.min(260, Math.floor(maxEd * 0.6));
      sideEl.scrollTop = desiredSide;
      edEl.scrollTop = desiredEd;
      sideEl.dispatchEvent(new Event('scroll'));
      edEl.dispatchEvent(new Event('scroll'));
      return { sideTop: sideEl.scrollTop, edTop: edEl.scrollTop };
    });

    expect(targetNotesScroll.edTop).toBeGreaterThan(20);

    // Switch Notas -> Planificación and verify Planificación scroll is restored
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await page.waitForTimeout(150);

    const restoredGanttScroll = await page.evaluate(() => {
      const vEl = document.querySelector<HTMLElement>('[data-testid="unified-scroll-container"]');
      const hEl = document.querySelector<HTMLElement>('[data-testid="gantt-timeline-pane"]');
      return {
        top: vEl?.scrollTop ?? -1,
        left: hEl?.scrollLeft ?? -1,
      };
    });

    expect(Math.abs(restoredGanttScroll.top - targetGanttScroll.top)).toBeLessThanOrEqual(4);
    expect(Math.abs(restoredGanttScroll.left - targetGanttScroll.left)).toBeLessThanOrEqual(4);

    // Switch Planificación -> Notas again and verify Notas sidebar & editor scroll are restored
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();
    await page.waitForTimeout(150);

    const restoredNotesScroll = await page.evaluate(() => {
      const sideEl = document.querySelector<HTMLElement>('[data-testid="notes-hierarchy-scroll-container"]');
      const edEl = document.querySelector<HTMLElement>('[data-testid="notes-editor-scroll-container"]');
      return {
        sideTop: sideEl?.scrollTop ?? -1,
        edTop: edEl?.scrollTop ?? -1,
      };
    });

    expect(Math.abs(restoredNotesScroll.edTop - targetNotesScroll.edTop)).toBeLessThanOrEqual(4);
    if (targetNotesScroll.sideTop > 0) {
      expect(Math.abs(restoredNotesScroll.sideTop - targetNotesScroll.sideTop)).toBeLessThanOrEqual(4);
    }
  });

  test('7. Persists hierarchy style (Plan/Compacto), size (S/M/L), and toolbar toggles across Planificación <-> Notas and reload', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    // Change hierarchy style to Compacto and size to L
    await page.getByTestId('gantt-hierarchy-style-compact').click();
    await page.getByTestId('gantt-hierarchy-size-lg').click();

    // Toggle row separators, weekend shading, and critical path
    const separatorsBtn = page.getByTestId('header-toggle-row-separators-btn');
    const weekendBtn = page.getByTestId('header-toggle-weekend-shading-btn');
    const criticalBtn = page.getByTestId('header-toggle-critical-path-btn');

    const initialSepPressed = await separatorsBtn.getAttribute('aria-pressed');
    const initialWeekendPressed = await weekendBtn.getAttribute('aria-pressed');
    const initialCriticalPressed = await criticalBtn.getAttribute('aria-pressed');

    await separatorsBtn.click();
    await weekendBtn.click();
    await criticalBtn.click();

    const toggledSepPressed = await separatorsBtn.getAttribute('aria-pressed');
    const toggledWeekendPressed = await weekendBtn.getAttribute('aria-pressed');
    const toggledCriticalPressed = await criticalBtn.getAttribute('aria-pressed');

    expect(toggledSepPressed).not.toBe(initialSepPressed);
    expect(toggledWeekendPressed).not.toBe(initialWeekendPressed);
    expect(toggledCriticalPressed).not.toBe(initialCriticalPressed);

    // Hide all release milestones ("Ninguno")
    await page.getByTestId('toggle-milestones-menu-btn').click();
    await expect(page.getByTestId('milestones-visibility-menu')).toBeVisible();
    await page.getByTestId('milestones-preset-none').click();

    // Verify hierarchy controls attributes before switching
    const ganttHierarchyControls = page.getByTestId('gantt-hierarchy-display-controls');
    await expect(ganttHierarchyControls).toHaveAttribute('data-hierarchy-style', 'compact');
    await expect(ganttHierarchyControls).toHaveAttribute('data-hierarchy-size', 'lg');

    // Switch to Notas and verify hierarchy style & size are synced
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    // Switch back to Planificación and verify ALL toggles survived
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    await expect(page.getByTestId('gantt-hierarchy-display-controls')).toHaveAttribute('data-hierarchy-style', 'compact');
    await expect(page.getByTestId('gantt-hierarchy-display-controls')).toHaveAttribute('data-hierarchy-size', 'lg');
    await expect(page.getByTestId('header-toggle-row-separators-btn')).toHaveAttribute('aria-pressed', toggledSepPressed!);
    await expect(page.getByTestId('header-toggle-weekend-shading-btn')).toHaveAttribute('aria-pressed', toggledWeekendPressed!);
    await expect(page.getByTestId('header-toggle-critical-path-btn')).toHaveAttribute('aria-pressed', toggledCriticalPressed!);

    // Reload and verify persistence across full page reload
    await page.reload();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await expect(page.getByTestId('gantt-hierarchy-display-controls')).toHaveAttribute('data-hierarchy-style', 'compact');
    await expect(page.getByTestId('gantt-hierarchy-display-controls')).toHaveAttribute('data-hierarchy-size', 'lg');
    await expect(page.getByTestId('header-toggle-row-separators-btn')).toHaveAttribute('aria-pressed', toggledSepPressed!);
    await expect(page.getByTestId('header-toggle-weekend-shading-btn')).toHaveAttribute('aria-pressed', toggledWeekendPressed!);
    await expect(page.getByTestId('header-toggle-critical-path-btn')).toHaveAttribute('aria-pressed', toggledCriticalPressed!);
  });
  test('8. Notas left panel reaches parity with Planificación WBS: toggles, rename, context menu, multi-select, quick-create, status bar', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    const sepBefore = await page.getByTestId('header-toggle-row-separators-btn').getAttribute('aria-pressed');

    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();
    await page.getByTestId('notes-org-mode-hierarchy').click();
    await expect(page.getByTestId('notes-hierarchy-tree')).toBeVisible();

    // Status bar with counts
    const statusBar = page.getByTestId('notes-hierarchy-status-bar');
    await expect(statusBar).toBeVisible();
    await expect(page.getByTestId('notes-status-proyectos')).toBeVisible();

    // Row separators toggle is synced with Planificación
    const sepToggle = page.getByTestId('notes-hierarchy-row-separators-toggle');
    await expect(sepToggle).toHaveAttribute('aria-pressed', sepBefore!);
    await sepToggle.click();
    await expect(sepToggle).toHaveAttribute('aria-pressed', sepBefore === 'true' ? 'false' : 'true');
    await page.getByTestId('notes-hierarchy-multiline-toggle').click();
    await expect(page.getByTestId('notes-hierarchy-multiline-toggle')).toHaveAttribute('aria-pressed', 'true');

    // Inline rename: Escape cancels, Enter saves
    const firstName = page.locator('[data-testid^="notes-hierarchy-name-"]').first();
    await expect(firstName).toBeVisible();
    const nameTestId = (await firstName.getAttribute('data-testid'))!;
    const entityId = nameTestId.replace('notes-hierarchy-name-', '');
    const originalName = (await firstName.textContent())!.trim();
    await firstName.dblclick();
    const input = page.getByTestId(`notes-hierarchy-rename-input-${entityId}`);
    if (await input.count()) {
      await input.fill('Nombre descartado');
      await input.press('Escape');
      await expect(page.getByTestId(nameTestId)).toHaveText(originalName);
      await page.getByTestId(nameTestId).dblclick();
      await page.getByTestId(`notes-hierarchy-rename-input-${entityId}`).fill('Renombrado E2E');
      await page.getByTestId(`notes-hierarchy-rename-input-${entityId}`).press('Enter');
      await expect(page.getByTestId(nameTestId)).toHaveText('Renombrado E2E');
    }

    // Context menu parity
    await page.getByTestId(nameTestId).click({ button: 'right' });
    const menu = page.getByTestId('notes-hierarchy-context-menu');
    await expect(menu).toBeVisible();
    await expect(page.getByTestId('notes-ctx-details')).toBeVisible();
    await expect(page.getByTestId('notes-ctx-focus')).toBeVisible();
    await expect(page.getByTestId('notes-ctx-rename')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();

    // Multi-selection + action bar
    const checkboxes = page.locator('[data-testid^="notes-multi-select-"]');
    await expect(checkboxes.first()).toBeAttached();
    await checkboxes.first().click({ force: true });
    await expect(page.getByTestId('notes-multi-select-bar')).toBeVisible();
    await expect(page.getByTestId('notes-multi-shift-7')).toBeVisible();
    await page.getByTestId('notes-multi-select-clear').click();
    await expect(page.getByTestId('notes-multi-select-bar')).toBeHidden();

    // Quick-create task on first project row
    const addTask = page.locator('[data-testid^="notes-hierarchy-add-task-"]').first();
    await expect(addTask).toBeAttached();
    const tasksBefore = await page.getByTestId('notes-status-tareas').textContent();
    await addTask.click({ force: true });
    await expect(page.getByTestId('notes-status-tareas')).not.toHaveText(tasksBefore!);
  });

  test('9. Option A unified GanttWorkspace in Notas (Jerarquía + Planif.) shares WBS panel, scroll, zoom, and RightSidePanel', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();

    // Switch to Notas
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    // Ensure Jerarquía mode and capture fixed top-strip coordinates BEFORE toggling categories
    await page.getByTestId('notes-org-mode-hierarchy').click();
    const headerBefore = await page.getByTestId('notes-unified-planning-header').boundingBox();
    const orgToggleBefore = await page.getByTestId('notes-org-mode-toggle').boundingBox();
    const catPillsBefore = await page.getByTestId('universal-search-category-pills').boundingBox();
    expect(headerBefore && orgToggleBefore && catPillsBefore).toBeTruthy();

    // Leave ONLY Planif. active
    const notesCat = page.getByTestId('universal-search-cat-notes');
    const calCat = page.getByTestId('universal-search-cat-calendar');
    if ((await notesCat.getAttribute('aria-pressed')) === 'true') await notesCat.click();
    if ((await calCat.getAttribute('aria-pressed')) === 'true') await calCat.click();

    // Unified Option A mode keeps the exact SAME top bar at the exact SAME Y/X coordinates (0px jump!)
    await expect(page.getByTestId('notes-unified-planning-header')).toBeVisible();
    const headerAfter = await page.getByTestId('notes-unified-planning-header').boundingBox();
    const orgToggleAfter = await page.getByTestId('notes-org-mode-toggle').boundingBox();
    const catPillsAfter = await page.getByTestId('universal-search-category-pills').boundingBox();
    expect(headerAfter!.y).toBe(headerBefore!.y);
    expect(headerAfter!.height).toBe(headerBefore!.height);
    expect(orgToggleAfter!.x).toBe(orgToggleBefore!.x);
    expect(orgToggleAfter!.y).toBe(orgToggleBefore!.y);
    expect(catPillsAfter!.x).toBe(catPillsBefore!.x);
    expect(catPillsAfter!.y).toBe(catPillsBefore!.y);

    await expect(page.locator('[data-testid="notes-embedded-gantt-pane"][data-unified-planning="true"]')).toBeVisible();
    await expect(page.getByTestId('gantt-workspace-root')).toBeVisible();
    await expect(page.getByTestId('wbs-table-header')).toBeVisible();

    // Clicking a project row opens RightSidePanel (Inspector) inside Notas
    const projectBadge = page.getByText('P1', { exact: true }).first();
    await expect(projectBadge).toBeVisible();
    await projectBadge.click();
    await expect(page.getByTestId('right-side-panel')).toBeVisible();

    // Switching to Nota mode restores the note editor while keeping the shared top bar FIXED in place
    await page.getByTestId('notes-detail-mode-note').click();
    await expect(page.getByTestId('notes-unified-planning-header')).toBeVisible();
    await expect(page.getByTestId('notes-embedded-gantt-pane')).toBeHidden();
    const headerInNoteMode = await page.getByTestId('notes-unified-planning-header').boundingBox();
    expect(headerInNoteMode!.y).toBe(headerBefore!.y);
    expect(headerInNoteMode!.height).toBe(headerBefore!.height);
  });

  test('10. Notas list indentation: heals legacy list indents, places chevron before bullet without gutter overlap, collapses on first click, and prevents top bar overlap', async ({ page }) => {
    await page.addInitScript(() => {
      const now = new Date(Date.now() + 60_000).toISOString();
      const legacyNotes = [
        {
          id: 'note-legacy-indent',
          title: 'Nota Sangría Test',
          icon: '📝',
          folder: 'General',
          tags: ['mac'],
          pinned: true,
          createdAt: now,
          updatedAt: now,
          contentHtml:
            '<h2>Prioridades</h2><ul><li><p data-indent="2" style="margin-left: 48px">\tRevisar Vacas</p></li><li><h4 data-indent="2" style="margin-left: 48px">Bloqueos</h4><ul><li><p data-indent="2" style="margin-left: 48px">Pipeline XCode27 Arq</p><ul><li><p data-indent="3" style="margin-left: 72px">Afecta Xcode 27</p></li></ul></li></ul></li></ul>',
        },
      ];
      window.localStorage.setItem('ganttflow_free_notes_v1', JSON.stringify(legacyNotes));
    });

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    const editor = page.getByTestId('notion-lite-prosemirror');
    await expect(editor).toContainText('Bloqueos');
    await expect(editor).toContainText('Pipeline XCode27 Arq');

    // 1. Verify top utility bar "+ tag" and "Guardado · X pal." never overlap
    const topBarNoOverlap = await page.evaluate(() => {
      const addTagBtn = Array.from(document.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('+ tag')
      );
      const savedSpan = Array.from(document.querySelectorAll('span')).find((s) =>
        s.textContent?.includes('Guardado ·')
      );
      if (!addTagBtn || !savedSpan) return true;
      const r1 = addTagBtn.getBoundingClientRect();
      const r2 = savedSpan.getBoundingClientRect();
      if (r1.width === 0 || r2.width === 0) return true;
      return r1.right <= r2.left + 1;
    });
    expect(topBarNoOverlap).toBe(true);

    // 2. Hover over Bloqueos collapse chevron and verify strict left-to-right non-overlapping order: [+ ⋮⋮] < [▾] < • < Bloqueos
    const toggleBtn = editor.locator('[data-indent-collapse-toggle]').first();
    await expect(toggleBtn).toBeVisible();
    await toggleBtn.hover();

    const layoutCheck = await page.evaluate(() => {
      const btn = document.querySelector('[data-indent-collapse-toggle]') as HTMLElement;
      const li = btn.closest('li') as HTMLElement;
      const header = li.querySelector(':scope > h4, :scope > p') as HTMLElement;
      const gutter = document.querySelector('[data-block-gutter="true"]') as HTMLElement | null;
      const btnRect = btn.getBoundingClientRect();
      const headerRect = header.getBoundingClientRect();
      const gutterRect = gutter ? gutter.getBoundingClientRect() : null;
      const hitEl = document.elementFromPoint(
        btnRect.left + btnRect.width / 2,
        btnRect.top + btnRect.height / 2
      );
      return {
        btnLeft: btnRect.left,
        btnRight: btnRect.right,
        headerLeft: headerRect.left,
        headerMarginLeft: window.getComputedStyle(header).marginLeft,
        gutterRight: gutterRect ? gutterRect.right : 0,
        hitIsToggle: Boolean(hitEl?.closest('[data-indent-collapse-toggle]')),
      };
    });

    expect(layoutCheck.headerMarginLeft).toBe('0px');
    expect(layoutCheck.btnRight).toBeLessThan(layoutCheck.headerLeft - 14);
    expect(layoutCheck.gutterRight).toBeLessThanOrEqual(layoutCheck.btnLeft);
    expect(layoutCheck.hitIsToggle).toBe(true);

    // 3. First click on chevron collapses nested items immediately; badge click expands immediately
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('data-block-collapsed', 'true');
    const badge = editor.locator('[data-indent-collapse-badge]').first();
    await expect(badge).toBeVisible();
    await expect(editor.locator('p', { hasText: 'Pipeline XCode27 Arq' })).toBeHidden();

    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('data-block-collapsed', 'false');
    await expect(editor.locator('p', { hasText: 'Pipeline XCode27 Arq' })).toBeVisible();

    // 4. Removing bullet via Backspace at start of nested item preserves its indent (depth=2 -> data-indent="2"),
    //    and a second Backspace steps indent down cleanly (2 -> 1)
    const leafP = editor.locator('p', { hasText: 'Afecta Xcode 27' });
    await leafP.click();
    await page.keyboard.press('Home');
    // On macOS, Meta+ArrowLeft moves to line start reliably
    await page.keyboard.press('Meta+ArrowLeft');
    await page.keyboard.press('Backspace');

    const unwrappedLeaf = editor.locator('> p', { hasText: 'Afecta Xcode 27' });
    await expect(unwrappedLeaf).toBeVisible();
    await expect(unwrappedLeaf).toHaveAttribute('data-indent', '2');

    await page.keyboard.press('Backspace');
    await expect(unwrappedLeaf).toHaveAttribute('data-indent', '1');
  });

  test('11. Unified Outliner folding: migrates legacy <details> losslessly, removes >> trigger, and folds via single Outliner chevron', async ({ page }) => {
    await page.addInitScript(() => {
      const now = new Date(Date.now() + 60_000).toISOString();
      const notesWithLegacyDetails = [
        {
          id: 'note-legacy-details',
          title: 'Nota Legacy Toggle',
          icon: '📝',
          folder: 'General',
          tags: [],
          pinned: true,
          createdAt: now,
          updatedAt: now,
          contentHtml:
            '<details><summary>Resumen cerrado</summary><div data-type="detailsContent"><p>Contenido migrado</p></div></details><p>Línea normal</p>',
        },
      ];
      window.localStorage.setItem('ganttflow_free_notes_v1', JSON.stringify(notesWithLegacyDetails));
    });

    await page.goto('/');
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    const editor = page.getByTestId('notion-lite-prosemirror');
    await expect(editor).toContainText('Resumen cerrado');

    // No legacy <details> nodes exist in DOM; migrated block starts collapsed with Outliner badge
    expect(await editor.locator('details, [data-type="details"]').count()).toBe(0);
    const toggleBtn = editor.locator('[data-indent-collapse-toggle]').first();
    await expect(toggleBtn).toHaveAttribute('data-block-collapsed', 'true');
    await expect(editor.locator('p', { hasText: 'Contenido migrado' })).toBeHidden();

    // Clicking Outliner chevron expands the migrated child cleanly
    await toggleBtn.click();
    await expect(toggleBtn).toHaveAttribute('data-block-collapsed', 'false');
    await expect(editor.locator('p', { hasText: 'Contenido migrado' })).toBeVisible();
  });

  test('12. Right-click context menu works in Lista & Jerarquía for Planificación, Notas, and Calendario items', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('header-notes-btn').click();
    await expect(page.getByTestId('free-notes-page')).toBeVisible();

    // 1. Switch to Lista mode and verify right-click on a Planificación item opens hierarchy context menu
    await page.getByTestId('notes-org-mode-list').click();
    await expect(page.getByTestId('universal-search-results-list')).toBeVisible();

    const planCard = page.locator('[data-occurrence-card="true"][data-search-doc-id^="proj:"]').first();
    if (await planCard.count()) {
      await planCard.click({ button: 'right' });
      await expect(page.getByTestId('notes-hierarchy-context-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('notes-hierarchy-context-menu')).toBeHidden();
    }

    // 2. Right-click on a Nota item in Lista mode opens the note row menu
    const noteCard = page.locator('[data-occurrence-card="true"][data-search-doc-id^="note:"]').first();
    await expect(noteCard).toBeVisible();
    await noteCard.click({ button: 'right' });
    await expect(page.getByTestId('notes-sidebar-row-menu')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('notes-sidebar-row-menu')).toBeHidden();

    // 3. Right-click on a Free Note row in Jerarquía mode opens the note row menu
    await page.getByTestId('notes-org-mode-hierarchy').click();
    const freeNoteRow = page.getByTestId('note-list-item-note-welcome-1');
    if (await freeNoteRow.count()) {
      await freeNoteRow.click({ button: 'right' });
      await expect(page.getByTestId('notes-sidebar-row-menu')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('notes-sidebar-row-menu')).toBeHidden();
    }
  });
});
