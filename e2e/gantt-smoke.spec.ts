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
});
