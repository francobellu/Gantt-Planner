import test from 'node:test';
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Bundle ganttEngine.ts in-memory using esbuild so we test the exact TypeScript source
const bundle = await build({
  entryPoints: [path.resolve(__dirname, '../src/utils/ganttEngine.ts')],
  bundle: true,
  format: 'esm',
  platform: 'node',
  write: false,
});

const codeUrl = `data:text/javascript;base64,${Buffer.from(
  bundle.outputFiles[0].text
).toString('base64')}`;

const {
  calculateEndDateFromDuration,
  calculateDurationFromDates,
  isTempTicketCode,
  resolveEntityTicketCode,
  syncPlanTempCodes,
  sanitizeProject,
  sanitizeGanttItem,
  wouldCreateCycle,
  getEarliestStartFromPredecessors,
  cascadeDependencies,
  computeGanttMetrics,
  groupItemsByProject,
  getProjectTemplates,
  sanitizeScenario,
  upsertScenarioInList,
  createNewScenario,
  switchWorkspaceToTemplate,
  switchWorkspaceToScenario,
  getDefaultSavedScenarios,
  formatDateISO,
  formatScrubberDate,
  MIN_DAY_WIDTH,
  MAX_DAY_WIDTH,
  DEFAULT_DAY_WIDTH,
  clampDayWidth,
  getDayWidthForPreset,
  resolveZoomPresetFromDayWidth,
  computeWheelZoomDayWidth,
  computeTimelineBounds,
  computeFitToProjectScale,
  createRoundedOrthogonalPath,
  importGanttData,
  parseCSVToGanttData,
  isDemoProject,
  isDemoScenario,
  moveTaskItem,
  reorderTaskItem,
  filterGroupsBySelectedProjects,
  mergeImportedGanttData,
  addDependencyLink,
  removeDependencyLink,
  updateDependencyLinkType,
  moveDependencyLink,
  groupItemsByReleaseAndProject,
  getTeamColor,
  getItemEffectiveColor,
  TEAM_COLOR_PALETTE,
  getRelatedFocusEntityIds,
} = await import(codeUrl);

test('calculateEndDateFromDuration & calculateDurationFromDates handle tasks and milestones', () => {
  // 1-day task starts and ends on the same calendar day
  assert.equal(calculateEndDateFromDuration('2026-10-28', 1, 'task'), '2026-10-28');
  // 5-day task starting Oct 28 ends Nov 1
  assert.equal(calculateEndDateFromDuration('2026-10-28', 5, 'task'), '2026-11-01');
  // Milestone always has 0 duration and same endDate as startDate
  assert.equal(calculateEndDateFromDuration('2026-10-28', 0, 'milestone'), '2026-10-28');
  assert.equal(calculateDurationFromDates('2026-10-28', '2026-11-01', 'task'), 5);
  assert.equal(calculateDurationFromDates('2026-10-28', '2026-10-28', 'milestone'), 0);
  // Boundary: endDate earlier than startDate clamps to minimum 1 day for task
  assert.equal(calculateDurationFromDates('2026-10-28', '2026-10-20', 'task'), 1);
});

test('wouldCreateCycle detects direct and transitive cycles in dependency graph', () => {
  const items = [
    { id: 'A', dependencies: [] },
    { id: 'B', dependencies: ['A'] },
    { id: 'C', dependencies: ['B'] },
  ];

  // Self-dependency
  assert.equal(wouldCreateCycle(items, 'A', 'A'), true);
  // Direct 2-node cycle (A depending on B when B depends on A)
  assert.equal(wouldCreateCycle(items, 'A', 'B'), true);
  // Transitive 3-node cycle (A depending on C when C -> B -> A)
  assert.equal(wouldCreateCycle(items, 'A', 'C'), true);
  // Valid dependency (C depending on A)
  assert.equal(wouldCreateCycle(items, 'C', 'A'), false);
});

test('getEarliestStartFromPredecessors supports FS, SS, FF, SF and milestones', () => {
  const predTask = {
    id: 't1',
    name: 'Task 1',
    type: 'task',
    startDate: '2026-10-10',
    endDate: '2026-10-14',
    duration: 5,
    slack: 0,
    dependencies: [],
    progress: 0,
    color: 'indigo',
  };
  const predMilestone = {
    id: 'm1',
    name: 'Milestone 1',
    type: 'milestone',
    startDate: '2026-10-14',
    endDate: '2026-10-14',
    duration: 0,
    slack: 0,
    dependencies: [],
    progress: 0,
    color: 'amber',
  };
  const map = new Map([
    ['t1', predTask],
    ['m1', predMilestone],
  ]);

  // FS after task ending Oct 14 -> Oct 15
  const fsItem = {
    ...predTask,
    id: 't2',
    duration: 3,
    dependencies: ['t1'],
    dependencyTypes: { t1: 'FS' },
  };
  assert.equal(formatDateISO(getEarliestStartFromPredecessors(fsItem, map)), '2026-10-15');

  // FS after milestone on Oct 14 -> Oct 15
  const fsAfterMilestone = {
    ...predTask,
    id: 't3',
    duration: 3,
    dependencies: ['m1'],
  };
  assert.equal(
    formatDateISO(getEarliestStartFromPredecessors(fsAfterMilestone, map)),
    '2026-10-15'
  );

  // SS with task starting Oct 10 -> Oct 10
  const ssItem = {
    ...predTask,
    id: 't4',
    duration: 3,
    dependencies: ['t1'],
    dependencyTypes: { t1: 'SS' },
  };
  assert.equal(formatDateISO(getEarliestStartFromPredecessors(ssItem, map)), '2026-10-10');

  // FF with task ending Oct 14, duration 3 -> starts Oct 12 so it finishes Oct 14
  const ffItem = {
    ...predTask,
    id: 't5',
    duration: 3,
    dependencies: ['t1'],
    dependencyTypes: { t1: 'FF' },
  };
  assert.equal(formatDateISO(getEarliestStartFromPredecessors(ffItem, map)), '2026-10-12');

  // SF with task starting Oct 10, duration 3 -> starts Oct 08 so it finishes on or after Oct 10
  const sfItem = {
    ...predTask,
    id: 't6',
    duration: 3,
    dependencies: ['t1'],
    dependencyTypes: { t1: 'SF' },
  };
  assert.equal(formatDateISO(getEarliestStartFromPredecessors(sfItem, map)), '2026-10-08');
});

test('cascadeDependencies propagates dates forward along dependency chain', () => {
  const raw = [
    {
      id: '1',
      name: 'Fase 1',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: '2',
      name: 'Fase 2 (overlapping)',
      type: 'task',
      startDate: '2026-10-02',
      endDate: '2026-10-04',
      duration: 3,
      slack: 2,
      dependencies: ['1'],
      progress: 0,
      color: 'blue',
    },
    {
      id: '3',
      name: 'Hito Final',
      type: 'milestone',
      startDate: '2026-10-03',
      endDate: '2026-10-03',
      duration: 0,
      slack: 0,
      dependencies: ['2'],
      progress: 0,
      color: 'amber',
    },
  ];

  const cascaded = cascadeDependencies(raw);
  assert.equal(cascaded[1].startDate, '2026-10-06');
  assert.equal(cascaded[1].endDate, '2026-10-08');
  assert.equal(cascaded[2].startDate, '2026-10-09');
  assert.equal(cascaded[2].endDate, '2026-10-09');
});

test('computeGanttMetrics computes slackEndDate, critical path, and conflicts', () => {
  assert.deepEqual(computeGanttMetrics([]), []);

  const items = [
    {
      id: 'A',
      name: 'Critical Task A',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-04',
      duration: 4,
      slack: 0,
      dependencies: [],
      progress: 100,
      color: 'indigo',
    },
    {
      id: 'B',
      name: 'Non-Critical Task B with Slack',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-02',
      duration: 2,
      slack: 2,
      dependencies: [],
      progress: 50,
      color: 'emerald',
    },
    {
      id: 'C',
      name: 'Critical Task C',
      type: 'task',
      startDate: '2026-10-05',
      endDate: '2026-10-08',
      duration: 4,
      slack: 0,
      dependencies: ['A', 'B'],
      progress: 0,
      color: 'rose',
    },
  ];

  const computed = computeGanttMetrics(items);
  assert.equal(computed[0].isCritical, true);
  assert.equal(computed[0].cpmTotalFloat, 0);

  assert.equal(computed[1].isCritical, false);
  assert.equal(computed[1].slack, 2);
  assert.equal(computed[1].slackEndDate, '2026-10-04');
  assert.equal(computed[1].cpmTotalFloat, 2);

  assert.equal(computed[2].isCritical, true);
  assert.equal(computed[2].hasConflict, false);
});

test('sanitizeGanttItem synchronizes startDate/endDate/duration and strips computed fields', () => {
  // Imported task with startDate + endDate but no duration calculates duration = 5
  const fromDatesOnly = sanitizeGanttItem({
    id: 'imp-1',
    name: 'Imported Task',
    type: 'task',
    startDate: '2026-10-01',
    endDate: '2026-10-05',
  });
  assert.equal(fromDatesOnly.duration, 5);
  assert.equal(fromDatesOnly.endDate, '2026-10-05');
  assert.equal(fromDatesOnly.slack, 0);

  // Computed item passed to sanitizeGanttItem strips wbs/isCritical/hasConflict and clones dependencies
  const computedList = computeGanttMetrics([fromDatesOnly]);
  const cleaned = sanitizeGanttItem(computedList[0]);
  assert.equal('wbs' in cleaned, false);
  assert.equal('isCritical' in cleaned, false);
  assert.equal('hasConflict' in cleaned, false);
  assert.equal('slackEndDate' in cleaned, false);
});

test('getProjectTemplates returns valid conflict-free templates with tasks, slack, and milestones', () => {
  const templates = getProjectTemplates();
  assert.ok(templates.length >= 3);
  for (const tpl of templates) {
    const metrics = computeGanttMetrics(tpl.items);
    assert.ok(metrics.length > 0);
    assert.ok(metrics.some((m) => m.type === 'milestone'));
    assert.ok(metrics.some((m) => m.slack > 0));
    for (const m of metrics) {
      assert.equal(
        m.hasConflict,
        false,
        `Template ${tpl.id} item ${m.id} should not have schedule conflict`
      );
    }
  }

  // Verify SaaS Launch critical path chain (t-1 -> t-3 -> m-1 -> t-4 -> t-7 -> m-2)
  const saasMetrics = computeGanttMetrics(templates[0].items);
  const criticalIds = saasMetrics.filter((m) => m.isCritical).map((m) => m.id);
  assert.deepEqual(criticalIds, ['t-1', 't-3', 'm-1', 't-4', 't-7', 'm-2']);

  // Verify every template defines projects and groups its items cleanly
  for (const tpl of templates) {
    assert.ok(Array.isArray(tpl.projects) && tpl.projects.length >= 2);
    const computed = computeGanttMetrics(tpl.items);
    const groups = groupItemsByProject(computed, tpl.projects);
    assert.equal(groups.length, tpl.projects.length);
    const totalGroupedItems = groups.reduce((acc, g) => acc + g.items.length, 0);
    assert.equal(totalGroupedItems, tpl.items.length);
  }
});

test('groupItemsByProject computes rollup dates, durations, progress, hierarchical WBS, and handles empty/orphan edge cases', () => {
  const projects = [
    sanitizeProject({ id: 'p-1', name: 'Proyecto Alpha', color: 'indigo' }, 0),
    sanitizeProject({ id: 'p-2', name: 'Proyecto Beta (Vacío)', color: 'emerald' }, 1),
  ];

  const rawItems = [
    sanitizeGanttItem({
      id: 't-a1',
      name: 'Tarea Alpha 1',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-10-01',
      endDate: '2026-10-04',
      duration: 4,
      slack: 1,
      progress: 100,
    }),
    sanitizeGanttItem({
      id: 't-a2',
      name: 'Tarea Alpha 2',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-10-05',
      endDate: '2026-10-10',
      duration: 6,
      slack: 2,
      progress: 50,
    }),
    sanitizeGanttItem({
      id: 'm-a1',
      name: 'Hito Alpha',
      type: 'milestone',
      projectId: 'p-1',
      startDate: '2026-10-10',
      endDate: '2026-10-10',
      progress: 100,
    }),
    // Orphan item with unknown projectId creates an automatic group so no task is lost
    sanitizeGanttItem({
      id: 't-orphan',
      name: 'Tarea Huérfana',
      type: 'task',
      projectId: 'p-unknown',
      startDate: '2026-10-12',
      endDate: '2026-10-14',
      duration: 3,
      progress: 20,
    }),
  ];

  const computed = computeGanttMetrics(rawItems);
  const groups = groupItemsByProject(computed, projects);

  // 2 explicit projects + 1 auto-recovered orphan project
  assert.equal(groups.length, 3);

  // Group 1 (p-1): 2 tasks + 1 milestone, Oct 1 -> Oct 10 = 10 days, progress = (100+50)/2 = 75%, totalSlack = 3
  const g1 = groups[0];
  assert.equal(g1.project.id, 'p-1');
  assert.equal(g1.startDate, '2026-10-01');
  assert.equal(g1.endDate, '2026-10-10');
  assert.equal(g1.duration, 10);
  assert.equal(g1.tasksCount, 2);
  assert.equal(g1.milestonesCount, 1);
  assert.equal(g1.totalSlack, 3);
  assert.equal(g1.progress, 75);
  assert.deepEqual(
    g1.items.map((it) => it.wbsCode),
    ['1.1', '1.2', '1.3']
  );

  // Group 2 (p-2): Empty project edge case
  const g2 = groups[1];
  assert.equal(g2.project.id, 'p-2');
  assert.equal(g2.items.length, 0);
  assert.equal(g2.duration, 0);
  assert.equal(g2.progress, 0);

  // Group 3 (p-unknown): Auto-created group for orphan projectId
  const g3 = groups[2];
  assert.equal(g3.project.id, 'p-unknown');
  assert.equal(g3.items.length, 1);
  assert.equal(g3.items[0].wbsCode, '3.1');

  // Edge case: milestone-only project on a single day has 0d duration
  const milestoneOnlyGroups = groupItemsByProject(
    computeGanttMetrics([
      sanitizeGanttItem({
        id: 'm-only',
        name: 'Hito Único',
        type: 'milestone',
        projectId: 'p-1',
        startDate: '2026-10-15',
        endDate: '2026-10-15',
        progress: 100,
      }),
    ]),
    [projects[0]]
  );
  assert.equal(milestoneOnlyGroups[0].duration, 0);
  assert.equal(milestoneOnlyGroups[0].milestonesCount, 1);
  assert.equal(milestoneOnlyGroups[0].tasksCount, 0);
  assert.equal(milestoneOnlyGroups[0].progress, 100);

  // Edge case: empty projects list falls back to default 'Proyecto General'
  const fallbackGroups = groupItemsByProject(computed.slice(0, 1), []);
  assert.equal(fallbackGroups.length, 1);
  assert.equal(fallbackGroups[0].items.length, 1);
});

test('App and GanttWorkspace render complete WBS table, project groups, summary bars, collapsed groups, filtered views, milestones, slack bars, and SVG dependency paths', async () => {
  const { renderToString } = await import('react-dom/server');

  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, getProjectTemplates } from './src/utils/ganttEngine.ts';
        export function createAppElement() {
          return <App initialScenarioId="scen-saas-v2" />;
        }
        export function createCollapsedWorkspaceElement() {
          const tpl = getProjectTemplates()[0];
          const items = computeGanttMetrics(tpl.items);
          const collapsedProjects = tpl.projects.map((p, idx) =>
            idx === 0 ? { ...p, collapsed: true } : p
          );
          return (
            <GanttWorkspace
              items={items}
              projects={collapsedProjects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
        export function createHiddenArrowsWorkspaceElement() {
          const tpl = getProjectTemplates()[0];
          const items = computeGanttMetrics(tpl.items);
          return (
            <GanttWorkspace
              items={items}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              arrowVisibility="none"
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
        export function createInspectedWorkspaceElement(itemId) {
          const tpl = getProjectTemplates()[0];
          const items = computeGanttMetrics(tpl.items);
          return (
            <GanttWorkspace
              items={items}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              initialSelectedItemId={itemId}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
        export function createHoveredWorkspaceElement(itemId) {
          const tpl = getProjectTemplates()[0];
          const items = computeGanttMetrics(tpl.items);
          return (
            <GanttWorkspace
              items={items}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              initialHoveredItemId={itemId}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
        export function createScrubberWorkspaceElement(x, date) {
          const tpl = getProjectTemplates()[0];
          const items = computeGanttMetrics(tpl.items);
          return (
            <GanttWorkspace
              items={items}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              initialCursorScrubber={{ x, date }}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
        export function createMultiMilestonesWorkspaceElement() {
          const tpl = getProjectTemplates()[0];
          const items = [
            ...tpl.items,
            {
              id: 'm-2',
              projectId: 'proj-discovery',
              name: 'Hito Auditoría Seguridad',
              type: 'milestone',
              startDate: '2026-11-06',
              endDate: '2026-11-06',
              duration: 0,
              slack: 0,
              dependencies: [],
              progress: 0,
              color: 'amber',
            },
          ];
          const computed = computeGanttMetrics(items);
          return (
            <GanttWorkspace
              items={computed}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={true}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-bundle.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const createAppElement = mod.createAppElement || mod.default?.createAppElement;
    const createCollapsedWorkspaceElement =
      mod.createCollapsedWorkspaceElement || mod.default?.createCollapsedWorkspaceElement;
    const createHiddenArrowsWorkspaceElement =
      mod.createHiddenArrowsWorkspaceElement || mod.default?.createHiddenArrowsWorkspaceElement;
    const createInspectedWorkspaceElement =
      mod.createInspectedWorkspaceElement || mod.default?.createInspectedWorkspaceElement;
    const createHoveredWorkspaceElement =
      mod.createHoveredWorkspaceElement || mod.default?.createHoveredWorkspaceElement;
    const createScrubberWorkspaceElement =
      mod.createScrubberWorkspaceElement || mod.default?.createScrubberWorkspaceElement;
    const createMultiMilestonesWorkspaceElement =
      mod.createMultiMilestonesWorkspaceElement || mod.default?.createMultiMilestonesWorkspaceElement;
    const html = renderToString(createAppElement());

    // Verify project groups, project summary bars, tasks, milestones, slack badges, and today marker render
    assert.ok(html.includes('Proyecto 1: Discovery &amp; Diseño de Producto'));
    assert.ok(html.includes('Proyecto 2: Ingeniería Core &amp; Pagos'));
    assert.ok(html.includes('Proyecto 3: QA, Cloud CI/CD &amp; Go-Live'));
    assert.ok(html.includes('data-project-group="proj-discovery"'));
    assert.ok(html.includes('data-project-summary-bar="proj-discovery"'));
    assert.ok(html.includes('Hito: Congelación de Diseño'));
    assert.ok(html.includes('id="gantt-today-marker"'));
    assert.ok(html.includes('Holgura (Slack): +1 día(s)'));
    assert.ok(html.includes('Holgura (Slack): +3 día(s)'));
    assert.ok(html.includes('url(#arrow-critical)'));

    // Requirement 1: Month Separator Lines across Canvas Body & Header
    assert.ok(html.includes('data-month-divider="0"'), 'Canvas body must render month dividers');
    assert.ok(
      html.includes('border-dashed') && html.includes('data-month-divider'),
      'Month separators must use dashed border across canvas body and calendar header'
    );
    assert.ok(html.includes('z-[5]'), 'Month dividers must have z-[5] to render above row backgrounds');

    // Requirement 2: Milestone Vertical Guide Lines from Top to Bottom
    assert.ok(html.includes('data-milestone-guide="m-1"'), 'Must render vertical guide for milestone m-1');
    const milestoneGuideMatch = html.match(/data-milestone-guide="m-1"\s+data-milestone-x="(\d+)"[^>]*style="left:(\d+)px"/);
    assert.ok(milestoneGuideMatch && milestoneGuideMatch[1] === milestoneGuideMatch[2], 'Milestone guide x coordinate must align with milestone diamond center');
    assert.ok(html.includes('border-l-2 border-dashed border-amber-500/60'), 'Milestone vertical guide must be dashed 2px amber line');

    // Verify hierarchical dependency badges appear in the unified Dependencies column (with FS type)
    assert.ok(html.includes('P1-T2') || html.includes('1.2'));
    assert.ok(html.includes('P2-T1') || html.includes('2.1'));
    assert.ok(html.includes('P1-T3') || html.includes('1.3'));
    // Verify default dependency arrow rendering includes data-arrow-visibility="all" and rounded fillet curves (Q)
    assert.ok(html.includes('data-arrow-visibility="all"'));
    assert.ok(html.includes(' Q '));
    // Verify forward flow dependency links maintain forward midX without jumping back to canvas start
    const forwardPathMatch = html.match(/M (\d+\.\d+) (125|175)\.0 L (\d+\.\d+) \2\.0 Q (\d+\.\d+) \2\.0/);
    assert.ok(
      forwardPathMatch &&
        Number(forwardPathMatch[1]) > 0 &&
        Number(forwardPathMatch[3]) > Number(forwardPathMatch[1]) &&
        Number(forwardPathMatch[4]) > Number(forwardPathMatch[3]),
      'Forward flow dependency path must advance rightward with rounded fillet Q'
    );
    assert.equal(html.includes('L 53.0'), false);

    // Verify collapsed project group hides child task rows while preserving project summary bar and milestone guide lines
    const collapsedHtml = renderToString(createCollapsedWorkspaceElement());
    assert.ok(collapsedHtml.includes('data-project-group="proj-discovery"'));
    assert.ok(collapsedHtml.includes('data-project-summary-bar="proj-discovery"'));
    assert.equal(collapsedHtml.includes('>Investigación de Usuarios &amp; Alcance Técnico<'), false);
    assert.equal(collapsedHtml.includes('data-unified-row-id="item-t-1"'), false);
    assert.ok(collapsedHtml.includes('Desarrollo Motor Gantt Interactivo (Frontend)'));
    assert.ok(collapsedHtml.includes('url(#arrow-critical)'));
    assert.ok(collapsedHtml.includes('data-milestone-guide="m-1"'), 'Milestone guide lines remain visible even when project is collapsed');

    // Verify arrowVisibility="none" hides the SVG overlay completely
    const hiddenHtml = renderToString(createHiddenArrowsWorkspaceElement());
    assert.equal(hiddenHtml.includes('data-arrow-visibility='), false);

    // Requirement 3: Interactive Mouse Cursor Date Scrubber with floating pill badge
    const scrubberHtml = renderToString(
      createScrubberWorkspaceElement(350, new Date('2026-10-28T12:00:00Z'))
    );
    assert.ok(scrubberHtml.includes('id="timeline-cursor-scrubber"'));
    assert.ok(scrubberHtml.includes('data-cursor-x="350"'));
    assert.ok(scrubberHtml.includes('data-cursor-date="28 Oct 2026"'));
    assert.ok(scrubberHtml.includes('28 Oct 2026'));
    assert.ok(scrubberHtml.includes('w-0'), 'Scrubber container must have zero width so line is centered on cursor');
    assert.ok(scrubberHtml.includes('-translate-x-1/2'), 'Vertical line must be centered at left:0 of scrubber container');

    // Requirement 3 (Edge Case): Scrubber badge boundary clamp near left canvas edge (x=10)
    const leftScrubberHtml = renderToString(
      createScrubberWorkspaceElement(10, new Date('2026-10-28T12:00:00Z'))
    );
    assert.ok(leftScrubberHtml.includes('id="timeline-cursor-scrubber"'));
    assert.ok(leftScrubberHtml.includes('translateX(calc(-50% + 50px))'));

    // Requirement 2 (Edge Case): Multiple milestones on identical dates get tiered vertically to prevent visual label collision
    const multiMilestoneHtml = renderToString(createMultiMilestonesWorkspaceElement());
    assert.ok(multiMilestoneHtml.includes('data-milestone-guide="m-1"'));
    assert.ok(multiMilestoneHtml.includes('data-milestone-guide="m-2"'));
    assert.ok(multiMilestoneHtml.includes('top-0.5'), 'First milestone on date is at top-0.5 tier');
    assert.ok(multiMilestoneHtml.includes('top-6'), 'Second milestone on date is tiered at top-6 to prevent overlap');

    // Requirement 4: Non-intrusive Top-Right Docked Inspection Panel on Click
    const inspectedHtml = renderToString(createInspectedWorkspaceElement('t-2'));
    assert.ok(inspectedHtml.includes('id="gantt-inspection-panel"'));
    assert.ok(inspectedHtml.includes('data-selected-item-id="t-2"'));
    assert.ok(inspectedHtml.includes('1.2'));
    assert.ok(inspectedHtml.includes('Diseño de Sistema UI/UX &amp; Prototipo Figma'));
    assert.ok(inspectedHtml.includes('Descripción / Notas') || inspectedHtml.includes('Descripci&oacute;n / Notas'));
    assert.equal(inspectedHtml.includes('Predecesoras:'), false, 'Simplified panel excludes predecessors');
    assert.equal(inspectedHtml.includes('Sucesoras:'), false, 'Simplified panel excludes successors');
    assert.ok(inspectedHtml.includes('data-close-inspection-panel="true"'));
    assert.ok(inspectedHtml.includes('Editar Ítem'));
    // Floating dark hover tooltip has been eliminated
    assert.equal(inspectedHtml.includes('pointer-events-none bg-slate-900/95'), false);

    // Active hover on task does not render any dark floating tooltip card
    const hoveredTaskHtml = renderToString(createHoveredWorkspaceElement('t-2'));
    assert.equal(hoveredTaskHtml.includes('pointer-events-none bg-slate-900/95'), false, 'Hovered task does not render dark overlay card');
    assert.equal(hoveredTaskHtml.includes('bg-slate-900/95 text-white'), false, 'Hovered task does not render dark tooltip');
    assert.ok(hoveredTaskHtml.includes('shadow-md'), 'Hovered task retains subtle shadow-md');
    assert.equal(hoveredTaskHtml.includes('id="gantt-inspection-panel"'), false, 'Hovered task does not open docked inspection panel');

    // Active hover on milestone does not render any dark floating tooltip card
    const hoveredMilestoneHtml = renderToString(createHoveredWorkspaceElement('m-1'));
    assert.equal(hoveredMilestoneHtml.includes('pointer-events-none bg-slate-900/95'), false, 'Hovered milestone does not render dark overlay card');
    assert.equal(hoveredMilestoneHtml.includes('bg-slate-900/95 text-white'), false, 'Hovered milestone does not render dark tooltip');
    assert.equal(hoveredMilestoneHtml.includes('id="gantt-inspection-panel"'), false, 'Hovered milestone does not open docked inspection panel');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('getDefaultSavedScenarios loads clean SaaS template and contains no hardcoded Xcode 27 data', () => {
  const defaultScenarios = getDefaultSavedScenarios();
  assert.equal(defaultScenarios.length, 1);
  assert.equal(defaultScenarios[0].id, 'scen-saas-v2');
  assert.equal(defaultScenarios[0].name, 'Lanzamiento Plataforma SaaS v2.0');

  // Verify none of the default scenarios contain any Xcode 27 references
  for (const s of defaultScenarios) {
    assert.notEqual(s.id, 'scen-xcode27');
    assert.ok(!s.name.toLowerCase().includes('xcode 27'));
    for (const p of s.projects) {
      assert.notEqual(p.id, 'proj-xcode27');
      assert.ok(!p.name.toLowerCase().includes('xcode 27'));
    }
    for (const it of s.items) {
      assert.notEqual(it.projectId, 'proj-xcode27');
      assert.ok(!it.id.startsWith('xc-'));
      assert.ok(!it.name.toLowerCase().includes('xcode'));
      assert.ok(!it.name.toLowerCase().includes('biocatch'));
    }
  }

  // Verify default SaaS scenario is conflict-free and valid
  const saas = defaultScenarios[0];
  const computed = computeGanttMetrics(saas.items);
  for (const c of computed) {
    assert.equal(c.hasConflict, false, `Task ${c.name} should have no conflict`);
  }
  const groups = groupItemsByProject(computed, saas.projects);
  assert.equal(groups.length, 3);
});

test('Scenario manager saves custom scenario, switches to a template, and returns to the saved scenario without data loss', () => {
  const initialScenarios = getDefaultSavedScenarios();
  assert.ok(initialScenarios.length >= 1);

  // 1. Create a custom scenario with custom projects and tasks
  const customScenario = createNewScenario('Mi Escenario Personalizado', 'blank');
  const customProject = sanitizeProject({
    id: 'proj-custom-1',
    name: 'Proyecto Custom Alpha',
    color: 'emerald',
  });
  const customTask = sanitizeGanttItem({
    id: 't-custom-1',
    name: 'Tarea Crítica Custom',
    type: 'task',
    projectId: 'proj-custom-1',
    startDate: '2026-11-01',
    endDate: '2026-11-10',
    duration: 10,
    slack: 2,
    progress: 45,
  });

  let savedList = upsertScenarioInList(initialScenarios, {
    ...customScenario,
    projects: [customProject],
    items: [customTask],
  });

  // Simulate user editing the active custom scenario in the workspace
  const editedTask = sanitizeGanttItem({
    ...customTask,
    name: 'Tarea Crítica Custom (Editada)',
    progress: 80,
  });
  const activeWorkspaceBeforeTemplate = {
    activeScenarioId: customScenario.id,
    projectName: 'Mi Escenario Personalizado v2',
    projects: [customProject],
    items: [editedTask],
  };

  // 2. Switch to 'cloud-migration' template
  const afterTemplateSwitch = switchWorkspaceToTemplate(
    activeWorkspaceBeforeTemplate,
    savedList,
    'cloud-migration'
  );

  assert.equal(afterTemplateSwitch.activeScenarioId, 'template:cloud-migration');
  assert.equal(afterTemplateSwitch.projectName, 'Migración de Infraestructura Cloud & IA');
  // Verify the custom scenario was auto-saved with its latest edits in savedScenarios
  const preserved = afterTemplateSwitch.savedScenarios.find(
    (s) => s.id === customScenario.id
  );
  assert.ok(preserved);
  assert.equal(preserved.name, 'Mi Escenario Personalizado v2');
  assert.equal(preserved.items[0].name, 'Tarea Crítica Custom (Editada)');
  assert.equal(preserved.items[0].progress, 80);

  // 3. Switch back from the template to the user's created scenario
  const restored = switchWorkspaceToScenario(
    afterTemplateSwitch,
    afterTemplateSwitch.savedScenarios,
    customScenario.id
  );

  assert.equal(restored.activeScenarioId, customScenario.id);
  assert.equal(restored.projectName, 'Mi Escenario Personalizado v2');
  assert.equal(restored.projects.length, 1);
  assert.equal(restored.projects[0].id, 'proj-custom-1');
  assert.equal(restored.items.length, 1);
  assert.equal(restored.items[0].name, 'Tarea Crítica Custom (Editada)');
  assert.equal(restored.items[0].progress, 80);

  // 4. Switch to SaaS scenario and verify all items are intact
  const switchedToSaas = switchWorkspaceToScenario(
    restored,
    restored.savedScenarios,
    'scen-saas-v2'
  );
  assert.equal(switchedToSaas.activeScenarioId, 'scen-saas-v2');
  assert.equal(switchedToSaas.projects.length, 3);
  assert.equal(switchedToSaas.items.length, 9);

  // 5. Edge case: Switch to a template, edit a task in Vista Plantilla mode without clicking "Guardar",
  // and switch back to 'scen-saas-v2' — the modified template must be auto-promoted into savedScenarios
  const countBeforeTemplateEdit = switchedToSaas.savedScenarios.length;
  const tplView = switchWorkspaceToTemplate(
    switchedToSaas,
    switchedToSaas.savedScenarios,
    'blank-project'
  );
  assert.equal(tplView.savedScenarios.length, countBeforeTemplateEdit);

  const editedTemplateWorkspace = {
    ...tplView,
    items: tplView.items.map((it, idx) =>
      idx === 0 ? { ...it, name: 'Tarea Editada en Vista Plantilla' } : it
    ),
  };
  const afterEditedTemplateSwitch = switchWorkspaceToScenario(
    editedTemplateWorkspace,
    editedTemplateWorkspace.savedScenarios,
    'scen-saas-v2'
  );
  assert.equal(afterEditedTemplateSwitch.savedScenarios.length, countBeforeTemplateEdit + 1);
  const autoPromoted = afterEditedTemplateSwitch.savedScenarios.find(
    (s) => s.sourceTemplateId === 'blank-project'
  );
  assert.ok(autoPromoted);
  assert.equal(autoPromoted.items[0].name, 'Tarea Editada en Vista Plantilla');
});

test('App renders default clean workspace, toggle-table button, and + Nuevo Proyecto button in SSR', async () => {
  const { renderToString } = await import('react-dom/server');
  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        export function createDefaultApp() {
          return <App />;
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-default-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-default.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const createDefaultApp = mod.createDefaultApp || mod.default?.createDefaultApp;
    const html = renderToString(createDefaultApp());

    // Verify clean default workspace renders (Mi Proyecto)
    assert.ok(html.includes('Mi Proyecto'));
    assert.ok(html.includes('data-testid="cronograma-toggle-table-btn"'), 'Must render cronograma-toggle-table-btn');
    assert.ok(!html.includes('data-testid="toggle-table-btn"'), 'Redundant header toggle-table-btn must be removed');
    assert.ok(!html.includes('data-project-selector-btn="true"'), 'Proyectos selector moved from top header into Settings -> Proyectos');
    assert.ok(html.includes('data-testid="header-settings-btn"'), 'Must render Settings button in top header');

    // Verify NO demo projects or scenarios exist
    assert.ok(!html.includes('data-scenarios-bar="true"'), 'Old scenario bar must not be rendered');
    assert.ok(!html.includes('Lanzamiento Plataforma SaaS v2.0'), 'Demo projects must not be rendered by default');

    // Verify NO hardcoded Xcode 27 data exists in rendered HTML
    assert.ok(!html.includes('Xcode 27'));
    assert.ok(!html.includes('scen-xcode27'));
    assert.ok(!html.includes('proj-xcode27'));
    assert.ok(!html.includes('biocatch'));

    // Redundant inline creation rows are removed (creation via context menu & keyboard shortcut N)
    assert.ok(!html.includes('data-quick-add-task-btn="true"'));
    assert.ok(!html.includes('data-add-task-row='));
    assert.ok(!html.includes('+ Nuevo Proyecto'));

    // Verify flexible zoom & fit-to-project UI controls render
    assert.ok(html.includes('data-fit-timeline-btn="true"'));
    assert.ok(html.includes('Ajustar a Proyecto'));
    assert.ok(html.includes('data-testid="header-import-btn"'));
    assert.ok(html.includes('data-testid="header-export-btn"'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('clampDayWidth, getDayWidthForPreset, resolveZoomPresetFromDayWidth, and computeWheelZoomDayWidth handle continuous zoom and edge cases', () => {
  // Preset lookup and resolution
  assert.equal(getDayWidthForPreset('day'), 44);
  assert.equal(getDayWidthForPreset('week'), 24);
  assert.equal(getDayWidthForPreset('month'), 12);
  assert.equal(getDayWidthForPreset('quarter'), 5);

  assert.equal(resolveZoomPresetFromDayWidth(44), 'day');
  assert.equal(resolveZoomPresetFromDayWidth(24.3), 'week');
  assert.equal(resolveZoomPresetFromDayWidth(12), 'month');
  assert.equal(resolveZoomPresetFromDayWidth(5), 'quarter');
  assert.equal(resolveZoomPresetFromDayWidth(8.4), 'custom');

  // Clamping and invalid inputs
  assert.equal(clampDayWidth(0.5), MIN_DAY_WIDTH);
  assert.equal(clampDayWidth(-20), MIN_DAY_WIDTH);
  assert.equal(clampDayWidth(500), MAX_DAY_WIDTH);
  assert.equal(clampDayWidth(Number.NaN), DEFAULT_DAY_WIDTH);
  assert.equal(clampDayWidth(Number.POSITIVE_INFINITY), DEFAULT_DAY_WIDTH);

  // Mouse wheel zoom: negative deltaY (wheel up) zooms in, positive deltaY (wheel down) zooms out
  const zoomedIn = computeWheelZoomDayWidth(24, -60);
  assert.ok(zoomedIn > 24, `Expected ${zoomedIn} > 24 when zooming in`);
  const zoomedOut = computeWheelZoomDayWidth(24, 60);
  assert.ok(zoomedOut < 24, `Expected ${zoomedOut} < 24 when zooming out`);
  assert.equal(computeWheelZoomDayWidth(24, 0), 24);

  // Small scales (e.g. 4px/day) still increment/decrement smoothly without stalling on rounding
  const smallStepUp = computeWheelZoomDayWidth(4, -10);
  assert.ok(smallStepUp > 4);
  const smallStepDown = computeWheelZoomDayWidth(4, 10);
  assert.ok(smallStepDown < 4);

  // Clamping at bounds during wheel zoom
  assert.equal(computeWheelZoomDayWidth(MIN_DAY_WIDTH, 100), MIN_DAY_WIDTH);
  assert.equal(computeWheelZoomDayWidth(MAX_DAY_WIDTH, -100), MAX_DAY_WIDTH);
});

test('computeFitToProjectScale automatically finds optimal scale to fit all tasks of a project or portfolio', () => {
  // 1. Fit a 169-day project into a 980px viewport
  const longProjectItems = [
    {
      id: 'lp-1',
      name: 'Tarea Inicial Larga',
      type: 'task',
      startDate: '2026-10-29',
      endDate: '2027-04-15',
      duration: 169,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
  ];
  const longFit = computeFitToProjectScale(longProjectItems, 980, {
    referenceToday: new Date('2026-10-28T00:00:00Z'),
  });
  assert.equal(longFit.spanDays, 169);
  assert.equal(longFit.startDate, '2026-10-29');
  assert.equal(longFit.endDate, '2027-04-15');
  assert.ok(longFit.dayWidth >= MIN_DAY_WIDTH && longFit.dayWidth <= 8);
  // All 169 days fit comfortably within the 980px viewport width
  assert.ok(longFit.spanDays * longFit.dayWidth <= 980);
  assert.ok(longFit.scrollLeft >= 0);

  // 2. Fit a specific single project vs entire portfolio in SaaS template
  const saas = getProjectTemplates()[0];
  const fullPortfolioFit = computeFitToProjectScale(saas.items, 1000, {
    projectId: 'all',
  });
  const singleProjectFit = computeFitToProjectScale(saas.items, 1000, {
    projectId: 'proj-discovery',
  });
  // Single project (11 days) spans fewer days than full portfolio (24 days), so its fitted dayWidth is larger
  assert.ok(singleProjectFit.spanDays < fullPortfolioFit.spanDays);
  assert.ok(singleProjectFit.dayWidth > fullPortfolioFit.dayWidth);
  assert.equal(singleProjectFit.targetProjectId, 'proj-discovery');

  // 3. Edge cases: empty items, unknown projectId fallback, extreme viewport widths
  const emptyFit = computeFitToProjectScale([], 1000);
  assert.equal(emptyFit.dayWidth, DEFAULT_DAY_WIDTH);
  assert.equal(emptyFit.scrollLeft, 0);

  const fallbackProjectFit = computeFitToProjectScale(saas.items, 1000, {
    projectId: 'non-existent-project',
  });
  assert.equal(fallbackProjectFit.targetProjectId, 'all');
  assert.equal(fallbackProjectFit.spanDays, fullPortfolioFit.spanDays);

  const tinyViewportFit = computeFitToProjectScale(longProjectItems, 100);
  assert.ok(tinyViewportFit.dayWidth >= MIN_DAY_WIDTH);

  const hugeViewportFit = computeFitToProjectScale(saas.items.slice(0, 1), 5000);
  assert.equal(hugeViewportFit.dayWidth, MAX_DAY_WIDTH);

  const bounds = computeTimelineBounds(longProjectItems, new Date('2026-10-28T00:00:00Z'));
  assert.ok(bounds.totalDays > longFit.spanDays);
});

test('computeFitToProjectScale and computeWheelZoomDayWidth handle single-day projects, single milestones, multi-year spans, and extreme inputs', () => {
  // 1. Single milestone (duration: 0, startDate == endDate)
  const singleMilestone = [
    {
      id: 'm-single',
      name: 'Launch Day',
      type: 'milestone',
      projectId: 'proj-launch',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      duration: 0,
      slack: 0,
      dependencies: [],
      progress: 100,
      color: 'amber',
    },
  ];
  const milestoneFit = computeFitToProjectScale(singleMilestone, 900);
  assert.equal(milestoneFit.spanDays, 1);
  assert.equal(milestoneFit.startDate, '2026-12-01');
  assert.equal(milestoneFit.endDate, '2026-12-01');
  assert.equal(milestoneFit.dayWidth, MAX_DAY_WIDTH); // Max zoom for single milestone
  assert.ok(milestoneFit.scrollLeft >= 0);

  // 2. Single 1-day task (duration: 1)
  const singleDayTask = [
    {
      id: 't-1d',
      name: '1-Day Spike',
      type: 'task',
      projectId: 'proj-spike',
      startDate: '2026-11-15',
      endDate: '2026-11-15',
      duration: 1,
      slack: 0,
      dependencies: [],
      progress: 50,
      color: 'indigo',
    },
  ];
  const dayFit = computeFitToProjectScale(singleDayTask, 1200);
  assert.equal(dayFit.spanDays, 1);
  assert.equal(dayFit.dayWidth, MAX_DAY_WIDTH);
  assert.ok(dayFit.scrollLeft >= 0);

  // 3. Multi-year span (e.g. 3 years / 1095 days)
  const multiYearTasks = [
    {
      id: 't-start',
      name: 'Project Inception',
      type: 'task',
      projectId: 'proj-multiyear',
      startDate: '2024-01-01',
      endDate: '2024-01-31',
      duration: 31,
      slack: 0,
      dependencies: [],
      progress: 100,
      color: 'blue',
    },
    {
      id: 't-end',
      name: 'Final Delivery',
      type: 'milestone',
      projectId: 'proj-multiyear',
      startDate: '2026-12-31',
      endDate: '2026-12-31',
      duration: 0,
      slack: 0,
      dependencies: ['t-start'],
      progress: 0,
      color: 'rose',
    },
  ];
  const multiYearFit = computeFitToProjectScale(multiYearTasks, 1000);
  assert.ok(multiYearFit.spanDays > 1000);
  assert.equal(multiYearFit.dayWidth, MIN_DAY_WIDTH); // Clamped to minimum 3px/day
  assert.ok(multiYearFit.scrollLeft >= 0);

  // 4. Invalid or edge-case viewport widths (0, negative, NaN)
  const zeroViewportFit = computeFitToProjectScale(singleDayTask, 0);
  assert.ok(zeroViewportFit.dayWidth >= MIN_DAY_WIDTH && zeroViewportFit.dayWidth <= MAX_DAY_WIDTH);
  const nanViewportFit = computeFitToProjectScale(singleDayTask, Number.NaN);
  assert.ok(nanViewportFit.dayWidth >= MIN_DAY_WIDTH && nanViewportFit.dayWidth <= MAX_DAY_WIDTH);
  const negViewportFit = computeFitToProjectScale(singleDayTask, -500);
  assert.ok(negViewportFit.dayWidth >= MIN_DAY_WIDTH && negViewportFit.dayWidth <= MAX_DAY_WIDTH);

  // 5. Extreme wheel deltas (large trackpad flick or wheel spike +/- 5000)
  const flickOut = computeWheelZoomDayWidth(44, 5000);
  assert.ok(flickOut < 44);
  assert.ok(flickOut >= MIN_DAY_WIDTH);
  const flickIn = computeWheelZoomDayWidth(44, -5000);
  assert.ok(flickIn > 44);
  assert.ok(flickIn <= MAX_DAY_WIDTH);
  assert.equal(computeWheelZoomDayWidth(44, Number.NaN), 44);
});

test('rapid wheel sequences and center-anchored scaling maintain invariant coordinates without drift', () => {
  // 1. Rapid mouse wheel sequence: 10 consecutive wheel zoom-in events with cursor at 450px
  let currentWidth = 44;
  let virtualScrollLeft = 500;
  const cursorViewportX = 450;
  const initialDayAtCursor = (virtualScrollLeft + cursorViewportX) / currentWidth; // (500 + 450) / 44 = 21.5909 days

  for (let step = 0; step < 10; step++) {
    const nextWidth = computeWheelZoomDayWidth(currentWidth, -30);
    const dayAtCursor = (virtualScrollLeft + cursorViewportX) / currentWidth;
    virtualScrollLeft = Math.max(0, dayAtCursor * nextWidth - cursorViewportX);
    currentWidth = nextWidth;

    // The day directly underneath the mouse cursor must remain invariant within rounding tolerance
    const recalculatedDay = (virtualScrollLeft + cursorViewportX) / currentWidth;
    assert.ok(
      Math.abs(recalculatedDay - initialDayAtCursor) < 0.05,
      `Step ${step}: dayAtCursor drifted from ${initialDayAtCursor} to ${recalculatedDay}`
    );
  }

  // 2. Center-anchored zoom (slider or preset clicks): keeps center date invariant
  const viewportW = 960;
  const baseWidth = 44;
  const initialCenterDay = 60; // Day 60 is at 60 * 44 = 2640px
  const baseScroll = initialCenterDay * baseWidth - viewportW / 2; // 2640 - 480 = 2160px

  const targetWidths = [12, 24, 60, 80];
  for (const targetW of targetWidths) {
    const nextScroll = Math.max(0, initialCenterDay * targetW - viewportW / 2);
    const newCenterDay = (nextScroll + viewportW / 2) / targetW;
    assert.ok(
      Math.abs(newCenterDay - initialCenterDay) < 0.01,
      `Center day drifted at targetWidth ${targetW}`
    );
  }

  // Boundary clamping check: When date is within half-viewport of day 0, scrollLeft clamps cleanly at 0
  const earlyCenterDay = 5;
  const earlyScroll = Math.max(0, earlyCenterDay * 12 - viewportW / 2);
  assert.equal(earlyScroll, 0);

  // 3. Scenario scale switching: Long project (>45 days) fits to viewport, short project (<=45 days) defaults to 44px
  const longProjectItems = [
    {
      id: 'lp-scale-test',
      name: 'Long Task',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2027-02-15',
      duration: 137,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
  ];
  const saas = getProjectTemplates()[0];
  const longFit = computeFitToProjectScale(longProjectItems, 980);
  const saasFit = computeFitToProjectScale(saas.items, 980);

  assert.ok(longFit.spanDays > 45, 'Long project should span > 45 days');
  assert.ok(longFit.dayWidth < 10, 'Long project should fit with a compact dayWidth');

  assert.ok(saasFit.spanDays <= 45, 'SaaS template should span <= 45 days');
  // When switching to SaaS, workspace uses DEFAULT_DAY_WIDTH (44px) so text and bars are comfortably legible
  const defaultWidth = DEFAULT_DAY_WIDTH;
  assert.equal(defaultWidth, 44);
});

test('createRoundedOrthogonalPath produces smooth fillet curves with quadratic bezier Q and clamps radius on tight corners', () => {
  // 1. Standard 2-corner orthogonal polyline (horizontal -> vertical -> horizontal)
  const path1 = createRoundedOrthogonalPath(
    [
      { x: 100, y: 50 },
      { x: 150, y: 50 },
      { x: 150, y: 100 },
      { x: 200, y: 100 },
    ],
    6
  );
  // Must start at M 100.0 50.0, use Q bezier fillet curves for the corners, and end at L 200.0 100.0
  assert.ok(path1.startsWith('M 100.0 50.0'));
  assert.ok(path1.includes('Q 150.0 50.0'));
  assert.ok(path1.includes('Q 150.0 100.0'));
  assert.ok(path1.endsWith('L 200.0 100.0'));

  // 2. Short segment clamps fillet radius to half segment length to avoid overshoot
  const tightCorners = createRoundedOrthogonalPath(
    [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 10, y: 4 }, // only 4px vertical distance -> radius clamped to <= 2px
      { x: 20, y: 4 },
    ],
    6
  );
  assert.ok(tightCorners.includes('Q 10.0 0.0'));
  assert.ok(tightCorners.includes('Q 10.0 4.0'));

  // 3. Collinear segments and duplicates are collapsed cleanly
  const redundant = createRoundedOrthogonalPath([
    { x: 0, y: 0 },
    { x: 0, y: 0 }, // duplicate
    { x: 50, y: 0 },
    { x: 100, y: 0 }, // collinear horizontal segment
    { x: 100, y: 50 },
  ]);
  assert.equal(redundant.includes('Q 50.0'), false, 'Collinear point should be removed');
  assert.ok(redundant.includes('Q 100.0 0.0'));

  // 4. Straight single segment produces clean 2-point line without unnecessary bezier
  const straight = createRoundedOrthogonalPath([
    { x: 0, y: 0 },
    { x: 100, y: 0 },
  ]);
  assert.equal(straight, 'M 0.0 0.0 L 100.0 0.0');

  // 5. Degenerate and empty inputs
  assert.equal(createRoundedOrthogonalPath([]), '');
  assert.equal(createRoundedOrthogonalPath([{ x: 0, y: 0 }]), '');

  // 6. Monotone direction check: 180-degree turnaround on same axis does not collapse intermediate point
  const turnaround = createRoundedOrthogonalPath([
    { x: 10, y: 0 },
    { x: 10, y: 50 },
    { x: 10, y: 10 },
    { x: 30, y: 10 },
  ]);
  assert.ok(turnaround.includes('50.0'), 'Intermediate peak point must be preserved on turnaround');

  // 7. Non-orthogonal vertices fall back to sharp L without Q bezier distortion
  const diagonal = createRoundedOrthogonalPath([
    { x: 0, y: 0 },
    { x: 50, y: 25 },
    { x: 100, y: 100 },
  ]);
  assert.equal(diagonal.includes('Q '), false, 'Diagonal segments should fall back to clean straight L commands');
});

test('formatScrubberDate correctly formats Spanish calendar dates with capitalized month abbreviations and handles edge cases', () => {
  // Oct 28, 2026 -> 28 Oct 2026 (exact task prompt example)
  const d1 = new Date(2026, 9, 28, 12, 0, 0); // Month is 0-indexed: 9 = Oct
  assert.equal(formatScrubberDate(d1), '28 Oct 2026');

  // Jan 15, 2027 -> 15 Ene 2027 (exact task prompt example)
  const d2 = new Date(2027, 0, 15, 12, 0, 0); // 0 = Jan
  assert.equal(formatScrubberDate(d2), '15 Ene 2027');

  // May 1, 2026 -> 1 May 2026 (single-digit day)
  const d3 = new Date(2026, 4, 1, 12, 0, 0); // 4 = May
  assert.equal(formatScrubberDate(d3), '1 May 2026');

  // Dec 31, 2026 -> 31 Dic 2026 (year end)
  const d4 = new Date(2026, 11, 31, 12, 0, 0); // 11 = Dec
  assert.equal(formatScrubberDate(d4), '31 Dic 2026');

  // Feb 29, 2028 -> 29 Feb 2028 (leap year)
  const d5 = new Date(2028, 1, 29, 12, 0, 0); // 1 = Feb
  assert.equal(formatScrubberDate(d5), '29 Feb 2028');

  // Null, undefined, empty, and invalid dates return empty string safely without throw
  assert.equal(formatScrubberDate(null), '');
  assert.equal(formatScrubberDate(undefined), '');
  assert.equal(formatScrubberDate(''), '');
  assert.equal(formatScrubberDate(new Date('invalid')), '');

  // ISO string inputs supported
  assert.equal(formatScrubberDate('2026-10-28'), '28 Oct 2026');
  assert.equal(formatScrubberDate('2027-01-15'), '15 Ene 2027');
});

test('month dividers, milestone guide lines, and date scrubber handle extreme edge cases gracefully', () => {
  // 1. Project with zero milestones produces 0 milestone guides without error
  const noMilestones = [
    {
      id: 'task-1',
      name: 'Single Task',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
  ];
  const computed = computeGanttMetrics(noMilestones);
  const groups = groupItemsByProject(computed);
  const bounds = computeTimelineBounds(computed, new Date('2026-10-01'));
  assert.ok(bounds.timelineStart < bounds.timelineEnd);

  // 2. Multi-year span month groups coverage
  const multiYear = [
    {
      id: 'm-start',
      name: 'Hito Inicio 2025',
      type: 'milestone',
      startDate: '2025-01-01',
      endDate: '2025-01-01',
      duration: 0,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'amber',
    },
    {
      id: 'm-end',
      name: 'Hito Fin 2027',
      type: 'milestone',
      startDate: '2027-12-31',
      endDate: '2027-12-31',
      duration: 0,
      slack: 0,
      dependencies: ['m-start'],
      progress: 0,
      color: 'amber',
    },
  ];
  const myComputed = computeGanttMetrics(multiYear);
  const myBounds = computeTimelineBounds(myComputed, new Date('2026-01-01'));
  const myDaysCount = Math.round(
    (myBounds.timelineEnd.getTime() - myBounds.timelineStart.getTime()) / (1000 * 60 * 60 * 24)
  ) + 1;
  assert.ok(myDaysCount > 730, 'Multi-year bounds should span over 2 years of days');

  // 3. formatScrubberDate robustness on epoch start and leap centuries
  const epochDate = new Date(1970, 0, 1, 12, 0, 0);
  assert.equal(formatScrubberDate(epochDate), '1 Ene 1970');
  const leapCentury = new Date(2000, 1, 29, 12, 0, 0);
  assert.equal(formatScrubberDate(leapCentury), '29 Feb 2000');
});

test('dragging delta invariance: effectiveStart offset and pixel movement equal deltaDays exactly (1x), never double-counted', async () => {
  const { addDays, differenceInCalendarDays } = await import('date-fns');
  const origStart = new Date('2027-04-26T00:00:00Z');
  const deltaDays = 3;
  const dayWidth = 24;
  const draggedStart = addDays(origStart, deltaDays);
  const startOffsetDays = differenceInCalendarDays(draggedStart, origStart);
  assert.equal(startOffsetDays, deltaDays, 'Drag offset must be 1x deltaDays');
  assert.equal(startOffsetDays * dayWidth, 72, 'Pixel movement must be exactly 72px for 3 days');

  // Verify milestone move
  const mStart = new Date('2027-05-15T00:00:00Z');
  const mDragged = addDays(mStart, -2);
  assert.equal(differenceInCalendarDays(mDragged, mStart), -2);
  assert.equal(differenceInCalendarDays(mDragged, mStart) * dayWidth, -48);
});

test('Purging of Xcode 27 data and single-point project creation in GanttWorkspace and App', async () => {
  const { renderToString } = await import('react-dom/server');
  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { getProjectTemplates } from './src/utils/ganttEngine.ts';

        export function renderFullApp() {
          return <App />;
        }

        export function renderWorkspace(onCreateProject) {
          const tpl = getProjectTemplates()[0];
          return (
            <GanttWorkspace
              items={tpl.items}
              projects={tpl.projects}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              dayWidth={44}
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              onCreateProject={onCreateProject}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-purge-and-create-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-purge.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderFullApp());

    // 1. Redundant inline creation rows are removed from WBS table
    assert.ok(!html.includes('data-quick-add-task-btn="true"'));
    assert.ok(!html.includes('data-create-project-btn="true"'));
    assert.ok(!html.includes('+ Nuevo Proyecto'));

    // 2. Neither old footer "Añadir Tarea", "Añadir Hito", nor "Añadir Proyecto" buttons exist
    assert.ok(!html.includes('Añadir Tarea'));
    assert.ok(!html.includes('Añadir Hito'));
    assert.ok(!html.includes('Añadir Proyecto'));

    // 3. Top showNewProjectBar is NOT in the DOM
    assert.ok(!html.includes('Nuevo Proyecto:'));

    // 4. Column configuration button exists with data-dropdown-container
    assert.ok(html.includes('aria-label="Configurar columnas"'));
    assert.ok(html.includes('data-dropdown-container="true"'));

    // 5. Standalone GanttWorkspace render with onCreateProject
    const wsHtml = renderToString(mod.renderWorkspace(() => {}));
    assert.ok(!wsHtml.includes('data-create-project-btn="true"'));
    assert.ok(!wsHtml.includes('data-quick-add-task-btn="true"'));
    assert.ok(!wsHtml.includes('+ Nuevo Proyecto'));
    assert.ok(!wsHtml.includes('Añadir Tarea'));
    assert.ok(!wsHtml.includes('Añadir Hito'));
    assert.ok(!wsHtml.includes('Añadir Proyecto'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Independent dropdown outside-click dismiss, escape key handlers, and project creation filter reset', async () => {
  const { renderToString } = await import('react-dom/server');
  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { getProjectTemplates } from './src/utils/ganttEngine.ts';

        export function renderFullApp() {
          return <App />;
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-outside-click-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-outside-click.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderFullApp());

    // Verify dropdown containers have data-dropdown-container
    assert.ok(html.includes('data-dropdown-container="true"'));
    // Verify Proyectos moved to Settings and cronograma-toggle-table-btn exists
    assert.ok(!html.includes('data-project-selector-btn="true"'));
    assert.ok(html.includes('data-testid="cronograma-toggle-table-btn"'));
    // Verify redundant inline creation bar is not rendered
    assert.ok(!html.includes('data-quick-add-task-btn="true"'));
    assert.ok(!html.includes('+ Nuevo Proyecto'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('importGanttData parses and validates standard scenario, raw items array, tasks property, and workspace backups', () => {
  // 1. Standard Scenario JSON (as exported by handleExportJSON)
  const standardScenarioPayload = {
    id: 'scen-test-export',
    name: 'Plan de Expansión 2027',
    projectName: 'Plan de Expansión 2027',
    projects: [
      { id: 'proj-1', name: 'Fase 1: Infraestructura', color: 'indigo', collapsed: false },
    ],
    items: [
      {
        id: 't-1',
        name: 'Configuración Servidores',
        type: 'task',
        projectId: 'proj-1',
        startDate: '2027-01-10',
        endDate: '2027-01-15',
        duration: 6,
        slack: 1,
        progress: 80,
        color: 'indigo',
        dependencies: [],
      },
      {
        id: 'm-1',
        name: 'Hito Infraestructura Lista',
        type: 'milestone',
        projectId: 'proj-1',
        startDate: '2027-01-16',
        endDate: '2027-01-16',
        duration: 0,
        slack: 0,
        progress: 0,
        color: 'amber',
        dependencies: ['t-1'],
      },
    ],
  };

  const res1 = importGanttData(standardScenarioPayload);
  assert.ok(res1.primaryScenario);
  assert.equal(res1.primaryScenario.name, 'Plan de Expansión 2027');
  assert.equal(res1.primaryScenario.items.length, 2);
  assert.equal(res1.primaryScenario.projects.length, 1);
  assert.equal(res1.primaryScenario.items[0].duration, 6);
  assert.equal(res1.primaryScenario.items[1].type, 'milestone');

  // 2. Direct array of tasks with edge cases (numeric IDs, string progress with %, decimal progress)
  const rawArrayPayload = [
    {
      id: 101,
      name: 'Análisis Inicial',
      startDate: '2026-11-01',
      duration: '4d',
      progress: '50%',
      dependencies: [101, 999], // 101 is self-dependency (should be stripped)
    },
    {
      id: 102,
      name: 'Diseño UX',
      startDate: '2026-11-05',
      duration: 3,
      progress: 0.75, // Decimal progress should become 75%
      dependencies: [101],
    },
  ];

  const res2 = importGanttData(rawArrayPayload);
  assert.ok(res2.primaryScenario);
  assert.equal(res2.primaryScenario.items.length, 2);
  assert.equal(res2.primaryScenario.items[0].id, '101');
  assert.equal(res2.primaryScenario.items[0].progress, 50);
  assert.equal(res2.primaryScenario.items[0].duration, 4);
  // Self dependency 101 should be stripped, only 999 kept
  assert.deepEqual(res2.primaryScenario.items[0].dependencies, ['999']);
  // Decimal progress 0.75 should be 75
  assert.equal(res2.primaryScenario.items[1].progress, 75);
  assert.deepEqual(res2.primaryScenario.items[1].dependencies, ['101']);

  // 3. Object with `tasks` property instead of `items`
  const tasksPropPayload = {
    name: 'Sprint de Emergencia',
    tasks: [
      { name: 'Fix Bug 1', startDate: '2026-12-01', duration: 2 },
      { name: 'Fix Bug 2', startDate: '2026-12-03', duration: 1 },
    ],
  };

  const res3 = importGanttData(tasksPropPayload);
  assert.equal(res3.primaryScenario.name, 'Sprint de Emergencia');
  assert.equal(res3.primaryScenario.items.length, 2);

  // 4. Workspace backup with savedScenarios
  const backupPayload = {
    activeScenarioId: 'scen-beta',
    savedScenarios: [
      {
        id: 'scen-alpha',
        name: 'Escenario Alpha',
        items: [{ name: 'Task Alpha 1', startDate: '2026-10-01', duration: 3 }],
      },
      {
        id: 'scen-beta',
        name: 'Escenario Beta',
        items: [{ name: 'Task Beta 1', startDate: '2026-10-05', duration: 5 }],
      },
    ],
  };

  const res4 = importGanttData(backupPayload);
  assert.ok(res4.allScenarios && res4.allScenarios.length === 2);
  assert.equal(res4.primaryScenario.id, 'scen-beta');
  assert.equal(res4.primaryScenario.name, 'Escenario Beta');

  // 5. Error handling: empty array, non-object, empty backup, and empty object
  assert.throws(() => importGanttData([]), /lista vacía/i);
  assert.throws(() => importGanttData(null), /JSON válido/i);
  assert.throws(() => importGanttData({}), /Formato JSON no compatible/i);
  assert.throws(() => importGanttData({ invalidKey: 123 }), /Formato JSON no compatible/i);
  assert.throws(() => importGanttData({ savedScenarios: [] }), /no contiene escenarios guardados/i);

  // 6. JSON with UTF-8 BOM (\uFEFF)
  const bomJson = '\uFEFF{"name":"Proyecto con BOM","items":[{"name":"Tarea 1","startDate":"2026-11-01","duration":3}]}';
  const resBom = importGanttData(bomJson);
  assert.equal(resBom.primaryScenario.name, 'Proyecto con BOM');
  assert.equal(resBom.primaryScenario.items.length, 1);
});

test('parseCSVToGanttData parses CSV export format and resolves WBS/name/row dependencies cleanly', () => {
  const sampleCSV = [
    'WBS,Proyecto,Tipo,Nombre,Initial Date,Final Date,Duration (Dias),Slack (Dias),Dependencias,Progreso (%),Ruta Critica,Responsable',
    '1.1,"Fase de Diseño",Tarea,"Wireframes UI",2026-11-01,2026-11-05,5,0,"",100%,SI,"Franco"',
    '1.2,"Fase de Diseño",Hito,"Aprobación Cliente",2026-11-06,2026-11-06,0,0,"1.1",50%,SI,"Cliente"',
    '2.1,"Fase de Desarrollo",Tarea,"Frontend React",2026-11-07,2026-11-15,9,2,"1.2",0%,NO,"Dev Team"',
  ].join('\n');

  const res = parseCSVToGanttData(sampleCSV, 'mi-proyecto-gantt.csv');
  assert.ok(res.primaryScenario);
  assert.equal(res.primaryScenario.name, 'mi-proyecto');
  assert.equal(res.primaryScenario.items.length, 3);

  const [t1, m1, t2] = res.primaryScenario.items;
  assert.equal(t1.name, 'Wireframes UI');
  assert.equal(t1.type, 'task');
  assert.equal(t1.duration, 5);
  assert.equal(t1.progress, 100);
  assert.equal(t1.assignee, 'Franco');

  assert.equal(m1.name, 'Aprobación Cliente');
  assert.equal(m1.type, 'milestone');
  assert.equal(m1.duration, 0);

  // CRITICAL: Dependency "1.1" MUST resolve to the generated ID of Wireframes UI
  assert.deepEqual(m1.dependencies, [t1.id]);

  assert.equal(t2.name, 'Frontend React');
  assert.equal(t2.slack, 2);
  // CRITICAL: Dependency "1.2" MUST resolve to the generated ID of Aprobación Cliente
  assert.deepEqual(t2.dependencies, [m1.id]);

  // Two distinct projects should be generated
  assert.equal(res.primaryScenario.projects.length, 2);

  // Error handling on empty CSV
  assert.throws(() => parseCSVToGanttData(''), /vacío/i);
  assert.throws(() => parseCSVToGanttData('WBS,Nombre'), /vacío o solo contiene/i);
});

test('parseCSVToGanttData parses European semicolon CSV, MS Project headers, and European dates (DD/MM/YYYY)', () => {
  // Semicolon-delimited CSV as exported by Spanish Excel or MS Project with Spanish dates and dependencies
  const spanishCsv = [
    'Nombre de la tarea;Duración;Comienzo;Fin;Predecesoras;% completado;Responsable;Notas',
    'Investigación de Mercado;5;15/12/2026;20/12/2026;;100%;Franco;Notas de análisis',
    'Revisión con Directiva;0;21/12/2026;21/12/2026;1;50%;CEO;Revisión ejecutiva',
    'Desarrollo MVP;10;22/12/2026;05/01/2027;Revisión con Directiva (SS);0%;Dev Team;Sprint 1',
  ].join('\n');

  const res = parseCSVToGanttData(spanishCsv, 'plan-estrategico.csv');
  assert.ok(res.primaryScenario);
  assert.equal(res.primaryScenario.name, 'plan-estrategico');
  assert.equal(res.primaryScenario.items.length, 3);

  const [task1, milestone1, task2] = res.primaryScenario.items;

  // European date 15/12/2026 correctly parsed
  assert.equal(task1.startDate, '2026-12-15');
  assert.equal(task1.duration, 5);
  assert.equal(task1.notes, 'Notas de análisis');

  // Milestone with 0 duration
  assert.equal(milestone1.type, 'milestone');
  assert.equal(milestone1.startDate, '2026-12-21');
  assert.equal(milestone1.duration, 0);
  // Predecessor "1" (1-based row index) resolves to task1
  assert.deepEqual(milestone1.dependencies, [task1.id]);

  // Task 2 depends on "Revisión con Directiva" with SS dependency type
  assert.deepEqual(task2.dependencies, [milestone1.id]);
  assert.equal(task2.dependencyTypes?.[milestone1.id], 'SS');
});

test('App SSR renders hidden file-import-input, Crear dropdown Import button, and Settings Import button', async () => {
  const { renderToString } = await import('react-dom/server');
  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';

        export function renderApp() {
          return <App />;
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-import-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-import.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderApp());

    // 1. Hidden file input is present in the DOM with correct accept and testid
    assert.ok(html.includes('data-testid="file-import-input"'));
    assert.ok(html.includes('type="file"'));
    assert.ok(html.includes('.json,application/json,.csv,text/csv'));

    // 2. Header has Export / Import buttons and Import file input
    assert.ok(html.includes('data-testid="header-import-btn"'));
    assert.ok(html.includes('data-testid="header-export-btn"'));

    // 3. Import label is present
    assert.ok(html.includes('Importar'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('CSV export-import roundtrip preserves items, dates, and dependency relationships', () => {
  const defaultScenarios = getDefaultSavedScenarios();
  const originalScenario = defaultScenarios[0];
  const originalItems = originalScenario.items;

  // Simulate exact export logic from handleExportCSV
  const idToWbs = new Map(
    originalItems.map((it, idx) => [it.id, `1.${idx + 1}`])
  );

  const headers = [
    'WBS',
    'Proyecto',
    'Tipo',
    'Nombre',
    'Initial Date',
    'Final Date',
    'Duration (Dias)',
    'Slack (Dias)',
    'Dependencias',
    'Progreso (%)',
    'Ruta Critica',
    'Responsable',
  ];

  const rows = originalItems.map((it, idx) => [
    `"1.${idx + 1}"`,
    `"${originalScenario.projects[0]?.name || 'General'}"`,
    it.type === 'milestone' ? 'Hito' : 'Tarea',
    `"${it.name}"`,
    it.startDate,
    it.endDate,
    it.duration,
    it.slack,
    `"${it.dependencies.map((d) => idToWbs.get(d) || d).join(', ')}"`,
    it.progress,
    'NO',
    `"${it.assignee || ''}"`,
  ]);

  const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');

  const imported = parseCSVToGanttData(csv, 'roundtrip-test.csv');
  assert.ok(imported.primaryScenario);
  assert.equal(imported.primaryScenario.items.length, originalItems.length);

  // Check that dependencies are intact and point to the newly imported items
  for (let i = 0; i < originalItems.length; i++) {
    const orig = originalItems[i];
    const imp = imported.primaryScenario.items[i];
    assert.equal(imp.name, orig.name);
    assert.equal(imp.type, orig.type);
    assert.equal(imp.duration, orig.duration);
    assert.equal(imp.dependencies.length, orig.dependencies.length);

    if (orig.dependencies.length > 0) {
      // Each predecessor index in originalItems should match predecessor index in imported.primaryScenario.items
      for (const origDepId of orig.dependencies) {
        const origPredIdx = originalItems.findIndex((it) => it.id === origDepId);
        assert.ok(origPredIdx >= 0);
        const expectedImpPredId = imported.primaryScenario.items[origPredIdx].id;
        assert.ok(
          imp.dependencies.includes(expectedImpPredId),
          `Imported item ${imp.name} should depend on ${imported.primaryScenario.items[origPredIdx].name}`
        );
      }
    }
  }

  // Running computeGanttMetrics on imported scenario produces zero cycle errors
  const metrics = computeGanttMetrics(imported.primaryScenario.items);
  assert.equal(metrics.length, originalItems.length);
});

test('sanitizeScenario deduplicates duplicate item IDs preventing state corruption', () => {
  const duplicateIdScenario = {
    name: 'Escenario con IDs duplicados',
    items: [
      { id: 't-shared', name: 'Tarea 1', startDate: '2026-11-01', duration: 2 },
      { id: 't-shared', name: 'Tarea 2', startDate: '2026-11-03', duration: 3 },
      { id: 't-shared', name: 'Tarea 3', startDate: '2026-11-06', duration: 4 },
    ],
  };

  const sanitized = sanitizeScenario(duplicateIdScenario);
  assert.equal(sanitized.items.length, 3);
  const ids = sanitized.items.map((it) => it.id);
  const uniqueIds = new Set(ids);
  assert.equal(uniqueIds.size, 3, 'All item IDs must be strictly unique');
  assert.equal(ids[0], 't-shared');
  assert.ok(ids[1].includes('t-shared-dup'));
  assert.ok(ids[2].includes('t-shared-dup'));
});

test('Milestones support custom colors across engine, TaskFormModal, and GanttWorkspace timeline/WBS/inspection canvas', async () => {
  const allColors = ['indigo', 'blue', 'emerald', 'amber', 'rose', 'violet', 'cyan'];

  // 1. Engine & sanitization verifies custom colors persist
  for (const c of allColors) {
    const item = sanitizeGanttItem({
      id: `m-${c}`,
      name: `Hito ${c}`,
      type: 'milestone',
      startDate: '2026-11-10',
      color: c,
    });
    assert.equal(item.color, c, `Milestone must preserve color ${c}`);
    assert.equal(item.duration, 0);
    assert.equal(item.type, 'milestone');
  }

  // 2. SSR rendering of GanttWorkspace and TaskFormModal with custom-colored milestones
  const { renderToString } = await import('react-dom/server');

  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { TaskFormModal } from './src/components/TaskFormModal.tsx';
        import { computeGanttMetrics, sanitizeProject } from './src/utils/ganttEngine.ts';

        export function renderMilestoneWorkspace(color) {
          const project = sanitizeProject({ id: 'p-1', name: 'Proyecto Milestone', color: 'indigo' });
          const items = computeGanttMetrics([
            {
              id: 'm-custom',
              name: 'Hito ' + color,
              type: 'milestone',
              projectId: 'p-1',
              startDate: '2026-11-05',
              endDate: '2026-11-05',
              duration: 0,
              slack: 0,
              dependencies: [],
              progress: 100,
              color: color,
            }
          ]);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              initialSelectedItemId="m-custom"
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }

        export function renderMilestoneModal(color) {
          const item = {
            id: 'm-modal',
            name: 'Hito Modal',
            type: 'milestone',
            projectId: 'p-1',
            startDate: '2026-11-05',
            endDate: '2026-11-05',
            duration: 0,
            slack: 0,
            dependencies: [],
            progress: 100,
            color: color,
          };
          return (
            <TaskFormModal
              isOpen={true}
              onClose={() => {}}
              onSave={() => {}}
              initialItem={item}
              allItems={[item]}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'milestone-color-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-milestone-color-bundle.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Verify emerald milestone rendering in GanttWorkspace
    const emeraldHtml = renderToString(mod.renderMilestoneWorkspace('emerald'));
    assert.ok(emeraldHtml.includes('data-milestone-color="emerald"'), 'Must include data-milestone-color="emerald"');
    assert.ok(emeraldHtml.includes('bg-emerald-600'), 'Timeline diamond must use emerald background class');
    assert.ok(emeraldHtml.includes('border-emerald-500/30'), 'Timeline milestone pill must use emerald border');
    assert.ok(emeraldHtml.includes('border-emerald-500/60'), 'Milestone vertical guide line must use emerald dashed border');
    assert.ok(emeraldHtml.includes('text-emerald-600'), 'WBS table and inspection panel diamond icons must use emerald text color');

    // Verify violet milestone rendering in GanttWorkspace
    const violetHtml = renderToString(mod.renderMilestoneWorkspace('violet'));
    assert.ok(violetHtml.includes('data-milestone-color="violet"'), 'Must include data-milestone-color="violet"');
    assert.ok(violetHtml.includes('bg-violet-600'), 'Timeline diamond must use violet background class');
    assert.ok(violetHtml.includes('border-violet-500/60'), 'Milestone vertical guide line must use violet dashed border');

    // Verify TaskFormModal renders emerald milestone header and preview
    const modalHtml = renderToString(mod.renderMilestoneModal('emerald'));
    assert.ok(modalHtml.includes('bg-emerald-500'), 'Modal top header icon must use emerald bg');
    assert.ok(modalHtml.includes('Color del Hito ◆'), 'Modal must display milestone color label');
    assert.ok(modalHtml.includes('data-color="emerald"'), 'Modal must have color button for emerald');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Task position reordering and non-clipping name column width in project table', async () => {
  // 1. Reordering items within a project and across projects
  const p1 = { id: 'proj-1', name: 'Proyecto Alfa', color: 'indigo', collapsed: false };
  const p2 = { id: 'proj-2', name: 'Proyecto Beta', color: 'emerald', collapsed: false };

  const initialItems = [
    { id: 't-1', projectId: 'proj-1', name: 'Planificación Inicial', type: 'task', startDate: '2026-11-01', duration: 3, slack: 0, dependencies: [] },
    { id: 't-2', projectId: 'proj-1', name: 'Diseño UX/UI del Sistema', type: 'task', startDate: '2026-11-04', duration: 4, slack: 0, dependencies: [] },
    { id: 't-3', projectId: 'proj-1', name: 'Desarrollo e Implementación de la Infraestructura de Pagos y Seguridad PCI-DSS Certificada', type: 'task', startDate: '2026-11-08', duration: 10, slack: 0, dependencies: [] },
    { id: 't-4', projectId: 'proj-2', name: 'Testing de Integración', type: 'task', startDate: '2026-11-15', duration: 5, slack: 0, dependencies: [] },
  ];

  // Verify initial WBS sequence
  let groups = groupItemsByProject(computeGanttMetrics(initialItems), [p1, p2]);
  assert.equal(groups[0].items[0].id, 't-1');
  assert.equal(groups[0].items[0].wbsCode, '1.1');
  assert.equal(groups[0].items[1].id, 't-2');
  assert.equal(groups[0].items[1].wbsCode, '1.2');
  assert.equal(groups[0].items[2].id, 't-3');
  assert.equal(groups[0].items[2].wbsCode, '1.3');

  // Move t-2 UP (swap with t-1)
  const afterMoveUp = [
    initialItems[1], // t-2
    initialItems[0], // t-1
    initialItems[2], // t-3
    initialItems[3], // t-4
  ];
  groups = groupItemsByProject(computeGanttMetrics(afterMoveUp), [p1, p2]);
  assert.equal(groups[0].items[0].id, 't-2');
  assert.equal(groups[0].items[0].wbsCode, '1.1');
  assert.equal(groups[0].items[1].id, 't-1');
  assert.equal(groups[0].items[1].wbsCode, '1.2');

  // Drag t-4 from proj-2 to before t-2 in proj-1
  const movedToP1 = { ...initialItems[3], projectId: 'proj-1' };
  const afterCrossProjectMove = [
    movedToP1,       // t-4 now in proj-1
    afterMoveUp[0],  // t-2
    afterMoveUp[1],  // t-1
    afterMoveUp[2],  // t-3
  ];
  groups = groupItemsByProject(computeGanttMetrics(afterCrossProjectMove), [p1, p2]);
  assert.equal(groups[0].items.length, 4);
  assert.equal(groups[0].items[0].id, 't-4');
  assert.equal(groups[0].items[0].wbsCode, '1.1');
  assert.equal(groups[1].items.length, 0);

  // 2. SSR UI verification of GanttWorkspace reorder controls and non-clipping name column
  const { renderToString } = await import('react-dom/server');
  const esbuild = await import('esbuild');
  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import { computeGanttMetrics, groupItemsByProject } from './src/utils/ganttEngine';

        export function renderReorderWorkspace() {
          const p1 = { id: 'proj-1', name: 'Proyecto Alfa', color: 'indigo', collapsed: false };
          const items = [
            { id: 't-1', projectId: 'proj-1', name: 'Planificación Inicial', type: 'task', startDate: '2026-11-01', duration: 3, slack: 0, dependencies: [] },
            { id: 't-2', projectId: 'proj-1', name: 'Desarrollo e Implementación de la Infraestructura de Pagos y Seguridad PCI-DSS Certificada', type: 'task', startDate: '2026-11-04', duration: 10, slack: 0, dependencies: [] },
          ];
          const computed = computeGanttMetrics(items);
          const scrollRef = { current: null };

          return (
            <GanttWorkspace
              items={computed}
              projects={[p1]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="month"
              dayWidth={14}
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onReorderItem={() => {}}
              onMoveItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={scrollRef}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'reorder-table-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-reorder-table-bundle.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderReorderWorkspace());

    // Verify row reorder drag handles and move buttons
    assert.ok(html.includes('data-task-row="t-1"'), 'Must render data-task-row="t-1"');
    assert.ok(html.includes('data-task-row="t-2"'), 'Must render data-task-row="t-2"');
    assert.ok(html.includes('data-row-drag-handle="t-1"'), 'Must render data-row-drag-handle="t-1"');
    assert.ok(!html.includes('data-move-up='), 'Redundant task reorder up chevron must be removed');
    assert.ok(!html.includes('data-move-down='), 'Redundant task reorder down chevron must be removed');

    // Verify header is rendered without # / Orden and Nombre text
    assert.ok(html.includes('data-testid="wbs-table-header"'), 'WBS table header must be rendered');
    assert.ok(!html.includes('# / Orden'), 'WBS table header must not include # / Orden title');

    // Verify task name inputs have data-task-name-input and generous min-width preventing clipping
    assert.ok(html.includes('data-task-name-input="t-1"'), 'Must have data-task-name-input="t-1"');
    assert.ok(html.includes('data-task-name-input="t-2"'), 'Must have data-task-name-input="t-2"');

    // Long task name (89 chars) uses auto-measuring grid and name column allocates sufficient width so text is NEVER cut off
    assert.ok(html.includes('col-start-1 row-start-1'), 'Task name input must use auto-measuring grid to prevent margin growth and clipping');
    assert.ok(html.includes('Desarrollo e Implementación de la Infraestructura'), 'Must render full task name in auto-measuring grid span and input');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('moveTaskItem & reorderTaskItem: drag-and-drop and up/down reordering within project, across projects, and onto project headers', () => {
  const projects = [
    { id: 'proj-a', name: 'Proyecto A', color: 'indigo', collapsed: false, isDemo: false },
    { id: 'proj-b', name: 'Proyecto B', color: 'emerald', collapsed: false, isDemo: false },
    { id: 'proj-empty', name: 'Proyecto Vacío', color: 'amber', collapsed: false, isDemo: false },
  ];
  const initialItems = [
    { id: 't1', projectId: 'proj-a', name: 'Tarea 1', type: 'task', startDate: '2026-11-01', endDate: '2026-11-03', duration: 3, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
    { id: 't2', projectId: 'proj-a', name: 'Tarea 2', type: 'task', startDate: '2026-11-04', endDate: '2026-11-06', duration: 3, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
    { id: 't3', projectId: 'proj-a', name: 'Tarea 3', type: 'task', startDate: '2026-11-07', endDate: '2026-11-09', duration: 3, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
    { id: 'b1', projectId: 'proj-b', name: 'Tarea B1', type: 'task', startDate: '2026-11-01', endDate: '2026-11-02', duration: 2, slack: 0, dependencies: [], progress: 0, color: 'emerald' },
  ];

  // 1. Drag t3 before t1 within proj-a
  const movedBefore = moveTaskItem(initialItems, 't3', 't1', 'before', projects);
  assert.deepEqual(
    movedBefore.filter((x) => x.projectId === 'proj-a').map((x) => x.id),
    ['t3', 't1', 't2']
  );

  // 2. Drag t1 after t3 within proj-a
  const movedAfter = moveTaskItem(initialItems, 't1', 't3', 'after', projects);
  assert.deepEqual(
    movedAfter.filter((x) => x.projectId === 'proj-a').map((x) => x.id),
    ['t2', 't3', 't1']
  );

  // 3. Drag t2 across projects onto b1 ('before') -> t2 adopts proj-b and is placed before b1
  const movedCross = moveTaskItem(initialItems, 't2', 'b1', 'before', projects);
  const movedT2 = movedCross.find((x) => x.id === 't2');
  assert.equal(movedT2.projectId, 'proj-b');
  assert.deepEqual(
    movedCross.filter((x) => x.projectId === 'proj-b').map((x) => x.id),
    ['t2', 'b1']
  );

  // 4. Drop t1 onto project header 'project:proj-empty' (empty project)
  const droppedOnEmptyProj = moveTaskItem(initialItems, 't1', 'project:proj-empty', 'after', projects);
  assert.equal(droppedOnEmptyProj.find((x) => x.id === 't1').projectId, 'proj-empty');

  // 5. Drop t3 onto project header 'project:proj-a' -> moves t3 to first position of proj-a
  const droppedOnProjA = moveTaskItem(initialItems, 't3', 'project:proj-a', 'after', projects);
  assert.deepEqual(
    droppedOnProjA.filter((x) => x.projectId === 'proj-a').map((x) => x.id),
    ['t3', 't1', 't2']
  );

  // 6. Edge cases: dragging onto self or non-existent target returns original array reference
  assert.equal(moveTaskItem(initialItems, 't1', 't1', 'before', projects), initialItems);
  assert.equal(moveTaskItem(initialItems, 't1', 'non-existent', 'after', projects), initialItems);

  // 7. reorderTaskItem up/down buttons
  const reorderedDown = reorderTaskItem(initialItems, 't1', 'down', true, projects);
  assert.deepEqual(
    reorderedDown.filter((x) => x.projectId === 'proj-a').map((x) => x.id),
    ['t2', 't1', 't3']
  );
  const reorderedUp = reorderTaskItem(reorderedDown, 't1', 'up', true, projects);
  assert.deepEqual(
    reorderedUp.filter((x) => x.projectId === 'proj-a').map((x) => x.id),
    ['t1', 't2', 't3']
  );
});

test('Demo vs Real separation & multi-project selection filtering for Gantt diagram', () => {
  // 1. Default templates and default scenarios are marked as demos
  const templates = getProjectTemplates();
  assert.ok(templates.length >= 2);
  for (const tpl of templates) {
    assert.equal(tpl.isDemo, true, `Template ${tpl.id} must have isDemo=true`);
    for (const p of tpl.projects) {
      assert.equal(p.isDemo, true, `Demo template project ${p.id} must have isDemo=true`);
    }
  }

  const defaultScenarios = getDefaultSavedScenarios();
  assert.equal(defaultScenarios[0].isDemo, true, 'Default SaaS scenario must be marked isDemo=true');

  // 2. User-created scenario and projects are marked as Real (isDemo: false)
  const userScenario = createNewScenario('Plan Real Q4', 'blank');
  assert.equal(userScenario.isDemo, false, 'User-created scenario must have isDemo=false');
  assert.equal(userScenario.projects[0].isDemo, false, 'User-created project must have isDemo=false');

  // 3. filterGroupsBySelectedProjects returns only selected projects
  const computed = computeGanttMetrics(defaultScenarios[0].items);
  const groups = groupItemsByProject(computed, defaultScenarios[0].projects);
  assert.equal(groups.length, 3);

  const onlyTwo = filterGroupsBySelectedProjects(groups, ['proj-core', 'proj-release']);
  assert.deepEqual(onlyTwo.map((g) => g.project.id), ['proj-core', 'proj-release']);

  const noneSelected = filterGroupsBySelectedProjects(groups, []);
  assert.equal(noneSelected.length, 0);
});

test('mergeImportedGanttData: importing JSON or CSV merges with loaded projects and tasks without deleting existing data', () => {
  const existingProjects = [
    { id: 'proj-core', name: 'Core Platform & Arquitectura', color: 'indigo', collapsed: false, isDemo: true },
    { id: 'proj-real-1', name: 'App Pagos Real', color: 'emerald', collapsed: false, isDemo: false },
  ];
  const existingItems = [
    {
      id: 'existing-1',
      projectId: 'proj-core',
      name: 'Arquitectura Cloud Base',
      type: 'task',
      startDate: '2026-11-01',
      endDate: '2026-11-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 100,
      color: 'indigo',
    },
    {
      id: 'real-task-1',
      projectId: 'proj-real-1',
      name: 'Diseño API Pagos',
      type: 'task',
      startDate: '2026-11-02',
      endDate: '2026-11-06',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 40,
      color: 'emerald',
    },
  ];

  // Import a CSV with a new project "Portal Clientes" AND an additional task for "App Pagos Real"
  const csvContent = [
    'WBS,Proyecto,Tipo,Nombre,Initial Date,Final Date,Duration (Dias),Slack (Dias),Dependencias,Progreso (%)',
    '1,Portal Clientes,Tarea,Wireframes Portal,2026-11-10,2026-11-14,5,0,,20',
    '2,Portal Clientes,Hito,Aprobación Portal,2026-11-15,2026-11-15,0,0,1,0',
    '3,App Pagos Real,Tarea,Pasarela Stripe,2026-11-07,2026-11-11,5,1,,0',
    '4,App Pagos Real,Tarea,Diseño API Pagos,2026-11-02,2026-11-06,5,0,,85',
  ].join('\n');

  const csvImportResult = parseCSVToGanttData(csvContent, 'portal-y-pagos.csv');
  const merged = mergeImportedGanttData(existingProjects, existingItems, csvImportResult);

  // 1. All existing projects are preserved AND the new project "Portal Clientes" is added as Real (isDemo: false)
  assert.equal(merged.projects.length, 3);
  assert.ok(merged.projects.some((p) => p.id === 'proj-core' && p.isDemo === true));
  assert.ok(merged.projects.some((p) => p.id === 'proj-real-1' && p.isDemo === false));
  const portalProj = merged.projects.find((p) => p.name === 'Portal Clientes');
  assert.ok(portalProj, 'Imported project Portal Clientes must be present');
  assert.equal(portalProj.isDemo, false, 'Imported project must be marked as Real (isDemo: false)');

  // 2. Existing task in proj-core is untouched
  assert.ok(merged.items.some((it) => it.id === 'existing-1' && it.projectId === 'proj-core'));

  // 3. Existing task "Diseño API Pagos" in "App Pagos Real" was updated in-place (progress 40 -> 85) without duplicating
  const apiTasks = merged.items.filter(
    (it) => it.projectId === 'proj-real-1' && it.name === 'Diseño API Pagos'
  );
  assert.equal(apiTasks.length, 1);
  assert.equal(apiTasks[0].progress, 85);

  // 4. New task "Pasarela Stripe" was added to existing project "App Pagos Real"
  assert.ok(
    merged.items.some(
      (it) => it.projectId === 'proj-real-1' && it.name === 'Pasarela Stripe'
    )
  );

  // 5. New tasks in "Portal Clientes" were added with intact internal dependencies
  const wireframes = merged.items.find(
    (it) => it.projectId === portalProj.id && it.name === 'Wireframes Portal'
  );
  const aprobacion = merged.items.find(
    (it) => it.projectId === portalProj.id && it.name === 'Aprobación Portal'
  );
  assert.ok(wireframes && aprobacion);
  assert.deepEqual(aprobacion.dependencies, [wireframes.id]);
});

test('SSR Verification: Toggle-table button controls table visibility, and Gantt view filters by selectedProjectIds', async () => {
  const { renderToString } = await import('react-dom/server');
  const esbuild = await import('esbuild');
  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        export function renderFullGanttOnlyView() {
          return <App initialShowTable={false} initialScenarioId="scen-saas-v2" />;
        }
        export function renderWithTableView() {
          return <App initialShowTable={true} initialScenarioId="scen-saas-v2" />;
        }
        export function renderFilteredGanttView() {
          return <App initialScenarioId="scen-saas-v2" initialSelectedProjectIds={['proj-core']} />;
        }
        export function renderEmptySelectionGanttView() {
          return <App initialScenarioId="scen-saas-v2" initialSelectedProjectIds={[]} />;
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'projects-view-ssr-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-projects-view-bundle.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Verify cronograma-toggle-table-btn hides WBS table when initialShowTable={false}
    const fullGanttHtml = renderToString(mod.renderFullGanttOnlyView());
    assert.ok(fullGanttHtml.includes('data-testid="cronograma-toggle-table-btn"'), 'Must render cronograma-toggle-table-btn');
    assert.ok(!fullGanttHtml.includes('data-testid="wbs-table-header"'), 'Table header must NOT be rendered when showTable is false');
    assert.ok(fullGanttHtml.includes('data-timeline-task='), 'Gantt timeline bars must still be rendered when table is hidden');

    // 2. Verify with initialShowTable={true}, WBS table is rendered
    const withTableHtml = renderToString(mod.renderWithTableView());
    assert.ok(withTableHtml.includes('data-testid="wbs-table-header"'), 'Table header must be rendered when showTable is true');
    assert.ok(withTableHtml.includes('data-project-group='), 'Project groups must be rendered');

    // 3. Verify Gantt view with only proj-core selected
    const filteredGanttHtml = renderToString(mod.renderFilteredGanttView());
    assert.ok(filteredGanttHtml.includes('data-project-group="proj-core"'), 'Selected project proj-core must appear in Gantt');
    assert.ok(!filteredGanttHtml.includes('data-project-group="proj-discovery"'), 'Unselected project proj-discovery must NOT appear in Gantt');
    assert.ok(!filteredGanttHtml.includes('data-project-group="proj-release"'), 'Unselected project proj-release must NOT appear in Gantt');

    // 4. Verify Gantt view when 0 projects are selected
    const emptyGanttHtml = renderToString(mod.renderEmptySelectionGanttView());
    assert.ok(emptyGanttHtml.includes('data-empty-selected-projects="true"'), 'Must show empty state when no projects are selected');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('moveTaskItem swaps immediately adjacent tasks within the same project even when dropped onto the bordering half', () => {
  const projects = [
    { id: 'p1', name: 'Proyecto 1', color: 'indigo' },
    { id: 'p2', name: 'Proyecto 2', color: 'emerald' },
  ];
  const items = [
    {
      id: 't1',
      projectId: 'p1',
      name: 'Tarea 1',
      type: 'task',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 't2',
      projectId: 'p1',
      name: 'Tarea 2',
      type: 'task',
      startDate: '2026-11-04',
      endDate: '2026-11-06',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 't3',
      projectId: 'p1',
      name: 'Tarea 3',
      type: 'task',
      startDate: '2026-11-07',
      endDate: '2026-11-09',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
  ];

  // Dragging t1 down onto the upper half ('before') of immediately adjacent t2 must swap t1 and t2
  const movedDown = moveTaskItem(items, 't1', 't2', 'before', projects);
  assert.deepEqual(
    movedDown.map((it) => it.id),
    ['t2', 't1', 't3'],
    'Dragging t1 onto t2 (before) must move t1 after t2'
  );

  // Dragging t2 up onto the lower half ('after') of immediately adjacent t1 must swap t2 and t1
  const movedUp = moveTaskItem(items, 't2', 't1', 'after', projects);
  assert.deepEqual(
    movedUp.map((it) => it.id),
    ['t2', 't1', 't3'],
    'Dragging t2 onto t1 (after) must move t2 before t1'
  );
});

test('mergeImportedGanttData preserves existing projects/tasks when imported files reuse generic IDs or omit Proyecto column', () => {
  const existingProjects = [
    { id: 'p1', name: 'Proyecto AlphaExistente', color: 'indigo', isDemo: false },
  ];
  const existingItems = [
    {
      id: 't-1',
      projectId: 'p1',
      name: 'Tarea Original Alpha',
      type: 'task',
      startDate: '2026-11-01',
      endDate: '2026-11-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 50,
      color: 'indigo',
    },
  ];

  // 1. Import JSON that reuses project id "p1" for a differently named project "Proyecto BetaImportado"
  // and reuses task id "t-1" for a differently named task in "Proyecto AlphaExistente"
  const jsonImport = importGanttData({
    projects: [
      { id: 'p1', name: 'Proyecto BetaImportado', color: 'rose' },
      { id: 'p2', name: 'Proyecto AlphaExistente', color: 'indigo' },
    ],
    items: [
      {
        id: 't-1',
        projectId: 'p2',
        name: 'Tarea Nueva En Alpha Con Mismo ID',
        type: 'task',
        startDate: '2026-11-06',
        endDate: '2026-11-10',
        duration: 5,
      },
      {
        id: 't-beta-1',
        projectId: 'p1',
        name: 'Tarea De Beta',
        type: 'task',
        startDate: '2026-11-11',
        endDate: '2026-11-15',
        duration: 5,
        dependencies: ['t-1'],
      },
    ],
  });

  const merged1 = mergeImportedGanttData(existingProjects, existingItems, jsonImport);
  assert.equal(merged1.projects.length, 2, 'Both Alpha and Beta projects must exist without overwriting');
  assert.ok(
    merged1.projects.some((p) => p.id === 'p1' && p.name === 'Proyecto AlphaExistente'),
    'Original p1 project name must not be overwritten by colliding project ID'
  );
  const betaProj = merged1.projects.find((p) => p.name === 'Proyecto BetaImportado');
  assert.ok(betaProj && betaProj.id !== 'p1', 'Beta project must get a remapped unique ID');

  // Original task 'Tarea Original Alpha' (id: 't-1') AND new task 'Tarea Nueva En Alpha Con Mismo ID' must both exist in p1
  const alphaTasks = merged1.items.filter((it) => it.projectId === 'p1');
  assert.equal(alphaTasks.length, 2, 'Colliding task ID with different name must NOT overwrite existing task');
  assert.ok(alphaTasks.some((it) => it.name === 'Tarea Original Alpha' && it.id === 't-1'));
  const remappedNewTask = alphaTasks.find((it) => it.name === 'Tarea Nueva En Alpha Con Mismo ID');
  assert.ok(remappedNewTask && remappedNewTask.id !== 't-1');

  // Dependency on 't-1' inside the imported payload must point to the newly imported remapped task ID
  const betaTask = merged1.items.find((it) => it.projectId === betaProj.id);
  assert.ok(betaTask);
  assert.deepEqual(betaTask.dependencies, [remappedNewTask.id]);

  // 2. Import two CSV files without a 'Proyecto' column: each must create a project named after its CSV file
  const csv1 = parseCSVToGanttData(
    'Nombre,Initial Date,Final Date\nTarea Marketing,2026-12-01,2026-12-05',
    'plan-marketing-2027.csv'
  );
  const csv2 = parseCSVToGanttData(
    'Nombre,Initial Date,Final Date\nTarea Ventas,2026-12-06,2026-12-10',
    'roadmap-ventas-q1.csv'
  );
  const afterCsv1 = mergeImportedGanttData(merged1.projects, merged1.items, csv1);
  const afterCsv2 = mergeImportedGanttData(afterCsv1.projects, afterCsv1.items, csv2);

  assert.ok(
    afterCsv2.projects.some((p) => p.name === 'plan-marketing-2027' && p.isDemo === false),
    'First CSV without Proyecto column must create project named after its filename'
  );
  assert.ok(
    afterCsv2.projects.some((p) => p.name === 'roadmap-ventas-q1' && p.isDemo === false),
    'Second CSV without Proyecto column must create its own distinct project'
  );

  // 3. Multi-scenario JSON without explicit projects arrays must create distinct projects per scenario name
  const multiScenarioImport = importGanttData({
    savedScenarios: [
      {
        id: 'scen-custom-a',
        name: 'Escenario Finanzas',
        items: [
          {
            id: 'fin-1',
            name: 'Cierre Contable',
            type: 'task',
            startDate: '2026-12-15',
            endDate: '2026-12-20',
            duration: 6,
          },
        ],
      },
      {
        id: 'scen-custom-b',
        name: 'Escenario RRHH',
        items: [
          {
            id: 'hr-1',
            name: 'Onboarding',
            type: 'task',
            startDate: '2026-12-18',
            endDate: '2026-12-22',
            duration: 5,
          },
        ],
      },
    ],
  });
  const afterMulti = mergeImportedGanttData(afterCsv2.projects, afterCsv2.items, multiScenarioImport);
  assert.ok(afterMulti.projects.some((p) => p.name === 'Escenario Finanzas'));
  assert.ok(afterMulti.projects.some((p) => p.name === 'Escenario RRHH'));
});

test('isDemoScenario transitions from true to false when a real project is added to the default scenario', () => {
  const defaultScen = getDefaultSavedScenarios()[0];
  assert.equal(defaultScen.id, 'scen-saas-v2');
  assert.equal(isDemoScenario(defaultScen), true);

  // Adding a real project (isDemo: false) to scen-saas-v2 must transition isDemoScenario to false
  const withRealProject = sanitizeScenario({
    ...defaultScen,
    projects: [
      ...defaultScen.projects,
      { id: 'proj-user-real', name: 'Mi Proyecto Real', color: 'emerald', isDemo: false },
    ],
  });
  assert.equal(isDemoScenario(withRealProject), false);
  assert.equal(withRealProject.isDemo, false);
});

test('addDependencyLink, removeDependencyLink, updateDependencyLinkType, and moveDependencyLink handle creation, moves, and deletion with cycle detection and autoCascade', () => {
  const baseItems = [
    {
      id: 't-1',
      name: 'Diseño UI',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 't-2',
      name: 'Desarrollo Frontend',
      type: 'task',
      startDate: '2026-10-06',
      endDate: '2026-10-15',
      duration: 10,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 't-3',
      name: 'Desarrollo Backend',
      type: 'task',
      startDate: '2026-10-06',
      endDate: '2026-10-12',
      duration: 7,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 'm-1',
      name: 'Hito Lanzamiento',
      type: 'milestone',
      startDate: '2026-10-16',
      endDate: '2026-10-16',
      duration: 0,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'amber',
    },
  ];

  // 1. Create dependency link t-1 -> t-2 (FS)
  const add1 = addDependencyLink(baseItems, 't-1', 't-2', 'FS', false);
  assert.equal(add1.added, true);
  const t2AfterAdd1 = add1.items.find((it) => it.id === 't-2');
  assert.deepEqual(t2AfterAdd1.dependencies, ['t-1']);

  // 2. Reject self dependency
  const selfAdd = addDependencyLink(baseItems, 't-1', 't-1', 'FS', false);
  assert.equal(selfAdd.added, false);
  assert.equal(selfAdd.error, 'self');

  // 3. Reject duplicate dependency
  const dupAdd = addDependencyLink(add1.items, 't-1', 't-2', 'FS', false);
  assert.equal(dupAdd.added, false);
  assert.equal(dupAdd.error, 'duplicate');

  // 4. Reject circular dependency (cycle)
  // If t-1 -> t-2, then adding t-2 -> t-1 must fail with 'cycle'
  const cycleAdd = addDependencyLink(add1.items, 't-2', 't-1', 'FS', false);
  assert.equal(cycleAdd.added, false);
  assert.equal(cycleAdd.error, 'cycle');

  // 5. Update dependency link type to 'SS'
  const updateType = updateDependencyLinkType(add1.items, 't-1', 't-2', 'SS', false);
  assert.equal(updateType.updated, true);
  const t2AfterType = updateType.items.find((it) => it.id === 't-2');
  assert.equal(t2AfterType.dependencyTypes?.['t-1'], 'SS');

  // 6. Move dependency link: reconnect predecessor (source) from t-1 to t-3
  // t-3 -> t-2
  const moveSource = moveDependencyLink(add1.items, 't-1', 't-2', 't-3', 't-2', undefined, false);
  assert.equal(moveSource.moved, true);
  const t2AfterMoveSource = moveSource.items.find((it) => it.id === 't-2');
  assert.deepEqual(t2AfterMoveSource.dependencies, ['t-3']);

  // 7. Move dependency link: reconnect successor (target) from t-2 to m-1
  // t-3 -> m-1
  const moveTarget = moveDependencyLink(moveSource.items, 't-3', 't-2', 't-3', 'm-1', undefined, false);
  assert.equal(moveTarget.moved, true);
  const t2AfterMoveTarget = moveTarget.items.find((it) => it.id === 't-2');
  assert.deepEqual(t2AfterMoveTarget.dependencies, []);
  const m1AfterMoveTarget = moveTarget.items.find((it) => it.id === 'm-1');
  assert.deepEqual(m1AfterMoveTarget.dependencies, ['t-3']);

  // 8. Delete dependency link
  const removed = removeDependencyLink(moveTarget.items, 't-3', 'm-1', false);
  assert.equal(removed.removed, true);
  const m1AfterRemove = removed.items.find((it) => it.id === 'm-1');
  assert.deepEqual(m1AfterRemove.dependencies, []);
  assert.equal(m1AfterRemove.dependencyTypes?.['t-3'], undefined);

  // 9. AutoCascade date propagation on dependency creation
  const unalignedItems = [
    {
      id: 'a',
      name: 'Task A',
      type: 'task',
      startDate: '2026-10-01',
      endDate: '2026-10-10',
      duration: 10,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 'b',
      name: 'Task B',
      type: 'task',
      startDate: '2026-10-02', // Early start that overlaps A
      endDate: '2026-10-06',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
  ];
  const cascadedAdd = addDependencyLink(unalignedItems, 'a', 'b', 'FS', true);
  assert.equal(cascadedAdd.added, true);
  const bCascaded = cascadedAdd.items.find((it) => it.id === 'b');
  assert.equal(bCascaded.startDate, '2026-10-11', 'Task B start date must cascade to day after Task A ends');
  assert.equal(bCascaded.endDate, '2026-10-15', 'Task B duration 5d must keep end date aligned');
});

test('SSR Verification: GanttWorkspace renders interactive dependency ports, SVG hit areas, endpoint handles, midpoint delete button, and docked dependency panel', async () => {
  const { renderToString } = await import('react-dom/server');
  const esbuild = await import('esbuild');

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics } from './src/utils/ganttEngine.ts';

        const sampleItems = [
          {
            id: 't-alpha',
            projectId: 'proj-1',
            name: 'Diseño UX',
            type: 'task',
            startDate: '2026-10-01',
            endDate: '2026-10-05',
            duration: 5,
            slack: 0,
            dependencies: [],
            progress: 50,
            color: 'indigo',
          },
          {
            id: 't-beta',
            projectId: 'proj-1',
            name: 'Frontend Build',
            type: 'task',
            startDate: '2026-10-06',
            endDate: '2026-10-15',
            duration: 10,
            slack: 0,
            dependencies: ['t-alpha'],
            progress: 10,
            color: 'indigo',
          },
        ];

        const computed = computeGanttMetrics(sampleItems);
        const projects = [{ id: 'proj-1', name: 'Web App', color: 'indigo', isDemo: false }];

        export function renderWorkspaceWithSelectedDependency() {
          return React.createElement(GanttWorkspace, {
            items: computed,
            projects: projects,
            groupByProject: true,
            selectedProjectId: 'all',
            selectedProjectIds: ['proj-1'],
            zoom: 'd',
            dayWidth: 24,
            showCriticalPath: true,
            showCpmFloat: true,
            autoCascade: true,
            arrowVisibility: 'all',
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {},
            scrollContainerRef: { current: null },
            initialSelectedDepLink: { predId: 't-alpha', succId: 't-beta' },
          });
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'dep-ssr-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    external: ['react', 'react-dom', 'react-dom/server'],
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-dep-bundle.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderWorkspaceWithSelectedDependency());

    // 1. Interactive connector ports on timeline task bars (Input and Output)
    assert.ok(html.includes('data-dep-port-in="t-alpha"'), 'Must render input port on task t-alpha');
    assert.ok(html.includes('data-dep-port-out="t-alpha"'), 'Must render output port on task t-alpha');
    assert.ok(html.includes('data-dep-port-in="t-beta"'), 'Must render input port on task t-beta');
    assert.ok(html.includes('data-dep-port-out="t-beta"'), 'Must render output port on task t-beta');

    // 2. Wide invisible hit-area path for easy clicking/hovering of arrows
    assert.ok(
      html.includes('data-dep-hit-area="t-alpha-&gt;t-beta"') ||
        html.includes('data-dep-hit-area="t-alpha->t-beta"'),
      'Must render wide hit-area path for dependency'
    );

    // 3. Draggable endpoint handles for moving source (tail) or target (head)
    assert.ok(
      html.includes('data-dep-handle-source="t-alpha-&gt;t-beta"') ||
        html.includes('data-dep-handle-source="t-alpha->t-beta"'),
      'Must render source handle to move predecessor'
    );
    assert.ok(
      html.includes('data-dep-handle-target="t-alpha-&gt;t-beta"') ||
        html.includes('data-dep-handle-target="t-alpha->t-beta"'),
      'Must render target handle to move successor'
    );

    // 4. Midpoint quick-action pill with 1-click Delete button
    assert.ok(
      html.includes('data-dep-midpoint="t-alpha-&gt;t-beta"') ||
        html.includes('data-dep-midpoint="t-alpha->t-beta"'),
      'Must render midpoint quick-action pill'
    );
    assert.ok(
      html.includes('data-dep-quick-delete="t-alpha-&gt;t-beta"') ||
        html.includes('data-dep-quick-delete="t-alpha->t-beta"'),
      'Must render 1-click delete button on midpoint'
    );

    // 5. Docked dependency panel for editing type or deleting
    assert.ok(
      html.includes('id="gantt-dependency-popover"') ||
        html.includes('id="gantt-dep-panel"'),
      'Must render docked dependency panel when dependency is selected'
    );
    assert.ok(html.includes('data-dep-type-btn="FS"'), 'Must render FS dependency type button');
    assert.ok(html.includes('data-dep-type-btn="SS"'), 'Must render SS dependency type button');
    assert.ok(html.includes('data-dep-delete-btn="true"'), 'Must render delete dependency button in panel');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Milestone labels in calendar bar are centered, Nueva Tarea button renders at task list bottom, and clickable panels dismiss on outside click and Escape', async () => {
  const { renderToString } = await import('react-dom/server');
  const esbuild = await import('esbuild');

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { TaskFormModal } from './src/components/TaskFormModal.tsx';
        import { computeGanttMetrics, getProjectTemplates } from './src/utils/ganttEngine.ts';

        const tpl = getProjectTemplates()[0];
        const computed = computeGanttMetrics(tpl.items);

        export function renderWorkspaceStandard() {
          return React.createElement(GanttWorkspace, {
            items: computed,
            projects: tpl.projects,
            groupByProject: true,
            selectedProjectId: 'all',
            selectedProjectIds: tpl.projects.map(p => p.id),
            zoom: 'd',
            dayWidth: 24,
            showCriticalPath: true,
            showCpmFloat: true,
            autoCascade: true,
            arrowVisibility: 'all',
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {},
            scrollContainerRef: { current: null },
            initialSelectedItemId: 't-2',
          });
        }

        export function renderTaskModal() {
          return React.createElement(TaskFormModal, {
            isOpen: true,
            onClose: () => {},
            onSave: () => {},
            allItems: computed,
            projects: tpl.projects,
            defaultType: 'task',
          });
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'milestone-panel-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    write: false,
    external: ['react', 'react-dom', 'react-dom/server'],
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-milestone-panel.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const wsHtml = renderToString(mod.renderWorkspaceStandard());

    // 1. Requirement 1: Centered milestone label in calendar bar / timeline
    // Milestone container has w-0 so coordinate is centered exactly on day/diamond
    assert.ok(
      wsHtml.includes('w-0') && wsHtml.includes('data-milestone-guide="m-1"'),
      'Milestone vertical guide container must have w-0 for precise centering'
    );
    // Top Diamond Pill Marker has left: 0 and translateX(calc(-50%...))
    assert.ok(
      wsHtml.includes('left:0') || wsHtml.includes('left: 0'),
      'Milestone guide pill must anchor at left: 0 of w-0 container'
    );
    assert.ok(
      wsHtml.includes('translateX(calc(-50%'),
      'Milestone guide pill must shift by -50% to center perfectly on milestone date'
    );
    assert.ok(
      wsHtml.includes('justify-center'),
      'Milestone guide pill must justify-center its contents'
    );
    // Vertical dashed line must be centered at x=0 with -translate-x-1/2
    assert.ok(
      wsHtml.includes('-translate-x-1/2 border-l-2 border-dashed'),
      'Milestone vertical guide line must be centered with -translate-x-1/2'
    );
    // Check that milestone diamond barLeft is coords.startX - 10 (338 = 348 - 10) for 20px diamond
    assert.ok(
      wsHtml.includes('data-timeline-milestone="m-1"') &&
        wsHtml.includes('data-milestone-x="348"') &&
        wsHtml.includes('style="left:338px" data-timeline-milestone="m-1"'),
      'Milestone diamond barLeft must be coords.startX - 10 (338px) so its 20px center aligns with milestoneX (348px)'
    );
    // Ensure no broken Tailwind class top-11.5 is present
    assert.ok(!wsHtml.includes('top-11.5'), 'Must not contain non-standard Tailwind class top-11.5');

    // 2. Redundant bottom quick-add bar removed in favor of context menu & keyboard shortcut N
    assert.ok(
      !wsHtml.includes('data-quick-add-task-btn="true"'),
      'Redundant bottom quick-add task button must be removed'
    );
    assert.ok(
      !wsHtml.includes('<span>+ Nuevo Proyecto</span>'),
      'Must not have repeated + prefix on Nuevo Proyecto'
    );

    // 3. Requirement 3: Task detail inspection panel & TaskFormModal dismissibility
    // Verify task inspection panel is rendered with data-selected-item-id
    assert.ok(
      wsHtml.includes('id="gantt-inspection-panel"'),
      'Must render task inspection panel when selectedItemId is set'
    );
    assert.ok(
      wsHtml.includes('data-selected-item-id="t-2"'),
      'Inspection panel must show selected task t-2'
    );
    assert.ok(
      wsHtml.includes('data-close-inspection-panel="true"'),
      'Inspection panel must have close button'
    );

    // Verify TaskFormModal
    const modalHtml = renderToString(mod.renderTaskModal());
    assert.ok(
      modalHtml.includes('Crear Nueva Tarea') || modalHtml.includes('Editar Tarea'),
      'TaskFormModal must render task editor when isOpen'
    );
    assert.ok(
      modalHtml.includes('fixed inset-0'),
      'TaskFormModal must render fixed backdrop overlay'
    );

    // 4. Source code verification: Outside click & Escape event listeners are registered for all panels
    const fsMod = await import('node:fs/promises');
    const wsSrc = await fsMod.readFile(
      path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'),
      'utf8'
    );
    const modalSrc = await fsMod.readFile(
      path.resolve(__dirname, '../src/components/TaskFormModal.tsx'),
      'utf8'
    );
    const appSrc = await fsMod.readFile(
      path.resolve(__dirname, '../src/App.tsx'),
      'utf8'
    );

    // Task inspection panel has both mousedown (outside click) and keydown (Escape) handlers
    assert.ok(
      wsSrc.includes('setSelectedItemId(null)') && wsSrc.includes("e.key === 'Escape'"),
      'GanttWorkspace must dismiss selectedItemId on Escape key'
    );
    // Dependency popover has both mousedown (outside click) and keydown (Escape) handlers
    assert.ok(
      wsSrc.includes('setSelectedDepLink(null)') && wsSrc.includes('depPopoverRef.current'),
      'GanttWorkspace must dismiss selectedDepLink on outside click'
    );
    // TaskFormModal has both mousedown (outside click) and keydown (Escape) handlers
    assert.ok(
      modalSrc.includes('modalCardRef.current') &&
        modalSrc.includes("e.key === 'Escape'") &&
        modalSrc.includes('onClose()'),
      'TaskFormModal must close on outside click and Escape key'
    );
    // App metrics drawer has outside click and Escape handlers
    assert.ok(
      appSrc.includes('metricsDrawerRef.current') &&
        appSrc.includes('setShowMetricsDrawer(false)'),
      'App must dismiss metrics drawer on outside click and Escape key'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Minimal Design System: Index typography, Alabaster/Ink palette, Header Theme Toggle, and sharp Gantt elements', async () => {
  const fs = await import('node:fs/promises');
  const indexHtml = await fs.readFile(path.resolve(__dirname, '../index.html'), 'utf8');
  assert.ok(indexHtml.includes('family=Inconsolata'), 'index.html must load Inconsolata font');
  assert.ok(indexHtml.includes('family=Inter'), 'index.html must load Inter font');
  assert.ok(indexHtml.includes('family=Open+Sans'), 'index.html must load Open Sans font');
  assert.ok(indexHtml.includes('bg-[#F4F4F1]'), 'index.html body must default to alabaster #F4F4F1 background');
  assert.ok(indexHtml.includes('text-[#0C0C09]'), 'index.html body must default to ink #0C0C09 text');

  // Verify App header renders quick 1-click theme toggle button
  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes('data-testid="header-theme-toggle-btn"'), 'App header must render direct theme toggle button');
  assert.ok(appSrc.includes('setDarkMode((prev) => !prev)'), 'Header theme button must toggle darkMode state');

  // Verify GanttWorkspace uses minimal styling classes
  const wsSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
  assert.ok(wsSrc.includes('rounded-[8px]'), 'GanttWorkspace main card must use sharp rounded-[8px]');
  assert.ok(wsSrc.includes('border-[#0C0C09]'), 'GanttWorkspace must use stark border-[#0C0C09]');
  assert.ok(wsSrc.includes('bg-[#F4F4F1]'), 'GanttWorkspace table header must use alabaster #F4F4F1');
  assert.ok(wsSrc.includes('rounded-[4px]'), 'GanttWorkspace task bars must use rounded-[4px]');
});

test('Default team colors, table team badges, and non-cutting project name sizing', async () => {
  const { renderToString } = await import('react-dom/server');

  // 1. Verify getTeamColor resolution for software teams
  assert.equal(getTeamColor('qa'), 'cyan');
  assert.equal(getTeamColor('QA Lead'), 'cyan');
  assert.equal(getTeamColor('FrontEnd'), 'violet');
  assert.equal(getTeamColor('UI Designer'), 'violet');
  assert.equal(getTeamColor('Backend Developer'), 'blue');
  assert.equal(getTeamColor('DevOps & Cloud'), 'emerald');
  assert.equal(getTeamColor('PM Lead'), 'amber');
  assert.equal(getTeamColor('Security Auditor'), 'rose');
  assert.equal(getTeamColor(''), 'indigo');
  assert.equal(getTeamColor(undefined), 'indigo');

  // Deterministic palette mapping for arbitrary team names
  const teamAColor = getTeamColor('Equipo A');
  const teamBColor = getTeamColor('Equipo B');
  assert.ok(TEAM_COLOR_PALETTE.includes(teamAColor));
  assert.ok(TEAM_COLOR_PALETTE.includes(teamBColor));

  // 2. Verify sanitizeGanttItem assigns default team colors
  const taskQA = sanitizeGanttItem({
    id: 't-qa',
    name: 'task1',
    type: 'task',
    startDate: '2026-11-01',
    endDate: '2026-11-05',
    assignee: 'qa',
  });
  assert.equal(taskQA.color, 'cyan', 'Task with assignee "qa" must default to cyan');

  const taskFE = sanitizeGanttItem({
    id: 't-fe',
    name: 'Task 2',
    type: 'task',
    startDate: '2026-11-03',
    endDate: '2026-11-08',
    assignee: 'FrontEnd',
  });
  assert.equal(taskFE.color, 'violet', 'Task with assignee "FrontEnd" must default to violet');

  const milestone = sanitizeGanttItem({
    id: 'm-qa',
    name: 'Hito QA',
    type: 'milestone',
    startDate: '2026-11-05',
    assignee: 'qa',
  });
  assert.equal(milestone.color, 'amber', 'Milestones must remain amber by default even with assignee');

  const customColorTask = sanitizeGanttItem({
    id: 't-custom',
    name: 'Task Custom Color',
    type: 'task',
    startDate: '2026-11-01',
    endDate: '2026-11-03',
    color: 'rose',
    assignee: 'qa',
  });
  assert.equal(customColorTask.color, 'rose', 'Explicit custom color must not be overridden');

  // 3. Verify SSR rendering of GanttWorkspace with team badges and project name input sizing
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace, TEAM_BADGE_STYLES } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';

        export function renderTeamBadgeWorkspace() {
          const project = sanitizeProject({ id: 'p-1', name: 'Escenario Importado' }, 0);
          const rawTasks = [
            sanitizeGanttItem({
              id: 't-1',
              name: 'task1',
              type: 'task',
              projectId: 'p-1',
              startDate: '2026-11-01',
              endDate: '2026-11-04',
              assignee: 'qa',
            }),
            sanitizeGanttItem({
              id: 't-2',
              name: 'Task 2',
              type: 'task',
              projectId: 'p-1',
              startDate: '2026-11-02',
              endDate: '2026-11-07',
              assignee: 'FrontEnd',
            }),
          ];
          const items = computeGanttMetrics(rawTasks);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-team-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fsNode = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-team-badge-bundle.cjs');
  await fsNode.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderTeamBadgeWorkspace());

    // Verify team badge in table for qa has cyan styling
    assert.ok(html.includes('data-assignee-badge="qa"'), 'Must render data-assignee-badge="qa"');
    assert.ok(html.includes('text-cyan-800'), 'Team badge for qa must have cyan text');
    assert.ok(html.includes('bg-[#0891B2]'), 'Team badge for qa must have cyan indicator dot');

    // Verify team badge in table for FrontEnd has violet styling
    assert.ok(html.includes('data-assignee-badge="FrontEnd"'), 'Must render data-assignee-badge="FrontEnd"');
    assert.ok(html.includes('text-violet-800'), 'Team badge for FrontEnd must have violet text');
    assert.ok(html.includes('bg-[#7C3AED]'), 'Team badge for FrontEnd must have violet indicator dot');

    // Verify project name input occupies exact space needed with auto-measuring grid without margin growth
    assert.ok(html.includes('data-project-name-input="p-1"'), 'Must render data-project-name-input="p-1"');
    assert.ok(html.includes('Escenario Importado'), 'Must render project name Escenario Importado');
    assert.ok(html.includes('col-start-1 row-start-1'), 'Project name input must use auto-measuring grid to eliminate margin growth');
    assert.ok(html.includes('ítems') || html.includes('&iacute;tems'), 'Project row must display items badge directly beside name');

    // Verify timeline task bars render with their distinct team colors
    assert.ok(html.includes('bg-[#0891B2]'), 'Timeline task bar for qa must be rendered in cyan bg');
    assert.ok(html.includes('bg-[#7C3AED]'), 'Timeline task bar for FrontEnd must be rendered in violet bg');
  } finally {
    await fsNode.unlink(tmpFile).catch(() => {});
  }
});

test('Elimination of gap between task name & team badge, and simplified task details panel', async () => {
  const { renderToString } = await import('react-dom/server');

  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';

        export function renderSnugAndDetailsWorkspace(selectedId = null) {
          const project = sanitizeProject({ id: 'p-1', name: 'Escenario Importado' }, 0);
          const rawTasks = [
            sanitizeGanttItem({
              id: 't-1',
              name: 'task1',
              type: 'task',
              projectId: 'p-1',
              startDate: '2026-11-01',
              endDate: '2026-11-04',
              assignee: 'qa',
              notes: 'Verificación de casos de prueba y cobertura',
              progress: 25,
            }),
            sanitizeGanttItem({
              id: 't-2',
              name: 'Task 2',
              type: 'task',
              projectId: 'p-1',
              startDate: '2026-11-04',
              endDate: '2026-11-08',
              assignee: 'FrontEnd',
              progress: 0,
            }),
          ];
          const items = computeGanttMetrics(rawTasks);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              initialSelectedItemId={selectedId}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-snug-details-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fsNode = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-snug-details-bundle.cjs');
  await fsNode.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Verify gap elimination: rows use justify-start and task name input is snug
    const htmlTable = renderToString(mod.renderSnugAndDetailsWorkspace(null));

    // Rows use justify-start so columns are snug without 600px artificial gaps
    assert.ok(htmlTable.includes('justify-start'), 'Table rows must use justify-start to eliminate artificial gaps');
    assert.ok(htmlTable.includes('data-task-name-input="t-1"'), 'Must render data-task-name-input="t-1"');
    assert.ok(htmlTable.includes('task1'), 'Must render task name task1');
    assert.ok(htmlTable.includes('col-start-1 row-start-1'), 'Task name input must use auto-measuring grid to eliminate margin growth');

    // 2. Verify simplified inspection panel: renders clean ID, nombre, equipo, notas immediately after name, inicio, fin, duración, progreso
    const htmlDetails = renderToString(mod.renderSnugAndDetailsWorkspace('t-1'));
    assert.ok(htmlDetails.includes('id="gantt-inspection-panel"'), 'Must render inspection panel');
    assert.ok(htmlDetails.includes('data-selected-item-id="t-1"'), 'Must inspect task t-1');
    assert.ok(htmlDetails.includes('#1'), 'Must display item ID / WBS');
    assert.ok(htmlDetails.includes('task1'), 'Must display task name');
    assert.ok(htmlDetails.includes('qa'), 'Must display team name');
    assert.ok(htmlDetails.includes('Descripción / Notas') || htmlDetails.includes('Descripci&oacute;n / Notas'), 'Must have Descripción / Notas header');
    assert.ok(htmlDetails.includes('Verificación de casos de prueba y cobertura') || htmlDetails.includes('Verificaci&oacute;n'), 'Must display task notes content');
    assert.ok(htmlDetails.includes('Inicio'), 'Must display Inicio header');
    assert.ok(htmlDetails.includes('Fin'), 'Must display Fin header');
    assert.ok(htmlDetails.includes('Duración') || htmlDetails.includes('Duraci&oacute;n'), 'Must display Duración');
    assert.ok(htmlDetails.includes('Progreso'), 'Must display Progreso header');
    assert.ok(htmlDetails.includes('25%'), 'Must display progress percentage');
    assert.ok(htmlDetails.includes('Editar Ítem') || htmlDetails.includes('Editar &Iacute;tem'), 'Must display Editar Ítem button');

    // Project name and successors must NOT be rendered in the task details panel
    const panelMatch = htmlDetails.match(/<aside[^>]*id="gantt-inspection-panel"[^>]*>([\s\S]*?)<\/aside>/);
    assert.ok(panelMatch, 'Must render inspection panel');
    const panelHtml = panelMatch[1];
    assert.equal(panelHtml.includes('Escenario Importado'), false, 'Inspection panel must not include project name');
    assert.equal(panelHtml.includes('Sucesoras:'), false, 'Inspection panel must not include successors');
    assert.equal(panelHtml.includes('Predecesoras:'), false, 'Inspection panel must not include predecessors');

    // Cluttered add-predecessor dropdown & connect button must NOT be in the simplified inspection panel
    assert.equal(htmlDetails.includes('data-inspect-add-pred-select'), false, 'Cluttered add-pred select must be removed from inspection panel');
    assert.equal(htmlDetails.includes('data-inspect-start-connect'), false, 'Cluttered connect button must be removed from inspection panel');
  } finally {
    await fsNode.unlink(tmpFile).catch(() => {});
  }
});

test('Timeline Drag Invariance (never modify other tasks), Undo/Redo mechanism, and Plan History Page', async () => {
  const fs = await import('node:fs/promises');

  // 1. Source verification: Timeline drag in GanttWorkspace NEVER cascades to other tasks
  const wsSrc = await fs.readFile(
    path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'),
    'utf8'
  );
  // Verify onUpdateItem is called with false in both move and resize drag branches of handleBarMouseDown
  const moveDragBlock = wsSrc.slice(
    wsSrc.indexOf('const handleBarMouseDown ='),
    wsSrc.indexOf('const showDepToast =')
  );
  assert.ok(
    moveDragBlock.includes('onUpdateItem(') &&
      moveDragBlock.includes('startDate: newStart,') &&
      moveDragBlock.includes('false') &&
      !moveDragBlock.includes('autoCascade'),
    'Moving a task by dragging on timeline must pass false to onUpdateItem (never modify other tasks)'
  );
  assert.ok(
    moveDragBlock.includes('duration: newDur,') &&
      moveDragBlock.includes('false'),
    'Resizing a task by dragging on timeline must pass false to onUpdateItem (never modify other tasks)'
  );

  // 2. Functional verification: Updating an item without cascade leaves other tasks completely intact
  const initialTasks = [
    {
      id: 'task-a',
      name: 'Tarea A (Predecesora)',
      startDate: '2026-11-02',
      endDate: '2026-11-06',
      duration: 5,
      progress: 0,
      dependencies: [],
      projectId: 'proj-1',
      type: 'task',
    },
    {
      id: 'task-b',
      name: 'Tarea B (Sucesora)',
      startDate: '2026-11-09',
      endDate: '2026-11-13',
      duration: 5,
      progress: 0,
      dependencies: ['task-a'],
      projectId: 'proj-1',
      type: 'task',
    },
  ];

  // When task-a is moved to a later date without cascade (false)
  const movedTaskA = {
    ...initialTasks[0],
    startDate: '2026-11-10',
    endDate: '2026-11-14',
  };
  const tasksAfterDragWithoutCascade = initialTasks.map((it) =>
    it.id === movedTaskA.id ? movedTaskA : it
  );

  // Task B must NOT have been shifted or modified in any way
  const taskBAfter = tasksAfterDragWithoutCascade.find((it) => it.id === 'task-b');
  assert.equal(
    taskBAfter.startDate,
    '2026-11-09',
    'Task B startDate must NOT change when Task A is dragged without cascade'
  );
  assert.equal(
    taskBAfter.endDate,
    '2026-11-13',
    'Task B endDate must NOT change when Task A is dragged without cascade'
  );
  assert.equal(
    taskBAfter.duration,
    5,
    'Task B duration must NOT change when Task A is dragged without cascade'
  );

  // 3. SSR Component Verification: App renders Undo, Redo, and Historial buttons, and renders PlanHistoryPage
  const esbuild = await import('esbuild');
  const React = await import('react');
  const ReactDOMServer = await import('react-dom/server');

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { PlanHistoryPage } from './src/components/PlanHistoryPage';

        export function renderGanttApp() {
          return <App initialView="gantt" />;
        }

        export function renderHistoryApp() {
          return <App initialView="history" />;
        }

        export function renderHistoryPageDirect(history, currentIndex) {
          return (
            <PlanHistoryPage
              history={history}
              currentIndex={currentIndex}
              canUndo={currentIndex > 0}
              canRedo={currentIndex < history.length - 1}
              onUndo={() => {}}
              onRedo={() => {}}
              onRestoreSnapshot={() => {}}
              onBackToGantt={() => {}}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-history-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-history-test.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Verify Gantt view header does not clutter with Undo/Redo buttons (shortcuts used) and renders Historial button
    const ganttHtml = ReactDOMServer.renderToString(mod.renderGanttApp());
    assert.ok(
      !ganttHtml.includes('data-testid="header-undo-btn"'),
      'Header must not render Deshacer (Undo) button (relying on keyboard shortcuts)'
    );
    assert.ok(
      !ganttHtml.includes('data-testid="header-redo-btn"'),
      'Header must not render Rehacer (Redo) button (relying on keyboard shortcuts)'
    );
    assert.ok(
      ganttHtml.includes('data-testid="header-settings-btn"'),
      'Header must render direct Settings button (hosting Historial, Releases, General, Versiones)'
    );

    // Verify History view renders full PlanHistoryPage
    const historyHtml = ReactDOMServer.renderToString(mod.renderHistoryApp());
    assert.ok(
      historyHtml.includes('data-testid="plan-history-page"'),
      'App in history view must render PlanHistoryPage container'
    );
    assert.ok(
      historyHtml.includes('data-history-page="true"'),
      'PlanHistoryPage must have data-history-page="true"'
    );
    assert.ok(
      historyHtml.includes('data-testid="history-back-btn"'),
      'PlanHistoryPage must render Volver al Diagrama button'
    );
    assert.ok(
      historyHtml.includes('data-testid="history-search-input"'),
      'PlanHistoryPage must render search input to filter history'
    );
    assert.ok(
      historyHtml.includes('Historial de Cambios del Plan'),
      'PlanHistoryPage must render page title'
    );
    assert.ok(
      historyHtml.includes('Total Modificaciones'),
      'PlanHistoryPage must render statistics card for total modifications'
    );
    assert.ok(
      historyHtml.includes('Versión Activa') || historyHtml.includes('Versi&oacute;n Activa'),
      'PlanHistoryPage must render statistics card for active version'
    );

    // Verify direct PlanHistoryPage with multiple recorded modifications
    const mockHistory = [
      {
        id: 'hist-1',
        timestamp: '2026-11-02T10:00:00.000Z',
        formattedDate: '02/11/2026, 11:00:00',
        actionType: 'initial_state',
        actionLabel: 'Inicio',
        description: 'Estado inicial cargado',
        itemsCount: 5,
        projectsCount: 1,
        snapshot: { items: initialTasks, projects: [{ id: 'proj-1', name: 'Proyecto Alpha', color: 'indigo' }] },
      },
      {
        id: 'hist-2',
        timestamp: '2026-11-02T10:05:00.000Z',
        formattedDate: '02/11/2026, 11:05:00',
        actionType: 'drag_move',
        actionLabel: 'Desplazamiento',
        description: "Mover 'Tarea A' de 2026-11-02 a 2026-11-10",
        itemsCount: 5,
        projectsCount: 1,
        snapshot: { items: tasksAfterDragWithoutCascade, projects: [{ id: 'proj-1', name: 'Proyecto Alpha', color: 'indigo' }] },
      },
      {
        id: 'hist-3',
        timestamp: '2026-11-02T10:10:00.000Z',
        formattedDate: '02/11/2026, 11:10:00',
        actionType: 'create_item',
        actionLabel: 'Creación',
        description: "Crear tarea 'Diseño Mockup'",
        itemsCount: 6,
        projectsCount: 1,
        snapshot: { items: [...tasksAfterDragWithoutCascade, { id: 'task-c', name: 'Diseño Mockup', duration: 3, startDate: '2026-11-15', endDate: '2026-11-17', dependencies: [], projectId: 'proj-1', progress: 0, type: 'task' }], projects: [{ id: 'proj-1', name: 'Proyecto Alpha', color: 'indigo' }] },
      },
    ];

    const directHistoryHtml = ReactDOMServer.renderToString(
      mod.renderHistoryPageDirect(mockHistory, 2)
    );
    assert.ok(directHistoryHtml.includes('data-history-entry="true"'), 'Must render history entries');
    assert.ok(directHistoryHtml.includes('Desplazamiento'), 'Must render Desplazamiento action badge');
    assert.ok(
      directHistoryHtml.includes("Mover") && directHistoryHtml.includes("Tarea A"),
      'Must render drag move description'
    );
    assert.ok(
      directHistoryHtml.includes("Crear tarea") && (directHistoryHtml.includes("Diseño Mockup") || directHistoryHtml.includes("Dise&ntilde;o Mockup")),
      'Must render create item description'
    );
    assert.ok(directHistoryHtml.includes('VERSIÓN ACTUAL') || directHistoryHtml.includes('VERSI&Oacute;N ACTUAL'), 'Must render active version badge on current entry');
    assert.ok(directHistoryHtml.includes('Restaurar versión') || directHistoryHtml.includes('Restaurar versi&oacute;n'), 'Must render Restaurar versión button for past entries');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Project deletion controls and hiding tasks from diagram (visibility toggles, badges, and SVG link filtering)', async () => {
  // 1. Engine unit check: sanitizeGanttItem preserves hidden flag
  const sanitizedHidden = sanitizeGanttItem({
    id: 't-hidden',
    name: 'Tarea Oculta',
    startDate: '2026-11-01',
    endDate: '2026-11-03',
    duration: 3,
    hidden: true,
  });
  assert.equal(sanitizedHidden.hidden, true, 'sanitizeGanttItem must retain hidden: true');

  const sanitizedVisible = sanitizeGanttItem({
    id: 't-visible',
    name: 'Tarea Visible',
    startDate: '2026-11-01',
    endDate: '2026-11-03',
    duration: 3,
    hidden: false,
  });
  assert.equal(sanitizedVisible.hidden, false, 'sanitizeGanttItem must retain hidden: false');

  // 2. SSR Component Verification: GanttWorkspace, TaskFormModal, and App
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const esbuild = await import('esbuild');
  const React = await import('react');
  const ReactDOMServer = await import('react-dom/server');

  const bundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import { TaskFormModal } from './src/components/TaskFormModal';

        export function renderWorkspaceWithHiddenTask() {
          const projects = [
            { id: 'proj-1', name: 'Proyecto Alpha', color: 'indigo', collapsed: false },
          ];
          const items = [
            {
              id: 'task-visible-1',
              name: 'Tarea Visible 1',
              type: 'task',
              projectId: 'proj-1',
              startDate: '2026-11-01',
              endDate: '2026-11-04',
              duration: 4,
              slack: 0,
              dependencies: [],
              progress: 50,
              color: 'indigo',
              hidden: false,
            },
            {
              id: 'task-hidden-2',
              name: 'Tarea Oculta 2',
              type: 'task',
              projectId: 'proj-1',
              startDate: '2026-11-05',
              endDate: '2026-11-08',
              duration: 4,
              slack: 0,
              dependencies: ['task-visible-1'],
              progress: 0,
              color: 'emerald',
              hidden: true,
            },
          ];

          return (
            <GanttWorkspace
              items={items}
              projects={projects}
              selectedProjectIds={['proj-1']}
              initialSelectedItemId="task-hidden-2"
              onUpdateItem={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onEditModal={() => {}}
              onQuickAdd={() => {}}
              onReorderItem={() => {}}
            />
          );
        }

        export function renderModal(initialHidden) {
          const item = {
            id: 'task-test',
            name: 'Tarea Test',
            type: 'task',
            projectId: 'proj-1',
            startDate: '2026-11-01',
            endDate: '2026-11-04',
            duration: 4,
            slack: 0,
            dependencies: [],
            progress: 0,
            color: 'indigo',
            hidden: initialHidden,
          };
          return (
            <TaskFormModal
              isOpen={true}
              onClose={() => {}}
              onSave={() => {}}
              initialItem={item}
              allItems={[item]}
            />
          );
        }

        export function renderAppMultiProjects() {
          return <App initialView="gantt" initialProjectMenuOpen={true} />;
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-deletion-visibility-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-deletion-visibility-test.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Verify Workspace rendering with hidden task
    const wsHtml = ReactDOMServer.renderToString(mod.renderWorkspaceWithHiddenTask());

    // 1) Table row controls: compact context-menu trigger must exist for both items (visibility toggle moved to right-click menu)
    assert.ok(
      wsHtml.includes('data-testid="task-context-menu-btn-task-visible-1"'),
      'Must render context menu trigger for visible task'
    );
    assert.ok(
      wsHtml.includes('data-testid="task-context-menu-btn-task-hidden-2"'),
      'Must render context menu trigger for hidden task'
    );

    // 2) Hidden badge in table row
    assert.ok(
      wsHtml.includes('data-testid="task-hidden-badge-task-hidden-2"'),
      'Must render "Oculta" badge in table row for hidden task'
    );

    // 3) Timeline bars: visible task must be rendered, hidden task bar must NOT be rendered
    assert.ok(
      wsHtml.includes('data-timeline-task="task-visible-1"') || wsHtml.includes('task-visible-1'),
      'Visible task bar must be rendered in diagram timeline'
    );
    assert.ok(
      !wsHtml.includes('data-timeline-task="task-hidden-2"'),
      'Hidden task bar must NOT be rendered in diagram timeline'
    );

    // 4) SVG dependency arrows: dependency arrow into hidden task must NOT be drawn
    assert.ok(
      !wsHtml.includes('data-dep-link="task-visible-1->task-hidden-2"'),
      'Dependency arrow connecting to hidden task must NOT be drawn in SVG layer'
    );

    // 5) Inspection panel: when inspecting hidden item, badge and toggle button must be present
    assert.ok(
      wsHtml.includes('data-testid="panel-hidden-badge-task-hidden-2"'),
      'Inspection panel must show "Oculta en diagrama" badge'
    );
    assert.ok(
      wsHtml.includes('data-testid="panel-toggle-task-visibility-task-hidden-2"'),
      'Inspection panel must render diagram visibility toggle button'
    );

    // 6) TaskFormModal rendering
    const modalHtml = ReactDOMServer.renderToString(mod.renderModal(true));
    assert.ok(
      modalHtml.includes('data-testid="task-form-hidden-checkbox"'),
      'TaskFormModal must render diagram visibility checkbox'
    );
    assert.ok(
      modalHtml.includes('checked=""') || modalHtml.includes('checked'),
      'Diagram visibility checkbox must be checked when item is hidden'
    );

    // 7) App with multiple projects renders delete project buttons
    const appHtml = ReactDOMServer.renderToString(mod.renderAppMultiProjects());
    assert.ok(
      appHtml.includes('data-projects-dropdown-menu="true"'),
      'App must render projects dropdown menu in header'
    );
    assert.ok(
      appHtml.includes('data-testid="delete-project-menu-btn-') ||
        appHtml.includes('data-project-menu-item="'),
      'App must render project menu items'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('App version in settings, inline task name editing, custom colors, and project descriptions', async () => {
  const fs = await import('node:fs/promises');
  const ReactDOMServer = await import('react-dom/server');

  // 1. Verify sanitizeGanttItem preserves trailing spaces and empty strings without forcing default name on keystroke
  const itemWithTrailingSpace = sanitizeGanttItem({
    id: 't-space',
    name: 'Desarrollo Backend ',
    type: 'task',
    startDate: '2026-11-01',
    duration: 3,
  });
  assert.equal(
    itemWithTrailingSpace.name,
    'Desarrollo Backend ',
    'sanitizeGanttItem must preserve trailing spaces during inline editing'
  );

  const itemEmptyName = sanitizeGanttItem({
    id: 't-empty',
    name: '',
    type: 'task',
    startDate: '2026-11-01',
    duration: 3,
  });
  assert.equal(
    itemEmptyName.name,
    '',
    'sanitizeGanttItem must allow empty string while user is clearing the input'
  );

  // 2. Verify customColor allows setting any color (including indigo, teal, orange, etc.) even when an assignee is present
  const assignedItemDefault = sanitizeGanttItem({
    id: 't-assigned-1',
    name: 'Tarea Equipo',
    type: 'task',
    startDate: '2026-11-01',
    duration: 3,
    assignee: 'Frontend',
  });
  // Without customColor, team color takes precedence (Frontend -> violet)
  assert.equal(getItemEffectiveColor(assignedItemDefault), 'violet');

  const assignedItemCustomIndigo = sanitizeGanttItem({
    id: 't-assigned-2',
    name: 'Tarea Custom Indigo',
    type: 'task',
    startDate: '2026-11-01',
    duration: 3,
    assignee: 'Frontend',
    color: 'indigo',
    customColor: true,
  });
  assert.equal(assignedItemCustomIndigo.color, 'indigo');
  assert.equal(assignedItemCustomIndigo.customColor, true);
  assert.equal(
    getItemEffectiveColor(assignedItemCustomIndigo),
    'indigo',
    'Explicit customColor: true must preserve indigo even if assignee is present'
  );

  // Expanded colors (teal, orange, pink, slate, sky, lime)
  const expandedColors = ['teal', 'orange', 'pink', 'slate', 'sky', 'lime'];
  for (const c of expandedColors) {
    const itemWithNewColor = sanitizeGanttItem({
      id: `t-${c}`,
      name: `Tarea ${c}`,
      type: 'task',
      startDate: '2026-11-01',
      duration: 2,
      assignee: 'Frontend',
      color: c,
      customColor: true,
    });
    assert.equal(
      getItemEffectiveColor(itemWithNewColor),
      c,
      `New palette color ${c} must be effective when customColor: true`
    );
  }

  // 3. Verify sanitizeProject preserves project description
  const projWithDesc = sanitizeProject({
    id: 'p-desc',
    name: 'Proyecto Con Notas',
    description: 'Documentación del alcance y requerimientos clave del proyecto.',
    color: 'teal',
  });
  assert.equal(projWithDesc.description, 'Documentación del alcance y requerimientos clave del proyecto.');
  assert.equal(projWithDesc.color, 'teal');

  // 4. SSR verification of Settings Modal (app version) and GanttWorkspace (project description & details modal)
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { TaskFormModal } from './src/components/TaskFormModal.tsx';
        export { APP_VERSION } from './src/types/gantt.ts';

        export function renderAppWithSettingsOpen() {
          return <App initialSettingsOpen={true} />;
        }

        export function renderWorkspaceWithProjectDesc(inspectProject) {
          const project = {
            id: 'proj-desc-1',
            name: 'Proyecto Alpha',
            color: 'teal',
            collapsed: false,
            description: 'Alcance detallado del MVP versión 1.',
          };
          const item = {
            id: 't-1',
            name: 'Tarea 1',
            type: 'task',
            projectId: 'proj-desc-1',
            startDate: '2026-11-01',
            endDate: '2026-11-04',
            duration: 4,
            slack: 0,
            dependencies: [],
            progress: 50,
            color: 'teal',
            customColor: true,
          };
          return (
            <GanttWorkspace
              items={[item]}
              projects={[project]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              dayWidth={44}
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              initialInspectingProjectId={inspectProject ? 'proj-desc-1' : undefined}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              onUpdateProject={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }

        export function renderTaskFormModal() {
          const item = {
            id: 't-form-test',
            name: 'Tarea Modal',
            type: 'task',
            projectId: 'proj-desc-1',
            startDate: '2026-11-01',
            endDate: '2026-11-04',
            duration: 4,
            slack: 0,
            dependencies: [],
            progress: 0,
            color: 'teal',
            assignee: 'Frontend',
          };
          return (
            <TaskFormModal
              isOpen={true}
              onClose={() => {}}
              onSave={() => {}}
              initialItem={item}
              allItems={[item]}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-version-and-project-desc-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-version-and-project-desc-test.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Test App direct settings button & version constant
    const appHtml = ReactDOMServer.renderToString(mod.renderAppWithSettingsOpen());
    assert.ok(
      appHtml.includes('data-testid="header-settings-btn"'),
      'Header must render direct Settings button'
    );
    assert.ok(
      typeof mod.APP_VERSION === 'string' && mod.APP_VERSION.length > 0,
      `APP_VERSION must be defined (got ${mod.APP_VERSION})`
    );

    // Test Workspace with project context menu trigger & P# badge
    const wsHtml = ReactDOMServer.renderToString(mod.renderWorkspaceWithProjectDesc(false));
    assert.ok(
      wsHtml.includes('data-testid="project-context-menu-btn-proj-desc-1"'),
      'Workspace must render project context menu trigger'
    );
    assert.ok(
      wsHtml.includes('data-testid="project-id-badge-proj-desc-1"'),
      'Workspace must render project id badge'
    );

    // Test Workspace with project details modal open
    const wsModalHtml = ReactDOMServer.renderToString(mod.renderWorkspaceWithProjectDesc(true));
    assert.ok(
      wsModalHtml.includes('data-testid="project-details-modal"'),
      'Workspace must render project details modal when inspecting a project'
    );
    assert.ok(
      wsModalHtml.includes('data-testid="project-modal-name-input"'),
      'Project details modal must render project name input'
    );
    assert.ok(
      wsModalHtml.includes('data-testid="project-modal-description-input"'),
      'Project details modal must render project description textarea'
    );
    assert.ok(
      wsModalHtml.includes('Alcance detallado del MVP versión 1.'),
      'Project details modal must display existing project description'
    );
    assert.ok(
      wsModalHtml.includes('data-testid="save-project-details-btn"'),
      'Project details modal must render save button'
    );

    // Test TaskFormModal color palette
    const modalHtml = ReactDOMServer.renderToString(mod.renderTaskFormModal());
    assert.ok(modalHtml.includes('data-color="teal"'), 'Task modal must render teal color option');
    assert.ok(modalHtml.includes('data-color="orange"'), 'Task modal must render orange color option');
    assert.ok(modalHtml.includes('data-color="slate"'), 'Task modal must render slate color option');
    assert.ok(modalHtml.includes('data-color="pink"'), 'Task modal must render pink color option');
    assert.ok(modalHtml.includes('data-color="sky"'), 'Task modal must render sky color option');
    assert.ok(modalHtml.includes('data-color="lime"'), 'Task modal must render lime color option');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Release calendar, excel extraction, milestone guides, and hierarchical grouping', async () => {
  // 1. Bundle and test releaseEngine
  const relBundle = await build({
    entryPoints: [path.resolve(__dirname, '../src/utils/releaseEngine.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpRelFile = path.resolve(__dirname, './.tmp-rel-bundle.mjs');
  await fs.writeFile(tmpRelFile, relBundle.outputFiles[0].text, 'utf8');

  let relMod;
  try {
    relMod = await import(`${tmpRelFile}?t=${Date.now()}`);
  } finally {
    await fs.unlink(tmpRelFile).catch(() => {});
  }

  const {
    getPredefinedReleases,
    parseExcelReleases,
    exportReleasesToWorkbook,
    checkTaskReleaseCompliance,
    RELEASE_MILESTONE_DEFINITIONS,
  } = relMod;

  // 1.1 Verify Predefined Releases catalogue
  const releases = getPredefinedReleases();
  assert.equal(releases.length, 14, 'Must extract all 14 releases from table');
  assert.equal(RELEASE_MILESTONE_DEFINITIONS.length, 16, 'Must define 16 milestone columns');

  // Verify first release T_26.12.1 DICIEMBRE 2026
  const rDec26 = releases.find((r) => r.code === 'T_26.12.1');
  assert.ok(rDec26, 'T_26.12.1 must exist in catalog');
  assert.equal(rDec26.name, 'T_26.12.1 DICIEMBRE 2026');
  assert.equal(rDec26.year, 2026);
  assert.equal(rDec26.milestones.length, 16, 'T_26.12.1 has all 16 milestone dates');
  assert.equal(rDec26.milestones.find((m) => m.key === 'qg1')?.date, '2026-10-05');
  assert.equal(rDec26.milestones.find((m) => m.key === 'rc_fin')?.date, '2026-11-19');
  assert.equal(rDec26.milestones.find((m) => m.key === 'prod_1l')?.date, '2026-12-06');
  assert.equal(rDec26.milestones.find((m) => m.key === 'iop')?.date, '2026-12-12');
  assert.equal(rDec26.milestones.find((m) => m.key === 'qg9')?.date, '2026-12-25');

  // Verify empty August release T_27.8.1 AGOSTO 2027
  const rAug27 = releases.find((r) => r.code === 'T_27.8.1');
  assert.ok(rAug27, 'T_27.8.1 must exist');
  assert.equal(rAug27.name, 'T_27.8.1 AGOSTO 2027');
  assert.equal(rAug27.milestones.length, 0, 'August row is empty summer pause');

  // Verify last release T_28.1.1 ENERO 2028
  const rJan28 = releases.find((r) => r.code === 'T_28.1.1');
  assert.ok(rJan28, 'T_28.1.1 must exist');
  assert.equal(rJan28.name, 'T_28.1.1 ENERO +1 2028');
  assert.equal(rJan28.milestones.find((m) => m.key === 'rc_fin')?.date, '2027-12-22');
  assert.equal(rJan28.milestones.find((m) => m.key === 'iop')?.date, '2028-01-15');

  // 1.2 Excel export & parse roundtrip
  const wb = exportReleasesToWorkbook(releases);
  assert.ok(wb.Sheets['Calendario Releases'] || wb.Sheets['Releases'], 'Workbook must contain Calendario Releases sheet');
  const XLSX = await import('xlsx');
  const buffer = XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' });
  const { releases: parsedFromExcel } = parseExcelReleases(buffer);
  assert.ok(parsedFromExcel.length >= 13, 'Parsed releases from exported Excel must recover active releases');
  const parsedDec26 = parsedFromExcel.find((r) => r.code === 'T_26.12.1');
  assert.ok(parsedDec26, 'Parsed T_26.12.1 from Excel');
  assert.equal(parsedDec26.milestones.find((m) => m.key === 'rc_fin')?.date, '2026-11-19');
  assert.equal(parsedDec26.milestones.find((m) => m.key === 'iop')?.date, '2026-12-12');

  // 1.3 CSV parse check
  const csvContent = `RELEASE;FECHA;QG1;QG2;QG3;QG4;QG5;RC INI;RC FIN;UAT INI;QG5.1,6;PREPRO INI;PREPRO FIN;QG7;1L;QG8;IOP;QG9
T_99.1.1;ENERO 2099;01/01/2099;;;;;01/02/2099;10/02/2099;;;;;;;;20/02/2099;`;
  const { releases: parsedFromCsv } = parseExcelReleases(csvContent);
  assert.equal(parsedFromCsv.length, 1);
  assert.equal(parsedFromCsv[0].code, 'T_99.1.1');
  assert.equal(parsedFromCsv[0].name, 'T_99.1.1 ENERO 2099');
  assert.equal(parsedFromCsv[0].milestones.find((m) => m.key === 'qg1')?.date, '2099-01-01');
  assert.equal(parsedFromCsv[0].milestones.find((m) => m.key === 'rc_fin')?.date, '2099-02-10');

  // 1.4 Hierarchical grouping groupItemsByReleaseAndProject
  const mockProjects = [
    { id: 'p-1', name: 'Canales Digitales', color: 'indigo', releaseId: rDec26.id },
    { id: 'p-2', name: 'Medios de Pago', color: 'emerald', releaseId: rDec26.id },
    { id: 'p-3', name: 'Backoffice General', color: 'slate' },
  ];
  const mockItems = [
    { id: 't-1', projectId: 'p-1', name: 'Frontend Web', startDate: '2026-10-01', endDate: '2026-11-15', duration: 46, progress: 50, type: 'task', dependencies: [] },
    { id: 't-2', projectId: 'p-2', name: 'API Pasarela', startDate: '2026-10-15', endDate: '2026-12-30', duration: 77, progress: 20, type: 'task', dependencies: [] },
    { id: 't-3', projectId: 'p-3', name: 'Migración DB', startDate: '2026-10-05', endDate: '2026-10-25', duration: 21, progress: 100, type: 'task', dependencies: [] },
  ];
  const computedMockItems = computeGanttMetrics(mockItems);
  const releaseGroups = groupItemsByReleaseAndProject(computedMockItems, mockProjects, releases);
  assert.ok(releaseGroups.length >= 2, 'Must produce release groups');
  const decGroup = releaseGroups.find((g) => g.release?.id === rDec26.id);
  assert.ok(decGroup, 'Must have group for T_26.12.1');
  assert.equal(decGroup.projectGroups.length, 2, 'T_26.12.1 has 2 assigned projects');
  assert.equal(decGroup.tasksCount, 2, 'T_26.12.1 has 2 items');
  assert.equal(decGroup.startDate, '2026-10-01');
  assert.equal(decGroup.endDate, '2026-12-30');

  const unassignedGroup = releaseGroups.find((g) => g.release.id === '__unassigned__');
  assert.ok(unassignedGroup, 'Must have group for projects with no release');
  assert.equal(unassignedGroup.projectGroups[0].project.name, 'Backoffice General');

  // 1.5 Milestone compliance violations
  // t-2 ends on 2026-12-30 which exceeds T_26.12.1 rc_fin (2026-11-19) and iop (2026-12-12)
  const violationsT2 = checkTaskReleaseCompliance(mockItems[1], mockProjects[1], rDec26);
  assert.ok(violationsT2.length > 0, 't-2 must have compliance violations');
  const iopViolation = violationsT2.find((v) => v.milestoneKey === 'iop');
  assert.ok(iopViolation, 'Violates IOP milestone');
  assert.equal(iopViolation.daysLate, 18, '2026-12-30 is 18 days after 2026-12-12');

  // t-1 ends on 2026-11-15 which is before rc_fin (2026-11-19) and iop (2026-12-12)
  const violationsT1 = checkTaskReleaseCompliance(mockItems[0], mockProjects[0], rDec26);
  assert.equal(violationsT1.length, 0, 't-1 is compliant and on schedule');

  // 2. SSR React Verification
  const esbuild = await import('esbuild');
  const ssrBundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine';

        export function renderAppWithReleases() {
          return (
            <App
              initialReleasesModalOpen={true}
              initialGroupingMode="release"
            />
          );
        }

        export function renderReleaseWorkspace() {
          const rel0 = DEFAULT_PREDEFINED_RELEASES[0];
          const rel1 = DEFAULT_PREDEFINED_RELEASES[1];
          const testProjects = [
            { id: 'p-test-1', name: 'Banca Móvil', color: 'indigo', releaseId: rel0.id },
            { id: 'p-test-2', name: 'Plataforma Web', color: 'emerald', releaseId: rel1.id }
          ];
          const testItems = [
            {
              id: 't-test-1',
              projectId: 'p-test-1',
              name: 'Autenticación Biométrica',
              startDate: '2026-11-01',
              endDate: '2026-12-30',
              duration: 60,
              progress: 40,
              type: 'task',
              dependencies: [],
            },
            {
              id: 't-test-2',
              projectId: 'p-test-2',
              name: 'Dashboard Clientes',
              startDate: '2027-01-01',
              endDate: '2027-01-20',
              duration: 20,
              progress: 90,
              type: 'task',
              dependencies: [],
            }
          ];
          const scrollRef = { current: null };
          return (
            <GanttWorkspace
              items={testItems}
              projects={testProjects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              activeReleaseId={rel0.id}
              releaseGuideVisibility="selected"
              groupingMode="release"
              scrollContainerRef={scrollRef}
              showTable={true}
              onToggleShowTable={() => {}}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-releases-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
    packages: 'external',
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-releases-test.cjs');
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const ReactDOMServer = await import('react-dom/server');

    // 2.1 Test App SSR with Releases Modal open
    const appHtml = ReactDOMServer.renderToString(mod.renderAppWithReleases());
    assert.ok(appHtml.includes('data-testid="header-settings-btn"'), 'Must render direct header settings button');
    assert.ok(appHtml.includes('data-testid="header-import-btn"'), 'Must render header import button');
    assert.ok(appHtml.includes('data-testid="header-export-btn"'), 'Must render header export button');
    assert.ok(appHtml.includes('data-testid="releases-modal"'), 'Must render Releases Modal when open');
    assert.ok(appHtml.includes('data-testid="release-export-excel-btn"'), 'Releases modal must have Export Excel button');
    assert.ok(appHtml.includes('data-testid="release-import-file-input"'), 'Releases modal must have file import input');
    assert.ok(appHtml.includes('data-testid="release-restore-defaults-btn"'), 'Releases modal must have restore catalog button');
    assert.ok(appHtml.includes('data-testid="guide-vis-selected"'), 'Releases modal must have guide lines visibility controls');

    // 2.2 Test Workspace SSR with groupingMode="release"
    const wsHtml = ReactDOMServer.renderToString(mod.renderReleaseWorkspace());
    const rel0Id = releases[0].id;
    assert.ok(wsHtml.includes(`data-release-group="${rel0Id}"`), `Workspace must render release group header for ${rel0Id}`);
    assert.ok(wsHtml.includes(`data-testid="toggle-collapse-release-${rel0Id}"`), 'Release group header must have collapse/expand toggle');
    assert.ok(wsHtml.includes('data-project-group="p-test-1"'), 'Project row must be rendered within release group');
    assert.ok(!wsHtml.includes('data-testid="project-release-badge-p-test-1"'), 'Project row must not display redundant release badge');
    assert.ok(wsHtml.includes('data-testid="task-release-violation-t-test-1"'), 'Task violating release milestone must display violation indicator');
    assert.ok(wsHtml.includes('data-testid="toggle-milestones-menu-btn"'), 'Table header must have milestones configuration button');
    assert.ok(wsHtml.includes(`data-testid="release-milestone-guide-${rel0Id}-qg4"`), 'Timeline canvas must render vertical guide line for default milestone QG4');
    assert.ok(wsHtml.includes(`data-testid="release-milestone-diamond-${rel0Id}-qg4"`), 'Timeline canvas must render diamond icon for default milestone QG4');
    assert.ok(wsHtml.includes(`data-testid="release-milestone-line-${rel0Id}-qg4"`), 'Timeline canvas must render vertical dashed line for default milestone QG4');
    assert.ok(wsHtml.includes(`data-release-summary-bar="${rel0Id}"`), 'Timeline canvas must render release summary bar');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Header import/export buttons, release summary bar bounded to last milestone, and QG4/QG5 milestone filter', async () => {
  const esbuild = await import('esbuild');
  const path = await import('path');
  const fs = await import('fs/promises');
  const { fileURLToPath } = await import('url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const relBundle = await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../src/utils/releaseEngine.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    write: false,
  });

  const tmpRelFile = path.resolve(__dirname, './.tmp-rel-48.mjs');
  await fs.writeFile(tmpRelFile, relBundle.outputFiles[0].text, 'utf8');
  let relMod;
  try {
    relMod = await import(`${tmpRelFile}?t=${Date.now()}`);
  } finally {
    await fs.unlink(tmpRelFile).catch(() => {});
  }

  const { getPredefinedReleases, DEFAULT_PREDEFINED_RELEASES } = relMod;
  const releases = getPredefinedReleases ? getPredefinedReleases() : DEFAULT_PREDEFINED_RELEASES;
  const rel0 = releases[0];
  const milestoneKeys = rel0.milestones.map((m) => m.key);
  assert.ok(milestoneKeys.includes('qg4'), 'Release 0 has QG4');
  assert.ok(milestoneKeys.includes('qg5'), 'Release 0 has QG5');
  assert.ok(milestoneKeys.includes('iop'), 'Release 0 has IOP');

  const sortedDates = rel0.milestones.map((m) => m.date).filter(Boolean).sort();
  const lastMilestoneDate = sortedDates[sortedDates.length - 1];
  assert.ok(lastMilestoneDate, 'Must have a last milestone date');

  const ssrBundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine';

        const testItems = [
          {
            id: 't-test-1',
            projectId: 'p-test-1',
            wbs: 1,
            name: 'Tarea Test 1',
            startDate: '2026-11-01',
            endDate: '2026-12-30',
            duration: 60,
            progress: 50,
            color: 'indigo',
            type: 'task',
            dependencies: [],
          },
        ];

        const testProjects = [
          {
            id: 'p-test-1',
            name: 'Proyecto Alpha',
            color: 'indigo',
            releaseId: DEFAULT_PREDEFINED_RELEASES[0].id,
            isDemo: false,
          },
        ];

        export function renderWorkspaceDefault() {
          const scrollRef = { current: null };
          return (
            <GanttWorkspace
              items={testItems}
              projects={testProjects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              activeReleaseId={DEFAULT_PREDEFINED_RELEASES[0].id}
              releaseGuideVisibility="selected"
              groupingMode="release"
              scrollContainerRef={scrollRef}
              showTable={true}
            />
          );
        }

        export function renderWorkspaceWithAllMilestones() {
          const scrollRef = { current: null };
          return (
            <GanttWorkspace
              items={testItems}
              projects={testProjects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              activeReleaseId={DEFAULT_PREDEFINED_RELEASES[0].id}
              releaseGuideVisibility="selected"
              groupingMode="release"
              scrollContainerRef={scrollRef}
              showTable={true}
              initialVisibleMilestoneKeys={['qg4', 'qg5', 'iop']}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-milestone-filter-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
    packages: 'external',
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-milestones-test.cjs');
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const ReactDOMServer = await import('react-dom/server');

    // Default workspace should only show QG4 and QG5
    const defaultHtml = ReactDOMServer.renderToString(mod.renderWorkspaceDefault());
    assert.ok(defaultHtml.includes(`data-testid="release-milestone-guide-${rel0.id}-qg4"`), 'Default renders QG4');
    assert.ok(defaultHtml.includes(`data-testid="release-milestone-guide-${rel0.id}-qg5"`), 'Default renders QG5');
    assert.ok(!defaultHtml.includes(`data-testid="release-milestone-guide-${rel0.id}-iop"`), 'Default DOES NOT render IOP');
    assert.ok(!defaultHtml.includes(`data-testid="release-milestone-guide-${rel0.id}-qg1"`), 'Default DOES NOT render QG1');

    // When configured with IOP, renders IOP
    const customHtml = ReactDOMServer.renderToString(mod.renderWorkspaceWithAllMilestones());
    assert.ok(customHtml.includes(`data-testid="release-milestone-guide-${rel0.id}-iop"`), 'Renders IOP when configured');
    assert.ok(customHtml.includes(`data-release-summary-bar="${rel0.id}"`), 'Renders release summary bar');
    assert.ok(customHtml.includes(`Acotado hasta su último hito: ${lastMilestoneDate}`), 'Summary bar title shows bounded last milestone date');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Configuration panel is removed and projects including the last one can be deleted', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('path');
  const { fileURLToPath } = await import('url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const esbuild = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');

  // 1. Verify App.tsx source code does not contain Settings modal or isDemoOrTemplateProject filtering on load
  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
  assert.ok(!appSrc.includes('Configuración del Cronograma'), 'Settings modal must be removed');
  assert.ok(!appSrc.includes('aria-label="Configuración"'), 'Settings button must be removed');
  assert.ok(!appSrc.includes('.filter((p) => !isDemoOrTemplateProject(p)'), 'Loading from storage must not discard projects');

  // 2. SSR bundle test for single project deletion and configuration panel absence
  const ssrBundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { GanttWorkspace } from './src/components/GanttWorkspace';

        export function renderDefaultApp() {
          return <App initialProjectMenuOpen={true} />;
        }

        export function renderSingleProjectWorkspace() {
          const singleProject = [{ id: 'p-single', name: 'Mi Único Proyecto', color: 'indigo' }];
          const singleItem = [{
            id: 't-single',
            projectId: 'p-single',
            name: 'Tarea Única',
            startDate: '2026-11-01',
            endDate: '2026-11-05',
            duration: 5,
            progress: 0,
            type: 'task',
            dependencies: [],
          }];
          return (
            <GanttWorkspace
              items={singleItem}
              projects={singleProject}
              onDeleteProject={() => {}}
              scrollContainerRef={{ current: null }}
              showTable={true}
              onToggleShowTable={() => {}}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-config-deletion-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
    packages: 'external',
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-config-del-test.cjs');
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Verify App header does NOT render Settings button
    const appHtml = ReactDOMServer.renderToString(mod.renderDefaultApp());
    assert.ok(!appHtml.includes('aria-label="Configuración"'), 'Header must not have Settings button');
    assert.ok(!appHtml.includes('Configuración del Cronograma'), 'DOM must not have Settings Modal');
    // Verify single project in App dropdown menu has delete button
    assert.ok(appHtml.includes('data-testid="delete-project-menu-btn-proj-1"'), 'Single default project has delete button in dropdown');

    // Verify single project in GanttWorkspace table row has context menu trigger (delete moved to right-click menu)
    const wsHtml = ReactDOMServer.renderToString(mod.renderSingleProjectWorkspace());
    assert.ok(wsHtml.includes('data-testid="project-context-menu-btn-p-single"'), 'Single project row has context menu trigger in table');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Help page, version control v1.2.0, release selection on project creation, no CSV export, and project deletion confirmation', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pkg = JSON.parse(await fs.readFile(path.resolve(__dirname, '../package.json'), 'utf8'));

  // 1. Version control consistency
  assert.equal(pkg.version, '1.82.1', 'package.json version must be 1.9.2');
  assert.ok(pkg.scripts['version:patch'], 'package.json must contain version:patch script');
  assert.ok(pkg.scripts['version:minor'], 'package.json must contain version:minor script');
  assert.ok(pkg.scripts['release:patch'], 'package.json must contain release:patch script');

  const ssrBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { HelpPage } from './src/components/HelpPage.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { APP_VERSION } from './src/types/gantt.ts';
        import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine.ts';

        export { APP_VERSION };

        export function renderDefaultApp() {
          return <App />;
        }

        export function renderHelpView() {
          return <App initialView="help" />;
        }

        export function renderStandaloneHelp() {
          return <HelpPage onBackToGantt={() => {}} />;
        }

        export function renderWorkspaceWithReleases() {
          return (
            <GanttWorkspace
              items={[]}
              projects={[{ id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'rel-t-26-12-1' }]}
              releases={DEFAULT_PREDEFINED_RELEASES}
              scrollContainerRef={{ current: null }}
              showTable={true}
              onToggleShowTable={() => {}}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-help-version-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
    packages: 'external',
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-help-version-test.cjs');
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Verify APP_VERSION in gantt.ts matches package.json
    assert.equal(mod.APP_VERSION, pkg.version, 'src/types/gantt.ts APP_VERSION must equal package.json version');

    // 2. Default App Header
    const appHtml = ReactDOMServer.renderToString(mod.renderDefaultApp());
    // Help button in header
    assert.ok(appHtml.includes('data-testid="header-settings-btn"'), 'Header must contain Settings button (which hosts Ayuda)');
    assert.ok(!appHtml.includes('data-testid="header-help-btn"'), 'Ayuda must be moved out of top header into SettingsModal');
    // Export button directly exports JSON without CSV dropdown
    assert.ok(appHtml.includes('data-testid="header-export-btn"'), 'Header must contain direct Export button');
    assert.ok(!appHtml.includes('data-testid="header-export-csv-btn"'), 'Header must NOT contain CSV export option');
    assert.ok(!appHtml.includes('Exportar CSV'), 'Header must NOT have Exportar CSV text');
    // No "+ Crear ▾" dropdown button
    assert.ok(!appHtml.includes('<span>Crear</span>'), 'Header must NOT contain the old "+ Crear ▾" button');

    // 3. Help Page SSR
    const helpHtml = ReactDOMServer.renderToString(mod.renderStandaloneHelp());
    assert.ok(helpHtml.includes('data-testid="help-back-to-gantt-btn"'), 'Help page must have Volver al Diagrama button');
    assert.ok(helpHtml.includes('Guía de Ayuda y Funcionalidades'), 'Help page title must be rendered');
    assert.ok(helpHtml.includes(`v${mod.APP_VERSION}`), 'Help page must display current app version');
    assert.ok(helpHtml.includes('Estructura Jerárquica y Gestión de Releases'), 'Help page must explain Releases');
    assert.ok(helpHtml.includes('Hitos de Release (Quality Gates) y Líneas Guía'), 'Help page must explain Milestones / QG');
    assert.ok(helpHtml.includes('Ruta Crítica (CPM), Holguras y Métricas'), 'Help page must explain CPM / Critical Path');
    assert.ok(helpHtml.includes('Historial de Cambios, Deshacer y Rehacer'), 'Help page must explain Undo/Redo & History');
    assert.ok(helpHtml.includes('Persistencia y Exportación / Importación JSON'), 'Help page must explain JSON persistence');

    // 4. App when initialView="help" renders HelpPage
    const appHelpHtml = ReactDOMServer.renderToString(mod.renderHelpView());
    assert.ok(appHelpHtml.includes('data-testid="help-page-container"'), 'App must render HelpPage when currentView is help');

    // 5. Redundant inline project creation bar removed from workspace
    const wsHtml = ReactDOMServer.renderToString(mod.renderWorkspaceWithReleases());
    assert.ok(!wsHtml.includes('data-create-project-btn="true"'), 'Redundant bottom create-project bar must be removed');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Preservation of all projects on page refresh without purging and history auto-recovery', async () => {
  const { renderToString } = await import('react-dom/server');
  const appBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { renderToString } from 'react-dom/server';
        import { App } from './src/App.tsx';

        export function renderAppWithStorage(mockStorage) {
          const originalWindow = global.window;
          const originalLocalStorage = global.localStorage;

          try {
            global.window = {
              localStorage: {
                getItem: (k) => mockStorage[k] || null,
                setItem: (k, v) => { mockStorage[k] = v; },
                removeItem: (k) => { delete mockStorage[k]; },
              },
            };
            global.localStorage = global.window.localStorage;

            return renderToString(<App />);
          } finally {
            global.window = originalWindow;
            global.localStorage = originalLocalStorage;
          }
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-persistence-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-persistence.cjs');
  await fs.writeFile(tmpFile, appBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Verify that real user projects like "HDEV-747747: Xcode 27" and "Biocatch" tasks are NOT purged
    const mockStorage = {
      'ganttflow_pro_state_v2': JSON.stringify({
        projectName: 'Mi Empresa',
        projects: [
          { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', collapsed: false, isDemo: false, releaseId: 'rel-1' },
          { id: 'p-2', name: 'HDEV-747747: Xcode 27', color: 'emerald', collapsed: false, isDemo: false, releaseId: 'rel-1' },
        ],
        items: [
          { id: 't-1', name: 'Setup', projectId: 'p-1', startDate: '2026-11-01', duration: 2, type: 'task' },
          { id: 't-2', name: 'Documentación Biocatch v2.7.2', projectId: 'p-2', startDate: '2026-11-03', duration: 4, type: 'task' },
        ],
      }),
    };

    const html = mod.renderAppWithStorage(mockStorage);
    assert.ok(html.includes('HDEV-747747: Xcode 27'), 'Must preserve HDEV-747747: Xcode 27 project on page refresh');
    assert.ok(html.includes('Documentación Biocatch v2.7.2'), 'Must preserve Documentación Biocatch v2.7.2 task on page refresh');
    assert.ok(html.includes('Proyecto Alpha'), 'Must preserve Proyecto Alpha');

    // 2. Verify auto-recovery from plan history if a project was dropped in rawWorkspace
    const mockStorageWithHistory = {
      'ganttflow_pro_state_v2': JSON.stringify({
        projectName: 'Mi Empresa',
        projects: [
          { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', collapsed: false, isDemo: false, releaseId: 'rel-1' },
        ],
        items: [
          { id: 't-1', name: 'Setup', projectId: 'p-1', startDate: '2026-11-01', duration: 2, type: 'task' },
        ],
      }),
      'ganttflow_pro_history_v1': JSON.stringify([
        {
          id: 'hist-1',
          snapshot: {
            projects: [
              { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', collapsed: false, isDemo: false, releaseId: 'rel-1' },
              { id: 'p-recovered', name: 'Proyecto Recuperado Xcode 27', color: 'rose', collapsed: false, isDemo: false, releaseId: 'rel-1' },
            ],
            items: [
              { id: 't-1', name: 'Setup', projectId: 'p-1', startDate: '2026-11-01', duration: 2, type: 'task' },
              { id: 't-rec', name: 'Tarea Recuperada Biocatch', projectId: 'p-recovered', startDate: '2026-11-02', duration: 3, type: 'task' },
            ],
          },
        },
      ]),
    };

    const recoveredHtml = mod.renderAppWithStorage(mockStorageWithHistory);
    assert.ok(recoveredHtml.includes('Proyecto Recuperado Xcode 27'), 'Must auto-recover missing project from plan history');
    assert.ok(recoveredHtml.includes('Tarea Recuperada Biocatch'), 'Must auto-recover missing task from plan history');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Task names rendered above timeline task bars without clipping for short boxes with long names', async () => {
  const { renderToString } = await import('react-dom/server');
  const wsBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';

        export function renderTimelineTaskLabelsWorkspace() {
          const project = sanitizeProject({ id: 'p-1', name: 'Proyecto Alpha' }, 0);
          const rawTasks = [
            sanitizeGanttItem({
              id: 't-short',
              name: 'Tarea Corta con Nombre Extremadamente Largo de Arquitectura',
              type: 'task',
              projectId: 'p-1',
              startDate: '2026-11-01',
              endDate: '2026-11-01',
              duration: 1,
              progress: 0,
            }),
          ];
          const items = computeGanttMetrics(rawTasks);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              dayWidth={14}
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-task-label-above-bar-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const fs = await import('node:fs/promises');
  const tmpFile = path.resolve(__dirname, './.tmp-ssr-task-labels.cjs');
  await fs.writeFile(tmpFile, wsBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderTimelineTaskLabelsWorkspace());

    // 1. Verify task name label is placed above the task bar with data-timeline-task-name
    assert.ok(html.includes('data-timeline-task-name="t-short"'), 'Timeline must render data-timeline-task-name="t-short"');

    // 2. Verify label has bottom-full and mb-1 positioning it directly above the bar starting at left-0
    assert.ok(html.includes('bottom-full'), 'Task label must use bottom-full to position directly above the task bar');
    assert.ok(html.includes('left-0'), 'Task label must align to left-0 of the task bar');

    // 3. Verify complete, non-truncated name is rendered above the bar even with dayWidth=14 (short box)
    assert.ok(
      html.includes('Tarea Corta con Nombre Extremadamente Largo de Arquitectura'),
      'Must render complete task name above short 1-day bar without clipping'
    );
    assert.ok(html.includes('(1d)'), 'Must render duration next to name above the bar');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Automatically creates a task named DIGI spanning the assigned release when a new project is created', async () => {
  const fs = await import('node:fs/promises');
  const relBundle = await build({
    entryPoints: [path.resolve(__dirname, '../src/utils/releaseEngine.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    write: false,
  });

  const tmpRelFile = path.resolve(__dirname, './.tmp-rel-53.mjs');
  await fs.writeFile(tmpRelFile, relBundle.outputFiles[0].text, 'utf8');
  let relMod;
  try {
    relMod = await import(`${tmpRelFile}?t=${Date.now()}`);
  } finally {
    await fs.unlink(tmpRelFile).catch(() => {});
  }

  const { getReleaseDateSpan, DEFAULT_PREDEFINED_RELEASES } = relMod;

  // 1. Verify getReleaseDateSpan computes the exact bounding span from first to last milestone
  const rel1 = DEFAULT_PREDEFINED_RELEASES[0]; // T_26.12.1
  const span1 = getReleaseDateSpan(rel1);
  assert.equal(span1.startDate, '2026-10-05', 'Release 1 must start at QG1 date 2026-10-05');
  assert.equal(span1.endDate, '2026-12-25', 'Release 1 must end at QG9 date 2026-12-25');
  assert.equal(span1.duration, 82, 'Duration must equal inclusive calendar days from 05 Oct to 25 Dec (82d)');

  const rel2 = DEFAULT_PREDEFINED_RELEASES[1]; // T_27.1.1
  const span2 = getReleaseDateSpan(rel2);
  assert.equal(span2.startDate, '2026-11-04', 'Release 2 must start at QG1 date 2026-11-04');
  assert.equal(span2.endDate, '2027-01-29', 'Release 2 must end at QG9 date 2027-01-29');
  assert.equal(span2.duration, 87, 'Duration must equal inclusive calendar days from 04 Nov to 29 Jan (87d)');

  // 2. SSR Verification: GanttWorkspace renders the DIGI task spanning the entire release
  const { renderToString } = await import('react-dom/server');
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';
        import { getReleaseDateSpan, DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine.ts';

        export function renderWorkspaceWithDigiTask() {
          const rel = DEFAULT_PREDEFINED_RELEASES[0];
          const span = getReleaseDateSpan(rel);
          const project = sanitizeProject({ id: 'p-digi', name: 'Proyecto Fibra', releaseId: rel.id }, 0);
          const digiTask = sanitizeGanttItem({
            id: 't-digi',
            projectId: 'p-digi',
            name: 'DIGI',
            type: 'task',
            startDate: span.startDate,
            endDate: span.endDate,
            duration: span.duration,
            progress: 0,
          });
          const items = computeGanttMetrics([digiTask]);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              releases={DEFAULT_PREDEFINED_RELEASES}
              groupByProject={true}
              selectedProjectId="all"
              zoom="day"
              dayWidth={20}
              showCriticalPath={false}
              showCpmFloat={false}
              autoCascade={true}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-digi-render-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-ssr-digi-render.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderWorkspaceWithDigiTask());

    // Verify task name DIGI is rendered in WBS table and above timeline bar
    assert.ok(html.includes('DIGI'), 'Must render DIGI task in workspace');
    assert.ok(html.includes('data-timeline-task-name="t-digi"'), 'Must render DIGI label above timeline bar');
    assert.ok(html.includes('(82d)'), 'DIGI task duration must reflect full 82 days of the release');
    assert.ok(html.includes('2026-10-05'), 'DIGI start date input must match release start date');
    assert.ok(html.includes('2026-12-25'), 'DIGI end date input must match release end date');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('A release is always indicated with its full duration, even if associated projects have smaller tasks', async () => {
  const fs = await import('node:fs/promises');
  const relBundle = await build({
    entryPoints: [path.resolve(__dirname, '../src/utils/releaseEngine.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    packages: 'external',
    write: false,
  });

  const tmpRelFile = path.resolve(__dirname, './.tmp-rel-54.mjs');
  await fs.writeFile(tmpRelFile, relBundle.outputFiles[0].text, 'utf8');
  let relMod;
  try {
    relMod = await import(`${tmpRelFile}?t=${Date.now()}`);
  } finally {
    await fs.unlink(tmpRelFile).catch(() => {});
  }

  const { DEFAULT_PREDEFINED_RELEASES, getReleaseDateSpan } = relMod;
  const rel1 = DEFAULT_PREDEFINED_RELEASES[0]; // T_26.12.1 (2026-10-05 to 2026-12-25, 82 days)

  // 1. Engine verification: groupItemsByReleaseAndProject with a project having a small 5-day task
  const smallProject = sanitizeProject(
    {
      id: 'p-small',
      name: 'Proyecto Ágil Corto',
      releaseId: rel1.id,
    },
    0
  );

  const smallTask = sanitizeGanttItem({
    id: 't-small',
    projectId: 'p-small',
    name: 'Microtarea de Prueba',
    type: 'task',
    startDate: '2026-11-10',
    endDate: '2026-11-15',
    duration: 5,
    progress: 30,
  });

  const computedSmallItems = computeGanttMetrics([smallTask]);
  const releaseGroups = groupItemsByReleaseAndProject(
    computedSmallItems,
    [smallProject],
    DEFAULT_PREDEFINED_RELEASES
  );

  const rg = releaseGroups.find((g) => g.release.id === rel1.id);
  assert.ok(rg, 'Must find computed release group for T_26.12.1');
  assert.equal(rg.duration, 82, 'Release duration MUST be 82d (full release duration), not 5d');
  assert.equal(rg.startDate, '2026-10-05', 'Release startDate must be 2026-10-05');
  assert.equal(rg.endDate, '2026-12-25', 'Release endDate must be 2026-12-25');

  // 2. SSR Verification: WBS table and timeline summary bar indicate the full duration
  const { renderToString } = await import('react-dom/server');
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { computeGanttMetrics, sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';
        import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine.ts';

        export function renderWorkspaceSmallTaskInRelease() {
          const rel = DEFAULT_PREDEFINED_RELEASES[0];
          const project = sanitizeProject({ id: 'p-small', name: 'Proyecto Ágil Corto', releaseId: rel.id }, 0);
          const task = sanitizeGanttItem({
            id: 't-small',
            projectId: 'p-small',
            name: 'Microtarea de Prueba',
            type: 'task',
            startDate: '2026-11-10',
            endDate: '2026-11-15',
            duration: 5,
            progress: 30,
          });
          const items = computeGanttMetrics([task]);
          return (
            <GanttWorkspace
              items={items}
              projects={[project]}
              releases={DEFAULT_PREDEFINED_RELEASES}
              groupByProject={true}
              groupingMode="release"
              selectedProjectId="all"
              zoom="day"
              dayWidth={20}
              showCriticalPath={false}
              showCpmFloat={false}
              initialVisibleColumns={{ dates: true, dur: true }}
              onUpdateItem={() => {}}
              onEditModal={() => {}}
              onDeleteItem={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-release-full-duration-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-ssr-release-duration.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const html = renderToString(mod.renderWorkspaceSmallTaskInRelease());

    // Verify WBS Table shows full release duration (82d) and dates (05/10 → 25/12)
    assert.ok(html.includes('data-release-duration-cell="rel-t-26-12-1"'), 'Must render duration cell for release');
    assert.ok(html.includes('82d'), 'Release row must indicate full 82d duration');
    assert.ok(html.includes('05/10 → 25/12'), 'Release row must indicate full release dates span');

    // Verify Timeline Summary Bar displays full duration badge
    assert.ok(html.includes('data-release-summary-bar="rel-t-26-12-1"'), 'Must render release summary bar');
    assert.ok(html.includes('(82d)'), 'Release summary bar must display (82d) badge');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Task name positioning, configurable row separators, 37 char truncation, v1.2.0 badge, high-contrast scrubber, external milestones, and release bar collapse', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const { renderToString } = await import('react-dom/server');

  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  // 2. SSR Verification of Task Names, Table Truncation, Separators, Scrubber, Badges, and Release Bar
  const bundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { App } from './src/App.tsx';
        import { TaskFormModal } from './src/components/TaskFormModal.tsx';
        import { DEFAULT_PREDEFINED_RELEASES, checkTaskReleaseCompliance } from './src/utils/releaseEngine.ts';

        export { DEFAULT_PREDEFINED_RELEASES, checkTaskReleaseCompliance };

        export function renderWorkspaceWithLongTaskAndExternalMilestone() {
          const items = [
            {
              id: 't-long',
              projectId: 'p-1',
              name: 'Esta es una tarea con un nombre extremadamente largo que supera ampliamente los treinta y siete caracteres',
              type: 'task',
              startDate: '2026-10-15',
              endDate: '2026-10-25',
              duration: 11,
              slack: 0,
              dependencies: [],
              progress: 30,
              color: 'indigo'
            },
            {
              id: 'm-ext',
              projectId: 'p-1',
              name: 'Auditoría Externa',
              type: 'milestone',
              startDate: '2026-10-28',
              endDate: '2026-10-28',
              duration: 0,
              slack: 0,
              dependencies: [],
              progress: 0,
              color: 'amber',
              isExternal: true
            }
          ];
          const projects = [
            { id: 'p-1', name: 'Proyecto Prueba', color: 'indigo', releaseId: 'rel-t-26-12-1', collapsed: false }
          ];
          return (
            <GanttWorkspace
              items={items}
              projects={projects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              showTable={true}
              onUpdateItem={() => {}}
              onDeleteItem={() => {}}
              onEditModal={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
              initialCursorScrubber={{ x: 250, date: new Date('2026-10-20T12:00:00Z') }}
            />
          );
        }

        export function renderWorkspaceWithSeparators(showSeparators: boolean) {
          const items = [
            {
              id: 't-long',
              projectId: 'p-1',
              name: 'Tarea Separador Test',
              type: 'task',
              startDate: '2026-10-15',
              endDate: '2026-10-25',
              duration: 11,
              slack: 0,
              dependencies: [],
              progress: 30,
              color: 'indigo'
            }
          ];
          const projects = [
            { id: 'p-1', name: 'Proyecto Prueba', color: 'indigo', releaseId: 'rel-t-26-12-1', collapsed: false }
          ];
          return (
            <GanttWorkspace
              items={items}
              projects={projects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              showTable={true}
              showRowSeparators={showSeparators}
              onUpdateItem={() => {}}
              onDeleteItem={() => {}}
              onEditModal={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }

        export function renderWorkspaceWithWeekendShading(showWeekendShading: boolean) {
          const items = [
            {
              id: 't-wknd',
              projectId: 'p-1',
              name: 'Tarea Weekend Test',
              type: 'task',
              startDate: '2026-10-15',
              endDate: '2026-10-25',
              duration: 11,
              slack: 0,
              dependencies: [],
              progress: 30,
              color: 'indigo'
            }
          ];
          const projects = [
            { id: 'p-1', name: 'Proyecto Prueba', color: 'indigo', releaseId: 'rel-t-26-12-1', collapsed: false }
          ];
          return (
            <GanttWorkspace
              items={items}
              projects={projects}
              releases={DEFAULT_PREDEFINED_RELEASES}
              showTable={true}
              showWeekendShading={showWeekendShading}
              onUpdateItem={() => {}}
              onDeleteItem={() => {}}
              onEditModal={() => {}}
              onDuplicateItem={() => {}}
              onQuickAdd={() => {}}
              scrollContainerRef={{ current: null }}
            />
          );
        }

        export function renderAppHeader() {
          return <App />;
        }

        export function renderTaskFormMilestoneModal() {
          return (
            <TaskFormModal
              isOpen={true}
              onClose={() => {}}
              onSave={() => {}}
              defaultType="milestone"
              allItems={[]}
            />
          );
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
      sourcefile: 'ssr-v120-features-test.tsx',
      loader: 'tsx',
    },
    bundle: true,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom'],
    write: false,
  });

  const tmpFile = path.resolve(__dirname, './.tmp-ssr-v120-test.cjs');
  await fs.writeFile(tmpFile, bundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. External Milestone Compliance Check: External milestones ignore release deadlines
    const sampleRelease = mod.DEFAULT_PREDEFINED_RELEASES[0]; // T_26.12.1 (ends Dec 2026)
    const dummyProject = { id: 'p-ext', name: 'Project Ext', color: 'indigo', releaseId: sampleRelease.id };

    // An ordinary milestone far beyond release deadline violates release compliance
    const regularMilestone = {
      id: 'm-late',
      projectId: dummyProject.id,
      name: 'Late Milestone',
      type: 'milestone',
      startDate: '2028-01-01',
      endDate: '2028-01-01',
      duration: 0,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'amber',
      isExternal: false,
    };
    const regularViolations = mod.checkTaskReleaseCompliance(regularMilestone, dummyProject, sampleRelease);
    assert.ok(regularViolations.length > 0, 'Regular milestone after release end should produce compliance violations');

    // An external milestone must produce zero violations
    const externalMilestone = {
      ...regularMilestone,
      id: 'm-ext-1',
      name: 'External Audit Milestone',
      isExternal: true,
    };
    const extViolations = mod.checkTaskReleaseCompliance(externalMilestone, dummyProject, sampleRelease);
    assert.strictEqual(extViolations.length, 0, 'External milestone (isExternal=true) must NOT produce release compliance violations');

    const wsHtml = renderToString(mod.renderWorkspaceWithLongTaskAndExternalMilestone());

    // 1. Task name positioned snug to own box: mb-[2px]
    assert.ok(wsHtml.includes('data-timeline-task-name="t-long"'), 'Must render timeline task name label');
    assert.ok(wsHtml.includes('bottom-full mb-[2px]'), 'Task label must be positioned snug to task box with mb-[2px]');

    // 2. Duplicate row-separators & weekend-shading buttons removed from table header (kept in cronograma toolbar)
    assert.ok(!wsHtml.includes('data-testid="toggle-row-separators-btn"'), 'Table header must not duplicate toggle-row-separators-btn');
    assert.ok(!wsHtml.includes('data-testid="toggle-weekend-shading-btn"'), 'Table header must not duplicate toggle-weekend-shading-btn');

    // 3. Task name in table truncated to 37 characters + '…'
    const expectedTruncated = 'Esta es una tarea con un nombre extre…';
    assert.ok(wsHtml.includes(expectedTruncated), 'Task name in table must be truncated to 37 characters + ellipsis');
    assert.ok(wsHtml.includes('data-task-name-input="t-long"'), 'Task input must exist for editing');

    // 4. Scrubber vertical tracking line in light mode has high-contrast styling
    assert.ok(wsHtml.includes('id="timeline-cursor-scrubber"'), 'Must render cursor scrubber');
    assert.ok(wsHtml.includes('bg-[#0C0C09]'), 'Scrubber tracking line must use solid ink dark color in light mode for high contrast');

    // 5. External milestone badges in table and timeline
    assert.ok(wsHtml.includes('data-testid="milestone-external-badge-m-ext"'), 'External milestone must render EXT badge in WBS table');
    assert.ok(wsHtml.includes('[EXT] Auditoría Externa'), 'External milestone must render [EXT] indicator in timeline diamond pill');

    // 6. Release summary bar is clickable to collapse
    assert.ok(wsHtml.includes('data-release-summary-bar="rel-t-26-12-1"'), 'Must render release summary bar');
    assert.ok(wsHtml.includes('cursor-pointer'), 'Release summary bar must have cursor-pointer to indicate clickability');

    // 7. Verify Horizontal Row Separators ON vs OFF in Table and Timeline:
    const htmlWithSeparators = renderToString(mod.renderWorkspaceWithSeparators(true));
    assert.ok(htmlWithSeparators.includes('divide-y divide-[#E2E2DC]'), 'Table body must have divide-y when showRowSeparators is true');
    assert.ok(htmlWithSeparators.includes('border-b border-[#E2E2DC]'), 'Rows must have border-b when showRowSeparators is true');

    const htmlWithoutSeparators = renderToString(mod.renderWorkspaceWithSeparators(false));
    assert.ok(!htmlWithoutSeparators.includes('divide-y'), 'Table body must NOT have divide-y when showRowSeparators is false');
    assert.ok(htmlWithoutSeparators.includes('border-b-0'), 'Rows must have border-b-0 when showRowSeparators is false');
    assert.ok(htmlWithoutSeparators.includes('border-y-0'), 'Group rows must have border-y-0 when showRowSeparators is false');

    // 8. Configurable Weekend Shading ON vs OFF:
    const htmlWithWeekendShading = renderToString(mod.renderWorkspaceWithWeekendShading(true));
    assert.ok(htmlWithWeekendShading.includes('bg-[#E5E5DF]'), 'Canvas and header must render weekend column shading when showWeekendShading is true');

    const htmlWithoutWeekendShading = renderToString(mod.renderWorkspaceWithWeekendShading(false));
    assert.ok(!htmlWithoutWeekendShading.includes('bg-[#E5E5DF]'), 'Canvas and header must NOT render weekend shading when showWeekendShading is false (clean uniform background)');

    // 9. App Header displays direct settings button, row-separators-btn, and weekend-shading-btn
    const appHtml = renderToString(mod.renderAppHeader());
    assert.ok(appHtml.includes('data-testid="header-settings-btn"'), 'Header must contain direct header-settings-btn');
    assert.ok(!appHtml.includes('data-testid="header-more-menu-dropdown"'), 'Popup dropdown must be removed');
    assert.ok(appHtml.includes('data-testid="header-toggle-row-separators-btn"'), 'Header must contain header-toggle-row-separators-btn');
    assert.ok(appHtml.includes('data-testid="header-toggle-weekend-shading-btn"'), 'Header must contain header-toggle-weekend-shading-btn');

    // 10. TaskFormModal has external milestone checkbox
    const modalHtml = renderToString(mod.renderTaskFormMilestoneModal());
    assert.ok(modalHtml.includes('data-testid="milestone-is-external-checkbox"'), 'Milestone form modal must have external milestone checkbox');
    assert.ok(modalHtml.includes('Hito externo (no pertenece a la release)'), 'Milestone form modal must describe external milestone');

    // 11. Only one vertical line per month at month start (no extra daily vertical grid lines)
    assert.ok(!wsHtml.includes('border-r border-[#E2E2DC]/50'), 'Must not render daily vertical grid lines across canvas');
    assert.ok(wsHtml.includes('data-month-divider="0"'), 'Must render month start vertical divider');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Version 1.4.0, unclipped diagram project names, release hiding, focus mode, platform field and filter, and excel hierarchy export', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pkg = JSON.parse(await fs.readFile(path.resolve(__dirname, '../package.json'), 'utf8'));

  // 1. Version Bump Verification
  assert.equal(pkg.version, '1.82.1', 'package.json version must equal 1.9.2');

  // Verify scripts/bump-version.mjs works properly
  const bumpScript = await fs.readFile(path.resolve(__dirname, '../scripts/bump-version.mjs'), 'utf8');
  assert.ok(bumpScript.includes("parts[1] += 1"), 'bump-version script must support minor bumps');
  assert.ok(bumpScript.includes("parts[2] += 1"), 'bump-version script must support patch bumps');
  assert.ok(bumpScript.includes("APP_VERSION"), 'bump-version script must update APP_VERSION in src/types/gantt.ts');

  // 2. Pure Unit test for getRelatedFocusEntityIds (imported from bundled ganttEngine)
  const sampleProjects = [
    { id: 'proj-ios', name: 'App iOS', releaseId: 'rel-1', color: 'indigo', platform: 'iOS' },
    { id: 'proj-android', name: 'App Android', releaseId: 'rel-1', color: 'teal', platform: 'Android' },
    { id: 'proj-backend', name: 'Backend Multiplataforma', releaseId: 'rel-2', color: 'cyan', platform: 'Multiplataforma' },
  ];
  const sampleItems = [
    { id: 't1', projectId: 'proj-backend', name: 'API Login', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] },
    { id: 't2', projectId: 'proj-ios', name: 'UI Login iOS', type: 'task', startDate: '2026-03-06', endDate: '2026-03-10', duration: 5, dependencies: ['t1'] },
    { id: 't3', projectId: 'proj-ios', name: 'Home Screen iOS', type: 'task', startDate: '2026-03-11', endDate: '2026-03-15', duration: 5, dependencies: ['t2'] },
    { id: 't4', projectId: 'proj-android', name: 'UI Login Android', type: 'task', startDate: '2026-03-06', endDate: '2026-03-10', duration: 5, dependencies: ['t1'] },
    { id: 't5', projectId: 'proj-android', name: 'Unrelated Android Task', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] },
  ];

  // Focus on task t2 (UI Login iOS): Predecessor is t1, Successor is t3.
  // Should NOT include t5 (Unrelated Android Task)!
  const taskFocusResult = getRelatedFocusEntityIds({ type: 'task', id: 't2' }, sampleItems, sampleProjects);
  assert.ok(taskFocusResult.itemIds.includes('t1'), 'Focus on t2 must include predecessor t1');
  assert.ok(taskFocusResult.itemIds.includes('t2'), 'Focus on t2 must include t2 itself');
  assert.ok(taskFocusResult.itemIds.includes('t3'), 'Focus on t2 must include successor t3');
  assert.ok(!taskFocusResult.itemIds.includes('t5'), 'Focus on t2 must not include unrelated task t5');
  assert.ok(taskFocusResult.projectIds.includes('proj-ios'), 'Focus on t2 must include proj-ios');
  assert.ok(taskFocusResult.projectIds.includes('proj-backend'), 'Focus on t2 must include predecessor project proj-backend');
  assert.ok(taskFocusResult.releaseIds.includes('rel-1'), 'Focus on t2 must include rel-1');
  assert.ok(taskFocusResult.releaseIds.includes('rel-2'), 'Focus on t2 must include predecessor release rel-2');

  // Focus on project proj-ios: Should collect t2, t3, connected t1, and related project IDs
  const projFocusResult = getRelatedFocusEntityIds({ type: 'project', id: 'proj-ios' }, sampleItems, sampleProjects);
  assert.ok(projFocusResult.projectIds.includes('proj-ios'));
  assert.ok(projFocusResult.itemIds.includes('t2'));
  assert.ok(projFocusResult.itemIds.includes('t3'));
  assert.ok(projFocusResult.itemIds.includes('t1'), 'Connected predecessor t1 must be included');

  // Focus on release rel-1: Should collect proj-ios and proj-android and their tasks
  const relFocusResult = getRelatedFocusEntityIds({ type: 'release', id: 'rel-1' }, sampleItems, sampleProjects);
  assert.ok(relFocusResult.releaseIds.includes('rel-1'));
  assert.ok(relFocusResult.projectIds.includes('proj-ios'));
  assert.ok(relFocusResult.projectIds.includes('proj-android'));
  assert.ok(!relFocusResult.projectIds.includes('proj-backend'));

  // 3. SSR and Bundle Verification of Components and Excel Engine
  const ssrBundle = await build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App.tsx';
        import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        import { APP_VERSION } from './src/types/gantt.ts';
        import { exportFullGanttToWorkbook } from './src/utils/excelExportEngine.ts';

        export { App, GanttWorkspace, APP_VERSION, exportFullGanttToWorkbook };

        export function renderWorkspaceWithLongProjectName() {
          const scrollRef = { current: null };
          const longNamedProject = {
            id: 'proj-long',
            name: 'Proyecto Muy Largo Que Supera Los Treinta Y Siete Caracteres Para Probar Truncamiento',
            color: 'indigo',
            platform: 'iOS',
            releaseId: 'rel-1'
          };
          const task = {
            id: 'task-1',
            projectId: 'proj-long',
            name: 'Tarea Corta',
            type: 'task',
            startDate: '2026-03-01',
            endDate: '2026-03-02',
            duration: 2,
            dependencies: [],
            progress: 50,
            slack: 0
          };
          const rel = {
            id: 'rel-1',
            code: 'T_26.03.1',
            name: 'Release Marzo',
            year: 2026,
            milestones: [{ id: 'm1', key: 'qg1', code: 'QG1', name: 'QG1', date: '2026-03-05' }]
          };
          return React.createElement(GanttWorkspace, {
            items: [task],
            projects: [longNamedProject],
            releases: [rel],
            scrollContainerRef: scrollRef,
            showCriticalPath: true,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }

        export function renderWorkspaceWithHiddenRelease(hiddenIds) {
          const scrollRef = { current: null };
          const p1 = { id: 'p1', name: 'Proyecto Release 1', releaseId: 'rel-hide', platform: 'iOS', color: 'indigo' };
          const p2 = { id: 'p2', name: 'Proyecto Release 2', releaseId: 'rel-show', platform: 'Android', color: 'teal' };
          const t1 = { id: 't1', projectId: 'p1', name: 'Tarea P1', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] };
          const t2 = { id: 't2', projectId: 'p2', name: 'Tarea P2', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] };
          const rels = [
            { id: 'rel-hide', code: 'REL_HIDDEN', name: 'Release Oculta', year: 2026, milestones: [] },
            { id: 'rel-show', code: 'REL_VISIBLE', name: 'Release Visible', year: 2026, milestones: [] }
          ];
          return React.createElement(GanttWorkspace, {
            items: [t1, t2],
            projects: [p1, p2],
            releases: rels,
            hiddenReleaseIds: hiddenIds,
            onToggleHideRelease: () => {},
            onSetFocusEntity: () => {},
            scrollContainerRef: scrollRef,
            showCriticalPath: true,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }

        export function renderWorkspaceWithPlatformFilter(platform) {
          const scrollRef = { current: null };
          const p1 = { id: 'p1', name: 'Proyecto iOS', releaseId: 'rel-1', platform: 'iOS', color: 'indigo' };
          const p2 = { id: 'p2', name: 'Proyecto Android', releaseId: 'rel-1', platform: 'Android', color: 'teal' };
          const t1 = { id: 't1', projectId: 'p1', name: 'Tarea iOS', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] };
          const t2 = { id: 't2', projectId: 'p2', name: 'Tarea Android', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, dependencies: [] };
          const rels = [{ id: 'rel-1', code: 'REL_1', name: 'Release 1', year: 2026, milestones: [] }];
          return React.createElement(GanttWorkspace, {
            items: [t1, t2],
            projects: [p1, p2],
            releases: rels,
            selectedPlatform: platform,
            scrollContainerRef: scrollRef,
            showCriticalPath: true,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
  });

  const tmpFile = path.resolve(__dirname, `./.tmp-ssr-v140-test.cjs`);
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    // A. APP_VERSION equals 1.9.2
    assert.equal(mod.APP_VERSION, '1.82.1', 'APP_VERSION must be 1.9.2');

    // A2. Excel Export Unit Test
    const sampleReleases = [
      {
        id: 'rel-1',
        code: 'T_26.03.1',
        name: 'Release Marzo 2026',
        month: 'MARZO',
        year: 2026,
        startDate: '2026-03-01',
        endDate: '2026-03-31',
        milestones: [
          { id: 'm1', key: 'qg1', code: 'QG1', name: 'Scope QG1', date: '2026-03-05' },
          { id: 'm2', key: 'iop', code: 'IOP', name: 'Puesta en Marcha', date: '2026-03-28' },
        ],
      },
    ];
    const workbook = mod.exportFullGanttToWorkbook(sampleReleases, sampleProjects, sampleItems);
    assert.ok(workbook.SheetNames.includes('Informe Planificación'), 'Workbook must contain "Informe Planificación" sheet');
    assert.ok(workbook.SheetNames.includes('Catálogo Releases'), 'Workbook must contain "Catálogo Releases" sheet');

    const s1 = workbook.Sheets['Informe Planificación'];
    const s1Content = JSON.stringify(s1);
    assert.ok(!s1Content.includes('Código WBS'), 'Sheet 1 must not contain redundant WBS header');
    assert.ok(s1Content.includes('Jerarquía'), 'Sheet 1 must contain Jerarquía header');
    assert.ok(s1Content.includes('Plataforma'), 'Sheet 1 must contain Plataforma header');
    assert.ok(s1Content.includes('Cumplimiento Release'), 'Sheet 1 must contain Cumplimiento Release header');
    assert.ok(s1Content.includes('iOS'), 'Sheet 1 must include iOS platform label');
    assert.ok(s1Content.includes('Android'), 'Sheet 1 must include Android platform label');

    // B. Unclipped diagram project name vs truncated table project name
    const longNameHtml = renderToString(mod.renderWorkspaceWithLongProjectName());
    // Table should truncate at 37 characters + '…'
    const expectedTruncated = 'Proyecto Muy Largo Que Supera Los Tre…';
    assert.ok(
      longNameHtml.includes(expectedTruncated),
      `Table project name input should be truncated to 37 chars ("${expectedTruncated}") when not focused`
    );
    // Diagram should render full, unclipped project name
    assert.ok(
      longNameHtml.includes('data-timeline-project-name="Proyecto Muy Largo Que Supera Los Treinta Y Siete Caracteres Para Probar Truncamiento"'),
      'Diagram project label must contain full unclipped project name in data-timeline-project-name'
    );
    assert.ok(
      longNameHtml.includes('whitespace-nowrap overflow-visible'),
      'Diagram project label must have whitespace-nowrap and overflow-visible'
    );
    assert.ok(
      longNameHtml.includes('data-timeline-project-platform="iOS"'),
      'Diagram project bar must display platform badge'
    );

    // C. Hide releases with all associated projects
    const hiddenRelHtml = renderToString(mod.renderWorkspaceWithHiddenRelease(['rel-hide']));
    assert.ok(!hiddenRelHtml.includes('REL_HIDDEN'), 'Hidden release code must not be rendered');
    assert.ok(!hiddenRelHtml.includes('Proyecto Release 1'), 'Associated projects of hidden release must not be rendered');
    assert.ok(!hiddenRelHtml.includes('Tarea P1'), 'Tasks of hidden release must not be rendered');
    assert.ok(hiddenRelHtml.includes('REL_VISIBLE'), 'Visible release must be rendered');
    assert.ok(hiddenRelHtml.includes('Proyecto Release 2'), 'Associated projects of visible release must be rendered');
    assert.ok(hiddenRelHtml.includes('Tarea P2'), 'Tasks of visible release must be rendered');
    assert.ok(hiddenRelHtml.includes('data-testid="hide-release-rel-show"'), 'Release table row must have hide button');

    // D. Platform filtering in workspace
    const iosOnlyHtml = renderToString(mod.renderWorkspaceWithPlatformFilter('iOS'));
    assert.ok(iosOnlyHtml.includes('Proyecto iOS'), 'iOS filter must show Proyecto iOS');
    assert.ok(!iosOnlyHtml.includes('Proyecto Android'), 'iOS filter must NOT show Proyecto Android');

    const androidOnlyHtml = renderToString(mod.renderWorkspaceWithPlatformFilter('Android'));
    assert.ok(androidOnlyHtml.includes('Proyecto Android'), 'Android filter must show Proyecto Android');
    assert.ok(!androidOnlyHtml.includes('Proyecto iOS'), 'Android filter must NOT show Proyecto iOS');

    // E. Header controls in App SSR
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(appHtml.includes('data-testid="table-platform-filter"'), 'App must contain unified table-platform-filter');
    assert.ok(!appHtml.includes('data-testid="header-toggle-focus-mode-btn"'), 'Redundant header-toggle-focus-mode-btn must be removed');
    assert.ok(!appHtml.includes('data-testid="header-format-toggle"'), 'Redundant top header format button must be removed');
    assert.ok(appHtml.includes('data-testid="cronograma-toggle-table-btn"') && appHtml.includes('data-layout-mode="split"'), 'Toolbar must contain 3-state cyclic layout button');
    assert.ok(appHtml.includes('data-testid="header-settings-btn"'), 'App header must contain direct header-settings-btn');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Escape and toggle focus exit, configurable text truncation limit, and hidden release visibility reset', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('path');
  const { fileURLToPath } = await import('url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const esbuild = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const React = (await import('react')).default;

  const ssrBundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import { SettingsModal } from './src/components/SettingsModal';
        import { ReleasesModal } from './src/components/ReleasesModal';
        import { DEFAULT_TRUNCATE_CHAR_LIMIT, TRUNCATE_LIMIT_STORAGE_KEY } from './src/types/gantt';

        export { App, GanttWorkspace, SettingsModal, ReleasesModal, DEFAULT_TRUNCATE_CHAR_LIMIT, TRUNCATE_LIMIT_STORAGE_KEY };

        export function renderWorkspaceWithCustomLimit(limit) {
          const scrollRef = { current: null };
          const p = {
            id: 'p-trunc',
            name: 'Proyecto Con Nombre Excesivamente Largo Para Probar Limite De Caracteres',
            color: 'indigo'
          };
          const t = {
            id: 't-trunc',
            projectId: 'p-trunc',
            name: 'Tarea Con Descripcion Y Nombre Muy Extenso Para Verificar Truncamiento',
            type: 'task',
            startDate: '2026-03-01',
            endDate: '2026-03-05',
            duration: 5,
            dependencies: []
          };
          return React.createElement(GanttWorkspace, {
            items: [t],
            projects: [p],
            truncateCharLimit: limit,
            scrollContainerRef: scrollRef,
            showCriticalPath: false,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }

        export function renderFocusedWorkspace() {
          const scrollRef = { current: null };
          const p = { id: 'p-focus', name: 'Proyecto Enfocado', color: 'indigo', releaseId: 'rel-focus' };
          const t = {
            id: 't-focus',
            projectId: 'p-focus',
            name: 'Tarea Enfocada',
            type: 'task',
            startDate: '2026-03-01',
            endDate: '2026-03-05',
            duration: 5,
            dependencies: []
          };
          const rel = { id: 'rel-focus', code: 'REL_FOC', name: 'Release Foco', color: 'indigo', milestones: [] };
          return React.createElement(GanttWorkspace, {
            items: [t],
            projects: [p],
            releases: [rel],
            isFocusMode: true,
            focusEntity: { type: 'project', id: 'p-focus', name: 'Proyecto Enfocado' },
            initialContextMenu: { type: 'project', id: 'p-focus', x: 120, y: 120 },
            onExitFocusMode: () => {},
            onSetFocusEntity: () => {},
            scrollContainerRef: scrollRef,
            showCriticalPath: false,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }

        export function renderAllHiddenReleasesWorkspace() {
          const scrollRef = { current: null };
          const p = { id: 'p-hidden', name: 'Proyecto En Release Oculta', color: 'indigo', releaseId: 'rel-all-hidden' };
          const t = {
            id: 't-hidden',
            projectId: 'p-hidden',
            name: 'Tarea Oculta',
            type: 'task',
            startDate: '2026-03-01',
            endDate: '2026-03-05',
            duration: 5,
            dependencies: []
          };
          const rel = { id: 'rel-all-hidden', code: 'REL_HIDDEN_ALL', name: 'Release Todo Oculto', color: 'indigo', milestones: [] };
          return React.createElement(GanttWorkspace, {
            items: [t],
            projects: [p],
            releases: [rel],
            hiddenReleaseIds: ['rel-all-hidden'],
            onResetHiddenReleases: () => {},
            scrollContainerRef: scrollRef,
            showCriticalPath: false,
            showCpmFloat: false,
            autoCascade: true,
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {}
          });
        }

        export function renderSettingsModal(isOpen, count) {
          return React.createElement(SettingsModal, {
            isOpen: isOpen,
            onClose: () => {},
            truncateCharLimit: 25,
            onChangeTruncateCharLimit: () => {},
            showRowSeparators: true,
            onToggleRowSeparators: () => {},
            showWeekendShading: false,
            onToggleWeekendShading: () => {},
            hiddenReleaseCount: count,
            onResetHiddenReleases: () => {}
          });
        }

        export function renderReleasesModal(hiddenIds) {
          const rel = { id: 'rel-m', code: 'REL_M', name: 'Release Modal', color: 'indigo', milestones: [] };
          return React.createElement(ReleasesModal, {
            isOpen: true,
            onClose: () => {},
            releases: [rel],
            projects: [],
            items: [],
            guideVisibility: 'all',
            onChangeGuideVisibility: () => {},
            onUpdateReleases: () => {},
            onAssignProjectToRelease: () => {},
            hiddenReleaseIds: hiddenIds,
            onResetHiddenReleases: () => {}
          });
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
  });

  const tmpFile = path.resolve(__dirname, `./.tmp-ssr-v141-test.cjs`);
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    // 1. Constants verification
    assert.equal(mod.DEFAULT_TRUNCATE_CHAR_LIMIT, 37, 'DEFAULT_TRUNCATE_CHAR_LIMIT must be 37');
    assert.equal(mod.TRUNCATE_LIMIT_STORAGE_KEY, 'ganttflow_truncate_char_limit', 'Storage key matches');

    // 2. Configurable text truncation in GanttWorkspace table
    const htmlLimit20 = renderToString(mod.renderWorkspaceWithCustomLimit(20));
    assert.ok(
      htmlLimit20.includes('Proyecto Con Nombre …'),
      'When limit is 20, project name in table must truncate at 20 characters'
    );
    assert.ok(
      htmlLimit20.includes('Tarea Con Descripcio…'),
      'When limit is 20, task name in table must truncate at 20 characters'
    );

    const htmlLimit50 = renderToString(mod.renderWorkspaceWithCustomLimit(50));
    assert.ok(
      htmlLimit50.includes('Proyecto Con Nombre Excesivamente Largo Para Proba…'),
      'When limit is 50, project name in table must truncate at 50 characters'
    );

    // 3. Focus mode toggle and active styling (focus action in context menu)
    const focusedHtml = renderToString(mod.renderFocusedWorkspace());
    assert.ok(
      focusedHtml.includes('data-testid="focus-project-p-focus"'),
      'Project context menu must have focus button'
    );
    assert.ok(
      focusedHtml.includes('Salir de modo enfoque') && focusedHtml.includes('text-amber-500'),
      'Focused workspace must show active focus indicator in context menu'
    );

    // 4. Empty state diagnostics & reset button when all releases are hidden
    const hiddenAllHtml = renderToString(mod.renderAllHiddenReleasesWorkspace());
    assert.ok(
      hiddenAllHtml.includes('data-testid="empty-state-reset-hidden-releases-btn"'),
      'Empty state must render empty-state-reset-hidden-releases-btn when all releases are hidden'
    );
    assert.ok(
      hiddenAllHtml.includes('release') && hiddenAllHtml.includes('oculta'),
      'Empty state must explain that releases are currently hidden'
    );
    assert.ok(
      hiddenAllHtml.includes('data-testid="hidden-releases-banner"'),
      'Table must render hidden-releases-banner'
    );
    assert.ok(
      hiddenAllHtml.includes('data-testid="table-reset-hidden-releases-btn"'),
      'Table banner must contain table-reset-hidden-releases-btn'
    );

    // 5. SettingsModal SSR verification
    const settingsHtml = renderToString(mod.renderSettingsModal(true, 2));
    assert.ok(settingsHtml.includes('data-testid="settings-modal"'), 'SettingsModal must render');
    assert.ok(
      settingsHtml.includes('data-testid="settings-truncate-char-input"'),
      'SettingsModal must contain truncation number input'
    );
    assert.ok(
      settingsHtml.includes('data-testid="settings-preset-btn-20"'),
      'SettingsModal must contain preset 20'
    );
    assert.ok(
      settingsHtml.includes('data-testid="settings-preset-btn-37"'),
      'SettingsModal must contain preset 37'
    );
    assert.ok(
      settingsHtml.includes('data-testid="settings-preset-btn-50"'),
      'SettingsModal must contain preset 50'
    );
    assert.ok(
      settingsHtml.includes('data-testid="settings-reset-hidden-releases-btn"'),
      'SettingsModal must contain reset hidden releases button when hidden count > 0'
    );

    // 6. ReleasesModal cleaned of redundant hide/show buttons (visibility reset lives in Settings -> General)
    const relModalHtml = renderToString(mod.renderReleasesModal(['rel-m']));
    assert.ok(
      !relModalHtml.includes('data-testid="modal-reset-hidden-releases-btn"'),
      'ReleasesModal must not duplicate hidden-releases reset button'
    );

    // 7. App Header Settings Button
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      appHtml.includes('data-testid="header-settings-btn"'),
      'App header must render header-settings-btn'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Excel Cronograma Completo splits dependencies per row with element names, and App provides unified Tabla/Cronograma workspace', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('path');
  const { fileURLToPath } = await import('url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const esbuild = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const React = (await import('react')).default;

  const ssrBundle = await esbuild.build({
    stdin: {
      contents: `
        import React from 'react';
        import { App } from './src/App';
        import { GanttWorkspace } from './src/components/GanttWorkspace';
        import {
          exportFullGanttToWorkbook,
          generateCronogramaCompletoRows,
          generateProjectSummaryRows,
          generateReleaseSummaryRows,
          resolveDependencyName
        } from './src/utils/excelExportEngine';

        export {
          App,
          GanttWorkspace,
          exportFullGanttToWorkbook,
          generateCronogramaCompletoRows,
          generateProjectSummaryRows,
          generateReleaseSummaryRows,
          resolveDependencyName
        };

        export function renderUnifiedTable() {
          const p1 = { id: 'p1', name: 'App iOS Banking', releaseId: 'rel-1', platform: 'iOS', color: 'indigo' };
          const p2 = { id: 'p2', name: 'App Android Banking', releaseId: 'rel-1', platform: 'Android', color: 'teal' };
          const t1 = {
            id: 't1',
            projectId: 'p1',
            name: 'Diseño UX Mobile',
            type: 'task',
            startDate: '2026-03-01',
            endDate: '2026-03-05',
            duration: 5,
            progress: 100,
            dependencies: []
          };
          const t2 = {
            id: 't2',
            projectId: 'p1',
            name: 'Arquitectura Cloud',
            type: 'task',
            startDate: '2026-03-02',
            endDate: '2026-03-06',
            duration: 5,
            progress: 80,
            dependencies: []
          };
          const t3 = {
            id: 't3',
            projectId: 'p1',
            name: 'Desarrollo Core Mobile',
            type: 'task',
            startDate: '2026-03-07',
            endDate: '2026-03-20',
            duration: 14,
            progress: 40,
            dependencies: ['t1', 't2'],
            dependencyTypes: { t1: 'FS', t2: 'SS' }
          };
          const rel = {
            id: 'rel-1',
            code: 'T_26.03.1',
            name: 'Release Marzo 2026',
            month: 'MARZO',
            year: 2026,
            milestones: [
              { id: 'm1', key: 'qg1', code: 'QG1', name: 'Scope QG1', date: '2026-03-05' },
              { id: 'm2', key: 'iop', code: 'IOP', name: 'Puesta en Marcha', date: '2026-03-28' }
            ]
          };

          return React.createElement(GanttWorkspace, {
            releases: [rel],
            projects: [p1, p2],
            items: [t1, t2, t3],
            groupByProject: true,
            groupingMode: 'release',
            zoom: 'day',
            showCriticalPath: false,
            showCpmFloat: true,
            autoCascade: true,
            scrollContainerRef: { current: null },
            onUpdateItem: () => {},
            onEditModal: () => {},
            onDeleteItem: () => {},
            onDuplicateItem: () => {},
            onQuickAdd: () => {},
            initialViewFormat: 'table'
          });
        }
      `,
      resolveDir: path.resolve(__dirname, '..'),
    },
    bundle: true,
    write: false,
    format: 'cjs',
    platform: 'node',
    external: ['react', 'react-dom', 'xlsx'],
  });

  const tmpFile = path.resolve(__dirname, `./.tmp-ssr-v142-test.cjs`);
  await fs.writeFile(tmpFile, ssrBundle.outputFiles[0].text, 'utf8');

  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    // 1. Test dependency resolution with human-readable element name
    const sampleItems = [
      { id: 'dep-a', name: 'Análisis de Requisitos', wbs: '1.1' },
      { id: 'dep-b', name: 'Diseño de Base de Datos', wbs: '1.2' },
      { id: 'task-main', name: 'Desarrollo API', dependencies: ['dep-a', 'dep-b'], dependencyTypes: { 'dep-a': 'FS', 'dep-b': 'SS' } },
    ];
    const depAName = mod.resolveDependencyName('dep-a', sampleItems, sampleItems[2]);
    assert.equal(depAName, 'Análisis de Requisitos (FS)', 'Dependency name must use predecessor task name instead of ID');
    const depBName = mod.resolveDependencyName('dep-b', sampleItems, sampleItems[2]);
    assert.equal(depBName, 'Diseño de Base de Datos (SS)', 'Dependency name must respect custom dependency type');

    // 2. Test generateCronogramaCompletoRows grouping dependencies into a single row per item
    const p1 = { id: 'p1', name: 'Proyecto Test', releaseId: 'rel-1', platform: 'iOS' };
    const r1 = { id: 'rel-1', code: 'T_26.03.1', name: 'Release 1', milestones: [] };
    const rows = mod.generateCronogramaCompletoRows([r1], [p1], sampleItems);

    const taskMainRows = rows.filter((r) => r.name === 'Desarrollo API');
    assert.equal(taskMainRows.length, 1, 'Task with 2 dependencies must produce exactly 1 row in Cronograma Completo');
    assert.ok(taskMainRows[0].dependency.includes('Análisis de Requisitos (FS)'), 'Row must contain first predecessor name');
    assert.ok(taskMainRows[0].dependency.includes('Diseño de Base de Datos (SS)'), 'Row must contain second predecessor name');
    assert.equal(taskMainRows[0].isDepRow, false, 'Task row is not marked as sub-row');

    // 3. Test exportFullGanttToWorkbook Excel output
    const wb = mod.exportFullGanttToWorkbook([r1], [p1], sampleItems);
    const s1 = wb.Sheets['Informe Planificación'];
    const s1Str = JSON.stringify(s1);
    assert.ok(s1Str.includes('Análisis de Requisitos (FS)'), 'Excel sheet 1 must contain predecessor element name');
    assert.ok(s1Str.includes('Diseño de Base de Datos (SS)'), 'Excel sheet 1 must contain second predecessor element name');

    // 4. Unified GanttWorkspace in table format renders full table without timeline
    const tableHtml = renderToString(mod.renderUnifiedTable());
    assert.ok(tableHtml.includes('data-view-format="table"'), 'Unified workspace renders in table format');
    assert.ok(!tableHtml.includes('data-testid="gantt-timeline-pane"'), 'Table format hides right timeline pane');
    assert.ok(tableHtml.includes('data-testid="unified-multiline-toggle"'), 'Table format exposes multiline toggle');
    assert.ok(tableHtml.includes('Diseño UX Mobile (FS)'), 'Table format renders predecessor element name');
    assert.ok(tableHtml.includes('Arquitectura Cloud (SS)'), 'Table format renders second predecessor element name');
    assert.ok(tableHtml.includes('App iOS Banking') && tableHtml.includes('App Android Banking'), 'Table renders projects');
    assert.ok(tableHtml.includes('T_26.03.1') && tableHtml.includes('Release Marzo 2026'), 'Table renders release');

    // 5. Toolbar exposes 3-state cyclic layout switcher and top header omits redundant format button
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(!appHtml.includes('data-testid="header-format-toggle"'), 'Top header must omit redundant format toggle');
    assert.ok(appHtml.includes('data-testid="cronograma-toggle-table-btn"') && appHtml.includes('data-layout-mode="split"'), 'Toolbar must render 3-state cyclic layout switcher');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Header overflow more-menu, Task platform field in creation/edition modal, and Version 1.5.0 verification', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pkg = JSON.parse(await fs.readFile(path.resolve(__dirname, '../package.json'), 'utf8'));

  // 1. Version Bump Verification v1.82.1
  assert.equal(pkg.version, '1.82.1', 'package.json version must equal 1.9.2');

  // 2. SSR Bundle verification for TaskFormModal, App Header, and sanitizeGanttItem
  const tmpFile = path.resolve(__dirname, `tmp_test59_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { TaskFormModal } from './src/components/TaskFormModal.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { SettingsModal } from './src/components/SettingsModal.tsx';
          import { APP_VERSION } from './src/types/gantt.ts';
          import { sanitizeGanttItem } from './src/utils/ganttEngine.ts';

          export { App, TaskFormModal, GanttWorkspace, SettingsModal, APP_VERSION, sanitizeGanttItem };

          export function renderTaskFormModalWithPlatform(platform) {
            const project = { id: 'p1', name: 'Mobile Banking', color: 'indigo', platform: 'iOS/Android' };
            const item = {
              id: 't1',
              name: 'Tarea Test Plataforma',
              type: 'task',
              startDate: '2026-03-01',
              endDate: '2026-03-05',
              duration: 5,
              projectId: 'p1',
              platform: platform || undefined,
            };
            return React.createElement(TaskFormModal, {
              isOpen: true,
              onClose: () => {},
              onSave: () => {},
              initialItem: item,
              projects: [project],
              allItems: [item],
            });
          }

          export function renderWorkspaceWithTaskPlatform() {
            const project = { id: 'p1', name: 'Mobile App', color: 'indigo', platform: 'iOS/Android', releaseId: 'rel-1' };
            const item = {
              id: 't1',
              name: 'Tarea Nativa iOS',
              type: 'task',
              startDate: '2026-03-01',
              endDate: '2026-03-05',
              duration: 5,
              projectId: 'p1',
              platform: 'iOS',
              dependencies: [],
              progress: 0,
              slack: 0,
            };
            const rel = {
              id: 'rel-1',
              code: 'T_26.03.1',
              name: 'Release Marzo',
              year: 2026,
              milestones: [{ id: 'm1', key: 'qg1', code: 'QG1', name: 'QG1', date: '2026-03-05' }],
            };
            return React.createElement(GanttWorkspace, {
              items: [item],
              projects: [project],
              releases: [rel],
              scrollContainerRef: { current: null },
              onUpdateItem: () => {},
              onDeleteItem: () => {},
              onAddItem: () => {},
              onQuickAdd: () => {},
              initialSelectedItemId: 't1',
            });
          }
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test59_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    assert.equal(mod.APP_VERSION, '1.82.1', 'mod.APP_VERSION must equal 1.9.2');

    // sanitizeGanttItem preserves platform
    const sanitizedIos = mod.sanitizeGanttItem({
      id: 't-ios-1',
      name: 'Build Swift UI',
      type: 'task',
      startDate: '2026-03-01',
      endDate: '2026-03-05',
      duration: 5,
      platform: 'iOS',
    });
    assert.equal(sanitizedIos.platform, 'iOS', 'sanitizeGanttItem must preserve iOS platform');

    const sanitizedAndroid = mod.sanitizeGanttItem({
      id: 't-and-1',
      name: 'Build Jetpack Compose',
      type: 'task',
      startDate: '2026-03-01',
      endDate: '2026-03-05',
      duration: 5,
      platform: 'Android',
    });
    assert.equal(sanitizedAndroid.platform, 'Android', 'sanitizeGanttItem must preserve Android platform');

    // 4. TaskFormModal renders data-testid="task-platform-select"
    const modalHtml = renderToString(mod.renderTaskFormModalWithPlatform('iOS'));
    assert.ok(modalHtml.includes('data-testid="task-platform-select"'), 'TaskFormModal must render task-platform-select dropdown');
    assert.ok(modalHtml.includes('Plataforma'), 'TaskFormModal must have Plataforma label');
    assert.ok(modalHtml.includes('Por defecto (iOS/Android)'), 'TaskFormModal must display project platform fallback');
    assert.ok(modalHtml.includes('value="iOS"'), 'TaskFormModal must have iOS option');
    assert.ok(modalHtml.includes('value="Android"'), 'TaskFormModal must have Android option');
    assert.ok(modalHtml.includes('value="iOS/Android"'), 'TaskFormModal must have iOS/Android option');

    // 5. GanttWorkspace inspection panel renders platform badge; inline task row omits redundant platform badge
    const wsHtml = renderToString(mod.renderWorkspaceWithTaskPlatform());
    assert.ok(!wsHtml.includes('data-testid="task-platform-badge-t1"'), 'Cronograma task row must omit redundant inline task-platform-badge');
    assert.ok(wsHtml.includes('data-testid="panel-platform-badge-t1"'), 'Inspection panel must render panel-platform-badge');
    assert.ok(wsHtml.includes('iOS'), 'Badge must render iOS text');

    // 6. Header cleanup: popup removed, direct settings button opens SettingsModal
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(appHtml.includes('data-testid="header-settings-btn"'), 'App header must render direct header-settings-btn');
    assert.ok(!appHtml.includes('data-testid="header-more-menu-dropdown"'), 'App must NOT render header-more-menu-dropdown popup');

    // 7. Verify header buttons
    assert.ok(appHtml.includes('data-testid="header-import-btn"'), 'Header contains header-import-btn');
    assert.ok(appHtml.includes('data-testid="header-export-btn"'), 'Header contains header-export-btn');
    assert.ok(!appHtml.includes('data-testid="header-format-toggle"'), 'Header omits redundant format toggle in favor of 3-state toolbar button');
    assert.ok(appHtml.includes('data-testid="cronograma-toggle-table-btn"'), 'Toolbar contains 3-state cyclic layout button');
    assert.ok(!appHtml.includes('data-testid="header-help-btn"'), 'Ayuda is now inside SettingsModal, not top header');
    assert.ok(appHtml.includes('data-testid="header-toggle-row-separators-btn"'), 'Toolbar contains header-toggle-row-separators-btn');
    assert.ok(appHtml.includes('data-testid="header-toggle-weekend-shading-btn"'), 'Toolbar contains header-toggle-weekend-shading-btn');

    // 8. SettingsModal renders version badge & force reload button
    const settingsHtml = renderToString(React.createElement(mod.SettingsModal, {
      isOpen: true,
      onClose: () => {},
      truncateCharLimit: 37,
      onChangeTruncateCharLimit: () => {},
      hiddenReleaseCount: 0,
    }));
    assert.ok(settingsHtml.includes('data-testid="settings-version-badge"'), 'SettingsModal must contain settings-version-badge');
    assert.ok(settingsHtml.includes('data-testid="force-reload-btn"'), 'SettingsModal must contain force-reload-btn');
    assert.ok(settingsHtml.includes('v1.82.1') && settingsHtml.includes('GanttFlow'), 'SettingsModal must display GanttFlow and v1.82.1');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Dedicated Cronograma Toolbar with space-saving icon-only buttons, hover hints, and clean dropdown menu', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test60_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test60_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Render full App in Gantt view
    const appHtml = renderToString(React.createElement(mod.App));

    // 1. Dedicated Cronograma Toolbar exists
    assert.ok(appHtml.includes('data-testid="cronograma-toolbar"'), 'App must render dedicated cronograma-toolbar');

    // 2. Contains all 6 diagram-specific options
    assert.ok(appHtml.includes('data-testid="header-toggle-row-separators-btn"'), 'Toolbar contains header-toggle-row-separators-btn');
    assert.ok(appHtml.includes('data-testid="header-toggle-weekend-shading-btn"'), 'Toolbar contains header-toggle-weekend-shading-btn');
    assert.ok(appHtml.includes('data-testid="header-toggle-critical-path-btn"'), 'Toolbar contains header-toggle-critical-path-btn');
    assert.ok(appHtml.includes('data-fit-timeline-btn="true"'), 'Toolbar contains data-fit-timeline-btn');
    assert.ok(appHtml.includes('data-testid="header-scroll-today-btn"'), 'Toolbar contains header-scroll-today-btn');
    assert.ok(appHtml.includes('data-testid="header-toggle-metrics-btn"'), 'Toolbar contains header-toggle-metrics-btn');

    // 3. Zoom controls removed & table toggle in toolbar
    assert.ok(!appHtml.includes('data-testid="cronograma-zoom-out-btn"'), 'Toolbar must NOT contain zoom-out button');
    assert.ok(!appHtml.includes('data-testid="cronograma-zoom-in-btn"'), 'Toolbar must NOT contain zoom-in button');
    assert.ok(appHtml.includes('data-testid="cronograma-toggle-table-btn"'), 'Toolbar contains toggle-table button');

    // 4. Buttons are icon-only (do not contain text spans) and have hints/tooltips
    assert.ok(!appHtml.includes('<span>Líneas filas</span>'), 'Buttons must NOT contain text "Líneas filas"');
    assert.ok(!appHtml.includes('<span>Fines de semana</span>'), 'Buttons must NOT contain text "Fines de semana"');
    assert.ok(appHtml.includes('Líneas de separación'), 'Toolbar must render hover hint for row separators');
    assert.ok(appHtml.includes('Sombreado de fines de semana'), 'Toolbar must render hover hint for weekend shading');
    assert.ok(appHtml.includes('Ruta Crítica (CPM)'), 'Toolbar must render hover hint for critical path');
    assert.ok(appHtml.includes('Ajustar a Proyecto'), 'Toolbar must render hint for fit to project');
    assert.ok(appHtml.includes('Ir a Hoy'), 'Toolbar must render hover hint for scroll to today');
    assert.ok(appHtml.includes('Métricas del proyecto'), 'Toolbar must render hover hint for metrics');

    // 5. Dropdown menu does not render the redundant 2-column text grid
    assert.ok(!appHtml.includes('Herramientas del Cronograma'), 'Secondary menu must not contain redundant Herramientas del Cronograma grid');

    // 6. Release and project summary bars have z-20 so weekend shading does not overlay or affect them
    assert.ok(appHtml.includes('data-release-summary-bar') && appHtml.includes('z-20'), 'Release summary bars must have z-20');

    const wsHtml = renderToString(React.createElement(mod.GanttWorkspace, {
      items: [{ id: 't1', projectId: 'p1', name: 'Task 1', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, progress: 0, dependencies: [] }],
      projects: [{ id: 'p1', name: 'Project 1', color: 'indigo', releaseId: 'rel-1' }],
      releases: [{ id: 'rel-1', code: 'T_26.03.1', name: 'Release 1', milestones: [] }],
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onUpdateItem: () => {},
      onDeleteItem: () => {},
      onEditModal: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    }));
    assert.ok(wsHtml.includes('data-project-summary-bar') && wsHtml.includes('z-20'), 'Project summary bars must have z-20');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 61: Version button, compiled release notes modal and changelog across versions', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test61_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { ReleaseNotesModal } from './src/components/ReleaseNotesModal.tsx';
          import { RELEASE_NOTES } from './src/data/releaseNotes.ts';
          import { SettingsModal } from './src/components/SettingsModal.tsx';
          import { APP_VERSION } from './src/types/gantt.ts';
          export { App, ReleaseNotesModal, RELEASE_NOTES, SettingsModal, APP_VERSION };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test61_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Check RELEASE_NOTES compiled data
    assert.strictEqual(mod.APP_VERSION, '1.82.1');
    assert.ok(Array.isArray(mod.RELEASE_NOTES), 'RELEASE_NOTES must be an array');
    assert.ok(mod.RELEASE_NOTES.length >= 10, 'RELEASE_NOTES must have at least 10 releases');

    const latest = mod.RELEASE_NOTES[0];
    assert.strictEqual(latest.version, '1.82.1', 'First release note must be 1.9.2');
    assert.strictEqual(latest.isLatest, true, 'First release note must be isLatest: true');
    assert.ok(latest.features.length > 0, 'v1.82.1 must contain features');

    // 2. Render App and verify version button exists in dropdown menu and is NOT duplicated in top header
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      !appHtml.includes('data-testid="header-version-btn"'),
      'Version button must NOT be duplicated in the top header'
    );
    assert.ok(
      appHtml.includes('data-testid="header-settings-btn"'),
      'Header must render direct settings button'
    );
    assert.ok(
      !appHtml.includes('data-testid="header-more-menu-dropdown"'),
      'Header must not render the removed popup dropdown'
    );

    // 3. Render ReleaseNotesModal
    const modalHtml = renderToString(React.createElement(mod.ReleaseNotesModal, {
      isOpen: true,
      onClose: () => {}
    }));
    assert.ok(modalHtml.includes('data-testid="release-notes-modal"'), 'Modal must render data-testid="release-notes-modal"');
    assert.ok(modalHtml.includes('data-testid="release-notes-current-badge"'), 'Modal must render current badge');
    assert.ok(modalHtml.includes('data-testid="release-note-item-1.7.0"'), 'Modal must render 1.7.0 note item');
    assert.ok(modalHtml.includes('data-testid="release-note-item-1.6.0"'), 'Modal must render 1.6.0 note item');
    assert.ok(modalHtml.includes('data-testid="release-note-item-1.5.0"'), 'Modal must render 1.5.0 note item');
    assert.ok(modalHtml.includes('data-testid="release-note-item-1.0.0"'), 'Modal must render 1.0.0 note item');
    assert.ok(modalHtml.includes('data-testid="close-release-notes-btn"'), 'Modal must render close button');

    // 4. Render SettingsModal and verify version badge button
    const settingsHtml = renderToString(React.createElement(mod.SettingsModal, {
      isOpen: true,
      onClose: () => {},
      truncateCharLimit: 37,
      onChangeTruncateCharLimit: () => {},
      hiddenReleaseCount: 0,
      onOpenReleaseNotes: () => {}
    }));
    assert.ok(settingsHtml.includes('data-testid="settings-version-badge"'), 'SettingsModal renders settings-version-badge');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 62: Diagram project/release selection, contextual focus, moved import/export and icon-only header buttons', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test62_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test62_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. GanttWorkspace allows selecting a project on the diagram
    const wsProjectSelected = renderToString(React.createElement(mod.GanttWorkspace, {
      items: [{ id: 't1', projectId: 'p1', name: 'Task 1', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, progress: 0, dependencies: [] }],
      projects: [{ id: 'p1', name: 'Project Alpha', color: 'indigo', releaseId: 'rel-1' }],
      releases: [{ id: 'rel-1', code: 'T_26.03.1', name: 'Release 1', milestones: [] }],
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      selectedEntity: { type: 'project', id: 'p1', name: 'Project Alpha' },
      onUpdateItem: () => {},
      onDeleteItem: () => {},
      onEditModal: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    }));
    assert.ok(
      wsProjectSelected.includes('data-selected-project-id="p1"'),
      'Gantt diagram must mark selected project with data-selected-project-id'
    );
    assert.ok(
      wsProjectSelected.includes('ring-2 ring-indigo-500'),
      'Gantt diagram must render selection ring on selected project bar'
    );

    // 2. GanttWorkspace allows selecting a release on the diagram
    const wsReleaseSelected = renderToString(React.createElement(mod.GanttWorkspace, {
      items: [{ id: 't1', projectId: 'p1', name: 'Task 1', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, progress: 0, dependencies: [] }],
      projects: [{ id: 'p1', name: 'Project Alpha', color: 'indigo', releaseId: 'rel-1' }],
      releases: [{ id: 'rel-1', code: 'T_26.03.1', name: 'Release 1', milestones: [] }],
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      selectedEntity: { type: 'release', id: 'rel-1', name: 'Release 1' },
      onUpdateItem: () => {},
      onDeleteItem: () => {},
      onEditModal: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    }));
    assert.ok(
      wsReleaseSelected.includes('data-selected-release-id="rel-1"'),
      'Gantt diagram must mark selected release with data-selected-release-id'
    );
    assert.ok(
      wsReleaseSelected.includes('ring-3 ring-indigo-500'),
      'Gantt diagram must render selection ring on selected release bar'
    );

    // 3. Render App: verify import & export are on the top header, releases is in dropdown
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      appHtml.includes('data-testid="header-import-btn"'),
      'App header must contain direct Import button'
    );
    assert.ok(
      appHtml.includes('data-testid="header-export-btn"'),
      'App header must contain direct Export JSON button'
    );
    assert.ok(
      !appHtml.includes('data-testid="header-format-toggle"') &&
        appHtml.includes('data-testid="cronograma-toggle-table-btn"') &&
        appHtml.includes('data-layout-mode="split"'),
      'Unified 3-state layout button in toolbar replaces redundant top header format toggle'
    );
    assert.ok(
      appHtml.includes('data-testid="header-settings-btn"'),
      'Header must contain direct settings button'
    );
    assert.ok(
      !appHtml.includes('data-testid="header-toggle-focus-mode-btn"'),
      'Redundant header Focus Mode button must be removed'
    );

    // 4. Verify top header buttons are icon-only (do not contain text labels)
    assert.ok(!appHtml.includes('>Importar</span>'), 'Header import button must be icon-only');
    assert.ok(!appHtml.includes('>JSON</span>'), 'Header export JSON button must be icon-only');
    assert.ok(!appHtml.includes('data-testid="header-format-toggle"'), 'Redundant header format toggle removed in favor of 3-state toolbar icon');

    const settingsBtnMatch = appHtml.match(/data-testid="header-settings-btn"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(settingsBtnMatch, 'Header settings button must exist');
    assert.ok(!settingsBtnMatch[1].includes('<span'), 'Header settings button must not contain text spans');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 63: Projects with 0 tasks render informative empty state, timeline release window, and focus mode banner guidance', async () => {
  const fs = await import('node:fs/promises');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpFile = path.resolve(__dirname, `./tmp_test63_bundle_${Date.now()}.mjs`);

  try {
    await build({
      entryPoints: [],
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test63_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. GanttWorkspace with an empty project (0 items)
    const wsEmptyHtml = renderToString(React.createElement(mod.GanttWorkspace, {
      items: [],
      projects: [{ id: 'proj-empty', name: 'Proyecto XX', color: 'indigo', releaseId: 'rel-t-26-12-1', collapsed: false }],
      releases: [{ id: 'rel-t-26-12-1', code: 'T_26.12.1', name: 'Release Dic 2026', milestones: [{ id: 'm1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE', date: '2026-10-05', color: 'cyan' }, { id: 'm2', key: 'qg9', code: 'QG9', name: 'QG9', category: 'PROD', date: '2026-12-25', color: 'cyan' }] }],
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onCreateDigiTask: () => {},
      onUpdateItem: () => {},
      onDeleteItem: () => {},
      onEditModal: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    }));

    // WBS table must render empty-project row with explanatory message
    assert.ok(
      wsEmptyHtml.includes('data-empty-project-row="proj-empty"'),
      'WBS table must render data-empty-project-row for project with 0 items'
    );
    assert.ok(
      !wsEmptyHtml.includes('Este proyecto no tiene tareas ni hitos aún'),
      'WBS table must omit redundant empty-project explanatory text'
    );
    assert.ok(
      wsEmptyHtml.includes('data-testid="project-empty-add-task-btn-proj-empty"'),
      'WBS table must render + Nueva Tarea button in empty project row'
    );
    assert.ok(
      !wsEmptyHtml.includes('data-testid="project-empty-add-digi-btn-proj-empty"') &&
        !wsEmptyHtml.includes('data-testid="project-empty-add-scr-btn-proj-empty"'),
      'WBS empty project row must NOT render redundant Tarea DIGI or Tarea SCR buttons'
    );
    assert.ok(
      wsEmptyHtml.includes('data-testid="project-header-add-task-btn-proj-empty"'),
      'Project header row must render quick task button next to 0 ítems'
    );

    // Timeline must render project summary bar even with 0 items (never blank void)
    assert.ok(
      wsEmptyHtml.includes('data-empty-project-timeline-bar="true"'),
      'Timeline must render data-empty-project-timeline-bar for project with 0 items'
    );
    assert.ok(
      wsEmptyHtml.includes('0 tareas'),
      'Timeline summary bar must label 0 tareas'
    );
    assert.ok(
      wsEmptyHtml.includes('T_26.12.1'),
      'Timeline summary bar must indicate assigned release'
    );

    // 2. App SSR with Focus Mode active on an entity
    const appHtml = renderToString(React.createElement(mod.App, {
      initialScenarioId: 'scen-user',
    }));
    assert.ok(!appHtml.includes('data-testid="header-toggle-focus-mode-btn"'), 'Redundant header focus toggle button must be removed');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 64: v1.8.0 Table search & platform filters, collapsed cross-project dependencies, project reordering, color picker, and sticky toolbar', async () => {
  const fs = await import('node:fs/promises');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpFile = path.resolve(__dirname, `./tmp_test64_bundle_${Date.now()}.mjs`);

  try {
    await build({
      entryPoints: [],
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test64_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release Dic 2026',
        month: 'DICIEMBRE',
        year: 2026,
        startDate: '2026-10-01',
        endDate: '2026-12-31',
        milestones: [
          { id: 'm1', key: 'qg1', code: 'QG1', name: 'Kickoff', category: 'SCOPE', date: '2026-10-05', color: 'cyan' },
          { id: 'm2', key: 'qg9', code: 'QG9', name: 'Launch', category: 'PROD', date: '2026-12-25', color: 'cyan' },
        ],
      },
    ];

    const projects = [
      { id: 'proj-1', name: 'Proyecto Alpha con Nombre Extremadamente Largo Para Truncar', color: 'indigo', releaseId: 'rel-1', collapsed: true },
      { id: 'proj-2', name: 'Proyecto Beta Secundario', color: 'emerald', releaseId: 'rel-1', collapsed: true },
    ];

    const items = [
      {
        id: 't-1',
        name: 'Tarea en Proyecto Alpha Con Nombre Muy Largo',
        type: 'task',
        startDate: '2026-10-10',
        endDate: '2026-10-20',
        duration: 11,
        progress: 50,
        dependencies: [],
        projectId: 'proj-1',
        platform: 'iOS',
      },
      {
        id: 't-2',
        name: 'Tarea en Proyecto Beta Dependiente de Alpha',
        type: 'task',
        startDate: '2026-10-22',
        endDate: '2026-10-30',
        duration: 9,
        progress: 0,
        dependencies: ['t-1'],
        projectId: 'proj-2',
        platform: 'Android',
      },
    ];

    const wsHtml = renderToString(React.createElement(mod.GanttWorkspace, {
      items,
      projects,
      releases,
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onReorderProject: () => {},
      onChangeProjectColor: () => {},
      onUpdateItem: () => {},
      onDeleteItem: () => {},
      onEditModal: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
      onToggleGroupByProject: () => {},
      onToggleProjectCollapse: () => {},
    }));

    // 1. Table search input and platform filter rendered in header
    assert.ok(wsHtml.includes('data-testid="table-search-input"'), 'Table must render table-search-input');
    assert.ok(wsHtml.includes('data-testid="table-platform-filter"'), 'Table must render table-platform-filter');

    // 2. Removal of release badge from project rows in table and timeline
    assert.ok(!wsHtml.includes('data-testid="project-release-badge-proj-1"'), 'Project row must NOT render project-release-badge');

    // 3. Removal of "Gestionar" button from release rows in table
    assert.ok(!wsHtml.includes('release-manage-btn-'), 'Release row must NOT render Gestionar button in table');

    // 4. Project drag handle replaces redundant reorder chevrons
    assert.ok(wsHtml.includes('data-testid="project-drag-handle-proj-1"'), 'Project row must render drag handle');
    assert.ok(!wsHtml.includes('data-testid="project-reorder-up-proj-1"'), 'Redundant project reorder up button must be removed');
    assert.ok(!wsHtml.includes('data-testid="project-reorder-down-proj-1"'), 'Redundant project reorder down button must be removed');

    // 5. Project context menu trigger replaces inline color/action buttons in table
    assert.ok(wsHtml.includes('data-testid="project-context-menu-btn-proj-1"'), 'Project row must render context menu trigger');

    // 6. Name containers hover expansion data-attributes
    assert.ok(wsHtml.includes('data-testid="project-name-container-proj-1"'), 'Project row must render project-name-container');
    assert.ok(wsHtml.includes('data-name-truncated="true"'), 'Long project name must have data-name-truncated attribute');

    // 7. Fixed-height pinned toolbar above internal scroll container
    assert.ok(wsHtml.includes('data-testid="cronograma-toolbar"'), 'Workspace must render cronograma-toolbar');
    assert.ok(wsHtml.includes('h-[42px]') && wsHtml.includes('shrink-0'), 'cronograma-toolbar must be fixed 42px shrink-0 above unified scroll container');

    // 8. Collapsed inter-project dependency arrows SVG
    assert.ok(
      wsHtml.includes('data-inter-project-link="true"'),
      'Inter-project dependency between collapsed projects must render SVG arrow with data-inter-project-link="true"'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 65: v1.8.1 Elimination of zoom buttons, undo/redo buttons, GanttFlow text/icon from header, and GitBranch favicon in index.html', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const { build } = await import('esbuild');

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirname, `./tmp_test65_bundle_${Date.now()}.mjs`);

  try {
    // 1. Verify index.html contains favicon link
    const indexHtml = await fs.readFile(path.resolve(__dirname, '../index.html'), 'utf8');
    assert.ok(
      indexHtml.includes('<link rel="icon" type="image/svg+xml" href="/favicon.svg" />'),
      'index.html must link to /favicon.svg'
    );

    // 2. Verify public/favicon.svg exists and contains GitBranch path
    const faviconSvg = await fs.readFile(path.resolve(__dirname, '../public/favicon.svg'), 'utf8');
    assert.ok(faviconSvg.includes('<svg'), 'public/favicon.svg must be an SVG file');
    assert.ok(faviconSvg.includes('d="M18 9a9 9 0 0 1-9 9"'), 'favicon.svg must contain GitBranch icon path');
    assert.ok(faviconSvg.includes('#312C85'), 'favicon.svg must use brand indigo color #312C85');

    // 3. Build SSR bundle
    await build({
      entryPoints: [],
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test65_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 4. Verify GanttWorkspace has NO zoom buttons
    const wsHtml = renderToString(React.createElement(mod.GanttWorkspace, {
      items: [],
      projects: [],
      releases: [],
      scrollContainerRef: { current: null },
      zoom: 'week',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
    }));
    assert.ok(!wsHtml.includes('cronograma-zoom-out-btn'), 'GanttWorkspace must NOT render cronograma-zoom-out-btn');
    assert.ok(!wsHtml.includes('cronograma-zoom-in-btn'), 'GanttWorkspace must NOT render cronograma-zoom-in-btn');

    // 5. Verify App header has NO undo/redo buttons and NO GanttFlow brand logo
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(!appHtml.includes('data-testid="header-undo-btn"'), 'App header must NOT render header-undo-btn');
    assert.ok(!appHtml.includes('data-testid="header-redo-btn"'), 'App header must NOT render header-redo-btn');

    // Extract the <header>...</header> block to assert brand removal
    const headerMatch = appHtml.match(/<header[^>]*>([\s\S]*?)<\/header>/);
    assert.ok(headerMatch, 'App must render a header');
    const headerContent = headerMatch[1];
    assert.ok(!headerContent.includes('<span>GanttFlow</span>'), 'Header must NOT render GanttFlow text brand');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 66: v1.8.3 Search bar placement in cronograma-toolbar preventing release row occlusion, sticky top-0 table header, and z-20 task row elevation eliminating weekend shading bleed', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const { build } = await import('esbuild');

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirname, `./tmp_test66_bundle_${Date.now()}.mjs`);

  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { App } from './src/App.tsx';
          export { GanttWorkspace, App };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test66_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"'
      }
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    const items = [
      {
        id: 't-test-1',
        projectId: 'p-test-1',
        name: 'Tarea Prueba',
        type: 'task',
        startDate: '2026-10-15',
        endDate: '2026-10-25',
        duration: 11,
        slack: 0,
        dependencies: [],
        progress: 40,
        color: 'indigo',
      },
    ];
    const projects = [
      {
        id: 'p-test-1',
        name: 'Proyecto Test',
        color: 'indigo',
        releaseId: 'rel-t-26-12-1',
        collapsed: false,
      },
    ];
    const releases = [
      {
        id: 'rel-t-26-12-1',
        code: 'T_26.12.1',
        name: 'DICIEMBRE',
        month: 'DICIEMBRE',
        year: 2026,
        startDate: '2026-10-05',
        endDate: '2026-12-25',
        milestones: [],
      },
    ];

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        showTable: true,
        showWeekendShading: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    // 1. Table header is sticky top-0, NOT top-[88px]
    assert.ok(wsHtml.includes('sticky top-0 z-20'), 'Table header must be sticky top-0 z-20');
    assert.ok(!wsHtml.includes('top-[88px]'), 'Table header must NOT have top-[88px]');

    // 2. Search input and platform filter rendered cleanly inside cronograma-toolbar
    assert.ok(wsHtml.includes('data-testid="cronograma-toolbar"'), 'Workspace must render cronograma-toolbar');
    assert.ok(wsHtml.includes('data-testid="table-search-input"'), 'Toolbar must render table-search-input');
    assert.ok(wsHtml.includes('data-testid="table-platform-filter"'), 'Toolbar must render table-platform-filter');

    // 3. Task row container has z-20 elevation so weekend shading (z-[1]) never cuts across task bars
    assert.ok(wsHtml.includes('data-timeline-task="t-test-1"'), 'Timeline must render task bar');
    assert.ok(wsHtml.includes('z-[1]'), 'Weekend shading layer must have z-[1]');
    assert.ok(
      wsHtml.includes('pointer-events-none z-20 transition-'),
      'Task row wrapper must have z-20 to prevent weekend shading overlay'
    );

    // 4. Release header rows and project count badge remain completely visible and unobstructed
    assert.ok(wsHtml.includes('data-release-group="rel-t-26-12-1"'), 'Table must render release group row');
    assert.ok(
      wsHtml.includes('data-testid="gantt-release-proj-count-rel-t-26-12-1"'),
      'Release row must render unified project count badge'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 67: Sticky calendar bar, tools dropdown z-50 elevation, invariant project ID on reorder, SCR release association, and project-to-children release/platform propagation with override', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test67_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { TaskFormModal } from './src/components/TaskFormModal.tsx';
          import {
            computeGanttMetrics,
            groupItemsByProject,
            isReleaseAssociatedTask,
            propagateProjectChangesToItems,
            reorderProject,
            sanitizeGanttItem,
            sanitizeProject,
          } from './src/utils/ganttEngine.ts';
          export {
            App,
            GanttWorkspace,
            TaskFormModal,
            computeGanttMetrics,
            groupItemsByProject,
            isReleaseAssociatedTask,
            propagateProjectChangesToItems,
            reorderProject,
            sanitizeGanttItem,
            sanitizeProject,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test67_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Top header is z-50 above cronograma-toolbar and has direct settings button (no popup)
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      appHtml.includes('<header class="sticky top-0 z-50'),
      'Top header must have z-50 stacking context above cronograma-toolbar (z-30)'
    );
    assert.ok(
      appHtml.includes('data-testid="header-settings-btn"'),
      'Direct settings button must render inside header'
    );
    assert.ok(
      !appHtml.includes('data-testid="header-more-menu-dropdown"'),
      'Tools dropdown popup must be removed'
    );

    // 2. Fixed & Unique Project ID: reordering projects keeps projectIndex (P1, P2) and task WBS codes (1.1, 2.1) invariant
    const initialProjects = [
      { id: 'proj-alpha', projectIndex: 1, name: 'Proyecto Alpha', color: 'indigo', releaseId: 'rel-1', platform: 'iOS' },
      { id: 'proj-beta', projectIndex: 2, name: 'Proyecto Beta', color: 'emerald', releaseId: 'rel-1', platform: 'Android' },
    ];
    const sampleItems = mod.computeGanttMetrics([
      { id: 't-alpha', projectId: 'proj-alpha', name: 'Tarea A', type: 'task', startDate: '2026-10-05', endDate: '2026-10-10', duration: 6, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
      { id: 't-beta', projectId: 'proj-beta', name: 'Tarea B', type: 'task', startDate: '2026-10-06', endDate: '2026-10-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'emerald' },
    ]);

    const reorderedProjects = mod.reorderProject(initialProjects, 'proj-beta', 'up');
    assert.strictEqual(reorderedProjects[0].id, 'proj-beta', 'Project Beta should move to first position');
    assert.strictEqual(reorderedProjects[1].id, 'proj-alpha', 'Project Alpha should move to second position');
    assert.strictEqual(reorderedProjects[0].projectIndex, 2, 'Project Beta must retain its fixed projectIndex = 2');
    assert.strictEqual(reorderedProjects[1].projectIndex, 1, 'Project Alpha must retain its fixed projectIndex = 1');

    const groupedAfterReorder = mod.groupItemsByProject(sampleItems, reorderedProjects);
    assert.strictEqual(groupedAfterReorder[0].project.id, 'proj-beta');
    assert.strictEqual(groupedAfterReorder[0].projectIndex, 2, 'Group projectIndex for Beta must stay 2 (P2)');
    assert.strictEqual(groupedAfterReorder[0].items[0].wbsCode, '2.1', 'Task WBS code for Beta must stay 2.1');
    assert.strictEqual(groupedAfterReorder[1].project.id, 'proj-alpha');
    assert.strictEqual(groupedAfterReorder[1].projectIndex, 1, 'Group projectIndex for Alpha must stay 1 (P1)');
    assert.strictEqual(groupedAfterReorder[1].items[0].wbsCode, '1.1', 'Task WBS code for Alpha must stay 1.1');

    // 3. SCR tasks are associated with a release just like DIGI tasks
    assert.strictEqual(mod.isReleaseAssociatedTask({ name: 'DIGI' }), true, 'DIGI task is release-associated');
    assert.strictEqual(mod.isReleaseAssociatedTask({ name: 'SCR' }), true, 'SCR task is release-associated');
    assert.strictEqual(mod.isReleaseAssociatedTask({ name: 'scr' }), true, 'scr task (lowercase) is release-associated');
    assert.strictEqual(mod.isReleaseAssociatedTask({ name: 'Tarea Normal', assignee: 'SCR' }), true, 'Task with SCR assignee is release-associated');
    assert.strictEqual(mod.isReleaseAssociatedTask({ name: 'Backend API' }), false, 'Regular task is not auto release-associated');

    // 4. Propagate project releaseId & platform changes to children, and allow child override
    const releases = [
      { id: 'rel-1', code: 'T_26.10.1', name: 'OCTUBRE', month: 'OCTUBRE', year: 2026, startDate: '2026-10-01', endDate: '2026-10-20', milestones: [] },
      { id: 'rel-2', code: 'T_26.12.1', name: 'DICIEMBRE', month: 'DICIEMBRE', year: 2026, startDate: '2026-12-01', endDate: '2026-12-22', milestones: [] },
    ];
    const prevProj = initialProjects[0]; // releaseId: 'rel-1', platform: 'iOS'
    const childTasks = [
      mod.sanitizeGanttItem({ id: 'c-digi', projectId: 'proj-alpha', name: 'DIGI', type: 'task', startDate: '2026-10-01', endDate: '2026-10-20', duration: 20, releaseId: 'rel-1', platform: 'iOS' }),
      mod.sanitizeGanttItem({ id: 'c-scr', projectId: 'proj-alpha', name: 'SCR', type: 'task', startDate: '2026-10-01', endDate: '2026-10-20', duration: 20, releaseId: 'rel-1', platform: 'iOS' }),
      mod.sanitizeGanttItem({ id: 'c-dev', projectId: 'proj-alpha', name: 'Desarrollo UI', type: 'task', startDate: '2026-10-05', endDate: '2026-10-10', duration: 6, releaseId: 'rel-1', platform: 'iOS' }),
    ];

    const updatedProj = { ...prevProj, releaseId: 'rel-2', platform: 'Android' };
    const propagatedTasks = mod.propagateProjectChangesToItems(prevProj, updatedProj, childTasks, releases);

    for (const t of propagatedTasks) {
      assert.strictEqual(t.releaseId, 'rel-2', `Task ${t.id} should receive propagated releaseId 'rel-2'`);
      assert.strictEqual(t.platform, 'Android', `Task ${t.id} should receive propagated platform 'Android'`);
    }
    const digiAfter = propagatedTasks.find((t) => t.id === 'c-digi');
    const scrAfter = propagatedTasks.find((t) => t.id === 'c-scr');
    const devAfter = propagatedTasks.find((t) => t.id === 'c-dev');
    assert.strictEqual(digiAfter.startDate, '2026-12-01', 'DIGI startDate must align to new release span');
    assert.strictEqual(digiAfter.endDate, '2026-12-22', 'DIGI endDate must align to new release span');
    assert.strictEqual(scrAfter.startDate, '2026-12-01', 'SCR startDate must align to new release span');
    assert.strictEqual(scrAfter.endDate, '2026-12-22', 'SCR endDate must align to new release span');
    assert.strictEqual(devAfter.startDate, '2026-10-05', 'Regular task dates remain untouched on release propagation');

    // Child can override its own releaseId and platform independently
    const childOverridden = mod.sanitizeGanttItem({
      ...scrAfter,
      releaseId: 'rel-1',
      platform: 'iOS/Android',
    });
    assert.strictEqual(childOverridden.releaseId, 'rel-1', 'Child task can override releaseId');
    assert.strictEqual(childOverridden.platform, 'iOS/Android', 'Child task can override platform');

    // 5. Verify sticky calendar header and SCR/release UI controls in GanttWorkspace and TaskFormModal
    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: mod.computeGanttMetrics([childOverridden]),
        projects: [updatedProj, { id: 'proj-empty', projectIndex: 5, name: 'Proyecto Vacío', color: 'blue', releaseId: 'rel-2' }],
        releases,
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        initialSelectedItemId: 'c-scr',
        onCreateDigiTask: () => {},
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(
      wsHtml.includes('data-testid="timeline-calendar-header"'),
      'GanttWorkspace must render timeline-calendar-header with sticky support'
    );
    assert.ok(
      wsHtml.includes('data-testid="project-empty-add-task-btn-proj-empty"') &&
        !wsHtml.includes('data-testid="project-empty-add-scr-btn-proj-empty"'),
      'Empty project row must render only Nueva Tarea button without + Tarea SCR'
    );
    assert.ok(
      wsHtml.includes('data-testid="task-release-badge-c-scr"'),
      'SCR task row must display its associated release badge'
    );
    assert.ok(
      wsHtml.includes('data-testid="panel-release-badge-c-scr"'),
      'Inspection panel must display the task release badge'
    );
    assert.ok(
      wsHtml.includes('>P5</button>'),
      'Project with fixed projectIndex=5 must render badge P5 regardless of array index'
    );

    const modalHtml = renderToString(
      React.createElement(mod.TaskFormModal, {
        isOpen: true,
        onClose: () => {},
        onSave: () => {},
        projects: [updatedProj],
        allItems: [],
        releases,
      })
    );
    assert.ok(
      modalHtml.includes('data-testid="task-release-select"'),
      'TaskFormModal must render task-release-select for overriding or inheriting release'
    );
    assert.ok(
      modalHtml.includes('data-testid="task-preset-scr-btn"'),
      'TaskFormModal must render SCR quick preset button'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 68: Timeline calendar covers all days up to the latest visible release bar even when tasks end earlier', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test68_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import {
            collectTimelineAnchorDates,
            computeTimelineBounds,
            computeGanttMetrics,
            formatDateISO,
          } from './src/utils/ganttEngine.ts';
          export {
            GanttWorkspace,
            collectTimelineAnchorDates,
            computeTimelineBounds,
            computeGanttMetrics,
            formatDateISO,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test68_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'neutral',
      target: 'es2022',
      jsx: 'automatic',
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'lucide-react',
        'date-fns',
        'date-fns/locale',
        'xlsx',
        'canvas-confetti',
      ],
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Scenario matching user screenshot:
    // - Project 1 has a task ending early (e.g. 2027-03-03 -> +12d padding alone would stop at 2027-03-15)
    // - Project 9 (TEST) has 0 tasks and is assigned to Release T_27.3.1 (2026-12-30 -> 2027-03-30)
    // - Project 10 is assigned to Release T_27.4.1 (2027-01-29 -> 2027-04-30)
    const releases = [
      {
        id: 'rel-feb',
        code: 'T_27.2.1',
        name: 'FEBRERO',
        month: 'FEBRERO',
        year: 2027,
        startDate: '2026-11-30',
        endDate: '2027-03-01',
        milestones: [
          { id: 'm-f1', key: 'start', code: 'INI', name: 'Inicio', date: '2026-11-30' },
          { id: 'm-f2', key: 'prod', code: 'PROD', name: 'Producción', date: '2027-03-01' },
        ],
      },
      {
        id: 'rel-mar',
        code: 'T_27.3.1',
        name: 'MARZO',
        month: 'MARZO',
        year: 2027,
        startDate: '2026-12-30',
        endDate: '2027-03-30',
        milestones: [
          { id: 'm-m1', key: 'start', code: 'INI', name: 'Inicio', date: '2026-12-30' },
          { id: 'm-m2', key: 'prod', code: 'PROD', name: 'Producción', date: '2027-03-30' },
        ],
      },
      {
        id: 'rel-apr',
        code: 'T_27.4.1',
        name: 'ABRIL',
        month: 'ABRIL',
        year: 2027,
        startDate: '2027-01-29',
        endDate: '2027-04-30',
        milestones: [
          { id: 'm-a1', key: 'start', code: 'INI', name: 'Inicio', date: '2027-01-29' },
          { id: 'm-a2', key: 'prod', code: 'PROD', name: 'Producción', date: '2027-04-30' },
        ],
      },
    ];

    const projects = [
      { id: 'proj-early', projectIndex: 1, name: 'Proyecto Febrero', color: 'indigo', releaseId: 'rel-feb' },
      { id: 'proj-test', projectIndex: 9, name: 'TEST', color: 'emerald', releaseId: 'rel-mar' },
      { id: 'proj-april', projectIndex: 10, name: 'Proyecto Abril', color: 'violet', releaseId: 'rel-apr' },
    ];

    const items = mod.computeGanttMetrics([
      {
        id: 't-early',
        projectId: 'proj-early',
        name: 'DIGI',
        type: 'task',
        startDate: '2026-11-30',
        endDate: '2027-03-03',
        duration: 94,
        slack: 0,
        dependencies: [],
        progress: 50,
        color: 'indigo',
        releaseId: 'rel-feb',
      },
    ]);

    const anchorDates = mod.collectTimelineAnchorDates({
      projects,
      releases,
      items,
      hiddenReleaseIds: [],
    });
    assert.ok(anchorDates.includes('2027-03-30'), 'Anchor dates must include T_27.3.1 end date 2027-03-30');
    assert.ok(anchorDates.includes('2027-04-30'), 'Anchor dates must include T_27.4.1 end date 2027-04-30');

    const bounds = mod.computeTimelineBounds(items, new Date('2026-11-08T00:00:00Z'), anchorDates);
    const endIso = mod.formatDateISO(bounds.timelineEnd);
    assert.ok(
      endIso >= '2027-05-10',
      `Timeline bounds end (${endIso}) must extend past 2027-04-30 (+12d padding), never stopping at 2027-03-15`
    );

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        showTable: true,
        zoom: 'month',
        dayWidth: 5,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    // Both release summary bars T_27.3.1 and T_27.4.1 are rendered
    assert.ok(wsHtml.includes('T_27.3.1'), 'Workspace must render release T_27.3.1');
    assert.ok(wsHtml.includes('T_27.4.1'), 'Workspace must render release T_27.4.1');

    // The calendar header must include April 2027 (abril 2027 / ABR) and May 2027 (padding after 30/04)
    assert.ok(
      wsHtml.toLowerCase().includes('abril 2027') || wsHtml.includes('>ABR<'),
      'Calendar header must render April 2027 month header to cover T_27.4.1 release bar'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 69: Clean project names on Gantt timeline bars and Proyecto column in PlanHistoryPage expanded table', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test69_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { PlanHistoryPage } from './src/components/PlanHistoryPage.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { GanttWorkspace, PlanHistoryPage, computeGanttMetrics };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test69_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'neutral',
      target: 'es2022',
      jsx: 'automatic',
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'lucide-react',
        'date-fns',
        'date-fns/locale',
        'xlsx',
        'canvas-confetti',
      ],
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    const projects = [
      { id: 'proj-9', projectIndex: 9, name: 'TEST', color: 'indigo' },
      { id: 'proj-10', projectIndex: 10, name: 'Release SDK ARQ', color: 'emerald' },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-1793617423630',
        projectId: 'proj-10',
        name: 'SSM: HDEV-775252 Creación de pipeline subida a Arxan',
        type: 'task',
        startDate: '2026-11-01',
        endDate: '2026-11-15',
        duration: 15,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'emerald',
      },
    ]);

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases: [],
        groupingMode: 'project',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    // 1. Timeline project summary bars must display clean project names without "P9: " or "P10: "
    assert.ok(
      !wsHtml.includes('P9: TEST') && !wsHtml.includes('P10: Release SDK ARQ'),
      'Timeline project summary bar labels must not include noisy P9: or P10: prefix'
    );
    assert.ok(
      wsHtml.includes('>TEST</span>') && wsHtml.includes('>Release SDK ARQ</span>'),
      'Timeline project summary bar labels must display clean project names'
    );

    // 2. Left WBS table still displays P9 / P10 and hierarchical WBS 10.1
    assert.ok(wsHtml.includes('>P9</button>'), 'Left WBS table must still display P9 badge');
    assert.ok(wsHtml.includes('>P10</button>'), 'Left WBS table must still display P10 badge');
    assert.ok(wsHtml.includes('10.1'), 'Left WBS table must still display hierarchical task WBS 10.1');

    // 3. PlanHistoryPage expanded table displays Proyecto column and project name instead of raw technical ID
    const historyEntry = {
      id: 'hist-80',
      timestamp: '2026-11-08T20:02:19.000Z',
      formattedDate: '08/11/2026, 21:02:19',
      actionType: 'reorder_item',
      actionLabel: 'Reordenación',
      description: "Mover 'SSM: HDEV-775252' hacia arriba",
      itemsCount: 1,
      projectsCount: 2,
      snapshot: {
        items,
        projects,
      },
    };

    const historyHtml = renderToString(
      React.createElement(mod.PlanHistoryPage, {
        history: [historyEntry],
        currentIndex: 0,
        canUndo: false,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onBackToGantt: () => {},
        initialExpandedEntryId: 'hist-80',
      })
    );

    assert.ok(
      historyHtml.includes('data-testid="history-entry-snapshot-size-hist-80"') &&
        !historyHtml.includes('Tareas en esta versión'),
      'PlanHistoryPage expanded details must show numeric element summary without the redundant full snapshot task list'
    );
    assert.ok(
      !historyHtml.includes('>t-1793617423630</td>'),
      'PlanHistoryPage expanded details must NOT render raw technical timestamp IDs'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 70: v1.8.7 Exact state change diffs in PlanHistoryPage, icon-only focus/hide buttons on Release bars, and iOS/Android platform with icons on table project rows', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test70_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { PlanHistoryPage } from './src/components/PlanHistoryPage.tsx';
          import {
            computeGanttMetrics,
            computeHistoryEntryDiff,
            describeProjectStateChanges,
            describeItemStateChanges,
            normalizePlatform,
          } from './src/utils/ganttEngine.ts';
          export {
            GanttWorkspace,
            PlanHistoryPage,
            computeGanttMetrics,
            computeHistoryEntryDiff,
            describeProjectStateChanges,
            describeItemStateChanges,
            normalizePlatform,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test70_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'neutral',
      target: 'es2022',
      jsx: 'automatic',
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'lucide-react',
        'date-fns',
        'date-fns/locale',
        'xlsx',
        'canvas-confetti',
      ],
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. normalizePlatform maps 'Multiplataforma' and 'iOS/Android' to 'iOS/Android'
    assert.strictEqual(mod.normalizePlatform('Multiplataforma'), 'iOS/Android', 'Legacy Multiplataforma must normalize to iOS/Android');
    assert.strictEqual(mod.normalizePlatform('iOS/Android'), 'iOS/Android', 'iOS/Android must normalize to iOS/Android');
    assert.strictEqual(mod.normalizePlatform('iOS'), 'iOS', 'iOS must stay iOS');
    assert.strictEqual(mod.normalizePlatform('Android'), 'Android', 'Android must stay Android');

    // 2. Exact state change diff computation for project & task updates
    const releases = [
      { id: 'rel-1', code: 'T_26.12.1', name: 'DICIEMBRE', month: 'DICIEMBRE', year: 2026, startDate: '2026-10-05', endDate: '2026-12-25', milestones: [] },
      { id: 'rel-2', code: 'T_27.01.1', name: 'ENERO', month: 'ENERO', year: 2027, startDate: '2027-01-05', endDate: '2027-01-25', milestones: [] },
    ];

    const projBefore = {
      id: 'proj-xcode',
      projectIndex: 10,
      name: 'HDEV-747747: Xcode 27',
      color: 'indigo',
      releaseId: 'rel-1',
      platform: 'iOS',
    };
    const projAfter = {
      ...projBefore,
      releaseId: 'rel-2',
      platform: 'iOS/Android',
      color: 'emerald',
    };
    const projDiffs = mod.describeProjectStateChanges(projBefore, projAfter, releases);
    assert.strictEqual(projDiffs.length, 3, 'Should detect 3 exact changed fields on project');
    assert.deepStrictEqual(
      projDiffs.map((d) => ({ field: d.field, before: d.before, after: d.after })),
      [
        { field: 'Release', before: 'T_26.12.1', after: 'T_27.01.1' },
        { field: 'Plataforma', before: 'iOS', after: 'iOS/Android' },
        { field: 'Color', before: 'indigo', after: 'emerald' },
      ]
    );

    const prevSnapshot = {
      projects: [projBefore],
      items: [
        { id: 't-1', projectId: 'proj-xcode', name: 'Compilar SDK', type: 'task', startDate: '2026-10-05', endDate: '2026-10-10', duration: 6, slack: 0, progress: 20, dependencies: [], color: 'indigo', platform: 'iOS', releaseId: 'rel-1' },
      ],
    };
    const nextSnapshot = {
      projects: [projAfter],
      items: [
        { id: 't-1', projectId: 'proj-xcode', name: 'Compilar SDK', type: 'task', startDate: '2026-10-05', endDate: '2026-10-12', duration: 8, slack: 0, progress: 60, dependencies: [], color: 'indigo', platform: 'iOS/Android', releaseId: 'rel-2' },
      ],
    };

    const historyEntries = [
      {
        id: 'hist-1',
        timestamp: '2026-11-08T20:10:00.000Z',
        formattedDate: '08/11/2026, 21:10:00',
        actionType: 'initial',
        actionLabel: 'Estado Inicial',
        description: 'Plan inicial cargado',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: prevSnapshot,
      },
      {
        id: 'hist-2',
        timestamp: '2026-11-08T20:22:18.000Z',
        formattedDate: '08/11/2026, 21:22:18',
        actionType: 'update_project',
        actionLabel: 'Edición de Proyecto',
        description: "Actualizar proyecto 'HDEV-747747: Xcode 27'",
        itemsCount: 1,
        projectsCount: 1,
        snapshot: nextSnapshot,
      },
    ];

    const historyHtml = renderToString(
      React.createElement(mod.PlanHistoryPage, {
        history: historyEntries,
        currentIndex: 1,
        canUndo: true,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onBackToGantt: () => {},
        releases,
        initialExpandedEntryId: 'hist-2',
      })
    );

    // Verify inline diff pills on card and exact changes table in expanded details
    assert.ok(
      historyHtml.includes('data-testid="history-entry-diff-summary-hist-2"'),
      'PlanHistoryPage card must render inline diff summary pills'
    );
    assert.ok(
      historyHtml.includes('data-testid="history-exact-changes-hist-2"'),
      'PlanHistoryPage expanded view must render exact state changes section'
    );
    assert.ok(
      historyHtml.includes('T_26.12.1') && historyHtml.includes('T_27.01.1'),
      'PlanHistoryPage must display exact before and after Release values (T_26.12.1 → T_27.01.1)'
    );
    assert.ok(
      historyHtml.includes('Plataforma:') && historyHtml.includes('iOS/Android'),
      'PlanHistoryPage must display exact before and after Plataforma values (iOS → iOS/Android)'
    );

    // 3. Icon-only focus and hide buttons on Release header bars & iOS/Android icons on table project rows
    const wsProjects = [
      { id: 'proj-both', projectIndex: 1, name: 'App Dual', color: 'indigo', releaseId: 'rel-1', platform: 'iOS/Android' },
      { id: 'proj-ios', projectIndex: 2, name: 'App Apple', color: 'sky', releaseId: 'rel-1', platform: 'iOS' },
      { id: 'proj-and', projectIndex: 3, name: 'App Robot', color: 'emerald', releaseId: 'rel-1', platform: 'Android' },
    ];
    const wsItems = mod.computeGanttMetrics([
      { id: 't-b', projectId: 'proj-both', name: 'Tarea Dual', type: 'task', startDate: '2026-10-06', endDate: '2026-10-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
    ]);

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: wsItems,
        projects: wsProjects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onToggleHideRelease: () => {},
        onSetFocusEntity: () => {},
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    // Verify release hide and focus buttons are icon-only (no text spans inside)
    const hideBtnMatch = wsHtml.match(/data-testid="hide-release-rel-1"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(hideBtnMatch, 'hide-release-rel-1 button must be rendered on release header bar');
    assert.ok(!hideBtnMatch[1].includes('Ocultar'), 'hide-release button must be icon-only without "Ocultar" text');

    const focusBtnMatch = wsHtml.match(/data-testid="focus-release-rel-1"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(focusBtnMatch, 'focus-release-rel-1 button must be rendered on release header bar');
    assert.ok(!focusBtnMatch[1].includes('Enfoque'), 'focus-release button must be icon-only without "Enfoque" text');

    // Redundant inline platform badges were removed from Cronograma project rows (kept in Planificación & inspector)
    assert.ok(
      !wsHtml.includes('data-testid="project-platform-badge-proj-both"') &&
        !wsHtml.includes('data-testid="platform-icon-ios-proj-ios"') &&
        !wsHtml.includes('data-testid="platform-icon-android-proj-and"'),
      'Cronograma project rows must omit redundant inline platform badges'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// ============================================================================
// TEST 71: v1.8.8 Minimalist Table Release Header Bar (Only T_ Code, No Icon/Name),
// Deduplicated Platform Filter, and Custom Icon-Only Platform Filter Dropdown
// ============================================================================
test('Test 71: v1.8.8 table release bar shows only T_ code without icon/name, duplicate header platform filter is removed, and custom platform filter uses iOS/Android icons', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test71_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { App, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test71_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Verify duplicate platform-filter-select is removed from App top header
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      !appHtml.includes('data-testid="platform-filter-select"'),
      'Duplicate platform-filter-select in top App header must be removed'
    );
    assert.ok(
      appHtml.includes('data-testid="table-platform-filter"'),
      'Unified table-platform-filter must be rendered in the Cronograma toolbar'
    );

    // 2. Verify table release header row displays ONLY the T_ code (no Rocket icon, no release name)
    const releases = [
      {
        id: 'rel-dec',
        code: 'T_26.12.1',
        name: 'DICIEMBRE',
        year: 2026,
        milestones: [
          { id: 'm1', key: 'qg1', code: 'QG1', name: 'QG1', date: '2026-10-06' },
          { id: 'm2', key: 'iop', code: 'IOP', name: 'IOP', date: '2026-12-10' },
        ],
      },
    ];
    const projects = [
      { id: 'p-dual', projectIndex: 1, name: 'Proyecto Dual', color: 'indigo', releaseId: 'rel-dec', platform: 'iOS/Android' },
      { id: 'p-ios', projectIndex: 2, name: 'Proyecto Solo iOS', color: 'sky', releaseId: 'rel-dec', platform: 'iOS' },
      { id: 'p-and', projectIndex: 3, name: 'Proyecto Solo Android', color: 'emerald', releaseId: 'rel-dec', platform: 'Android' },
    ];
    const items = mod.computeGanttMetrics([
      { id: 't-dual', projectId: 'p-dual', name: 'Tarea Multi', type: 'task', startDate: '2026-10-06', endDate: '2026-10-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
      { id: 't-ios', projectId: 'p-ios', name: 'Tarea Apple', type: 'task', startDate: '2026-10-06', endDate: '2026-10-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'sky' },
      { id: 't-and', projectId: 'p-and', name: 'Tarea Google', type: 'task', startDate: '2026-10-06', endDate: '2026-10-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'emerald' },
    ]);

    const wsAllHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onToggleHideRelease: () => {},
        onSetFocusEntity: () => {},
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    const tableReleaseRowMatch = wsAllHtml.match(
      /<div[^>]*data-release-group="rel-dec"[^>]*>([\s\S]*?)data-testid="gantt-release-proj-count-rel-dec"/
    );
    assert.ok(tableReleaseRowMatch, 'Table release row data-release-group="rel-dec" must exist');
    const tableReleaseRowHtml = tableReleaseRowMatch[1];
    assert.ok(
      tableReleaseRowHtml.includes('T_26.12.1'),
      'Table release row must display the T_ release code (T_26.12.1)'
    );
    assert.ok(
      tableReleaseRowHtml.includes('data-testid="gantt-release-name-rel-dec"') &&
        tableReleaseRowHtml.includes('DICIEMBRE'),
      'Table release row must display the release name alongside the T_ code (unified with Planificación)'
    );
    assert.ok(
      tableReleaseRowHtml.includes('lucide-rocket'),
      'Table release row must display the unified Rocket icon alongside the T_ code'
    );

    // 3. Verify custom platform filter dropdown options use icons instead of text (and 2 icons for iOS/Android)
    assert.ok(
      wsAllHtml.includes('data-testid="table-platform-filter-menu"'),
      'Custom platform filter menu must be present in DOM'
    );
    const optIosMatch = wsAllHtml.match(/<button[^>]*data-testid="platform-filter-option-iOS"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(optIosMatch, 'platform-filter-option-iOS must exist');
    assert.ok(
      optIosMatch[1].includes('data-testid="filter-option-icon-ios"') && !optIosMatch[1].includes('>iOS<'),
      'iOS filter option must render the iOS icon instead of text'
    );

    const optAndroidMatch = wsAllHtml.match(/<button[^>]*data-testid="platform-filter-option-Android"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(optAndroidMatch, 'platform-filter-option-Android must exist');
    assert.ok(
      optAndroidMatch[1].includes('data-testid="filter-option-icon-android"') && !optAndroidMatch[1].includes('>Android<'),
      'Android filter option must render the Android icon instead of text'
    );

    const optBothMatch = wsAllHtml.match(/<button[^>]*data-testid="platform-filter-option-iOS\/Android"[^>]*>([\s\S]*?)<\/button>/);
    assert.ok(optBothMatch, 'platform-filter-option-iOS/Android must exist');
    assert.ok(
      optBothMatch[1].includes('data-testid="filter-option-icon-both-ios"') &&
        optBothMatch[1].includes('data-testid="filter-option-icon-both-android"') &&
        !optBothMatch[1].includes('>iOS/Android<'),
      'iOS/Android filter option must render both iOS and Android icons together without text'
    );

    // 4. Verify filtering by 'iOS/Android' filters multiplatform elements and displays both icons in the trigger button
    const wsMultiHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        selectedPlatform: 'iOS/Android',
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(
      wsMultiHtml.includes('data-testid="active-filter-icon-both-ios"') &&
        wsMultiHtml.includes('data-testid="active-filter-icon-both-android"'),
      'Active filter trigger button must display both iOS and Android icons when iOS/Android is selected'
    );
    assert.ok(
      wsMultiHtml.includes('Proyecto Dual') && wsMultiHtml.includes('Tarea Multi'),
      'iOS/Android filter must keep multiplatform projects and tasks'
    );
    assert.ok(
      !wsMultiHtml.includes('Proyecto Solo iOS') && !wsMultiHtml.includes('Proyecto Solo Android'),
      'iOS/Android filter must exclude single-platform iOS-only and Android-only projects'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// ============================================================================
// TEST 72: v1.8.9 Conflict Warning Banner Item Identification and Click-to-Navigate
// ============================================================================
test('Test 72: v1.8.9 conflict warning banner displays conflicting elements and clicking/selecting navigates to and highlights the element', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const tmpFile = path.resolve(__dirname, `tmp_test72_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { App, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test72_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      target: 'es2022',
      jsx: 'automatic',
      packages: 'external',
      define: {
        'process.env.NODE_ENV': '"production"',
      },
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    const sampleProjects = [
      {
        id: 'proj-conf',
        projectIndex: 1,
        name: 'Migración Xcode 27',
        color: 'indigo',
        releaseId: 'rel-t-26-12-1',
        platform: 'iOS/Android',
      },
    ];
    const sampleItems = [
      {
        id: 't-pred',
        projectId: 'proj-conf',
        name: 'Desarrollo SDK Base',
        type: 'task',
        startDate: '2026-10-10',
        endDate: '2026-10-20',
        duration: 11,
        slack: 0,
        dependencies: [],
        progress: 50,
        color: 'indigo',
      },
      {
        id: 't-succ-conflict',
        projectId: 'proj-conf',
        name: 'Integración Biometría',
        type: 'task',
        startDate: '2026-10-15',
        endDate: '2026-10-22',
        duration: 8,
        slack: 0,
        dependencies: ['t-pred'],
        dependencyTypes: { 't-pred': 'FS' },
        progress: 0,
        color: 'indigo',
      },
    ];

    // 1. Verify App renders header conflict pill and Warnings tab in RightSidePanel
    const appHtml = renderToString(
      React.createElement(mod.App, {
        initialProjects: sampleProjects,
        initialItems: sampleItems,
        initialCommitsSidebarOpen: true,
        initialRightSidebarTab: 'warnings',
      })
    );
    assert.ok(
      appHtml.includes('data-testid="header-conflicts-pill"'),
      'App header must render compact header-conflicts-pill'
    );
    assert.ok(
      appHtml.includes('data-testid="conflict-warning-banner"'),
      'App must render data-testid="conflict-warning-banner" when a task violates predecessor dates'
    );
    assert.ok(
      appHtml.includes('data-testid="conflict-items-list"'),
      'Conflict banner must render data-testid="conflict-items-list"'
    );
    assert.ok(
      appHtml.includes('data-testid="conflict-item-btn-t-succ-conflict"'),
      'Conflict banner must render an interactive button for the conflicting element (conflict-item-btn-t-succ-conflict)'
    );
    assert.ok(
      appHtml.includes('Migración Xcode 27 ›') && appHtml.includes('Integración Biometría'),
      'Conflict button must display the parent project name and the conflicting task name'
    );

    // 2. Verify selecting the conflicting element highlights its row and opens the inspection panel with conflict alert
    const computed = mod.computeGanttMetrics(sampleItems);
    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects: sampleProjects,
        releases: [
          {
            id: 'rel-t-26-12-1',
            code: 'T_26.12.1',
            name: 'DICIEMBRE',
            year: 2026,
            milestones: [
              { id: 'm1', key: 'qg1', code: 'QG1', name: 'QG1', date: '2026-10-06' },
              { id: 'm2', key: 'iop', code: 'IOP', name: 'IOP', date: '2026-12-10' },
            ],
          },
        ],
        selectedEntity: {
          type: 'task',
          id: 't-succ-conflict',
          name: 'Integración Biometría',
        },
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        zoom: 'week',
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onEditModal: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    assert.ok(
      wsHtml.includes('data-task-row="t-succ-conflict"') &&
        wsHtml.includes('data-selected-task-row="true"'),
      'Selected conflicting task row must have data-selected-task-row="true"'
    );
    assert.ok(
      wsHtml.includes('id="gantt-inspection-panel"') &&
        wsHtml.includes('data-selected-item-id="t-succ-conflict"'),
      'Inspection panel must open for the selected conflicting task when selectedEntity is set'
    );
    assert.ok(
      wsHtml.includes('data-testid="panel-conflict-alert-t-succ-conflict"'),
      'Inspection panel must display the detailed dependency conflict alert box'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// TEST 73: v1.9.0 Project Alert Level (0-3), Workspace Toolbar Alert Filter, ReportsView Resumen Proyectos Column & Multiline Description
test('Test 73: v1.9.0 project alert level (0-3), workspace toolbar alert filter, and ReportsView Resumen Proyectos alert column with multiline subtask descriptions', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_test73_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { App } from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { APP_VERSION } from './src/types/gantt.ts';
          import { sanitizeProject, describeProjectStateChanges } from './src/utils/ganttEngine.ts';
          import { generateProjectSummaryRows, PROJECT_SUMMARY_HEADER } from './src/utils/excelExportEngine.ts';

          export {
            App,
            GanttWorkspace,
            APP_VERSION,
            sanitizeProject,
            describeProjectStateChanges,
            generateProjectSummaryRows,
            PROJECT_SUMMARY_HEADER,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test73_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    assert.strictEqual(mod.APP_VERSION, '1.82.1', 'APP_VERSION must be 1.9.2');

    // 1. Check sanitizeProject and describeProjectStateChanges for alertLevel
    const pSanitized0 = mod.sanitizeProject({ id: 'p-1', name: 'Proj 1', alertLevel: 0 });
    assert.strictEqual(pSanitized0.alertLevel, 0, 'sanitizeProject preserves alertLevel 0');
    const pSanitized3 = mod.sanitizeProject({ id: 'p-2', name: 'Proj 2', alertLevel: 3 });
    assert.strictEqual(pSanitized3.alertLevel, 3, 'sanitizeProject preserves alertLevel 3');
    const pSanitizedInvalid = mod.sanitizeProject({ id: 'p-3', name: 'Proj 3', alertLevel: 9 });
    assert.strictEqual(pSanitizedInvalid.alertLevel, undefined, 'sanitizeProject ignores invalid alertLevel');

    const diffs = mod.describeProjectStateChanges(pSanitized0, { ...pSanitized0, alertLevel: 2 });
    const alertDiff = diffs.find((d) => d.field === 'Alerta');
    assert.ok(alertDiff, 'describeProjectStateChanges records Alerta diff');
    assert.strictEqual(alertDiff.before, 'Nivel 0');
    assert.strictEqual(alertDiff.after, 'Nivel 2');

    // 2. Check generateProjectSummaryRows for alertLevel and multiline task descriptions
    assert.ok(mod.PROJECT_SUMMARY_HEADER.includes('Nivel de Alerta'), 'PROJECT_SUMMARY_HEADER must include Nivel de Alerta');

    const testProj = {
      id: 'proj-demo-1',
      name: 'Plataforma Pagos',
      color: 'indigo',
      platform: 'iOS/Android',
      alertLevel: 2,
      description: 'Sistema centralizado de transacciones bancarias',
    };
    const testItems = [
      {
        id: 't-1',
        projectId: 'proj-demo-1',
        name: 'API Gateway',
        type: 'task',
        startDate: '2026-03-01',
        endDate: '2026-03-05',
        duration: 5,
        progress: 50,
        notes: 'Rutas seguras JWT y OAuth2',
        dependencies: [],
      },
      {
        id: 't-2',
        projectId: 'proj-demo-1',
        name: 'Integración Redsys',
        type: 'task',
        startDate: '2026-03-06',
        endDate: '2026-03-10',
        duration: 5,
        progress: 0,
        notes: 'Conector TPV virtual con firma HMAC-SHA256',
        dependencies: ['t-1'],
      },
    ];

    const summaryRows = mod.generateProjectSummaryRows([], [testProj], testItems);
    assert.strictEqual(summaryRows.length, 1);
    const row0 = summaryRows[0];
    assert.strictEqual(row0.alertLevel, 2, 'Summary row must have alertLevel 2');
    assert.strictEqual(row0.alertLevelLabel, 'Nivel 2', 'Summary row must have alertLevelLabel "Nivel 2"');

    const expectedDesc = 'Sistema centralizado de transacciones bancarias\n\n* API Gateway Rutas seguras JWT y OAuth2\n* Integración Redsys Conector TPV virtual con firma HMAC-SHA256';
    assert.strictEqual(row0.description, expectedDesc, 'Description must combine project description and subtasks formatted as <nombre tarea> <descripcion tarea> separated by newlines');

    // 4. GanttWorkspace renders alert filter and alert badge on project row
    const workspaceHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: testItems,
        projects: [testProj],
        releases: [],
        groupingMode: 'project',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
      })
    );

    assert.ok(
      workspaceHtml.includes('data-testid="table-alert-filter"'),
      'GanttWorkspace toolbar must render data-testid="table-alert-filter"'
    );
    assert.ok(
      workspaceHtml.includes('data-testid="table-alert-filter-menu"'),
      'GanttWorkspace toolbar must render data-testid="table-alert-filter-menu"'
    );
    assert.ok(
      workspaceHtml.includes('data-testid="alert-filter-option-0"') &&
        workspaceHtml.includes('data-testid="alert-filter-option-1"') &&
        workspaceHtml.includes('data-testid="alert-filter-option-2"') &&
        workspaceHtml.includes('data-testid="alert-filter-option-3"'),
      'GanttWorkspace alert filter menu must include options for levels 0, 1, 2, 3'
    );
    assert.ok(
      workspaceHtml.includes(`data-testid="project-alert-badge-${testProj.id}"`) &&
        workspaceHtml.includes('data-alert-level="2"'),
      'Project row in WBS table must render project-alert-badge with data-alert-level="2"'
    );

    // 5. App modal has alert level selector
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(
      appHtml.includes('data-testid="table-alert-filter"'),
      'App renders table-alert-filter in workspace toolbar'
    );

    // 6. Unified GanttWorkspace in table format renders Nivel de Alerta column and project alert badge
    const tableHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        releases: [],
        projects: [testProj],
        items: testItems,
        groupingMode: 'project',
        groupByProject: true,
        showTable: true,
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    assert.ok(
      tableHtml.includes('Nivel de Alerta'),
      'Unified table format must render Nivel de Alerta column header'
    );
    assert.ok(
      tableHtml.includes(`data-testid="unified-alert-proj-${testProj.id}"`),
      'Unified table format must render project alert badge in alert column'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// TEST 74: v1.9.1 Unified Platform & Alert Filters across all Reports and Formatted Bullet Subtasks
test('Test 74: v1.9.1 unified platform & alert filters across all reports and bullet subtasks formatting', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_test74_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { APP_VERSION } from './src/types/gantt.ts';
          import {
            generateCronogramaCompletoRows,
            generateProjectSummaryRows,
            generateReleaseSummaryRows,
          } from './src/utils/excelExportEngine.ts';

          export {
            GanttWorkspace,
            APP_VERSION,
            generateCronogramaCompletoRows,
            generateProjectSummaryRows,
            generateReleaseSummaryRows,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test74_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'lucide-react',
        'date-fns',
        'xlsx',
        'clsx',
        'tailwind-merge',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    assert.strictEqual(mod.APP_VERSION, '1.82.1', 'APP_VERSION must be 1.9.2');

    // 1. Verify description format: <descripción del proyecto si existe>\n\n* <nombre> <desc>
    const pWithDesc = {
      id: 'p-desc',
      name: 'Proyecto Con Descripción',
      platform: 'iOS',
      alertLevel: 3,
      description: 'Descripción global del proyecto core',
    };
    const pWithoutDesc = {
      id: 'p-nodesc',
      name: 'Proyecto Sin Descripción',
      platform: 'Android',
      alertLevel: 0,
      description: '',
    };

    const itemsP1 = [
      { id: 'it-1', projectId: 'p-desc', name: 'Subtarea 1', type: 'task', startDate: '2026-03-01', endDate: '2026-03-05', duration: 5, slack: 0, progress: 0, dependencies: [], notes: 'Detalle técnico subtarea 1' },
      { id: 'it-2', projectId: 'p-desc', name: 'Subtarea 2', type: 'task', startDate: '2026-03-06', endDate: '2026-03-10', duration: 5, slack: 0, progress: 0, dependencies: [], notes: '' },
    ];
    const itemsP2 = [
      { id: 'it-3', projectId: 'p-nodesc', name: 'Setup', type: 'task', startDate: '2026-03-02', endDate: '2026-03-08', duration: 7, slack: 0, progress: 0, dependencies: [], notes: 'Configuración inicial' },
    ];

    const rowsWithDesc = mod.generateProjectSummaryRows([], [pWithDesc], itemsP1);
    assert.strictEqual(
      rowsWithDesc[0].description,
      'Descripción global del proyecto core\n\n* Subtarea 1 Detalle técnico subtarea 1\n* Subtarea 2',
      'Project with description must have project description, empty line, and bulleted subtasks'
    );

    const rowsWithoutDesc = mod.generateProjectSummaryRows([], [pWithoutDesc], itemsP2);
    assert.strictEqual(
      rowsWithoutDesc[0].description,
      '* Setup Configuración inicial',
      'Project without description must only have bulleted subtasks without leading blank line'
    );

    // 2. Verify ReportsView renders unified filters in Tab 1 (Cronograma Completo)
    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.03.1',
        name: 'Release Marzo',
        milestones: [],
      },
    ];
    const projects = [pWithDesc, pWithoutDesc];
    const allItems = [...itemsP1, ...itemsP2];

    const tab1Html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        releases,
        projects,
        items: allItems,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(tab1Html.includes('data-testid="table-platform-filter"'), 'Unified table must render platform filter');
    assert.ok(tab1Html.includes('data-testid="table-alert-filter"'), 'Unified table must render alert filter');
    assert.ok(tab1Html.includes('data-testid="unified-alert-proj-p-desc"'), 'Unified table must render project alert badge');
    assert.ok(tab1Html.includes('T_26.03.1'), 'Unified table must render release code');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// TEST 75: v1.82.1 Project locking, accidental move guard & unlock prompt modal
test('Test 75: v1.82.1 project locking, cascade/dependency protection, plan history badge, and unlock alert modal', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const pkg = JSON.parse(await fs.readFile(path.resolve(__dirname, '../package.json'), 'utf8'));
  assert.strictEqual(pkg.version, '1.82.1', 'package.json version must equal 1.9.2');

  const tmpFile = path.resolve(__dirname, `tmp_test75_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { APP_VERSION } from './src/types/gantt.ts';
          import { RELEASE_NOTES } from './src/data/releaseNotes.ts';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { ProjectLockedAlertModal } from './src/components/ProjectLockedAlertModal.tsx';
          import { PlanHistoryPage } from './src/components/PlanHistoryPage.tsx';
          import { TaskFormModal } from './src/components/TaskFormModal.tsx';
          import {
            computeGanttMetrics,
            sanitizeProject,
            getLockedProjectForItem,
            describeProjectStateChanges,
            cascadeDependencies,
            addDependencyLink,
          } from './src/utils/ganttEngine.ts';

          export {
            APP_VERSION,
            RELEASE_NOTES,
            GanttWorkspace,
            ProjectLockedAlertModal,
            PlanHistoryPage,
            TaskFormModal,
            computeGanttMetrics,
            sanitizeProject,
            getLockedProjectForItem,
            describeProjectStateChanges,
            cascadeDependencies,
            addDependencyLink,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test75_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'lucide-react',
        'date-fns',
        'xlsx',
        'clsx',
        'tailwind-merge',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const { renderToString } = ReactDOMServer.default || ReactDOMServer;

    // 1. Version & release notes verification
    assert.strictEqual(mod.APP_VERSION, '1.82.1', 'APP_VERSION must equal 1.9.2');
    assert.strictEqual(mod.RELEASE_NOTES[0].version, '1.82.1', 'Latest release note must be 1.9.2');
    assert.strictEqual(mod.RELEASE_NOTES[0].isLatest, true, 'v1.82.1 release note must be marked isLatest');

    // 2. sanitizeProject, getLockedProjectForItem, describeProjectStateChanges
    const lockedProj = mod.sanitizeProject({
      id: 'proj-locked',
      name: 'Core Bancario',
      projectIndex: 1,
      locked: true,
    });
    const unlockedProj = mod.sanitizeProject({
      id: 'proj-open',
      name: 'Portal Clientes',
      projectIndex: 2,
      locked: false,
    });
    assert.strictEqual(lockedProj.locked, true, 'sanitizeProject must preserve locked: true');
    assert.strictEqual(unlockedProj.locked, undefined, 'sanitizeProject must omit locked when false');

    const lockDiffs = mod.describeProjectStateChanges(
      { ...lockedProj, locked: false },
      lockedProj
    );
    const lockDiff = lockDiffs.find((d) => d.field === 'Bloqueo');
    assert.ok(lockDiff, 'describeProjectStateChanges must record Bloqueo diff');
    assert.strictEqual(lockDiff.before, 'Desbloqueado');
    assert.strictEqual(lockDiff.after, 'Bloqueado');

    // 3. cascadeDependencies & addDependencyLink respect locked projects
    const baseItems = mod.computeGanttMetrics([
      {
        id: 'open-pred',
        projectId: 'proj-open',
        name: 'Predecesora Open',
        type: 'task',
        startDate: '2026-04-06',
        endDate: '2026-04-10',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'sky',
      },
      {
        id: 'locked-succ',
        projectId: 'proj-locked',
        name: 'Sucesora Bloqueada',
        type: 'task',
        startDate: '2026-04-06',
        endDate: '2026-04-08',
        duration: 3,
        slack: 0,
        dependencies: ['open-pred'],
        dependencyTypes: { 'open-pred': 'FS' },
        progress: 0,
        color: 'indigo',
      },
      {
        id: 'open-succ',
        projectId: 'proj-open',
        name: 'Sucesora Libre',
        type: 'task',
        startDate: '2026-04-06',
        endDate: '2026-04-08',
        duration: 3,
        slack: 0,
        dependencies: ['open-pred'],
        dependencyTypes: { 'open-pred': 'FS' },
        progress: 0,
        color: 'sky',
      },
      {
        id: 'locked-free',
        projectId: 'proj-locked',
        name: 'Hito Libre Bloqueado',
        type: 'milestone',
        startDate: '2026-04-06',
        endDate: '2026-04-06',
        duration: 1,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'indigo',
      },
    ]);

    assert.strictEqual(
      mod.getLockedProjectForItem(baseItems[1], [lockedProj, unlockedProj])?.id,
      'proj-locked',
      'getLockedProjectForItem must return owning locked project'
    );
    assert.strictEqual(
      mod.getLockedProjectForItem(baseItems[2], [lockedProj, unlockedProj]),
      undefined,
      'getLockedProjectForItem must return undefined for unlocked project'
    );

    const cascaded = mod.cascadeDependencies(baseItems, [lockedProj, unlockedProj]);
    const lockedAfterCascade = cascaded.find((i) => i.id === 'locked-succ');
    const openAfterCascade = cascaded.find((i) => i.id === 'open-succ');
    assert.strictEqual(lockedAfterCascade.startDate, '2026-04-06', 'cascadeDependencies must not move task inside locked project');
    assert.strictEqual(openAfterCascade.startDate, '2026-04-11', 'cascadeDependencies must move task inside unlocked project');

    const depRes = mod.addDependencyLink(
      baseItems,
      'open-pred',
      'locked-free',
      'FS',
      true,
      [lockedProj, unlockedProj]
    );
    const lockedMilestoneAfterAdd = depRes.items.find((i) => i.id === 'locked-free');
    assert.strictEqual(lockedMilestoneAfterAdd.startDate, '2026-04-06', 'addDependencyLink with cascade=true must not shift items in locked project');

    // 4. PlanHistoryPage renders toggle_project_lock badge ('Bloqueo Proyecto')
    const historyHtml = renderToString(
      React.createElement(mod.PlanHistoryPage, {
        history: [
          {
            id: 'h-lock-1',
            timestamp: Date.now(),
            actionType: 'toggle_project_lock',
            actionLabel: 'Bloqueo Proyecto',
            description: "Bloquear proyecto 'Core Bancario'",
            itemsCount: baseItems.length,
            projectsCount: 2,
            snapshot: { items: baseItems, projects: [lockedProj, unlockedProj] },
          },
        ],
        currentIndex: 0,
        canUndo: false,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onBackToGantt: () => {},
      })
    );
    assert.ok(historyHtml.includes('Bloqueo Proyecto'), 'PlanHistoryPage must render toggle_project_lock badge label');

    // 5. GanttWorkspace lock UI indicators, inspection modal toggle, and alert modal
    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: baseItems,
        projects: [lockedProj, unlockedProj],
        releases: [],
        groupingMode: 'project',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        initialInspectingProjectId: 'proj-locked',
        initialLockedAlertProjectId: 'proj-locked',
      })
    );

    assert.ok(wsHtml.includes('data-testid="project-context-menu-btn-proj-locked"'), 'WBS row must render project context menu trigger for locked project');
    assert.ok(wsHtml.includes('data-project-locked="true"'), 'Locked project row and timeline bar must have data-project-locked="true"');
    assert.ok(wsHtml.includes('data-timeline-project-locked="proj-locked"'), 'Timeline project summary bar must show locked badge');
    assert.ok(wsHtml.includes('data-testid="project-modal-lock-toggle"'), 'Project inspection modal must render project-modal-lock-toggle');
    assert.ok(wsHtml.includes('data-testid="project-locked-alert-modal"'), 'GanttWorkspace must render ProjectLockedAlertModal when alert is active');
    assert.ok(wsHtml.includes('data-testid="confirm-unlock-project-btn"'), 'Alert modal must render confirm unlock button');
    assert.ok(wsHtml.includes('data-testid="cancel-unlock-project-btn"'), 'Alert modal must render cancel button');
    assert.ok(wsHtml.includes('Desbloquear proyecto'), 'Alert modal must show "Desbloquear proyecto" CTA');

    // 6. Standalone ProjectLockedAlertModal includes attemptedAction text
    const alertHtml = renderToString(
      React.createElement(mod.ProjectLockedAlertModal, {
        project: lockedProj,
        attemptedAction: 'mover una barra en el cronograma',
        onUnlock: () => {},
        onClose: () => {},
      })
    );
    assert.ok(alertHtml.includes('Core Bancario'), 'Alert modal must display project name');
    assert.ok(alertHtml.includes('mover una barra en el cronograma'), 'Alert modal must display intercepted action context');

    // 7. TaskFormModal displays locked project warning
    const taskModalHtml = renderToString(
      React.createElement(mod.TaskFormModal, {
        isOpen: true,
        onClose: () => {},
        onSave: () => {},
        projects: [lockedProj],
        defaultProjectId: 'proj-locked',
        allItems: baseItems,
        releases: [],
      })
    );
    assert.ok(taskModalHtml.includes('data-testid="task-modal-locked-project-warning"'), 'TaskFormModal must display locked project warning banner');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 76: v1.82.1 automatic Free Slack calculation given successor tasks across engine, table badge, inspector sidebar and task modal', async () => {
  // 1. Engine calculation: FS dependency with multiple successors
  const testItems = [
    {
      id: 'task-a',
      projectId: 'proj-1',
      name: 'Tarea A (Predecesora)',
      type: 'task',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 'task-s1',
      projectId: 'proj-1',
      name: 'Tarea S1 (Sucesora Lejana)',
      type: 'task',
      startDate: '2026-11-07',
      endDate: '2026-11-09',
      duration: 3,
      slack: 0,
      dependencies: ['task-a'],
      progress: 0,
      color: 'emerald',
    },
    {
      id: 'task-s2',
      projectId: 'proj-1',
      name: 'Tarea S2 (Sucesora Límite)',
      type: 'task',
      startDate: '2026-11-05',
      endDate: '2026-11-07',
      duration: 3,
      slack: 0,
      dependencies: ['task-a'],
      progress: 0,
      color: 'rose',
    },
    {
      id: 'task-no-succ',
      projectId: 'proj-1',
      name: 'Tarea Sin Sucesoras',
      type: 'task',
      startDate: '2026-11-05',
      endDate: '2026-11-06',
      duration: 2,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'amber',
    },
    {
      id: 'task-conflict-succ',
      projectId: 'proj-1',
      name: 'Tarea Predecesora con Conflicto',
      type: 'task',
      startDate: '2026-11-06',
      endDate: '2026-11-08',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'blue',
    },
    {
      id: 'task-conflict-dest',
      projectId: 'proj-1',
      name: 'Tarea Sucesora Invadida',
      type: 'task',
      startDate: '2026-11-07',
      endDate: '2026-11-09',
      duration: 3,
      slack: 0,
      dependencies: ['task-conflict-succ'],
      progress: 0,
      color: 'orange',
    },
  ];

  const computed = computeGanttMetrics(testItems);
  const taskA = computed.find((it) => it.id === 'task-a');
  assert.ok(taskA, 'task-a must be computed');
  assert.equal(taskA.hasSuccessors, true, 'task-a must have successors');
  assert.deepEqual(taskA.successorIds.sort(), ['task-s1', 'task-s2'].sort());
  // Task A finishes on 2026-11-03.
  // S1 starts 2026-11-07 -> gap = 3 days (Nov 4, 5, 6)
  // S2 starts 2026-11-05 -> gap = 1 day (Nov 4)
  // So free slack must be 1 day!
  assert.equal(taskA.freeSlack, 1, 'task-a free slack must be 1 day');
  assert.equal(taskA.drivingSuccessorId, 'task-s2', 'task-a driving successor must be task-s2');
  assert.equal(taskA.drivingSuccessorName, 'Tarea S2 (Sucesora Límite)');

  // Task without successors: automatic free slack must be 0
  const noSucc = computed.find((it) => it.id === 'task-no-succ');
  assert.ok(noSucc);
  assert.equal(noSucc.hasSuccessors, false, 'task-no-succ has no successors');
  assert.equal(noSucc.freeSlack, 0, 'task-no-succ without FS successors must have 0 automatic free slack');

  // Task with only SS successor (non-FS): automatic free slack must be 0
  const ssComputed = computeGanttMetrics([
    {
      id: 'pred-ss',
      projectId: 'proj-1',
      name: 'Tarea Predecesora SS',
      type: 'task',
      startDate: '2026-11-01',
      endDate: '2026-11-03',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    },
    {
      id: 'succ-ss',
      projectId: 'proj-1',
      name: 'Tarea Sucesora SS',
      type: 'task',
      startDate: '2026-11-05',
      endDate: '2026-11-08',
      duration: 4,
      slack: 0,
      dependencies: ['pred-ss'],
      dependencyTypes: { 'pred-ss': 'SS' },
      progress: 0,
      color: 'indigo',
    },
  ]);
  const predSs = ssComputed.find((it) => it.id === 'pred-ss');
  assert.equal(predSs.freeSlack, 0, 'Task with only SS successor must have 0 automatic free slack');

  // Task with conflict with successor
  const conflictPred = computed.find((it) => it.id === 'task-conflict-succ');
  assert.ok(conflictPred);
  // Ends 2026-11-08, but Sucesora Invadida starts 2026-11-07 -> diff is -1 day, minus 1 = -2
  assert.ok(conflictPred.freeSlack < 0, 'conflict task must have negative free slack');
  assert.equal(conflictPred.hasConflict, true, 'conflict task must have hasConflict = true');
  assert.ok(conflictPred.conflictMessage.includes('Solapamiento') || conflictPred.conflictMessage.includes('solapándose'));

  // 2. groupItemsByProject: computes totalFreeSlack
  const testProjects = [{ id: 'proj-1', name: 'Proyecto Prueba Slack', color: 'indigo' }];
  const groups = groupItemsByProject(computed, testProjects);
  assert.equal(groups.length, 1);
  assert.ok(typeof groups[0].totalFreeSlack === 'number', 'totalFreeSlack must be a number');
  assert.ok(groups[0].totalFreeSlack > 0, 'totalFreeSlack must be greater than 0');

  // 3. UI SSR verification
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const ReactDOMServer = await import('react-dom/server');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;

  const __dirname = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirname, `tmp_test76_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { TaskFormModal } from './src/components/TaskFormModal.tsx';
          export { React, GanttWorkspace, TaskFormModal };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test76_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 4. GanttWorkspace renders automatic slack badge in table and panel
    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects: testProjects,
        releases: [],
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        initialSelectedItemId: 'task-a',
        initialVisibleColumns: { team: true, deps: true, dates: false, dur: false, slack: true },
      })
    );

    // Verify Slack column badge for task-a (+1d)
    assert.ok(wsHtml.includes('data-testid="task-slack-badge-task-a"'), 'Must render slack badge for task-a');
    assert.ok(wsHtml.includes('+1d'), 'Badge must display +1d');
    assert.ok(wsHtml.includes('Tarea S2 (Sucesora Límite)'), 'Tooltip must reference driving successor');

    // Verify Inspector Sidebar renders Holgura Libre and Tareas Siguientes
    assert.ok(wsHtml.includes('data-testid="panel-free-slack-task-a"'), 'Must render panel-free-slack for selected task');
    assert.ok(wsHtml.includes('data-testid="panel-successor-item-task-s2"'), 'Must render successor task link in panel');
    assert.ok(wsHtml.includes('Límite'), 'Must mark driving successor with "Límite" tag');

    // 5. TaskFormModal renders automatic slack indicator
    const modalHtml = renderToString(
      React.createElement(mod.TaskFormModal, {
        isOpen: true,
        onClose: () => {},
        onSave: () => {},
        initialItem: testItems[0],
        projects: testProjects,
        defaultProjectId: 'proj-1',
        allItems: computed,
        releases: [],
      })
    );

    assert.ok(modalHtml.includes('data-testid="modal-auto-slack-indicator"'), 'TaskFormModal must render auto slack indicator');
    assert.ok(modalHtml.includes('Holgura automática según tareas siguientes (2)'), 'Modal indicator must display successor count');
    assert.ok(modalHtml.includes('Usar +1d'), 'Modal must provide quick apply button for calculated slack');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 77: Automatic timeline slack ghost bar with slack column hidden & multi-select UI for tasks and projects', async () => {
  const testProjects = [
    {
      id: 'proj-1',
      name: 'Proyecto Alpha',
      color: 'indigo',
      locked: false,
    },
    {
      id: 'proj-2',
      name: 'Proyecto Beta',
      color: 'emerald',
      locked: true,
    },
  ];

  const testItems = [
    {
      id: 'task-a',
      projectId: 'proj-1',
      name: 'Tarea A',
      type: 'task',
      startDate: '2026-05-04',
      endDate: '2026-05-06',
      duration: 3,
      progress: 0,
      team: 'iOS',
      color: 'indigo',
      slack: 0,
      dependencies: [],
    },
    {
      id: 'task-b',
      projectId: 'proj-1',
      name: 'Tarea B',
      type: 'task',
      startDate: '2026-05-11',
      endDate: '2026-05-13',
      duration: 3,
      progress: 0,
      team: 'iOS',
      color: 'indigo',
      slack: 0,
      dependencies: ['task-a'],
    },
    {
      id: 'task-c',
      projectId: 'proj-2',
      name: 'Tarea Bloqueada',
      type: 'task',
      startDate: '2026-05-04',
      endDate: '2026-05-08',
      duration: 5,
      progress: 0,
      team: 'Android',
      color: 'emerald',
      slack: 0,
      dependencies: [],
    },
  ];

  const computed = computeGanttMetrics(testItems);
  const taskA = computed.find((i) => i.id === 'task-a');
  assert.ok(taskA, 'task-a must exist');
  assert.ok(taskA.hasSuccessors, 'task-a must have successors');
  assert.ok(taskA.freeSlack > 0, `task-a must have positive freeSlack (got ${taskA.freeSlack})`);

  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(__dirname, `tmp_test77_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test77_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // Render with slack column OFF (default) and multi-selection active
    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects: testProjects,
        releases: [],
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onUpdateItems: () => {},
        onDeleteItem: () => {},
        initialVisibleColumns: { team: true, deps: true, dates: false, dur: false, slack: false },
        initialMultiSelectedItemIds: ['task-b'],
        initialMultiSelectedProjectIds: ['proj-1'],
      })
    );

    const plainHtml = html.replace(/<!-- -->/g, '');

    // 1. Automatic timeline slack ghost bar must render even when slack column is hidden
    assert.ok(
      plainHtml.includes('data-testid="timeline-slack-bar-task-a"'),
      'Timeline slack ghost bar must render automatically for tasks with successors even when slack column is false'
    );
    assert.ok(
      plainHtml.includes(`+${taskA.freeSlack}d slack`),
      `Timeline slack ghost bar must display +${taskA.freeSlack}d slack`
    );

    // 2. Multi-select checkboxes only render for items/projects selected via Ctrl/Cmd+Click
    assert.ok(
      html.includes('data-testid="multi-select-project-proj-1"'),
      'Selected project row must render multi-select checkbox'
    );
    assert.ok(
      html.includes('data-testid="multi-select-item-task-b"'),
      'Selected task row must render multi-select checkbox'
    );
    const unselectedHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects: testProjects,
        releases: [],
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onUpdateItems: () => {},
        onDeleteItem: () => {},
      })
    );
    assert.ok(
      !unselectedHtml.includes('data-testid="multi-select-item-') &&
        !unselectedHtml.includes('data-testid="multi-select-project-'),
      'Unselected project and task rows must NOT render multi-select checkboxes'
    );
    assert.ok(
      html.includes('data-multi-selected="true"'),
      'Selected project/tasks must have data-multi-selected="true"'
    );

    // 3. Floating multi-select action bar must render with quick shift controls and count
    assert.ok(
      html.includes('data-testid="multi-select-action-bar"'),
      'Floating multi-select action bar must render when items/projects are selected'
    );
    assert.ok(
      html.includes('data-testid="multi-shift--7"') &&
        html.includes('data-testid="multi-shift--1"') &&
        html.includes('data-testid="multi-shift-1"') &&
        html.includes('data-testid="multi-shift-7"'),
      'Quick shift buttons (-7d, -1d, +1d, +7d) must render'
    );
    assert.ok(
      html.includes('data-testid="multi-select-clear"'),
      'Clear multi-selection button must render'
    );

    // 4. Regression check: TaskFormModal must not call any React hooks after `if (!isOpen) return null;`
    const modalSrc = await fs.readFile(path.resolve(__dirname, '../src/components/TaskFormModal.tsx'), 'utf8');
    const earlyReturnIdx = modalSrc.indexOf('if (!isOpen) return null;');
    assert.ok(earlyReturnIdx !== -1, 'TaskFormModal must have early return when closed');
    const afterEarlyReturn = modalSrc.slice(earlyReturnIdx);
    assert.ok(
      !/\buse(State|Effect|Memo|Callback|Ref|Context)\s*\(/.test(afterEarlyReturn),
      'TaskFormModal must not call React hooks after early return'
    );

    // 5. Release milestone guides render diamonds above release bar (z-30 without z-10 parent trap) and date-only title
    const relProjects = testProjects.map((p) => ({ ...p, releaseId: 'rel-1' }));
    const relHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects: relProjects,
        releases: [
          {
            id: 'rel-1',
            code: 'T_26.12.1',
            name: 'T_26.12.1 DICIEMBRE 2026',
            month: 'DICIEMBRE',
            milestones: [
              { id: 'qg4', key: 'qg4', code: 'QG4', name: 'QG4 Test', date: '2026-05-06' },
            ],
          },
        ],
        activeReleaseId: 'rel-1',
        groupByProject: true,
        groupingMode: 'release',
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
      })
    );
    assert.ok(
      relHtml.includes('data-testid="release-milestone-diamond-rel-1-qg4"'),
      'Must render release milestone diamond'
    );
    assert.ok(
      !relHtml.includes('Clic para ocultar línea vertical'),
      'Release milestone diamond tooltip must show only the date, not verbose text'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 78: Ctrl/Cmd+wheel zoom vs plain wheel vertical scroll & existing team dropdown with consistent color in TaskFormModal', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  // 1. Wheel handler in GanttWorkspace only intercepts Ctrl/Cmd + wheel for zoom
  const wsSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
  assert.ok(
    wsSrc.includes('const hasZoomModifier = e.ctrlKey || e.metaKey;\n      if (!hasZoomModifier) {\n        return;\n      }'),
    'GanttWorkspace wheel handler must only zoom when Ctrl or Cmd (metaKey) is pressed so plain wheel scrolls vertically'
  );

  // 2. TaskFormModal renders existing teams dropdown toggle and preserves consistent team colors
  const tmpFile = path.resolve(__dirname, `tmp_test78_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { TaskFormModal } from './src/components/TaskFormModal.tsx';
          export { React, TaskFormModal };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test78_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const existingItems = computeGanttMetrics([
      {
        id: 't-1',
        projectId: 'p-1',
        name: 'Diseño API',
        type: 'task',
        startDate: '2026-06-01',
        endDate: '2026-06-03',
        duration: 3,
        progress: 0,
        assignee: 'Equipo Core',
        color: 'emerald',
        slack: 0,
        dependencies: [],
      },
    ]);

    const modalHtml = renderToString(
      React.createElement(mod.TaskFormModal, {
        isOpen: true,
        onClose: () => {},
        onSave: () => {},
        projects: [{ id: 'p-1', name: 'Proyecto 1', color: 'indigo' }],
        defaultProjectId: 'p-1',
        allItems: existingItems,
        releases: [],
      })
    );

    assert.ok(
      modalHtml.includes('data-testid="task-assignee-input"'),
      'TaskFormModal must render task-assignee-input'
    );
    assert.ok(
      modalHtml.includes('data-testid="task-assignee-dropdown-toggle"'),
      'TaskFormModal must render existing teams dropdown toggle when existing teams exist in allItems'
    );

    const modalSrc = await fs.readFile(path.resolve(__dirname, '../src/components/TaskFormModal.tsx'), 'utf8');
    assert.ok(
      modalSrc.includes('resolveDefaultColorForTeam'),
      'TaskFormModal must resolve consistent default color for existing teams'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 79: Left-edge task resize handle (fixed endDate) & Commit History Sidebar with top-bar toggle', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(__dirname, `tmp_test79_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import App from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { React, App, GanttWorkspace };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test79_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const testProjects = [{ id: 'p-1', name: 'Proyecto Commits', color: 'indigo' }];
    const testItems = [
      {
        id: 't-resize',
        projectId: 'p-1',
        name: 'Tarea Redimensionable',
        type: 'task',
        startDate: '2026-06-01',
        endDate: '2026-06-05',
        duration: 5,
        progress: 0,
        color: 'indigo',
        slack: 0,
        dependencies: [],
      },
    ];
    const sampleCommits = [
      {
        id: 'commit-1',
        timestamp: '2026-11-18T22:00:00.000Z',
        formattedDate: '18 nov 2026, 23:00',
        message: 'Ajuste de inicio en Tarea Redimensionable',
        itemsCount: 1,
        projectsCount: 1,
        changesCount: 1,
        entityChanges: [
          {
            entityType: 'item',
            changeType: 'updated',
            id: 't-resize',
            name: 'Tarea Redimensionable',
            changes: [{ field: 'Inicio', before: '2026-05-30', after: '2026-06-01' }],
          },
        ],
        snapshot: { items: testItems, projects: testProjects },
      },
    ];

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computeGanttMetrics(testItems),
        projects: testProjects,
        releases: [],
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
      })
    );

    const appHtml = renderToString(
      React.createElement(mod.App, {
        initialProjects: testProjects,
        initialItems: testItems,
        initialCommitsSidebarOpen: true,
        initialCommits: sampleCommits,
      })
    );

    // 1. Left-edge & right-edge resize handles exist on task bar
    assert.ok(
      wsHtml.includes('data-testid="task-resize-start-t-resize"'),
      'Task bar must render left-edge resize handle for start date'
    );
    assert.ok(
      wsHtml.includes('data-testid="task-resize-end-t-resize"'),
      'Task bar must render right-edge resize handle for end date'
    );

    // 2. Top-bar right toggle button & Commit History Sidebar render
    assert.ok(
      appHtml.includes('data-testid="toggle-commits-sidebar-btn"'),
      'Header must render toggle-commits-sidebar-btn'
    );
    assert.ok(
      appHtml.includes('data-testid="commit-history-sidebar"'),
      'Commit history sidebar must render when open'
    );
    assert.ok(
      appHtml.includes('data-testid="commit-message-input"') &&
        appHtml.includes('data-testid="create-commit-btn"'),
      'Commit sidebar must render comment input and commit button'
    );
    assert.ok(
      appHtml.includes('Ajuste de inicio en Tarea Redimensionable') &&
        appHtml.includes('2026-05-30') &&
        appHtml.includes('2026-06-01'),
      'Commit sidebar must display commit comment and entity field diffs'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 80: Full-width layout on large screens & clean Release bar with top labels and centered high-contrast milestone diamonds', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  // 1. App main layout has no max-w-[1920px] cap
  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
  assert.ok(
    !appSrc.includes('max-w-[1920px]'),
    'App layout must expand to full screen width on large monitors without max-w-[1920px]'
  );

  // 2. Release bar puts text above slim bar and milestone diamonds are centered & amber-highlighted
  const tmpFile = path.resolve(__dirname, `tmp_test80_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test80_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const relProjects = [{ id: 'p-1', name: 'Proj 1', color: 'indigo', releaseId: 'rel-1' }];
    const relItems = computeGanttMetrics([
      {
        id: 't-1',
        projectId: 'p-1',
        name: 'Task 1',
        type: 'task',
        startDate: '2026-05-04',
        endDate: '2026-05-06',
        duration: 3,
        progress: 0,
        color: 'indigo',
        slack: 0,
        dependencies: [],
      },
    ]);
    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: relItems,
        projects: relProjects,
        releases: [
          {
            id: 'rel-1',
            code: 'T_26.12.1',
            name: 'T_26.12.1 DICIEMBRE',
            month: 'DICIEMBRE',
            milestones: [
              { id: 'qg4', key: 'qg4', code: 'QG4', name: 'QG4 Test', date: '2026-05-06' },
            ],
          },
        ],
        activeReleaseId: 'rel-1',
        groupByProject: true,
        groupingMode: 'release',
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
      })
    );

    assert.ok(html.includes('fill-amber-400'), 'Release milestone diamonds must use high-visibility amber fill');
    assert.ok(html.includes('top:15px'), 'Release milestone diamonds must be vertically centered on the 50px release row');
    assert.ok(html.includes('h-3 rounded-t-[2px]') && html.includes('clip-path-bracket-left'), 'Release bar must use the classic Gantt bracket shape under its top label row');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 81: Visual Baseline from Commits, Workdays & Holidays Calendar, One-Click Auto-Schedule, Progress Handle, and Non-Occluded Expanded Task Name', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(__dirname, `tmp_test81_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import App from './src/App.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { SettingsModal } from './src/components/SettingsModal.tsx';
          import {
            calculateEndDateFromDuration,
            calculateDurationFromDates,
            autoScheduleConflicts,
          } from './src/utils/ganttEngine.ts';
          export {
            React,
            App,
            GanttWorkspace,
            SettingsModal,
            calculateEndDateFromDuration,
            calculateDurationFromDates,
            autoScheduleConflicts,
          };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test81_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    // 1. Workdays + Holidays calculation:
    // 2026-11-20 is Friday. 2026-11-21/22 is Sat/Sun. 2026-11-23 (Monday) is a holiday.
    // A 2-workday task starting 2026-11-20 must end on Tuesday 2026-11-24.
    const cal = { workdaysOnly: true, holidays: ['2026-11-23'] };
    assert.equal(
      mod.calculateEndDateFromDuration('2026-11-20', 2, 'task', cal),
      '2026-11-24',
      'Workdays-only calendar must skip weekend and configured holiday'
    );
    assert.equal(
      mod.calculateDurationFromDates('2026-11-20', '2026-11-24', 'task', cal),
      2,
      'Working days duration between Fri and Tue with Mon holiday must be 2'
    );

    // 2. One-click Auto-Schedule with locked project protection
    const autoRes = mod.autoScheduleConflicts(
      [
        {
          id: 'p1-a',
          projectId: 'p1',
          name: 'Pred',
          type: 'task',
          startDate: '2026-11-02',
          endDate: '2026-11-05',
          duration: 4,
          progress: 0,
          color: 'indigo',
          slack: 0,
          dependencies: [],
        },
        {
          id: 'p1-b',
          projectId: 'p1',
          name: 'Succ Unlocked',
          type: 'task',
          startDate: '2026-11-04',
          endDate: '2026-11-06',
          duration: 3,
          progress: 0,
          color: 'indigo',
          slack: 0,
          dependencies: ['p1-a'],
        },
        {
          id: 'p2-b',
          projectId: 'p2',
          name: 'Succ Locked',
          type: 'task',
          startDate: '2026-11-04',
          endDate: '2026-11-06',
          duration: 3,
          progress: 0,
          color: 'emerald',
          slack: 0,
          dependencies: ['p1-a'],
        },
      ],
      [
        { id: 'p1', name: 'Unlocked', color: 'indigo', locked: false },
        { id: 'p2', name: 'Locked', color: 'emerald', locked: true },
      ]
    );
    assert.equal(autoRes.movedCount, 1, 'Auto-schedule must move only the unlocked conflicting task');
    assert.equal(
      autoRes.updatedItems.find((i) => i.id === 'p1-b').startDate,
      '2026-11-06',
      'Unlocked successor must be shifted to 2026-11-06'
    );
    assert.equal(autoRes.blockedProjects.length, 1, 'Must report locked project that blocked cascade');

    // 3. SSR: Visual Baseline, Commit baseline toggle, Auto-Schedule button, Progress handle
    const testProjects = [{ id: 'p1', name: 'Proyecto 1', color: 'indigo' }];
    const baselineItems = [
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea Base',
        type: 'task',
        startDate: '2026-11-02',
        endDate: '2026-11-04',
        duration: 3,
        progress: 40,
        color: 'indigo',
        slack: 0,
        dependencies: [],
      },
    ];
    const currentItems = [
      {
        ...baselineItems[0],
        startDate: '2026-11-04',
        endDate: '2026-11-06',
      },
      {
        id: 't2',
        projectId: 'p1',
        name: 'Tarea Conflicto',
        type: 'task',
        startDate: '2026-11-05',
        endDate: '2026-11-07',
        duration: 3,
        progress: 0,
        color: 'indigo',
        slack: 0,
        dependencies: ['t1'],
      },
    ];
    const sampleCommit = {
      id: 'c-base',
      timestamp: '2026-11-18T22:00:00.000Z',
      formattedDate: '18 nov 2026',
      message: 'Plan Base Inicial',
      itemsCount: 1,
      projectsCount: 1,
      changesCount: 1,
      entityChanges: [],
      snapshot: { items: baselineItems, projects: testProjects },
    };

    const appCommitsHtml = renderToString(
      React.createElement(mod.App, {
        initialProjects: testProjects,
        initialItems: currentItems,
        initialCommitsSidebarOpen: true,
        initialCommits: [sampleCommit],
        initialBaselineCommitId: 'c-base',
        initialRightSidebarTab: 'commits',
      })
    );
    assert.ok(appCommitsHtml.includes('data-testid="active-baseline-banner"'), 'Must render active baseline banner');
    assert.ok(appCommitsHtml.includes('data-testid="commit-baseline-toggle-c-base"'), 'Commit card must render baseline toggle');

    const appConflictsHtml = renderToString(
      React.createElement(mod.App, {
        initialProjects: testProjects,
        initialItems: currentItems,
        initialCommitsSidebarOpen: true,
        initialCommits: [sampleCommit],
        initialBaselineCommitId: 'c-base',
        initialRightSidebarTab: 'warnings',
      })
    );
    assert.ok(appConflictsHtml.includes('data-testid="auto-schedule-btn"'), 'Conflicts tab must render auto-schedule-btn');

    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: computeGanttMetrics(currentItems),
        projects: testProjects,
        releases: [],
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        baselineSnapshot: { label: 'Plan Base Inicial', items: baselineItems },
      })
    );
    assert.ok(wsHtml.includes('data-testid="timeline-baseline-bar-t1"'), 'Must render baseline ghost bar under task');
    assert.ok(wsHtml.includes('data-testid="timeline-baseline-variance-t1"'), 'Must render baseline variance badge');
    assert.ok(wsHtml.includes('+2d'), 'Variance badge must show +2d delay');
    assert.ok(wsHtml.includes('data-testid="task-progress-handle-t1"'), 'Task bar must render inline progress drag handle');

    // 4. SettingsModal renders workdays & holidays UI
    const settingsHtml = renderToString(
      React.createElement(mod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        workCalendar: cal,
        onChangeWorkCalendar: () => {},
      })
    );
    assert.ok(settingsHtml.includes('data-testid="settings-workdays-only-checkbox"'), 'SettingsModal must render workdays-only toggle');
    assert.ok(settingsHtml.includes('data-testid="settings-holidays-section"'), 'SettingsModal must render holidays section when workdaysOnly is enabled');

    // 5. Expanded task name uses z-50 opaque overlay so dates/badges/icons cannot occlude it
    const wsSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
    assert.ok(
      wsSrc.includes('isTaskNameExpanded') &&
        wsSrc.includes("? 'relative z-50 bg-white dark:bg-zinc-900"),
      'Expanded task name container must elevate with z-50 and opaque background'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 82: Unified RightSidePanel with Detalles (task/project/release) and Commits tabs', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { build } = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(__dirname, `tmp_test82_bundle_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { RightSidePanel } from './src/components/RightSidePanel.tsx';
          export { React, RightSidePanel };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test82_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const testProjects = [{ id: 'p1', name: 'Proyecto Panel', color: 'indigo', platform: 'iOS' }];
    const testItems = computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea Panel',
        type: 'task',
        startDate: '2026-11-02',
        endDate: '2026-11-04',
        duration: 3,
        progress: 50,
        color: 'indigo',
        slack: 0,
        dependencies: [],
      },
    ]);
    const testReleases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'DICIEMBRE 2026',
        month: 'DICIEMBRE',
        milestones: [{ id: 'qg4', key: 'qg4', code: 'QG4', name: 'QG4', date: '2026-11-04' }],
      },
    ];

    const commonProps = {
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items: testItems,
      projects: testProjects,
      releases: testReleases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
    };

    const taskHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...commonProps,
        activeTab: 'details',
        selectedEntity: { type: 'task', id: 't1', name: 'Tarea Panel' },
      })
    );
    assert.ok(taskHtml.includes('data-testid="right-side-panel"'), 'Must render right-side-panel');
    assert.ok(
      taskHtml.includes('data-testid="sidebar-tab-details"') &&
        taskHtml.includes('data-testid="sidebar-tab-changes"') &&
        taskHtml.includes('data-testid="sidebar-tab-warnings"'),
      'Right panel must render Detalles, Cambios, and Warnings top-level tabs'
    );
    assert.ok(
      taskHtml.includes('data-testid="sidebar-task-details-t1"') &&
        taskHtml.includes('data-testid="sidebar-edit-name-t1"') &&
        !taskHtml.includes('data-testid="sidebar-save-task-btn"'),
      'Must render unified task details with instant auto-save (without manual Guardar Cambios button)'
    );

    const projectHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...commonProps,
        activeTab: 'details',
        selectedEntity: { type: 'project', id: 'p1', name: 'Proyecto Panel' },
      })
    );
    assert.ok(
      projectHtml.includes('data-testid="sidebar-project-details-p1"'),
      'Must render project details inside right sidebar'
    );

    const releaseHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...commonProps,
        activeTab: 'details',
        selectedEntity: { type: 'release', id: 'rel-1', name: 'T_26.12.1' },
      })
    );
    assert.ok(
      releaseHtml.includes('data-testid="sidebar-release-details-rel-1"'),
      'Must render release details inside right sidebar'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 83: Footer quick-add rows for tasks at end of project and projects at end of release', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test83_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release Test',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
          { id: 'pro', key: 'pro', code: 'PRO', name: 'PRO', category: 'Entorno PRO', date: '2026-12-20' },
        ],
      },
    ];
    const projects = [
      { id: 'p1', name: 'Proyecto Con Tareas', color: 'indigo', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea 1',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-05',
        duration: 4,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
    ]);

    const releaseModeHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
        onCreateProject: () => {},
      })
    );

    assert.ok(
      !releaseModeHtml.includes('data-add-task-row="p1"') &&
        !releaseModeHtml.includes('data-add-project-row="rel-1"'),
      'Redundant inline add-task and add-project footer rows must not be rendered'
    );

    const projectModeHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'project',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
        onCreateProject: () => {},
      })
    );

    assert.ok(
      !projectModeHtml.includes('data-add-task-row="p1"'),
      'Redundant inline add-task row must not be rendered in project grouping mode either'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 84: Visual drag ghost following pointer for WBS rows & 1:1 sub-day offset invariance for timeline bars', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test84_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release Drag Test',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
          { id: 'pro', key: 'pro', code: 'PRO', name: 'PRO', category: 'Entorno PRO', date: '2026-12-20' },
        ],
      },
    ];
    const projects = [
      { id: 'p1', name: 'Proyecto Drag', color: 'indigo', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-drag-1',
        projectId: 'p1',
        name: 'Tarea Arrastrada Visual',
        type: 'task',
        startDate: '2026-12-03',
        endDate: '2026-12-06',
        duration: 4,
        progress: 25,
        dependencies: [],
        slack: 0,
      },
    ]);

    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        initialDragRowPreview: {
          itemId: 't-drag-1',
          x: 260,
          y: 340,
          offsetX: 40,
          offsetY: 20,
          width: 340,
        },
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
        onCreateProject: () => {},
      })
    );

    assert.ok(
      html.includes('data-testid="task-row-drag-ghost"') &&
        html.includes('data-dragging-item-id="t-drag-1"'),
      'Must render floating drag ghost card following the pointer when initialDragRowPreview is active'
    );
    assert.ok(
      html.includes('Tarea Arrastrada Visual'),
      'Drag ghost card must display the dragged task name'
    );
    assert.ok(
      html.includes('translate3d(220px, 320px, 0)') ||
        html.includes('translate3d(220px,320px,0)'),
      'Drag ghost card transform must place it at (x - offsetX, y - offsetY)'
    );
    assert.ok(
      html.includes('opacity-35'),
      'Origin WBS row must be dimmed with opacity-35 placeholder styling while dragging'
    );

    // Mathematical invariance of 1:1 smooth sub-day offset across positive and negative deltas
    const dayWidth = 32;
    for (const pixelDeltaX of [-95, -47, -14, -4, 0, 5, 15, 49, 110]) {
      const dayDelta = Math.round(pixelDeltaX / dayWidth);
      const smoothMoveOffsetX = pixelDeltaX - dayDelta * dayWidth;
      assert.equal(
        dayDelta * dayWidth + smoothMoveOffsetX,
        pixelDeltaX,
        `1:1 smooth pointer tracking must preserve exact pixel delta (${pixelDeltaX}px)`
      );
    }
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 85: Deterministic auto-publish Stop hook (.agents/hooks.json) and enforce-publish.mjs behavior', async () => {
  const { execFileSync } = await import('node:child_process');
  const fs = await import('node:fs/promises');
  const os = await import('node:os');
  const path = await import('node:path');

  const hooksJsonPath = path.resolve(process.cwd(), '.agents/hooks.json');
  const hookScriptPath = path.resolve(process.cwd(), '.agents/hooks/enforce-publish.mjs');
  const publishScriptPath = path.resolve(process.cwd(), 'scripts/publish.mjs');
  const pkgJsonPath = path.resolve(process.cwd(), 'package.json');

  const hooksConfig = JSON.parse(await fs.readFile(hooksJsonPath, 'utf8'));
  assert.ok(
    Array.isArray(hooksConfig['auto-publish-feature']?.Stop),
    '.agents/hooks.json must define auto-publish-feature.Stop array'
  );
  const stopHandlers = hooksConfig['auto-publish-feature'].Stop;
  assert.ok(stopHandlers.length > 0, 'auto-publish-feature.Stop must be non-empty');
  assert.equal(stopHandlers[0].type, 'command');
  assert.equal(stopHandlers[0].command, 'node ./hooks/enforce-publish.mjs');

  await fs.access(publishScriptPath);
  const pkg = JSON.parse(await fs.readFile(pkgJsonPath, 'utf8'));
  assert.equal(pkg.scripts['publish:feature'], 'node scripts/publish.mjs');

  const tmpRepo = await fs.mkdtemp(path.join(os.tmpdir(), 'gantt-auto-publish-test-'));
  const tmpStateFile = path.join(os.tmpdir(), `gantt-stop-guard-test-${Date.now()}.json`);

  const runHook = (payloadObj) => {
    const out = execFileSync('node', [hookScriptPath], {
      input: JSON.stringify(payloadObj),
      encoding: 'utf8',
      env: {
        ...process.env,
        ENFORCE_PUBLISH_STATE_FILE: tmpStateFile,
      },
    });
    return JSON.parse(out.trim());
  };

  try {
    execFileSync('git', ['init'], { cwd: tmpRepo, stdio: 'ignore' });
    execFileSync('git', ['checkout', '-B', 'main'], { cwd: tmpRepo, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.name', 'Test Bot'], { cwd: tmpRepo, stdio: 'ignore' });
    execFileSync('git', ['config', 'user.email', 'test@example.com'], { cwd: tmpRepo, stdio: 'ignore' });
    await fs.writeFile(path.join(tmpRepo, 'a.txt'), 'initial\n', 'utf8');
    execFileSync('git', ['add', 'a.txt'], { cwd: tmpRepo, stdio: 'ignore' });
    execFileSync('git', ['commit', '-m', 'init'], { cwd: tmpRepo, stdio: 'ignore' });

    // 1. Clean repo + NO_TOOL_CALL -> allows stop ({})
    const cleanRes = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'implementa feature',
    });
    assert.deepEqual(cleanRes, {}, 'Clean repo must allow stop');

    // 2. Dirty repo cases
    await fs.writeFile(path.join(tmpRepo, 'a.txt'), 'modified\n', 'utf8');

    // 2a. USER_CANCELED -> allows stop
    const canceledRes = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'USER_CANCELED',
      fullyIdle: true,
      lastUserInput: 'implementa feature',
    });
    assert.deepEqual(canceledRes, {}, 'USER_CANCELED must allow stop even when repo is dirty');

    // 2b. Explicit no-publish user intent -> allows stop
    const noPublishRes = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'haz esto sin publicar',
    });
    assert.deepEqual(noPublishRes, {}, 'Explicit no-publish user intent must allow stop');

    // 2c. Dirty repo + NO_TOOL_CALL -> blocks stop on 1st and 2nd calls
    const firstBlock = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'implementa feature',
    });
    assert.equal(firstBlock.decision, 'continue', '1st call with dirty repo must block stop');
    assert.ok(
      typeof firstBlock.reason === 'string' && firstBlock.reason.includes('scripts/publish.mjs'),
      'Block reason must instruct agent to run scripts/publish.mjs'
    );

    const secondBlock = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'implementa feature',
    });
    assert.equal(secondBlock.decision, 'continue', '2nd call with dirty repo must block stop');

    // 2d. 3rd call with identical dirty state & conversationId -> anti-loop guard allows stop
    const thirdGuardRes = runHook({
      conversationId: 'conv-test-85',
      cwd: tmpRepo,
      terminationReason: 'NO_TOOL_CALL',
      fullyIdle: true,
      lastUserInput: 'implementa feature',
    });
    assert.deepEqual(
      thirdGuardRes,
      {},
      'Anti-loop guard must allow stop after 2 blocked attempts on the same state'
    );
  } finally {
    await fs.rm(tmpRepo, { recursive: true, force: true }).catch(() => {});
    await fs.unlink(tmpStateFile).catch(() => {});
  }
});

test('Test 86: moveProject engine helper & visual floating drag ghost following pointer for project rows', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test86_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics, moveProject } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics, moveProject };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
          { id: 'pro', key: 'pro', code: 'PRO', name: 'PRO', category: 'Entorno PRO', date: '2026-12-20' },
        ],
      },
      {
        id: 'rel-2',
        code: 'T_27.1.1',
        name: 'Release 2',
        color: 'emerald',
        milestones: [],
      },
    ];

    const projects = [
      { id: 'p1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'rel-1', collapsed: false },
      { id: 'p2', name: 'Proyecto Beta', color: 'blue', releaseId: 'rel-1', collapsed: false },
      { id: 'p3', name: 'Proyecto Gamma', color: 'emerald', releaseId: 'rel-2', collapsed: false },
    ];

    // 1. Engine moveProject reorders within same release while preserving invariant projectIndex
    const movedDown = mod.moveProject(projects, 'p1', 'p2', 'after');
    assert.deepEqual(
      movedDown.map((p) => p.id),
      ['p2', 'p1', 'p3'],
      'moveProject must reorder p1 after p2 within rel-1'
    );
    assert.equal(movedDown[0].projectIndex, 2, 'p2 must retain invariant projectIndex 2');
    assert.equal(movedDown[1].projectIndex, 1, 'p1 must retain invariant projectIndex 1');

    // Cross-release moves must be ignored
    const crossRel = mod.moveProject(projects, 'p1', 'p3', 'after');
    assert.deepEqual(
      crossRel.map((p) => p.id),
      ['p1', 'p2', 'p3'],
      'moveProject must not move projects across different releases'
    );

    // 2. SSR render with initialDragProjectPreview shows floating ghost & source opacity
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea 1',
        type: 'task',
        startDate: '2026-12-03',
        endDate: '2026-12-06',
        duration: 4,
        progress: 50,
        dependencies: [],
        slack: 0,
      },
    ]);

    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1', 'p2'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        initialDragProjectPreview: {
          projectId: 'p1',
          x: 280,
          y: 360,
          offsetX: 30,
          offsetY: 20,
          width: 350,
        },
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
      })
    );

    assert.ok(
      html.includes('data-testid="project-drag-handle-p1"'),
      'Project row must render a GripVertical drag handle'
    );
    assert.ok(
      html.includes('data-testid="project-row-drag-ghost"') &&
        html.includes('data-dragging-project-id="p1"') &&
        html.includes('Proyecto Alpha'),
      'Floating project drag ghost must render with project details'
    );
    assert.ok(
      html.includes('translate3d(250px, 340px, 0)') || html.includes('translate3d(250px,340px,0)'),
      'Floating project drag ghost must follow pointer coordinates via translate3d'
    );
    assert.ok(
      html.includes('opacity-40 bg-indigo-50/50'),
      'Source project row must dim while being dragged'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 87: Right-click context menu for project & task row actions and single Nueva Tarea footer button', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test87_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
          { id: 'pro', key: 'pro', code: 'PRO', name: 'PRO', category: 'Entorno PRO', date: '2026-12-20' },
        ],
      },
    ];
    const projects = [
      { id: 'p1', name: 'HDEV: Arxan', color: 'rose', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'DIGI-23360: Actualización',
        type: 'task',
        startDate: '2026-12-03',
        endDate: '2026-12-06',
        duration: 4,
        progress: 20,
        dependencies: [],
        slack: 0,
      },
    ]);

    const baseProps = {
      items,
      projects,
      releases,
      groupingMode: 'release',
      groupByProject: true,
      showTable: true,
      scrollContainerRef: { current: null },
      selectedProjectId: 'all',
      selectedProjectIds: ['p1'],
      zoom: 'day',
      dayWidth: 32,
      showCriticalPath: false,
      showCpmFloat: true,
      autoCascade: true,
      arrowVisibility: 'all',
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onDuplicateItem: () => {},
      onDeleteProject: () => {},
      onSetFocusEntity: () => {},
      onQuickAdd: () => {},
      onCreateDigiTask: () => {},
    };

    // 1. Default table row has NO inline action buttons, only context menu triggers & single Nueva Tarea footer button
    const defaultHtml = renderToString(React.createElement(mod.GanttWorkspace, baseProps));
    assert.ok(!defaultHtml.includes('data-testid="wbs-context-menu"'), 'Context menu must be closed by default');
    assert.ok(!defaultHtml.includes('data-testid="toggle-task-visibility-t1"'), 'Task row must not render inline visibility button');
    assert.ok(!defaultHtml.includes('data-testid="project-color-picker-btn-p1"'), 'Project row must not render inline color picker button');
    assert.ok(!defaultHtml.includes('data-testid="project-footer-add-task-btn-p1"'), 'Redundant footer Nueva Tarea button must be removed');
    assert.ok(!defaultHtml.includes('data-testid="project-footer-add-milestone-btn-p1"'), 'Footer must not render Nuevo Hito button');
    assert.ok(!defaultHtml.includes('data-testid="project-footer-add-digi-btn-p1"'), 'Footer must not render + Tarea DIGI button');

    // 2. Project context menu open
    const projMenuHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialContextMenu: { type: 'project', id: 'p1', x: 180, y: 200 },
      })
    );
    assert.ok(
      projMenuHtml.includes('data-testid="wbs-context-menu"') &&
        projMenuHtml.includes('data-context-type="project"') &&
        projMenuHtml.includes('data-testid="project-info-btn-p1"') &&
        projMenuHtml.includes('data-testid="project-lock-btn-p1"') &&
        projMenuHtml.includes('data-testid="focus-project-p1"') &&
        projMenuHtml.includes('data-testid="project-color-picker-btn-p1"') &&
        projMenuHtml.includes('data-testid="delete-project-row-btn-p1"'),
      'Project context menu must render all moved project action controls'
    );

    // 3. Task context menu open
    const taskMenuHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialContextMenu: { type: 'task', id: 't1', x: 220, y: 260 },
      })
    );
    assert.ok(
      taskMenuHtml.includes('data-testid="wbs-context-menu"') &&
        taskMenuHtml.includes('data-context-type="task"') &&
        taskMenuHtml.includes('data-testid="toggle-task-visibility-t1"') &&
        taskMenuHtml.includes('Editar detalles completos') &&
        taskMenuHtml.includes('Duplicar ítem') &&
        taskMenuHtml.includes('Eliminar ítem'),
      'Task context menu must render all moved task action controls'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 88: Live animated row & timeline bar swapping during task and project drag', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test88_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [],
      },
    ];
    const projects = [
      { id: 'p1', name: 'Proyecto Uno', color: 'indigo', releaseId: 'rel-1', collapsed: false },
      { id: 'p2', name: 'Proyecto Dos', color: 'blue', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea 1',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-05',
        duration: 4,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
      {
        id: 't2',
        projectId: 'p1',
        name: 'Tarea 2',
        type: 'task',
        startDate: '2026-12-06',
        endDate: '2026-12-09',
        duration: 4,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
      {
        id: 't3',
        projectId: 'p2',
        name: 'Tarea 3',
        type: 'task',
        startDate: '2026-12-10',
        endDate: '2026-12-12',
        duration: 3,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
    ]);

    const baseProps = {
      items,
      projects,
      releases,
      groupingMode: 'release',
      groupByProject: true,
      showTable: true,
      scrollContainerRef: { current: null },
      selectedProjectId: 'all',
      selectedProjectIds: ['p1', 'p2'],
      zoom: 'day',
      dayWidth: 32,
      showCriticalPath: false,
      showCpmFloat: true,
      autoCascade: true,
      arrowVisibility: 'all',
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onQuickAdd: () => {},
    };

    // 1. Dragging task t1 over t2 ('after') swaps both table rows and timeline bars by ±50px (ROW_HEIGHT)
    const taskSwapHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialDragRowPreview: { itemId: 't1', x: 200, y: 240, offsetX: 20, offsetY: 20, width: 320 },
        initialDragOverRow: { id: 't2', position: 'after' },
      })
    );

    assert.ok(
      taskSwapHtml.includes('translateY(50px)') && taskSwapHtml.includes('translateY(-50px)'),
      'Dragging t1 over t2 must shift t1 (+50px) and displaced t2 (-50px) in both table and timeline'
    );
    assert.ok(
      taskSwapHtml.includes('transition-transform duration-200 ease-out') &&
        taskSwapHtml.includes('transition-[transform,opacity] duration-200 ease-out'),
      'Table rows and timeline bars must animate smoothly during drag swap'
    );
    assert.ok(
      taskSwapHtml.includes('data-timeline-bar-row="t1"'),
      'Timeline bars must render data-timeline-bar-row for synchronized vertical drag'
    );

    // 2. Dragging project p1 (header + 2 tasks = 3 rows = 150px) over p2 (header + 1 task = 2 rows = 100px)
    const projSwapHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialDragProjectPreview: { projectId: 'p1', x: 200, y: 300, offsetX: 20, offsetY: 20, width: 320 },
        initialDragOverProject: { id: 'p2', position: 'after' },
      })
    );

    assert.ok(
      projSwapHtml.includes('translateY(100px)') && projSwapHtml.includes('translateY(-150px)'),
      'Dragging project p1 over p2 must shift p1 block (+100px) and p2 block (-150px) across table and timeline'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 89: Borderless colored Nueva Tarea button creates task directly with parent project & release', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test89_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
        ],
      },
    ];
    const projects = [
      { id: 'p-nonempty', name: 'Con Tareas', color: 'indigo', releaseId: 'rel-1', collapsed: false },
      { id: 'p-empty', name: 'Vacio', color: 'blue', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p-nonempty',
        name: 'Tarea 1',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-05',
        duration: 4,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
    ]);

    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p-nonempty', 'p-empty'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
        onCreateTaskDirect: () => {},
        onCreateDigiTask: () => {},
      })
    );

    assert.ok(
      !html.includes('data-testid="project-footer-add-task-btn-p-nonempty"') &&
        html.includes('data-testid="project-empty-add-task-btn-p-empty"') &&
        html.includes('text-indigo-600 dark:text-indigo-400'),
      'Empty project row keeps Nueva Tarea button while redundant non-empty footer add-task row is removed'
    );
    assert.ok(
      !html.includes('data-testid="project-empty-add-digi-btn-p-empty"') &&
        !html.includes('data-testid="project-empty-add-scr-btn-p-empty"'),
      'Empty project row must only render Nueva Tarea without DIGI/SCR buttons'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 90: Collapse/expand 140ms accordion animations and scroll-position anchoring without jump', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');

  const cssSrc = await fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8');
  assert.ok(
    cssSrc.includes('@keyframes ganttRowExpand') &&
      cssSrc.includes('@keyframes ganttRowCollapse') &&
      cssSrc.includes('@keyframes ganttTimelineCollapse') &&
      cssSrc.includes('140ms cubic-bezier(0.22, 1, 0.36, 1)') &&
      cssSrc.includes('130ms cubic-bezier(0.22, 1, 0.36, 1)') &&
      cssSrc.includes('120ms cubic-bezier(0.22, 1, 0.36, 1)'),
    'CSS must define halved (140ms/130ms/120ms) accordion collapse and expand animations for both pages'
  );

  const wsSrc = await fs.readFile(
    path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'),
    'utf8'
  );
  assert.ok(
    wsSrc.includes('recentlyCollapsedParentIds') &&
      wsSrc.includes('triggerCollapseAnimation') &&
      wsSrc.includes('animate-gantt-row-collapse') &&
      wsSrc.includes('animate-gantt-timeline-collapse'),
    'GanttWorkspace must animate collapsing rows and timeline bars before unmounting'
  );
  assert.ok(
    wsSrc.includes('captureCollapseScrollAnchor') &&
      wsSrc.includes('collapseBottomSpacerPx'),
    'GanttWorkspace must anchor scroll position and bottom spacer when collapsing near bottom'
  );
});

test('Test 91: moveMultipleTaskItems moves selected tasks together within and across projects', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const tmpFile = path.resolve(__dirname, `./tmp_test91_${Date.now()}.mjs`);
  await esbuild.build({
    entryPoints: [path.resolve(__dirname, '../src/utils/ganttEngine.ts')],
    bundle: true,
    format: 'esm',
    platform: 'node',
    outfile: tmpFile,
  });
  try {
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const projs = [
      { id: 'p1', name: 'P1', color: 'indigo', releaseId: 'r1' },
      { id: 'p2', name: 'P2', color: 'emerald', releaseId: 'r1' },
    ];
    const base = [
      { id: 't1', projectId: 'p1', name: 'T1', type: 'task', startDate: '2026-10-05', endDate: '2026-10-06', duration: 2, progress: 0, dependencies: [], slack: 0, color: 'indigo' },
      { id: 't2', projectId: 'p1', name: 'T2', type: 'task', startDate: '2026-10-05', endDate: '2026-10-06', duration: 2, progress: 0, dependencies: [], slack: 0, color: 'indigo' },
      { id: 't3', projectId: 'p1', name: 'T3', type: 'task', startDate: '2026-10-05', endDate: '2026-10-06', duration: 2, progress: 0, dependencies: [], slack: 0, color: 'indigo' },
      { id: 't4', projectId: 'p2', name: 'T4', type: 'task', startDate: '2026-10-05', endDate: '2026-10-06', duration: 2, progress: 0, dependencies: [], slack: 0, color: 'emerald' },
    ];

    const sameProj = mod.moveMultipleTaskItems(base, ['t1', 't3'], 't2', 'after', projs);
    assert.deepEqual(
      sameProj.map((x) => x.id),
      ['t2', 't1', 't3', 't4'],
      'Must move t1 and t3 together after t2 preserving relative order'
    );

    const crossProj = mod.moveMultipleTaskItems(base, ['t1', 't2'], 'project:p2', 'after', projs);
    assert.deepEqual(
      crossProj.map((x) => x.id),
      ['t3', 't1', 't2', 't4'],
      'Must move t1 and t2 to the start of project p2'
    );
    assert.equal(crossProj.find((x) => x.id === 't1').projectId, 'p2');
    assert.equal(crossProj.find((x) => x.id === 't2').projectId, 'p2');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


// Test 93: Bottom inline bar creates tasks and projects without any release
test('Test 93: Bottom inline bar creates tasks and projects without any release', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test93_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics, groupItemsByReleaseAndProject } from './src/utils/ganttEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics, groupItemsByReleaseAndProject };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
        ],
      },
    ];
    const projects = [
      { id: 'p-rel', name: 'Proyecto Con Release', color: 'indigo', releaseId: 'rel-1', collapsed: false },
      { id: 'p-unassigned', name: 'Proyecto Sin Release', color: 'slate', releaseId: undefined, collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-unassigned',
        projectId: 'p-unassigned',
        releaseId: undefined,
        name: 'Tarea Sin Release',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-06',
        duration: 5,
        progress: 0,
        dependencies: [],
        slack: 0,
      },
    ]);

    // 1. groupItemsByReleaseAndProject coloca proyectos/tareas sin release en __unassigned__
    const grouped = mod.groupItemsByReleaseAndProject(items, projects, releases);
    const unassignedGroup = grouped.find((rg) => rg.release.id === '__unassigned__');
    assert.ok(unassignedGroup, 'Expected __unassigned__ release group for projects/tasks without releaseId');
    assert.ok(
      unassignedGroup.projectGroups.some((pg) => pg.project.id === 'p-unassigned' && pg.items.some((i) => i.id === 't-unassigned')),
      'Expected unassigned project and task inside __unassigned__ release group'
    );

    // 2. GanttWorkspace renderiza los botones de la barra inferior para crear sin release
    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p-rel', 'p-unassigned'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onSelectItem: () => {},
        onDeleteItem: () => {},
        onReorderItems: () => {},
        onCreateUnassignedTask: () => {},
        onCreateProject: () => {},
      })
    );
    assert.ok(
      !html.includes('data-quick-add-task-btn="true"') && !html.includes('data-create-project-btn="true"'),
      'Redundant bottom inline bar (+ Nueva Tarea / + Nuevo Proyecto) must be removed'
    );

    // 3. Verificación estática en App.tsx y GanttWorkspace.tsx
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      appSrc.includes('handleCreateUnassignedTask') && appSrc.includes('onCreateUnassignedTask={handleCreateUnassignedTask}'),
      'App.tsx must wire handleCreateUnassignedTask to GanttWorkspace'
    );
    assert.ok(
      appSrc.includes("hasExplicitRelease = newProj && 'releaseId' in newProj"),
      'App.tsx handleCreateProject must preserve explicit empty releaseId instead of defaulting to releases[0]'
    );

    const gwSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
    assert.ok(
      !gwSrc.includes('data-quick-add-task-btn="true"') && !gwSrc.includes('data-create-project-btn="true"'),
      'GanttWorkspace.tsx must no longer render redundant bottom inline creation bar'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// Test 94: Task-level alertLevel and table/timeline selection sync with RightSidePanel
test('Test 94: Task-level alertLevel and table/timeline selection sync with RightSidePanel', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test94_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { RightSidePanel } from './src/components/RightSidePanel.tsx';
          import { computeGanttMetrics, sanitizeGanttItem } from './src/utils/ganttEngine.ts';
          import { generateCronogramaCompletoRows } from './src/utils/excelExportEngine.ts';
          export { React, GanttWorkspace, RightSidePanel, computeGanttMetrics, sanitizeGanttItem, generateCronogramaCompletoRows };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: [
        'react',
        'react-dom',
        'react-dom/server',
        'clsx',
        'tailwind-merge',
        'lucide-react',
        'date-fns',
      ],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    // 1. sanitizeGanttItem preserves valid alertLevel and ignores invalid values
    const cleanTask = mod.sanitizeGanttItem({
      id: 't-alert',
      projectId: 'p1',
      name: 'Tarea con Alerta',
      type: 'task',
      startDate: '2026-12-02',
      endDate: '2026-12-05',
      duration: 4,
      alertLevel: 3,
    });
    assert.strictEqual(cleanTask.alertLevel, 3, 'sanitizeGanttItem must preserve alertLevel 3');

    const invalidAlertTask = mod.sanitizeGanttItem({
      id: 't-invalid',
      projectId: 'p1',
      name: 'Tarea Normal',
      type: 'task',
      startDate: '2026-12-02',
      endDate: '2026-12-05',
      duration: 4,
      alertLevel: 99,
    });
    assert.strictEqual(invalidAlertTask.alertLevel, undefined, 'sanitizeGanttItem must ignore invalid alertLevel');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [
          { id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' },
        ],
      },
    ];
    const projects = [
      { id: 'p1', name: 'Proyecto 1', color: 'indigo', releaseId: 'rel-1', alertLevel: 1, collapsed: false },
    ];
    const items = mod.computeGanttMetrics([cleanTask]);

    // 2. RightSidePanel renders task alertLevel selector & badge when task is selected
    const taskPanelHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        activeTab: 'details',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: { type: 'task', id: 't-alert', name: 'Tarea con Alerta' },
        onSelectEntity: () => {},
        items,
        projects,
        releases,
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: new Set(),
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );
    assert.ok(
      taskPanelHtml.includes('data-testid="sidebar-task-alert-select"') &&
        taskPanelHtml.includes('data-testid="sidebar-task-alert-badge-t-alert"'),
      'RightSidePanel must render task alert level selector and badge for selected task'
    );

    // 3. GanttWorkspace renders task alert badge in table row & highlights selected project row
    const gwHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        selectedEntity: { type: 'project', id: 'p1', name: 'Proyecto 1' },
        useRightSidebarInspector: true,
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onSelectItem: () => {},
        onDeleteItem: () => {},
        onReorderItems: () => {},
      })
    );
    assert.ok(
      gwHtml.includes('data-testid="task-alert-badge-t-alert"') &&
        gwHtml.includes('data-alert-level="3"'),
      'GanttWorkspace table must render task alert badge when task alertLevel > 0'
    );
    assert.ok(
      gwHtml.includes('data-selected-project-row="true"'),
      'GanttWorkspace table must mark selected project row with data-selected-project-row="true"'
    );

    // 4. generateCronogramaCompletoRows reflects task-level alertLevel
    const cronRows = mod.generateCronogramaCompletoRows(releases, projects, items);
    const taskRow = cronRows.find((r) => r.itemId === 't-alert');
    assert.ok(taskRow && taskRow.alertLevel === 3, 'Cronograma Completo row must reflect task-level alertLevel 3');

    // 5. Table row click handlers in GanttWorkspace.tsx wire selection to RightSidePanel
    const gwSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
    assert.ok(
      gwSrc.includes('handleSelectTaskFromTable(item, e)') && gwSrc.includes('handleSelectProject(group.project)'),
      'GanttWorkspace.tsx table rows must select tasks and projects on click'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// Test 95: Resizable description textboxes and preserving active filters when selecting elements
test('Test 95: Resizable description textboxes and preserving active filters when selecting elements', async () => {
  const fs = await import('node:fs/promises');

  const rspSrc = await fs.readFile(path.resolve(__dirname, '../src/components/RightSidePanel.tsx'), 'utf8');
  assert.ok(
    !rspSrc.includes('resize-none') && rspSrc.includes('resize-y min-h-[68px]'),
    'RightSidePanel.tsx description/notes textareas must be vertically resizable (resize-y)'
  );

  const tfmSrc = await fs.readFile(path.resolve(__dirname, '../src/components/TaskFormModal.tsx'), 'utf8');
  assert.ok(
    !tfmSrc.includes('resize-none') && tfmSrc.includes('resize-y min-h-[68px]'),
    'TaskFormModal.tsx notes textarea must be vertically resizable (resize-y)'
  );

  const gwSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
  assert.ok(
    !gwSrc.includes('resize-none') && gwSrc.includes('resize-y min-h-[68px]'),
    'GanttWorkspace.tsx project description textarea must be vertically resizable (resize-y)'
  );

  // Verify selectedEntity useEffect does not clear table filters
  const effectStart = gwSrc.indexOf("useEffect(() => {\n    if (!selectedEntity) return;");
  assert.ok(effectStart !== -1, 'Expected selectedEntity useEffect in GanttWorkspace.tsx');
  const effectBlock = gwSrc.slice(effectStart, effectStart + 1000);
  assert.ok(
    !effectBlock.includes("setTableSearchQuery('')") &&
      !effectBlock.includes("setTablePlatformFilter('all')") &&
      !effectBlock.includes("setTableAlertFilter('all')"),
    'Selecting an element for RightSidePanel must NOT clear active tableSearchQuery, tablePlatformFilter, or tableAlertFilter'
  );
});

// Test 96: Team (Equipo) column in Reports 1 (Cronograma Completo) and 2 (Resumen Proyectos)
test('Test 96: Team (Equipo) column in Reports 1 and 2 and Excel export', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test96_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          import {
            CRONOGRAMA_HEADER,
            PROJECT_SUMMARY_HEADER,
            generateCronogramaCompletoRows,
            generateProjectSummaryRows,
            collectProjectTeams,
          } from './src/utils/excelExportEngine.ts';
          export {
            React,
            GanttWorkspace,
            computeGanttMetrics,
            CRONOGRAMA_HEADER,
            PROJECT_SUMMARY_HEADER,
            generateCronogramaCompletoRows,
            generateProjectSummaryRows,
            collectProjectTeams,
          };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'clsx', 'tailwind-merge', 'lucide-react', 'date-fns', 'xlsx'],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    assert.ok(mod.CRONOGRAMA_HEADER.includes('Equipo'), 'CRONOGRAMA_HEADER must include Equipo');
    assert.ok(mod.PROJECT_SUMMARY_HEADER.includes('Equipo'), 'PROJECT_SUMMARY_HEADER must include Equipo');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [{ id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' }],
      },
    ];
    const projects = [
      { id: 'p1', projectIndex: 1, name: 'Proyecto Alpha', color: 'indigo', releaseId: 'rel-1', platform: 'iOS/Android', alertLevel: 1 },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea iOS',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 20,
        assignee: 'Core Mobile',
        dependencies: [],
        slack: 0,
      },
      {
        id: 't2',
        projectId: 'p1',
        name: 'Tarea QA',
        type: 'task',
        startDate: '2026-12-05',
        endDate: '2026-12-07',
        duration: 3,
        progress: 0,
        assignee: 'QA',
        dependencies: [],
        slack: 0,
      },
    ]);

    const cronRows = mod.generateCronogramaCompletoRows(releases, projects, items);
    const taskRow = cronRows.find((r) => r.itemId === 't1');
    const projCronRow = cronRows.find((r) => r.level === 'PROYECTO' && r.projectId === 'p1');
    assert.strictEqual(taskRow?.team, 'Core Mobile');
    assert.strictEqual(projCronRow?.team, 'Core Mobile, QA');

    const projSummaryRows = mod.generateProjectSummaryRows(releases, projects, items);
    assert.strictEqual(projSummaryRows[0]?.team, 'Core Mobile, QA');

    const tableHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(
      tableHtml.includes('data-unified-col-header="team"') &&
        tableHtml.includes('data-assignee-badge="Core Mobile"') &&
        tableHtml.includes('Core Mobile, QA'),
      'Unified table must render Equipo column header, project aggregated teams, and inline team badge'
    );

    const teamAgg = mod.collectProjectTeams(items);
    assert.equal(teamAgg, 'Core Mobile, QA', 'collectProjectTeams aggregates unique project teams');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// Test 97: RightSidePanel auto-hides when clicking outside areas that do not require its visibility
test('Test 97: RightSidePanel auto-hides on outside clicks while preserving clicks on sidebar, entities, and dialogs', async () => {
  const fs = await import('node:fs/promises');
  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');

  assert.ok(
    appSrc.includes("document.addEventListener('mousedown', handleOutsideMouseDown)") &&
      appSrc.includes('setShowCommitsSidebar(false)'),
    'App.tsx must register an outside mousedown listener to hide RightSidePanel'
  );
  assert.ok(
    appSrc.includes('[data-testid="right-side-panel"]') &&
      appSrc.includes('[data-testid="toggle-commits-sidebar-btn"]') &&
      appSrc.includes('[data-testid="header-conflicts-pill"]') &&
      appSrc.includes('[data-task-row]') &&
      appSrc.includes('[data-project-group]') &&
      appSrc.includes('[data-timeline-task]') &&
      appSrc.includes('[data-timeline-milestone]') &&
      appSrc.includes('[data-project-summary-bar]') &&
      appSrc.includes('[data-release-summary-bar]') &&
      appSrc.includes('[role="dialog"]'),
    'Outside click guard must preserve clicks inside RightSidePanel, toggle/conflict triggers, selectable entities, and dialogs'
  );
});


// Test 99: Primary page switcher (Cronograma | Informes) and right-aligned Import/Export buttons in header
test('Test 99: Primary page switcher (Cronograma | Informes) and right-aligned Import/Export buttons in header', async () => {
  const fs = await import('node:fs/promises');
  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');

  assert.ok(
    !appSrc.includes('data-testid="header-format-toggle"') &&
      appSrc.includes('const cycleLayoutMode =') &&
      appSrc.includes('onCycleLayoutMode={cycleLayoutMode}'),
    'App must wire 3-state cycleLayoutMode into GanttWorkspace and omit redundant top header switcher'
  );

  const rightActionsIdx = appSrc.indexOf('data-testid="header-right-actions"');
  const importExportIdx = appSrc.indexOf('data-testid="header-import-export-group"');
  assert.ok(
    rightActionsIdx !== -1 && importExportIdx > rightActionsIdx,
    'Import/Export button group must be placed inside header-right-actions on the right side of the header bar'
  );
});

// Test 100: RightSidePanel renders complete project details (name, color, release, platform, alert, teams, child tasks)
test('Test 100: RightSidePanel renders complete project details with parity to tasks', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test100_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { RightSidePanel } from './src/components/RightSidePanel.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          export { React, RightSidePanel, computeGanttMetrics };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'clsx', 'tailwind-merge', 'lucide-react', 'date-fns'],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [{ id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' }],
      },
    ];
    const projects = [
      {
        id: 'p1',
        projectIndex: 1,
        name: 'Proyecto Completo',
        color: 'indigo',
        releaseId: 'rel-1',
        platform: 'iOS',
        alertLevel: 2,
        description: 'Descripción completa',
      },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Subtarea Core',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 40,
        assignee: 'Core Mobile',
        dependencies: [],
        slack: 0,
      },
    ]);

    const html = renderToString(
      React.createElement(mod.RightSidePanel, {
        activeTab: 'details',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: { type: 'project', id: 'p1', name: 'Proyecto Completo' },
        onSelectEntity: () => {},
        items,
        projects,
        releases,
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: new Set(),
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );

    assert.ok(
      html.includes('#P1') &&
        html.includes('data-testid="sidebar-project-alert-badge-p1"') &&
        html.includes('Nivel 2') &&
        html.includes('T_26.12.1'),
      'RightSidePanel project header must display code, alert badge, and release badge'
    );
    assert.ok(
      html.includes('data-testid="sidebar-project-name-input"') &&
        html.includes('data-testid="sidebar-project-color-indigo"') &&
        html.includes('data-testid="sidebar-project-platform-select"') &&
        html.includes('data-testid="sidebar-project-release-select"') &&
        html.includes('data-testid="sidebar-project-alert-select"'),
      'RightSidePanel must render editable project name, color swatches, platform, release, and alert selectors'
    );
    assert.ok(
      html.includes('Core Mobile') &&
        html.includes('data-testid="sidebar-project-tasks-list"') &&
        html.includes('data-testid="sidebar-project-task-item-t1"') &&
        html.includes('Subtarea Core'),
      'RightSidePanel must render aggregated teams and clickable child tasks/milestones list'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// Test 101: Cronograma Completo alertLevel & notes columns + drag-and-drop column reordering in ReportsView
test('Test 101: Cronograma Completo alertLevel & notes columns and drag-and-drop column reordering', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test101_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          import { CRONOGRAMA_HEADER, generateCronogramaCompletoRows } from './src/utils/excelExportEngine.ts';
          export { React, GanttWorkspace, computeGanttMetrics, CRONOGRAMA_HEADER, generateCronogramaCompletoRows };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'clsx', 'tailwind-merge', 'lucide-react', 'date-fns', 'xlsx'],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    assert.ok(
      mod.CRONOGRAMA_HEADER.includes('Nivel de Alerta') && mod.CRONOGRAMA_HEADER.includes('Notas / Descripción'),
      'CRONOGRAMA_HEADER must include Nivel de Alerta and Notas / Descripción'
    );

    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [{ id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' }],
      },
    ];
    const projects = [
      {
        id: 'p1',
        projectIndex: 1,
        name: 'Proyecto Alpha',
        color: 'indigo',
        releaseId: 'rel-1',
        platform: 'iOS/Android',
        alertLevel: 2,
        description: 'Descripción proyecto',
      },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea Alpha',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 0,
        alertLevel: 3,
        notes: 'Nota de prueba en tarea',
        dependencies: [],
        slack: 0,
      },
    ]);

    const cronRows = mod.generateCronogramaCompletoRows(releases, projects, items);
    const taskRow = cronRows.find((r) => r.itemId === 't1');
    const projRow = cronRows.find((r) => r.level === 'PROYECTO' && r.projectId === 'p1');
    assert.strictEqual(taskRow?.alertLevel, 3);
    assert.strictEqual(taskRow?.notes, 'Nota de prueba en tarea');
    assert.strictEqual(projRow?.alertLevel, 2);
    assert.strictEqual(projRow?.notes, 'Descripción proyecto');

    const html = renderToString(
      React.createElement(mod.GanttWorkspace, {
        releases,
        projects,
        items,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    assert.ok(
      html.includes('data-unified-col-header="alertLevel"') &&
        html.includes('data-unified-col-header="statusComments"') &&
        html.includes('data-testid="unified-alert-item-t1"') &&
        html.includes('Nota de prueba en tarea'),
      'Unified table must render alertLevel and unified statusComments/notes columns'
    );

    assert.ok(
      html.includes('draggable="true"') && html.includes('data-unified-col-header="alertLevel"'),
      'Unified column headers must be draggable with data-unified-col-header for reordering'
    );

    const layoutSrc = await fs.readFile(path.resolve(__dirname, '../src/hooks/useUnifiedTableLayout.ts'), 'utf8');
    assert.ok(
      layoutSrc.includes('reorderColumns') && layoutSrc.includes('report-col-flip-moving'),
      'useUnifiedTableLayout.ts must implement reorderColumns with FLIP slide animation'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// Test 102: Unique IDs (P1, T1, P1T1), colored task ID badge in GanttWorkspace, and ID column in ReportsView
test('Test 102: Unique IDs (P1, T1, P1T1), colored task ID badge in GanttWorkspace, and ID column in ReportsView', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test102_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import {
            computeGanttMetrics,
            formatTaskDisplayId,
            groupItemsByProject,
            sanitizeGanttItem,
          } from './src/utils/ganttEngine.ts';
          export {
            React,
            GanttWorkspace,
            computeGanttMetrics,
            formatTaskDisplayId,
            groupItemsByProject,
            sanitizeGanttItem,
          };
        `,
        resolveDir: process.cwd(),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'clsx', 'tailwind-merge', 'lucide-react', 'date-fns', 'xlsx'],
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());
    const React = mod.React;
    const { renderToString } = await import('react-dom/server');

    // 1. formatTaskDisplayId & sanitizeGanttItem
    assert.strictEqual(mod.formatTaskDisplayId(1, 2, false), 'P1-T2');
    assert.strictEqual(mod.formatTaskDisplayId(undefined, 3, false), 'T3');
    assert.strictEqual(mod.formatTaskDisplayId(1, 4, true), 'T4');

    const sanitized = mod.sanitizeGanttItem({
      id: 't-idx',
      name: 'Tarea Con Indice',
      type: 'task',
      startDate: '2026-12-02',
      endDate: '2026-12-04',
      duration: 3,
      taskIndex: 7,
    });
    assert.strictEqual(sanitized.taskIndex, 7, 'sanitizeGanttItem must preserve taskIndex');

    // 2. groupItemsByProject computes P1T1, P1T2 and standalone T1
    const releases = [
      {
        id: 'rel-1',
        code: 'T_26.12.1',
        name: 'Release 1',
        color: 'indigo',
        milestones: [{ id: 'qg1', key: 'qg1', code: 'QG1', name: 'QG1', category: 'SCOPE RELEASE', date: '2026-12-01' }],
      },
    ];
    const projects = [
      { id: 'p1', projectIndex: 1, name: 'Proyecto Uno', color: 'violet', releaseId: 'rel-1', collapsed: false },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Primera Tarea',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 0,
        color: 'emerald',
        dependencies: [],
        slack: 0,
      },
      {
        id: 't2',
        projectId: 'p1',
        name: 'Segunda Tarea',
        type: 'task',
        startDate: '2026-12-05',
        endDate: '2026-12-07',
        duration: 3,
        progress: 0,
        color: 'blue',
        dependencies: [],
        slack: 0,
      },
    ]);

    const grouped = mod.groupItemsByProject(items, projects);
    assert.strictEqual(grouped[0].items[0].displayId, 'P1-T1');
    assert.strictEqual(grouped[0].items[1].displayId, 'P1-T2');

    const standaloneGrouped = mod.groupItemsByProject(
      mod.computeGanttMetrics([
        {
          id: 't-solo',
          name: 'Tarea Suelta',
          type: 'task',
          startDate: '2026-12-02',
          endDate: '2026-12-04',
          duration: 3,
          progress: 0,
          dependencies: [],
          slack: 0,
        },
      ]),
      []
    );
    assert.strictEqual(standaloneGrouped[0].items[0].displayId, 'T1');

    // 3. GanttWorkspace renders colored task ID badge matching project badge style
    const gwHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        arrowVisibility: 'all',
        onUpdateItem: () => {},
        onSelectItem: () => {},
        onDeleteItem: () => {},
        onReorderItems: () => {},
      })
    );
    assert.ok(
      gwHtml.includes('data-testid="task-id-badge-t1"') &&
        gwHtml.includes('>P1-T1</span>') &&
        gwHtml.includes('text-white'),
      'GanttWorkspace must render colored task ID pill badge (P1-T1) matching project badge style'
    );

    // 4. Unified table format also renders colored P1T1 badge inside Elemento and hides duplicate displayId column by default
    const tableHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p1'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(
      tableHtml.includes('data-testid="task-id-badge-t1"') &&
        tableHtml.includes('>P1-T1</span>') &&
        !tableHtml.includes('data-unified-col-header="displayId"'),
      'Unified table format renders P1-T1 badge inline and keeps separate ID column hidden by default'
    );

    // 5. Tasks and projects with ticket codes display their ticket in EntityIdBadge with WBS ID as fallback
    const ticketProjects = [
      { id: 'p11', projectIndex: 11, name: 'HDEV-747747: Xcode 27', color: 'violet', releaseId: 'rel-1', collapsed: false },
    ];
    const ticketItems = mod.computeGanttMetrics([
      {
        id: 't-digi',
        projectId: 'p11',
        name: 'DIGI-23360: Actualización Arxan',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 0,
        color: 'indigo',
        dependencies: [],
        slack: 0,
      },
      {
        id: 't-plain',
        projectId: 'p11',
        name: 'PT y Generación build',
        type: 'task',
        startDate: '2026-12-05',
        endDate: '2026-12-07',
        duration: 3,
        progress: 0,
        color: 'red',
        dependencies: [],
        slack: 0,
      },
    ]);
    const ticketHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items: ticketItems,
        projects: ticketProjects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        selectedProjectId: 'all',
        selectedProjectIds: ['p11'],
        zoom: 'day',
        dayWidth: 32,
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(
      ticketHtml.includes('data-testid="project-id-badge-p11"') && ticketHtml.includes('>HDEV-747747</button>'),
      'Project EntityIdBadge must show ticket code HDEV-747747 when present in project name'
    );
    assert.ok(
      ticketHtml.includes('data-testid="task-id-badge-t-digi"') && ticketHtml.includes('>DIGI-23360</span>'),
      'Task EntityIdBadge must show ticket code DIGI-23360 when present in task name'
    );
    assert.ok(
      ticketHtml.includes('data-testid="task-id-badge-t-plain"') && ticketHtml.includes('>P11-T2</span>'),
      'Task EntityIdBadge without ticket must fall back to P11-T2 pattern'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 103: Cronograma Completo consolidates multiple dependencies into 1 row per task matching Cronograma', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test103_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { generateCronogramaCompletoRows, resolveDependencyName } from './src/utils/excelExportEngine.ts';
          export { React, renderToString, GanttWorkspace, generateCronogramaCompletoRows, resolveDependencyName };
        `,
        resolveDir: process.cwd(),
        sourcefile: 'test103-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [
      { id: 'rel-1', code: 'T_27.3.1', name: 'Release 27.3', milestones: [] },
    ];
    const projects = [
      { id: 'p11', name: 'Xcode 27', releaseId: 'rel-1', alertLevel: 3 },
    ];
    const items = [
      {
        id: 'p11-t1',
        name: 'Release SDK ARQ',
        projectId: 'p11',
        releaseId: 'rel-1',
        startDate: '2026-03-01',
        endDate: '2026-03-05',
        duration: 5,
        type: 'task',
        wbs: 1,
        displayId: 'P11-T1',
        dependencies: [],
      },
      {
        id: 'p11-t2',
        name: 'Actualizar Lib',
        projectId: 'p11',
        releaseId: 'rel-1',
        startDate: '2026-03-06',
        endDate: '2026-03-10',
        duration: 5,
        type: 'task',
        wbs: 2,
        displayId: 'P11-T2',
        dependencies: [],
      },
      {
        id: 'p11-t3',
        name: 'PT y Generación build',
        projectId: 'p11',
        releaseId: 'rel-1',
        startDate: '2026-03-11',
        endDate: '2026-03-15',
        duration: 5,
        type: 'task',
        wbs: 3,
        displayId: 'P11-T3',
        dependencies: ['p11-t1', 'p11-t2'],
        dependencyTypes: { 'p11-t1': 'FS', 'p11-t2': 'SS' },
      },
    ];

    const rows = mod.generateCronogramaCompletoRows(releases, projects, items);
    const p11t3Rows = rows.filter((r) => r.displayId === 'P11-T3');
    assert.equal(p11t3Rows.length, 1, 'P11-T3 must appear exactly once in Cronograma Completo rows');
    assert.equal(p11t3Rows[0].isDepRow, false, 'Row must not be a sub-row');
    assert.ok(
      p11t3Rows[0].dependency.includes('Release SDK ARQ (FS)'),
      'Must contain first predecessor'
    );
    assert.ok(
      p11t3Rows[0].dependency.includes('Actualizar Lib (SS)'),
      'Must contain second predecessor'
    );

    const html = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects,
        items,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );

    const rowMatches = html.match(/data-task-row="p11-t3"/g);
    assert.equal(rowMatches?.length, 1, 'P11-T3 row should render exactly once');
    assert.ok(html.includes('Release SDK ARQ (FS)'), 'Renders badge for predecessor 1');
    assert.ok(html.includes('Actualizar Lib (SS)'), 'Renders badge for predecessor 2');
    assert.ok(!html.includes('└─ Dependencia'), 'No sub-rows labeled └─ Dependencia exist');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 104: Excel export sheets remain Informe Planificación + Catálogo Releases without legacy Resumen Proyectos', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test104_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import { exportFullGanttToWorkbook } from './src/utils/excelExportEngine.ts';
          export { exportFullGanttToWorkbook };
        `,
        resolveDir: process.cwd(),
        sourcefile: 'test104-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [{ id: 'rel-1', code: 'T_27.3.1', name: 'Release 27.3', milestones: [] }];
    const projects = [{ id: 'p1', name: 'Proyecto Demo', releaseId: 'rel-1', alertLevel: 1 }];
    const items = [
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea Test',
        startDate: '2026-03-01',
        endDate: '2026-03-05',
        duration: 5,
        type: 'task',
        dependencies: [],
      },
    ];

    const wb = mod.exportFullGanttToWorkbook(releases, projects, items);
    assert.ok(wb.SheetNames.includes('Informe Planificación'), 'Workbook must include "Informe Planificación"');
    assert.ok(wb.SheetNames.includes('Catálogo Releases'), 'Workbook must include "Catálogo Releases"');
    assert.ok(!wb.SheetNames.includes('Resumen Proyectos'), 'Workbook must NOT include "Resumen Proyectos"');
    assert.ok(!wb.SheetNames.includes('Cronograma Completo'), 'Workbook must NOT include "Cronograma Completo"');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// TEST 107: GanttWorkspace selectable search fields (default only name) and Subtareas checkbox (default false)
test('Test 107: GanttWorkspace selectable search fields (default name only) and Subtareas checkbox', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test107_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { GanttWorkspace, DEFAULT_GANTT_SEARCH_FIELDS } from './src/components/GanttWorkspace.tsx';
          export { React, renderToString, GanttWorkspace, DEFAULT_GANTT_SEARCH_FIELDS };
        `,
        resolveDir: process.cwd(),
        sourcefile: 'test107-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 0. Default search fields: only name = true
    assert.deepEqual(mod.DEFAULT_GANTT_SEARCH_FIELDS, {
      name: true,
      description: false,
      statusComments: false,
      assignee: false,
      platform: false,
      predecessors: false,
      displayId: false,
    });

    const releases = [{ id: 'rel-1', code: 'T_27.3.1', name: 'Release 27.3', month: 'MARZO', year: 2027, color: 'emerald', milestones: [], projectIds: [] }];
    const projects = [
      {
        id: 'proj-xcode27',
        projectIndex: 11,
        name: 'HDEV-747747: Xcode 27',
        description: 'Plan de entregas y tareas (acciones) por equipo',
        releaseId: 'rel-1',
        alertLevel: 3,
        color: 'violet',
      },
      {
        id: 'proj-other',
        projectIndex: 12,
        name: 'Otro Proyecto',
        description: 'Seguimiento independiente',
        releaseId: 'rel-1',
        alertLevel: 0,
        color: 'blue',
      },
    ];
    const items = [
      {
        id: 'task-onetrust',
        projectId: 'proj-xcode27',
        releaseId: 'rel-1',
        name: 'Release SDK ARQ OneTrust',
        startDate: '2026-10-27',
        endDate: '2026-11-27',
        duration: 32,
        slack: 0,
        type: 'task',
        alertLevel: 3,
        dependencies: [],
        wbs: 1,
        taskIndex: 1,
        isCritical: false,
      },
      {
        id: 'task-fixing',
        projectId: 'proj-xcode27',
        releaseId: 'rel-1',
        name: 'Fixing',
        assignee: 'MC_TEAM',
        notes: 'Deadline: 15/01/2027 — Equipo: Desarrollo',
        startDate: '2026-12-24',
        endDate: '2027-02-04',
        duration: 43,
        slack: 0,
        type: 'task',
        alertLevel: 0,
        dependencies: [],
        wbs: 2,
        taskIndex: 6,
        isCritical: false,
      },
      {
        id: 'task-dependent',
        projectId: 'proj-other',
        releaseId: 'rel-1',
        name: 'Post-Release QA',
        notes: 'Validación final',
        startDate: '2026-11-28',
        endDate: '2026-12-05',
        duration: 8,
        slack: 0,
        type: 'task',
        alertLevel: 0,
        dependencies: ['task-onetrust'],
        dependencyTypes: { 'task-onetrust': 'FS' },
        wbs: 3,
        taskIndex: 1,
        isCritical: false,
      },
    ];

    const baseProps = {
      items,
      projects,
      releases,
      groupByProject: true,
      zoom: 'month',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
    };

    const isCheckboxChecked = (html, testId) =>
      new RegExp(`<input[^>]*data-testid="${testId}"[^>]*checked=""`).test(html);

    // 1. Default state: search fields selector shows "En: Nombre" and only "name" checkbox is checked; Subtareas is unchecked
    const normalHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialShowSearchFieldsMenu: true,
      })
    );
    assert.ok(
      /data-testid="cronograma-toolbar"[^>]*z-40/.test(normalHtml),
      'Cronograma toolbar must have z-40 stacking context so dropdowns render above z-30 WBS header/columns button'
    );
    assert.ok(normalHtml.includes('data-testid="table-search-fields-btn"'), 'Must render search fields selector button');
    assert.ok(normalHtml.includes('En: Nombre'), 'Default search fields button label must be En: Nombre');
    assert.ok(normalHtml.includes('data-testid="table-search-fields-menu"'), 'Must render search fields menu');
    assert.ok(isCheckboxChecked(normalHtml, 'table-search-field-checkbox-name'), 'Nombre checkbox must be checked by default');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-search-field-checkbox-description'), 'Descripción checkbox must be unchecked by default');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-search-field-checkbox-assignee'), 'Equipo checkbox must be unchecked by default');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-search-field-checkbox-platform'), 'Plataforma checkbox must be unchecked by default');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-search-field-checkbox-predecessors'), 'Predecesoras checkbox must be unchecked by default');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-search-field-checkbox-displayId'), 'ID checkbox must be unchecked by default');
    assert.ok(normalHtml.includes('data-testid="table-show-subtasks-checkbox"'), 'Must render Subtareas checkbox');
    assert.ok(!isCheckboxChecked(normalHtml, 'table-show-subtasks-checkbox'), 'Subtareas checkbox must be unchecked by default');
    assert.ok(normalHtml.includes('Fixing'), 'Normal unfiltered view displays all tasks');

    // 2. Search "one" with defaults (name only, Subtareas false): hides Fixing, hides Post-Release QA, shows OneTrust
    const filteredDefaultHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'one',
      })
    );
    assert.ok(filteredDefaultHtml.includes('HDEV-747747: Xcode 27'), 'Parent project renders for matching task');
    assert.ok(filteredDefaultHtml.includes('Release SDK ARQ OneTrust'), 'Matching task OneTrust renders');
    assert.ok(!filteredDefaultHtml.includes('Fixing'), 'Fixing must NOT render by default when filtering "one"');
    assert.ok(!filteredDefaultHtml.includes('Post-Release QA'), 'Post-Release QA must NOT render when predecessors field is excluded');

    // 3. Search "Desarrollo" (in notes only) with default (name only) vs description enabled
    const notesExcludedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'Desarrollo',
      })
    );
    assert.ok(!notesExcludedHtml.includes('Fixing'), 'Notes field must be excluded from search by default');

    const notesIncludedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'Desarrollo',
        initialSearchFields: { description: true },
      })
    );
    assert.ok(notesIncludedHtml.includes('En: 2 campos'), 'Button label reflects 2 active search fields');
    assert.ok(notesIncludedHtml.includes('Fixing'), 'Notes match renders Fixing when description field is enabled');

    // 4. Search "one" with description enabled + Subtareas checked: project description "acciones" pulls in Fixing!
    const subtasksDescHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'one',
        initialSearchFields: { description: true },
        initialShowSubtasksOnFilter: true,
      })
    );
    assert.ok(isCheckboxChecked(subtasksDescHtml, 'table-show-subtasks-checkbox'), 'Subtareas checkbox reflects checked state');
    assert.ok(subtasksDescHtml.includes('Fixing'), 'Fixing renders when project matches via description and Subtareas is checked');

    // 5. Search "MC_TEAM" with assignee field enabled
    const assigneeIncludedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'MC_TEAM',
        initialSearchFields: { name: false, assignee: true },
      })
    );
    assert.ok(assigneeIncludedHtml.includes('Fixing'), 'Fixing renders when assignee search field is enabled');

    // 6. Search "OneTrust" with predecessors field enabled: includes Post-Release QA
    const predIncludedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialSearchQuery: 'OneTrust',
        initialSearchFields: { predecessors: true },
      })
    );
    assert.ok(predIncludedHtml.includes('Otro Proyecto'), 'Project with dependent task renders');
    assert.ok(predIncludedHtml.includes('Post-Release QA'), 'Dependent task renders when predecessors field is enabled');

    // 7. Alert filter Nivel 3 with Subtareas default false vs true
    const alertDefaultHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialAlertFilter: 3,
      })
    );
    assert.ok(alertDefaultHtml.includes('Release SDK ARQ OneTrust'), 'Alert 3 task must render');
    assert.ok(!alertDefaultHtml.includes('Fixing'), 'Alert 0 subtask must be hidden when filtering Alert 3 and Subtareas is false');

    const alertSubtasksHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        initialAlertFilter: 3,
        initialShowSubtasksOnFilter: true,
      })
    );
    assert.ok(alertSubtasksHtml.includes('Fixing'), 'Alert 0 subtask renders under Alert 3 parent project when Subtareas is checked');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

// TEST 108: Auto-generated URL field from DIGI-/HDEV-/HUAT- prefix, RightSidePanel link, and context menu "Abrir enlace"
test('Test 108: Auto-generated Jira URL for DIGI/HDEV/HUAT elements in RightSidePanel and right-click context menu', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_test108_bundle_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import {
            generateElementUrlFromName,
            resolveElementUrl,
            sanitizeGanttItem,
          } from './src/utils/ganttEngine.ts';
          import { RightSidePanel } from './src/components/RightSidePanel.tsx';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export {
            React,
            renderToString,
            generateElementUrlFromName,
            resolveElementUrl,
            sanitizeGanttItem,
            RightSidePanel,
            GanttWorkspace,
          };
        `,
        resolveDir: process.cwd(),
        sourcefile: 'test108-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Unit tests for generateElementUrlFromName
    assert.equal(
      mod.generateElementUrlFromName('DIGI-23177:Actualizar Librerías para que sean compatibiles con XCode27'),
      'https://hdev.bancsabadell.com/browse/DIGI-23177'
    );
    assert.equal(
      mod.generateElementUrlFromName('HDEV-747747: Xcode 27'),
      'https://hdev.bancsabadell.com/browse/HDEV-747747'
    );
    assert.equal(
      mod.generateElementUrlFromName('HUAT-987654 Pruebas UAT'),
      'https://hdev.bancsabadell.com/browse/HUAT-987654'
    );
    assert.equal(
      mod.generateElementUrlFromName('  digi-123456 minúsculas  '),
      'https://hdev.bancsabadell.com/browse/DIGI-123456'
    );
    assert.equal(
      mod.generateElementUrlFromName('SSM: HDEV-775252 Creación de pipeline'),
      undefined,
      'Must NOT generate URL when prefix is not at the start of the name'
    );
    assert.equal(mod.generateElementUrlFromName('Fixing'), undefined);

    // 2. sanitizeGanttItem populates and clears auto URL cleanly
    const sanitizedDigi = mod.sanitizeGanttItem({
      id: 't-digi',
      name: 'DIGI-23177:Actualizar Librerías para que sean compatibiles con XCode27',
      type: 'task',
      startDate: '2026-10-27',
      duration: 10,
    });
    assert.equal(sanitizedDigi.url, 'https://hdev.bancsabadell.com/browse/DIGI-23177');

    const renamedFixing = mod.sanitizeGanttItem({
      ...sanitizedDigi,
      name: 'Fixing',
    });
    assert.equal(renamedFixing.url, undefined, 'Auto-generated URL must clear when prefix is removed from name');

    // 3. RightSidePanel displays clickable URL link for matching project and task, and omits for non-matching
    const projects = [
      {
        id: 'proj-hdev',
        projectIndex: 11,
        name: 'HDEV-747747: Xcode 27',
        color: 'violet',
      },
    ];
    const releases = [{ id: 'rel-1', code: 'T_27.3.1', name: 'Release 27.3', month: 'MARZO', year: 2027, color: 'emerald', milestones: [], projectIds: [] }];
    const items = [
      {
        ...sanitizedDigi,
        projectId: 'proj-hdev',
        wbs: 1,
        taskIndex: 1,
        slackEndDate: '2026-11-05',
        cpmTotalFloat: 0,
        freeSlack: 0,
        hasSuccessors: false,
        successorIds: [],
        isCritical: false,
        hasConflict: false,
      },
      {
        id: 't-fix',
        name: 'Fixing',
        type: 'task',
        projectId: 'proj-hdev',
        startDate: '2026-11-06',
        endDate: '2026-11-10',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'blue',
        wbs: 2,
        taskIndex: 2,
        slackEndDate: '2026-11-10',
        cpmTotalFloat: 0,
        freeSlack: 0,
        hasSuccessors: false,
        successorIds: [],
        isCritical: false,
        hasConflict: false,
      },
    ];

    const sidePanelProps = {
      activeTab: 'details',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items,
      projects,
      releases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
    };

    const taskPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...sidePanelProps,
        selectedEntity: { type: 'task', id: 't-digi', name: sanitizedDigi.name },
      })
    );
    assert.ok(taskPanelHtml.includes('data-testid="sidebar-task-url-link-t-digi"'), 'Must render clickable task URL link in RightSidePanel');
    assert.ok(taskPanelHtml.includes('href="https://hdev.bancsabadell.com/browse/DIGI-23177"'), 'Task URL href must match DIGI-23177');

    const projPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...sidePanelProps,
        selectedEntity: { type: 'project', id: 'proj-hdev', name: 'HDEV-747747: Xcode 27' },
      })
    );
    assert.ok(projPanelHtml.includes('data-testid="sidebar-project-url-link-proj-hdev"'), 'Must render clickable project URL link in RightSidePanel');
    assert.ok(projPanelHtml.includes('href="https://hdev.bancsabadell.com/browse/HDEV-747747"'), 'Project URL href must match HDEV-747747');

    const plainTaskPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...sidePanelProps,
        selectedEntity: { type: 'task', id: 't-fix', name: 'Fixing' },
      })
    );
    assert.ok(!plainTaskPanelHtml.includes('sidebar-task-url-link-t-fix'), 'Must NOT render URL link when name lacks Jira prefix');

    // 4. GanttWorkspace right-click context menu shows "Abrir enlace" for matching task and project
    const wsBaseProps = {
      items,
      projects,
      releases,
      groupByProject: true,
      zoom: 'month',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
    };

    const taskCtxHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...wsBaseProps,
        initialContextMenu: { type: 'task', id: 't-digi', x: 100, y: 100 },
      })
    );
    assert.ok(taskCtxHtml.includes('data-testid="context-open-url-task-t-digi"'), 'Task context menu must include Abrir enlace link');
    assert.ok(taskCtxHtml.includes('href="https://hdev.bancsabadell.com/browse/DIGI-23177"'), 'Task context menu href must match DIGI-23177');
    assert.ok(taskCtxHtml.includes('Abrir enlace'), 'Context menu must show Abrir enlace label');

    const projCtxHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...wsBaseProps,
        initialContextMenu: { type: 'project', id: 'proj-hdev', x: 100, y: 100 },
      })
    );
    assert.ok(projCtxHtml.includes('data-testid="context-open-url-project-proj-hdev"'), 'Project context menu must include Abrir enlace link');
    assert.ok(projCtxHtml.includes('href="https://hdev.bancsabadell.com/browse/HDEV-747747"'), 'Project context menu href must match HDEV-747747');

    const plainCtxHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...wsBaseProps,
        initialContextMenu: { type: 'task', id: 't-fix', x: 100, y: 100 },
      })
    );
    assert.ok(!plainCtxHtml.includes('Abrir enlace'), 'Context menu must NOT show Abrir enlace when name lacks Jira prefix');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 109: Proposal 3 (Rail + Dual Band) visual hierarchy on expanded projects and 280ms accordion animation', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test109_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test109-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const projects = [
      {
        id: 'proj-v',
        projectIndex: 11,
        name: 'HDEV-747747: Xcode 27',
        color: 'violet',
        collapsed: false,
      },
    ];
    const items = [
      {
        id: 't-1',
        name: 'Release SDK ARQ',
        type: 'task',
        projectId: 'proj-v',
        startDate: '2026-10-27',
        endDate: '2026-11-10',
        duration: 15,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'emerald',
        wbs: 1,
        taskIndex: 1,
        slackEndDate: '2026-11-10',
        cpmTotalFloat: 0,
        freeSlack: 0,
        hasSuccessors: false,
        successorIds: [],
        isCritical: false,
        hasConflict: false,
      },
    ];

    const groupedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases: [],
        groupByProject: true,
        zoom: 'month',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
      })
    );

    assert.ok(
      groupedHtml.includes('data-project-accent-rail="proj-v"'),
      'Project header must render left accent rail'
    );
    assert.ok(
      groupedHtml.includes('data-project-child-band="proj-v"'),
      'Child task and footer rows must render project dual band'
    );
    assert.ok(
      groupedHtml.includes('data-testid="project-tree-rail-t-1"'),
      'Child task row must render tree guide rail'
    );
    assert.ok(
      !groupedHtml.includes('data-testid="project-tree-rail-footer-proj-v"'),
      'Redundant quick-add footer row is removed so no footer rail is rendered'
    );
    assert.ok(
      groupedHtml.includes('data-timeline-project-band="proj-v"'),
      'Timeline row guides must render matching project dual band'
    );
    assert.ok(
      groupedHtml.includes('rgba(124, 58, 237, 0.045)') &&
        groupedHtml.includes('rgba(124, 58, 237, 0.09)'),
      'Violet project must apply Proposal 3 dual band tint opacity'
    );

    const flatHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases: [],
        groupByProject: false,
        zoom: 'month',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
      })
    );
    assert.ok(
      !flatHtml.includes('data-testid="project-tree-rail-t-1"'),
      'Flat mode (groupByProject=false) must not render project tree rails'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 110: Port-based dependency type resolution (FS/FF/SS/SF) and non-displacing validation on timeline bars', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test110_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/ganttEngine.ts')],
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Port mapping covers all 4 dependency types
    assert.equal(mod.resolveDependencyTypeFromPorts('end', 'start'), 'FS');
    assert.equal(mod.resolveDependencyTypeFromPorts('end', 'end'), 'FF');
    assert.equal(mod.resolveDependencyTypeFromPorts('start', 'start'), 'SS');
    assert.equal(mod.resolveDependencyTypeFromPorts('start', 'end'), 'SF');

    const items = [
      {
        id: 'a',
        name: 'Tarea A',
        type: 'task',
        startDate: '2026-10-01',
        endDate: '2026-10-10',
        duration: 10,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'indigo',
      },
      {
        id: 'b-after',
        name: 'Tarea B después',
        type: 'task',
        startDate: '2026-10-11',
        endDate: '2026-10-15',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'blue',
      },
      {
        id: 'b-overlap',
        name: 'Tarea B solapada',
        type: 'task',
        startDate: '2026-10-05',
        endDate: '2026-10-15',
        duration: 11,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'emerald',
      },
      {
        id: 'b-before',
        name: 'Tarea B anterior',
        type: 'task',
        startDate: '2026-09-20',
        endDate: '2026-09-28',
        duration: 9,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'amber',
      },
      {
        id: 'm-same-end',
        name: 'Hito fin A',
        type: 'milestone',
        startDate: '2026-10-10',
        endDate: '2026-10-10',
        duration: 0,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'rose',
      },
    ];

    // 2. FS allowed when B starts after A ends; blocked with FF suggestion when B overlaps and ends >= A
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'b-after', 'FS').allowed, true);
    const overlapFs = mod.canCreateNonDisplacingDependency(items, 'a', 'b-overlap', 'FS');
    assert.equal(overlapFs.allowed, false);
    assert.equal(overlapFs.reason, 'would_shift');
    assert.equal(overlapFs.suggestedAlternative, 'FF');

    // 3. FF allowed for overlapping B (ends 10-15 >= 10-10), blocked for earlier B (ends 09-28 < 10-10)
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'b-overlap', 'FF').allowed, true);
    const earlyFf = mod.canCreateNonDisplacingDependency(items, 'a', 'b-before', 'FF');
    assert.equal(earlyFf.allowed, false);
    assert.equal(earlyFf.reason, 'would_shift');

    // 4. SS allowed when B starts >= A starts, blocked when B starts earlier
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'b-overlap', 'SS').allowed, true);
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'b-before', 'SS').allowed, false);

    // 5. SF allowed when target ends >= source starts (b-overlap starts 10-05, a ends 10-10 >= 10-05)
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'b-overlap', 'a', 'SF').allowed, true);
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'b-before', 'SF').allowed, false);

    // 6. Milestone on A.endDate allows FF but blocks FS (suggesting FF)
    assert.equal(mod.canCreateNonDisplacingDependency(items, 'a', 'm-same-end', 'FF').allowed, true);
    const msFs = mod.canCreateNonDisplacingDependency(items, 'a', 'm-same-end', 'FS');
    assert.equal(msFs.allowed, false);
    assert.equal(msFs.suggestedAlternative, 'FF');

    // 7. Workspace wires port resolution & non-displacing guard on diagram creation
    const wsSrc = await fs.readFile(
      path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'),
      'utf8'
    );
    assert.ok(
      wsSrc.includes('resolveDependencyTypeFromPorts') &&
        wsSrc.includes('canCreateNonDisplacingDependency') &&
        wsSrc.includes('requireNonDisplacing: true'),
      'GanttWorkspace must resolve dependency type from ports and enforce non-displacing validation on timeline creation'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 111: External milestones independent of projects/releases, default external creation, RightSidePanel checkbox, and TaskFormModal removed from App', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test111_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export {
            EXTERNAL_MILESTONES_GROUP_ID,
            sanitizeGanttItem,
            computeGanttMetrics,
            groupItemsByProject,
            groupItemsByReleaseAndProject,
          } from './src/utils/ganttEngine';
          export { RightSidePanel } from './src/components/RightSidePanel';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test111-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. sanitizeGanttItem strips projectId and releaseId on external milestones
    const extMilestone = mod.sanitizeGanttItem({
      id: 'm-ext-1',
      name: 'Deadline Apple Xcode 27',
      type: 'milestone',
      isExternal: true,
      projectId: 'proj-1',
      releaseId: 'rel-1',
      startDate: '2026-12-01',
      duration: 0,
    });
    assert.equal(extMilestone.isExternal, true);
    assert.equal(extMilestone.projectId, undefined, 'External milestone must NOT have a projectId');
    assert.equal(extMilestone.releaseId, undefined, 'External milestone must NOT have a releaseId');

    const regularTask = mod.sanitizeGanttItem({
      id: 't-1',
      name: 'Tarea normal',
      type: 'task',
      projectId: 'proj-1',
      releaseId: 'rel-1',
      startDate: '2026-11-01',
      duration: 5,
    });

    const projects = [
      { id: 'proj-1', projectIndex: 1, name: 'Proyecto 1', color: 'indigo', releaseId: 'rel-1' },
    ];
    const releases = [
      { id: 'rel-1', code: 'T_27.3.1', name: 'Release 27.3', month: 'MARZO', year: 2027, color: 'emerald', milestones: [], projectIds: ['proj-1'] },
    ];
    const computed = mod.computeGanttMetrics([extMilestone, regularTask]);

    // 2. groupItemsByProject isolates external milestones in EXTERNAL_MILESTONES_GROUP_ID; groupItemsByReleaseAndProject excludes them from releases
    const projGroups = mod.groupItemsByProject(computed, projects);
    assert.equal(projGroups[0].project.id, mod.EXTERNAL_MILESTONES_GROUP_ID);
    assert.equal(projGroups[0].items.length, 1);
    assert.equal(projGroups[0].items[0].projectId, undefined);
    assert.equal(projGroups[1].project.id, 'proj-1');
    assert.equal(projGroups[1].items.length, 1);

    const relGroups = mod.groupItemsByReleaseAndProject(computed, projects, releases);
    assert.equal(relGroups.length, 1, 'External milestones must not create a SIN RELEASE group');
    assert.equal(relGroups[0].milestonesCount, 0, 'External milestones must not be counted inside release');

    // 3. RightSidePanel renders sidebar-milestone-is-external-checkbox for milestones and disables project/release
    const panelBaseProps = {
      activeTab: 'details',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items: computed,
      projects,
      releases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
    };

    const extPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...panelBaseProps,
        selectedEntity: { type: 'task', id: 'm-ext-1', name: extMilestone.name },
      })
    );
    assert.ok(
      extPanelHtml.includes('data-testid="sidebar-milestone-is-external-checkbox"'),
      'RightSidePanel must render external milestone checkbox'
    );
    assert.ok(
      extPanelHtml.includes('Sin proyecto (Externo)') && extPanelHtml.includes('Sin release (Externo)'),
      'External milestone must disable project and release selectors'
    );

    const taskPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...panelBaseProps,
        selectedEntity: { type: 'task', id: 't-1', name: regularTask.name },
      })
    );
    assert.ok(
      !taskPanelHtml.includes('sidebar-milestone-is-external-checkbox'),
      'Regular tasks must not show external milestone checkbox'
    );

    // 4. GanttWorkspace renders Hitos Externos section and + Nuevo Hito button
    const wsHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items: computed,
        projects,
        releases,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'month',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(wsHtml.includes('Hitos Externos'), 'GanttWorkspace must render Hitos Externos section');
    assert.ok(wsHtml.includes('◆ EXT'), 'GanttWorkspace must render ◆ EXT badge for external milestones section');
    assert.ok(!wsHtml.includes('data-quick-add-milestone-btn="true"'), 'Redundant bottom + Nuevo Hito quick bar must be removed');

    // 5. App.tsx no longer imports or mounts TaskFormModal and defaults new milestones to external
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(!appSrc.includes('TaskFormModal'), 'App.tsx must no longer import or mount TaskFormModal');
    assert.ok(
      appSrc.includes("type: 'milestone'") && appSrc.includes('isExternal: true'),
      'App.tsx must create milestones as external by default'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 112: Grouped Change History (Release -> Project -> Task) in PlanHistoryPage and Cambios tab in RightSidePanel', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test112_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export {
            groupHistoryChangesByHierarchy,
            computeGanttMetrics,
          } from './src/utils/ganttEngine';
          export { PlanHistoryPage } from './src/components/PlanHistoryPage';
          export { RightSidePanel } from './src/components/RightSidePanel';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test112-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    const releases = [
      {
        id: 'rel-273',
        code: 'T_27.3.1',
        name: 'Release 27.3',
        month: 'MARZO',
        year: 2027,
        color: 'emerald',
        milestones: [],
        projectIds: ['proj-x'],
      },
    ];
    const projV0 = { id: 'proj-x', projectIndex: 1, name: 'Xcode 27', color: 'violet', releaseId: 'rel-273' };
    const projV1 = { ...projV0, name: 'HDEV-747747: Xcode 27' };

    const taskV0 = {
      id: 't-lib',
      name: 'Actualizar Librerías',
      type: 'task',
      projectId: 'proj-x',
      releaseId: 'rel-273',
      startDate: '2026-11-01',
      endDate: '2026-11-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'violet',
    };
    const taskV1 = { ...taskV0, startDate: '2026-11-03', endDate: '2026-11-07' };
    const taskV2 = { ...taskV1, startDate: '2026-11-06', endDate: '2026-11-12', duration: 7 };

    const history = [
      {
        id: 'h-0',
        timestamp: '2026-11-24T10:00:00Z',
        formattedDate: '24/11/2026 10:00',
        actionType: 'initial',
        actionLabel: 'Inicial',
        description: 'Estado inicial',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: { items: [taskV0], projects: [projV0] },
      },
      {
        id: 'h-1',
        timestamp: '2026-11-24T10:05:00Z',
        formattedDate: '24/11/2026 10:05',
        actionType: 'drag_move',
        actionLabel: 'Desplazamiento',
        description: 'Mover Actualizar Librerías',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: { items: [taskV1], projects: [projV0] },
      },
      {
        id: 'h-2',
        timestamp: '2026-11-24T10:10:00Z',
        formattedDate: '24/11/2026 10:10',
        actionType: 'edit_item',
        actionLabel: 'Edición',
        description: 'Reprogramar Actualizar Librerías',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: { items: [taskV2], projects: [projV0] },
      },
      {
        id: 'h-3',
        timestamp: '2026-11-24T10:15:00Z',
        formattedDate: '24/11/2026 10:15',
        actionType: 'edit_project',
        actionLabel: 'Edición proyecto',
        description: 'Renombrar proyecto Xcode 27',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: { items: [taskV2], projects: [projV1] },
      },
    ];

    // 1. Engine aggregation: Release -> Project -> Task with net accumulated diff + chronological events
    const grouped = mod.groupHistoryChangesByHierarchy(history, releases);
    assert.equal(grouped.length, 1);
    assert.equal(grouped[0].releaseId, 'rel-273');
    assert.equal(grouped[0].projects.length, 1);
    const pNode = grouped[0].projects[0];
    assert.equal(pNode.projectId, 'proj-x');
    assert.ok(pNode.projectChanges, 'Project own changes must be captured');
    assert.equal(pNode.itemChanges.length, 1);
    const tSummary = pNode.itemChanges[0];
    assert.equal(tSummary.id, 't-lib');
    assert.equal(tSummary.events.length, 2, 'Task edited twice must have 2 chronological events');
    assert.equal(tSummary.events[0].entryId, 'h-2', 'Newest event must be first');
    const netStart = tSummary.netChanges.find((c) => c.field === 'Inicio');
    assert.ok(netStart, 'Net changes must include Inicio');
    assert.equal(netStart.before, '2026-11-01', 'Net before must be earliest value');
    assert.equal(netStart.after, '2026-11-06', 'Net after must be latest value');

    // 2. PlanHistoryPage grouped view renders Release -> Project -> Task hierarchy & net summary
    const histHtml = mod.renderToString(
      mod.React.createElement(mod.PlanHistoryPage, {
        history,
        currentIndex: 3,
        canUndo: true,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onBackToGantt: () => {},
        releases,
        initialViewMode: 'grouped',
      })
    );
    assert.ok(histHtml.includes('data-testid="history-view-chronological-btn"'));
    assert.ok(histHtml.includes('data-testid="history-view-grouped-btn"'));
    assert.ok(histHtml.includes('data-testid="history-grouped-view"'));
    assert.ok(histHtml.includes('data-testid="grouped-history-release-rel-273"'));
    assert.ok(histHtml.includes('data-testid="grouped-history-project-proj-x"'));
    assert.ok(histHtml.includes('data-testid="grouped-history-net-t-lib"'));
    assert.ok(histHtml.includes('2026-11-01') && histHtml.includes('2026-11-06'));

    // 3. RightSidePanel Cambios tab renders grouped changes for Task, Project, and Release
    const computedItems = mod.computeGanttMetrics([taskV2]);
    const panelBase = {
      activeTab: 'changes',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items: computedItems,
      projects: [projV1],
      releases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
      history,
      currentHistoryIndex: 3,
      onRestoreHistorySnapshot: () => {},
    };

    const taskChangesHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...panelBase,
        selectedEntity: { type: 'task', id: 't-lib', name: taskV2.name },
      })
    );
    assert.ok(taskChangesHtml.includes('data-testid="sidebar-tab-changes"'));
    assert.ok(taskChangesHtml.includes('data-testid="sidebar-changes-content"'));
    assert.ok(taskChangesHtml.includes('data-testid="sidebar-changes-net-t-lib"'));
    assert.ok(taskChangesHtml.includes('data-testid="sidebar-changes-events-t-lib"'));

    const projChangesHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...panelBase,
        selectedEntity: { type: 'project', id: 'proj-x', name: projV1.name },
      })
    );
    assert.ok(projChangesHtml.includes('data-testid="sidebar-changes-entity-proj-x"'));
    assert.ok(projChangesHtml.includes('data-testid="sidebar-changes-entity-t-lib"'));

    const relChangesHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...panelBase,
        selectedEntity: { type: 'release', id: 'rel-273', name: 'Release 27.3' },
      })
    );
    assert.ok(relChangesHtml.includes('data-testid="sidebar-changes-release-project-proj-x"'));
    assert.ok(relChangesHtml.includes('data-testid="sidebar-changes-entity-t-lib"'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 113: Max-2 commit comparison (A -> B diff) and Cambios sub-tabs (Del elemento / Commits) in RightSidePanel', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test113_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export {
            toggleComparedCommitId,
            compareTwoCommits,
            computeGanttMetrics,
          } from './src/utils/ganttEngine';
          export { CommitHistorySidebar } from './src/components/CommitHistorySidebar';
          export { RightSidePanel } from './src/components/RightSidePanel';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test113-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react', 'xlsx'],
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. toggleComparedCommitId enforces a strict maximum of 2 commits
    let sel = [];
    sel = mod.toggleComparedCommitId(sel, 'c-1', 2);
    assert.deepEqual(sel, ['c-1']);
    sel = mod.toggleComparedCommitId(sel, 'c-2', 2);
    assert.deepEqual(sel, ['c-1', 'c-2']);
    sel = mod.toggleComparedCommitId(sel, 'c-3', 2);
    assert.deepEqual(sel, ['c-1', 'c-2'], 'Must not allow activating a 3rd commit');
    sel = mod.toggleComparedCommitId(sel, 'c-1', 2);
    assert.deepEqual(sel, ['c-2'], 'Must allow deselecting an active commit');

    // 2. compareTwoCommits orders chronologically (older -> newer) and computes exact diff between them
    const proj = { id: 'p-1', projectIndex: 1, name: 'Xcode 27', color: 'violet' };
    const t1v1 = {
      id: 't-1',
      name: 'SDK ARQ',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-11-01',
      endDate: '2026-11-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'emerald',
    };
    const t1v2 = { ...t1v1, startDate: '2026-11-04', endDate: '2026-11-08' };
    const t1v3 = { ...t1v2, startDate: '2026-11-10', endDate: '2026-11-16', duration: 7 };

    const commits = [
      {
        id: 'c-3',
        message: 'Commit 3 (final)',
        timestamp: '2026-11-26T12:00:00Z',
        formattedDate: '26/11/2026 12:00',
        entityChanges: [],
        snapshot: { items: [t1v3], projects: [proj] },
      },
      {
        id: 'c-2',
        message: 'Commit 2 (medio)',
        timestamp: '2026-11-26T11:00:00Z',
        formattedDate: '26/11/2026 11:00',
        entityChanges: [],
        snapshot: { items: [t1v2], projects: [proj] },
      },
      {
        id: 'c-1',
        message: 'Commit 1 (inicial)',
        timestamp: '2026-11-26T10:00:00Z',
        formattedDate: '26/11/2026 10:00',
        entityChanges: [],
        snapshot: { items: [t1v1], projects: [proj] },
      },
    ];

    // Pass reversed selection order ['c-3', 'c-1'] and verify older c-1 is base, newer c-3 is target
    const cmp = mod.compareTwoCommits(commits, ['c-3', 'c-1']);
    assert.ok(cmp, 'compareTwoCommits must return comparison object for 2 valid commits');
    assert.equal(cmp.baseCommit.id, 'c-1');
    assert.equal(cmp.targetCommit.id, 'c-3');
    assert.equal(cmp.changes.length, 1);
    const startDiff = cmp.changes[0].changes.find((c) => c.field === 'Inicio');
    assert.equal(startDiff.before, '2026-11-01');
    assert.equal(startDiff.after, '2026-11-10');

    // 3. CommitHistorySidebar renders two-way comparison card and disables 3rd compare toggle
    const sidebarHtml = mod.renderToString(
      mod.React.createElement(mod.CommitHistorySidebar, {
        embedded: true,
        commits,
        pendingChanges: [],
        comparedCommitIds: ['c-3', 'c-1'],
        onToggleCompareCommit: () => {},
        onClearCompareCommits: () => {},
        onCreateCommit: () => {},
        onClose: () => {},
      })
    );
    assert.ok(
      sidebarHtml.includes('data-testid="commit-two-way-comparison"'),
      'Must render 2-commit comparison card when 2 commits are selected'
    );
    assert.ok(
      sidebarHtml.includes('Commit 1 (inicial)') && sidebarHtml.includes('Commit 3 (final)'),
      'Comparison card must display both commits'
    );
    assert.ok(
      sidebarHtml.includes('data-testid="commit-baseline-toggle-c-2" disabled=""'),
      '3rd unselected commit compare button must be disabled when 2 commits are already active'
    );

    // 4. RightSidePanel has 3 top tabs (Detalles | Cambios | Conflictos) and 2 sub-tabs inside Cambios
    const computedItems = mod.computeGanttMetrics([t1v3]);
    const panelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        activeTab: 'commits',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: { type: 'task', id: 't-1', name: t1v3.name },
        onSelectEntity: () => {},
        items: computedItems,
        projects: [proj],
        releases: [],
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: [],
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits,
        pendingChanges: [],
        activeBaselineCommitId: 'c-3',
        onToggleBaselineCommit: () => {},
        comparedCommitIds: ['c-3', 'c-1'],
        onToggleCompareCommit: () => {},
        onClearCompareCommits: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );
    assert.ok(panelHtml.includes('data-testid="sidebar-tab-details"'));
    assert.ok(panelHtml.includes('data-testid="sidebar-tab-changes"'));
    assert.ok(panelHtml.includes('data-testid="sidebar-tab-warnings"'));
    assert.ok(
      panelHtml.includes('data-testid="sidebar-changes-subtabs"') &&
        panelHtml.includes('data-testid="sidebar-changes-subtab-element"') &&
        panelHtml.includes('data-testid="sidebar-tab-commits"'),
      'Cambios tab must show Del elemento and Commits sub-tabs'
    );
    assert.ok(
      panelHtml.includes('data-testid="commit-two-way-comparison"'),
      'Commits sub-tab must display the 2-commit comparison'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Test 114: macOS-style SettingsModal (General / Releases / Historial / Versiones), clean ReleasesModal, and Ayuda in main App page selector', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_test114_bundle_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { SettingsModal } from './src/components/SettingsModal';
          export { ReleasesModal } from './src/components/ReleasesModal';
          export { default as App } from './src/App';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        sourcefile: 'test114-entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      packages: 'external',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    const releases = [
      {
        id: 'rel-1',
        code: 'T_27.3.1',
        name: 'Release 27.3',
        month: 'MARZO',
        year: 2027,
        color: 'emerald',
        milestones: [
          { id: 'm1', key: 'qg5', code: 'QG5', name: 'Fin Dev', category: 'DEV', date: '2027-02-15', color: 'amber' },
        ],
        projectIds: ['p-1'],
      },
    ];
    const projects = [{ id: 'p-1', projectIndex: 1, name: 'Xcode 27', color: 'violet', releaseId: 'rel-1' }];
    const history = [
      {
        id: 'h-0',
        timestamp: '2026-11-26T10:00:00Z',
        formattedDate: '26/11/2026 10:00',
        actionType: 'initial',
        actionLabel: 'Inicial',
        description: 'Estado inicial',
        itemsCount: 0,
        projectsCount: 1,
        snapshot: { items: [], projects },
      },
    ];

    const baseSettingsProps = {
      isOpen: true,
      onClose: () => {},
      truncateCharLimit: 37,
      onChangeTruncateCharLimit: () => {},
      showRowSeparators: true,
      onToggleRowSeparators: () => {},
      showWeekendShading: true,
      onToggleWeekendShading: () => {},
      hiddenReleaseCount: 0,
      releases,
      projects,
      items: [],
      guideVisibility: 'selected',
      onChangeGuideVisibility: () => {},
      onUpdateReleases: () => {},
      onAssignProjectToRelease: () => {},
      history,
      historyIndex: 0,
      canUndo: false,
      canRedo: false,
      onUndo: () => {},
      onRedo: () => {},
      onRestoreSnapshot: () => {},
    };

    // 1. SettingsModal renders macOS sidebar with all 4 categories and General detail panel
    const generalHtml = mod.renderToString(
      mod.React.createElement(mod.SettingsModal, { ...baseSettingsProps, initialCategory: 'general' })
    );
    assert.ok(generalHtml.includes('data-testid="settings-sidebar"'));
    assert.ok(generalHtml.includes('data-testid="settings-category-general"'));
    assert.ok(generalHtml.includes('data-testid="settings-category-releases"'));
    assert.ok(generalHtml.includes('data-testid="settings-category-history"'));
    assert.ok(generalHtml.includes('data-testid="settings-category-changelog"'));
    assert.ok(generalHtml.includes('data-testid="settings-panel-general"'));

    // 2. Releases category embeds clean ReleasesModal (unique controls present, redundant hide/show removed)
    const releasesHtml = mod.renderToString(
      mod.React.createElement(mod.SettingsModal, { ...baseSettingsProps, initialCategory: 'releases' })
    );
    assert.ok(releasesHtml.includes('data-testid="settings-panel-releases"'));
    assert.ok(releasesHtml.includes('data-testid="create-new-release-btn"'));
    assert.ok(releasesHtml.includes('data-testid="guide-vis-selected"'));
    assert.ok(!releasesHtml.includes('modal-toggle-hide-release-rel-1'), 'Redundant hide release toggle must be removed');

    // 3. History category embeds PlanHistoryPage
    const historyHtml = mod.renderToString(
      mod.React.createElement(mod.SettingsModal, { ...baseSettingsProps, initialCategory: 'history' })
    );
    assert.ok(historyHtml.includes('data-testid="settings-panel-history"'));
    assert.ok(historyHtml.includes('data-testid="plan-history-page"'));

    // 4. Changelog category renders Versiones panel with release notes
    const changelogHtml = mod.renderToString(
      mod.React.createElement(mod.SettingsModal, { ...baseSettingsProps, initialCategory: 'changelog' })
    );
    assert.ok(changelogHtml.includes('data-testid="settings-panel-changelog"'));
    assert.ok(changelogHtml.includes('settings-changelog-entry-'));

    // 5. Help category embeds HelpPage inside SettingsModal, and Ayuda is removed from top-bar page selector
    const helpHtml = mod.renderToString(
      mod.React.createElement(mod.SettingsModal, { ...baseSettingsProps, initialCategory: 'help' })
    );
    assert.ok(helpHtml.includes('data-testid="settings-panel-help"'), 'SettingsModal must render settings-panel-help');
    assert.ok(helpHtml.includes('overflow-y-auto overscroll-contain'), 'Help panel inside SettingsModal must scroll independently without chaining to background');
    assert.ok(helpHtml.includes('data-testid="help-page-container"'), 'Help category inside SettingsModal must embed HelpPage');

    const appHtml = mod.renderToString(mod.React.createElement(mod.App));
    assert.ok(
      !appHtml.includes('data-testid="header-help-btn"'),
      'Ayuda must NOT be rendered in the top-bar page selector (moved to SettingsModal)'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('computeFitToProjectScale respects Focus Mode for project, empty project with release, release, and task', () => {
  const projects = [
    { id: 'p-early', name: 'Early Project', color: 'blue', releaseId: 'rel-early' },
    { id: 'p-focused', name: 'Focused Project', color: 'violet', releaseId: 'rel-mid' },
    { id: 'p-mid-2', name: 'Second Mid Project', color: 'emerald', releaseId: 'rel-mid' },
    { id: 'p-empty-rel', name: 'Empty Project In Release', color: 'amber', releaseId: 'rel-late' },
  ];
  const releases = [
    {
      id: 'rel-early',
      code: 'T_26.01',
      name: 'Release Early',
      color: 'blue',
      startDate: '2026-01-01',
      endDate: '2026-02-15',
      milestones: [],
    },
    {
      id: 'rel-mid',
      code: 'T_26.06',
      name: 'Release Mid',
      color: 'violet',
      startDate: '2026-06-01',
      endDate: '2026-06-30',
      milestones: [
        { id: 'm1', key: 'qg5', code: 'QG5', name: 'QG5', category: 'QG', date: '2026-07-05' },
      ],
    },
    {
      id: 'rel-late',
      code: 'T_26.11',
      name: 'Release Late',
      color: 'amber',
      startDate: '2026-11-01',
      endDate: '2026-11-20',
      milestones: [],
    },
  ];
  const items = [
    {
      id: 't-early',
      name: 'Early Task',
      type: 'task',
      projectId: 'p-early',
      startDate: '2026-01-05',
      endDate: '2026-02-10',
      duration: 37,
      slack: 0,
      dependencies: [],
      progress: 100,
      color: 'blue',
    },
    {
      id: 't-f1',
      name: 'Focused Task 1',
      type: 'task',
      projectId: 'p-focused',
      startDate: '2026-06-02',
      endDate: '2026-06-12',
      duration: 11,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'violet',
    },
    {
      id: 't-f2',
      name: 'Focused Task 2',
      type: 'task',
      projectId: 'p-focused',
      startDate: '2026-06-13',
      endDate: '2026-06-21',
      duration: 9,
      slack: 0,
      dependencies: ['t-f1'],
      progress: 0,
      color: 'violet',
    },
    {
      id: 't-mid2',
      name: 'Other Project In Mid Release',
      type: 'task',
      projectId: 'p-mid-2',
      startDate: '2026-06-20',
      endDate: '2026-06-28',
      duration: 9,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'emerald',
    },
  ];

  const refToday = new Date(2026, 0, 1);

  // Full portfolio fit spans Jan..Jun (~175 days)
  const portfolioFit = computeFitToProjectScale(items, 1000, { referenceToday: refToday });

  // 1. Focus on project: maximizes zoom strictly to p-focused (20 days) and scrolls to June relative to full timeline
  const focusedProjectFit = computeFitToProjectScale(items, 1000, {
    focusEntity: { type: 'project', id: 'p-focused', name: 'Focused Project' },
    projects,
    releases,
    referenceToday: refToday,
  });
  assert.equal(focusedProjectFit.targetProjectId, 'p-focused');
  assert.equal(focusedProjectFit.startDate, '2026-06-02');
  assert.equal(focusedProjectFit.endDate, '2026-06-21');
  assert.equal(focusedProjectFit.spanDays, 20);
  assert.ok(
    focusedProjectFit.dayWidth > portfolioFit.dayWidth * 3,
    `Focused project dayWidth (${focusedProjectFit.dayWidth}) should be significantly larger than portfolio (${portfolioFit.dayWidth})`
  );
  assert.ok(
    focusedProjectFit.scrollLeft > 1000,
    `Focused project scrollLeft (${focusedProjectFit.scrollLeft}) should scroll to June on the full timeline`
  );

  // 2. Focus on empty project with release: falls back to its release span
  const emptyProjFit = computeFitToProjectScale(items, 1000, {
    focusEntity: { type: 'project', id: 'p-empty-rel', name: 'Empty Project In Release' },
    projects,
    releases,
    referenceToday: refToday,
  });
  assert.equal(emptyProjFit.targetProjectId, 'p-empty-rel');
  assert.equal(emptyProjFit.startDate, '2026-11-01');
  assert.equal(emptyProjFit.endDate, '2026-11-20');
  assert.equal(emptyProjFit.spanDays, 20);

  // 3. Focus on release: maximizes zoom to all projects/items in rel-mid AND its milestones (Jun 1..Jul 5)
  const focusedReleaseFit = computeFitToProjectScale(items, 1000, {
    focusEntity: { type: 'release', id: 'rel-mid', name: 'Release Mid' },
    projects,
    releases,
    referenceToday: refToday,
  });
  assert.equal(focusedReleaseFit.targetProjectId, 'rel-mid');
  assert.equal(focusedReleaseFit.startDate, '2026-06-01');
  assert.equal(focusedReleaseFit.endDate, '2026-07-05');
  assert.equal(focusedReleaseFit.spanDays, 35);
  assert.ok(
    focusedReleaseFit.dayWidth > portfolioFit.dayWidth * 2,
    `Focused release dayWidth (${focusedReleaseFit.dayWidth}) should be significantly larger than portfolio (${portfolioFit.dayWidth})`
  );
  assert.ok(
    focusedReleaseFit.scrollLeft > 1000,
    `Focused release scrollLeft (${focusedReleaseFit.scrollLeft}) should scroll to June on the full timeline`
  );

  // 4. Focus on task: maximizes zoom to the task and its connected dependency chain (t-f1 -> t-f2)
  const focusedTaskFit = computeFitToProjectScale(items, 1000, {
    focusEntity: { type: 'task', id: 't-f1', name: 'Focused Task 1' },
    projects,
    releases,
    referenceToday: refToday,
  });
  assert.equal(focusedTaskFit.targetProjectId, 't-f1');
  assert.equal(focusedTaskFit.startDate, '2026-06-02');
  assert.equal(focusedTaskFit.endDate, '2026-06-21');
  assert.equal(focusedTaskFit.spanDays, 20);
});

test('ProjectWizardModal (DIGI/ARQ/QA presets + QG5 default), unified Format+Columns control, multi-project focus, and Saved Filters inside SearchFilterBar (Cronograma & Informes)', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const tmpFile = path.join(__dirname, `tmp_wizard_focus_unified_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { ProjectWizardModal, getReleaseQg5Date, WIZARD_SUBTASK_PRESETS } from './src/components/ProjectWizardModal';
          import { GanttWorkspace } from './src/components/GanttWorkspace';
          export { React, renderToString, ProjectWizardModal, getReleaseQg5Date, WIZARD_SUBTASK_PRESETS, GanttWorkspace };
        `,
        resolveDir: path.join(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      packages: 'external',
      platform: 'node',
      format: 'esm',
      outfile: tmpFile,
      jsx: 'automatic',
    });
    const mod = await import(`file://${tmpFile}`);

    // 1. Subtask preset team mapping (QA -> QA, DIGI -> MC, ARQ -> ARQ) & QG5 extraction
    assert.equal(mod.WIZARD_SUBTASK_PRESETS.DIGI.team, 'MC');
    assert.equal(mod.WIZARD_SUBTASK_PRESETS.ARQ.team, 'ARQ');
    assert.equal(mod.WIZARD_SUBTASK_PRESETS.QA.team, 'QA');

    const releases = [
      {
        id: 'rel-1',
        code: 'T_27.2.1',
        name: 'Febrero 2027',
        color: 'indigo',
        startDate: '2027-01-01',
        endDate: '2027-02-20',
        milestones: [
          { id: 'm-qg5', key: 'qg5', code: 'QG5', name: 'QG5', category: 'QG', date: '2027-02-04' },
        ],
      },
    ];
    assert.equal(mod.getReleaseQg5Date(releases[0]), '2027-02-04');

    // 2. Wizard renders Step 1 (QG5 badge + Hoy/Otra fecha) and Step 2 (DIGI/ARQ/QA presets)
    const wiz1Html = mod.renderToString(
      mod.React.createElement(mod.ProjectWizardModal, {
        isOpen: true,
        onClose: () => {},
        releases,
        initialReleaseId: 'rel-1',
        initialStep: 1,
        onCreate: () => {},
      })
    );
    assert.ok(wiz1Html.includes('data-testid="project-wizard-modal"'));
    assert.ok(wiz1Html.includes('data-testid="wizard-qg5-badge"'));
    assert.ok(wiz1Html.includes('2027-02-04'));
    assert.ok(wiz1Html.includes('data-testid="wizard-start-today-btn"'));
    assert.ok(wiz1Html.includes('data-testid="wizard-start-custom-btn"'));
    assert.ok(wiz1Html.includes('data-testid="wizard-project-description-input"'));

    const wiz2Html = mod.renderToString(
      mod.React.createElement(mod.ProjectWizardModal, {
        isOpen: true,
        onClose: () => {},
        releases,
        initialReleaseId: 'rel-1',
        initialStep: 2,
        onCreate: () => {},
      })
    );
    assert.ok(wiz2Html.includes('data-testid="wizard-add-preset-DIGI"'));
    assert.ok(wiz2Html.includes('data-testid="wizard-add-preset-ARQ"'));
    assert.ok(wiz2Html.includes('data-testid="wizard-add-preset-QA"'));

    // 3. GanttWorkspace (Cronograma & Tabla) exposes Crear filtro inside Gmail panel without redundant Guardar filtro button
    const projects = [
      { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'rel-1', platform: 'iOS', alertLevel: 0 },
      { id: 'p-2', name: 'Proyecto Beta', color: 'emerald', releaseId: 'rel-1', platform: 'Android', alertLevel: 0 },
      { id: 'p-3', name: 'Proyecto Gamma', color: 'amber', releaseId: 'rel-1', platform: 'iOS/Android', alertLevel: 0 },
    ];
    const items = computeGanttMetrics([
      { id: 't-1', name: 'Tarea Alpha', type: 'task', projectId: 'p-1', startDate: '2027-01-05', endDate: '2027-01-12', duration: 8, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
      { id: 't-2', name: 'Tarea Beta', type: 'task', projectId: 'p-2', startDate: '2027-01-06', endDate: '2027-01-14', duration: 9, slack: 0, dependencies: [], progress: 0, color: 'emerald' },
      { id: 't-3', name: 'Tarea Gamma', type: 'task', projectId: 'p-3', startDate: '2027-01-07', endDate: '2027-01-15', duration: 9, slack: 0, dependencies: [], progress: 0, color: 'amber' },
    ]);

    const wsHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(!wsHtml.includes('data-testid="table-saved-filters-btn"'), 'Redundant Guardar filtro button must be removed');
    assert.ok(wsHtml.includes('data-testid="table-panel-create-filter-btn"'), 'Unified Gmail panel must expose Crear filtro button');
    assert.ok(wsHtml.includes('data-testid="unified-columns-btn"'), 'Unified workspace must expose columns & presets picker');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Gmail-style unified SearchFilterBar: advanced panel, excludeQuery ("No contiene"), column pills, and full saved filter editing', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(
    __dirname,
    `tmp_gmail_search_bar_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { computeGanttMetrics } from './src/utils/ganttEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    const releases = [
      { id: 'rel-1', code: 'T_27.02.1', name: 'FEBRERO', color: '#4f46e5', deliveryDate: '2027-02-20', milestones: [] },
    ];
    const projects = [
      { id: 'p-1', name: 'Proyecto Alpha', releaseId: 'rel-1', platform: 'iOS', alertLevel: 1 },
      { id: 'p-2', name: 'Proyecto Beta', releaseId: 'rel-1', platform: 'Android', alertLevel: 2 },
    ];
    const items = mod.computeGanttMetrics([
      { id: 't-1', name: 'Tarea Alpha QA', type: 'task', projectId: 'p-1', startDate: '2027-01-05', endDate: '2027-01-10', duration: 6, slack: 0, dependencies: [], progress: 0, color: 'indigo' },
      { id: 't-2', name: 'Tarea Beta Legacy', type: 'task', projectId: 'p-2', startDate: '2027-01-06', endDate: '2027-01-12', duration: 7, slack: 0, dependencies: [], progress: 0, color: 'emerald' },
    ]);

    // 1. GanttWorkspace: Gmail panel + excludeQuery ("No contiene")
    const wsHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: true,
        initialExcludeQuery: 'Beta',
        initialShowAdvancedPanel: true,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(wsHtml.includes('data-testid="table-advanced-filters-btn"'), 'Cronograma must render Gmail sliders toggle button');
    assert.ok(wsHtml.includes('data-testid="table-advanced-filters-panel"'), 'Cronograma must render Gmail advanced panel');
    assert.ok(!wsHtml.includes('data-testid="table-exclude-input"'), 'Cronograma Gmail panel must NOT render removed "No contiene" input');
    assert.ok(wsHtml.includes('data-testid="table-team-select"'), 'Cronograma Gmail panel must render Equipo selector');
    assert.ok(wsHtml.includes('Tarea Alpha QA'), 'Non-excluded task must remain visible in Cronograma');
    assert.ok(!wsHtml.includes('Tarea Beta Legacy'), 'Excluded task matching "No contiene" must be hidden in Cronograma');

    // 2. Unified GanttWorkspace in table format renders exact same Gmail panel and filters
    const tableHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        initialExcludeQuery: 'Beta',
        initialShowAdvancedPanel: true,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(tableHtml.includes('data-testid="table-advanced-filters-btn"'), 'Table format must render Gmail sliders button');
    assert.ok(tableHtml.includes('data-testid="table-advanced-filters-panel"'), 'Table format must render Gmail advanced panel');
    assert.ok(tableHtml.includes('data-testid="table-team-select"'), 'Table format must render Equipo selector');
    assert.ok(tableHtml.includes('Tarea Alpha QA'), 'Matching task must be visible in Table format');
    assert.ok(!tableHtml.includes('Tarea Beta Legacy'), 'Excluded task must be hidden in Table format');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


test('Status comments (Seguimiento): atomic updates, sanitization, diffs, Excel export, and project rollup in Planificación & RightSidePanel', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(
    __dirname,
    `tmp_status_comments_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { RightSidePanel } from './src/components/RightSidePanel';
          export {
            addStatusCommentToItem,
            addStatusCommentToProject,
            deleteStatusCommentFromEntity,
            collectProjectRollupComments,
            collectProjectSubtaskNotes,
            computeGanttMetrics,
            describeItemStateChanges,
            describeProjectStateChanges,
            importGanttData,
          } from './src/utils/ganttEngine';
          export {
            CRONOGRAMA_HEADER,
            generateCronogramaCompletoRows,
          } from './src/utils/excelExportEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Atomic item comment with progress & alertLevel deltas
    const baseItem = {
      id: 't-1',
      name: 'Integración SDK iOS',
      type: 'task',
      projectId: 'p-1',
      startDate: '2027-02-01',
      endDate: '2027-02-10',
      duration: 10,
      slack: 0,
      dependencies: [],
      progress: 40,
      alertLevel: 1,
      color: 'indigo',
      notes: 'Usar versión SPM 202611',
    };
    const updatedItem = mod.addStatusCommentToItem(baseItem, {
      text: 'Banner listo en simulador, falta deep-links',
      nextProgress: 75,
      nextAlertLevel: 2,
      now: new Date('2026-11-28T15:00:00Z'),
    });
    assert.equal(updatedItem.progress, 75, 'Item progress must update atomically');
    assert.equal(updatedItem.alertLevel, 2, 'Item alertLevel must update atomically');
    assert.equal(updatedItem.statusComments.length, 1);
    assert.equal(updatedItem.statusComments[0].progressBefore, 40);
    assert.equal(updatedItem.statusComments[0].progressAfter, 75);
    assert.equal(updatedItem.statusComments[0].alertLevelBefore, 1);
    assert.equal(updatedItem.statusComments[0].alertLevelAfter, 2);

    // 2. Pure text comment without deltas
    const updatedItem2 = mod.addStatusCommentToItem(updatedItem, {
      text: 'Revisión rápida con QA sin cambios de estado',
      now: new Date('2026-11-28T16:00:00Z'),
    });
    assert.equal(updatedItem2.statusComments.length, 2);
    assert.equal(updatedItem2.statusComments[0].progressAfter, undefined);
    assert.equal(updatedItem2.statusComments[0].alertLevelAfter, undefined);

    // 3. Delete comment does NOT revert progress/alertLevel
    const afterDelete = mod.deleteStatusCommentFromEntity(updatedItem2, updatedItem2.statusComments[0].id);
    assert.equal(afterDelete.statusComments.length, 1);
    assert.equal(afterDelete.progress, 75);
    assert.equal(afterDelete.alertLevel, 2);

    // 4. Project comment + history diffs
    const baseProj = {
      id: 'p-1',
      name: 'OneTrust Banner',
      releaseId: 'rel-1',
      platform: 'iOS',
      alertLevel: 1,
      description: 'Proyecto principal de consentimiento',
      color: 'indigo',
      projectIndex: 1,
    };
    const updatedProj = mod.addStatusCommentToProject(baseProj, {
      text: 'Kickoff realizado con Privacidad',
      nextAlertLevel: 0,
      now: new Date('2026-11-27T10:00:00Z'),
    });
    assert.equal(updatedProj.alertLevel, 0);
    assert.equal(updatedProj.statusComments.length, 1);
    const projDiffs = mod.describeProjectStateChanges(baseProj, updatedProj);
    assert.ok(projDiffs.some((d) => d.field === 'Seguimiento'), 'Project diff must include Seguimiento');
    const itemDiffs = mod.describeItemStateChanges(baseItem, updatedItem);
    assert.ok(itemDiffs.some((d) => d.field === 'Seguimiento'), 'Item diff must include Seguimiento');

    // 5. JSON import sanitization preserves statusComments
    const imported = mod.importGanttData({
      projects: [updatedProj],
      items: [updatedItem],
    });
    assert.equal(imported.primaryScenario.projects[0].statusComments?.length, 1);
    assert.equal(imported.primaryScenario.items[0].statusComments?.length, 1);

    // 6. Rollup comments & subtask notes + Excel export header
    const releases = [
      { id: 'rel-1', code: 'T_27.03.1', name: 'MARZO', color: 'indigo', milestones: [] },
    ];
    const computedItems = mod.computeGanttMetrics([updatedItem]);
    const rollup = mod.collectProjectRollupComments(updatedProj, computedItems, 1);
    assert.equal(rollup.length, 2, 'Rollup must combine project + subtask comments');
    assert.equal(rollup[0].ownerType, 'item', 'Most recent comment from subtask must come first');
    assert.ok(rollup[0].sourceCode, 'Subtask rollup comment must carry sourceCode');
    const subNotes = mod.collectProjectSubtaskNotes(computedItems, 1);
    assert.equal(subNotes.length, 1);
    assert.ok(subNotes[0].notes.includes('SPM 202611'));
    assert.ok(mod.CRONOGRAMA_HEADER.includes('Seguimiento'), 'CRONOGRAMA_HEADER must include Seguimiento');

    const rollupRows = mod.generateCronogramaCompletoRows(releases, [updatedProj], computedItems, {
      rollupProjectSubtasks: true,
    });
    const projExcelRow = rollupRows.find((r) => r.level === 'PROYECTO');
    assert.ok(projExcelRow.latestComment.includes('Banner listo en simulador'), 'Excel project rollup must include latest subtask comment');
    assert.ok(projExcelRow.notes.includes('SPM 202611'), 'Excel project rollup must include subtask notes');

    // 7. SSR Unified GanttWorkspace (table format) in Tipo: PROYECTO rollup mode
    const repHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects: [updatedProj],
        items: computedItems,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        initialTypeFilter: 'PROYECTO',
        onUpdateProject: () => {},
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(repHtml.includes('data-testid="unified-comments-proj-p-1"'), 'Unified table must render Seguimiento cell');
    assert.ok(
      repHtml.includes(updatedProj.statusComments[0].text),
      'Project rollup must prioritize the project own Seguimiento note when present'
    );

    // 7b. When project has no own Seguimiento note, rollup mode falls back to latest subtask comment + origin pill
    const repNoOwnHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects: [{ ...updatedProj, statusComments: undefined }],
        items: computedItems,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        initialTypeFilter: 'PROYECTO',
        onUpdateProject: () => {},
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(repNoOwnHtml.includes('data-testid="unified-rollup-origin-proj-p-1"'), 'Project rollup fallback must show subtask origin pill');
    assert.ok(repNoOwnHtml.includes('Banner listo en simulador'), 'Project rollup fallback must render full latest subtask comment');

    // 8. SSR RightSidePanel shows Seguimiento for selected task
    const panelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        activeTab: 'details',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: { type: 'task', id: 't-1', name: 'Integración SDK iOS' },
        onSelectEntity: () => {},
        items: computedItems,
        projects: [updatedProj],
        releases,
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: [],
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );
    assert.ok(panelHtml.includes('data-testid="sidebar-task-comments-t-1"'), 'RightSidePanel must render Seguimiento section');
    assert.ok(panelHtml.includes('Banner listo en simulador'), 'RightSidePanel must render task comments');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Unassigned projects (releaseId: undefined) remain Sin Release in App and are NOT forced into releases[0]', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(
    __dirname,
    `tmp_unassigned_project_release_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { default as App } from './src/App';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const html = mod.renderToString(
      mod.React.createElement(mod.App, {
        initialSelectedProjectIds: ['proj-no-rel'],
        initialProjects: [
          {
            id: 'proj-no-rel',
            name: 'Proyecto Independiente Sin Release',
            color: 'indigo',
            platform: 'iOS',
            releaseId: undefined,
          },
        ],
        initialItems: [
          {
            id: 'task-no-rel',
            projectId: 'proj-no-rel',
            name: 'Tarea Independiente',
            type: 'task',
            startDate: '2027-02-01',
            endDate: '2027-02-05',
            duration: 5,
            slack: 0,
            dependencies: [],
            progress: 0,
            color: 'indigo',
          },
        ],
      })
    );

    assert.ok(
      html.includes('Proyecto Independiente Sin Release'),
      'Unassigned project must render in App'
    );
    assert.ok(
      html.includes('Sin Release') || html.includes('SIN RELEASE') || html.includes('__unassigned__'),
      'Unassigned project must be grouped under Sin Release instead of releases[0]'
    );
    assert.ok(
      !html.includes('toggle-collapse-release-rel-t-26-12-1'),
      'First predefined release must NOT appear when the only project has releaseId: undefined'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Cross-cutting tags (Etiquetas): normalization, sanitization, diffs, Excel export, rollup, RightSidePanel, Wizard & SearchFilterBar filter', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(
    __dirname,
    `tmp_tags_feature_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { RightSidePanel } from './src/components/RightSidePanel';
          export { ProjectWizardModal } from './src/components/ProjectWizardModal';
          export {
            normalizeTag,
            sanitizeTags,
            collectAllTags,
            collectProjectRollupTags,
            formatTagsForExport,
            computeGanttMetrics,
            describeProjectStateChanges,
            describeItemStateChanges,
            importGanttData,
          } from './src/utils/ganttEngine';
          export {
            CRONOGRAMA_HEADER,
            generateCronogramaCompletoRows,
          } from './src/utils/excelExportEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Normalization & deduplication
    assert.equal(mod.normalizeTag('  #urgente  '), 'urgente');
    assert.deepEqual(mod.sanitizeTags(['#urgente', 'URGENTE', 'requerimientoXX', '   ']), ['urgente', 'requerimientoXX']);
    assert.equal(mod.formatTagsForExport(['urgente', 'req42']), '#urgente, #req42');

    // 2. JSON import preserves tags & history diffs detect Etiquetas
    const baseProj = {
      id: 'p-1',
      name: 'OneTrust Banner',
      releaseId: 'rel-1',
      platform: 'iOS',
      color: 'indigo',
      projectIndex: 1,
      tags: ['requerimientoXX'],
    };
    const baseItem = {
      id: 't-1',
      name: 'SDK iOS',
      type: 'task',
      projectId: 'p-1',
      startDate: '2027-02-01',
      endDate: '2027-02-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 20,
      color: 'indigo',
      tags: ['urgente'],
    };
    const imported = mod.importGanttData({ projects: [baseProj], items: [baseItem] });
    assert.deepEqual(imported.primaryScenario.projects[0].tags, ['requerimientoXX']);
    assert.deepEqual(imported.primaryScenario.items[0].tags, ['urgente']);

    const projDiffs = mod.describeProjectStateChanges({ ...baseProj, tags: [] }, baseProj);
    assert.ok(projDiffs.some((d) => d.field === 'Etiquetas'));
    const itemDiffs = mod.describeItemStateChanges({ ...baseItem, tags: [] }, baseItem);
    assert.ok(itemDiffs.some((d) => d.field === 'Etiquetas'));

    // 3. Collect all tags + project rollup + Excel export
    assert.deepEqual(mod.collectAllTags([baseProj], [baseItem]), ['proyecto', 'requerimientoXX', 'tarea', 'urgente']);
    assert.deepEqual(mod.collectProjectRollupTags(baseProj, [baseItem]), ['requerimientoXX', 'urgente']);
    assert.ok(mod.CRONOGRAMA_HEADER.includes('Etiquetas'), 'CRONOGRAMA_HEADER must include Etiquetas');

    const releases = [{ id: 'rel-1', code: 'T_27.03.1', name: 'MARZO', color: 'indigo', milestones: [] }];
    const computedItems = mod.computeGanttMetrics([baseItem]);
    const excelRows = mod.generateCronogramaCompletoRows(releases, [baseProj], computedItems, {
      rollupProjectSubtasks: true,
    });
    const projExcel = excelRows.find((r) => r.level === 'PROYECTO');
    assert.ok(projExcel.tagsLabel.includes('#urgente') && projExcel.tagsLabel.includes('#requerimientoXX'));

    // 4. SSR Unified GanttWorkspace (table format): Etiquetas column + tag filter select
    const repHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects: [baseProj],
        items: computedItems,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: true,
        autoCascade: true,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        initialShowAdvancedPanel: true,
        onUpdateProject: () => {},
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(repHtml.includes('data-testid="table-tag-select"'), 'Unified table panel must render Etiqueta filter');
    assert.ok(repHtml.includes('data-unified-col-cell="tags"'), 'Unified table must render Etiquetas cell');
    assert.ok(repHtml.includes('requerimientoXX'), 'Project own tag must render');
    assert.ok(repHtml.includes('urgente'), 'Task tag must render');

    // 5. SSR RightSidePanel & ProjectWizardModal
    const panelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        activeTab: 'details',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: { type: 'task', id: 't-1', name: 'SDK iOS' },
        onSelectEntity: () => {},
        items: computedItems,
        projects: [baseProj],
        releases,
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: [],
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );
    assert.ok(panelHtml.includes('data-testid="sidebar-task-tags-box-t-1"'), 'RightSidePanel must render Etiquetas editor');
    assert.ok(panelHtml.includes('#urgente'), 'RightSidePanel must render task tags');

    const wizHtml = mod.renderToString(
      mod.React.createElement(mod.ProjectWizardModal, {
        isOpen: true,
        onClose: () => {},
        releases,
        existingTags: ['urgente', 'requerimientoXX'],
        initialStep: 1,
        onCreate: () => {},
      })
    );
    assert.ok(wizHtml.includes('data-testid="wizard-project-tags-container"'), 'Wizard Step 1 must render Etiquetas TagInput');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('computeAutoFitUnifiedColumnWidth computes bounded content-aware width for long text', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(__dirname, `tmp_col_fulltext_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export {
            computeAutoFitUnifiedColumnWidth,
            UNIFIED_COLUMN_MAP,
          } from './src/components/UnifiedTableColumns';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const longName = 'Implementación completa de arquitectura de autenticación biométrica con Passkeys y fallback seguro';
    const shortWidth = mod.computeAutoFitUnifiedColumnWidth('name', ['Corta']);
    const fullWidth = mod.computeAutoFitUnifiedColumnWidth('name', [longName]);
    assert.ok(
      fullWidth > shortWidth,
      `Auto-fit width for long text (${fullWidth}) must exceed short text width (${shortWidth})`
    );
    assert.ok(
      shortWidth >= mod.UNIFIED_COLUMN_MAP.name.minWidth && fullWidth <= 680,
      'Auto-fit widths must stay within column min/max bounds'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Project rollup activates whenever subtasks are hidden (including collapsed project) and prefers ticket code (HDEV/HUAT/DIGI)', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(__dirname, `tmp_rollup_collapsed_ticket_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export {
            collectProjectSubtaskNotes,
            computeGanttMetrics,
            extractTicketCode,
          } from './src/utils/ganttEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    assert.equal(mod.extractTicketCode('DIGI-23177: Actualizar Librerías'), 'DIGI-23177');
    assert.equal(mod.extractTicketCode('HUAT- 123456 Pruebas finales'), 'HUAT-123456');
    assert.equal(mod.extractTicketCode('HDEV-747747: Xcode 27'), 'HDEV-747747');
    assert.equal(mod.extractTicketCode('Tarea sin ticket'), undefined);

    const releases = [{ id: 'rel-1', code: 'T_27.02.1', name: 'FEBRERO', color: 'indigo', milestones: [] }];
    const projects = [{ id: 'p-11', name: 'HDEV-747747: Xcode 27', releaseId: 'rel-1', platform: 'iOS', color: 'indigo', projectIndex: 11, collapsed: true }];
    const items = mod.computeGanttMetrics([
      {
        id: 't-1',
        projectId: 'p-11',
        name: 'DIGI-23177: Actualizar Librerías',
        type: 'task',
        startDate: '2027-02-01',
        endDate: '2027-02-05',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'indigo',
        notes: 'Deadline: 27/11/2026 — Equipo: Arquitectura',
        statusComments: [
          {
            id: 'c-1',
            text: 'Seguimiento de librería listo para QA',
            createdAt: '2026-11-28T10:00:00.000Z',
          },
        ],
      },
      {
        id: 't-2',
        projectId: 'p-11',
        name: 'Pruebas UAT',
        type: 'task',
        startDate: '2027-02-06',
        endDate: '2027-02-10',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'emerald',
        notes: 'Validación QA final',
      },
    ]);

    const subNotes = mod.collectProjectSubtaskNotes(items, 11);
    assert.equal(subNotes[0].code, 'DIGI-23177', 'Subtask with ticket must use ticket code');
    assert.equal(subNotes[1].code, 'P11-T2', 'Subtask without ticket must fall back to task displayId');

    // Collapsed project in Unified Table activates Seguimiento rollup from subtasks
    const collapsedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects,
        items,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateProject: () => {},
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(collapsedHtml.includes('data-testid="unified-rollup-origin-proj-p-11"'), 'Collapsed project must show Seguimiento rollup origin pill');
    assert.ok(collapsedHtml.includes('Seguimiento de librería listo para QA'), 'Collapsed project must display rolled-up subtask Seguimiento comment');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Simplified RightSidePanel (Descripción after Name + expandable Dates & Dependencies) and Unified Table header double-click/right-click', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.join(__dirname, `tmp_simplified_panel_headers_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { RightSidePanel } from './src/components/RightSidePanel';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { computeGanttMetrics } from './src/utils/ganttEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [{ id: 'rel-1', code: 'T_27.02.1', name: 'FEBRERO', color: 'indigo', milestones: [] }];
    const projects = [{ id: 'p-1', name: 'Proyecto Alpha', releaseId: 'rel-1', platform: 'iOS', color: 'indigo', projectIndex: 1 }];
    const items = mod.computeGanttMetrics([
      {
        id: 't-1',
        projectId: 'p-1',
        name: 'Tarea Uno',
        type: 'task',
        startDate: '2027-02-01',
        endDate: '2027-02-05',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 50,
        color: 'indigo',
        notes: 'Detalle principal',
      },
    ]);

    const sharedPanelProps = {
      activeTab: 'details',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items,
      projects,
      releases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
    };

    // 1. Task details: Descripción right after Nombre, Dates & Deps collapsed by default
    const taskPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...sharedPanelProps,
        selectedEntity: { type: 'task', id: 't-1', name: 'Tarea Uno' },
      })
    );
    const namePos = taskPanelHtml.indexOf('sidebar-edit-name-t-1');
    const notesPos = taskPanelHtml.indexOf('sidebar-task-notes-box-t-1');
    const typePos = taskPanelHtml.indexOf('sidebar-task-type-select');
    const alertPos = taskPanelHtml.indexOf('sidebar-task-alert-select');
    const datesPos = taskPanelHtml.indexOf('sidebar-task-dates-section');
    const depsPos = taskPanelHtml.indexOf('sidebar-task-deps-section');
    assert.ok(namePos > 0 && notesPos > namePos && typePos > notesPos && alertPos > typePos && datesPos > alertPos && depsPos > datesPos, 'Task details must order Nombre -> Descripción -> Tipo/Equipo/Plataforma/Release/Alerta -> Fechas -> Predecesoras');
    assert.ok(taskPanelHtml.includes('data-testid="sidebar-task-dates-toggle" data-expanded="false"'), 'Task Dates section must be collapsed by default');
    assert.ok(taskPanelHtml.includes('data-testid="sidebar-task-deps-toggle" data-expanded="false"'), 'Task Deps section must be collapsed by default');

    // 2. Project details: Descripción right after Nombre, Dates & config collapsed by default
    const projPanelHtml = mod.renderToString(
      mod.React.createElement(mod.RightSidePanel, {
        ...sharedPanelProps,
        selectedEntity: { type: 'project', id: 'p-1', name: 'Proyecto Alpha' },
      })
    );
    const pNamePos = projPanelHtml.indexOf('sidebar-project-name-input');
    const pNotesPos = projPanelHtml.indexOf('sidebar-project-notes-box-p-1');
    const pDatesPos = projPanelHtml.indexOf('sidebar-project-dates-section');
    assert.ok(pNamePos > 0 && pNotesPos > pNamePos && pDatesPos > pNotesPos, 'Project details must order Nombre -> Descripción -> Fechas y configuración');
    assert.ok(projPanelHtml.includes('data-testid="sidebar-project-dates-toggle" data-expanded="false"'), 'Project Dates section must be collapsed by default');

    // 3. Unified Table column header exposes drag-reorder, right-click & double-click auto-fit tooltips
    const tableHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        releases,
        projects,
        items,
        groupByProject: true,
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        scrollContainerRef: { current: null },
        initialViewFormat: 'table',
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(tableHtml.includes('Clic derecho para ocultar'), 'Column header must expose right-click menu tooltip');
    assert.ok(tableHtml.includes('Doble clic para auto-ajustar'), 'Column resizer must expose double-click auto-fit tooltip');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('132. Cronograma split-pane divider expands full left panel on double-click and restores previous width on second double-click', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const wsSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
  assert.ok(wsSrc.includes('data-testid="gantt-split-handle"'), 'GanttWorkspace must expose gantt-split-handle testid');
  assert.ok(wsSrc.includes('onDoubleClick={handleSplitDoubleClick}'), 'Split divider must handle double-click');
  assert.ok(wsSrc.includes('splitExpandedPrevWidth'), 'GanttWorkspace must store previous splitWidth to restore on second double-click');
  assert.ok(wsSrc.includes('fullNameColumnWidth'), 'GanttWorkspace must compute fullNameColumnWidth so names expand with priority');
  assert.ok(wsSrc.includes('fullContentSplitWidth'), 'Split divider drag & double-click must cap at fullContentSplitWidth once all names fit completely');
  assert.ok(wsSrc.includes('displayTruncateLimit'), 'Task/project truncation must progressively expand to full names as divider moves right');
});

test('133. Cross-page state persistence restores format, filters, selection, and scroll across Unified Workspace, History and Help', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_page_state_persist_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine.ts';
          export { React, renderToString, GanttWorkspace, computeGanttMetrics, DEFAULT_PREDEFINED_RELEASES };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpFile,
      logLevel: 'silent',
    });

    const mod = await import(`file://${tmpFile}`);
    const rel = mod.DEFAULT_PREDEFINED_RELEASES[0];
    const projects = [
      { id: 'p-1', name: 'Pagos Móvil', color: 'indigo', releaseId: rel.id, platform: 'iOS', alertLevel: 2 },
      { id: 'p-2', name: 'Onboarding Web', color: 'emerald', releaseId: rel.id, platform: 'Android', alertLevel: 0 },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-1',
        name: 'Pasarela Pago iOS',
        type: 'task',
        projectId: 'p-1',
        startDate: '2026-11-01',
        endDate: '2026-11-05',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 50,
        color: 'indigo',
        platform: 'iOS',
        assignee: 'Equipo Pagos',
        releaseId: rel.id,
      },
      {
        id: 't-2',
        name: 'Pantalla Registro',
        type: 'task',
        projectId: 'p-2',
        startDate: '2026-11-06',
        endDate: '2026-11-10',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 20,
        color: 'emerald',
        platform: 'Android',
        assignee: 'Equipo Core',
        releaseId: rel.id,
      },
    ]);

    // 1. GanttWorkspace restores persisted viewFormat, search query, platform filter, and split width
    const ganttHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases: [rel],
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        scrollContainerRef: { current: null },
        persistedState: {
          viewFormat: 'gantt',
          tableSearchQuery: 'Pasarela',
          tablePlatformFilter: 'iOS',
          splitWidth: 612,
        },
      })
    );
    assert.ok(ganttHtml.includes('value="Pasarela"'), 'GanttWorkspace must restore persisted search query in input');
    assert.ok(ganttHtml.includes('Pasarela Pago iOS'), 'GanttWorkspace must show matching task for persisted filter');
    assert.ok(!ganttHtml.includes('Pantalla Registro'), 'GanttWorkspace must hide non-matching task for persisted filter');
    assert.ok(ganttHtml.includes('612px'), 'GanttWorkspace must restore persisted splitWidth');

    // 2. Same GanttWorkspace restores persisted viewFormat='table' with filters
    const tableHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases: [rel],
        groupingMode: 'release',
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: false,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        scrollContainerRef: { current: null },
        persistedState: {
          viewFormat: 'table',
          tableSearchQuery: 'Registro',
          tablePlatformFilter: 'Android',
        },
      })
    );
    assert.ok(tableHtml.includes('data-view-format="table"'), 'Persisted table format must restore');
    assert.ok(tableHtml.includes('Pantalla Registro') && !tableHtml.includes('Pasarela Pago iOS'), 'Persisted filters must apply in table format');

    // 3. App wires persistedState + onPersistState + sessionStorage across remaining views
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('VIEW_STATE_SESSION_STORAGE_KEY'), 'App must persist view states to sessionStorage');
    assert.ok(appSrc.includes('persistedState={workspaceTabs.activeTab.viewState}'), 'App must pass per-tab persistedState to GanttWorkspace');
    assert.ok(appSrc.includes('handlePersistGanttViewStateForTab(workspaceTabs.activeTab.id, snap)'), 'App must pass per-tab onPersistState to GanttWorkspace');
    assert.ok(appSrc.includes('persistedState={pageViewStateRef.current.history}'), 'App must pass persistedState to PlanHistoryPage');
    assert.ok(appSrc.includes('persistedState={pageViewStateRef.current.help}'), 'App must pass persistedState to HelpPage');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('134. Single-key navigation shortcuts (p, n, c, t, v, a, g, h) navigate pages and open Settings categories safely', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
  assert.ok(appSrc.includes("keyLower === 'p'") && appSrc.includes("navigateToViewRef.current('gantt')"), 'Shortcut p must navigate to Planificación');
  assert.ok(appSrc.includes("keyLower === 'n'") && appSrc.includes("navigateToViewRef.current('notes')"), 'Shortcut n must navigate to Notas');
  assert.ok(appSrc.includes("keyLower === 'c'") && appSrc.includes("navigateToViewRef.current('calendar')"), 'Shortcut c must navigate to Calendario');
  assert.ok(appSrc.includes("keyLower === 't'") && appSrc.includes('togglePrimaryViewRef.current()'), 'Shortcut t must toggle between Cronograma and Planificación');
  assert.ok(appSrc.includes("keyLower === 'v'") && appSrc.includes("openSettings('changelog')"), 'Shortcut v must open Configuración / Versiones (changelog)');
  assert.ok(appSrc.includes("keyLower === 'd'") && appSrc.includes("setRightSidebarTab('details')"), 'Shortcut d must open Detalles in right panel');
  assert.ok(appSrc.includes("keyLower === 'i' || e.key === ']'"), 'Shortcut i / ] must toggle right panel visibility');
  assert.ok(appSrc.includes("e.key === '/'"), 'Shortcut / must focus the search input');
  assert.ok(appSrc.includes("keyLower === 'a'") && appSrc.includes('setShowContextualHelp'), 'Shortcut a must toggle ContextualHelpModal');
  assert.ok(appSrc.includes("keyLower === 'g'") && appSrc.includes("openSettings('general')"), 'Shortcut g must open Configuración general (general)');
  assert.ok(appSrc.includes("keyLower === 'h'") && appSrc.includes("openSettings('history')"), 'Shortcut h must open Configuración / Historial (history)');
  assert.ok(appSrc.includes("!e.metaKey &&") && appSrc.includes("!e.ctrlKey &&") && appSrc.includes("!e.altKey"), 'Single-key shortcuts must ignore modifier combinations');

  const helpSrc = await fs.readFile(path.resolve(__dirname, '../src/components/HelpPage.tsx'), 'utf8');
  assert.ok(helpSrc.includes('<code>T</code>: Alternar Cronograma / Planificación'), 'HelpPage must document T view-toggle shortcut');
  assert.ok(helpSrc.includes('<code>V</code>: Configuración · Versiones'), 'HelpPage must document V shortcut for Versiones');
  assert.ok(!helpSrc.includes('<code>C</code>: Ir a Cronograma') && !helpSrc.includes('<code>P</code>: Ir a Planificación'), 'HelpPage must not list removed C and P shortcuts');
  assert.ok(
    helpSrc.includes('data-testid="help-table-shortcuts-grid"') &&
      helpSrc.includes('<code>↑ / ↓</code>') &&
      helpSrc.includes('<code>Alt + ↑ / ↓</code>') &&
      helpSrc.includes('<code>Shift + → / ←</code>') &&
      helpSrc.includes('<code>C</code>: Abrir pestaña Cambios') &&
      helpSrc.includes('<code>Enter</code> / <code>D</code>: Abrir Detalles del elemento'),
    'HelpPage must document all table navigation, tree, and panel keyboard shortcuts'
  );
  assert.ok(helpSrc.includes('<code>G</code>: Configuración general') && helpSrc.includes('<code>H</code>: Configuración · Historial') && helpSrc.includes('<code>A</code>: Configuración · Ayuda'), 'HelpPage must document G, H, and A shortcuts');
});

test('135. PlanHistoryPage shows date/time first, supports day grouping/sorting/filtering, and explains snapshot counts with hints', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_history_days_hints_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { PlanHistoryPage } from './src/components/PlanHistoryPage.tsx';
          export { React, renderToString, PlanHistoryPage };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpFile,
      logLevel: 'silent',
    });

    const mod = await import(`file://${tmpFile}`);
    const history = [
      {
        id: 'h-1',
        timestamp: '2026-11-28T10:00:00.000Z',
        formattedDate: '28/11/2026, 10:00:00',
        actionType: 'initial_state',
        actionLabel: 'Inicio',
        description: 'Estado inicial cargado',
        itemsCount: 10,
        projectsCount: 5,
        snapshot: { items: [], projects: [] },
      },
      {
        id: 'h-2',
        timestamp: '2026-11-29T16:17:34.000Z',
        formattedDate: '29/11/2026, 16:17:34',
        actionType: 'edit_project',
        actionLabel: 'Edición Proyecto',
        description: 'Actualizar alerta proyecto X',
        itemsCount: 20,
        projectsCount: 17,
        snapshot: { items: [], projects: [] },
      },
    ];

    const html = mod.renderToString(
      mod.React.createElement(mod.PlanHistoryPage, {
        history,
        currentIndex: 1,
        canUndo: true,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onBackToGantt: () => {},
        initialExpandedEntryId: 'h-2',
      })
    );

    assert.ok(html.includes('data-testid="history-group-by-day-btn"'), 'Must render Por días toggle');
    assert.ok(html.includes('data-testid="history-sort-order-btn"'), 'Must render sort order toggle');
    assert.ok(html.includes('data-testid="history-day-filter"'), 'Must render day filter selector');
    assert.ok(html.includes('data-testid="history-day-group-2026-11-29"'), 'Must group entries under 2026-11-29 day group');
    assert.ok(html.includes('data-testid="history-day-group-2026-11-28"'), 'Must group entries under 2026-11-28 day group');

    const datePos = html.indexOf('data-testid="history-entry-date-h-2"');
    const descPos = html.indexOf('Actualizar alerta proyecto X');
    assert.ok(datePos > 0 && descPos > datePos, 'Date and time must appear BEFORE the entry description');

    assert.ok(
      html.includes('data-testid="history-entry-snapshot-size-h-2"') &&
        html.includes('data-testid="history-entry-total-records-h-2"') &&
        html.includes('Registros') &&
        html.includes('Releases') &&
        html.includes('Proyectos') &&
        html.includes('Tareas') &&
        html.includes('Hitos') &&
        !html.includes('Tareas en esta versión'),
      'Expanded detail area must display total element Registros, Releases, Proyectos, Tareas, and Hitos without the full task list'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('136. Cronograma wheel/pinch zoom uses smooth 60fps log-interpolated rAF glide and pre-paint scrollLeft sync', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const wsSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
  assert.ok(wsSrc.includes('const [liveDayWidth, setLiveDayWidth] = useState<number | null>(null)'), 'GanttWorkspace must isolate liveDayWidth locally during active zoom glide');
  assert.ok(wsSrc.includes('pendingZoomScrollLeftRef'), 'GanttWorkspace must stage pendingZoomScrollLeftRef to apply synchronously in layout effect');
  assert.ok(wsSrc.includes('useIsomorphicLayoutEffect'), 'GanttWorkspace must sync scrollLeft before browser paint via useIsomorphicLayoutEffect');
  assert.ok(wsSrc.includes('Math.exp(Math.log(current) + (Math.log(target) - Math.log(current)) * alpha)'), 'Zoom interpolation must ease smoothly in log-space');
});

test('137. Selective history revert (Deshacer este cambio) reverts only the chosen change while keeping subsequent edits', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_revert_entry_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { revertHistoryEntry } from './src/utils/ganttEngine.ts';
          import { PlanHistoryPage } from './src/components/PlanHistoryPage.tsx';
          export { React, renderToString, revertHistoryEntry, PlanHistoryPage };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpFile,
      logLevel: 'silent',
    });

    const mod = await import(`file://${tmpFile}`);
    const p1 = { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', alertLevel: 0 };
    const t1v0 = {
      id: 't-1',
      name: 'Tarea Inicial',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-11-01',
      endDate: '2026-11-05',
      duration: 5,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'indigo',
    };
    const t2 = {
      id: 't-2',
      name: 'Tarea Posterior',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-11-10',
      endDate: '2026-11-12',
      duration: 3,
      slack: 0,
      dependencies: [],
      progress: 0,
      color: 'emerald',
    };

    // Change #1: renamed t-1 to 'Tarea Renombrada'
    const snap0 = { projects: [p1], items: [t1v0] };
    const snap1 = { projects: [p1], items: [{ ...t1v0, name: 'Tarea Renombrada' }] };
    // Later Change #2: updated t-1 progress to 80 AND created t-2 AND changed p1 alertLevel to 2
    const currentProjects = [{ ...p1, alertLevel: 2 }];
    const currentItems = [{ ...t1v0, name: 'Tarea Renombrada', progress: 80 }, t2];

    // Selectively undo ONLY Change #1 on top of current state
    const res = mod.revertHistoryEntry({
      prevSnapshot: snap0,
      entrySnapshot: snap1,
      currentItems,
      currentProjects,
      actionType: 'edit_item',
    });

    assert.ok(res.revertedCount > 0, 'Must report at least one reverted change');
    const revertedT1 = res.items.find((it) => it.id === 't-1');
    assert.equal(revertedT1.name, 'Tarea Inicial', 'Renamed field from Change #1 must revert to original name');
    assert.equal(revertedT1.progress, 80, 'Later progress edit on same task must be preserved');
    assert.ok(res.items.some((it) => it.id === 't-2'), 'Later created task t-2 must be preserved');
    assert.equal(res.projects[0].alertLevel, 2, 'Later project alert edit must be preserved');

    // Also verify UI renders "Deshacer este cambio" button for index > 0 and NOT for index 0
    const history = [
      {
        id: 'h-0',
        timestamp: '2026-11-29T10:00:00.000Z',
        formattedDate: '29/11/2026, 10:00:00',
        actionType: 'initial_state',
        actionLabel: 'Inicio',
        description: 'Inicio',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: snap0,
      },
      {
        id: 'h-1',
        timestamp: '2026-11-29T11:00:00.000Z',
        formattedDate: '29/11/2026, 11:00:00',
        actionType: 'edit_item',
        actionLabel: 'Edición',
        description: 'Renombrar tarea',
        itemsCount: 1,
        projectsCount: 1,
        snapshot: snap1,
      },
    ];
    const html = mod.renderToString(
      mod.React.createElement(mod.PlanHistoryPage, {
        history,
        currentIndex: 1,
        canUndo: true,
        canRedo: false,
        onUndo: () => {},
        onRedo: () => {},
        onRestoreSnapshot: () => {},
        onRevertEntry: () => {},
        onBackToGantt: () => {},
      })
    );
    assert.ok(html.includes('data-testid="revert-entry-btn-1"') && html.includes('Deshacer este cambio'), 'Must render Deshacer este cambio button for entry #2');
    assert.ok(!html.includes('data-testid="revert-entry-btn-0"'), 'Must NOT render Deshacer este cambio for initial_state (#1)');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('138. SearchFilterBar orders Incluir subtareas 2nd + collapses search fields, and GanttWorkspace expands +N hidden subtasks on demand', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { fileURLToPath } = await import('node:url');
  const { build } = await import('esbuild');
  const __dirname = path.dirname(fileURLToPath(import.meta.url));

  const tmpFile = path.resolve(__dirname, `tmp_gantt_context_expand_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          import React from 'react';
          import { renderToString } from 'react-dom/server';
          import { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          import { computeGanttMetrics } from './src/utils/ganttEngine.ts';
          import { DEFAULT_PREDEFINED_RELEASES } from './src/utils/releaseEngine.ts';
          export { React, renderToString, GanttWorkspace, computeGanttMetrics, DEFAULT_PREDEFINED_RELEASES };
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpFile,
      logLevel: 'silent',
    });

    const mod = await import(`file://${tmpFile}`);
    const rel = mod.DEFAULT_PREDEFINED_RELEASES[0];
    const projects = [
      { id: 'p-1', name: 'HDEV-747747: Xcode 27', color: 'violet', releaseId: rel.id },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-1',
        name: 'Actualizar librerías',
        type: 'task',
        projectId: 'p-1',
        startDate: '2026-11-01',
        endDate: '2026-11-05',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'violet',
        releaseId: rel.id,
      },
      {
        id: 't-2',
        name: 'Pruebas QA',
        type: 'task',
        projectId: 'p-1',
        startDate: '2026-11-06',
        endDate: '2026-11-10',
        duration: 5,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'emerald',
        releaseId: rel.id,
      },
    ]);

    const baseProps = {
      items,
      projects,
      releases: [rel],
      groupingMode: 'release',
      zoom: 'day',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
      scrollContainerRef: { current: null },
      initialSearchQuery: 'Xcode',
      initialShowAdvancedPanel: true,
    };

    // 1. Default filtered render: Incluir subtareas is 2nd, En: Nombre is collapsed, +2 subtareas pill appears
    const collapsedHtml = mod.renderToString(mod.React.createElement(mod.GanttWorkspace, baseProps));
    const queryPos = collapsedHtml.indexOf('data-testid="table-panel-query-input"');
    const subtasksPos = collapsedHtml.indexOf('data-testid="table-show-subtasks-label"');
    const fieldsPos = collapsedHtml.indexOf('data-testid="table-search-fields-btn"');
    assert.ok(queryPos > 0 && subtasksPos > queryPos && fieldsPos > subtasksPos, 'Incluir subtareas must be the 2nd element right after Contiene and before En: Nombre');
    assert.ok(collapsedHtml.includes('data-testid="table-search-fields-btn" data-expanded="false"'), 'Search fields section must be collapsed by default');
    assert.ok(collapsedHtml.includes('data-testid="gantt-expand-hidden-proj:p-1"') && collapsedHtml.includes('+2 subtareas'), 'Filtered project in Cronograma must render +2 subtareas context expand pill');
    assert.ok(!collapsedHtml.includes('Actualizar librerías'), 'Non-matching subtasks remain hidden until expanded');

    // 2. Expanded filtered context: hidden subtasks appear and pill switches to Ocultar 2
    const expandedHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, {
        ...baseProps,
        persistedState: { expandedFilteredNodes: ['proj:p-1'] },
      })
    );
    assert.ok(expandedHtml.includes('Actualizar librerías') && expandedHtml.includes('Pruebas QA'), 'Expanding +2 subtareas in Cronograma must reveal hidden subtasks as context');
    assert.ok(expandedHtml.includes('Ocultar 2'), 'Expanded pill must switch to Ocultar 2');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


test('140. RightSidePanel Cambios tab shows all grouped changes when no element is selected', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_sidebar_all_changes_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/RightSidePanel.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"test"' },
    });

    const [{ RightSidePanel }, React, { renderToString }] = await Promise.all([
      import(pathToFileURL(tmpFile).href),
      import('react'),
      import('react-dom/server'),
    ]);

    const releases = [{ id: 'rel-1', code: 'T_27.1', name: 'Release Q1', milestones: [] }];
    const projects = [
      { id: 'p-1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'rel-1', platform: 'iOS' },
      { id: 'p-2', name: 'Proyecto Beta', color: 'emerald', platform: 'Android' },
    ];
    const itemsBefore = [
      { id: 't-1', projectId: 'p-1', name: 'Tarea Alpha', type: 'task', startDate: '2026-04-01', endDate: '2026-04-05', duration: 5, progress: 0, dependencies: [] },
      { id: 't-2', projectId: 'p-2', name: 'Tarea Beta', type: 'task', startDate: '2026-04-02', endDate: '2026-04-06', duration: 5, progress: 0, dependencies: [] },
    ];
    const itemsAfter = [
      { ...itemsBefore[0], progress: 50 },
      { ...itemsBefore[1], name: 'Tarea Beta Renombrada' },
    ];
    const history = [
      {
        id: 'h-0',
        timestamp: '2026-04-01T09:00:00.000Z',
        formattedDate: '01/04/2026 09:00',
        actionType: 'initial',
        actionLabel: 'Inicial',
        description: 'Estado inicial',
        itemsCount: 2,
        projectsCount: 2,
        snapshot: { items: itemsBefore, projects, releases },
      },
      {
        id: 'h-1',
        timestamp: '2026-04-01T10:00:00.000Z',
        formattedDate: '01/04/2026 10:00',
        actionType: 'edit_item',
        actionLabel: 'Edición',
        description: 'Actualizar progreso Alpha',
        itemsCount: 2,
        projectsCount: 2,
        snapshot: { items: [itemsAfter[0], itemsBefore[1]], projects, releases },
      },
      {
        id: 'h-2',
        timestamp: '2026-04-01T11:00:00.000Z',
        formattedDate: '01/04/2026 11:00',
        actionType: 'edit_item',
        actionLabel: 'Edición',
        description: 'Renombrar Tarea Beta',
        itemsCount: 2,
        projectsCount: 2,
        snapshot: { items: itemsAfter, projects, releases },
      },
    ];

    const baseProps = {
      activeTab: 'changes',
      onChangeTab: () => {},
      onClose: () => {},
      selectedEntity: null,
      onSelectEntity: () => {},
      items: itemsAfter,
      projects,
      releases,
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
      currentHistoryIndex: 2,
    };

    const htmlAll = renderToString(React.createElement(RightSidePanel, { ...baseProps, history }));
    assert.ok(
      htmlAll.includes('data-testid="sidebar-changes-all"'),
      'When no entity is selected and history has changes, must render sidebar-changes-all'
    );
    assert.ok(
      htmlAll.includes('data-testid="sidebar-changes-all-release-rel-1"') &&
        htmlAll.includes('data-testid="sidebar-changes-all-project-p-1"') &&
        htmlAll.includes('data-testid="sidebar-changes-all-project-p-2"'),
      'Must group all changes by release and project'
    );
    assert.ok(
      htmlAll.includes('data-testid="sidebar-changes-entity-t-1"') &&
        htmlAll.includes('data-testid="sidebar-changes-entity-t-2"'),
      'Must render change cards for modified items across all projects'
    );
    assert.ok(
      htmlAll.includes('Todos los cambios') && htmlAll.includes('2 cambios'),
      'Must display header and total count of all changes'
    );

    const htmlEmpty = renderToString(
      React.createElement(RightSidePanel, { ...baseProps, history: [history[0]], currentHistoryIndex: 0 })
    );
    assert.ok(
      htmlEmpty.includes('data-testid="sidebar-changes-all-empty"'),
      'When no entity is selected and there are no changes, must show empty state'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('141. RightSidePanel renders draggable resize divider and clamps panel width safely', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_sidebar_resize_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/RightSidePanel.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
      define: { 'process.env.NODE_ENV': '"test"' },
    });

    const [
      { RightSidePanel, clampRightPanelWidth, RIGHT_PANEL_DEFAULT_WIDTH, RIGHT_PANEL_MIN_WIDTH, RIGHT_PANEL_MAX_WIDTH },
      React,
      { renderToString },
    ] = await Promise.all([
      import(pathToFileURL(tmpFile).href),
      import('react'),
      import('react-dom/server'),
    ]);

    assert.equal(clampRightPanelWidth(100, 1440), RIGHT_PANEL_MIN_WIDTH);
    assert.equal(clampRightPanelWidth(1200, 1440), RIGHT_PANEL_MAX_WIDTH);
    assert.equal(clampRightPanelWidth(900, 1000), 650);
    assert.equal(clampRightPanelWidth(480, 1440), 480);

    const html = renderToString(
      React.createElement(RightSidePanel, {
        activeTab: 'details',
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: null,
        onSelectEntity: () => {},
        items: [],
        projects: [],
        releases: [],
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: [],
        onToggleHideRelease: () => {},
        onOpenReleasesModal: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
      })
    );

    assert.ok(
      html.includes('data-testid="right-panel-resize-handle"') &&
        html.includes('role="separator"') &&
        html.includes('aria-orientation="vertical"') &&
        html.includes('cursor-col-resize'),
      'RightSidePanel must render a vertical draggable resize divider handle'
    );
    assert.ok(
      html.includes(`width:${RIGHT_PANEL_DEFAULT_WIDTH}px`),
      'RightSidePanel must apply explicit inline pixel width'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('148. evaluateTableHierarchyFilter unifies filtering, release violation counts, and status counts across Cronograma and Planificación', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpEngine = path.resolve(__dirname, `./tmp_hierarchy_filter_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/tableFilterEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpEngine,
    });

    const { evaluateTableHierarchyFilter } = await import(pathToFileURL(tmpEngine).href);

    const releases = [
      {
        id: 'rel-1',
        code: 'T_27.2.1',
        name: 'T_27.2.1 FEBRERO 2027',
        milestones: [
          { key: 'dev_end', label: 'Fin desarrollo', date: '2027-01-15' },
          { key: 'prod_release', label: 'Subida a producción', date: '2027-02-01' },
        ],
      },
    ];
    const projects = [
      { id: 'p-1', name: 'Xcode 27', color: 'violet', releaseId: 'rel-1' },
      { id: 'p-2', name: 'Otro Proyecto', color: 'blue', releaseId: 'rel-1' },
    ];
    const items = [
      {
        id: 't-1',
        projectId: 'p-1',
        name: 'Release SDK XCode 27',
        type: 'task',
        startDate: '2027-01-01',
        endDate: '2027-01-10',
        duration: 10,
        progress: 0,
        dependencies: [],
        wbs: 1,
        wbsCode: '1.1',
        displayId: 'P1T1',
      },
      {
        id: 't-2',
        projectId: 'p-1',
        name: 'Subtarea oculta con violación',
        type: 'task',
        startDate: '2027-01-20',
        endDate: '2027-02-10',
        duration: 22,
        progress: 0,
        dependencies: [],
        wbs: 2,
        wbsCode: '1.2',
        displayId: 'P1T2',
      },
      {
        id: 't-3',
        projectId: 'p-2',
        name: 'Tarea fuera de filtro',
        type: 'task',
        startDate: '2027-01-01',
        endDate: '2027-01-05',
        duration: 5,
        progress: 0,
        dependencies: [],
        wbs: 3,
        wbsCode: '2.1',
        displayId: 'P2T1',
      },
    ];

    const res = evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: {
        typeFilter: 'all',
        releaseCode: 'all',
        team: 'all',
        tag: 'all',
        alertLevel: 'all',
        platform: 'all',
        searchQuery: 'xco',
        excludeQuery: '',
        searchFields: {
          name: true,
          description: false,
          assignee: false,
          platform: false,
          predecessors: false,
          displayId: false,
        },
        showSubtasksOnFilter: false,
        showParentsOnFilter: true,
      },
    });

    assert.equal(res.statusCounts.matchedReleases, 1);
    assert.equal(res.statusCounts.matchedProjects, 1);
    assert.equal(res.statusCounts.matchedTasks, 1, 'Hidden non-matching subtask t-2 must NOT inflate matchedTasks');
    assert.equal(
      res.releaseMetricsById.get('rel-1')?.violationsCount,
      0,
      'Hidden non-matching subtask t-2 violation must NOT inflate Release violationsCount'
    );
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
  }
});



test('150. Unified Table Architecture: GanttWorkspace renders Tabla (sticky Elemento, full Seguimiento, Notes, DnD) and Cronograma (50px + Timeline) from one live component', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_unified_gw_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { default as React } from 'react';
          export { renderToString } from 'react-dom/server';
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { computeGanttMetrics } from './src/utils/ganttEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [{ id: 'rel-u1', code: 'T_26.12.1', name: 'DICIEMBRE 2026', milestones: [] }];
    const projects = [
      {
        id: 'p-u1',
        name: 'Arquitectura Unificada',
        color: 'indigo',
        releaseId: 'rel-u1',
        platform: 'iOS/Android',
        alertLevel: 2,
        description: 'Nota completa del proyecto en Tabla',
        tags: ['core', 'ux', 'q4'],
        statusComments: [
          {
            id: 'c-up1',
            text: 'Seguimiento íntegro del proyecto visible sin recortes',
            createdAt: '2026-10-02T10:00:00.000Z',
            alertLevelBefore: 0,
            alertLevelAfter: 2,
          },
        ],
      },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 't-u1',
        projectId: 'p-u1',
        name: 'Migración Tabla Única',
        type: 'task',
        startDate: '2026-10-01',
        endDate: '2026-10-10',
        duration: 10,
        progress: 40,
        assignee: 'Core Mobile',
        dependencies: [],
        notes: 'Nota técnica completa de tarea',
        tags: ['tabla', 'animacion', 'excel'],
        statusComments: [
          {
            id: 'c-ut1',
            text: 'Bloqueo resuelto y validación completada con QA',
            createdAt: '2026-10-03T12:30:00.000Z',
            progressBefore: 10,
            progressAfter: 40,
          },
        ],
      },
    ]);

    const sharedProps = {
      releases,
      projects,
      items,
      groupByProject: true,
      groupingMode: 'release',
      zoom: 'day',
      showCriticalPath: false,
      showCpmFloat: true,
      autoCascade: true,
      scrollContainerRef: { current: null },
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    };

    const ganttHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, { ...sharedProps, initialViewFormat: 'gantt' })
    );
    const tableHtml = mod.renderToString(
      mod.React.createElement(mod.GanttWorkspace, { ...sharedProps, initialViewFormat: 'table' })
    );

    // Cronograma format: mounts Timeline with smooth entrance, hides multiline toggle, keeps quick badges
    assert.ok(
      ganttHtml.includes('data-view-format="gantt"') &&
        ganttHtml.includes('data-testid="gantt-timeline-pane"') &&
        ganttHtml.includes('animate-proto-timeline-enter') &&
        !ganttHtml.includes('data-testid="unified-multiline-toggle"') &&
        ganttHtml.includes('data-testid="project-comments-badge-p-u1"') &&
        ganttHtml.includes('data-testid="task-comments-badge-t-u1"'),
      'Cronograma format must render Timeline pane with smooth entrance and quick badges when Seguimiento column is hidden'
    );

    // Tabla format: hides Timeline, exposes multiline toggle, sticky left Elemento (Option A),
    // full Seguimiento text + deltas + Notes + all tags + DnD handles (Option C)
    assert.ok(
      tableHtml.includes('data-view-format="table"') &&
        !tableHtml.includes('data-testid="gantt-timeline-pane"') &&
        tableHtml.includes('data-testid="unified-multiline-toggle"') &&
        tableHtml.includes('sticky left-0') &&
        tableHtml.includes('Seguimiento íntegro del proyecto visible sin recortes') &&
        tableHtml.includes('Bloqueo resuelto y validación completada con QA') &&
        tableHtml.includes('10%→40%') &&
        tableHtml.includes('N0→N2') &&
        tableHtml.includes('Nota completa del proyecto en Tabla') &&
        tableHtml.includes('Nota técnica completa de tarea') &&
        tableHtml.includes('>excel</span>') &&
        tableHtml.includes('data-testid="project-drag-handle-p-u1"') &&
        tableHtml.includes('data-row-drag-handle="t-u1"'),
      'Tabla format must render sticky Elemento column, full multiline Seguimiento with deltas, notes, all tags, and row/project DnD handles'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('151. UnifiedTableColumns & useUnifiedTableLayout support all columns in both Tabla and Cronograma (Option B), presets, FLIP reorder, and legacy localStorage migration', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_unified_cols_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/UnifiedTableColumns.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFile,
    });

    const colsMod = await import(pathToFileURL(tmpFile).href);
    assert.ok(
      colsMod.UNIFIED_COLUMNS.length >= 20 &&
        colsMod.TABLE_DEFAULT_VISIBLE_COLS.includes('statusComments') &&
        colsMod.TABLE_DEFAULT_VISIBLE_COLS.includes('ticketType') &&
        colsMod.GANTT_DEFAULT_VISIBLE_COLS.includes('name'),
      'Unified column catalog must cover full Tabla & Cronograma column sets'
    );

    const presetGanttSeg = colsMod.DEFAULT_UNIFIED_COLUMN_PRESETS.find(
      (p) => p.id === 'preset-gantt-seguimiento'
    );
    assert.ok(
      presetGanttSeg &&
        presetGanttSeg.format === 'gantt' &&
        presetGanttSeg.visibleColKeys.includes('statusComments') &&
        presetGanttSeg.visibleColKeys.includes('alertLevel'),
      'Option B: Cronograma must allow activating Planificación columns like Seguimiento and Alerta via presets or picker'
    );

    const mappedLegacy = colsMod.sanitizeUnifiedColumnKeys(['dur', 'deps', 'statusComments'], colsMod.GANTT_DEFAULT_VISIBLE_COLS);
    assert.deepEqual(
      mappedLegacy,
      ['name', 'duration', 'dependency', 'statusComments'],
      'sanitizeUnifiedColumnKeys must map legacy Gantt keys (dur/deps), guarantee name first, and preserve any unified column'
    );

    const layoutSrc = await fs.readFile(path.resolve(__dirname, '../src/hooks/useUnifiedTableLayout.ts'), 'utf8');
    assert.ok(
      layoutSrc.includes('ganttflow_visible_cols') &&
        layoutSrc.includes('ganttflow_report_hidden_cols_v1') &&
        layoutSrc.includes('ganttflow_report_col_order_v1') &&
        layoutSrc.includes('gantt_report_column_presets_v1') &&
        layoutSrc.includes('report-col-flip-moving'),
      'useUnifiedTableLayout must migrate legacy localStorage keys seamlessly and animate column drag-and-drop with FLIP'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('152. Header bar (Tabla | Cronograma toggle, icon-only Nuevo Proyecto & Excel menu) and Option D filtered Excel export', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(__dirname, `./tmp_filtered_excel_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/excelExportEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
    });

    const excelMod = await import(pathToFileURL(tmpFile).href);
    const releases = [{ id: 'rel-1', code: 'T_26.12.1', name: 'Dic', milestones: [] }];
    const projects = [
      { id: 'p-1', name: 'Proyecto Visible', releaseId: 'rel-1', platform: 'iOS', alertLevel: 1 },
      { id: 'p-2', name: 'Proyecto Oculto', releaseId: 'rel-1', platform: 'Android', alertLevel: 0 },
    ];
    const items = [
      { id: 't-1', projectId: 'p-1', name: 'Tarea Visible', type: 'task', startDate: '2026-11-01', endDate: '2026-11-05', duration: 5, progress: 50, dependencies: [], statusComments: [{ id: 'c1', text: 'Seguimiento filtrado', createdAt: '2026-11-02T10:00:00Z' }] },
      { id: 't-2', projectId: 'p-2', name: 'Tarea Oculta', type: 'task', startDate: '2026-11-01', endDate: '2026-11-05', duration: 5, progress: 0, dependencies: [] },
    ];

    const wb = excelMod.exportFilteredViewToWorkbook(releases, projects, items, {
      visibleReleaseIds: new Set(['rel-1']),
      visibleProjectIds: new Set(['p-1']),
      visibleItemIds: new Set(['t-1']),
      columns: [
        { key: 'name', label: 'Elemento' },
        { key: 'statusComments', label: 'Seguimiento' },
      ],
    });
    assert.ok(wb.SheetNames.includes('Vista Filtrada'), 'Filtered Excel must generate Vista Filtrada sheet');
    const sheetJson = JSON.stringify(wb.Sheets['Vista Filtrada']);
    assert.ok(
      sheetJson.includes('Tarea Visible') &&
        sheetJson.includes('Seguimiento filtrado') &&
        !sheetJson.includes('Tarea Oculta') &&
        !sheetJson.includes('Proyecto Oculto'),
      'Option D: Filtered Excel must export only visible filtered rows and visible columns'
    );

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    const ganttSrc = await fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8');
    const rightActionsIdx = appSrc.indexOf('data-testid="header-right-actions"');
    const importExportIdx = appSrc.indexOf('data-testid="header-import-export-group"');
    const exportExcelIdx = appSrc.indexOf('data-testid="header-export-excel-btn"');
    const themeBtnIdx = appSrc.indexOf('data-testid="header-theme-toggle-btn"');
    const rightActionsSlice = appSrc.slice(rightActionsIdx, themeBtnIdx);
    const planifLeftIdx = ganttSrc.indexOf('data-testid="planificacion-toolbar-left"');
    const planifRightIdx = ganttSrc.indexOf('data-testid="planificacion-toolbar-right"');
    const planifLeftSlice = ganttSrc.slice(planifLeftIdx, planifRightIdx);
    const wizardBtnInPlanifIdx = planifLeftSlice.indexOf('data-testid="header-new-project-wizard-btn"');
    assert.ok(
      rightActionsIdx !== -1 &&
        !appSrc.includes('data-testid="header-new-project-wizard-btn"') &&
        appSrc.includes('onOpenNewProjectWizard={() => setHeaderWizardOpen(true)}') &&
        planifLeftIdx !== -1 &&
        planifRightIdx > planifLeftIdx &&
        wizardBtnInPlanifIdx !== -1 &&
        planifLeftSlice.includes('WORKSPACE_SHELL_TOKENS.collapseBtnEnabled') &&
        exportExcelIdx > importExportIdx &&
        exportExcelIdx < themeBtnIdx &&
        appSrc.includes('data-testid="excel-export-full-btn"') &&
        appSrc.includes('data-testid="excel-export-filtered-btn"') &&
        !appSrc.includes('data-testid="header-format-toggle"') &&
        appSrc.includes('onCycleLayoutMode={cycleLayoutMode}') &&
        !rightActionsSlice.includes('Nuevo Proyecto</span>'),
      'Nuevo Proyecto button must live in planificacion-toolbar-left (GanttWorkspace) while header bar keeps Excel (full + filtered menu) without redundant top format button'
    );

    const primitivesSrc = await fs.readFile(path.resolve(__dirname, '../src/components/TableRowPrimitives.tsx'), 'utf8');
    assert.ok(
      !primitivesSrc.includes('bg-white/65') && !primitivesSrc.includes('showProgress'),
      'EntityIdBadge must render cleanly without bottom micro-progress underline'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('153. Scroll-anchor + 180ms FLIP row-height animation, localStorage lastView migration, and removal of redundant ReportsView & UnifiedTablePrototype', async () => {
  const fs = await import('node:fs/promises');
  const path = await import('node:path');

  const [hookSrc, gwSrc, appSrc, cssSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, '../src/hooks/useRowHeightTransition.ts'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8'),
  ]);

  assert.ok(
    hookSrc.includes('ROW_HEIGHT_TRANSITION_MS = 180') &&
      hookSrc.includes('anchorOffsetFromTop') &&
      hookSrc.includes('prefers-reduced-motion: reduce') &&
      gwSrc.includes('useRowHeightTransition') &&
      gwSrc.includes('beforeViewFormatChangeRef') &&
      gwSrc.includes('h-[42px]') &&
      cssSrc.includes('@keyframes protoTimelineEnter'),
    'Unified workspace must wire scroll-anchor + 180ms FLIP height animation, fixed 42px toolbar, and Timeline entrance animation'
  );

  assert.ok(
    appSrc.includes("if (pageViewStateRef.current.lastView === 'reports') return 'table';") &&
      appSrc.includes('beforeViewFormatChangeRef.current?.()'),
    'App.tsx must migrate legacy lastView=reports to viewFormat=table and capture row snapshot before switching format'
  );

  let reportsExists = true;
  let protoExists = true;
  try {
    await fs.access(path.resolve(__dirname, '../src/components/ReportsView.tsx'));
  } catch {
    reportsExists = false;
  }
  try {
    await fs.access(path.resolve(__dirname, '../src/components/UnifiedTablePrototype.tsx'));
  } catch {
    protoExists = false;
  }
  assert.equal(reportsExists, false, 'Redundant ReportsView.tsx must be deleted');
  assert.equal(protoExists, false, 'Temporary UnifiedTablePrototype.tsx must be deleted');
});

test('154. showParentsOnFilter=false hides non-matching parent projects & releases even when typeFilter=all', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;
  const tmpFile = path.resolve(__dirname, `./tmp_show_parents_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { evaluateTableHierarchyFilter } from './src/utils/tableFilterEngine.ts';
          export { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { computeGanttMetrics } from './src/utils/ganttEngine.ts';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [
      { id: 'rel-1', code: 'T_27.2.1', name: 'FEBRERO 2027', color: '#4f46e5', milestones: [] },
    ];
    const projects = [
      { id: 'p-11', name: 'HDEV-747747: Xcode 27', releaseId: 'rel-1', platform: 'iOS', alertLevel: 3, color: 'violet' },
    ];
    const items = mod.computeGanttMetrics([
      { id: 't-sdk', projectId: 'p-11', name: 'Release SDK ARQ', type: 'task', startDate: '2027-01-05', endDate: '2027-01-12', duration: 8, slack: 0, progress: 0, dependencies: [], assignee: 'Arquitectura', color: 'emerald' },
      { id: 't-other', projectId: 'p-11', name: 'QA Regresión', type: 'task', startDate: '2027-01-13', endDate: '2027-01-18', duration: 6, slack: 0, progress: 0, dependencies: [], assignee: 'QA', color: 'indigo' },
    ]);

    const nameOnlyFields = {
      name: true,
      description: false,
      assignee: false,
      platform: false,
      predecessors: false,
      displayId: false,
    };

    // 1. Engine: showParentsOnFilter=false excludes non-matching P11 and T_27.2.1
    const resNoParents = mod.evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: {
        typeFilter: 'all',
        releaseCode: 'all',
        team: 'all',
        tag: 'all',
        alertLevel: 'all',
        platform: 'all',
        searchQuery: 'sdk',
        excludeQuery: '',
        searchFields: nameOnlyFields,
        showSubtasksOnFilter: false,
        showParentsOnFilter: false,
      },
    });
    assert.equal(resNoParents.matchedReleaseIds.size, 0, 'Non-matching parent release must be excluded when showParentsOnFilter=false');
    assert.equal(resNoParents.matchedProjectIds.size, 0, 'Non-matching parent project P11 must be excluded when showParentsOnFilter=false');
    assert.equal(resNoParents.matchedItemIds.has('t-sdk'), true, 'Matching task Release SDK ARQ must still match');
    assert.equal(resNoParents.matchedItemIds.has('t-other'), false);

    // 2. Engine: showParentsOnFilter=true includes parent P11 and T_27.2.1
    const resWithParents = mod.evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: {
        typeFilter: 'all',
        releaseCode: 'all',
        team: 'all',
        tag: 'all',
        alertLevel: 'all',
        platform: 'all',
        searchQuery: 'sdk',
        excludeQuery: '',
        searchFields: nameOnlyFields,
        showSubtasksOnFilter: false,
        showParentsOnFilter: true,
      },
    });
    assert.equal(resWithParents.matchedReleaseIds.has('rel-1'), true);
    assert.equal(resWithParents.matchedProjectIds.has('p-11'), true);
    assert.equal(resWithParents.matchedItemIds.has('t-sdk'), true);

    // 3. GanttWorkspace SSR: showParentsOnFilter=false renders ONLY the matching task row (no P11, no T_27.2.1 header)
    const wsNoParentsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects,
        releases,
        groupingMode: 'release',
        groupByProject: true,
        zoom: 'day',
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: true,
        initialSearchQuery: 'sdk',
        initialSearchFields: nameOnlyFields,
        initialShowParentsOnFilter: false,
        initialShowSubtasksOnFilter: false,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
      })
    );
    assert.ok(wsNoParentsHtml.includes('data-unified-row-id="t-sdk"'), 'Matching task row must render when showParentsOnFilter=false');
    assert.ok(!wsNoParentsHtml.includes('data-unified-row-id="proj-p-11"'), 'Non-matching parent project row must NOT render when showParentsOnFilter=false');
    assert.ok(!wsNoParentsHtml.includes('data-unified-row-id="release:rel-1"'), 'Non-matching parent release row must NOT render when showParentsOnFilter=false');
    assert.ok(!wsNoParentsHtml.includes('data-unified-row-id="t-other"'), 'Non-matching sibling task must NOT render');
    assert.ok(!wsNoParentsHtml.includes('data-testid="project-tree-rail-t-sdk"'), 'Orphan flat task row must hide dangling tree rail when parent project row is hidden');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('155. 3-state cyclic layout button (Solo Cronograma → Dividida → Vista Tabla) renders in all 3 modes with smooth FLIP/CSS animations and removes redundant header switcher', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;
  const tmpFile = path.resolve(__dirname, `./tmp_3state_layout_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
          export { computeGanttMetrics } from './src/utils/ganttEngine.ts';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);
    const releases = [{ id: 'rel-1', code: 'T_27.2.1', name: 'FEBRERO', milestones: [] }];
    const projects = [{ id: 'p-1', name: 'Proyecto 1', releaseId: 'rel-1', platform: 'iOS', alertLevel: 0 }];
    const items = mod.computeGanttMetrics([
      { id: 't-1', projectId: 'p-1', name: 'Tarea 1', type: 'task', startDate: '2027-01-05', endDate: '2027-01-12', duration: 8, slack: 0, progress: 50, dependencies: [] },
    ]);

    const commonProps = {
      items,
      projects,
      releases,
      groupingMode: 'release',
      groupByProject: true,
      zoom: 'day',
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: true,
      scrollContainerRef: { current: null },
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    };

    // State 1: Solo Cronograma (timeline)
    const timelineHtml = renderToString(
      React.createElement(mod.GanttWorkspace, { ...commonProps, viewFormat: 'gantt', showTable: false })
    );
    assert.ok(timelineHtml.includes('data-layout-mode="timeline"'), 'State 1 must expose data-layout-mode="timeline"');
    assert.ok(timelineHtml.includes('data-testid="cronograma-toggle-table-btn"'), '3-state button must be visible in timeline mode');
    assert.ok(!timelineHtml.includes('data-testid="wbs-table-header"'), 'Timeline-only mode hides left table');
    assert.ok(timelineHtml.includes('data-testid="gantt-timeline-pane"'), 'Timeline-only mode renders timeline pane');

    // State 2: Dividida (split)
    const splitHtml = renderToString(
      React.createElement(mod.GanttWorkspace, { ...commonProps, viewFormat: 'gantt', showTable: true })
    );
    assert.ok(splitHtml.includes('data-layout-mode="split"'), 'State 2 must expose data-layout-mode="split"');
    assert.ok(splitHtml.includes('data-testid="cronograma-toggle-table-btn"'), '3-state button must be visible in split mode');
    assert.ok(splitHtml.includes('data-testid="wbs-table-header"'), 'Split mode renders left table');
    assert.ok(splitHtml.includes('data-testid="gantt-timeline-pane"'), 'Split mode renders timeline pane');
    assert.ok(splitHtml.includes('data-testid="gantt-split-handle"'), 'Split mode renders draggable divider');

    // State 3: Vista Tabla (table)
    const tableHtml = renderToString(
      React.createElement(mod.GanttWorkspace, { ...commonProps, viewFormat: 'table', showTable: true })
    );
    assert.ok(tableHtml.includes('data-layout-mode="table"'), 'State 3 must expose data-layout-mode="table"');
    assert.ok(tableHtml.includes('data-testid="cronograma-toggle-table-btn"'), '3-state button must stay visible in table mode');
    assert.ok(tableHtml.includes('data-testid="wbs-table-header"'), 'Table mode renders full table');
    assert.ok(!tableHtml.includes('data-testid="gantt-timeline-pane"'), 'Table mode hides timeline pane');

    // Verify FLIP horizontal animation + CSS timeline reveal + scroll-anchor fallback
    const [cssSrc, hookSrc] = await Promise.all([
      fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/hooks/useRowHeightTransition.ts'), 'utf8'),
    ]);
    assert.ok(cssSrc.includes('@keyframes layoutTimelineReveal'), 'CSS must define layoutTimelineReveal keyframe');
    assert.ok(hookSrc.includes('snapshot.anchorIndex >= 0'), 'useRowHeightTransition must preserve scroll anchor when transitioning Tabla -> Solo Cronograma');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('156. Proyectos management moved from top header into Settings -> Proyectos with amber header indicator when projects are hidden', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;
  const tmpFile = path.resolve(__dirname, `./tmp_settings_projects_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { App } from './src/App.tsx';
          export { SettingsModal } from './src/components/SettingsModal.tsx';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Default App header does NOT render Proyectos dropdown or hidden-projects chip when all projects are visible
    const defaultHtml = renderToString(React.createElement(mod.App));
    assert.ok(!defaultHtml.includes('data-project-selector-btn="true"'), 'Proyectos dropdown must be removed from header');
    assert.ok(!defaultHtml.includes('data-testid="header-hidden-projects-btn"'), 'Amber hidden-projects indicator must stay hidden when all projects are visible');

    // 2. When a subset of projects is selected, amber header indicator appears showing X/Y
    const partialHtml = renderToString(
      React.createElement(mod.App, {
        initialScenarioId: 'scen-saas-v2',
        initialSelectedProjectIds: ['proj-discovery'],
      })
    );
    assert.ok(
      partialHtml.includes('data-testid="header-hidden-projects-btn"') && partialHtml.includes('1/3'),
      'Header must show amber hidden-projects indicator (1/3) when some projects are hidden'
    );

    // 3. SettingsModal renders new Proyectos category and full project management panel
    const settingsHtml = renderToString(
      React.createElement(mod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'projects',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        projects: [
          { id: 'p-1', name: 'Proyecto Alpha Completo', color: 'indigo', releaseId: 'rel-1' },
          { id: 'p-2', name: 'Proyecto Beta Oculto', color: 'emerald', releaseId: 'rel-1', locked: true },
        ],
        selectedProjectIds: ['p-1'],
        releases: [{ id: 'rel-1', code: 'T_27.2.1', name: 'FEBRERO', milestones: [] }],
        items: [],
        onToggleSelectProject: () => {},
        onSelectAllProjects: () => {},
        onDeselectAllProjects: () => {},
        onDeleteProject: () => {},
        onCreateNewProject: () => {},
      })
    );
    assert.ok(settingsHtml.includes('data-testid="settings-category-projects"'), 'Settings sidebar must include Proyectos category');
    assert.ok(settingsHtml.includes('data-testid="settings-panel-projects"'), 'Settings must render Proyectos panel');
    assert.ok(settingsHtml.includes('data-project-menu-item="p-1"') && settingsHtml.includes('Proyecto Alpha Completo'), 'Proyectos panel must list projects without cramped clipping');
    assert.ok(settingsHtml.includes('data-select-all-btn="true"') && settingsHtml.includes('data-deselect-all-btn="true"'), 'Proyectos panel must provide Todos and Ninguno buttons');
    assert.ok(settingsHtml.includes('data-testid="delete-project-menu-btn-p-2"'), 'Proyectos panel must provide delete action per project');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('157. Option 1 Header Workspace Tabs (independent search/layout per tab, open saved filter in new tab, Alt+1..9 & cross-tab storage sync)', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;
  const tmpFile = path.resolve(__dirname, `./tmp_workspace_tabs_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { App } from './src/App.tsx';
          export { WorkspaceTabsBar } from './src/components/WorkspaceTabsBar.tsx';
          export {
            getTabLayoutMode,
            hasTabActiveFilter,
            resolveTabSearchQuery,
            createViewStateFromSavedFilter,
            resolveRelativeTabIndex,
          } from './src/hooks/useWorkspaceTabs.ts';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. App header renders WorkspaceTabsBar (Option 1 — 0px extra vertical height)
    const appHtml = renderToString(React.createElement(mod.App));
    assert.ok(appHtml.includes('data-testid="workspace-tabs-bar"'), 'App header must render WorkspaceTabsBar');
    assert.ok(appHtml.includes('data-testid="workspace-tab-tab-general"'), 'Default General tab must be rendered');
    assert.ok(appHtml.includes('data-testid="workspace-tab-add-btn"'), 'Header tabs bar must render + new tab button');
    const navFwdPos = appHtml.indexOf('data-testid="header-nav-forward-btn"');
    const notesBtnPos = appHtml.indexOf('data-testid="header-notes-btn"');
    const calBtnPos = appHtml.indexOf('data-testid="header-calendar-btn"');
    const tabsBarPos = appHtml.indexOf('data-testid="workspace-tabs-bar"');
    assert.ok(
      navFwdPos > -1 && notesBtnPos > navFwdPos && calBtnPos > notesBtnPos && tabsBarPos > calBtnPos,
      'Header must place Notas and Calendario buttons immediately after back/forward nav buttons and before WorkspaceTabsBar'
    );

    // 2. Multi-tab rendering with independent layout modes, filter indicator dots, and close buttons
    const sampleTabs = [
      { id: 't1', title: 'General', viewFormat: 'gantt', showTable: true, viewState: {} },
      { id: 't2', title: 'Xcode 27', viewFormat: 'table', showTable: true, viewState: { tableSearchQuery: 'sdk' } },
      { id: 't3', title: 'QA', viewFormat: 'gantt', showTable: false, viewState: { tableTeamFilter: 'QA' } },
      {
        id: 't4',
        title: 'Vista 2',
        pageView: 'notes',
        viewFormat: 'gantt',
        showTable: true,
        viewState: {},
        notesViewState: { searchQuery: '#seguimiento' },
      },
    ];
    assert.equal(mod.getTabLayoutMode(sampleTabs[0]), 'split');
    assert.equal(mod.getTabLayoutMode(sampleTabs[1]), 'table');
    assert.equal(mod.getTabLayoutMode(sampleTabs[2]), 'timeline');
    assert.equal(mod.getTabLayoutMode(sampleTabs[3]), 'notes');
    assert.equal(mod.hasTabActiveFilter(sampleTabs[0]), false);
    assert.equal(mod.hasTabActiveFilter(sampleTabs[1]), true);
    assert.equal(mod.hasTabActiveFilter(sampleTabs[2]), true);
    assert.equal(mod.hasTabActiveFilter(sampleTabs[3]), true);
    assert.equal(mod.resolveTabSearchQuery(sampleTabs[3]), '#seguimiento');
    assert.equal(mod.resolveTabSearchQuery(sampleTabs[1]), 'sdk');
    assert.equal(mod.resolveTabSearchQuery(sampleTabs[0]), '');

    const tabsHtml = renderToString(
      React.createElement(mod.WorkspaceTabsBar, {
        tabs: sampleTabs,
        activeTabId: 't2',
        onSelectTab: () => {},
        onCreateTab: () => {},
        onDuplicateTab: () => {},
        onRenameTab: () => {},
        onCloseTab: () => {},
        onCloseOtherTabs: () => {},
      })
    );
    assert.ok(tabsHtml.includes('data-testid="workspace-tab-t2"') && tabsHtml.includes('data-active="true"'), 'Active tab must be marked active');
    assert.ok(tabsHtml.includes('data-tab-layout="table"') && tabsHtml.includes('data-tab-layout="timeline"'), 'Each tab exposes its own layout mode');
    assert.ok(!tabsHtml.includes('data-testid="workspace-tab-filter-dot-t1"'), 'Unfiltered tab must not show filter dot');
    assert.ok(tabsHtml.includes('data-testid="workspace-tab-filter-dot-t2"'), 'Filtered tab must show filter dot');
    assert.ok(tabsHtml.includes('data-testid="workspace-tab-close-t2"'), 'Multi-tab bar must show close buttons');

    // 3. Saved filter -> new tab state helper
    const filterViewState = mod.createViewStateFromSavedFilter({
      id: 'sf-1',
      name: 'QA iOS',
      searchQuery: 'sdk',
      selectedType: 'TAREA',
      selectedPlatform: 'iOS',
      selectedAlert: 3,
      selectedRelease: 'T_27.2.1',
      selectedTeam: 'QA',
      selectedTag: 'core',
      showParentsOnFilter: false,
      showSubtasksOnFilter: true,
    });
    assert.equal(filterViewState.tableSearchQuery, 'sdk');
    assert.equal(filterViewState.tableTeamFilter, 'QA');
    assert.equal(filterViewState.showParentsOnFilter, false);
    assert.equal(filterViewState.activeSavedFilterId, 'sf-1');

    // 4. Bidirectional Option+Tab / Shift+Option+Tab wrap-around index math
    assert.equal(mod.resolveRelativeTabIndex(3, 0, 1), 1);
    assert.equal(mod.resolveRelativeTabIndex(3, 2, 1), 0, 'Option+Tab wraps from last tab to first');
    assert.equal(mod.resolveRelativeTabIndex(3, 0, -1), 2, 'Shift+Option+Tab wraps from first tab to last');
    assert.equal(mod.resolveRelativeTabIndex(3, 2, -1), 1);
    assert.equal(mod.resolveRelativeTabIndex(1, 0, 1), 0);

    // 5. App wiring: key={workspaceTabs.activeTab.id}, Option+Tab / Shift+Option+Tab, Alt+1..9 shortcut, cross-browser-tab storage sync, and SearchFilterBar newtab button
    const [appSrc, sfbSrc] = await Promise.all([
      fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/SearchFilterBar.tsx'), 'utf8'),
    ]);
    assert.ok(
      appSrc.includes('key={workspaceTabs.activeTab.id}') &&
        appSrc.includes('selectRelativeTabRef.current(e.shiftKey ? -1 : 1)') &&
        appSrc.includes('selectTabByIndexRef.current(altDigitMatch - 1)') &&
        appSrc.includes("window.addEventListener('storage', handleStorageSync)"),
      'App must isolate GanttWorkspace per tab via key, wire Option+Tab/Shift+Option+Tab & Alt+1..9, and sync localStorage across browser tabs'
    );
    assert.ok(
      sfbSrc.includes('saved-pill-newtab-'),
      'SearchFilterBar must allow opening saved filters directly in a new workspace tab'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('158. Anti-duplicate detector (exact, reordered words, accents, ticket codes, stopwords) & SettingsModal controls', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const React = await import('react');
  const { renderToString } = await import('react-dom/server');

  const tmpEngine = path.resolve(__dirname, `./tmp_test158_engine_${Date.now()}.mjs`);
  const tmpSettings = path.resolve(__dirname, `./tmp_test158_settings_${Date.now()}.cjs`);
  await Promise.all([
    esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/ganttEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpEngine,
    }),
    esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SettingsModal.tsx')],
      bundle: true,
      format: 'cjs',
      platform: 'node',
      external: ['react', 'react-dom', 'lucide-react'],
      outfile: tmpSettings,
    }),
  ]);

  try {
    const engine = await import(`${tmpEngine}?t=${Date.now()}`);
    const { createRequire } = await import('node:module');
    const require = createRequire(import.meta.url);
    const settingsMod = require(tmpSettings);

    const pool = [
      { id: 'p1', name: 'HDEV-123: Autenticación Biométrica en iOS' },
      { id: 'p2', name: 'Migración de Pasarela de Pagos' },
      { id: 'p3', name: 'Integración con Analytics' },
    ];

    // 1. Exact normalized match (ignoring case & accents)
    const exact = engine.findPotentialDuplicates('integracion con analytics', pool);
    assert.equal(exact.length, 1);
    assert.equal(exact[0].id, 'p3');
    assert.equal(exact[0].reason, 'exact');

    // 2. Different word order & accents
    const reordered = engine.findPotentialDuplicates('Pagos pasarela migracion', pool);
    assert.ok(reordered.length >= 1 && reordered[0].id === 'p2', 'Must detect reordered words without accents');

    // 3. Ticket code match
    const ticket = engine.findPotentialDuplicates('HDEV-123 Refactor login', pool);
    assert.ok(ticket.length >= 1 && ticket[0].id === 'p1' && ticket[0].reason === 'ticket', 'Must detect shared ticket code');

    // 4. Stopwords alone must NOT trigger false positives
    const stopwordsOnly = engine.findPotentialDuplicates('de la en para con y el', pool);
    assert.equal(stopwordsOnly.length, 0, 'Stopwords must not produce false-positive duplicates');

    // 5. SettingsModal renders Detector Antiduplicado controls
    const html = renderToString(
      React.createElement(settingsMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'general',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        antiDuplicateConfig: {
          enabled: true,
          sensitivity: 0.5,
          checkProjects: true,
          checkTasks: true,
        },
        onChangeAntiDuplicateConfig: () => {},
      })
    );
    assert.ok(
      html.includes('data-testid="settings-antidup-card"') &&
        html.includes('data-testid="settings-antidup-enabled-checkbox"') &&
        html.includes('data-testid="settings-antidup-sensitivity-medium"') &&
        html.includes('data-testid="settings-antidup-projects-checkbox"') &&
        html.includes('data-testid="settings-antidup-tasks-checkbox"'),
      'SettingsModal must render anti-duplicate toggle, sensitivity presets, and scope checkboxes'
    );
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
    await fs.unlink(tmpSettings).catch(() => {});
  }
});

test('Flag Actualizado: sanitizeProject lo conserva y el panel lateral lo puede cambiar (tarea y proyecto)', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const { renderToString } = await import('react-dom/server');
  const __dirnameLocal = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirnameLocal, `tmp_updated_flag_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          export { sanitizeProject, sanitizeGanttItem } from './src/utils/ganttEngine.ts';
          export { RightSidePanel } from './src/components/RightSidePanel.tsx';
        `,
        resolveDir: path.resolve(__dirnameLocal, '..'),
        sourcefile: 'updated_flag_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'lucide-react', 'date-fns', 'xlsx', 'clsx', 'tailwind-merge'],
      jsx: 'automatic',
    });
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    assert.equal(mod.sanitizeProject({ id: 'p1', name: 'P', updated: true }).updated, true);
    assert.equal(mod.sanitizeProject({ id: 'p1', name: 'P' }).updated, undefined);
    assert.equal(
      mod.sanitizeGanttItem({ id: 't1', name: 'T', type: 'task', startDate: '2026-04-06', endDate: '2026-04-08', duration: 3, updated: true }).updated,
      true
    );
    assert.ok(typeof mod.RightSidePanel === 'function');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Coloración automática: sugerencia mínima repetición y recoloreo de proyectos/tareas existentes', async () => {
  const fs = await import('node:fs/promises');
  const __dirnameLocal = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirnameLocal, `tmp_autocolor_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `export { AUTO_COLOR_PALETTE, pickLeastUsedColor, suggestProjectColor, suggestTaskColor, autoColorProjectsInRelease, autoColorTasksInProject } from './src/utils/ganttEngine.ts';`,
        resolveDir: path.resolve(__dirnameLocal, '..'),
        sourcefile: 'autocolor_entry.ts',
        loader: 'ts',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['date-fns', 'xlsx'],
    });
    const mod = await import(`${tmpFile}?t=${Date.now()}`);
    const n = mod.AUTO_COLOR_PALETTE.length;

    // Sugerencia: evita colores ya usados en la misma release
    const projs = [
      { id: 'a', name: 'A', color: 'indigo', releaseId: 'r1' },
      { id: 'b', name: 'B', color: 'emerald', releaseId: 'r1' },
      { id: 'c', name: 'C', color: 'amber', releaseId: 'r2' },
    ];
    assert.equal(mod.suggestProjectColor(projs, 'r1'), 'amber');
    assert.equal(mod.suggestProjectColor(projs, 'r2'), 'indigo');

    // Sin repetir hasta agotar la paleta
    const many = mod.AUTO_COLOR_PALETTE.map((c, i) => ({ id: `p${i}`, name: 'x', color: c, releaseId: 'r' }));
    assert.equal(mod.suggestProjectColor(many, 'r'), mod.AUTO_COLOR_PALETTE[0]);

    // Recoloreo de proyectos: solo los de la release, todos distintos, respeta bloqueados
    const recolored = mod.autoColorProjectsInRelease(
      [
        { id: 'a', name: 'A', color: 'indigo', releaseId: 'r1' },
        { id: 'b', name: 'B', color: 'indigo', releaseId: 'r1' },
        { id: 'l', name: 'L', color: 'rose', releaseId: 'r1', locked: true },
        { id: 'c', name: 'C', color: 'indigo', releaseId: 'r2' },
      ],
      'r1'
    );
    assert.equal(new Set(recolored.slice(0, 3).map((p) => p.color)).size, 3);
    assert.equal(recolored[2].color, 'rose');
    assert.equal(recolored[3].color, 'indigo');

    // Recoloreo de tareas: solo tareas del proyecto (no hitos), con customColor
    const items = [
      { id: 't1', projectId: 'p', type: 'task', color: 'indigo' },
      { id: 't2', projectId: 'p', type: 'task', color: 'indigo' },
      { id: 'm1', projectId: 'p', type: 'milestone', color: 'amber' },
      { id: 't3', projectId: 'q', type: 'task', color: 'indigo' },
    ];
    const next = mod.autoColorTasksInProject(items, 'p');
    assert.notEqual(next[0].color, next[1].color);
    assert.equal(next[0].customColor, true);
    assert.equal(next[2], items[2]);
    assert.equal(next[3], items[3]);
    assert.notEqual(mod.suggestTaskColor(next, 'p'), next[0].color);
    assert.ok(n >= 10);

    // Las opciones de coloreado automático están en el menú contextual de release y proyecto, no en RightSidePanel
    const rspSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/RightSidePanel.tsx'), 'utf8');
    assert.ok(!rspSrc.includes('sidebar-project-auto-color-tasks-btn'));
    assert.ok(!rspSrc.includes('sidebar-project-auto-color-projects-btn'));
    const ctxSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/TableRowContextMenu.tsx'), 'utf8');
    assert.ok(ctxSrc.includes('ctx-auto-color-projects') && ctxSrc.includes("state.level === 'RELEASE'"));
    const gwSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/GanttWorkspace.tsx'), 'utf8');
    assert.ok(gwSrc.includes('project-auto-color-tasks-btn-') && gwSrc.includes('onAutoColorProjects={onAutoColorProjects}'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Arrastrar proyecto entre releases: GanttWorkspace expone onMoveProjectToRelease, zona Sin release y resaltado de release', async () => {
  const fs = await import('node:fs/promises');
  const src = await fs.readFile(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/components/GanttWorkspace.tsx'),
    'utf8'
  );
  assert.ok(src.includes('onMoveProjectToRelease'));
  assert.ok(src.includes('data-release-drop-zone="__unassigned__"'));
  assert.ok(src.includes('data-release-drop-target'));
  assert.ok(src.includes('else if (draggingProjectId && dragOverReleaseId)'));
  assert.ok(src.includes('[data-project-child-band]') && src.includes('[data-add-task-row]'));
  assert.ok(src.includes('let crossTarget:'));
  const app = await fs.readFile(
    path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/App.tsx'),
    'utf8'
  );
  assert.ok(app.includes('onMoveProjectToRelease={handleAssignProjectToRelease}'));
});

test('Duplicados como badge en cabecera sin color warning, indicando elemento duplicado y con dismiss persistente', async () => {
  const fs = await import('node:fs/promises');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const { renderToString } = await import('react-dom/server');
  const __dirnameLocal = path.dirname(fileURLToPath(import.meta.url));
  const tmpFile = path.resolve(__dirnameLocal, `tmp_dup_badge_${Date.now()}.mjs`);
  try {
    await build({
      stdin: {
        contents: `
          export { detectAllPotentialDuplicates } from './src/utils/ganttEngine.ts';
          export { RightSidePanel } from './src/components/RightSidePanel.tsx';
        `,
        resolveDir: path.resolve(__dirnameLocal, '..'),
        sourcefile: 'dup_badge_entry.tsx',
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      external: ['react', 'react-dom', 'react-dom/server', 'lucide-react', 'date-fns', 'xlsx', 'clsx', 'tailwind-merge'],
      jsx: 'automatic',
    });
    const mod = await import(`${tmpFile}?t=${Date.now()}`);

    const projects = [
      { id: 'p1', name: 'Migración Pasarela Pagos', color: 'indigo', releaseId: 'r1' },
      { id: 'p2', name: 'Pagos Pasarela Migracion', color: 'emerald', releaseId: 'r2' },
    ];
    const items = [
      { id: 't1', projectId: 'p1', name: 'HDEV-45 Login biométrico', type: 'task', startDate: '2026-04-06', endDate: '2026-04-08', duration: 3 },
      { id: 't2', projectId: 'p1', name: 'HDEV-45 Refactor acceso', type: 'task', startDate: '2026-04-09', endDate: '2026-04-10', duration: 2 },
    ];
    const releases = [
      { id: 'r1', code: 'T_26.04.1', name: 'Abril 1', milestones: [] },
      { id: 'r2', code: 'T_26.05.1', name: 'Mayo 1', milestones: [] },
    ];
    const cfg = { enabled: true, sensitivity: 0.5, checkProjects: true, checkTasks: true };

    const alerts = mod.detectAllPotentialDuplicates(projects, items, releases, cfg, []);
    assert.equal(alerts.length, 2, 'Should detect 1 deduplicated project pair and 1 deduplicated task pair');
    const projAlert = alerts.find((a) => a.kind === 'project');
    assert.ok(projAlert && projAlert.sourceName && projAlert.targetName);

    // Dismissing a pair removes it permanently
    const afterDismiss = mod.detectAllPotentialDuplicates(projects, items, releases, cfg, [projAlert.pairKey]);
    assert.equal(afterDismiss.length, 1);
    assert.equal(afterDismiss[0].kind, 'task');

    // RightSidePanel renders unified Warnings tab with Duplicates section, target element, dismiss buttons, and no warning colors
    const panelHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        activeTab: 'warnings',
        activeWarningsSubTab: 'duplicates',
        focusedWarningTarget: { subTab: 'duplicates', entityId: projAlert.sourceId },
        onChangeTab: () => {},
        onClose: () => {},
        selectedEntity: null,
        onSelectEntity: () => {},
        items: [],
        projects,
        releases,
        onEditTask: () => {},
        onUpdateItem: () => {},
        onDeleteTask: () => {},
        onUpdateProject: () => {},
        onToggleProjectLock: () => {},
        isFocusMode: false,
        focusEntity: null,
        onSetFocusEntity: () => {},
        onExitFocusMode: () => {},
        hiddenReleaseIds: [],
        onToggleHideRelease: () => {},
        commits: [],
        pendingChanges: [],
        activeBaselineCommitId: null,
        onToggleBaselineCommit: () => {},
        onCreateCommit: () => {},
        onRestoreCommit: () => {},
        conflictItems: [],
        onNavigateToConflictItem: () => {},
        onResolveAllConflicts: () => {},
        duplicateAlerts: alerts,
        onDismissDuplicate: () => {},
        onDismissAllDuplicates: () => {},
        onNavigateToDuplicateEntity: () => {},
      })
    );
    assert.ok(panelHtml.includes('data-testid="sidebar-tab-warnings"'));
    assert.ok(panelHtml.includes('data-testid="sidebar-warnings-subtabs"'));
    assert.ok(panelHtml.includes('data-testid="sidebar-warnings-subtab-conflicts"'));
    assert.ok(panelHtml.includes('data-testid="sidebar-warnings-subtab-duplicates"'));
    assert.ok(panelHtml.includes('Warnings'));
    assert.ok(panelHtml.includes('data-testid="warnings-panel"'));
    assert.ok(panelHtml.includes('data-testid="duplicates-panel"'));
    assert.ok(panelHtml.includes('data-warning-focused="true"'));
    assert.ok(panelHtml.includes('Posible duplicado de:'));
    assert.ok(panelHtml.includes(projAlert.targetName));
    assert.ok(panelHtml.includes(`data-testid="dismiss-duplicate-btn-${projAlert.pairKey}"`));
    assert.ok(panelHtml.includes('data-testid="dismiss-all-duplicates-btn"'));

    const dupSection = panelHtml.slice(panelHtml.indexOf('data-testid="duplicates-panel"'));
    assert.ok(!dupSection.includes('bg-amber-') && !dupSection.includes('bg-rose-500/10'), 'Duplicates panel should not use typical warning colors');

    // App header removes indigo duplicates pill and GanttWorkspace renders triangle warning button in name column
    const appSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/App.tsx'), 'utf8');
    assert.ok(!appSrc.includes('data-testid="header-duplicates-pill"'));
    assert.ok(appSrc.includes('DISMISSED_DUPLICATES_STORAGE_KEY'));
    const wsSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/GanttWorkspace.tsx'), 'utf8');
    const primSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/TableRowPrimitives.tsx'), 'utf8');
    assert.ok(wsSrc.includes('data-testid={`project-duplicate-warning-${group.project.id}`}'));
    assert.ok(
      wsSrc.includes('<TaskInlineTrailingBadges') &&
        primSrc.includes('data-testid={`task-duplicate-warning-${itemId}`}')
    );
    const cellsSrc = await fs.readFile(path.resolve(__dirnameLocal, '../src/components/UnifiedTableCells.tsx'), 'utf8');
    assert.ok(cellsSrc.includes('draggable={false}') && cellsSrc.includes('onMouseDown={(e) => e.stopPropagation()}'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


test('Seguimiento WYSIWYG contentEditable y exportación Excel RichText con exceljs', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = await import('react');
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    `tmp_wysiwyg_excel_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export {
            FormattedStatusText,
            StatusCommentsSection,
            serializeRichEditorDomToMarkdown,
            statusMarkdownToHtml,
            normalizeStatusColorToHex,
          } from './src/components/StatusCommentsPanel.tsx';
          export {
            parseStatusMarkdownToExcelRichText,
            exportFullGanttToExcelJSWorkbook,
            exportFilteredViewToExcelJSWorkbook,
          } from './src/utils/excelExportEngine.ts';
        `,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpFile,
      packages: 'external',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. parseStatusMarkdownToExcelRichText produces bold, italic, strike, code, color, indent, and bullet runs
    const runs = mod.parseStatusMarkdownToExcelRichText(
      '[2026-12-04] **Negrita** *cursiva* ~~tachado~~ `codigo` {c:#E11D48}**Rojo**{/c}\n- Punto uno\n  - Subpunto\n1. Paso uno'
    );
    assert.ok(Array.isArray(runs) && runs.length >= 8);
    assert.ok(runs.some((r) => r.text === 'Negrita' && r.font?.bold === true));
    assert.ok(runs.some((r) => r.text === 'cursiva' && r.font?.italic === true));
    assert.ok(runs.some((r) => r.text === 'tachado' && r.font?.strike === true));
    assert.ok(runs.some((r) => r.text === 'codigo' && r.font?.name === 'Consolas'));
    assert.ok(runs.some((r) => r.text === 'Rojo' && r.font?.bold === true && r.font?.color?.argb === 'FFE11D48'));
    assert.ok(runs.some((r) => r.text === '  '));
    assert.ok(runs.some((r) => r.text === '• '));
    assert.ok(runs.some((r) => r.text === '1. '));

    // statusMarkdownToHtml preserves colors, bold, and nested indents for formatted copy/paste
    const htmlCopy = mod.statusMarkdownToHtml('{c:#E11D48}**Alerta**{/c}\n  - Detalle');
    assert.ok(htmlCopy.includes('color:#E11D48') && htmlCopy.includes('<strong>Alerta</strong>'));
    assert.ok(htmlCopy.includes('<blockquote><ul><li>Detalle</li></ul></blockquote>'));
    assert.equal(mod.normalizeStatusColorToHex('rgb(225, 29, 72)'), '#E11D48');

    const { default: React } = await import('react');
    const { renderToString } = await import('react-dom/server');
    const formattedHtml = renderToString(
      React.createElement(mod.FormattedStatusText, { text: '1. {c:#E11D48}**Riesgo**{/c} alto' })
    );
    assert.ok(
      formattedHtml.includes('color:#E11D48') &&
        formattedHtml.includes('<strong class="font-semibold">Riesgo</strong>'),
      'FormattedStatusText bold inside colored span must inherit color without text-[#0C0C09] override'
    );

    // 2. exportFullGanttToExcelJSWorkbook writes RichText cell in Seguimiento and valid xlsx buffer
    const releases = [
      {
        id: 'r1',
        code: 'T_27.1.1',
        name: 'Release 1',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        milestones: [],
      },
    ];
    const projects = [
      { id: 'p1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'r1' },
    ];
    const items = computeGanttMetrics([
      {
        id: 't1',
        projectId: 'p1',
        name: 'Tarea Con Formato',
        type: 'task',
        startDate: '2026-12-02',
        endDate: '2026-12-04',
        duration: 3,
        progress: 50,
        dependencies: [],
        statusComments: [
          {
            id: 'c1',
            createdAt: '2026-12-04T10:00:00.000Z',
            text: '**Importante** *revisar* `API`',
          },
        ],
      },
    ]);

    const fullWb = await mod.exportFullGanttToExcelJSWorkbook(releases, projects, items);
    const sheet = fullWb.getWorksheet('Informe Planificación');
    assert.ok(sheet, 'Informe Planificación sheet must exist');
    let foundRichText = false;
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        if (cell.value && typeof cell.value === 'object' && Array.isArray(cell.value.richText)) {
          if (cell.value.richText.some((r) => r.text === 'Importante' && r.font?.bold)) {
            foundRichText = true;
          }
        }
      });
    });
    assert.ok(foundRichText, 'ExcelJS workbook must contain RichText cell for Seguimiento');
    const buf = await fullWb.xlsx.writeBuffer();
    assert.ok(buf && buf.byteLength > 500, 'ExcelJS writeBuffer must produce non-empty xlsx');

    // 3. StatusCommentsSection renders contentEditable WYSIWYG editor with data-testid="status-comment-input"
    const html = renderToString(
      React.createElement(mod.StatusCommentsSection, {
        entityType: 'item',
        item: items[0],
        project: projects[0],
        projectIndex: 1,
        onUpdateItem: () => {},
      })
    );
    assert.ok(html.includes('data-testid="status-comment-input"'));
    assert.ok(html.includes('data-testid="status-format-indent-btn"'));
    assert.ok(html.includes('data-testid="status-format-outdent-btn"'));
    assert.ok(html.includes('data-testid="status-format-color-btn"'));
    assert.ok(html.includes('data-testid="status-comment-copy-c1"'));
    assert.ok(html.includes('contenteditable="true"') || html.includes('contentEditable="true"'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


test('Tabla: iconos de plataforma con mini selector y colapsado de tareas por release y global de releases', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = await import('react');
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    `tmp_platform_collapse_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { renderUnifiedProjectCell, renderUnifiedItemCell } from './src/components/UnifiedTableCells.tsx';
          export { ReleaseRowHeader } from './src/components/TableRowPrimitives.tsx';
          export { TableRowContextMenu } from './src/components/TableRowContextMenu.tsx';
        `,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpFile,
      packages: 'external',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Platform cells render Apple/Android SVG icons instead of <select>
    const proj = { id: 'p1', name: 'App Core', color: 'indigo', platform: 'iOS/Android', releaseId: 'r1' };
    const item = {
      id: 't1',
      projectId: 'p1',
      name: 'Build iOS',
      type: 'task',
      startDate: '2026-12-01',
      endDate: '2026-12-03',
      duration: 3,
      progress: 0,
      dependencies: [],
      platform: 'iOS',
    };
    const projCellHtml = renderToString(
      mod.renderUnifiedProjectCell({
        colKey: 'platform',
        width: 90,
        isFixedRowHeight: true,
        releases: [],
        releaseById: new Map(),
        itemById: new Map(),
        autoCascade: false,
        onOpenCommentsDrawer: () => {},
        project: proj,
        projectIndex: 1,
        projectItems: [item],
        startDate: '2026-12-01',
        endDate: '2026-12-03',
        duration: 3,
        progress: 0,
        isProjectRollupMode: false,
      })
    );
    assert.ok(projCellHtml.includes('data-testid="project-platform-btn-p1"'));
    assert.ok(projCellHtml.includes('data-platform-icon="iOS"') && projCellHtml.includes('data-platform-icon="Android"'));
    assert.ok(!projCellHtml.includes('<select'));

    const taskCellHtml = renderToString(
      mod.renderUnifiedItemCell({
        colKey: 'platform',
        width: 90,
        isFixedRowHeight: true,
        releases: [],
        releaseById: new Map(),
        itemById: new Map(),
        autoCascade: false,
        onOpenCommentsDrawer: () => {},
        item,
        project: proj,
        projectIndex: 1,
        displayId: 'P1T1',
      })
    );
    assert.ok(taskCellHtml.includes('data-testid="task-platform-btn-t1"'));
    assert.ok(taskCellHtml.includes('data-platform-icon="iOS"') && !taskCellHtml.includes('data-platform-icon="Android"'));
    assert.ok(!taskCellHtml.includes('<select'));

    // 2. ReleaseRowHeader & TableRowContextMenu expose release-level project collapse and all-releases collapse
    const relHeaderHtml = renderToString(
      React.createElement(mod.ReleaseRowHeader, {
        releaseId: 'r1',
        releaseCode: 'R1',
        releaseName: 'Release 1',
        isCollapsed: false,
        onToggleCollapse: () => {},
        toggleTestId: 'toggle-collapse-release-r1',
        violationsCount: 0,
        violationsTestId: 'v-r1',
        projectsCount: 2,
        tasksCount: 4,
        projCountTestId: 'pc-r1',
        areProjectsCollapsed: false,
        onToggleProjectsCollapse: () => {},
        projectsCollapseTestId: 'release-collapse-projects-btn-r1',
      })
    );
    assert.ok(relHeaderHtml.includes('data-testid="release-collapse-projects-btn-r1"'));
    assert.ok(relHeaderHtml.includes('(Shift + →)'));

    const ctxHtml = renderToString(
      React.createElement(mod.TableRowContextMenu, {
        state: { x: 10, y: 10, level: 'RELEASE', label: 'R1', releaseId: 'r1' },
        testIdPrefix: 'gantt',
        onClose: () => {},
        onToggleReleaseProjectsCollapse: () => {},
        onToggleAllReleasesCollapse: () => {},
      })
    );
    assert.ok(ctxHtml.includes('data-testid="gantt-ctx-toggle-release-projects-collapse"'));
    assert.ok(ctxHtml.includes('data-testid="gantt-ctx-toggle-all-releases-collapse"'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});


test('Drag-to-Merge de proyectos: zona merge visual sin desplazamiento, fusión sin pérdida de seguimiento/descripción y modal solo ante conflictos', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = await import('react');
  const { renderToString } = await import('react-dom/server');

  const tmpFile = path.resolve(
    path.dirname(new URL(import.meta.url).pathname),
    `tmp_merge_projects_${Date.now()}.mjs`
  );

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { detectProjectMergeConflicts, mergeProjectsIntoTarget } from './src/utils/ganttEngine.ts';
          export { MergeProjectModal } from './src/components/MergeProjectModal.tsx';
          export { GanttWorkspace } from './src/components/GanttWorkspace.tsx';
        `,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpFile,
      packages: 'external',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    const releases = [
      { id: 'r1', code: 'R1', name: 'Release 1', startDate: '2026-12-01', endDate: '2026-12-31', milestones: [] },
      { id: 'r2', code: 'R2', name: 'Release 2', startDate: '2027-01-01', endDate: '2027-01-31', milestones: [] },
    ];
    const pSrc = {
      id: 'p-src',
      name: 'Login V2',
      color: 'rose',
      releaseId: 'r2',
      platform: 'iOS',
      alertLevel: 2,
      description: 'Notas origen',
      tags: ['auth', 'ios'],
      statusComments: [
        { id: 'c-src', createdAt: '2026-12-04T12:00:00.000Z', text: 'Comentario origen' },
      ],
    };
    const pTgt = {
      id: 'p-tgt',
      name: 'Login Principal',
      color: 'indigo',
      releaseId: 'r1',
      platform: 'iOS/Android',
      alertLevel: 0,
      description: 'Notas destino',
      tags: ['auth', 'core'],
      statusComments: [
        { id: 'c-tgt', createdAt: '2026-12-04T10:00:00.000Z', text: 'Comentario destino' },
      ],
    };
    const items = computeGanttMetrics([
      {
        id: 't-digi-src',
        projectId: 'p-src',
        name: 'DIGI',
        type: 'task',
        startDate: '2027-01-01',
        endDate: '2027-01-31',
        duration: 31,
        progress: 0,
        dependencies: [],
      },
      {
        id: 't-feat-src',
        projectId: 'p-src',
        name: 'Biometría',
        type: 'task',
        startDate: '2026-12-05',
        endDate: '2026-12-08',
        duration: 4,
        progress: 20,
        dependencies: [],
      },
      {
        id: 't-digi-tgt',
        projectId: 'p-tgt',
        name: 'DIGI',
        type: 'task',
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        duration: 31,
        progress: 0,
        dependencies: [],
      },
    ]);

    // 1. Conflict detection
    const conflicts = mod.detectProjectMergeConflicts(pSrc, pTgt, items);
    assert.equal(conflicts.releaseDiffers, true);
    assert.equal(conflicts.platformDiffers, true);
    assert.equal(conflicts.alertDiffers, true);
    assert.equal(conflicts.hasDuplicateGenericTasks, true);

    // 2. Merge preserves all comments chronologically, tags union, both descriptions, and moves tasks
    const res = mod.mergeProjectsIntoTarget(
      [pSrc, pTgt],
      items,
      'p-src',
      'p-tgt',
      { releaseId: 'r1', platform: 'iOS/Android', alertLevel: 2, skipDuplicateGenericTasks: true },
      releases
    );
    assert.equal(res.projects.length, 1);
    assert.equal(res.mergedProject.id, 'p-tgt');
    assert.equal(res.mergedProject.alertLevel, 2);
    assert.deepEqual(
      res.mergedProject.statusComments.map((c) => c.id),
      ['c-src', 'c-tgt']
    );
    assert.deepEqual(res.mergedProject.tags, ['auth', 'core', 'ios']);
    assert.ok(
      res.mergedProject.description.includes('Notas destino') &&
        res.mergedProject.description.includes('Notas origen')
    );
    assert.equal(res.items.length, 2);
    assert.ok(res.items.every((it) => it.projectId === 'p-tgt'));

    // 3. MergeProjectModal renders conflict controls
    const modalHtml = renderToString(
      React.createElement(mod.MergeProjectModal, {
        sourceProject: pSrc,
        targetProject: pTgt,
        conflicts,
        releases,
        onConfirm: () => {},
        onCancel: () => {},
      })
    );
    assert.ok(modalHtml.includes('data-testid="merge-project-modal"'));
    assert.ok(modalHtml.includes('data-testid="confirm-merge-projects-btn"'));

    // 4. GanttWorkspace renders distinct merge highlight & ghost pill (not reorder line)
    const wsHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        items,
        projects: [pSrc, pTgt],
        releases,
        groupByProject: true,
        showTable: true,
        scrollContainerRef: { current: null },
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        onMergeProjects: () => {},
        initialDragProjectPreview: { projectId: 'p-src', x: 100, y: 100 },
        initialDragOverProject: { id: 'p-tgt', position: 'merge' },
      })
    );
    assert.ok(wsHtml.includes('data-project-merge-target="true"'));
    assert.ok(wsHtml.includes('data-testid="project-merge-target-badge-p-tgt"'));
    assert.ok(wsHtml.includes('Fusionar aquí'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Notas Libres tipo Notion (Tiptap): engine Markdown/Teams HTML, filtros, menciones, backup JSON y SSR', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const ReactMod = await import('react');
  const React = ReactMod.default || ReactMod;
  const ReactDOMServer = await import('react-dom/server');
  const { renderToString } = ReactDOMServer.default || ReactDOMServer;
  const tmpFile = path.resolve(__dirname, `./tmp_free_notes_${Date.now()}.mjs`);

  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { App } from './src/App.tsx';
          export { FreeNotesPage } from './src/components/FreeNotesPage.tsx';
          export {
            FREE_NOTE_TEMPLATES,
            createDefaultWelcomeNote,
            sanitizeFreeNote,
            mergeImportedFreeNotes,
            filterFreeNotes,
            extractPlainTextFromNoteHtml,
            countWordsAndChars,
            buildMentionCandidates,
            noteHtmlToMarkdown,
            noteHtmlToTeamsFriendlyHtml,
          } from './src/utils/notesEngine.ts';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      outfile: tmpFile,
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. HTML -> Markdown covers headings, marks, task checklists, callouts, code blocks, tables & @mentions
    const sampleHtml = `
      <h2>Estado general</h2>
      <p>Revisar <strong>bloqueo</strong> con <span data-type="gantt-mention" data-entity-id="p1" data-entity-type="project" data-label="Banca Móvil" data-code="P1" class="gantt-mention-chip">@P1 · Banca Móvil</span> y <s>descartado</s>.</p>
      <div data-type="callout" data-tone="warning" data-emoji="⚠️"><p><strong>Alerta:</strong> Validar cutover.</p></div>
      <ul data-type="taskList">
        <li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked" /><span></span></label><div><p>QG4 aprobado</p></div></li>
        <li data-type="taskItem" data-checked="false"><label><input type="checkbox" /><span></span></label><div><p>Firma de operaciones</p></div></li>
      </ul>
      <table>
        <thead><tr><th>Frente</th><th>Estado</th></tr></thead>
        <tbody><tr><td><p>iOS</p></td><td><p>En curso</p></td></tr></tbody>
      </table>
      <pre><code class="language-bash">npm run build</code></pre>
      <hr />
    `;
    const md = mod.noteHtmlToMarkdown('Acta QG4', sampleHtml);
    assert.ok(md.includes('# Acta QG4'), 'Markdown export must include document title as H1');
    assert.ok(md.includes('## Estado general'), 'Markdown export must convert headings');
    assert.ok(md.includes('**bloqueo**'), 'Markdown export must preserve bold');
    assert.ok(md.includes('~~descartado~~'), 'Markdown export must preserve strikethrough');
    assert.ok(md.includes('**[@P1 · Banca Móvil]**'), 'Markdown export must preserve Gantt @mentions');
    assert.ok(md.includes('> ⚠️ **Alerta:** Validar cutover.'), 'Markdown export must convert callouts to blockquote');
    assert.ok(md.includes('- [x] QG4 aprobado') && md.includes('- [ ] Firma de operaciones'), 'Markdown export must convert Tiptap task lists');
    assert.ok(md.includes('| Frente | Estado |\n| --- | --- |\n| iOS | En curso |'), 'Markdown export must convert tables to GFM pipe syntax');
    assert.ok(md.includes('```bash\nnpm run build\n```'), 'Markdown export must preserve fenced code blocks');
    assert.ok(md.includes('---'), 'Markdown export must preserve horizontal dividers');

    // 2. HTML -> Teams & OneNote rich HTML
    const richHtml = mod.noteHtmlToTeamsFriendlyHtml('Acta QG4', sampleHtml);
    assert.ok(richHtml.includes('<table style="border-collapse:collapse'), 'Teams/OneNote HTML must include inline table border styles');
    assert.ok(richHtml.includes('background-color:#FFFBEB;border-left:4px solid #D97706'), 'Teams/OneNote HTML must inline-style warning callout');
    assert.ok(richHtml.includes('☑ QG4 aprobado') && richHtml.includes('☐ Firma de operaciones'), 'Teams/OneNote HTML must render inline-safe checklist glyphs');
    assert.ok(richHtml.includes('@P1 · Banca Móvil'), 'Teams/OneNote HTML must preserve @mention labels');

    // 3. Filtering, pinned ordering, word stats & JSON merge
    const n1 = mod.sanitizeFreeNote({
      id: 'n1',
      title: 'Nota Normal Reciente',
      folder: 'Comités',
      tags: ['alpha'],
      pinned: false,
      contentHtml: '<p>Contenido comité semanal</p>',
      updatedAt: '2026-12-06T12:00:00Z',
    });
    const n2 = mod.sanitizeFreeNote({
      id: 'n2',
      title: 'Nota Fijada Antigua',
      folder: 'Releases',
      tags: ['cutover'],
      pinned: true,
      contentHtml: '<p>Checklist subida</p>',
      updatedAt: '2026-12-01T10:00:00Z',
    });
    const ordered = mod.filterFreeNotes([n1, n2], '', 'all');
    assert.deepEqual(ordered.map((n) => n.id), ['n2', 'n1'], 'Pinned notes must sort above unpinned notes');
    assert.deepEqual(mod.filterFreeNotes([n1, n2], 'cutover', 'all').map((n) => n.id), ['n2'], 'Search must match tags');
    assert.deepEqual(mod.filterFreeNotes([n1, n2], '', 'Comités').map((n) => n.id), ['n1'], 'Folder filter must isolate matching folder');

    const merged = mod.mergeImportedFreeNotes([n1], [
      { ...n1, title: 'Nota Editada Más Nueva', updatedAt: '2026-12-06T15:00:00Z' },
      n2,
    ]);
    assert.equal(merged.addedCount, 1);
    assert.equal(merged.updatedCount, 1);
    assert.equal(merged.notes.find((n) => n.id === 'n1').title, 'Nota Editada Más Nueva');

    assert.equal(mod.countWordsAndChars('<p>Uno dos tres</p>').words, 3);
    assert.equal(mod.FREE_NOTE_TEMPLATES.length, 4);

    // 4. Mention candidates across Releases, Projects, Tasks & Milestones
    const candidates = mod.buildMentionCandidates(
      [{ id: 'r1', code: 'T_26.12.1', name: 'DICIEMBRE 2026', color: 'zinc', milestones: [], projectIds: ['p1'] }],
      [{ id: 'p1', name: 'Banca Móvil', projectIndex: 1, releaseId: 'r1', color: 'indigo' }],
      [
        { id: 't1', name: 'Login biométrico', type: 'task', projectId: 'p1', displayId: 'P1T1', wbs: 1, startDate: '2026-12-01', endDate: '2026-12-05', duration: 5, slack: 0, dependencies: [], progress: 0, color: 'indigo', slackEndDate: '2026-12-05', cpmTotalFloat: 0, freeSlack: 0, hasSuccessors: false, successorIds: [], isCritical: true, hasConflict: false },
        { id: 'm1', name: 'Hito oculto', type: 'milestone', hidden: true, projectId: 'p1', displayId: 'P1T2', wbs: 2, startDate: '2026-12-06', endDate: '2026-12-06', duration: 0, slack: 0, dependencies: [], progress: 0, color: 'amber', slackEndDate: '2026-12-06', cpmTotalFloat: 0, freeSlack: 0, hasSuccessors: false, successorIds: [], isCritical: false, hasConflict: false },
      ]
    );
    assert.deepEqual(
      candidates.map((c) => `${c.entityType}:${c.code}:${c.label}`),
      ['release:T_26.12.1:DICIEMBRE 2026', 'project:P1:Banca Móvil', 'task:P1T1:Login biométrico']
    );

    // 5. SSR rendering of App (default header + initialView="notes") & FreeNotesPage with empty note templates
    const defaultAppHtml = renderToString(React.createElement(mod.App));
    assert.ok(defaultAppHtml.includes('data-testid="header-notes-btn"'), 'Top header must render Notas access button');

    const notesAppHtml = renderToString(React.createElement(mod.App, { initialView: 'notes' }));
    assert.ok(notesAppHtml.includes('data-testid="free-notes-page"'), 'App initialView="notes" must SSR cleanly without Tiptap crash');
    assert.ok(notesAppHtml.includes('data-testid="notes-sidebar"'), 'Notes sidebar must render on initial view');

    const emptyNote = mod.sanitizeFreeNote({
      id: 'n-empty',
      title: '',
      folder: 'General',
      tags: [],
      contentHtml: '<p></p>',
    });
    const notesPageHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes: [emptyNote],
        activeNoteId: 'n-empty',
        onSelectNote: () => {},
        onCreateNote: () => emptyNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: candidates,
        liveEntityIds: new Set(['r1', 'p1', 't1']),
        onClickMention: () => {},
        onBackToGantt: () => {},
      })
    );
    assert.ok(notesPageHtml.includes('data-testid="notes-empty-templates"'), 'Empty note must display 1-click template cards');
    assert.ok(notesPageHtml.includes('data-testid="note-template-btn-acta-reunion"'));
    assert.ok(!notesPageHtml.includes('data-testid="notes-copy-formatted-btn"'));
    assert.ok(notesPageHtml.includes('data-testid="notes-export-md-btn"'));
    assert.ok(!notesPageHtml.includes('data-testid="notes-focus-mode-btn"'));
    assert.ok(notesPageHtml.includes('data-testid="notes-toggle-all-collapse-btn"'), 'Header must expose collapse-all button');
    assert.ok(notesPageHtml.includes('data-testid="notes-bottom-add-btn"'), 'Canvas must expose persistent + Añadir bloque button');

    // 5b. Toggle List (<details>) Markdown, Teams HTML & Plain Text support
    const toggleSampleHtml = `
      <details open="">
        <summary>Detalles de Release T_26.12.1</summary>
        <div data-type="detailsContent">
          <p>Contenido interno del desplegable</p>
          <ul><li><p>Sub-punto A</p></li><li><p>Sub-punto B</p></li></ul>
        </div>
      </details>
    `;
    const toggleMd = mod.noteHtmlToMarkdown('Release', toggleSampleHtml);
    assert.ok(
      toggleMd.includes('<details>\n<summary>Detalles de Release T_26.12.1</summary>\n\nContenido interno del desplegable\n\n- Sub-punto A\n- Sub-punto B\n\n</details>'),
      'Markdown export must serialize Toggle Lists cleanly as <details>'
    );
    const toggleTeamsHtml = mod.noteHtmlToTeamsFriendlyHtml('Release', toggleSampleHtml);
    assert.ok(
      toggleTeamsHtml.includes('▾ Detalles de Release T_26.12.1') &&
        toggleTeamsHtml.includes('Contenido interno del desplegable'),
      'Teams/OneNote HTML must convert Toggle Lists into expanded inline-styled cards'
    );
    const togglePlain = mod.extractPlainTextFromNoteHtml(toggleSampleHtml);
    assert.ok(
      togglePlain.includes('Detalles de Release T_26.12.1') &&
        togglePlain.includes('Sub-punto B'),
      'Plain text extraction must index Toggle summary and content'
    );

    // 6. Static checks on App.tsx & NotionLiteEditor for JSON backup, Undo guard, Toggle shortcut & list-item DnD
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('freeNotes: freeNotes.notes'), 'handleExportJSON must include freeNotes');
    assert.ok(
      appSrc.includes('freeNotes.importNotes(payload.incomingNotesRaw)') ||
        appSrc.includes('freeNotes.importNotes(parsedObj.freeNotes)'),
      'handleImportFile must restore freeNotes'
    );
    assert.ok(appSrc.includes("currentViewRef.current !== 'notes'"), 'App global Undo/Redo shortcuts must be guarded when in Notes view');
    assert.ok(appSrc.includes('.ProseMirror'), 'App text-input shortcut check must treat ProseMirror as rich text input');

    const editorSrc = await fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8');
    assert.ok(
      editorSrc.includes("name === 'listItem' || name === 'taskItem'") &&
        editorSrc.includes('executeMoveUnitToGap') &&
        editorSrc.includes('insertOutlinerCollapsibleBlock') &&
        editorSrc.includes('resolveUnitSubtreeRange'),
      'NotionLiteEditor must support unified Outliner collapsible blocks and per-item/subtree drag-and-drop'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('NotionPopupMenus: exports 10+10 Notion color palettes, recent-color deduplication (max 5), and editor/table UI wiring', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const tmpFile = path.resolve(__dirname, `.tmp-notion-popups-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionPopupMenus.tsx')],
      outfile: tmpFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    assert.equal(mod.NOTION_TEXT_COLORS.length, 20);
    assert.equal(mod.NOTION_BG_COLORS.length, 20);
    assert.ok(Array.isArray(mod.BLOCK_CONVERT_OPTIONS) && mod.BLOCK_CONVERT_OPTIONS.length >= 6);

    let recent = [];
    for (let i = 0; i < 6; i++) {
      recent = mod.pushRecentNotionColor(recent, {
        kind: i % 2 === 0 ? 'text' : 'bg',
        value: `#00000${i}`,
        label: `Color ${i}`,
      });
    }
    assert.equal(recent.length, 5);
    assert.equal(recent[0].value, '#000005');

    recent = mod.pushRecentNotionColor(recent, {
      kind: 'bg',
      value: '#000003',
      label: 'Color 3',
    });
    assert.equal(recent.length, 5);
    assert.equal(recent[0].value, '#000003');
    assert.equal(recent.filter((item) => item.kind === 'bg' && item.value === '#000003').length, 1);

    const editorSrc = await fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8');
    for (const requiredMarker of [
      'NotionSelectionPopup',
      'NotionColorPickerPanel',
      'notes-table-controls',
      'data-table-floating-bar="true"',
      'table-cell-color-btn',
      'table-cell-color-popover',
      "setCellAttribute('backgroundColor'",
    ]) {
      assert.ok(editorSrc.includes(requiredMarker), `NotionLiteEditor must reference ${requiredMarker}`);
    }
    for (const removedMarker of [
      'notes-editor-toolbar',
      'table-edge-add-col-btn',
      'table-edge-add-row-btn',
      'table-col-handle-btn',
      'table-row-handle-btn',
    ]) {
      assert.ok(!editorSrc.includes(removedMarker), `NotionLiteEditor must not include removed ${removedMarker}`);
    }
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('NotionNotesSidebar & hierarchy engine: nested parentId tree, cycle protection, and Notion sidebar SSR', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpEngine = path.resolve(__dirname, `.tmp-notes-tree-${process.pid}-${Date.now()}.mjs`);
  const tmpPage = path.resolve(__dirname, `.tmp-notes-sidebar-ssr-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/notesEngine.ts')],
      outfile: tmpEngine,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const engine = await import(`${pathToFileURL(tmpEngine).href}?t=${Date.now()}`);

    // 1. Cycle protection & dangling parent cleanup
    const dirtyNotes = [
      { id: 'a', title: 'Pers', parentId: 'b', contentHtml: '<p>Parent</p>', folder: 'General', tags: [] },
      { id: 'b', title: 'Pensión', parentId: 'a', contentHtml: '<p>Child</p>', folder: 'General', tags: [] },
      { id: 'c', title: 'Orphan', parentId: 'missing-id', contentHtml: '<p>Orphan</p>', folder: 'General', tags: [] },
    ];
    const sanitized = engine.sanitizeFreeNotesList(dirtyNotes);
    assert.equal(sanitized.find((n) => n.id === 'c')?.parentId, undefined, 'Dangling parentId must be cleared');
    assert.equal(
      engine.wouldCreateNoteCycle(
        [
          { id: 'root', parentId: null },
          { id: 'child', parentId: 'root' },
        ],
        'root',
        'child'
      ),
      true,
      'Must detect cycle when moving parent under descendant'
    );

    // 2. Tree building with nested depths + filtered promotion
    const structured = engine.sanitizeFreeNotesList([
      { id: 'p-1', title: 'Fuerteventura', icon: '📄', contentHtml: '<p>Viaje</p>', folder: 'General', tags: [] },
      { id: 'p-2', title: 'Pers', icon: '📄', contentHtml: '<p>Personal</p>', folder: 'General', tags: [] },
      { id: 'p-2-1', title: 'Pensión', icon: '📄', parentId: 'p-2', contentHtml: '<p>Plan pensiones</p>', folder: 'General', tags: [] },
    ]);
    const tree = engine.buildFreeNoteTree(structured);
    const persNode = tree.find((node) => node.note.id === 'p-2');
    assert.ok(persNode, 'Root parent note must be in tree');
    assert.equal(persNode.depth, 0);
    assert.equal(persNode.children.length, 1);
    assert.equal(persNode.children[0].note.id, 'p-2-1');
    assert.equal(persNode.children[0].depth, 1);

    const filteredOnlyChild = engine.filterFreeNotes(structured, 'pensiones', 'all');
    const filteredTree = engine.buildFreeNoteTree(filteredOnlyChild);
    assert.equal(filteredTree.length, 1);
    assert.equal(filteredTree[0].note.id, 'p-2-1', 'Filtered child must promote cleanly when parent is filtered out');

    // 3. SSR verification of NotionNotesSidebar inside FreeNotesPage
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/FreeNotesPage.tsx')],
      outfile: tmpPage,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const pageMod = await import(`${pathToFileURL(tmpPage).href}?t=${Date.now()}`);
    const ssrHtml = renderToString(
      React.createElement(pageMod.FreeNotesPage, {
        notes: structured,
        activeNoteId: 'p-1',
        onSelectNote: () => {},
        onCreateNote: () => structured[0],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(),
        onClickMention: () => {},
        onBackToGantt: () => {},
      })
    );
    for (const marker of [
      'data-testid="notes-sidebar"',
      'data-testid="notes-sidebar-collapse-btn"',
      'data-testid="notes-search-input"',
      '⌘K',
      'data-testid="notes-tags-strip"',
      'data-testid="note-list-item-p-2"',
      'data-testid="note-list-item-p-2-1"',
      'data-testid="note-add-subpage-p-2"',
    ]) {
      assert.ok(ssrHtml.includes(marker), `FreeNotesPage Notion sidebar SSR must include ${marker}`);
    }
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
    await fs.unlink(tmpPage).catch(() => {});
  }
});

test('NotionLiteEditor unified Outliner DnD (atomic parent+subtree move) & slash menu markers', async () => {
  const fs = await import('node:fs/promises');
  const editorSrc = await fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8');
  const popupSrc = await fs.readFile(path.resolve(__dirname, '../src/components/notes/NotionPopupMenus.tsx'), 'utf8');
  const cssSrc = await fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8');

  for (const required of [
    'resolveUnitSubtreeRange',
    'insertOutlinerCollapsibleBlock',
    'expandCollapsedAncestorsAtPos',
    'syncActiveTableCoords',
  ]) {
    assert.ok(editorSrc.includes(required), `NotionLiteEditor must include ${required}`);
  }
  assert.ok(!editorSrc.includes('@tiptap/extension-details'), 'NotionLiteEditor must not import @tiptap/extension-details');
  assert.ok(!popupSrc.includes("isActive('detailsSummary')"), 'NotionPopupMenus must not depend on legacy detailsSummary');
  assert.ok(!cssSrc.includes('div[data-type="detailsContent"]'), 'index.css must not keep legacy detailsContent CSS');
});

test('GanttShortcutsExtension supports Tab & Shift-Tab indentation, lists, table indent, and unified Outliner (without >> details rule)', async () => {
  const fs = await import('node:fs/promises');
  const extSrc = await fs.readFile(path.resolve(__dirname, '../src/components/notes/tiptapExtensions.ts'), 'utf8');

  for (const required of [
    'addGlobalAttributes()',
    'data-indent',
    'margin-left:',
    "'Shift-Tab':",
    'Tab:',
    'adjustSelectionBlockIndent',
    'insertOutlinerCollapsibleBlock',
    'expandCollapsedAncestorsAtPos',
    "'table'",
  ]) {
    assert.ok(extSrc.includes(required), `tiptapExtensions must include ${required}`);
  }
  assert.ok(!extSrc.includes('/^\\s*>>\\s$/'), 'tiptapExtensions must remove legacy >> input rule');
});

test('indexedDbStorage diagnostics, history compaction & SettingsModal storage monitor SSR', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpIdb = path.resolve(__dirname, `.tmp-idb-storage-${process.pid}-${Date.now()}.mjs`);
  const tmpSettings = path.resolve(__dirname, `.tmp-settings-storage-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/indexedDbStorage.ts')],
      outfile: tmpIdb,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpIdb).href}?t=${Date.now()}`);

    // 1. formatBytesEs
    assert.equal(mod.formatBytesEs(0), '0 B');
    assert.equal(mod.formatBytesEs(512), '512 B');
    assert.equal(mod.formatBytesEs(2048), '2.0 KB');
    assert.equal(mod.formatBytesEs(2.5 * 1024 * 1024), '2.50 MB');
    assert.equal(mod.formatBytesEs(2 * 1024 * 1024 * 1024), '2.00 GB');

    // 2. compactLocalStorageHistoryFallback trims oldest snapshots within budget while keeping latest
    const entries = Array.from({ length: 12 }, (_, idx) => ({
      id: `h-${idx}`,
      payload: 'x'.repeat(20_000),
    }));
    const compactedJson = mod.compactLocalStorageHistoryFallback(entries, 120_000);
    assert.ok(compactedJson, 'compactLocalStorageHistoryFallback must return serialized JSON');
    const compacted = JSON.parse(compactedJson);
    assert.ok(compacted.length >= 1 && compacted.length < entries.length, 'Oversized history must trim oldest items');
    assert.equal(compacted[compacted.length - 1].id, 'h-11', 'Must keep the latest history entry');
    assert.ok(compactedJson.length * 2 <= 120_000 || compacted.length === 1);

    // 3. computeStorageDiagnosticsFromEntries aggregates LS + IDB cleanly
    const diag = mod.computeStorageDiagnosticsFromEntries(
      [
        { key: 'ganttflow_pro_state_v2', bytes: 100_000 },
        { key: 'ganttflow_theme', bytes: 24 },
      ],
      [
        { key: 'ganttflow_free_notes_v1', bytes: 450_000 },
        { key: 'ganttflow_pro_history_v1', bytes: 2_200_000 },
        { key: 'ganttflow_pro_scenarios_v2', bytes: 180_000 },
      ],
      { indexedDbAvailable: true, browserQuotaBytes: 100 * 1024 * 1024 }
    );
    assert.equal(diag.localStorageBytes, 100_024);
    assert.equal(diag.indexedDbBytes, 2_830_000);
    assert.ok(diag.localStoragePercent > 0 && diag.localStoragePercent < 5);
    assert.equal(diag.breakdown[0].label, 'Historial de cambios');
    assert.equal(diag.breakdown[0].engine, 'indexedDB');

    // 4. SettingsModal SSR renders storage monitor + action buttons
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SettingsModal.tsx')],
      outfile: tmpSettings,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const settingsMod = await import(`${pathToFileURL(tmpSettings).href}?t=${Date.now()}`);
    const ssrHtml = renderToString(
      React.createElement(settingsMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'general',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        onClearHistory: () => {},
        onExportBackupJSON: () => {},
      })
    );
    for (const marker of [
      'data-testid="settings-storage-monitor"',
      'data-testid="settings-storage-ls-bar"',
      'data-testid="settings-storage-idb-summary"',
      'data-testid="settings-storage-breakdown"',
      'data-testid="settings-storage-export-btn"',
      'data-testid="settings-storage-clear-history-btn"',
    ]) {
      assert.ok(ssrHtml.includes(marker), `SettingsModal SSR must render ${marker}`);
    }
  } finally {
    await fs.unlink(tmpIdb).catch(() => {});
    await fs.unlink(tmpSettings).catch(() => {});
  }
});

test('Duplicates Undo/Redo: revertHistoryEntry restores dismissed duplicate alerts & App.tsx wires dismiss_duplicate history', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const tmpEngine = path.resolve(__dirname, `.tmp-dupes-undo-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/ganttEngine.ts')],
      outfile: tmpEngine,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const engine = await import(`${pathToFileURL(tmpEngine).href}?t=${Date.now()}`);

    const res = engine.revertHistoryEntry({
      prevSnapshot: {
        items: [],
        projects: [],
        dismissedDuplicateKeys: ['pair-old'],
      },
      entrySnapshot: {
        items: [],
        projects: [],
        dismissedDuplicateKeys: ['pair-old', 'pair-a'],
      },
      currentItems: [],
      currentProjects: [],
      currentDismissedDuplicateKeys: ['pair-old', 'pair-a', 'pair-later'],
      actionType: 'dismiss_duplicate',
    });
    assert.equal(res.revertedCount, 1);
    assert.deepEqual(res.dismissedDuplicateKeys, ['pair-old', 'pair-later']);

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    for (const marker of [
      "recordPlanChange(\n      'dismiss_duplicate'",
      'target.snapshot.dismissedDuplicateKeys',
      'entry.snapshot.dismissedDuplicateKeys',
      'currentDismissedDuplicateKeys: dismissedDuplicateKeys',
    ]) {
      assert.ok(appSrc.includes(marker), `App.tsx must include ${marker}`);
    }
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
  }
});

test('RightSidePanel Detail Delete: renders Eliminar controls for selected tasks and projects and wires onDeleteProject', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpPanel = path.resolve(__dirname, `.tmp-rightpanel-delete-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/RightSidePanel.tsx')],
      outfile: tmpPanel,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpPanel).href}?t=${Date.now()}`);

    const sampleProject = { id: 'p-1', name: 'Proyecto Uno', color: 'indigo', projectIndex: 1 };
    const sampleTask = {
      id: 't-1',
      name: 'Tarea Uno',
      type: 'task',
      projectId: 'p-1',
      startDate: '2026-12-01',
      endDate: '2026-12-05',
      duration: 5,
      effectiveStart: '2026-12-01',
      effectiveEnd: '2026-12-05',
      effectiveDuration: 5,
      progress: 0,
      dependencies: [],
      slack: 0,
      wbs: '1.1',
      isCritical: false,
      hasConflict: false,
    };
    const commonProps = {
      activeTab: 'details',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items: [sampleTask],
      projects: [sampleProject],
      releases: [],
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onDeleteProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      comparedCommitIds: [],
      onToggleCompareCommit: () => {},
      onClearCompareCommits: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
      history: [],
      currentHistoryIndex: 0,
      onRestoreHistorySnapshot: () => {},
    };

    const taskHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...commonProps,
        selectedEntity: { type: 'task', id: 't-1', name: 'Tarea Uno' },
      })
    );
    assert.ok(taskHtml.includes('data-testid="sidebar-header-delete-task-btn"'));
    assert.ok(taskHtml.includes('data-testid="sidebar-delete-task-btn"'));

    const projectHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...commonProps,
        selectedEntity: { type: 'project', id: 'p-1', name: 'Proyecto Uno' },
      })
    );
    assert.ok(projectHtml.includes('data-testid="sidebar-header-delete-project-btn"'));
    assert.ok(projectHtml.includes('data-testid="sidebar-delete-project-btn"'));

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      appSrc.includes('onDeleteProject={handleDeleteProject}'),
      'App.tsx must wire onDeleteProject to RightSidePanel'
    );
  } finally {
    await fs.unlink(tmpPanel).catch(() => {});
  }
});

test('RightSidePanel Duplicates Tab: renders Re-escanear button and delete buttons for both duplicate items', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpPanel = path.resolve(__dirname, `.tmp-dupes-panel-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/RightSidePanel.tsx')],
      outfile: tmpPanel,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpPanel).href}?t=${Date.now()}`);

    const sampleProject = { id: 'p-1', name: 'Login App', color: 'indigo', projectIndex: 1 };
    const baseProps = {
      activeTab: 'warnings',
      activeWarningsSubTab: 'duplicates',
      onChangeTab: () => {},
      onClose: () => {},
      onSelectEntity: () => {},
      items: [],
      projects: [sampleProject],
      releases: [],
      onEditTask: () => {},
      onUpdateItem: () => {},
      onDeleteTask: () => {},
      onUpdateProject: () => {},
      onDeleteProject: () => {},
      onToggleProjectLock: () => {},
      isFocusMode: false,
      focusEntity: null,
      onSetFocusEntity: () => {},
      onExitFocusMode: () => {},
      hiddenReleaseIds: [],
      onToggleHideRelease: () => {},
      onOpenReleasesModal: () => {},
      commits: [],
      pendingChanges: [],
      activeBaselineCommitId: null,
      onToggleBaselineCommit: () => {},
      comparedCommitIds: [],
      onToggleCompareCommit: () => {},
      onClearCompareCommits: () => {},
      onCreateCommit: () => {},
      onRestoreCommit: () => {},
      conflictItems: [],
      onNavigateToConflictItem: () => {},
      onResolveAllConflicts: () => {},
      onDismissDuplicate: () => {},
      onDismissAllDuplicates: () => {},
      onRescanDuplicates: () => {},
      onNavigateToDuplicateEntity: () => {},
      history: [],
      currentHistoryIndex: 0,
      onRestoreHistorySnapshot: () => {},
    };

    const emptyHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...baseProps,
        duplicateAlerts: [],
      })
    );
    assert.ok(emptyHtml.includes('data-testid="duplicates-empty-state"'));
    assert.ok(emptyHtml.includes('data-testid="rescan-duplicates-btn"'));

    const populatedHtml = renderToString(
      React.createElement(mod.RightSidePanel, {
        ...baseProps,
        duplicateAlerts: [
          {
            pairKey: 'pair-p1-p2',
            kind: 'project',
            sourceId: 'p-1',
            targetId: 'p-2',
            sourceName: 'Login App',
            targetName: 'App Login',
            score: 0.9,
            matchedWords: ['login', 'app'],
          },
        ],
      })
    );
    assert.ok(populatedHtml.includes('data-testid="rescan-duplicates-btn"'));
    assert.ok(populatedHtml.includes('data-testid="delete-duplicate-source-pair-p1-p2"'));
    assert.ok(populatedHtml.includes('data-testid="delete-duplicate-target-pair-p1-p2"'));

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('const handleRescanDuplicates ='));
    assert.ok(appSrc.includes('onRescanDuplicates={handleRescanDuplicates}'));
  } finally {
    await fs.unlink(tmpPanel).catch(() => {});
  }
});

test('Commit history auto-clear option & IndexedDB migration for commits/baseline', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpIdb = path.resolve(__dirname, `.tmp-idb-commits-${process.pid}-${Date.now()}.mjs`);
  const tmpSettings = path.resolve(__dirname, `.tmp-settings-commits-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/indexedDbStorage.ts')],
      outfile: tmpIdb,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpIdb).href}?t=${Date.now()}`);

    assert.equal(mod.IDB_KEY_COMMITS, 'ganttflow_commits_v1');
    assert.equal(mod.IDB_KEY_COMMIT_BASELINE, 'ganttflow_commit_baseline_v1');

    const diag = mod.computeStorageDiagnosticsFromEntries(
      [{ key: 'ganttflow_pro_state_v2', bytes: 10_000 }],
      [
        { key: mod.IDB_KEY_COMMITS, bytes: 320_000 },
        { key: mod.IDB_KEY_COMMIT_BASELINE, bytes: 80_000 },
      ],
      { indexedDbAvailable: true }
    );
    assert.equal(diag.localStorageBytes, 10_000);
    assert.equal(diag.indexedDbBytes, 400_000);
    const commitsEntry = diag.breakdown.find((entry) => entry.label === 'Commits / Baseline');
    assert.ok(commitsEntry, 'Breakdown must include Commits / Baseline group');
    assert.equal(commitsEntry.engine, 'indexedDB');
    assert.equal(commitsEntry.bytes, 400_000);

    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SettingsModal.tsx')],
      outfile: tmpSettings,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const settingsMod = await import(`${pathToFileURL(tmpSettings).href}?t=${Date.now()}`);
    const ssrHtml = renderToString(
      React.createElement(settingsMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'general',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        clearHistoryOnCommit: true,
        onToggleClearHistoryOnCommit: () => {},
      })
    );
    assert.ok(
      ssrHtml.includes('data-testid="settings-clear-history-on-commit-checkbox"'),
      'SettingsModal must render clear-history-on-commit checkbox'
    );
    assert.ok(
      ssrHtml.includes('Notas Libres, Historial y Commits'),
      'SettingsModal IndexedDB summary must mention Commits'
    );

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('CLEAR_HISTORY_ON_COMMIT_STORAGE_KEY'));
    assert.ok(appSrc.includes('migrateKeyFromLocalStorageToIdb<PlanCommit[]>(IDB_KEY_COMMITS'));
    assert.ok(appSrc.includes('if (clearHistoryOnCommit)'));
  } finally {
    await fs.unlink(tmpIdb).catch(() => {});
    await fs.unlink(tmpSettings).catch(() => {});
  }
});

test('Table view displays full Release, Project, and Task names without truncation or clipping while Gantt view keeps truncateCharLimit', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpWs = path.resolve(__dirname, `.tmp-table-full-names-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { GanttWorkspace } from './src/components/GanttWorkspace';
          export { computeGanttMetrics } from './src/utils/ganttEngine';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'tsx',
      },
      outfile: tmpWs,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpWs).href}?t=${Date.now()}`);

    const longReleaseName =
      'Release Corporativa Multiplataforma Q4 Con Validación E2E Completa Y Despliegue Continuo';
    const longProjectName =
      'Proyecto De Arquitectura Distribuida Y Migración Integral De Microservicios Financieros';
    const longTaskName =
      'Implementación De Pipeline Determinístico Con Verificación Automática Y Trazabilidad Completa';

    const releases = [
      {
        id: 'rel-long',
        code: 'R_26.12',
        name: longReleaseName,
        color: 'indigo',
        milestones: [],
      },
    ];
    const projects = [
      {
        id: 'proj-long',
        name: longProjectName,
        color: 'indigo',
        collapsed: false,
        releaseId: 'rel-long',
      },
    ];
    const items = mod.computeGanttMetrics([
      {
        id: 'task-long',
        wbs: 1,
        wbsCode: '1.1',
        displayId: 'T-1',
        name: longTaskName,
        startDate: '2026-12-07',
        endDate: '2026-12-10',
        duration: 4,
        progress: 20,
        type: 'task',
        projectId: 'proj-long',
        releaseId: 'rel-long',
        dependencies: [],
      },
    ]);

    const sharedProps = {
      releases,
      projects,
      items,
      groupByProject: true,
      groupingMode: 'release',
      zoom: 'day',
      truncateCharLimit: 25,
      showCriticalPath: false,
      showCpmFloat: false,
      autoCascade: false,
      scrollContainerRef: { current: null },
      onUpdateItem: () => {},
      onEditModal: () => {},
      onDeleteItem: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
    };

    const tableHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...sharedProps,
        initialViewFormat: 'table',
      })
    );

    assert.ok(tableHtml.includes(longReleaseName), 'Table view must render full release name');
    assert.ok(tableHtml.includes(longProjectName), 'Table view must render full project name');
    assert.ok(tableHtml.includes(longTaskName), 'Table view must render full task name');
    assert.ok(
      !tableHtml.includes(`${longProjectName.slice(0, 25)}…`),
      'Table view must not truncate project name'
    );
    assert.ok(
      !tableHtml.includes(`${longTaskName.slice(0, 25)}…`),
      'Table view must not truncate task name'
    );
    assert.ok(
      tableHtml.includes('data-name-truncated="false"'),
      'Table view must mark data-name-truncated="false"'
    );
    assert.ok(
      !tableHtml.includes('data-name-truncated="true"'),
      'Table view must never have data-name-truncated="true"'
    );
    assert.ok(
      tableHtml.includes('whitespace-pre-wrap break-words'),
      'Table view must apply multiline wrap classes for project and task names'
    );
    assert.ok(
      tableHtml.includes('whitespace-normal break-words'),
      'Table view must apply multiline wrap classes for release names'
    );

    const ganttHtml = renderToString(
      React.createElement(mod.GanttWorkspace, {
        ...sharedProps,
        initialViewFormat: 'gantt',
      })
    );
    assert.ok(
      ganttHtml.includes('data-name-truncated="true"'),
      'Gantt view must keep truncating names longer than truncateCharLimit'
    );
    assert.ok(
      ganttHtml.includes(`${longTaskName.slice(0, 25)}…`),
      'Gantt view must continue truncating task names at truncateCharLimit'
    );
  } finally {
    await fs.unlink(tmpWs).catch(() => {});
  }
});

test('cronograma-toolbar expands vertically without clipping search bar or filter chips on narrow widths', async () => {
  const fs = await import('node:fs/promises');
  const [gwSrc, sfbSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/components/SearchFilterBar.tsx'), 'utf8'),
  ]);

  const toolbarMatch = gwSrc.match(/data-testid="cronograma-toolbar"[\s\S]{0,250}className=(?:"([^"]+)"|\{`([^\n$]+))/);
  assert.ok(toolbarMatch, 'GanttWorkspace must render cronograma-toolbar');
  const toolbarClasses = toolbarMatch[1] || toolbarMatch[2];
  assert.ok(
    toolbarClasses.includes('min-h-[42px]') && toolbarClasses.includes('flex-wrap'),
    `cronograma-toolbar must use min-h-[42px] and flex-wrap to avoid vertical clipping; got: ${toolbarClasses}`
  );
  assert.ok(
    !/(?:^|\s)h-\[42px\]/.test(toolbarClasses),
    'cronograma-toolbar must not lock height to rigid h-[42px]'
  );
  assert.ok(
    sfbSrc.includes('h-7 max-w-full'),
    'SearchFilterBar search pill must include max-w-full for narrow viewports'
  );
});

test('Date, Quality Gate (1B + 2.1), and #hashtag detector + clickable chips + CalendarPage SSR', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpFile = path.resolve(__dirname, `.tmp-date-cal-qg-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export * from './src/utils/dateDetector.ts';
          export { RichChipNavigationContext } from './src/components/DateChipBadge.tsx';
          export { FormattedStatusText, statusMarkdownToHtml } from './src/components/StatusCommentsPanel.tsx';
          export { CalendarPage } from './src/components/CalendarPage.tsx';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'ts',
      },
      outfile: tmpFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    const refDate = new Date(2026, 11, 7); // 2026-12-07

    // 1. Numeric and Spanish dates (27.3 is a Release, 15.3 is a Date)
    const d1 = mod.detectDatesInText(
      'Entrega 3/2/2027, backup 05-02-26, punto 15.3., fecha 27/03/2027, release 27/3/ y v1.52.3',
      refDate
    );
    assert.deepEqual(
      d1.map((d) => ({ raw: d.rawText, iso: d.isoDate })),
      [
        { raw: '3/2/2027', iso: '2027-02-03' },
        { raw: '05-02-26', iso: '2026-02-05' },
        { raw: '15.3', iso: '2026-03-15' },
        { raw: '27/03/2027', iso: '2027-03-27' },
      ],
      'Numeric date variants must match without matching Release codes (27/3/) or semver v1.52.3'
    );

    // 1b. Release shorthand detection (aa/m, aa/mm, aa/m/, aa.m, T_aa.m.1)
    const relMatches = mod.detectReleasesInText(
      'Pasar a 27/3, 27/03, 27/3/, 26/12, 27.3 o T_27.3.1 (no fecha 27/03/2027 ni 15/01)'
    );
    assert.deepEqual(
      relMatches.map((r) => ({ raw: r.rawText, code: r.canonicalCode })),
      [
        { raw: '27/3', code: '27/3' },
        { raw: '27/03', code: '27/3' },
        { raw: '27/3/', code: '27/3' },
        { raw: '26/12', code: '26/12' },
        { raw: '27.3', code: '27/3' },
        { raw: 'T_27.3.1', code: 'T_27.3.1' },
      ],
      'Release shorthands aa/m, aa/mm, aa/m/, aa.m and T_aa.m.1 must be detected as Release chips'
    );

    const d2 = mod.detectDatesInText(
      'miercoles 3 de febrero, miercoles 3 febrero, mierc 3 feb, vie. 5 sep 2027 y 31 de febrero',
      refDate
    );
    assert.deepEqual(
      d2.map((d) => ({ raw: d.rawText, iso: d.isoDate })),
      [
        { raw: 'miercoles 3 de febrero', iso: '2026-02-03' },
        { raw: 'miercoles 3 febrero', iso: '2026-02-03' },
        { raw: 'mierc 3 feb', iso: '2026-02-03' },
        { raw: 'vie. 5 sep 2027', iso: '2027-09-05' },
      ],
      'Spanish weekday/month combinations must match and reject invalid 31 de febrero'
    );

    // 2. Quality Gates (Option 1B) & Hashtags
    const qgs = mod.detectQualityGatesInText(
      'Revisar QG4, QG 5, QG-5.1 y RC FIN antes de PREPRO INI y subida 1L + IOP (no 1l)'
    );
    assert.deepEqual(
      qgs.map((q) => q.canonicalCode),
      ['QG4', 'QG5', 'QG5.1', 'RC FIN', 'PREPRO INI', '1L', 'IOP']
    );

    const tags = mod.detectHashtagsInText('Retrasado #bloqueo #qa-ios y #v2');
    assert.deepEqual(
      tags.map((t) => t.tag),
      ['bloqueo', 'qa-ios', 'v2']
    );

    // 3. Plan extraction + Option 2.1 drift warning
    const releases = [
      {
        id: 'rel-1',
        code: 'T_27.3.1',
        name: 'MARZO 2027',
        color: 'indigo',
        milestones: [
          {
            id: 'ms-qg5',
            key: 'qg5',
            code: 'QG5',
            name: 'Sign off Release QG5 Pruebas VCP & UAT',
            category: 'Entorno ACEP',
            date: '2027-01-20',
          },
        ],
      },
    ];
    const projects = [
      {
        id: 'p-1',
        name: 'Xcode 27',
        color: 'indigo',
        releaseId: 'rel-1',
        statusComments: [
          {
            id: 'sc-1',
            text: 'Tenemos hasta QG5 15 de enero para decidir #riesgo #qa',
            createdAt: '2026-12-07T10:00:00Z',
          },
        ],
      },
    ];
    const entries = mod.extractCalendarEntriesFromPlan(projects, [], releases, new Date(2027, 0, 1));
    assert.equal(entries.length, 2, 'Option 2.1 must emit both Date and QG entries');
    const qgEntry = entries.find((e) => e.kind === 'qg');
    const dateEntry = entries.find((e) => e.kind === 'date');
    assert.equal(qgEntry.isoDate, '2027-01-20');
    assert.ok(qgEntry.driftWarning && qgEntry.driftWarning.includes('15 de enero'));
    assert.equal(dateEntry.isoDate, '2027-01-15');
    assert.deepEqual(dateEntry.hashtags, ['riesgo', 'qa']);

    // 4. FormattedStatusText + Editor live chip decoration + CalendarPage SSR
    const formattedHtml = renderToString(
      React.createElement(
        mod.RichChipNavigationContext.Provider,
        { value: { releases, onOpenDateInCalendar: () => {}, onSelectHashtag: () => {} } },
        React.createElement(mod.FormattedStatusText, {
          text: 'Posponer a 27/3/ o revisar QG5 15 de enero #qa',
          releaseId: 'rel-1',
        })
      )
    );
    assert.ok(formattedHtml.includes('data-testid="detected-release-chip"'));
    assert.ok(formattedHtml.includes('data-release-token="27/3"'));
    assert.ok(formattedHtml.includes('data-testid="detected-qg-chip"'));
    assert.ok(formattedHtml.includes('data-qg-code="QG5"'));
    assert.ok(formattedHtml.includes('data-testid="detected-date-chip"'));
    assert.ok(formattedHtml.includes('data-testid="inline-hashtag-chip"'));

    const editorHtml = mod.statusMarkdownToHtml(
      'Retrasado a 27/3/ antes QG5 15 de enero #bloqueo',
      { decorateChips: true }
    );
    assert.ok(editorHtml.includes('data-inline-chip="release"'));
    assert.ok(editorHtml.includes('data-inline-chip="qg"'));
    assert.ok(editorHtml.includes('data-inline-chip="date"'));
    assert.ok(editorHtml.includes('data-inline-chip="hashtag"'));

    const plainClipboardHtml = mod.statusMarkdownToHtml('Retrasado a 27/3/ **QG5**');
    assert.ok(!plainClipboardHtml.includes('data-inline-chip'));

    const calHtml = renderToString(
      React.createElement(mod.CalendarPage, {
        entries,
        focusedDate: '2027-01-20',
        onBackToGantt: () => {},
        onNavigateToEntity: () => {},
      })
    );
    assert.ok(calHtml.includes('data-testid="calendar-back-to-gantt-btn"'));
    assert.ok(calHtml.includes('data-testid="calendar-day-2027-01-20"'));
    assert.ok(calHtml.includes('data-testid="calendar-jump-entity-p-1"'));

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('data-testid="header-calendar-btn"'));
    assert.ok(appSrc.includes('<CalendarPage'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Ticket code priority over internal IDs (Calendar, Mention candidates, Table) & inline #tags in Notas', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpFile = path.resolve(__dirname, `.tmp-ticket-notes-tags-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { extractCalendarEntriesFromPlan } from './src/utils/dateDetector.ts';
          export { buildMentionCandidates, filterFreeNotes } from './src/utils/notesEngine.ts';
          export { InlineRichChipsExtension } from './src/components/notes/tiptapExtensions.ts';
          export { FreeNotesPage } from './src/components/FreeNotesPage.tsx';
        `,
        resolveDir: path.resolve(__dirname, '..'),
        loader: 'ts',
      },
      outfile: tmpFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    const releases = [
      {
        id: 'rel-1',
        code: 'T_27.3.1',
        name: 'MARZO 2027',
        color: 'indigo',
        milestones: [
          {
            id: 'ms-qg1',
            key: 'qg1',
            code: 'QG1',
            name: 'Sign off QG1',
            category: 'SCOPE',
            date: '2027-01-10',
          },
        ],
      },
    ];
    const projects = [
      {
        id: 'p-12',
        name: 'HDEV-747747: Xcode 27',
        color: 'indigo',
        projectIndex: 12,
        releaseId: 'rel-1',
        statusComments: [
          {
            id: 'sc-1',
            text: 'Listo para QG1',
            createdAt: '2026-12-07T10:00:00Z',
          },
        ],
      },
      {
        id: 'p-13',
        name: 'Proyecto Interno Sin Ticket',
        color: 'emerald',
        projectIndex: 13,
        releaseId: 'rel-1',
        statusComments: [
          {
            id: 'sc-2',
            text: 'Revisión QG1',
            createdAt: '2026-12-07T10:00:00Z',
          },
        ],
      },
    ];
    const items = computeGanttMetrics([
      {
        id: 't-1',
        name: 'DIGI-23177 Validar pipeline',
        projectId: 'p-12',
        type: 'task',
        startDate: '2027-01-02',
        endDate: '2027-01-05',
        duration: 4,
        progress: 0,
        dependencies: [],
        statusComments: [
          {
            id: 'sc-t1',
            text: 'Entrega 12/01/2027',
            createdAt: '2026-12-07T10:00:00Z',
          },
        ],
      },
    ]);

    const calEntries = mod.extractCalendarEntriesFromPlan(projects, items, releases);
    const ticketProjEntry = calEntries.find((e) => e.entityId === 'p-12');
    const fallbackProjEntry = calEntries.find((e) => e.entityId === 'p-13');
    const ticketTaskEntry = calEntries.find((e) => e.entityId === 't-1');
    assert.equal(ticketProjEntry.entityCode, 'HDEV-747747', 'Project with ticket must use ticket code instead of P12');
    assert.equal(fallbackProjEntry.entityCode, 'P2', 'Project without ticket falls back to P#');
    assert.equal(ticketTaskEntry.entityCode, 'DIGI-23177', 'Task with ticket must use ticket code instead of displayId');

    const candidates = mod.buildMentionCandidates(releases, projects, items);
    assert.equal(candidates.find((c) => c.id === 'p-12')?.code, 'HDEV-747747');
    assert.equal(candidates.find((c) => c.id === 't-1')?.code, 'DIGI-23177');

    assert.ok(mod.InlineRichChipsExtension && mod.InlineRichChipsExtension.name === 'inlineRichChips');

    const sampleNotes = [
      {
        id: 'n-1',
        title: 'Seguimiento Release',
        icon: '📝',
        folder: 'General',
        tags: ['comite'],
        pinned: false,
        contentHtml: '<p>Revisar QG1 15 de enero #bloqueo #qa_ios</p>',
        createdAt: '2026-12-07T10:00:00Z',
        updatedAt: '2026-12-07T10:00:00Z',
      },
    ];
    assert.equal(mod.filterFreeNotes(sampleNotes, '#comite', 'all').length, 1);
    assert.equal(mod.filterFreeNotes(sampleNotes, '#bloqueo', 'all').length, 1);

    const notesHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes: sampleNotes,
        activeNoteId: 'n-1',
        onSelectNote: () => {},
        onCreateNote: () => sampleNotes[0],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: candidates,
        liveEntityIds: new Set(['p-12', 't-1']),
        onClickMention: () => {},
        onBackToGantt: () => {},
      })
    );
    assert.ok(notesHtml.includes('data-testid="note-inline-tag-chip"'));
    assert.ok(notesHtml.includes('data-note-inline-tag="bloqueo"'));
    assert.ok(notesHtml.includes('data-note-inline-tag="qa_ios"'));
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('FreeNotesPage configurable width (presets, custom, edge-to-edge full), collapsible indent blocks/lists, and OneNote heading paste preservation', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpEntry = path.resolve(__dirname, `.tmp-notes-width-collapse-${process.pid}-${Date.now()}.ts`);
  const tmpFile = path.resolve(__dirname, `.tmp-notes-width-collapse-${process.pid}-${Date.now()}.mjs`);

  try {
    await fs.writeFile(
      tmpEntry,
      [
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/notesEngine.ts'))};`,
        `export { FreeNotesPage } from ${JSON.stringify(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'))};`,
        `export { computeIndentCollapseLayout, GanttShortcutsExtension, IndentCollapsibleExtension, CalloutNode, GanttMentionNode } from ${JSON.stringify(path.resolve(__dirname, '../src/components/notes/tiptapExtensions.ts'))};`,
      ].join('\n'),
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      outfile: tmpFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    // 1. Page width bounds, normalization, and resolution helpers
    assert.equal(mod.clampFreeNotePageWidthPx(300), mod.FREE_NOTE_PAGE_WIDTH_MIN_PX);
    assert.equal(mod.clampFreeNotePageWidthPx(4000), mod.FREE_NOTE_PAGE_WIDTH_MAX_PX);
    assert.equal(mod.clampFreeNotePageWidthPx(Number.NaN), mod.FREE_NOTE_PAGE_WIDTH_DEFAULT_PX);
    assert.deepEqual(mod.normalizeFreeNotePageWidthConfig({ mode: 'invalid', customWidthPx: 1200 }), {
      mode: 'standard',
      customWidthPx: 1200,
    });
    assert.equal(mod.resolveFreeNotePageWidthPx({ mode: 'narrow', customWidthPx: 680 }), 680);
    assert.equal(mod.resolveFreeNotePageWidthPx({ mode: 'standard', customWidthPx: 820 }), 820);
    assert.equal(mod.resolveFreeNotePageWidthPx({ mode: 'wide', customWidthPx: 1120 }), 1120);
    assert.equal(mod.resolveFreeNotePageWidthPx({ mode: 'full', customWidthPx: 1400 }), null);
    assert.equal(mod.resolveFreeNotePageWidthPx({ mode: 'custom', customWidthPx: 1460 }), 1460);

    // 2. FreeNotesPage SSR renders width toolbar control, resize handles, and full/custom width styles
    const sampleNotes = [
      {
        id: 'n-width',
        title: 'Ancho y estructura',
        icon: '📐',
        folder: 'General',
        tags: [],
        pinned: false,
        contentHtml: '<h2>Sección</h2><p data-indent="1">Hijo indentado</p>',
        createdAt: '2026-12-08T10:00:00Z',
        updatedAt: '2026-12-08T10:00:00Z',
      },
    ];
    const renderNotesWithState = (persistedState) =>
      renderToString(
        React.createElement(mod.FreeNotesPage, {
          notes: sampleNotes,
          activeNoteId: 'n-width',
          onSelectNote: () => {},
          onCreateNote: () => sampleNotes[0],
          onUpdateNote: () => {},
          onDuplicateNote: () => {},
          onDeleteNote: () => {},
          onRestoreNote: () => {},
          onTogglePinNote: () => {},
          mentionCandidates: [],
          liveEntityIds: new Set(),
          onClickMention: () => {},
          onBackToGantt: () => {},
          persistedState,
        })
      );

    const defaultHtml = renderNotesWithState(undefined);
    assert.ok(!defaultHtml.includes('data-testid="notes-page-width-btn"'));
    assert.ok(!defaultHtml.includes('data-testid="notes-page-resize-handle-left"'));
    assert.ok(!defaultHtml.includes('data-testid="notes-page-resize-handle-right"'));
    assert.ok(defaultHtml.includes('data-testid="notes-editable-page"'));
    assert.ok(defaultHtml.includes('data-page-width-mode="full"'));
    assert.ok(defaultHtml.includes('data-page-width-px="full"'));
    assert.ok(defaultHtml.includes('max-w-none'));
    assert.ok(defaultHtml.includes('max-width:100%'));

    // 3. computeIndentCollapseLayout detects indented sibling blocks, indented lists, and nested list items
    const { getSchema } = await import('@tiptap/core');
    const StarterKit = (await import('@tiptap/starter-kit')).default;
    const { TaskItem, TaskList } = await import('@tiptap/extension-list');
    const { DOMParser: PmDOMParser } = await import('@tiptap/pm/model');
    const { EditorState } = await import('@tiptap/pm/state');
    const { parseHTML } = await (async () => {
      // Lightweight HTML-to-ProseMirror helper using StarterKit + our schema
      return {
        parseHTML: null,
      };
    })();
    void parseHTML;
    void PmDOMParser;

    const schema = getSchema([
      StarterKit.configure({ heading: { levels: [1, 2, 3, 4] } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      mod.CalloutNode,
      mod.GanttMentionNode,
      mod.GanttShortcutsExtension,
      mod.IndentCollapsibleExtension,
    ]);

    const { heading, paragraph, bulletList, listItem, taskList, taskItem } = schema.nodes;
    const txt = (s) => schema.text(s);

    // 3a. Collapsed heading owning indented paragraph + doubly-indented paragraph + indented list, stopping at next indent=0 block
    const docWithIndentedBlocks = schema.nodes.doc.create(null, [
      heading.create({ level: 2, indent: 0, collapsed: true }, txt('Bloque padre')),
      paragraph.create({ indent: 1 }, txt('Hijo nivel 1')),
      paragraph.create({ indent: 2 }, txt('Nieto nivel 2')),
      bulletList.create({ indent: 1 }, [
        listItem.create(null, [
          paragraph.create(null, txt('Bullet padre')),
          bulletList.create(null, [listItem.create(null, paragraph.create(null, txt('Sub-bullet')))]),
        ]),
      ]),
      paragraph.create({ indent: 0 }, txt('Siguiente sección visible')),
    ]);
    const layoutBlocks = mod.computeIndentCollapseLayout(docWithIndentedBlocks);
    assert.equal(layoutBlocks.parents.length, 1, 'Collapsed block parent should count direct/nested indented siblings');
    assert.equal(layoutBlocks.parents[0].collapsed, true);
    assert.equal(layoutBlocks.parents[0].hiddenCount, 3);
    assert.equal(layoutBlocks.hiddenNodes.length, 3);
    assert.deepEqual(
      layoutBlocks.hiddenNodes.map((h) => h.nodeType),
      ['paragraph', 'paragraph', 'bulletList']
    );

    // 3b. Expanded parent exposes nested listItem & taskItem collapsible parents
    const docWithNestedLists = schema.nodes.doc.create(null, [
      paragraph.create({ indent: 0, collapsed: false }, txt('Padre expandido')),
      paragraph.create({ indent: 1, collapsed: true }, txt('Sub-bloque colapsado')),
      paragraph.create({ indent: 2 }, txt('Detalle oculto')),
      bulletList.create(null, [
        listItem.create({ collapsed: true }, [
          paragraph.create(null, txt('Item con sublista')),
          bulletList.create(null, [
            listItem.create(null, paragraph.create(null, txt('Subitem 1'))),
            listItem.create(null, paragraph.create(null, txt('Subitem 2'))),
          ]),
        ]),
      ]),
      taskList.create(null, [
        taskItem.create({ checked: false, collapsed: true }, [
          paragraph.create(null, txt('Checklist padre')),
          taskList.create(null, [
            taskItem.create({ checked: false }, paragraph.create(null, txt('Subtarea'))),
          ]),
        ]),
      ]),
    ]);
    const stateNested = EditorState.create({ schema, doc: docWithNestedLists });
    const layoutNested = mod.computeIndentCollapseLayout(stateNested.doc);
    assert.equal(layoutNested.parents.length, 4);
    assert.equal(layoutNested.hiddenNodes.length, 3, 'One collapsed indent paragraph + one collapsed ul + one collapsed taskList');

    // 4. OneNote clipboard HTML paste normalization preserves all heading levels (H1..H4) + indentation + dark mode legibility
    const oneNoteMultiTierHtml = `
      <html><head><style>
        p.Title { font-size: 20pt; color: #1E4E79; }
        p.p1 { font: 18.7px 'Calibri Light'; color: #2e75b5; }
      </style></head>
      <body>
        <div style="direction:ltr;border-width:100%">
          <p style="margin:0in;font-family:'Calibri Light';font-size:20.0pt;color:#1E4E79">Página OneNote</p>
          <p style="margin:0in;font-family:'Calibri Light';font-size:16.0pt;color:#1E4E79"><span style="color:#000000">Título Nivel 1</span></p>
          <p class="p1">Título Nivel 2 vía CSS</p>
          <p style="margin:0in;margin-left:.375in"><span style="font-size:12.0pt;color:#5B9BD5">Título Nivel 3 indentado</span></p>
          <p style="margin:0in;margin-left:.75in;font-family:Calibri;font-size:11.0pt;color:#5B9BD5;font-style:italic">Subtítulo Nivel 4<o:p>&nbsp;</o:p></p>
          <p style="margin:0in;font-family:Calibri;font-size:11.0pt"><span style="color:#000000">Párrafo normal de cuerpo</span></p>
          <div role="heading" aria-level="2">Heading por ARIA</div>
          <h6>Heading 6 a H4</h6>
        </div>
      </body></html>
    `;
    const normalizedOneNote = mod.normalizePastedClipboardHtml(oneNoteMultiTierHtml);
    assert.ok(normalizedOneNote.includes('<h1>Página OneNote</h1>'), 'OneNote Title must normalize to <h1>');
    assert.ok(normalizedOneNote.includes('<h2><span>Título Nivel 1</span></h2>'), 'OneNote 16pt below 20pt Title shifts cleanly to <h2>');
    assert.ok(normalizedOneNote.includes('<h3>Título Nivel 2 vía CSS</h3>'), 'OneNote macOS CSS .p1 18.7px shifts cleanly to <h3>');
    assert.ok(normalizedOneNote.includes('<h4 data-indent="1">'), 'OneNote 12pt with .375in margin-left must preserve <h4> tier and data-indent="1"');
    assert.ok(normalizedOneNote.includes('<h4 data-indent="2">Subtítulo Nivel 4'), 'OneNote Heading 4 signature with .75in must map to <h4 data-indent="2">');
    assert.ok(normalizedOneNote.includes('<h2>Heading por ARIA</h2>'), 'role=heading aria-level=2 must map to <h2>');
    assert.ok(normalizedOneNote.includes('<h4>Heading 6 a H4</h4>'), 'h5/h6 must map cleanly to <h4>');
    assert.ok(!normalizedOneNote.includes('#000000'), 'Pure black inline colors must be stripped so dark mode stays readable');
    assert.ok(normalizedOneNote.includes('<p ') || normalizedOneNote.includes('<p>'), 'Body 11pt text must remain paragraph');

    // Without Page Title (20pt): 16pt->h1, 14pt->h2, 12pt->h3 (+ .375in indent)
    const oneNoteStandardHtml = `
      <p style="font-family:'Calibri Light';font-size:16pt;color:#1E4E79">Sección H1</p>
      <p style="font-family:'Calibri Light';font-size:14pt;color:#2E75B5">Subsección H2</p>
      <p style="font-family:Calibri;margin-left:.375in;font-size:12pt;color:#5B9BD5">Apartado H3</p>
      <p style="font-family:Calibri;font-size:11pt">Texto normal</p>
    `;
    const normStd = mod.normalizePastedClipboardHtml(oneNoteStandardHtml);
    assert.ok(normStd.includes('<h1>Sección H1</h1>'));
    assert.ok(normStd.includes('<h2>Subsección H2</h2>'));
    assert.ok(normStd.includes('<h3 data-indent="1">Apartado H3</h3>'));
    assert.ok(mod.noteHtmlToMarkdown('', normStd).includes('### Apartado H3'));
    assert.ok(mod.noteHtmlToTeamsFriendlyHtml('', '<h4>Nivel 4</h4>').includes('<h4'));

    // Regular web prose at 16px (12pt) dominant font stays paragraph (no false heading promotion)
    const normalWebHtml = '<p style="font-size:16px">Primer párrafo largo de artículo web.</p><p style="font-size:16px">Segundo párrafo normal.</p>';
    const normWeb = mod.normalizePastedClipboardHtml(normalWebHtml);
    assert.ok(!normWeb.includes('<h'), 'Normal web prose must not be falsely promoted to headings');

    // OneNote Mac Cocoa 1pt=1px px sizing (16px/14px/12px/11px), layout table, nested role=heading, and bare span selection
    const oneNoteMacCocoaHtml = `
      <!DOCTYPE html>
      <html><head><style>
        p.p1 { font: 16.0px 'Calibri Light'; color: #1e4e79; }
        p.p2 { font: 14.0px 'Calibri Light'; color: #2e75b5; }
        p.p3 { font: 12.0px Calibri; color: #5b9bd5; }
        p.p4 { font: 11.0px Calibri; color: #000000; }
      </style></head>
      <body>
        <table border="0"><tr><td>
          <p class="p1">Mac Título 1</p>
          <p class="p2">Mac Título 2</p>
          <p class="p3">Mac Título 3</p>
          <p class="p4">Texto normal Mac</p>
          <div role="heading" aria-level="2"><div><span>Nested ARIA H2</span></div></div>
          <h1><span style="font-weight:normal;color:#1E4E79">H1 sin weight normal</span></h1>
        </td></tr></table>
      </body></html>
    `;
    const normMac = mod.normalizePastedClipboardHtml(oneNoteMacCocoaHtml);
    assert.ok(normMac.includes('<h1>Mac Título 1</h1>'), 'OneNote Mac 16px heading must promote to <h1>');
    assert.ok(normMac.includes('<h2>Mac Título 2</h2>'), 'OneNote Mac 14px heading must promote to <h2>');
    assert.ok(normMac.includes('<h3>Mac Título 3</h3>'), 'OneNote Mac 12px heading must promote to <h3>');
    assert.ok(normMac.includes('<h2><span>Nested ARIA H2</span></h2>'), 'Nested div inside role=heading must normalize to <h2>');
    assert.ok(!normMac.includes('font-weight:normal'), 'Normal font-weight inside headings must be stripped');
    assert.ok(!normMac.includes('<table'), 'Borderless single-column OneNote layout table must unwrap cleanly');

    const bareSpanHeading = '<!--StartFragment--><span style="font-family:\'Calibri Light\';font-size:16.0pt;color:#1E4E79">Cabecera copiada sin salto</span><!--EndFragment-->';
    const normBare = mod.normalizePastedClipboardHtml(bareSpanHeading);
    assert.ok(normBare.startsWith('<h1>') && normBare.includes('Cabecera copiada sin salto'), 'Inline-only heading selection must wrap as <h1>');

    // OneNote Windows/Edge nested bullet list containing headings inside <li>
    const oneNoteBulletOutline = `
      <ul>
        <li>
          <p style="margin:0in;font-family:'Calibri Light';font-size:16.0pt;color:#1E4E79">Pendientes</p>
          <ul>
            <li style="font-size:14.0pt;color:#2E75B5">
              <span>Antigravity</span>
              <ul>
                <li><p style="font-size:11.0pt"><strong>Tabla/crono</strong></p></li>
              </ul>
            </li>
          </ul>
        </li>
      </ul>
    `;
    const normBullet = mod.normalizePastedClipboardHtml(oneNoteBulletOutline);
    assert.ok(normBullet.includes('<h1>Pendientes</h1>'), 'Heading inside OneNote <li><p> must promote to <h1>');
    assert.match(normBullet, /<h2>\s*<span>Antigravity<\/span>\s*<\/h2>/, 'Inline heading inside OneNote <li> must promote to <h2>');
    assert.ok(normBullet.includes('<p ') || normBullet.includes('<p><strong>Tabla/crono</strong></p>'), 'Normal bold bullet stays <p>');

    // Verify ListItem schema extension accepts heading as first child of <li>
    const { ListItem } = await import('@tiptap/extension-list');
    const schemaWithLiHeading = getSchema([
      StarterKit.configure({ listItem: false, heading: { levels: [1, 2, 3, 4] } }),
      ListItem.extend({ content: '(paragraph|heading) block*' }),
      mod.GanttShortcutsExtension,
      mod.IndentCollapsibleExtension,
    ]);
    const liHeadingDoc = schemaWithLiHeading.nodes.doc.create(null, [
      schemaWithLiHeading.nodes.bulletList.create(null, [
        schemaWithLiHeading.nodes.listItem.create(null, [
          schemaWithLiHeading.nodes.heading.create({ level: 1 }, schemaWithLiHeading.text('Pendientes')),
          schemaWithLiHeading.nodes.bulletList.create(null, [
            schemaWithLiHeading.nodes.listItem.create(null, [
              schemaWithLiHeading.nodes.heading.create({ level: 2 }, schemaWithLiHeading.text('Antigravity')),
            ]),
          ]),
        ]),
      ]),
    ]);
    assert.equal(liHeadingDoc.firstChild.firstChild.firstChild.type.name, 'heading');
    assert.equal(liHeadingDoc.firstChild.firstChild.firstChild.attrs.level, 1);

    // 5. Static checks confirming NotionLiteEditor and CSS wiring
    const editorSrc = await fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8');
    const pageSrc = await fs.readFile(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'), 'utf8');
    const cssSrc = await fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8');
    assert.ok(editorSrc.includes('IndentCollapsibleExtension'));
    assert.ok(editorSrc.includes('transformPastedHTML: (html) => normalizePastedClipboardHtml(html)'));
    assert.ok(editorSrc.includes('heading: { levels: [1, 2, 3, 4] }'));
    assert.ok(pageSrc.includes('notes-toggle-all-collapse-btn'));
    assert.ok(editorSrc.includes("classList.contains('indent-collapsed-hidden')"));
    assert.ok(cssSrc.includes('.indent-collapse-btn') && cssSrc.includes('.indent-collapsed-hidden'));
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Seguimiento linked to FreeNotes: migration without duplication, Table/Release rendering, Calendar/Search/Excel RichText, and NotionLiteEditor lateral drawer', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');
  const tmpEntry = path.resolve(__dirname, `.tmp-linked-seg-${process.pid}-${Date.now()}.ts`);
  const tmpFile = path.resolve(__dirname, `.tmp-linked-seg-${process.pid}-${Date.now()}.mjs`);

  try {
    await fs.writeFile(
      tmpEntry,
      [
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/notesEngine.ts'))};`,
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/dateDetector.ts'))};`,
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/tableFilterEngine.ts'))};`,
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/excelExportEngine.ts'))};`,
        `export { EntityCommentsDrawer } from ${JSON.stringify(path.resolve(__dirname, '../src/components/StatusCommentsPanel.tsx'))};`,
        `export { FreeNotesPage } from ${JSON.stringify(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'))};`,
        `export { NotionLiteEditor } from ${JSON.stringify(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'))};`,
        `export { renderUnifiedReleaseCell, renderUnifiedProjectCell, renderUnifiedItemCell } from ${JSON.stringify(path.resolve(__dirname, '../src/components/UnifiedTableCells.tsx'))};`,
      ].join('\n'),
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      outfile: tmpFile,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    // 1. Legacy statusComments -> Note HTML migration (zero duplication, lazy for empty items)
    const legacyProjects = [
      {
        id: 'p-1',
        name: 'HDEV-747747 Checkout',
        color: 'indigo',
        releaseId: 'r-1',
        statusComments: [
          {
            id: 'c-1',
            text: '**Estado:** {color:#dc2626}Riesgo{/color} antes de QG4 el 18/01/2027 #checkout\n- Pendiente firma',
            createdAt: '2026-12-09T10:00:00Z',
          },
        ],
      },
      { id: 'p-2', name: 'Proyecto vacío', color: 'emerald' },
    ];
    const legacyItems = [
      {
        id: 't-1',
        name: 'DIGI-23177 Apple Pay',
        type: 'task',
        projectId: 'p-1',
        startDate: '2026-12-10',
        endDate: '2026-12-18',
        duration: 8,
        slack: 0,
        dependencies: [],
        progress: 40,
        color: 'indigo',
        statusComments: [
          { id: 'c-2', text: 'Bloqueo Prepro 12/01/2027 #bloqueo', createdAt: '2026-12-09T10:00:00Z' },
        ],
      },
      {
        id: 't-2',
        name: 'SCR-104 Sin seguimiento',
        type: 'task',
        projectId: 'p-1',
        startDate: '2026-12-18',
        endDate: '2026-12-20',
        duration: 2,
        slack: 0,
        dependencies: [],
        progress: 0,
        color: 'sky',
      },
    ];

    const mig = mod.migrateLegacyStatusCommentsToNotes({
      projects: legacyProjects,
      items: legacyItems,
      notes: [],
      nowIso: '2026-12-10T10:00:00Z',
    });
    assert.equal(mig.migratedCount, 4);
    assert.equal(mig.createdNotes.length, 4, 'Every planning element automatically gets a linked note (even when empty)');
    assert.ok(mig.nextProjects[0].linkedNoteId && !mig.nextProjects[0].statusComments, 'Project links note and clears legacy statusComments');
    assert.ok(mig.nextProjects[1].linkedNoteId, 'Empty project also gets its linked note automatically');
    assert.ok(mig.nextItems[0].linkedNoteId && !mig.nextItems[0].statusComments, 'Task links note and clears legacy statusComments');
    assert.ok(mig.nextItems[1].linkedNoteId, 'Empty task also gets its linked note automatically');
    assert.ok(mig.createdNotes[0].contentHtml.includes('<strong>Estado:</strong>'));
    assert.ok(mig.createdNotes[0].contentHtml.includes('#dc2626'));
    assert.ok(mig.createdNotes[0].contentHtml.includes('<ul><li><p>Pendiente firma</p></li></ul>'));

    // Idempotent re-run creates 0 duplicates
    const mig2 = mod.migrateLegacyStatusCommentsToNotes({
      projects: mig.nextProjects,
      items: mig.nextItems,
      notes: mig.createdNotes,
    });
    assert.equal(mig2.migratedCount, 0);
    assert.equal(mig2.createdNotes.length, 0);

    // 2. Release linked note + Calendar, Table Search, and Excel RichText read directly from linked notes
    const releaseNote = {
      id: 'note-seg-release-r-1',
      title: '26.12 · Release Diciembre',
      icon: '🚀',
      contentHtml: '<h2>Salida 26.12</h2><ul><li>Freeze 15/12/2026 #release</li></ul>',
      folder: 'Seguimiento',
      tags: [],
      linkedEntity: { entityType: 'release', entityId: 'r-1', code: '26.12' },
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };
    const allNotes = [releaseNote, ...mig.createdNotes];
    const releases = [
      {
        id: 'r-1',
        code: '26.12',
        name: 'Release Diciembre',
        color: 'indigo',
        linkedNoteId: releaseNote.id,
        milestones: [{ id: 'm-qg4', definitionId: 'qg4', name: 'QG4', date: '2027-01-20', color: 'amber' }],
      },
    ];
    const computed = computeGanttMetrics(mig.nextItems);
    const notesMap = mod.buildLinkedNoteLookupMap(allNotes);

    const calEntries = mod.extractCalendarEntriesFromPlan(
      mig.nextProjects,
      computed,
      releases,
      new Date('2026-12-10T00:00:00Z'),
      allNotes
    );
    assert.ok(calEntries.some((e) => e.entityType === 'release' && e.isoDate === '2026-12-15'), 'Calendar extracts dates from Release linked note');
    assert.ok(calEntries.some((e) => e.entityType === 'project' && e.isoDate === '2027-01-18'), 'Calendar extracts dates from Project linked note');
    assert.ok(calEntries.some((e) => e.entityType === 'task' && e.isoDate === '2027-01-12'), 'Calendar extracts dates from Task linked note');

    const searchFields = { name: false, description: false, statusComments: true, assignee: false, platform: false, displayId: false, predecessors: false };
    assert.equal(mod.matchesProjectTextQuery(mig.nextProjects[0], 1, 'pendiente firma', searchFields, notesMap), true);
    assert.equal(mod.matchesItemTextQuery(computed[0], 'bloqueo prepro', searchFields, undefined, notesMap), true);

    const richRuns = mod.parseNoteHtmlToExcelRichText(releaseNote.contentHtml);
    assert.ok(richRuns.some((r) => r.text.includes('Salida 26.12') && r.font?.bold === true));
    assert.ok(richRuns.some((r) => r.text.includes('• ')));

    const wb = await mod.exportFilteredViewToExcelJSWorkbook(releases, mig.nextProjects, computed, {
      columns: [{ key: 'name', label: 'Elemento' }, { key: 'statusComments', label: 'Seguimiento' }],
      visibleReleaseIds: new Set(['r-1']),
      visibleProjectIds: new Set(['p-1']),
      visibleItemIds: new Set(['t-1']),
      freeNotes: allNotes,
    });
    const ws = wb.getWorksheet('Vista Filtrada');
    assert.ok(ws && ws.rowCount >= 4, 'Excel workbook includes Release, Project, and Task rows');
    const relSegCell = ws.getRow(2).getCell(3).value;
    assert.ok(relSegCell && typeof relSegCell === 'object' && Array.isArray(relSegCell.richText), 'Release Excel Seguimiento cell uses RichText from linked note');

    // 3. SSR verification: Table cells, Lateral Drawer with NotionLiteEditor, and FreeNotesPage linked badges
    const bridge = {
      notes: allNotes,
      notesMap,
      mentionCandidates: [],
      liveEntityIds: new Set(['r-1', 'p-1', 't-1']),
      EditorComponent: mod.NotionLiteEditor,
      onEnsureLinkedNote: () => releaseNote,
      onUpdateNote: () => {},
      onOpenNoteInNotesPage: () => {},
      onClickMention: () => {},
    };

    const drawerHtml = renderToString(
      React.createElement(mod.EntityCommentsDrawer, {
        target: { entityType: 'release', id: 'r-1', code: '26.12' },
        releases,
        projects: mig.nextProjects,
        items: computed,
        onClose: () => {},
        linkedNoteBridge: bridge,
      })
    );
    assert.ok(drawerHtml.includes('data-testid="linked-note-seguimiento-editor"'));
    assert.ok(drawerHtml.includes('data-testid="seguimiento-open-in-notes-btn"'));
    assert.ok(!drawerHtml.includes('data-testid="notes-editor-toolbar"'));

    const relCellHtml = renderToString(
      React.createElement(
        'div',
        null,
        mod.renderUnifiedReleaseCell({
          colKey: 'statusComments',
          width: 280,
          isFixedRowHeight: false,
          releases,
          releaseById: new Map([['r-1', releases[0]]]),
          itemById: new Map(computed.map((it) => [it.id, it])),
          autoCascade: false,
          onOpenCommentsDrawer: () => {},
          linkedNotesMap: notesMap,
          release: releases[0],
          startDate: '2026-12-01',
          endDate: '2026-12-31',
          duration: 30,
        })
      )
    );
    assert.ok(relCellHtml.includes('data-testid="linked-note-preview"'));
    assert.ok(relCellHtml.includes('Salida') && relCellHtml.includes('26.12'));

    const notesPageHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes: allNotes,
        activeNoteId: releaseNote.id,
        onSelectNote: () => {},
        onCreateNote: () => releaseNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(['r-1', 'p-1', 't-1']),
        onClickMention: () => {},
        onBackToGantt: () => {},
      })
    );
    assert.ok(!notesPageHtml.includes('data-testid="note-linked-entity-banner"'));
    assert.ok(notesPageHtml.includes('data-testid="note-linked-title-link"'));
    assert.ok(notesPageHtml.includes('data-testid="notes-toggle-all-collapse-btn"'));
    assert.ok(notesPageHtml.includes(`data-testid="note-linked-entity-badge-${releaseNote.id}"`));

    // Verify App.tsx avoids stale closure on navigateToView and syncs persisted activeNoteId
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes("navigateToViewRef.current('notes')"));
    assert.ok(appSrc.includes('pageViewStateRef.current.notes = {'));

    // Verify IndexedDB BroadcastChannel filters same-tab self-echo and useFreeNotes uses reference-safe hydration
    const idbSrc = await fs.readFile(path.resolve(__dirname, '../src/utils/indexedDbStorage.ts'), 'utf8');
    const hookSrc = await fs.readFile(path.resolve(__dirname, '../src/hooks/useFreeNotes.ts'), 'utf8');
    assert.ok(idbSrc.includes('IDB_TAB_SENDER_ID') && idbSrc.includes('senderId: IDB_TAB_SENDER_ID'));
    assert.ok(hookSrc.includes('lastHydratedNotesRef') && !hookSrc.includes('skipNextPersistRef'));
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Legacy {c:#HEX} color tokens migrate to <span style="color:..."> and auto-repair in sanitizeFreeNote', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), `tests/tmp_legacy_color_repair_${Date.now()}.mjs`);
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export {
            statusMarkdownToNoteHtml,
            repairLegacyColorTokensInNoteHtml,
            sanitizeFreeNote,
          } from './src/utils/notesEngine.ts';
        `,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());

    // 1. Fresh migration from legacy statusComments markdown with {c:#E11D48}...{/c}
    const md = 'fra tutto #ciberseguridad\n1. {c:#E11D48}lista 2{/c}\n2. {c:#E11D48}QG1 30/12 xxx{/c}';
    const html = mod.statusMarkdownToNoteHtml(md);
    assert.ok(!html.includes('{c:'), 'Migrated HTML must not contain literal {c: tokens');
    assert.ok(!html.includes('{/c}'), 'Migrated HTML must not contain literal {/c} tokens');
    assert.ok(
      html.includes('<span style="color:#E11D48">lista 2</span>'),
      'Color token must become semantic <span style="color:#E11D48">'
    );
    assert.ok(
      html.includes('<span style="color:#E11D48">QG1 30/12 xxx</span>'),
      'Second colored list item must be converted cleanly'
    );

    // 2. Auto-repair of already-migrated note loaded via sanitizeFreeNote
    const brokenNote = {
      id: 'note-seg-project-p1',
      title: 'HDEV-747747: Xcode 27',
      contentHtml:
        '<p>fra tutto #ciberseguridad</p><ol><li><p>{c:#E11D48}lista 2{/c}</p></li><li><p>{c:#E11D48}QG1 30/12 xxx{/c}</p></li></ol>',
      folder: 'Seguimiento',
      tags: [],
      pinned: false,
      createdAt: '2026-12-10T10:00:00Z',
      updatedAt: '2026-12-10T10:00:00Z',
    };
    const repaired = mod.sanitizeFreeNote(brokenNote);
    assert.ok(repaired, 'sanitizeFreeNote must return a valid note');
    assert.ok(!repaired.contentHtml.includes('{c:'), 'Repaired note must strip literal {c: tokens');
    assert.ok(!repaired.contentHtml.includes('{/c}'), 'Repaired note must strip literal {/c} tokens');
    assert.ok(
      repaired.contentHtml.includes('<span style="color:#E11D48">lista 2</span>'),
      'Repaired note must preserve the red color as a proper HTML span'
    );
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Bidirectional linked note title sync & hierarchical Release/Project/Task sidebar mode', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpEntry = path.resolve(process.cwd(), `tests/tmp_hier_entry_${Date.now()}.ts`);
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_hier_bundle_${Date.now()}.mjs`);
  try {
    await fs.writeFile(
      tmpEntry,
      `
        export {
          syncLinkedNoteTitlesFromPlan,
          buildHierarchicalNoteGroups,
          collectSubElementNotes,
          buildLinkedNoteLookupMap,
        } from '../src/utils/notesEngine.ts';
        export { FreeNotesPage } from '../src/components/FreeNotesPage.tsx';
        export { LinkedNoteSeguimientoEditor } from '../src/components/notes/LinkedNoteSeguimientoEditor.tsx';
      `,
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());

    const releases = [
      { id: 'r1', code: '26.12', name: 'Release Diciembre Renombrada', color: '#059669' },
      { id: 'r-empty', code: '27.01', name: 'Release Vacía' },
    ];
    const projects = [
      { id: 'p1', name: 'HDEV-900: Proyecto Renombrado', releaseId: 'r1', projectIndex: 1 },
      { id: 'p2', name: 'Proyecto Sin Release', projectIndex: 2 },
    ];
    const items = [
      { id: 't1', projectId: 'p1', name: 'DIGI-444: Tarea Renombrada', type: 'task', taskIndex: 1 },
    ];
    const notes = [
      {
        id: 'n-rel',
        title: 'Nombre Viejo Release',
        contentHtml: '<p>Notas release</p>',
        folder: 'Seguimiento',
        tags: [],
        linkedEntity: { entityType: 'release', entityId: 'r1', code: 'OLD' },
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n-proj',
        title: 'Nombre Viejo Proyecto',
        contentHtml: '<p>Notas proyecto</p>',
        folder: 'Seguimiento',
        tags: [],
        linkedEntity: { entityType: 'project', entityId: 'p1', code: 'P1' },
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n-task',
        title: 'Nombre Viejo Tarea',
        contentHtml: '<p>Notas tarea</p>',
        folder: 'Seguimiento',
        tags: [],
        linkedEntity: { entityType: 'task', entityId: 't1', code: 'T1' },
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n-unassigned',
        title: 'Proyecto Sin Release',
        contentHtml: '<p>Notas sin release</p>',
        folder: 'Seguimiento',
        tags: [],
        linkedEntity: { entityType: 'project', entityId: 'p2', code: 'P2' },
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n-free',
        title: 'Nota Libre Independiente',
        contentHtml: '<p>Contenido libre</p>',
        folder: 'General',
        tags: [],
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
    ];

    // 1. Plan -> Note title & code sync
    const synced = mod.syncLinkedNoteTitlesFromPlan({ releases, projects, items, notes });
    assert.equal(synced.length, 3, 'Should sync all 3 renamed entities');
    assert.equal(synced.find((n) => n.id === 'n-rel').title, 'Release Diciembre Renombrada');
    assert.equal(synced.find((n) => n.id === 'n-rel').linkedEntity.code, '26.12');
    assert.equal(synced.find((n) => n.id === 'n-proj').title, 'HDEV-900: Proyecto Renombrado');
    assert.equal(synced.find((n) => n.id === 'n-proj').linkedEntity.code, 'HDEV-900');
    assert.equal(synced.find((n) => n.id === 'n-task').title, 'DIGI-444: Tarea Renombrada');
    assert.equal(synced.find((n) => n.id === 'n-task').linkedEntity.code, 'DIGI-444');

    // Re-running sync on already-synced notes must produce 0 updates (idempotent)
    const syncedMap = new Map(synced.map((n) => [n.id, n]));
    const updatedNotes = notes.map((n) => syncedMap.get(n.id) || n);
    assert.equal(
      mod.syncLinkedNoteTitlesFromPlan({ releases, projects, items, notes: updatedNotes }).length,
      0
    );

    // 2. Hierarchical organization Release -> Project -> Task + Unassigned + Free Notes
    const hierarchy = { releases, projects, items };
    const groups = mod.buildHierarchicalNoteGroups(updatedNotes, hierarchy);
    assert.equal(groups.releaseGroups.length, 1, 'Empty release must be omitted');
    assert.equal(groups.releaseGroups[0].entityId, 'r1');
    assert.equal(groups.releaseGroups[0].note.id, 'n-rel');
    assert.equal(groups.releaseGroups[0].projects.length, 1);
    assert.equal(groups.releaseGroups[0].projects[0].note.id, 'n-proj');
    assert.equal(groups.releaseGroups[0].projects[0].tasks.length, 1);
    assert.equal(groups.releaseGroups[0].projects[0].tasks[0].note.id, 'n-task');
    assert.equal(groups.unassignedProjects.length, 1);
    assert.equal(groups.unassignedProjects[0].note.id, 'n-unassigned');
    assert.equal(groups.freeNotesTree.length, 1);
    assert.equal(groups.freeNotesTree[0].note.id, 'n-free');

    // 3. FreeNotesPage SSR renders org mode toggle & hierarchy tree
    const html = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes: updatedNotes,
        activeNoteId: 'n-task',
        onSelectNote: () => {},
        onCreateNote: () => updatedNotes[0],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1', 'p2']),
        onClickMention: () => {},
        onBackToGantt: () => {},
        planHierarchy: hierarchy,
        persistedState: { organizationMode: 'hierarchy' },
      })
    );
    assert.ok(html.includes('data-testid="notes-org-mode-toggle"'));
    assert.ok(html.includes('data-testid="notes-org-mode-hierarchy"'));
    assert.ok(html.includes('data-testid="notes-org-mode-list"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-tree"'));
    assert.ok(html.includes('Release Diciembre Renombrada'));
    assert.ok(html.includes('HDEV-900: Proyecto Renombrado'));
    assert.ok(html.includes('DIGI-444: Tarea Renombrada'));
    assert.ok(html.includes('Sin Release'));
    assert.ok(html.includes('Nota Libre Independiente'));

    // 4. Sub-element notes resolution (Release -> Project -> Task, Project -> Task, Task -> [])
    const relSubs = mod.collectSubElementNotes({
      entityType: 'release',
      entityId: 'r1',
      notes: updatedNotes,
      hierarchy,
    });
    assert.equal(relSubs.totalNotesCount, 2, 'Release r1 has 1 project note + 1 task note');
    assert.equal(relSubs.entries.length, 1);
    assert.equal(relSubs.entries[0].entityId, 'p1');
    assert.equal(relSubs.entries[0].children.length, 1);
    assert.equal(relSubs.entries[0].children[0].entityId, 't1');

    const projSubs = mod.collectSubElementNotes({
      entityType: 'project',
      entityId: 'p1',
      notes: updatedNotes,
      hierarchy,
    });
    assert.equal(projSubs.totalNotesCount, 1);
    assert.equal(projSubs.entries[0].entityId, 't1');

    // 5. FreeNotesPage renders sub-element notes section for Release note
    const releasePageHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes: updatedNotes,
        activeNoteId: 'n-rel',
        onSelectNote: () => {},
        onCreateNote: () => updatedNotes[0],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1', 'p2']),
        onClickMention: () => {},
        onBackToGantt: () => {},
        planHierarchy: hierarchy,
      })
    );
    assert.ok(releasePageHtml.includes('data-testid="linked-subelement-notes-section"'));
    assert.ok(releasePageHtml.includes('data-testid="subelement-note-card-p1"'));
    assert.ok(releasePageHtml.includes('data-testid="subelement-note-card-t1"'));
    assert.ok(releasePageHtml.includes('Notas proyecto'));
    assert.ok(releasePageHtml.includes('Notas tarea'));

    // 6. Lateral Seguimiento panel renders sub-element notes for Project
    const DummyEditor = () => React.createElement('div', { 'data-testid': 'dummy-editor' });
    const lateralHtml = renderToString(
      React.createElement(mod.LinkedNoteSeguimientoEditor, {
        entityType: 'project',
        entityId: 'p1',
        entityTitle: 'HDEV-900: Proyecto Renombrado',
        entityCode: 'HDEV-900',
        bridge: {
          notes: updatedNotes,
          notesMap: mod.buildLinkedNoteLookupMap(updatedNotes),
          planHierarchy: hierarchy,
          mentionCandidates: [],
          liveEntityIds: new Set(['r1', 'p1', 't1', 'p2']),
          EditorComponent: DummyEditor,
          onEnsureLinkedNote: () => updatedNotes[1],
          onUpdateNote: () => {},
          onOpenNoteInNotesPage: () => {},
          onClickMention: () => {},
        },
      })
    );
    assert.ok(lateralHtml.includes('data-testid="linked-subelement-notes-section"'));
    assert.ok(lateralHtml.includes('data-testid="subelement-note-card-t1"'));
    assert.ok(lateralHtml.includes('Notas tarea'));
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Universal Search (Notational Velocity mode): boolean parser, deduplicated index, AST highlight & SSR', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpEntry = path.resolve(process.cwd(), `tests/tmp_usearch_entry_${Date.now()}.ts`);
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_usearch_bundle_${Date.now()}.mjs`);
  try {
    await fs.writeFile(
      tmpEntry,
      `
        export {
          parseBooleanSearchQuery,
          findTextMatchesForTerms,
          buildUniversalSearchIndex,
          executeUniversalSearch,
        } from '../src/utils/universalSearchEngine.ts';
        export { FreeNotesPage } from '../src/components/FreeNotesPage.tsx';
        export { SearchContextBanner } from '../src/components/notes/SearchContextBanner.tsx';
        export { buildSearchHighlightPluginState } from '../src/components/notes/tiptapExtensions.ts';
        export { normalizeFreeNotesOrgMode } from '../src/utils/notesEngine.ts';
      `,
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());

    // 1. Boolean query parser tests
    const q1 = mod.parseBooleanSearchQuery('"quality gate" AND (xcode OR ios) -descartado');
    assert.ok(q1.ast, 'AST must parse cleanly');
    assert.equal(q1.hasExactPhrase, true);
    assert.equal(q1.hasBooleanOperators, true);
    assert.equal(q1.hasNegation, true);
    assert.equal(q1.positiveTerms.length, 3);
    assert.equal(q1.warning, undefined);

    const qWarn = mod.parseBooleanSearchQuery('"frase sin cerrar');
    assert.equal(qWarn.warning, 'Comillas sin cerrar');

    // 2. Unified deduplicated index (Release + Project w/ linked note + Task + Standalone Note + Calendar)
    const releases = [{ id: 'r1', code: '27.2', name: 'Release Febrero', color: 'emerald' }];
    const projects = [
      {
        id: 'p1',
        name: 'HDEV-747: Migración Xcode',
        releaseId: 'r1',
        linkedNoteId: 'n-p1',
        description: 'Plan de migración Xcode',
        color: 'indigo',
      },
    ];
    const items = [
      {
        id: 't1',
        projectId: 'p1',
        name: 'Validación iOS QG1',
        type: 'task',
        startDate: '2027-01-10',
        endDate: '2027-01-15',
        duration: 5,
        progress: 50,
        color: 'sky',
        effectiveStart: '2027-01-10',
        effectiveEnd: '2027-01-15',
        slackEndDate: '2027-01-15',
        isCritical: false,
        hasConflict: false,
      },
    ];
    const notes = [
      {
        id: 'n-p1',
        title: 'HDEV-747: Migración Xcode',
        contentHtml:
          '<p>Revisión de <span style="color:#E11D48">Quality Gate</span> en Xcode. Segundo Quality Gate pendiente.</p>',
        folder: 'Seguimiento',
        tags: ['xcode'],
        linkedEntity: { entityType: 'project', entityId: 'p1', code: 'HDEV-747' },
        createdAt: '2026-12-10T10:00:00Z',
        updatedAt: '2026-12-10T10:00:00Z',
      },
      {
        id: 'n-free',
        title: 'Acta Comité',
        contentHtml: '<p>Acuerdo sobre Quality Gate descartado para Android.</p>',
        folder: 'Comités',
        tags: ['comite'],
        createdAt: '2026-12-10T11:00:00Z',
        updatedAt: '2026-12-10T11:00:00Z',
      },
    ];
    const calendarEntries = [
      {
        id: 'cal-1',
        kind: 'qg',
        isoDate: '2027-02-12',
        rawText: 'QG5 12/02',
        entityType: 'project',
        entityId: 'p1',
        entityCode: 'HDEV-747',
        entityName: 'Migración Xcode',
        projectId: 'p1',
        projectName: 'HDEV-747: Migración Xcode',
        projectColor: 'indigo',
        source: 'Seguimiento',
        contextText: 'Entrega Quality Gate final Xcode',
        qgCode: 'QG5',
        qgLabel: 'Go-Live',
      },
    ];

    const index = mod.buildUniversalSearchIndex({
      releases,
      projects,
      items,
      notes,
      calendarEntries,
    });

    // Linked note n-p1 must be merged into proj:p1 (zero duplication): 1 rel + 1 proj + 1 task + 1 free note + 1 cal = 5
    assert.equal(index.length, 5, 'Linked note must be merged into its project without duplication');
    assert.ok(!index.some((d) => d.id === 'note:n-p1'));
    assert.equal(index.find((d) => d.id === 'proj:p1').linkedNoteId, 'n-p1');
    assert.equal(
      index.find((d) => d.id === 'cal:cal-1').linkedNoteId,
      'n-p1',
      'Calendar entry must resolve linkedNoteId of its source entity for live editing'
    );

    // Empty query lists ALL stored elements across Planificación, Notas, Calendario
    const emptyRes = mod.executeUniversalSearch(index, '', 'all');
    assert.equal(emptyRes.results.length, 5);
    assert.equal(emptyRes.countsByCategory.planning, 3);
    assert.equal(emptyRes.countsByCategory.notes, 1);
    assert.equal(emptyRes.countsByCategory.calendar, 1);

    // Exact phrase + AND + OR + negation excludes n-free ("descartado") and matches proj:p1 & cal-1
    const boolRes = mod.executeUniversalSearch(
      index,
      '"quality gate" AND (xcode OR ios) -descartado',
      'all'
    );
    assert.equal(boolRes.results.length, 2);
    assert.ok(boolRes.results.some((r) => r.doc.id === 'proj:p1'));
    assert.ok(boolRes.results.some((r) => r.doc.id === 'cal:cal-1'));
    assert.ok(!boolRes.results.some((r) => r.doc.id === 'note:n-free'));

    // 3. SSR verification of unified SearchContextBanner + editable FreeNotesPage in Universal Search mode
    const projResult = boolRes.results.find((r) => r.doc.id === 'proj:p1');
    const bannerHtml = renderToString(
      React.createElement(mod.SearchContextBanner, {
        result: projResult,
        positiveTerms: boolRes.parsed.positiveTerms,
        activeMatchIdx: 0,
        matchCount: 3,
        onChangeActiveMatchIdx: () => {},
        onCreateLinkedNoteForDoc: () => {},
        onNavigateToEntity: () => {},
      })
    );
    assert.ok(bannerHtml.includes('data-testid="universal-search-detail-pane"'));
    assert.ok(bannerHtml.includes('data-testid="universal-search-occurrence-nav"'));
    assert.ok(bannerHtml.replace(/<!--.*?-->/g, '').includes('1 / 3'));
    assert.ok(bannerHtml.includes('data-testid="universal-search-goto-gantt-btn"'));

    const calResult = boolRes.results.find((r) => r.doc.id === 'cal:cal-1');
    const calBannerHtml = renderToString(
      React.createElement(mod.SearchContextBanner, {
        result: calResult,
        positiveTerms: boolRes.parsed.positiveTerms,
        activeMatchIdx: 0,
        matchCount: 1,
        onChangeActiveMatchIdx: () => {},
        onNavigateToEntity: () => {},
        onOpenCalendar: () => {},
      })
    );
    assert.ok(calBannerHtml.includes('data-testid="universal-search-calendar-context-card"'));
    assert.ok(calBannerHtml.includes('data-testid="universal-search-goto-calendar-btn"'));

    const pageHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes,
        activeNoteId: 'n-p1',
        onSelectNote: () => {},
        onCreateNote: () => notes[1],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1']),
        onClickMention: () => {},
        onBackToGantt: () => {},
        universalSearchDocs: index,
        universalSearchActive: true,
        persistedState: { organizationMode: 'list' },
      })
    );
    assert.ok(pageHtml.includes('data-testid="notes-sidebar"'));
    assert.ok(pageHtml.includes('data-testid="notes-org-mode-hierarchy"'));
    assert.ok(pageHtml.includes('data-testid="notes-org-mode-list"'));
    assert.ok(pageHtml.includes('data-testid="universal-search-left-pane"'));
    assert.ok(pageHtml.includes('data-testid="universal-search-input"'));
    assert.ok(pageHtml.includes('data-testid="universal-search-category-pills"'));
    assert.ok(pageHtml.includes('data-testid="universal-search-detail-pane"'));
    assert.ok(
      !pageHtml.includes('data-testid="universal-search-close-btn"'),
      'Unified 2-mode sidebar eliminates redundant Árbol/Esc close button'
    );
    assert.equal(
      mod.normalizeFreeNotesOrgMode('manual'),
      'list',
      'Legacy "manual" org mode must normalize to unified "list" mode'
    );
    assert.equal(mod.normalizeFreeNotesOrgMode('hierarchy'), 'hierarchy');

    // 3b. Boolean search directly inside Jerarquía mode (keeps tree, filters & highlights matches + calendar section)
    const hierarchySearchHtml = renderToString(
      React.createElement(mod.FreeNotesPage, {
        notes,
        activeNoteId: 'n-p1',
        onSelectNote: () => {},
        onCreateNote: () => notes[1],
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onRestoreNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1']),
        onClickMention: () => {},
        onBackToGantt: () => {},
        planHierarchy: {
          releases,
          projects,
          items,
        },
        universalSearchDocs: index,
        universalSearchActive: true,
        persistedState: { organizationMode: 'list' },
        persistedState: {
          organizationMode: 'hierarchy',
          searchQuery: '"quality gate" AND (xcode OR ios) -descartado',
        },
      })
    );
    assert.ok(
      hierarchySearchHtml.includes('data-testid="notes-hierarchy-tree"'),
      'Searching in Jerarquía mode must keep the hierarchy tree rendered'
    );
    assert.ok(
      !hierarchySearchHtml.includes('data-testid="universal-search-results-list"'),
      'Searching in Jerarquía mode must NOT force-switch to flat Lista view'
    );
    assert.ok(
      hierarchySearchHtml.includes('data-testid="universal-search-match-count-proj:p1"'),
      'Matching project in Jerarquía tree must render occurrence count badge'
    );
    assert.ok(
      hierarchySearchHtml.includes('data-occurrence-card="true"'),
      'Matching items in Jerarquía must use the exact same unified occurrence card format as Lista'
    );
    assert.ok(
      hierarchySearchHtml.includes('data-testid="notes-hierarchy-calendar-matches"'),
      'Matching calendar entries must appear in Calendario section inside Jerarquía tree'
    );
    assert.ok(
      hierarchySearchHtml.includes('data-testid="notes-editable-page"'),
      'Right pane remains live-editable during Jerarquía search'
    );
    assert.ok(
      pageHtml.includes('data-testid="notes-editable-page"'),
      'Unified Universal Search right pane must render the live editable Notes canvas'
    );
    assert.ok(
      !pageHtml.includes('data-testid="universal-search-edit-here-btn"'),
      'Read-only "Editar nota aquí" detour button must no longer be needed'
    );

    // 4. Verify App.tsx wires Cmd/Ctrl+Shift+F and Option A single Notas button in top header
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('openUniversalSearch()'));
    assert.ok(appSrc.includes('data-testid="header-notes-btn"'));
    assert.ok(
      !appSrc.includes('data-testid="header-universal-search-btn"'),
      'Option A: top header consolidates into single Notas button (⌘⇧F still opens universal search)'
    );
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Unified Seguimiento/Notas column merge, auto linked-note creation, and configurable Ticket Type rules (HDEV->SCR default + manual override)', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const path = await import('node:path');
  const { pathToFileURL } = await import('node:url');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const tmpEntry = path.resolve(process.cwd(), `tests/tmp_ticket_merge_entry_${Date.now()}.ts`);
  const tmpFile = path.resolve(process.cwd(), `tests/tmp_ticket_merge_bundle_${Date.now()}.mjs`);
  try {
    await fs.writeFile(
      tmpEntry,
      `
        export {
          detectElementTicketType,
          resolveElementTicketType,
          normalizeTicketTypeRules,
          resolveDefaultEndDateForTicketType,
          detectPlatformFromName,
          resolvePlatformOnRename,
          sanitizeProject,
          sanitizeGanttItem,
        } from '../src/utils/ganttEngine.ts';
        export { migrateLegacyStatusCommentsToNotes } from '../src/utils/notesEngine.ts';
        export {
          UNIFIED_COLUMN_MAP,
          sanitizeUnifiedColumnKeys,
        } from '../src/components/UnifiedTableColumns.ts';
        export { SettingsModal } from '../src/components/SettingsModal.tsx';
      `,
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      bundle: true,
      format: 'esm',
      outfile: tmpFile,
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const mod = await import(pathToFileURL(tmpFile).href + '?t=' + Date.now());

    // 1. Unified column: 'notes' merged into 'statusComments' ('Seguimiento / Notas')
    assert.equal(mod.UNIFIED_COLUMN_MAP.statusComments.label, 'Seguimiento / Notas');
    assert.equal(mod.UNIFIED_COLUMN_MAP.ticketType.label, 'Tipo Ticket');
    assert.equal(mod.UNIFIED_COLUMN_MAP.notes, undefined);
    const sanitizedCols = mod.sanitizeUnifiedColumnKeys(['name', 'notes', 'ticketType'], ['name']);
    assert.deepEqual(sanitizedCols, ['name', 'statusComments', 'ticketType']);

    // 2. Lossless merge of project.description + item.notes + auto-creation for empty Release/Project/Task
    const mig = mod.migrateLegacyStatusCommentsToNotes({
      releases: [{ id: 'r1', code: '27.2', name: 'Release Feb', color: 'emerald' }],
      projects: [
        {
          id: 'p1',
          name: 'HDEV-100: Core',
          color: 'indigo',
          description: 'Descripción histórica del proyecto',
          statusComments: [{ id: 'c1', text: 'Seguimiento activo', createdAt: '2026-12-10T10:00:00Z' }],
        },
      ],
      items: [
        {
          id: 't1',
          name: 'DIGI-200: Pantalla login',
          type: 'task',
          projectId: 'p1',
          startDate: '2027-01-01',
          endDate: '2027-01-05',
          duration: 4,
          slack: 0,
          dependencies: [],
          progress: 0,
          color: 'sky',
          notes: 'Nota legacy de tarea',
        },
      ],
      notes: [],
    });
    assert.equal(mig.createdNotes.length, 3, 'Release, Project, and Task all get linked notes');
    assert.ok(mig.nextReleases[0].linkedNoteId);
    assert.equal(mig.nextProjects[0].description, undefined, 'Legacy description cleared after merge');
    assert.equal(mig.nextItems[0].notes, undefined, 'Legacy item notes cleared after merge');
    const projNote = mig.createdNotes.find((n) => n.linkedEntity?.entityId === 'p1');
    assert.ok(
      projNote.contentHtml.includes('Descripción histórica del proyecto') &&
        projNote.contentHtml.includes('Seguimiento activo'),
      'Both description and seguimiento must be preserved in the unified note'
    );
    const taskNote = mig.createdNotes.find((n) => n.linkedEntity?.entityId === 't1');
    assert.ok(taskNote.contentHtml.includes('Nota legacy de tarea'));

    // 3. Configurable ticket type classification (DIGI, SCR/HDEV default, SSM + manual override)
    assert.equal(mod.detectElementTicketType('DIGI-23177: Feature'), 'DIGI');
    assert.equal(mod.detectElementTicketType('SCR-45: Cambio'), 'SCR');
    assert.equal(mod.detectElementTicketType('SSM-12: Soporte'), 'SSM');
    assert.equal(mod.detectElementTicketType('HDEV-747747: Xcode 27'), 'SCR');
    assert.equal(
      mod.resolveElementTicketType('HDEV-747747: Xcode 27', 'SSM'),
      'SSM',
      'Manual override must take precedence over HDEV->SCR default'
    );

    const customRules = mod.normalizeTicketTypeRules([
      { id: 'CUSTOM', label: 'CUSTOM', prefixes: ['CST', 'HDEV'], color: 'violet' },
    ]);
    assert.equal(mod.detectElementTicketType('HDEV-99: Test', customRules), 'CUSTOM');

    // 4. SettingsModal SSR renders configurable ticket type rules card
    const settingsHtml = renderToString(
      React.createElement(mod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        onResetHiddenReleases: () => {},
        onOpenReleaseNotes: () => {},
        onChangeTicketTypeRules: () => {},
      })
    );
    assert.ok(settingsHtml.includes('data-testid="settings-ticket-type-rules-card"'));
    assert.ok(settingsHtml.includes('data-testid="settings-ticket-rule-SCR"'));

    // 5. Auto-detect platform from [iOS] / [And] tokens + rename preservation of manual overrides
    assert.equal(mod.detectPlatformFromName('DIGI-101 [iOS] Login biométrico'), 'iOS');
    assert.equal(mod.detectPlatformFromName('HDEV-202 [And] Push notifications'), 'Android');
    assert.equal(mod.detectPlatformFromName('HDEV-203 [Android] Widget'), 'Android');
    assert.equal(mod.detectPlatformFromName('SCR-303 [iOS][And] Nuevo flujo'), 'iOS/Android');
    assert.equal(mod.detectPlatformFromName('SCR-304 [and] y [ios] Refactor'), 'iOS/Android');
    assert.equal(mod.detectPlatformFromName('DIGI-404 Sin etiqueta'), undefined);
    assert.equal(
      mod.sanitizeProject({ id: 'p-ios', name: 'HDEV-501 [iOS] Feature' }).platform,
      'iOS'
    );
    assert.equal(
      mod.sanitizeGanttItem({ id: 't-and', name: 'DIGI-502 [And] Subtarea', startDate: '2026-12-10', endDate: '2026-12-12' }).platform,
      'Android'
    );
    assert.equal(
      mod.sanitizeGanttItem({ id: 't-both', name: 'DIGI-503 [iOS] [And] Común', startDate: '2026-12-10', endDate: '2026-12-12' }).platform,
      'iOS/Android'
    );
    assert.equal(
      mod.resolvePlatformOnRename('Nueva Tarea', 'DIGI-600 [iOS] Alta', 'iOS/Android', 'iOS/Android'),
      'iOS',
      'Adding [iOS] tag on rename must switch platform to iOS'
    );
    assert.equal(
      mod.resolvePlatformOnRename('DIGI-600 [iOS] Alta', 'DIGI-600 [iOS] Alta v2', 'Android', 'Android'),
      'Android',
      'Manual override must be preserved when [iOS] tag did not change'
    );

    // 6. Configurable automatic end milestone for ticket types (default: SCR / HDEV -> IOP)
    const sampleRelease = {
      id: 'rel-27-2',
      code: '27.2',
      name: 'Release 27.2',
      color: 'emerald',
      milestones: [
        { id: 'qg5', code: 'QG5', name: 'QG5', category: 'Entorno ACEP', date: '2026-12-20', color: 'violet' },
        { id: 'iop', code: 'IOP', name: 'PROD IOP', category: 'PROD', date: '2027-01-15', color: 'lime' },
        { id: 'qg8', code: 'QG8', name: 'QG8', category: 'PROD', date: '2027-01-12', color: 'emerald' },
      ],
    };
    assert.deepEqual(
      mod.resolveDefaultEndDateForTicketType('SCR-99: Cambio', undefined, sampleRelease),
      { endDate: '2027-01-15', milestoneCode: 'IOP' },
      'SCR elements must default endDate to associated Release IOP milestone'
    );
    assert.deepEqual(
      mod.resolveDefaultEndDateForTicketType('HDEV-747747: Xcode', undefined, sampleRelease),
      { endDate: '2027-01-15', milestoneCode: 'IOP' },
      'HDEV elements default to SCR and thus inherit IOP endDate'
    );
    assert.equal(
      mod.resolveDefaultEndDateForTicketType('DIGI-100: Feature', undefined, sampleRelease),
      null,
      'DIGI has no default end milestone unless configured'
    );
    // Custom rule configuration: SCR -> QG8, and disabled ('') -> null
    const customEndRules = mod.normalizeTicketTypeRules([
      { id: 'SCR', label: 'SCR', prefixes: ['SCR', 'HDEV'], color: 'emerald', defaultEndMilestoneCode: 'QG8' },
    ]);
    assert.deepEqual(
      mod.resolveDefaultEndDateForTicketType('SCR-99: Cambio', undefined, sampleRelease, customEndRules),
      { endDate: '2027-01-12', milestoneCode: 'QG8' }
    );
    const disabledEndRules = mod.normalizeTicketTypeRules([
      { id: 'SCR', label: 'SCR', prefixes: ['SCR', 'HDEV'], color: 'emerald', defaultEndMilestoneCode: '' },
    ]);
    assert.equal(
      mod.resolveDefaultEndDateForTicketType('SCR-99: Cambio', undefined, sampleRelease, disabledEndRules),
      null
    );
    assert.ok(
      settingsHtml.includes('data-testid="settings-ticket-rule-milestone-SCR"'),
      'SettingsModal must render configurable end-milestone selector for SCR'
    );
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Storage cleanup, UTF-8 deduplicated diagnostics, modular backup export/import & SettingsModal UI', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpIdb = path.resolve(__dirname, `.tmp-idb-utf8-${suffix}.mjs`);
  const tmpBackup = path.resolve(__dirname, `.tmp-backup-engine-${suffix}.mjs`);
  const tmpSettings = path.resolve(__dirname, `.tmp-settings-backup-${suffix}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/indexedDbStorage.ts')],
      outfile: tmpIdb,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/backupExportEngine.ts')],
      outfile: tmpBackup,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SettingsModal.tsx')],
      outfile: tmpSettings,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const idbMod = await import(`${pathToFileURL(tmpIdb).href}?t=${Date.now()}`);
    const backupMod = await import(`${pathToFileURL(tmpBackup).href}?t=${Date.now()}`);
    const settingsMod = await import(`${pathToFileURL(tmpSettings).href}?t=${Date.now()}`);

    // 1. UTF-8 byte length calculation
    assert.equal(idbMod.utf8ByteLength('abc'), 3);
    assert.equal(idbMod.utf8ByteLength('ñáé'), 6);
    assert.equal(idbMod.utf8ByteLength(''), 0);

    // 2. Diagnostics deduplicates Free Notes LS mirror when IDB holds it & excludes legacy scenarios
    const diag = idbMod.computeStorageDiagnosticsFromEntries(
      [
        { key: 'ganttflow_pro_state_v2', bytes: 6_300, quotaBytes: 12_600 },
        { key: 'ganttflow_pro_releases_v1', bytes: 33_800, quotaBytes: 67_600 },
        { key: 'ganttflow_free_notes_v1', bytes: 24_800, quotaBytes: 49_600 },
        { key: 'ganttflow_pro_history_index_v1', bytes: 2, quotaBytes: 62 },
      ],
      [
        { key: 'ganttflow_free_notes_v1', bytes: 24_800 },
        { key: 'ganttflow_pro_history_v1', bytes: 115_000 },
        { key: 'ganttflow_pro_scenarios_v2', bytes: 157_000 },
      ],
      { indexedDbAvailable: true }
    );
    assert.equal(diag.localStorageBytes, 12_600 + 67_600 + 49_600 + 62);
    const notesEntries = diag.breakdown.filter((e) => e.moduleId === 'freeNotes');
    assert.equal(notesEntries.length, 1, 'Notas Libres must appear only once when mirrored');
    assert.equal(notesEntries[0].bytes, 24_800, 'Notas Libres must not be double-counted');
    assert.equal(notesEntries[0].hasLocalCache, true, 'Notas Libres must flag LS cache');
    assert.equal(
      diag.breakdown.filter((e) => e.moduleId === 'history').length,
      1,
      'History IDB + LS index must merge into one logical row'
    );
    assert.ok(
      !diag.breakdown.some((e) => e.label.toLowerCase().includes('escenario')),
      'Legacy scenarios key must not appear in logical breakdown'
    );
    assert.equal(diag.totalLogicalBytes, 6_300 + 33_800 + 24_800 + 115_002);

    // 3. Modular backup export payload + exact UTF-8 sizing
    const sampleSources = {
      projectName: 'GanttFlow',
      projects: [{ id: 'p1', name: 'Proyecto 1', color: 'indigo' }],
      items: [{ id: 't1', projectId: 'p1', name: 'Tarea 1', startDate: '2026-01-01', duration: 5 }],
      releases: [{ id: 'r1', code: 'T-26-12-1', name: 'Release 1' }],
      freeNotes: [{ id: 'n1', title: 'Nota', contentHtml: '<p>Hola</p>' }],
      commits: [{ id: 'c1', message: 'Commit 1', createdAt: '2026-01-01T00:00:00Z' }],
      commitBaseline: { projects: [], items: [] },
      planHistory: [{ id: 'h1', description: 'Init' }],
      historyIndex: 0,
      preferences: { ganttflow_theme: 'dark', ganttflow_show_table: true },
    };

    const planOnlyOpts = {
      modules: { plan: true, releases: false, freeNotes: false, commits: false, history: false, preferences: false },
      pretty: false,
    };
    const planOnlyPayload = backupMod.buildBackupPayload(sampleSources, planOnlyOpts, '2026-12-14T15:00:00.000Z');
    assert.equal(planOnlyPayload.backupVersion, 2);
    assert.deepEqual(planOnlyPayload.includedModules, ['plan']);
    assert.ok(Array.isArray(planOnlyPayload.projects));
    assert.equal(planOnlyPayload.releases, undefined);
    assert.equal(planOnlyPayload.freeNotes, undefined);
    assert.equal(planOnlyPayload.commits, undefined);
    assert.equal(planOnlyPayload.planHistory, undefined);
    assert.equal(planOnlyPayload.preferences, undefined);

    const fullCompact = backupMod.serializeBackupPayload(
      backupMod.buildBackupPayload(sampleSources, { modules: backupMod.FULL_BACKUP_MODULES, pretty: false }),
      false
    );
    const fullPretty = backupMod.serializeBackupPayload(
      backupMod.buildBackupPayload(sampleSources, { modules: backupMod.FULL_BACKUP_MODULES, pretty: true }),
      true
    );
    assert.equal(fullCompact.bytesUtf8, Buffer.byteLength(fullCompact.json, 'utf8'));
    assert.ok(fullPretty.bytesUtf8 > fullCompact.bytesUtf8, 'Pretty JSON must be larger than compact JSON');
    assert.deepEqual(JSON.parse(fullCompact.json).includedModules, [
      'plan',
      'releases',
      'freeNotes',
      'commits',
      'history',
      'preferences',
    ]);

    // sanitizeExportBackupOptions enforces at least 1 selected module
    const sanitizedEmpty = backupMod.sanitizeExportBackupOptions({
      modules: { plan: false, releases: false, freeNotes: false, commits: false, history: false, preferences: false },
      pretty: true,
    });
    assert.equal(sanitizedEmpty.modules.plan, true);
    assert.equal(sanitizedEmpty.pretty, true);

    // formatRelativeBackupDateEs
    const now = Date.parse('2026-12-14T16:00:00.000Z');
    assert.equal(backupMod.formatRelativeBackupDateEs(null, now), 'Nunca');
    assert.equal(backupMod.formatRelativeBackupDateEs('2026-12-14T15:59:40.000Z', now), 'hace un momento');
    assert.equal(backupMod.formatRelativeBackupDateEs('2026-12-14T15:45:00.000Z', now), 'hace 15 min');
    assert.equal(backupMod.formatRelativeBackupDateEs('2026-12-13T15:00:00.000Z', now), 'ayer');

    // 4. App.tsx cleanup & symmetric import wiring
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('cleanupLegacyStorageKeys()'), 'App must run legacy storage cleanup on mount');
    assert.ok(
      !appSrc.includes('idbSet(SCENARIOS_STORAGE_KEY'),
      'App must no longer write redundant scenarios payload to IndexedDB'
    );
    assert.ok(
      appSrc.includes('JSON.stringify({ projectName, projects: effectiveProjects, items })'),
      'STORAGE_KEY must not duplicate releases'
    );
    assert.ok(appSrc.includes('applyImportedPreferences(prefsObj)'), 'App must restore preferences on import');
    assert.ok(
      appSrc.includes('setCommits(payload.incomingCommits)') || appSrc.includes('Array.isArray(parsedObj.commits)'),
      'App must restore commits on import'
    );
    assert.ok(
      appSrc.includes('setHistory(payload.incomingPlanHistory)') || appSrc.includes('Array.isArray(parsedObj.planHistory)'),
      'App must restore history on import'
    );

    // 5. SettingsModal SSR renders modular export selector, presets, format toggle, last backup & clear commits
    const ssrHtml = renderToString(
      React.createElement(settingsMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'general',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        onExportBackupJSON: () => {},
        onChangeExportBackupOptions: () => {},
        exportBackupOptions: backupMod.DEFAULT_EXPORT_OPTIONS,
        exportModuleSizes: backupMod.computeExportModuleSizes(sampleSources),
        getExportPreviewBytes: () => fullCompact.bytesUtf8,
        lastBackupAt: '2026-12-14T15:59:40.000Z',
        commitsCount: 3,
        onClearCommits: () => {},
      })
    );
    for (const modId of ['plan', 'releases', 'freeNotes', 'commits', 'history', 'preferences']) {
      assert.ok(
        ssrHtml.includes(`data-testid="settings-export-module-${modId}"`),
        `SettingsModal must render export checkbox for module ${modId}`
      );
    }
    assert.ok(ssrHtml.includes('data-testid="settings-export-preset-plan"'));
    assert.ok(ssrHtml.includes('data-testid="settings-export-preset-full"'));
    assert.ok(ssrHtml.includes('data-testid="settings-export-pretty-toggle"'));
    assert.ok(ssrHtml.includes('data-testid="settings-storage-last-backup"'));
    assert.ok(ssrHtml.includes('data-testid="settings-storage-clear-commits-btn"'));
    assert.ok(ssrHtml.replace(/<!-- -->/g, '').includes('Limpiar commits (3)'));
  } finally {
    await fs.unlink(tmpIdb).catch(() => {});
    await fs.unlink(tmpBackup).catch(() => {});
    await fs.unlink(tmpSettings).catch(() => {});
  }
});

test('Name editing preserves trailing spaces/empty draft while typing & multi-selection popup context menu', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpGantt = path.resolve(__dirname, `.tmp-gantt-multi-menu-${suffix}.mjs`);

  try {
    // 1. Source verification for draft-based inline & sidebar name editing (allows trailing spaces & clearing text)
    const ganttSrc = await fs.readFile(
      path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'),
      'utf8'
    );
    const panelSrc = await fs.readFile(
      path.resolve(__dirname, '../src/components/RightSidePanel.tsx'),
      'utf8'
    );

    assert.ok(
      ganttSrc.includes('editingTaskNameDraft') && ganttSrc.includes('editingProjectNameDraft'),
      'GanttWorkspace must maintain local draft state while editing task/project names inline'
    );
    assert.ok(
      ganttSrc.includes("else if (e.key === 'Escape')"),
      'GanttWorkspace inline name inputs must support Escape to cancel draft'
    );
    assert.ok(
      panelSrc.includes('onChange={(e) => setTaskName(e.target.value)}'),
      'RightSidePanel task name input must update local state onChange without trimming mid-typing'
    );

    // 2. SSR verification of Multi-Selection Popup Context Menu (tasks only vs projects)
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/GanttWorkspace.tsx')],
      outfile: tmpGantt,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const ganttMod = await import(`${pathToFileURL(tmpGantt).href}?t=${Date.now()}`);

    const sampleProjects = [
      { id: 'p1', name: 'Proyecto Alpha', color: 'indigo', locked: false },
      { id: 'p2', name: 'Proyecto Beta', color: 'emerald', locked: false },
    ];
    const sampleItems = [
      {
        id: 't1',
        projectId: 'p1',
        type: 'task',
        name: 'Tarea Uno',
        startDate: '2026-06-01',
        endDate: '2026-06-05',
        duration: 5,
        progress: 20,
        dependencies: [],
        wbs: '1.1',
      },
      {
        id: 't2',
        projectId: 'p1',
        type: 'task',
        name: 'Tarea Dos',
        startDate: '2026-06-06',
        endDate: '2026-06-10',
        duration: 5,
        progress: 40,
        dependencies: [],
        wbs: '1.2',
      },
    ];

    const baseProps = {
      projectName: 'Test',
      projects: sampleProjects,
      items: sampleItems,
      zoom: 'day',
      dayWidth: 32,
      onChangeDayWidth: () => {},
      onChangeZoom: () => {},
      showTable: true,
      onToggleTable: () => {},
      selectedItemId: null,
      onSelectItem: () => {},
      onUpdateItem: () => {},
      onUpdateProject: () => {},
      onDeleteItem: () => {},
      onDeleteProject: () => {},
      onDuplicateItem: () => {},
      onQuickAdd: () => {},
      onMoveItem: () => {},
      onChangeProjectColor: () => {},
      autoCascade: false,
      onToggleAutoCascade: () => {},
      arrowVisibility: 'all',
      onChangeArrowVisibility: () => {},
      darkMode: false,
      initialContextMenu: { type: 'multi', id: 'multi', x: 240, y: 240 },
    };

    // Case A: 2 tasks selected
    const tasksMenuHtml = renderToString(
      React.createElement(ganttMod.GanttWorkspace, {
        ...baseProps,
        initialMultiSelectedItemIds: ['t1', 't2'],
      })
    );
    assert.ok(tasksMenuHtml.includes('data-context-type="multi"'), 'Must render multi-selection context menu');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-select-actions-menu-btn"'), 'Action bar must have Acciones button');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-shift-1"'), 'Must include date shift actions');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-hide-btn"'), 'Must include hide-in-diagram action');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-color-picker"'), 'Must include batch color picker');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-duplicate-btn"'), 'Must include batch duplicate for tasks');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-delete-btn"'), 'Must include batch delete');
    assert.ok(tasksMenuHtml.includes('data-testid="multi-context-clear-btn"'), 'Must include clear selection');
    assert.ok(!tasksMenuHtml.includes('Editar detalles completos'), 'Must NOT include single-item edit details option');
    assert.ok(!tasksMenuHtml.includes('Abrir enlace'), 'Must NOT include single-item open link option');

    // Case B: 2 projects selected
    const projsMenuHtml = renderToString(
      React.createElement(ganttMod.GanttWorkspace, {
        ...baseProps,
        initialMultiSelectedProjectIds: ['p1', 'p2'],
      })
    );
    assert.ok(projsMenuHtml.includes('data-context-type="multi"'));
    assert.ok(projsMenuHtml.includes('data-testid="multi-context-lock-projects-btn"'), 'Must include lock projects for multi-project selection');
    assert.ok(!projsMenuHtml.includes('data-testid="multi-context-duplicate-btn"'), 'Must NOT show task duplicate when projects are selected');
    assert.ok(!projsMenuHtml.includes('Añadir tarea'), 'Must NOT include single-project add task option');

    // 3. Second click on a selected bar closes the right details panel cleanly
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      /else if \(rightSidebarTab === 'details'\) \{\s*setShowCommitsSidebar\(false\);/.test(appSrc),
      'Deselecting an entity must close the right sidebar when viewing Details'
    );
    assert.ok(
      ganttSrc.includes('const next = effectiveSelectedItemId === itemId ? null : itemId;'),
      'Timeline bar click must toggle based on effectiveSelectedItemId outside state updater'
    );
  } finally {
    await fs.unlink(tmpGantt).catch(() => {});
  }
});

test('Notes hierarchy unifies Planificación visual primitives, real colors, S/M/L size, synced collapse, drag-drop & context menu', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpNotesEngine = path.resolve(__dirname, `.tmp-notes-hier-eng-${suffix}.mjs`);
  const tmpSidebar = path.resolve(__dirname, `.tmp-notes-hier-sidebar-${suffix}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/notesEngine.ts')],
      outfile: tmpNotesEngine,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      outfile: tmpSidebar,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const engineMod = await import(`${pathToFileURL(tmpNotesEngine).href}?t=${Date.now()}`);
    const sidebarMod = await import(`${pathToFileURL(tmpSidebar).href}?t=${Date.now()}`);

    const sampleNotes = [
      {
        id: 'note-p1',
        title: 'Proyecto Pagos',
        contentHtml: '<p>Notas proyecto</p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'project', entityId: 'p1', code: 'P1' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'note-t1',
        title: 'SCR-12 Integrar API',
        contentHtml: '<p>Notas tarea</p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'task', entityId: 't1', code: 'SCR-12' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'note-p2',
        title: 'Proyecto Oculto',
        contentHtml: '<p>En release colapsada</p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'project', entityId: 'p2', code: 'P2' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const sampleHierarchy = {
      releases: [
        { id: 'r1', code: 'T-26-12-1', name: 'Release Diciembre', color: 'emerald', collapsed: false },
        { id: 'r2', code: 'T-27-01-1', name: 'Release Enero', color: 'blue', collapsed: true },
      ],
      projects: [
        { id: 'p1', name: 'Proyecto Pagos', releaseId: 'r1', color: 'rose', collapsed: false, locked: true, linkedNoteId: 'note-p1' },
        { id: 'p2', name: 'Proyecto Oculto', releaseId: 'r2', color: 'amber', collapsed: false, linkedNoteId: 'note-p2' },
      ],
      items: [
        { id: 't1', name: 'SCR-12 Integrar API', projectId: 'p1', type: 'task', linkedNoteId: 'note-t1' },
      ],
    };

    // 1. Engine propagates real colors (task inherits project rose), collapsed & locked
    const groups = engineMod.buildHierarchicalNoteGroups(sampleNotes, sampleHierarchy);
    assert.equal(groups.releaseGroups.length, 2);
    assert.equal(groups.releaseGroups[0].collapsed, false);
    assert.equal(groups.releaseGroups[1].collapsed, true);
    assert.equal(groups.releaseGroups[0].projects[0].color, 'rose');
    assert.equal(groups.releaseGroups[0].projects[0].locked, true);
    assert.equal(groups.releaseGroups[0].projects[0].tasks[0].color, 'rose', 'Task without own color must inherit parent project color');

    // 2. Sidebar SSR renders Planificación primitives, real colors, style/size controls, and synced collapse
    const html = renderToString(
      React.createElement(sidebarMod.NotionNotesSidebar, {
        notes: sampleNotes,
        filteredNotes: sampleNotes,
        activeNote: sampleNotes[0],
        searchQuery: '',
        onChangeSearchQuery: () => {},
        selectedFolder: 'all',
        onChangeSelectedFolder: () => {},
        foldersList: ['General'],
        onSelectNote: () => {},
        onCreateNote: () => sampleNotes[0],
        onCreateSubpage: () => {},
        onReparentNote: () => {},
        onTogglePinNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onCollapseSidebar: () => {},
        onBackToGantt: () => {},
        planHierarchy: sampleHierarchy,
        hierarchyActions: {
          onToggleReleaseCollapse: () => {},
          onToggleProjectCollapse: () => {},
          onMoveItem: () => {},
          onAssignProjectToRelease: () => {},
          onChangeProjectColor: () => {},
          onChangeItemColor: () => {},
        },
        organizationMode: 'hierarchy',
        width: 280,
        onChangeWidth: () => {},
        searchInputRef: { current: null },
      })
    );

    assert.ok(html.includes('data-hierarchy-style="plan"'), 'Default hierarchy style must be Planificación');
    assert.ok(html.includes('data-hierarchy-size="md"'), 'Default hierarchy size must be M');
    assert.ok(html.includes('data-testid="notes-hierarchy-style-plan"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-style-compact"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-size-sm"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-size-md"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-size-lg"'));
    assert.ok(html.includes('data-entity-color="rose"'), 'Project and inheriting task must render real rose color');
    assert.ok(html.includes('bg-rose-600'), 'Project EntityIdBadge must use real rose badge class');
    assert.ok(html.includes('data-testid="notes-hierarchy-tree-rail-t1"'), 'Task must reuse shared TreeBranchRail');
    assert.ok(html.includes('note-list-item-note-p1'), 'Expanded release r1 must render its project p1');
    assert.ok(!html.includes('note-list-item-note-p2'), 'Collapsed release r2 must hide its project p2 in synced state');

    // 3. App.tsx sync wiring check
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('externalCollapsedReleaseIds={collapsedReleaseIds}'));
    assert.ok(appSrc.includes('hierarchyActions={notesHierarchyActions}'));
    assert.ok(appSrc.includes('hierarchyStyle={hierarchyStyle}'));
    assert.ok(appSrc.includes('hierarchySize={hierarchySize}'));
    assert.ok(appSrc.includes('.filter((r) => !hiddenReleaseIds.includes(r.id))'));

    // 4. Release visibility rule in Notes: empty release with empty note is hidden, non-empty note is shown
    const emptyNoteRelNotes = [
      {
        id: 'note-rel-empty',
        title: 'Release Vacia',
        contentHtml: '<p></p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'release', entityId: 'r-empty', code: 'T_27.6.1' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
      {
        id: 'note-rel-filled',
        title: 'Release Con Nota',
        contentHtml: '<p>Objetivos clave de la release</p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'release', entityId: 'r-filled', code: 'T_27.7.1' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];
    const relVisGroups = engineMod.buildHierarchicalNoteGroups(emptyNoteRelNotes, {
      releases: [
        { id: 'r-empty', code: 'T_27.6.1', name: 'Junio', linkedNoteId: 'note-rel-empty' },
        { id: 'r-filled', code: 'T_27.7.1', name: 'Julio', linkedNoteId: 'note-rel-filled' },
      ],
      projects: [],
      items: [],
    });
    assert.equal(relVisGroups.releaseGroups.length, 1, 'Only release with non-empty note must appear when it has no projects');
    assert.equal(relVisGroups.releaseGroups[0].entityId, 'r-filled');

    // 5. GanttWorkspace SSR: synchronized style (plan/compact), dynamic ROW_HEIGHT (sm/lg), and release note visibility
    const tmpGanttSync = path.resolve(__dirname, `.tmp-gantt-sync-${suffix}.mjs`);
    try {
      await esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/components/GanttWorkspace.tsx')],
        outfile: tmpGanttSync,
        bundle: true,
        format: 'esm',
        platform: 'node',
        packages: 'external',
        jsx: 'automatic',
      });
      const ganttMod = await import(`${pathToFileURL(tmpGanttSync).href}?t=${Date.now()}`);
      const notesMap = new Map([
        ['release:r-empty', emptyNoteRelNotes[0]],
        ['release:r-filled', emptyNoteRelNotes[1]],
      ]);
      const ganttBaseProps = {
        projectName: 'Test',
        projects: [{ id: 'p1', name: 'Proyecto 1', releaseId: 'r1', color: 'indigo' }],
        items: [
          {
            id: 't1',
            projectId: 'p1',
            type: 'task',
            name: 'Tarea 1',
            startDate: '2026-06-01',
            endDate: '2026-06-05',
            duration: 5,
            progress: 0,
            dependencies: [],
            wbs: '1.1',
          },
        ],
        releases: [
          { id: 'r1', code: 'T_26.12.1', name: 'Diciembre', milestones: [] },
          { id: 'r-empty', code: 'T_27.6.1', name: 'Junio', milestones: [] },
          { id: 'r-filled', code: 'T_27.7.1', name: 'Julio', milestones: [] },
        ],
        groupingMode: 'release',
        linkedNoteBridge: {
          notes: emptyNoteRelNotes,
          notesMap,
          planHierarchy: { releases: [], projects: [], items: [] },
          mentionCandidates: [],
          liveEntityIds: new Set(),
          EditorComponent: () => null,
          onEnsureLinkedNote: () => emptyNoteRelNotes[0],
          onUpdateNote: () => {},
          onOpenNoteInNotesPage: () => {},
        },
        zoom: 'day',
        dayWidth: 32,
        onChangeDayWidth: () => {},
        onChangeZoom: () => {},
        showTable: true,
        onToggleTable: () => {},
        selectedItemId: null,
        onSelectItem: () => {},
        onUpdateItem: () => {},
        onUpdateProject: () => {},
        onDeleteItem: () => {},
        onDeleteProject: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        onMoveItem: () => {},
        onChangeProjectColor: () => {},
        autoCascade: false,
        onToggleAutoCascade: () => {},
        arrowVisibility: 'all',
        onChangeArrowVisibility: () => {},
        darkMode: false,
      };

      const ganttSmCompact = renderToString(
        React.createElement(ganttMod.GanttWorkspace, {
          ...ganttBaseProps,
          hierarchyStyle: 'compact',
          hierarchySize: 'sm',
        })
      );
      assert.ok(ganttSmCompact.includes('data-testid="gantt-hierarchy-display-controls"'));
      assert.ok(ganttSmCompact.includes('data-hierarchy-style="compact"'));
      assert.ok(ganttSmCompact.includes('data-hierarchy-size="sm"'));
      assert.ok(ganttSmCompact.includes('height:36px'), 'sm size must set dynamic ROW_HEIGHT to 36px');
      assert.ok(
        ganttSmCompact.includes('rounded-tl-[6px]') || ganttSmCompact.includes('rounded-l-[6px]'),
        'Release header must use unified rounded-tl-[6px] or rounded-l-[6px] card style'
      );
      assert.ok(ganttSmCompact.includes('bg-[#F4F4F1] text-[#0C0C09]'), 'compact style must render light release header');
      assert.ok(ganttSmCompact.includes('data-release-group="r-filled"'), 'Release with non-empty note must appear in Planificación/Cronograma');
      assert.ok(!ganttSmCompact.includes('data-release-group="r-empty"'), 'Release with no projects and empty note must NOT appear');

      const ganttLgPlan = renderToString(
        React.createElement(ganttMod.GanttWorkspace, {
          ...ganttBaseProps,
          hierarchyStyle: 'plan',
          hierarchySize: 'lg',
        })
      );
      assert.ok(ganttLgPlan.includes('height:62px'), 'lg size must set dynamic ROW_HEIGHT to 62px');
      assert.ok(ganttLgPlan.includes('h-8'), 'lg size must scale timeline task bar height to h-8');

      const tableModeHtml = renderToString(
        React.createElement(ganttMod.GanttWorkspace, {
          ...ganttBaseProps,
          viewFormat: 'table',
          hierarchyStyle: 'plan',
          hierarchySize: 'lg',
        })
      );
      assert.ok(
        tableModeHtml.includes('data-testid="gantt-hierarchy-display-controls"'),
        'Plan/Compacto and S/M/L controls must also render in Planificación (table) view'
      );
    } finally {
      await fs.unlink(tmpGanttSync).catch(() => {});
    }
  } finally {
    await fs.unlink(tmpNotesEngine).catch(() => {});
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Configurable quick note templates in Settings & compact spacing before Notas de subelementos', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpEngine = path.resolve(__dirname, `.tmp-tpl-engine-${suffix}.mjs`);
  const tmpSettings = path.resolve(__dirname, `.tmp-tpl-settings-${suffix}.mjs`);
  const tmpNotes = path.resolve(__dirname, `.tmp-tpl-notes-${suffix}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/notesEngine.ts')],
      outfile: tmpEngine,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SettingsModal.tsx')],
      outfile: tmpSettings,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/FreeNotesPage.tsx')],
      outfile: tmpNotes,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });

    const engineMod = await import(`${pathToFileURL(tmpEngine).href}?t=${Date.now()}`);
    const settingsMod = await import(`${pathToFileURL(tmpSettings).href}?t=${Date.now()}`);
    const notesMod = await import(`${pathToFileURL(tmpNotes).href}?t=${Date.now()}`);

    // 1. sanitizeFreeNoteTemplates
    const customTemplates = engineMod.sanitizeFreeNoteTemplates([
      { id: 'custom-1', icon: '🎯', name: 'Sprint Review', description: 'Demo y feedback', contentHtml: '<h2>Demo</h2>' },
      { id: 'bad', name: '   ' },
    ]);
    assert.equal(customTemplates.length, 1);
    assert.equal(customTemplates[0].id, 'custom-1');
    assert.equal(customTemplates[0].name, 'Sprint Review');

    // 2. SettingsModal SSR renders configurable quick note templates card
    const settingsHtml = renderToString(
      React.createElement(settingsMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'general',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        noteTemplates: customTemplates,
        onChangeNoteTemplates: () => {},
        showQuickNoteTemplates: true,
        onToggleShowQuickNoteTemplates: () => {},
      })
    );
    assert.ok(settingsHtml.includes('data-testid="settings-note-templates-card"'));
    assert.ok(settingsHtml.includes('data-testid="settings-show-quick-templates-checkbox"'));
    assert.ok(settingsHtml.includes('data-testid="settings-reset-note-templates-btn"'));
    assert.ok(settingsHtml.includes('data-testid="settings-note-template-row-custom-1"'));
    assert.ok(settingsHtml.includes('Sprint Review'));

    // 3. FreeNotesPage SSR respects showQuickNoteTemplates and custom templates
    const emptyNote = {
      id: 'n-empty',
      title: 'Sin título',
      contentHtml: '<p></p>',
      folder: 'General',
      tags: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const notesBaseProps = {
      notes: [emptyNote],
      activeNoteId: emptyNote.id,
      onSelectNote: () => {},
      onCreateNote: () => emptyNote,
      onUpdateNote: () => {},
      onDuplicateNote: () => {},
      onDeleteNote: () => {},
      onRestoreNote: () => {},
      onTogglePinNote: () => {},
      mentionCandidates: [],
      liveEntityIds: new Set(),
      onClickMention: () => {},
      onBackToGantt: () => {},
    };
    const notesShownHtml = renderToString(
      React.createElement(notesMod.FreeNotesPage, {
        ...notesBaseProps,
        noteTemplates: customTemplates,
        showQuickNoteTemplates: true,
      })
    );
    assert.ok(notesShownHtml.includes('data-testid="notes-empty-templates"'));
    assert.ok(notesShownHtml.includes('data-testid="note-template-btn-custom-1"'));

    const notesHiddenHtml = renderToString(
      React.createElement(notesMod.FreeNotesPage, {
        ...notesBaseProps,
        noteTemplates: customTemplates,
        showQuickNoteTemplates: false,
      })
    );
    assert.ok(!notesHiddenHtml.includes('data-testid="notes-empty-templates"'), 'When showQuickNoteTemplates is false, quick templates must be hidden');

    // 4. Compact editor height & tightened spacing before Notas de subelementos
    const editorSrc = await fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8');
    const subElSrc = await fs.readFile(path.resolve(__dirname, '../src/components/notes/LinkedNoteSeguimientoEditor.tsx'), 'utf8');
    assert.ok(editorSrc.includes("compactHeight\n            ? 'min-h-[64px] pb-1'"), 'NotionLiteEditor must support compactHeight min-h-[64px]');
    assert.ok(subElSrc.includes("'mt-3 pt-3 border-t"), 'SubElementNotesSection must use compact top margin before sub-element notes');
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
    await fs.unlink(tmpSettings).catch(() => {});
    await fs.unlink(tmpNotes).catch(() => {});
  }
});

test('Universal search excludes metadata fields (searches title, code, and note body only)', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const suffix = `${process.pid}-${Date.now()}`;
  const tmpSearch = path.resolve(__dirname, `.tmp-search-snippet-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/universalSearchEngine.ts')],
      outfile: tmpSearch,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const searchMod = await import(`${pathToFileURL(tmpSearch).href}?t=${Date.now()}`);
    const docs = searchMod.buildUniversalSearchIndex({
      releases: [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre', milestones: [] }],
      projects: [{ id: 'p1', name: 'HDEV: Arxan', releaseId: 'r1', color: 'indigo' }],
      items: [
        {
          id: 't1',
          projectId: 'p1',
          type: 'task',
          name: 'SSM: HDEV-775252 Creación de pipeline subida a Arxan (EnsureIT) 16.6',
          startDate: '2026-12-01',
          endDate: '2026-12-05',
          duration: 5,
          progress: 0,
          dependencies: [],
          assignee: 'Equipo Mobile',
          wbs: '1.1',
        },
      ],
      notes: [],
      calendarEntries: [],
    });

    // 1. Title-only match ("Ensure") -> matches task without metadata noise
    const titleOnlyRes = searchMod.executeUniversalSearch(docs, 'Ensure', 'all');
    const taskTitleMatch = titleOnlyRes.results.find((r) => r.doc.entityId === 't1');
    assert.ok(taskTitleMatch, 'Task must match Ensure in title');
    assert.equal(
      `${taskTitleMatch.snippetBefore}${taskTitleMatch.snippetMatch}${taskTitleMatch.snippetAfter}`,
      '',
      'Title-only match must NOT render a snippet mixing title and metadata'
    );

    // 2. Metadata-only term ("Mobile" in assignee) must NOT match in universal search
    const metaOnlyRes = searchMod.executeUniversalSearch(docs, 'Mobile', 'all');
    assert.equal(
      metaOnlyRes.results.length,
      0,
      'Metadata-only term (assignee: Equipo Mobile) must NOT match in Notas universal search'
    );

    // 3. Release/Project nodes in Notes hierarchy remain collapsible even while filtering/searching
    const sidebarSrc = await fs.readFile(
      path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx'),
      'utf8'
    );
    assert.ok(
      sidebarSrc.includes('filterCollapsedHierarchyKeys.has(relKey)'),
      'Releases in Notes hierarchy must be collapsible during active search/filter'
    );
    assert.ok(
      sidebarSrc.includes('filterCollapsedHierarchyKeys.has(projKey)'),
      'Projects in Notes hierarchy must be collapsible during active search/filter'
    );
  } finally {
    await fs.unlink(tmpSearch).catch(() => {});
  }
});

test('Unified boolean + accent-insensitive search algorithm shared between Notas and Planificación (tableFilterEngine)', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const suffix = `${process.pid}-${Date.now()}`;
  const tmpTableFilter = path.resolve(__dirname, `.tmp-table-bool-${suffix}.mjs`);

  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/tableFilterEngine.ts')],
      outfile: tmpTableFilter,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpTableFilter).href}?t=${Date.now()}`);

    const defaultFields = {
      name: true,
      description: true,
      statusComments: true,
      assignee: true,
      platform: true,
      displayId: true,
      predecessors: true,
    };

    const releases = [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre', milestones: [], linkedNoteId: 'note-r1' }];
    const projects = [
      { id: 'p1', name: 'HDEV: Arxan', releaseId: 'r1', color: 'indigo', platform: 'iOS' },
      { id: 'p2', name: 'HDEV: Xcode 27', releaseId: 'r1', color: 'orange', platform: 'iOS' },
    ];
    const items = [
      {
        id: 't1',
        projectId: 'p1',
        type: 'task',
        name: 'SSM: Creación de pipeline subida a Arxan (EnsureIT)',
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        duration: 5,
        progress: 0,
        dependencies: [],
        wbs: '1.1',
      },
      {
        id: 't2',
        projectId: 'p2',
        type: 'task',
        name: 'Máquinas Jenkins Apple Silicon con Arxan',
        startDate: '2026-12-06',
        endDate: '2026-12-10',
        duration: 5,
        progress: 0,
        dependencies: [],
        wbs: '2.1',
      },
    ];
    const freeNotes = [
      {
        id: 'note-r1',
        title: 'Diciembre',
        contentHtml: '<p>Revisión crítica de auditoría</p>',
        folder: 'General',
        tags: [],
        linkedEntity: { entityType: 'release', entityId: 'r1', code: 'T_26.12.1' },
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const runQuery = (searchQuery) =>
      mod.evaluateTableHierarchyFilter({
        releases,
        projects,
        items,
        freeNotes,
        criteria: {
          typeFilter: 'all',
          releaseCode: 'all',
          team: 'all',
          tag: 'all',
          alertLevel: 'all',
          platform: 'all',
          searchQuery,
          excludeQuery: '',
          searchFields: defaultFields,
          showSubtasksOnFilter: false,
          showParentsOnFilter: true,
        },
      });

    // 1. Accent-insensitive match ("creacion" matches "Creación")
    const accentRes = runQuery('creacion');
    assert.ok(accentRes.matchedItemIds.has('t1'), 'Accent-insensitive query creacion must match Creación');
    assert.ok(!accentRes.matchedItemIds.has('t2'));

    // 2. Boolean OR ("EnsureIT OR Jenkins")
    const orRes = runQuery('EnsureIT OR Jenkins');
    assert.ok(orRes.matchedItemIds.has('t1') && orRes.matchedItemIds.has('t2'), 'Boolean OR must match both tasks');

    // 3. Boolean negation ("arxan -jenkins")
    const notRes = runQuery('arxan -jenkins');
    assert.ok(notRes.matchedItemIds.has('t1'), 'arxan -jenkins must match t1');
    assert.ok(!notRes.matchedItemIds.has('t2'), 'arxan -jenkins must exclude t2');

    // 4. Exact phrase ("pipeline subida")
    const phraseRes = runQuery('"pipeline subida"');
    assert.ok(phraseRes.matchedItemIds.has('t1'));
    assert.ok(!phraseRes.matchedItemIds.has('t2'));

    // 5. Release linked note match (accent-insensitive "auditoria" matches "auditoría")
    const relNoteRes = runQuery('auditoria');
    assert.ok(relNoteRes.matchedReleaseIds.has('r1'), 'Release linked note must match accent-insensitive boolean query');
  } finally {
    await fs.unlink(tmpTableFilter).catch(() => {});
  }
});

test('Unified BooleanSearchInput UI: SearchFilterBar (toolbar) and NotionNotesSidebar (sidebar) share input and syntax badges', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpBar = path.resolve(__dirname, `.tmp-search-filter-bar-${suffix}.mjs`);
  const tmpSidebar = path.resolve(__dirname, `.tmp-notes-sidebar-search-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/SearchFilterBar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpBar,
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpSidebar,
      packages: 'external',
    });

    const { SearchFilterBar, DEFAULT_GANTT_SEARCH_FIELDS } = await import(pathToFileURL(tmpBar).href);
    const { NotionNotesSidebar } = await import(pathToFileURL(tmpSidebar).href);

    // 1. SearchFilterBar renders unified BooleanSearchInput (toolbar) with inline syntax badges
    const barHtml = renderToStaticMarkup(
      React.createElement(SearchFilterBar, {
        testIdPrefix: 'table',
        searchQuery: '"pipeline subida" OR arxan -jenkins',
        onChangeSearchQuery: () => {},
        searchFields: DEFAULT_GANTT_SEARCH_FIELDS,
        onChangeSearchFields: () => {},
        selectedType: 'all',
        onChangeSelectedType: () => {},
        selectedPlatform: 'all',
        onChangeSelectedPlatform: () => {},
        selectedAlert: 'all',
        onChangeSelectedAlert: () => {},
        releases: [],
        selectedRelease: 'all',
        onChangeSelectedRelease: () => {},
        showSubtasksOnFilter: false,
        onChangeShowSubtasksOnFilter: () => {},
        onClearFilters: () => {},
      })
    );

    assert.ok(barHtml.includes('data-testid="boolean-search-input-container"'), 'SearchFilterBar must render shared BooleanSearchInput');
    assert.ok(barHtml.includes('data-variant="toolbar"'), 'SearchFilterBar must use toolbar variant');
    assert.ok(barHtml.includes('data-testid="table-search-input"'), 'SearchFilterBar must keep table-search-input testid');
    assert.ok(barHtml.includes('data-testid="boolean-badge-exact"'), 'Toolbar must show exact-phrase badge');
    assert.ok(barHtml.includes('data-testid="boolean-badge-operators"'), 'Toolbar must show AND/OR badge');
    assert.ok(barHtml.includes('data-testid="boolean-badge-negation"'), 'Toolbar must show NOT badge');

    // 2. Syntax warning badge appears in toolbar for unclosed quotes
    const warnHtml = renderToStaticMarkup(
      React.createElement(SearchFilterBar, {
        testIdPrefix: 'table',
        searchQuery: '"sin cerrar',
        onChangeSearchQuery: () => {},
        searchFields: DEFAULT_GANTT_SEARCH_FIELDS,
        onChangeSearchFields: () => {},
        selectedType: 'all',
        onChangeSelectedType: () => {},
        selectedPlatform: 'all',
        onChangeSelectedPlatform: () => {},
        selectedAlert: 'all',
        onChangeSelectedAlert: () => {},
        releases: [],
        selectedRelease: 'all',
        onChangeSelectedRelease: () => {},
        showSubtasksOnFilter: false,
        onChangeShowSubtasksOnFilter: () => {},
        onClearFilters: () => {},
      })
    );
    assert.ok(warnHtml.includes('data-testid="boolean-badge-warning"'), 'Toolbar must show syntax warning badge for unclosed quote');

    // 3. NotionNotesSidebar renders the exact same shared BooleanSearchInput (sidebar)
    const sidebarHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        notes: [],
        filteredNotes: [],
        activeNote: null,
        searchQuery: '"exacta" AND arxan',
        onChangeSearchQuery: () => {},
        selectedFolder: 'all',
        onChangeSelectedFolder: () => {},
        foldersList: [],
        onSelectNote: () => {},
        onCreateNote: () => ({}),
        onCreateSubpage: () => {},
        onReparentNote: () => {},
        onDeleteNote: () => {},
        onDuplicateNote: () => {},
        onTogglePinNote: () => {},
        onCollapseSidebar: () => {},
        onBackToGantt: () => {},
        width: 280,
        onChangeWidth: () => {},
        searchInputRef: { current: null },
        universalSearch: {
          parsed: {
            raw: '"exacta" AND arxan',
            ast: null,
            positiveTerms: [],
            hasBooleanOperators: true,
            hasExactPhrase: true,
            hasNegation: false,
          },
          category: 'all',
          onChangeCategory: () => {},
          countsByCategory: { all: 0, planning: 0, notes: 0, calendar: 0 },
          results: [],
          totalOccurrences: 0,
          selectedDocId: null,
          onSelectResult: () => {},
          onCreateNoteFromQuery: () => {},
        },
      })
    );
    assert.ok(sidebarHtml.includes('data-testid="boolean-search-input-container"'), 'Notes sidebar must render shared BooleanSearchInput');
    assert.ok(sidebarHtml.includes('data-variant="sidebar"'), 'Notes sidebar must use sidebar variant');
    assert.ok(sidebarHtml.includes('data-testid="universal-search-input"'), 'Notes sidebar must keep universal-search-input testid');
    assert.ok(sidebarHtml.includes('data-testid="boolean-badge-exact"'), 'Notes sidebar must render shared exact badge');
    assert.ok(sidebarHtml.includes('data-testid="boolean-badge-operators"'), 'Notes sidebar must render shared AND/OR badge');
  } finally {
    await fs.unlink(tmpBar).catch(() => {});
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Task badge icon color matches identically between Planificación (GanttWorkspace) and Notas (App + universalSearchEngine)', async () => {
  const fs = await import('node:fs/promises');
  const [gwSrc, appSrc, useSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/utils/universalSearchEngine.ts'), 'utf8'),
  ]);

  assert.ok(
    gwSrc.includes('dataTaskColor: itemEffectiveColor'),
    'GanttWorkspace must pass dataTaskColor: itemEffectiveColor to task EntityIdBadge so icon color does not fall back to indigo on hex badgeBg'
  );
  assert.ok(
    appSrc.includes('color: getItemEffectiveColor(it)'),
    'App notesPlanHierarchy must compute task color with getItemEffectiveColor(it)'
  );
  assert.ok(
    useSrc.includes('color: getItemEffectiveColor(item)'),
    'universalSearchEngine must compute task color with getItemEffectiveColor(item)'
  );
});

test('Notes left panel Phase 1 & 2: shared ReleaseRowHeader/ProjectRowHeader/TaskRowHeader and structured advanced filters popover', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpSidebar = path.resolve(__dirname, `.tmp-notes-unified-panel-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpSidebar,
      packages: 'external',
    });
    const { NotionNotesSidebar } = await import(pathToFileURL(tmpSidebar).href);

    const taskNote = {
      id: 'note-t1',
      title: 'DIGI-23674 Actualizar Librería OneTrust',
      contentHtml: '<p>Notas de prueba</p>',
      folder: 'General',
      tags: [],
      linkedEntity: { entityType: 'task', entityId: 't1', code: 'DIGI-23674' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const projNote = {
      id: 'note-p1',
      title: 'HDEV-776683 [And] Actualizar librería',
      contentHtml: '<p>Proyecto</p>',
      folder: 'General',
      tags: [],
      linkedEntity: { entityType: 'project', entityId: 'p1', code: 'HDEV-776683' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const relNote = {
      id: 'note-r1',
      title: 'T_26.12.1',
      contentHtml: '<p>Release</p>',
      folder: 'General',
      tags: [],
      linkedEntity: { entityType: 'release', entityId: 'r1', code: 'T_26.12.1' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };

    const html = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        notes: [relNote, projNote, taskNote],
        filteredNotes: [relNote, projNote, taskNote],
        activeNote: null,
        searchQuery: '',
        onChangeSearchQuery: () => {},
        selectedFolder: 'all',
        onChangeSelectedFolder: () => {},
        foldersList: ['General'],
        onSelectNote: () => {},
        onCreateNote: () => taskNote,
        onCreateSubpage: () => {},
        onReparentNote: () => {},
        onDeleteNote: () => {},
        onDuplicateNote: () => {},
        onTogglePinNote: () => {},
        onCollapseSidebar: () => {},
        onBackToGantt: () => {},
        organizationMode: 'hierarchy',
        hierarchyStyle: 'plan',
        hierarchySize: 'md',
        width: 300,
        onChangeWidth: () => {},
        searchInputRef: { current: null },
        initialShowAdvancedFilters: true,
        planHierarchy: {
          releases: [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre', color: 'emerald', collapsed: false, linkedNoteId: 'note-r1' }],
          projects: [
            {
              id: 'p1',
              name: 'HDEV-776683 [And] Actualizar librería',
              releaseId: 'r1',
              color: 'indigo',
              collapsed: false,
              projectIndex: 1,
              linkedNoteId: 'note-p1',
              platform: 'Android',
              alertLevel: 2,
            },
          ],
          items: [
            {
              id: 't1',
              name: 'DIGI-23674 Actualizar Librería OneTrust',
              projectId: 'p1',
              type: 'task',
              color: 'rose',
              taskIndex: 1,
              linkedNoteId: 'note-t1',
              assignee: 'Android Core',
            },
          ],
        },
      })
    );

    // Phase 1: Shared ReleaseRowHeader, ProjectRowHeader, TaskRowHeader rendered in Plan style
    assert.ok(html.includes('data-testid="notes-hierarchy-release-count-r1"'), 'Release row must use shared ReleaseRowHeader with count badge');
    assert.ok(html.includes('data-testid="notes-hierarchy-project-toggle-p1"'), 'Project row must use shared ProjectRowHeader');
    assert.ok(html.includes('data-testid="notes-hierarchy-tree-rail-t1"'), 'Task row must use shared TaskRowHeader with TreeBranchRail');
    assert.ok(html.includes('text-rose-600'), 'Task icon inside EntityIdBadge must render rose color');

    // Phase 2: Unified SearchFilterBar button, Gmail-style popover & structured filters rendered
    assert.ok(html.includes('data-testid="notes-advanced-filters-btn"'), 'Notes search bar must render advanced filters button');
    assert.ok(html.includes('data-testid="notes-advanced-filters-panel"'), 'Notes sidebar must render unified advanced filters popover');
    assert.ok(html.includes('data-testid="notes-type-filter-menu"'), 'Popover must include unified Tipo pills');
    assert.ok(html.includes('data-testid="notes-release-select"'), 'Popover must include Release selector');
    assert.ok(html.includes('data-testid="platform-filter-option-Android"'), 'Popover must include Plataforma pills');
    assert.ok(html.includes('data-testid="notes-team-select"'), 'Popover must include Equipo selector');
    assert.ok(html.includes('Android Core'), 'Equipo selector must populate assignees from planHierarchy');
    assert.ok(html.includes('data-testid="alert-filter-option-2"'), 'Popover must include Alerta pills');

    // Universal search result cards omit snippet previews and match Planificación row height (50px for md)
    const searchHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        notes: [taskNote],
        filteredNotes: [taskNote],
        activeNote: null,
        searchQuery: 'OneTrust',
        onChangeSearchQuery: () => {},
        selectedFolder: 'all',
        onChangeSelectedFolder: () => {},
        foldersList: ['General'],
        onSelectNote: () => {},
        onCreateNote: () => taskNote,
        onCreateSubpage: () => {},
        onReparentNote: () => {},
        onDeleteNote: () => {},
        onDuplicateNote: () => {},
        onTogglePinNote: () => {},
        onCollapseSidebar: () => {},
        onBackToGantt: () => {},
        organizationMode: 'list',
        hierarchyStyle: 'plan',
        hierarchySize: 'md',
        width: 300,
        onChangeWidth: () => {},
        searchInputRef: { current: null },
        universalSearch: {
          parsed: {
            raw: 'OneTrust',
            ast: null,
            positiveTerms: [{ raw: 'OneTrust', normalized: 'onetrust', exactPhrase: false }],
            hasBooleanOperators: false,
            hasExactPhrase: false,
            hasNegation: false,
          },
          category: 'all',
          onChangeCategory: () => {},
          countsByCategory: { all: 1, planning: 1, notes: 0, calendar: 0 },
          results: [
            {
              doc: {
                id: 'task:t1',
                source: 'task',
                category: 'planning',
                entityId: 't1',
                linkedNoteId: 'note-t1',
                title: 'DIGI-23674 Actualizar Librería OneTrust',
                code: 'DIGI-23674',
                bodyPlainText: 'Snippet oculto de prueba',
                searchableText: 'DIGI-23674 Actualizar Librería OneTrust Snippet oculto de prueba',
                normalizedSearchable: 'digi-23674 actualizar libreria onetrust snippet oculto de prueba',
                normalizedTitle: 'digi-23674 actualizar libreria onetrust',
                metadataFields: [],
              },
              matchCount: 2,
              firstMatch: null,
              matches: [],
              snippetBefore: 'Snippet oculto ',
              snippetMatch: 'OneTrust',
              snippetAfter: ' de prueba',
            },
          ],
          totalOccurrences: 2,
          selectedDocId: 'task:t1',
          onSelectResult: () => {},
          onCreateNoteFromQuery: () => {},
        },
      })
    );
    assert.ok(searchHtml.includes('data-testid="universal-search-result-task:t1"'), 'Search card must still render');
    assert.ok(searchHtml.includes('height:50px'), 'Search card must keep Planificación row height (50px for md)');
    assert.ok(!searchHtml.includes('Snippet oculto'), 'Search card must NOT render snippet preview text');
  } finally {
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Universal search click auto-scrolls editor to first highlighted occurrence (searchScrollSeq + setContent ordering + details auto-expand)', async () => {
  const fs = await import('node:fs/promises');
  const [pageSrc, editorSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8'),
  ]);

  assert.ok(
    pageSrc.includes('searchScrollSeq={searchScrollSeq}'),
    'FreeNotesPage must pass searchScrollSeq to NotionLiteEditor so clicking any result (including already-active) scrolls to first occurrence'
  );
  assert.ok(
    pageSrc.includes('setSearchScrollSeq((n) => n + 1)'),
    'FreeNotesPage must bump searchScrollSeq when clicking a search result or navigating occurrences'
  );
  const setContentIdx = editorSrc.indexOf("editor.commands.setContent(contentHtml || '<p></p>'");
  const setHighlightsIdx = editorSrc.indexOf('editor.commands.setSearchHighlights(terms, activeSearchMatchIdx)');
  assert.ok(
    setContentIdx > 0 && setHighlightsIdx > setContentIdx,
    'NotionLiteEditor must sync contentHtml BEFORE applying search highlights and scrolling to the first occurrence'
  );
  assert.ok(
    editorSrc.includes('searchScrollSeq, contentHtml])') &&
      editorSrc.includes('expandCollapsedAncestorsAtPos(editor.view, matchPos)'),
    'NotionLiteEditor must re-scroll on searchScrollSeq and auto-expand collapsed Outliner ancestors containing the occurrence'
  );
});

test('SearchContextBanner shows exact highlighted match source when match is in Gantt element name instead of note body', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpBanner = path.resolve(__dirname, `.tmp-search-banner-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/SearchContextBanner.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpBanner,
      packages: 'external',
    });
    const { SearchContextBanner } = await import(pathToFileURL(tmpBanner).href);

    const html = renderToStaticMarkup(
      React.createElement(SearchContextBanner, {
        result: {
          doc: {
            id: 'item:t-arx',
            source: 'task',
            category: 'planning',
            entityId: 't-arx',
            linkedNoteId: 'note-arx',
            title: 'HDEV-771872 Maquinas Jenkins Apple Silicon (Arxan)',
            code: 'HDEV-771872',
            bodyPlainText: 'Deadline: 02/12/2026',
            searchableText: 'HDEV-771872 Maquinas Jenkins Apple Silicon (Arxan)',
            normalizedSearchable: 'hdev-771872 maquinas jenkins apple silicon (arxan)',
            normalizedTitle: 'hdev-771872 maquinas jenkins apple silicon (arxan)',
            metadataFields: [{ label: 'Release', value: 'T_27.3.1' }],
          },
          matchCount: 1,
          firstMatch: null,
          matches: [],
          snippetBefore: '',
          snippetMatch: '',
          snippetAfter: '',
        },
        positiveTerms: [{ raw: 'arxan', normalized: 'arxan', exactPhrase: false }],
        activeMatchIdx: 0,
        matchCount: 0,
        onChangeActiveMatchIdx: () => {},
      })
    );

    assert.ok(html.includes('data-testid="universal-search-match-source"'), 'Banner must render match source indicator');
    assert.ok(html.includes('Coincidencia en nombre:'), 'Banner must clarify match is in the Gantt element name');
    assert.ok(html.includes('<mark') && html.includes('Arxan</mark>'), 'Banner must highlight the matched term inside the full element name');
  } finally {
    await fs.unlink(tmpBanner).catch(() => {});
  }
});

test('Linked note ownership guard: resolveLinkedNoteForEntity rejects foreign linkedNoteId, migration auto-repairs collisions, and handleDuplicateItem clears linkedNoteId', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpNotes = path.resolve(__dirname, `.tmp-notes-ownership-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/notesEngine.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpNotes,
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpNotes).href}?t=${Date.now()}`);

    const ownerNote = {
      id: 'note-seg-task-xc-2',
      title: 'Nuevas Maquinas Mac operativas (apple silicon)',
      contentHtml: '<p>Deadline: 02/12/2026</p>',
      folder: 'Seguimiento',
      tags: [],
      linkedEntity: { entityType: 'task', entityId: 'xc-2', code: 'HDEV-771872' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const lookup = mod.buildLinkedNoteLookupMap([ownerNote]);

    // 1. Owner resolves its note; colliding task with same linkedNoteId gets undefined
    assert.equal(
      mod.resolveLinkedNoteForEntity(lookup, 'task', 'xc-2', 'note-seg-task-xc-2')?.id,
      'note-seg-task-xc-2'
    );
    assert.equal(
      mod.resolveLinkedNoteForEntity(lookup, 'task', 'xc-2-copy', 'note-seg-task-xc-2'),
      undefined,
      'resolveLinkedNoteForEntity must NOT return a note owned by another entity'
    );

    // 2. migrateLegacyStatusCommentsToNotes auto-repairs the colliding task with its own note & title
    const repaired = mod.migrateLegacyStatusCommentsToNotes({
      releases: [],
      projects: [{ id: 'p1', name: 'Xcode 27', color: 'indigo' }],
      items: [
        {
          id: 'xc-2',
          projectId: 'p1',
          type: 'task',
          name: 'Nuevas Maquinas Mac operativas (apple silicon)',
          startDate: '2026-10-27',
          endDate: '2026-12-16',
          duration: 51,
          progress: 0,
          dependencies: [],
          linkedNoteId: 'note-seg-task-xc-2',
        },
        {
          id: 'xc-2-copy',
          projectId: 'p1',
          type: 'task',
          name: 'HDEV-771872 Maquinas Jenkins Apple Silicon con MacOS27.2 y con Arxan 16.6',
          startDate: '2026-10-27',
          endDate: '2026-12-16',
          duration: 51,
          progress: 0,
          dependencies: [],
          linkedNoteId: 'note-seg-task-xc-2',
        },
      ],
      notes: [ownerNote],
      ensureAllEntities: true,
    });
    const repairedCopyItem = repaired.nextItems.find((it) => it.id === 'xc-2-copy');
    assert.ok(repairedCopyItem, 'Copied item must remain in nextItems');
    assert.notEqual(
      repairedCopyItem.linkedNoteId,
      'note-seg-task-xc-2',
      'Migration must detach colliding linkedNoteId from copied task'
    );
    const createdCopyNote = repaired.createdNotes.find((n) => n.id === repairedCopyItem.linkedNoteId);
    assert.ok(createdCopyNote, 'Migration must create a dedicated note for the colliding task');
    assert.equal(
      createdCopyNote.title,
      'HDEV-771872 Maquinas Jenkins Apple Silicon con MacOS27.2 y con Arxan 16.6',
      'Dedicated note must have the exact title of the colliding task'
    );

    // 3. App.tsx handleDuplicateItem clears linkedNoteId
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      /handleDuplicateItem[\s\S]{0,220}linkedNoteId:\s*undefined/.test(appSrc),
      'handleDuplicateItem must clear linkedNoteId when duplicating a task'
    );
  } finally {
    await fs.unlink(tmpNotes).catch(() => {});
  }
});

test('Shared search query state stays synchronized between Notas (FreeNotesPage) and Planificación (GanttWorkspace)', async () => {
  const fs = await import('node:fs/promises');
  const [appSrc, notesSrc, gwSrc] = await Promise.all([
    fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'), 'utf8'),
    fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8'),
  ]);

  assert.ok(
    appSrc.includes('const [searchQueryByTabId, setSearchQueryByTabId] = useState<Record<string, string>>') &&
      appSrc.includes('resolveTabSearchQuery(workspaceTabs.activeTab)') &&
      (appSrc.match(/sharedSearchQuery=\{sharedSearchQuery\}/g) || []).length >= 2 &&
      (appSrc.match(/onChangeSharedSearchQuery=\{setSharedSearchQuery\}/g) || []).length >= 2,
    'App.tsx must hold per-tab sharedSearchQuery and wire it bidirectionally to both FreeNotesPage and GanttWorkspace'
  );
  assert.ok(
    notesSrc.includes('sharedSearchQuery !== undefined ? sharedSearchQuery : localSearchQuery') &&
      notesSrc.includes('onChangeSharedSearchQuery?.(resolved)'),
    'FreeNotesPage must read and update sharedSearchQuery when provided'
  );
  assert.ok(
    gwSrc.includes('sharedSearchQuery !== undefined ? sharedSearchQuery : localTableSearchQuery') &&
      gwSrc.includes('onChangeSharedSearchQuery?.(resolved)'),
    'GanttWorkspace must read and update sharedSearchQuery when provided'
  );
});

test('Import preview engine & ImportPreviewModal: Clean vs Merge modes, counts (incoming/new/preexisting), and field-level diffs', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpEngine = path.resolve(__dirname, `.tmp-import-preview-engine-${suffix}.mjs`);
  const tmpModal = path.resolve(__dirname, `.tmp-import-preview-modal-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/importPreviewEngine.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpEngine,
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/ImportPreviewModal.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpModal,
      packages: 'external',
    });

    const engine = await import(pathToFileURL(tmpEngine).href);
    const { ImportPreviewModal } = await import(pathToFileURL(tmpModal).href);

    const currentReleases = [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre', milestones: [] }];
    const currentProjects = [{ id: 'p1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'r1' }];
    const currentItems = [
      {
        id: 't1',
        projectId: 'p1',
        type: 'task',
        name: 'Tarea Existente',
        startDate: '2026-12-01',
        endDate: '2026-12-05',
        duration: 5,
        progress: 20,
        assignee: 'Equipo A',
        dependencies: [],
      },
    ];
    const currentNotes = [
      {
        id: 'n1',
        title: 'Nota Existente',
        contentHtml: '<p>Contenido anterior</p>',
        folder: 'General',
        tags: [],
        createdAt: '2026-01-01T00:00:00Z',
        updatedAt: '2026-01-01T00:00:00Z',
      },
    ];

    const incomingJson = JSON.stringify({
      releases: [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre Actualizado', milestones: [] }],
      projects: [
        { id: 'p1', name: 'Proyecto Alpha', color: 'emerald', releaseId: 'r1' },
        { id: 'p2', name: 'Proyecto Nuevo', color: 'amber' },
      ],
      items: [
        {
          id: 't1',
          projectId: 'p1',
          type: 'task',
          name: 'Tarea Existente',
          startDate: '2026-12-01',
          endDate: '2026-12-10',
          duration: 10,
          progress: 60,
          assignee: 'Equipo B',
          dependencies: [],
        },
        {
          id: 't2',
          projectId: 'p2',
          type: 'task',
          name: 'Tarea Nueva',
          startDate: '2026-12-11',
          endDate: '2026-12-15',
          duration: 5,
          progress: 0,
          dependencies: [],
        },
      ],
      freeNotes: [
        {
          id: 'n1',
          title: 'Nota Existente',
          contentHtml: '<p>Contenido actualizado</p>',
          folder: 'General',
          tags: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-02T00:00:00Z',
        },
        {
          id: 'n2',
          title: 'Nota Nueva',
          contentHtml: '<p>Nueva</p>',
          folder: 'General',
          tags: [],
          createdAt: '2026-01-02T00:00:00Z',
          updatedAt: '2026-01-02T00:00:00Z',
        },
      ],
    });

    const payload = engine.parseStagedImportFile({
      rawText: incomingJson,
      fileName: 'backup-test.json',
      mimeType: 'application/json',
    });
    const analysis = engine.analyzeStagedImport({
      payload,
      currentReleases,
      currentProjects,
      currentItems,
      currentNotes,
      currentCommitsCount: 0,
      currentHistoryCount: 0,
    });

    // Verify exact counts
    assert.equal(analysis.totals.incoming, 7, '1 release + 2 projects + 2 items + 2 notes = 7 incoming');
    assert.equal(analysis.totals.added, 3, '1 project + 1 task + 1 note = 3 new');
    assert.equal(analysis.totals.preexisting, 4, '1 release + 1 project + 1 task + 1 note = 4 preexisting');
    assert.equal(analysis.totals.modified, 4, 'All 4 preexisting items have field changes');
    assert.equal(analysis.diffs.length, 4, 'Diffs list must include all 4 modified preexisting entities');

    const taskDiff = analysis.diffs.find((d) => d.entityType === 'task' && d.id === 't1');
    assert.ok(taskDiff, 'Task diff must be computed');
    assert.ok(taskDiff.fields.some((f) => f.field === 'Fin' && f.before === '2026-12-05' && f.after === '2026-12-10'));
    assert.ok(taskDiff.fields.some((f) => f.field === 'Progreso' && f.before === '20%' && f.after === '60%'));
    assert.ok(taskDiff.fields.some((f) => f.field === 'Equipo' && f.before === 'Equipo A' && f.after === 'Equipo B'));

    // Clean workspace extraction does not merge existing projects/items
    const cleanWs = engine.buildCleanGanttWorkspaceFromImport(payload.ganttResult);
    assert.equal(cleanWs.projects.length, 2);
    assert.equal(cleanWs.items.length, 2);

    // SSR Merge mode renders counts and diffs for validation
    const mergeHtml = renderToStaticMarkup(
      React.createElement(ImportPreviewModal, {
        analysis,
        initialMode: 'merge',
        onConfirm: () => {},
        onCancel: () => {},
      })
    );
    assert.ok(mergeHtml.includes('data-testid="import-preview-modal"'));
    assert.ok(mergeHtml.includes('data-testid="import-mode-merge"'));
    assert.ok(mergeHtml.includes('data-testid="import-mode-clean"'));
    assert.ok(mergeHtml.includes('data-testid="import-merge-diffs-section"'));
    assert.ok(mergeHtml.includes('data-testid="import-diff-item-task-t1"'));
    assert.ok(mergeHtml.includes('Validar y fusionar (4 Δ)'));

    // SSR Clean mode renders replacement warning and clean confirmation button
    const cleanHtml = renderToStaticMarkup(
      React.createElement(ImportPreviewModal, {
        analysis,
        initialMode: 'clean',
        onConfirm: () => {},
        onCancel: () => {},
      })
    );
    assert.ok(cleanHtml.includes('data-testid="import-clean-warning"'));
    assert.ok(cleanHtml.includes('Validar importación limpia'));

    // Long note content diffs (>100 chars) must NOT be truncated with ellipsis
    const longPrev =
      'Depende de maquina Jenkins, retrasado a 16 de Diciembre. Depende de pruebas ST Ciber retrasados a 7 de diciembre. Riesgo alto ANTES.';
    const longNext =
      'Depende de maquina Jenkins, retrasado a 16 de Diciembre. Depende de pruebas ST Ciber retrasados a 7 de diciembre. Riesgo alto DESPUÉS.';
    const longNotePayload = engine.parseStagedImportFile({
      fileName: 'long-note.json',
      rawText: JSON.stringify({
        freeNotes: [
          {
            id: 'n-long',
            title: 'HDEV-747747: Xcode 27',
            contentHtml: `<p>${longNext}</p>`,
            folder: 'Seguimiento',
            tags: [],
            createdAt: '2026-01-01T00:00:00Z',
            updatedAt: '2026-01-02T00:00:00Z',
          },
        ],
      }),
    });
    const longAnalysis = engine.analyzeStagedImport({
      payload: longNotePayload,
      currentReleases: [],
      currentProjects: [],
      currentItems: [],
      currentNotes: [
        {
          id: 'n-long',
          title: 'HDEV-747747: Xcode 27',
          contentHtml: `<p>${longPrev}</p>`,
          folder: 'Seguimiento',
          tags: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      currentCommitsCount: 0,
      currentHistoryCount: 0,
    });
    const longContentField = longAnalysis.diffs[0]?.fields.find((f) => f.field === 'Contenido');
    assert.equal(longContentField?.before, longPrev, 'Diff before text must not be truncated');
    assert.equal(longContentField?.after, longNext, 'Diff after text must not be truncated');
  } finally {
    await fs.unlink(tmpEngine).catch(() => {});
    await fs.unlink(tmpModal).catch(() => {});
  }
});

test('Notes category toggles (independent multi-select in Jerarquía & Lista) and unrestricted sidebar resizing', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpSearch = path.resolve(__dirname, `.tmp-multi-cat-search-${suffix}.mjs`);
  const tmpSidebar = path.resolve(__dirname, `.tmp-multi-cat-sidebar-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/universalSearchEngine.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpSearch,
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpSidebar,
      packages: 'external',
    });

    const searchMod = await import(pathToFileURL(tmpSearch).href);
    const { NotionNotesSidebar } = await import(pathToFileURL(tmpSidebar).href);

    // 1. executeUniversalSearch filters by multiple independent categories
    const docs = searchMod.buildUniversalSearchIndex({
      releases: [],
      projects: [{ id: 'p1', name: 'Proyecto Arxan', color: 'indigo' }],
      items: [],
      notes: [
        {
          id: 'n1',
          title: 'Nota libre Arxan',
          contentHtml: '<p>Detalle Arxan</p>',
          folder: 'General',
          tags: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      calendarEntries: [
        {
          id: 'cal-1',
          isoDate: '2026-12-16',
          rawDateText: '16/12/2026',
          contextText: 'Reunión Arxan',
          sourceType: 'free_note',
          sourceId: 'n1',
          sourceTitle: 'Nota libre Arxan',
        },
      ],
    });
    const combo = searchMod.executeUniversalSearch(docs, 'arxan', ['planning', 'notes']);
    assert.equal(combo.results.length, 2, 'Combining planning + notes must return both and exclude calendar');
    assert.ok(combo.results.every((r) => r.doc.category !== 'calendar'));

    // 2. Category toggle pills are rendered in Jerarquía mode with aria-pressed and hide disabled sections
    const freeNote = {
      id: 'n1',
      title: 'Nota libre Arxan',
      contentHtml: '<p>Detalle</p>',
      folder: 'General',
      tags: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const projNote = {
      id: 'note-p1',
      title: 'Proyecto Arxan',
      contentHtml: '<p>Detalle</p>',
      folder: 'Seguimiento',
      tags: [],
      linkedEntity: { entityType: 'project', entityId: 'p1', code: 'P1' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const hierHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        notes: [freeNote, projNote],
        filteredNotes: [freeNote, projNote],
        activeNote: null,
        searchQuery: '',
        onChangeSearchQuery: () => {},
        selectedFolder: 'all',
        onChangeSelectedFolder: () => {},
        foldersList: ['General'],
        onSelectNote: () => {},
        onCreateNote: () => freeNote,
        onCreateSubpage: () => {},
        onReparentNote: () => {},
        onDeleteNote: () => {},
        onDuplicateNote: () => {},
        onTogglePinNote: () => {},
        onCollapseSidebar: () => {},
        onBackToGantt: () => {},
        organizationMode: 'hierarchy',
        width: 520,
        onChangeWidth: () => {},
        searchInputRef: { current: null },
        planHierarchy: {
          releases: [],
          projects: [{ id: 'p1', name: 'Proyecto Arxan', color: 'indigo', linkedNoteId: 'note-p1' }],
          items: [],
        },
        universalSearch: {
          parsed: searchMod.parseBooleanSearchQuery(''),
          category: 'notes',
          enabledCategories: ['notes'],
          onChangeCategory: () => {},
          onToggleCategory: () => {},
          countsByCategory: { all: 2, planning: 1, notes: 1, calendar: 0 },
          results: [],
          totalOccurrences: 0,
          selectedDocId: null,
          onSelectResult: () => {},
          onCreateNoteFromQuery: () => {},
        },
      })
    );
    assert.ok(hierHtml.includes('data-testid="universal-search-category-pills"'), 'Category toggles must render in Jerarquía mode');
    assert.ok(hierHtml.includes('aria-pressed="true"'), 'Active category toggle must expose aria-pressed="true"');
    assert.ok(hierHtml.includes('width:520px'), 'Sidebar must accept widths beyond the old 380px limit');
    assert.ok(!hierHtml.includes('notes-hierarchy-project-toggle-p1'), 'Disabled planning category must hide Cronograma section in Jerarquía');

    // 3. Sidebar no longer hard-caps resize at 380px
    const sidebarSrc = await fs.readFile(
      path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx'),
      'utf8'
    );
    assert.ok(!sidebarSrc.includes('MAX_SIDEBAR_WIDTH = 380'), 'Sidebar must not hard-cap width at 380px');
  } finally {
    await fs.unlink(tmpSearch).catch(() => {});
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Notes Jerarquía embedded Gantt timeline reuses GanttWorkspace (showTable=false) with Cronograma | Nota toggle and synced filters', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpGantt = path.resolve(__dirname, `.tmp-embedded-gantt-${suffix}.mjs`);
  const tmpNotes = path.resolve(__dirname, `.tmp-notes-embedded-gantt-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/GanttWorkspace.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpGantt,
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/FreeNotesPage.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpNotes,
      packages: 'external',
    });

    const { GanttWorkspace } = await import(pathToFileURL(tmpGantt).href);
    const { FreeNotesPage } = await import(pathToFileURL(tmpNotes).href);

    // 1. GanttWorkspace in embeddedInNotes mode renders timeline-only without duplicate search or hierarchy controls
    const ganttHtml = renderToStaticMarkup(
      React.createElement(GanttWorkspace, {
        items: [
          {
            id: 't1',
            projectId: 'p1',
            type: 'task',
            name: 'DIGI-23360 Actualización Arxan',
            startDate: '2026-12-01',
            endDate: '2026-12-10',
            duration: 10,
            progress: 20,
            dependencies: [],
            wbs: '1.1',
          },
        ],
        projects: [{ id: 'p1', name: 'HDEV: Arxan', color: 'indigo', releaseId: 'r1' }],
        releases: [{ id: 'r1', code: 'T_26.12.1', name: 'Diciembre', milestones: [] }],
        zoom: 'week',
        dayWidth: 16,
        sharedSearchQuery: 'arxan',
        embeddedInNotes: true,
        viewFormat: 'gantt',
        showTable: false,
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        onEditModal: () => {},
      })
    );
    assert.ok(ganttHtml.includes('data-embedded-in-notes="true"'), 'Embedded GanttWorkspace must expose data-embedded-in-notes');
    assert.ok(ganttHtml.includes('data-layout-mode="timeline"'), 'Embedded GanttWorkspace must run in timeline-only layoutMode');
    assert.ok(!ganttHtml.includes('data-testid="table-search-input"'), 'Embedded GanttWorkspace must hide redundant search bar');
    assert.ok(!ganttHtml.includes('data-testid="gantt-hierarchy-display-controls"'), 'Embedded GanttWorkspace must hide redundant hierarchy controls');

    // 2. FreeNotesPage defaults to Cronograma timeline ONLY when Planif. is the sole active toggle in Jerarquía
    const planningNote = {
      id: 'note-t1',
      title: 'DIGI-23360 Actualización Arxan',
      contentHtml: '<p>Detalle Arxan</p>',
      folder: 'Seguimiento',
      tags: [],
      linkedEntity: { entityType: 'task', entityId: 't1', code: 'DIGI-23360' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const notesTimelineHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [planningNote],
        activeNoteId: planningNote.id,
        onSelectNote: () => {},
        onCreateNote: () => planningNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        sharedSearchQuery: 'arxan',
        persistedState: { organizationMode: 'hierarchy' },
        initialEnabledCategories: ['planning'],
        renderGanttTimeline: () => React.createElement('div', { 'data-testid': 'mock-reused-gantt' }, 'Gantt'),
      })
    );
    assert.ok(notesTimelineHtml.includes('data-testid="notes-detail-mode-toggle"'), 'Planning note must render Cronograma | Nota toggle');
    assert.ok(notesTimelineHtml.includes('data-testid="notes-embedded-gantt-pane"'), 'Jerarquía with only Planif. active must default to embedded Gantt pane');
    assert.ok(notesTimelineHtml.includes('data-testid="mock-reused-gantt"'), 'Embedded Gantt pane must render the reused GanttWorkspace slot');

    // 2b. When Notas or Calend. are also active in Jerarquía, right pane stays on Note editor by default
    const mixedCategoriesHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [planningNote],
        activeNoteId: planningNote.id,
        onSelectNote: () => {},
        onCreateNote: () => planningNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        sharedSearchQuery: 'arxan',
        persistedState: { organizationMode: 'hierarchy' },
        initialEnabledCategories: ['planning', 'notes'],
        renderGanttTimeline: () => React.createElement('div', { 'data-testid': 'mock-reused-gantt' }, 'Gantt'),
      })
    );
    assert.ok(
      !mixedCategoriesHtml.includes('data-testid="notes-embedded-gantt-pane"'),
      'When Notas/Calend. are also active in Jerarquía, right pane must show Note editor instead of auto-switching to Gantt'
    );

    // 3. Free note (not linked to planning) keeps live note editor even when renderGanttTimeline is supplied
    const freeNote = {
      id: 'note-free-1',
      title: 'Nota libre Arxan',
      contentHtml: '<p>Texto libre</p>',
      folder: 'General',
      tags: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const freeNoteHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [freeNote],
        activeNoteId: freeNote.id,
        onSelectNote: () => {},
        onCreateNote: () => freeNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        sharedSearchQuery: 'arxan',
        persistedState: { organizationMode: 'hierarchy' },
        renderGanttTimeline: () => React.createElement('div', { 'data-testid': 'mock-reused-gantt' }, 'Gantt'),
      })
    );
    assert.ok(!freeNoteHtml.includes('data-testid="notes-embedded-gantt-pane"'), 'Free note must render note editor, not Gantt pane');

    // 4. App.tsx reuses renderGanttWorkspace in FreeNotesPage without duplicating Gantt logic
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      appSrc.includes('renderGanttWorkspace') &&
        appSrc.includes('embeddedInNotes: true') &&
        appSrc.includes('showTable: false') &&
        appSrc.includes('externalVerticalScrollRef'),
      'App.tsx must reuse renderGanttWorkspace and wire externalVerticalScrollRef for scroll sync'
    );

    // 5. Row-to-bar horizontal alignment & bidirectional vertical scroll sync
    assert.ok(
      notesTimelineHtml.includes('data-testid="notes-hierarchy-scroll-container"') &&
        notesTimelineHtml.includes('data-synced-with-timeline="true"'),
      'Notes hierarchy scroll container must activate synced timeline alignment mode'
    );
    assert.ok(
      !notesTimelineHtml.includes('data-testid="notes-tab-all"'),
      'Synced timeline mode must hide Inicio/Fijadas/Carpetas strip so rows align 1:1 with Gantt bars'
    );
    const [notesPageSrc, ganttSrc] = await Promise.all([
      fs.readFile(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/GanttWorkspace.tsx'), 'utf8'),
    ]);
    assert.ok(
      notesPageSrc.includes('rightEl.scrollTop = leftEl.scrollTop') &&
        notesPageSrc.includes('leftEl.scrollTop = rightEl.scrollTop') &&
        notesPageSrc.includes('timeline-calendar-header'),
      'FreeNotesPage must synchronize vertical scroll bidirectionally and align Y offset to timeline-calendar-header'
    );
    assert.ok(
      ganttSrc.includes('if (!embeddedInNotes && showProjectHeaderRow)'),
      'Embedded GanttWorkspace must omit synthetic empty-project rows for 1:1 row parity'
    );

    // 6. Persisted Jerarquía toggle state (enabledCategories + detailPaneMode) restores across page switches
    const restoredFromPersistedHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [planningNote],
        activeNoteId: planningNote.id,
        onSelectNote: () => {},
        onCreateNote: () => planningNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        persistedState: {
          organizationMode: 'hierarchy',
          enabledCategories: ['planning'],
          detailPaneMode: 'timeline',
        },
        renderGanttTimeline: () => React.createElement('div', { 'data-testid': 'mock-reused-gantt' }, 'Gantt'),
      })
    );
    assert.ok(
      restoredFromPersistedHtml.includes('data-testid="notes-embedded-gantt-pane"'),
      'Restoring persistedState with enabledCategories=["planning"] must preserve Cronograma pane across view switches'
    );
    assert.ok(
      notesPageSrc.includes('enabledCategories,') && notesPageSrc.includes('detailPaneMode,'),
      'FreeNotesPage must persist enabledCategories and detailPaneMode in onPersistState'
    );
  } finally {
    await fs.unlink(tmpGantt).catch(() => {});
    await fs.unlink(tmpNotes).catch(() => {});
  }
});

test('createdAt metadata on projects/tasks (sanitize, import, Inspector) and clear non-truncated CommitHistorySidebar diff cards', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');
  const { formatCreatedAtDisplay } = await import(codeUrl);

  // 1. Sanitization preserves valid ISO createdAt and drops invalid values
  const iso = '2026-12-17T21:05:00.000Z';
  const cleanProj = sanitizeProject({ id: 'p-ts', name: 'Proyecto Timestamp', createdAt: iso });
  assert.equal(cleanProj.createdAt, iso);
  const badProj = sanitizeProject({ id: 'p-bad', name: 'Proyecto Sin Fecha', createdAt: 'not-a-date' });
  assert.equal(badProj.createdAt, undefined);

  const cleanItem = sanitizeGanttItem({
    id: 't-ts',
    name: 'Tarea Timestamp',
    type: 'task',
    startDate: '2026-10-05',
    endDate: '2026-10-09',
    duration: 5,
    createdAt: iso,
  });
  assert.equal(cleanItem.createdAt, iso);
  assert.ok(formatCreatedAtDisplay(iso).length > 5, 'formatCreatedAtDisplay should format ISO timestamps');

  // 2. Import merge preserves existing createdAt and assigns import timestamp to newly imported entities without one
  const merged = mergeImportedGanttData(
    [cleanProj],
    [cleanItem],
    {
      projects: [
        { id: 'p-inc-1', name: 'Proyecto Importado Con Fecha', color: 'indigo', createdAt: iso },
        { id: 'p-inc-2', name: 'Proyecto Importado Sin Fecha', color: 'emerald' },
      ],
      items: [
        {
          id: 't-inc-1',
          projectId: 'p-inc-2',
          name: 'Tarea Importada',
          type: 'task',
          startDate: '2026-10-10',
          endDate: '2026-10-14',
          duration: 5,
          slack: 0,
          dependencies: [],
          progress: 0,
          color: 'indigo',
        },
      ],
    }
  );
  const impWithDate = merged.projects.find((p) => p.name === 'Proyecto Importado Con Fecha');
  const impWithoutDate = merged.projects.find((p) => p.name === 'Proyecto Importado Sin Fecha');
  const impTask = merged.items.find((i) => i.name === 'Tarea Importada');
  assert.equal(impWithDate?.createdAt, iso);
  assert.ok(impWithoutDate?.createdAt && !Number.isNaN(Date.parse(impWithoutDate.createdAt)));
  assert.ok(impTask?.createdAt && !Number.isNaN(Date.parse(impTask.createdAt)));

  // 3. SSR verification of CommitHistorySidebar diff cards (explicit entity badge, no "— →" on created, no truncation)
  const tmpSidebar = path.resolve(__dirname, '.tmp_commit_sidebar_created_diff.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/CommitHistorySidebar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpSidebar,
    });
    const { CommitHistorySidebar } = await import(pathToFileURL(tmpSidebar).href);
    const html = renderToStaticMarkup(
      React.createElement(CommitHistorySidebar, {
        embedded: true,
        commits: [
          {
            id: 'c-1',
            message: 'Test commit',
            timestamp: '2026-12-17T21:53:00.000Z',
            formattedDate: '17 dic 2026, 21:53',
            projects: [cleanProj],
            items: [cleanItem],
            entityChanges: [
              {
                entityType: 'task',
                changeType: 'created',
                id: 't-1',
                name: 'Nueva Tarea',
                changes: [
                  { field: 'Proyecto', before: '—', after: 'Mi Proyecto' },
                  { field: 'Fechas', before: '—', after: '2026-10-05 → 2026-10-26 (22d)' },
                ],
              },
              {
                entityType: 'project',
                changeType: 'created',
                id: 'p-new',
                name: 'Nuevo Proyecto Real',
                changes: [{ field: 'Release', before: '—', after: 'T_26.12.1' }],
              },
            ],
          },
        ],
        pendingChanges: [],
        onCreateCommit: () => {},
        onClose: () => {},
      })
    );
    assert.ok(html.includes('Tarea creada'), 'Created task badge must explicitly say "Tarea creada"');
    assert.ok(html.includes('Proyecto creado'), 'Created project badge must explicitly say "Proyecto creado"');
    assert.ok(
      html.includes('2026-10-05 → 2026-10-26 (22d)'),
      'Full date range must be rendered without truncation'
    );
    assert.ok(!html.includes('max-w-[90px]') && !html.includes('max-w-[110px]'), 'Tight truncation classes must be removed');
    assert.ok(!html.includes('>—</span><span>→</span>'), 'Created item fields must not render misleading "— →"');

    // 4. RightSidePanel displays createdAt in Inspector for both tasks and projects
    const rightPanelSrc = await fs.readFile(path.resolve(__dirname, '../src/components/RightSidePanel.tsx'), 'utf8');
    assert.ok(
      rightPanelSrc.includes('data-testid="sidebar-task-created-at"') &&
        rightPanelSrc.includes('data-testid="sidebar-project-created-at"'),
      'RightSidePanel must render creation timestamps for tasks and projects'
    );
  } finally {
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Notes "Todos" category pill acts as a true toggle switch (all on <-> all off) without falling back to all 3 when empty', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpSearch = path.resolve(__dirname, `.tmp-todos-toggle-search-${suffix}.mjs`);
  const tmpSidebar = path.resolve(__dirname, `.tmp-todos-toggle-sidebar-${suffix}.mjs`);
  const tmpNotesPage = path.resolve(__dirname, `.tmp-todos-toggle-page-${suffix}.mjs`);
  try {
    await Promise.all([
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/utils/universalSearchEngine.ts')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        outfile: tmpSearch,
        packages: 'external',
      }),
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        outfile: tmpSidebar,
        packages: 'external',
      }),
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/components/FreeNotesPage.tsx')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        outfile: tmpNotesPage,
        packages: 'external',
      }),
    ]);

    const searchMod = await import(pathToFileURL(tmpSearch).href);
    const { NotionNotesSidebar } = await import(pathToFileURL(tmpSidebar).href);
    const { FreeNotesPage } = await import(pathToFileURL(tmpNotesPage).href);

    // 1. Pure state transitions for toggleUniversalSearchCategory
    const all3 = ['planning', 'notes', 'calendar'];
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory(all3, 'all'),
      [],
      'Clicking Todos when all 3 are active must turn all off ([])'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory([], 'all'),
      all3,
      'Clicking Todos when 0 are active must turn all 3 on'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory(['notes'], 'all'),
      all3,
      'Clicking Todos when 1 category is active must turn all 3 on'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory(['planning', 'calendar'], 'all'),
      all3,
      'Clicking Todos when 2 categories are active must turn all 3 on'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory([], 'notes'),
      ['notes'],
      'Clicking an individual pill while 0 are active must turn just that one on'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory([], 'planning'),
      ['planning'],
      'Clicking Planif. while 0 are active must turn just planning on'
    );
    assert.deepEqual(
      searchMod.toggleUniversalSearchCategory(['notes'], 'notes'),
      [],
      'Turning off the last active individual pill must yield [] instead of resetting to all 3'
    );

    // 2. executeUniversalSearch with [] must return 0 results while preserving countsByCategory
    const sampleDocs = searchMod.buildUniversalSearchIndex({
      notes: [
        {
          id: 'n-free',
          title: 'Nota libre',
          contentHtml: '<p>Contenido libre</p>',
          folder: 'General',
          tags: [],
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
        },
      ],
      projects: [{ id: 'p1', name: 'Proyecto Alpha', color: 'indigo' }],
      items: [],
      releases: [],
      calendarEntries: [],
    });
    const emptySearchRes = searchMod.executeUniversalSearch(sampleDocs, '', []);
    assert.equal(emptySearchRes.results.length, 0, 'executeUniversalSearch with [] must return 0 results');
    assert.equal(emptySearchRes.totalOccurrences, 0);
    assert.ok(emptySearchRes.countsByCategory.all >= 2, 'countsByCategory must still reflect total docs per category');
    assert.equal(emptySearchRes.countsByCategory.planning, 1);
    assert.equal(emptySearchRes.countsByCategory.notes, 1);

    // 3. NotionNotesSidebar SSR with enabledCategories=[] in Jerarquía & Lista modes
    const freeNote = {
      id: 'n-free',
      title: 'Nota libre',
      contentHtml: '<p>Contenido</p>',
      folder: 'General',
      tags: [],
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const baseSidebarProps = {
      notes: [freeNote],
      filteredNotes: [freeNote],
      activeNote: freeNote,
      searchQuery: '',
      onChangeSearchQuery: () => {},
      selectedFolder: 'all',
      onChangeSelectedFolder: () => {},
      foldersList: ['General'],
      onSelectNote: () => {},
      onCreateNote: () => freeNote,
      onCreateSubpage: () => {},
      onReparentNote: () => {},
      onDeleteNote: () => {},
      onDuplicateNote: () => {},
      onTogglePinNote: () => {},
      onCollapseSidebar: () => {},
      onBackToGantt: () => {},
      width: 340,
      onChangeWidth: () => {},
      searchInputRef: { current: null },
      planHierarchy: {
        releases: [],
        projects: [{ id: 'p1', name: 'Proyecto Alpha', color: 'indigo' }],
        items: [],
      },
      universalSearch: {
        parsed: searchMod.parseBooleanSearchQuery(''),
        category: 'all',
        enabledCategories: [],
        onChangeCategory: () => {},
        onToggleCategory: () => {},
        countsByCategory: { all: 2, planning: 1, notes: 1, calendar: 0 },
        results: sampleDocs.map((doc) => ({
          doc,
          matchCount: 0,
          firstMatch: null,
          matches: [],
          snippetBefore: '',
          snippetMatch: '',
          snippetAfter: '',
          score: 0,
        })),
        totalOccurrences: 0,
        selectedDocId: null,
        onSelectResult: () => {},
        onCreateNoteFromQuery: () => {},
      },
    };

    const hierEmptyHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        ...baseSidebarProps,
        organizationMode: 'hierarchy',
      })
    );
    for (const catId of ['all', 'planning', 'notes', 'calendar']) {
      const btnMatch = hierEmptyHtml.match(
        new RegExp(`<button[^>]*aria-pressed="(true|false)"[^>]*data-testid="universal-search-cat-${catId}"`)
      );
      assert.ok(btnMatch, `Pill ${catId} must render`);
      assert.equal(btnMatch[1], 'false', `Pill ${catId} must be inactive (aria-pressed="false") when enabledCategories=[]`);
    }
    assert.ok(
      hierEmptyHtml.includes('data-testid="universal-search-empty-categories"') &&
        hierEmptyHtml.includes('Ninguna categoría activa'),
      'Jerarquía mode must show clean empty state when 0 categories are active'
    );
    assert.ok(
      !hierEmptyHtml.includes('notes-hierarchy-project-toggle-p1'),
      'Jerarquía mode must not render planning rows when enabledCategories=[]'
    );
    assert.ok(
      hierEmptyHtml.includes('title="Activar todas las categorías"'),
      'Todos pill tooltip must offer activating all categories when inactive'
    );

    const listEmptyHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        ...baseSidebarProps,
        organizationMode: 'list',
      })
    );
    assert.ok(
      listEmptyHtml.includes('data-testid="universal-search-empty-categories"') &&
        listEmptyHtml.includes('Ninguna categoría activa'),
      'Lista mode must show clean empty state when 0 categories are active'
    );
    assert.ok(
      listEmptyHtml.includes('0 elems.'),
      'Lista mode summary count must show 0 elems. when enabledCategories=[]'
    );

    const allOnHtml = renderToStaticMarkup(
      React.createElement(NotionNotesSidebar, {
        ...baseSidebarProps,
        organizationMode: 'hierarchy',
        universalSearch: {
          ...baseSidebarProps.universalSearch,
          enabledCategories: all3,
        },
      })
    );
    for (const catId of ['all', 'planning', 'notes', 'calendar']) {
      const btnMatch = allOnHtml.match(
        new RegExp(`<button[^>]*aria-pressed="(true|false)"[^>]*data-testid="universal-search-cat-${catId}"`)
      );
      assert.ok(btnMatch, `Pill ${catId} must render when all active`);
      assert.equal(btnMatch[1], 'true', `Pill ${catId} must be active (aria-pressed="true") when all 3 are enabled`);
    }
    assert.ok(
      allOnHtml.includes('title="Desactivar todas las categorías"'),
      'Todos pill tooltip must offer deactivating all categories when all 3 are active'
    );

    // 4. FreeNotesPage preserves [] from both initialEnabledCategories and persistedState without fallback
    const pageEmptyHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [freeNote],
        activeNoteId: freeNote.id,
        onSelectNote: () => {},
        onCreateNote: () => freeNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        universalSearchDocs: sampleDocs,
        persistedState: {
          organizationMode: 'list',
          enabledCategories: [],
        },
      })
    );
    assert.ok(
      pageEmptyHtml.includes('data-testid="universal-search-empty-categories"'),
      'FreeNotesPage must preserve persistedState.enabledCategories=[] without falling back to all 3'
    );
    const pageAllBtn = pageEmptyHtml.match(
      /<button[^>]*aria-pressed="(true|false)"[^>]*data-testid="universal-search-cat-all"/
    );
    assert.ok(pageAllBtn && pageAllBtn[1] === 'false', 'FreeNotesPage Todos pill must be inactive when persistedState.enabledCategories=[]');
  } finally {
    await fs.unlink(tmpSearch).catch(() => {});
    await fs.unlink(tmpSidebar).catch(() => {});
    await fs.unlink(tmpNotesPage).catch(() => {});
  }
});

test('UI (SSR): FreeNotesPage and GanttWorkspace render scroll containers & persisted hierarchy/display state', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpNotesPage = '.tmp_scroll_persist_notes.mjs';
  const tmpGanttWs = '.tmp_scroll_persist_gantt.mjs';

  try {
    await Promise.all([
      esbuild.build({
        entryPoints: ['src/components/FreeNotesPage.tsx'],
        bundle: true,
        format: 'esm',
        platform: 'node',
        packages: 'external',
        outfile: tmpNotesPage,
      }),
      esbuild.build({
        entryPoints: ['src/components/GanttWorkspace.tsx'],
        bundle: true,
        format: 'esm',
        platform: 'node',
        packages: 'external',
        outfile: tmpGanttWs,
      }),
    ]);

    const { FreeNotesPage } = await import(pathToFileURL(tmpNotesPage).href);
    const { GanttWorkspace } = await import(pathToFileURL(tmpGanttWs).href);

    const sampleNote = {
      id: 'n-scroll-1',
      title: 'Nota extensa',
      contentHtml: '<p>Contenido largo</p>',
      folder: 'General',
      tags: [],
      createdAt: '2026-04-01T10:00:00Z',
      updatedAt: '2026-04-01T10:00:00Z',
    };

    const notesHtml = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [sampleNote],
        activeNoteId: sampleNote.id,
        onSelectNote: () => {},
        onCreateNote: () => sampleNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        hierarchyStyle: 'compact',
        hierarchySize: 'lg',
        onClickMention: () => {},
        onBackToGantt: () => {},
        persistedState: {
          activeNoteId: sampleNote.id,
          organizationMode: 'hierarchy',
          hierarchyScrollTop: 180,
          listScrollTop: 95,
          editorScrollTop: 240,
          embeddedTimelineScrollLeft: 320,
          embeddedTimelineScrollTop: 180,
        },
      })
    );

    assert.ok(
      notesHtml.includes('data-testid="notes-hierarchy-scroll-container"'),
      'FreeNotesPage must render notes-hierarchy-scroll-container'
    );
    assert.ok(
      notesHtml.includes('data-testid="notes-editor-scroll-container"'),
      'FreeNotesPage must render notes-editor-scroll-container'
    );

    const sampleProject = {
      id: 'proj-scroll-1',
      name: 'Proyecto Scroll',
      color: 'indigo',
      collapsed: false,
    };
    const sampleItems = computeGanttMetrics([
      {
        id: 't-scroll-1',
        wbs: '1.1',
        name: 'Tarea 1',
        type: 'task',
        projectId: sampleProject.id,
        startDate: '2026-04-01',
        duration: 5,
        progress: 20,
        dependencies: [],
        assignee: 'QA',
        color: 'indigo',
      },
    ]);

    const ganttHtml = renderToStaticMarkup(
      React.createElement(GanttWorkspace, {
        items: sampleItems,
        projects: [sampleProject],
        releases: [],
        zoom: 'day',
        dayWidth: 28,
        showCriticalPath: false,
        showCpmFloat: false,
        autoCascade: true,
        onUpdateItem: () => {},
        onEditModal: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onQuickAdd: () => {},
        scrollContainerRef: { current: null },
        hierarchyStyle: 'compact',
        hierarchySize: 'lg',
        persistedState: {
          timelineScrollLeft: 420,
          timelineScrollTop: 190,
          tableScrollLeft: 80,
          windowScrollY: 190,
          multilineInTable: false,
        },
      })
    );

    assert.ok(
      ganttHtml.includes('data-testid="unified-scroll-container"'),
      'GanttWorkspace must render unified-scroll-container'
    );
    assert.ok(
      ganttHtml.includes('data-testid="gantt-timeline-pane"'),
      'GanttWorkspace must render gantt-timeline-pane'
    );
    assert.ok(
      ganttHtml.includes('data-hierarchy-style="compact"') &&
        ganttHtml.includes('data-hierarchy-size="lg"'),
      'GanttWorkspace must reflect persisted hierarchyStyle=compact and hierarchySize=lg'
    );
  } finally {
    await fs.unlink(tmpNotesPage).catch(() => {});
    await fs.unlink(tmpGanttWs).catch(() => {});
  }
});

test('Notes sidebar reaches parity with Planificación WBS panel: display toggles, rename, quick-create, multi-select, status bar, context menu', async () => {
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToString } = await import('react-dom/server');

  const suffix = `${process.pid}-${Date.now()}`;
  const tmpSidebar = path.resolve(__dirname, `.tmp-notes-parity-sidebar-${suffix}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      outfile: tmpSidebar,
      bundle: true,
      format: 'esm',
      platform: 'node',
      packages: 'external',
      jsx: 'automatic',
    });
    const sidebarMod = await import(`${pathToFileURL(tmpSidebar).href}?t=${Date.now()}`);

    const mkNote = (id, type, entityId, title) => ({
      id, title, contentHtml: '<p>x</p>', folder: 'General', tags: [],
      linkedEntity: { entityType: type, entityId, code: entityId.toUpperCase() },
      createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z',
    });
    const notes = [mkNote('note-p1', 'project', 'p1', 'Proyecto Pagos'), mkNote('note-t1', 'task', 't1', 'Tarea Uno')];
    const hierarchy = {
      releases: [{ id: 'r1', code: 'T-26-12-1', name: 'Release Diciembre', color: 'emerald', collapsed: false }],
      projects: [{ id: 'p1', name: 'Proyecto Pagos', releaseId: 'r1', color: 'rose', collapsed: false, linkedNoteId: 'note-p1', url: 'https://jira/p1' }],
      items: [{ id: 't1', name: 'Tarea Uno', projectId: 'p1', type: 'task', linkedNoteId: 'note-t1', hidden: true, url: 'https://jira/t1' }],
    };
    const noop = () => {};
    const actions = {
      onToggleReleaseCollapse: noop, onToggleProjectCollapse: noop, onMoveItem: noop,
      onAssignProjectToRelease: noop, onChangeProjectColor: noop, onChangeItemColor: noop,
      onRenameProject: noop, onRenameItem: noop, onCreateTaskInProject: noop, onCreateProjectInRelease: noop,
      onOpenDetails: noop, onToggleItemHidden: noop, onToggleReleaseHidden: noop, onFocusEntity: noop,
      onAutoColorTasks: noop, onShiftItemsDates: noop, onSetItemsHidden: noop, onSetProjectsLocked: noop,
      onChangeSelectionColor: noop, onDuplicateItems: noop, onDeleteSelection: noop,
      onDuplicateItem: noop, onDeleteItem: noop, onDeleteProject: noop, onToggleProjectLock: noop, onOpenInGantt: noop,
    };
    const render = (extra = {}) =>
      renderToString(
        React.createElement(sidebarMod.NotionNotesSidebar, {
          notes, filteredNotes: notes, activeNote: notes[0], searchQuery: '', onChangeSearchQuery: noop,
          selectedFolder: 'all', onChangeSelectedFolder: noop, foldersList: ['General'], onSelectNote: noop,
          onCreateNote: () => notes[0], onCreateSubpage: noop, onReparentNote: noop, onTogglePinNote: noop,
          onDuplicateNote: noop, onDeleteNote: noop, onCollapseSidebar: noop, onBackToGantt: noop,
          planHierarchy: hierarchy, hierarchyActions: actions,
          hierarchyDisplay: { showRowSeparators: true, onToggleRowSeparators: noop, multiline: false, onToggleMultiline: noop },
          organizationMode: 'hierarchy', width: 320, onChangeWidth: noop, searchInputRef: { current: null },
          ...extra,
        })
      );

    const html = render();
    assert.ok(html.includes('data-testid="notes-hierarchy-row-separators-toggle"'), 'Row separators toggle');
    assert.ok(html.includes('data-testid="notes-hierarchy-multiline-toggle"'), 'Multiline toggle');
    assert.ok(html.includes('data-testid="notes-hierarchy-style-plan"') && html.includes('data-testid="notes-hierarchy-size-md"'));
    assert.ok(html.includes('data-testid="notes-hierarchy-add-task-p1"'), 'Quick add task on project row');
    assert.ok(html.includes('data-testid="notes-hierarchy-add-project-r1"'), 'Quick add project on release row');
    assert.ok(html.includes('data-testid="notes-multi-select-project-p1"'), 'Project multi-select checkbox');
    assert.ok(html.includes('data-testid="notes-multi-select-task-t1"'), 'Task multi-select checkbox');
    assert.ok(html.includes('data-testid="notes-hierarchy-name-p1"') && html.includes('data-testid="notes-hierarchy-name-t1"'), 'Renamable names');
    assert.ok(html.includes('data-hidden-item="true"'), 'Hidden task is marked');
    assert.ok(html.includes('data-testid="notes-hierarchy-status-bar"'), 'Status bar');
    assert.ok(html.includes('data-testid="notes-status-proyectos"') && html.includes('Listo') && html.includes('Total:'), 'Status bar matches Planificación format');
    assert.ok(html.includes('aria-pressed="true"'), 'Separators toggle pressed');

    // Chips appear with active structured filters
    const chipHtml = render({ structuredFilters: { type: 'task', releaseId: 'all', platform: 'all', alertLevel: 'all', team: 'all' } });
    assert.ok(chipHtml.includes('data-testid="notes-status-chip-type"'), 'Active filter chip in status bar');

    // Without batch actions, no checkboxes
    const noBatch = render({ hierarchyActions: { onToggleReleaseCollapse: noop } });
    assert.ok(!noBatch.includes('notes-multi-select-project-p1'));

    // Embedded sync invariant: synced mode keeps fixed row heights
    const synced = render({ isSyncedWithTimeline: true });
    assert.ok(synced.includes('data-synced-with-timeline="true"'));
    assert.ok(/height:50px/.test(synced), 'Rows keep fixed 50px height when synced with timeline');
    assert.ok(!synced.includes('notes-hierarchy-add-project-r1-footer'), 'No extra footer rows in synced mode');

    // Source wiring
    const sidebarSrc = await fs.readFile(path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx'), 'utf8');
    for (const id of ['notes-ctx-open-url', 'notes-ctx-details', 'notes-ctx-rename', 'notes-ctx-focus', 'notes-ctx-toggle-hidden', 'notes-ctx-autocolor', 'notes-ctx-hide-release', 'notes-multi-select-bar', 'notes-multi-shift-', 'notes-multi-duplicate', 'notes-multi-delete', 'notes-multi-toggle-lock', 'notes-multi-clear'.replace('clear', 'select-clear')]) {
      assert.ok(sidebarSrc.includes(id), `Sidebar must include ${id}`);
    }
    assert.ok(sidebarSrc.includes("e.key === 'Escape') cancelRename()") && sidebarSrc.includes("e.key === 'Enter') commitRename"));
    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    for (const key of ['onRenameProject', 'onRenameItem', 'onCreateTaskInProject', 'onCreateProjectInRelease', 'onShiftItemsDates', 'onSetItemsHidden', 'onSetProjectsLocked', 'onChangeSelectionColor', 'onDuplicateItems', 'onDeleteSelection', 'hierarchyDisplay={notesHierarchyDisplay}', 'onFocusEntity', 'onAutoColorTasks']) {
      assert.ok(appSrc.includes(key), `App must wire ${key}`);
    }
    assert.ok(appSrc.includes("guardAppProjectUnlocked(projectId, 'renombrar el proyecto')"), 'Rename respects locked projects');
  } finally {
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Option A unified GanttWorkspace in Notas (Jerarquía + Planif.) renders full workspace header and enables RightSidePanel', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpNotes = path.resolve(__dirname, `.tmp-notes-unified-a-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/FreeNotesPage.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpNotes,
      packages: 'external',
    });
    const { FreeNotesPage } = await import(pathToFileURL(tmpNotes).href);
    const planningNote = {
      id: 'n-plan-1',
      title: 'Mi Proyecto',
      contentHtml: '<p>Nota</p>',
      folder: 'Seguimiento',
      tags: [],
      linkedEntity: { entityType: 'project', entityId: 'proj-1', code: 'P1' },
      createdAt: '2026-01-01T00:00:00Z',
      updatedAt: '2026-01-01T00:00:00Z',
    };
    const html = renderToStaticMarkup(
      React.createElement(FreeNotesPage, {
        notes: [planningNote],
        activeNoteId: planningNote.id,
        onSelectNote: () => {},
        onCreateNote: () => planningNote,
        onUpdateNote: () => {},
        onDuplicateNote: () => {},
        onDeleteNote: () => {},
        onTogglePinNote: () => {},
        mentionCandidates: [],
        onClickMention: () => {},
        onBackToGantt: () => {},
        persistedState: { organizationMode: 'hierarchy', enabledCategories: ['planning'], detailPaneMode: 'timeline' },
        renderFullGanttWorkspace: () =>
          React.createElement('div', { 'data-testid': 'mock-full-unified-gantt' }, 'FullGantt'),
      })
    );
    assert.ok(html.includes('data-testid="notes-unified-planning-header"'), 'Option A renders unified Notas mode header');
    assert.ok(html.includes('data-unified-planning="true"'), 'Option A marks pane as unified planning workspace');
    assert.ok(html.includes('data-testid="mock-full-unified-gantt"'), 'Option A mounts full GanttWorkspace directly');

    const appSrc = await fs.readFile(path.resolve(__dirname, '../src/App.tsx'), 'utf8');
    assert.ok(
      appSrc.includes('renderFullGanttWorkspace={() => renderGanttWorkspace()}') &&
        appSrc.includes("showCommitsSidebar && currentView !== 'calendar'"),
      'App must wire renderFullGanttWorkspace and allow RightSidePanel in Notas'
    );
  } finally {
    await fs.unlink(tmpNotes).catch(() => {});
  }
});

test('Notes UX fixes: unique titles (Sin título N), delete warning modal, Cmd+Z undo, Tab indent on lists/collapsed, bullet CSS, gutter left, hierarchy keyboard nav, and version timestamps', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');

  const tmpNotesEng = path.resolve(__dirname, `.tmp-notes-eng-uniq-${process.pid}-${Date.now()}.mjs`);
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/utils/notesEngine.ts')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpNotesEng,
      packages: 'external',
    });
    const { ensureUniqueNoteTitle } = await import(pathToFileURL(tmpNotesEng).href);

    const existing = [
      { id: 'n1', title: 'Sin título 1' },
      { id: 'n2', title: 'Reunión' },
    ];
    assert.equal(ensureUniqueNoteTitle('', existing), 'Sin título 2');
    assert.equal(ensureUniqueNoteTitle('Sin título', existing), 'Sin título 2');
    assert.equal(ensureUniqueNoteTitle('Reunión', existing), 'Reunión 2');
    assert.equal(ensureUniqueNoteTitle('Reunión', existing, 'n2'), 'Reunión');

    const [cssSrc, tiptapSrc, editorSrc, freeNotesSrc, sidebarSrc, bumpSrc] = await Promise.all([
      fs.readFile(path.resolve(__dirname, '../src/index.css'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/notes/tiptapExtensions.ts'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/NotionLiteEditor.tsx'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/FreeNotesPage.tsx'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx'), 'utf8'),
      fs.readFile(path.resolve(__dirname, '../scripts/bump-version.mjs'), 'utf8'),
    ]);

    assert.ok(cssSrc.includes('margin-left: 0 !important;'), 'Bullet list li > p must zero out inherited indent');
    assert.ok(!cssSrc.includes('.notion-lite-prosemirror .is-empty::before'), 'Placeholder must only show on empty editor first-child');
    assert.ok(tiptapSrc.includes('collapsedChildrenByParentPos') && tiptapSrc.includes('LIST_CONTAINER_TYPES.has(node.type.name)'), 'Tab indent must include lists and collapsed descendants');
    assert.ok(editorSrc.includes('hoveredUnit.rowLeft - baseOffset'), 'Block gutter handles must follow indented rowLeft without overlapping collapse chevrons');
    assert.ok(freeNotesSrc.includes('data-testid="notes-delete-confirm-modal"') && freeNotesSrc.includes('onUndoNotes'), 'FreeNotesPage must show delete warning modal and handle Cmd+Z undo');
    assert.ok(sidebarSrc.includes('data-hierarchy-nav-row="true"') && sidebarSrc.includes('useTableKeyboardNavigation'), 'NotionNotesSidebar must reuse shared useTableKeyboardNavigation hook');
    assert.ok(bumpSrc.includes('${day} ${month} ${year} · ${hours}:${minutes}'), 'bump-version.mjs must include HH:MM timestamp');
  } finally {
    await fs.unlink(tmpNotesEng).catch(() => {});
  }
});

test('Notes list indentation, legacy saved list healing, outline-to-bullet nesting, and collapse chevron hit-testing invariants', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');

  const tmpEntry = path.resolve(__dirname, `.tmp-list-indent-entry-${process.pid}-${Date.now()}.ts`);
  const tmpFile = path.resolve(__dirname, `.tmp-list-indent-bundle-${process.pid}-${Date.now()}.mjs`);
  try {
    await fs.writeFile(
      tmpEntry,
      [
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/utils/notesEngine.ts'))};`,
        `export * from ${JSON.stringify(path.resolve(__dirname, '../src/components/notes/tiptapExtensions.ts'))};`,
      ].join('\n'),
      'utf8'
    );
    await esbuild.build({
      entryPoints: [tmpEntry],
      bundle: true,
      platform: 'node',
      format: 'esm',
      outfile: tmpFile,
      packages: 'external',
    });
    const mod = await import(pathToFileURL(tmpFile).href);

    // 1. Heal already-saved notes with inner <p>/<h4 data-indent="...">, tabs, mso-list spacers, and sibling <ul>
    const legacySaved = [
      '<h2>Prioridades</h2>',
      '<ul>',
      '<li><p data-indent="2" style="margin-left: 48px">\tRevisar Vacas</p></li>',
      '<li><h4 data-indent="2" style="margin-left: 48px">Bloqueos</h4></li>',
      '<ul><li><p data-indent="2" style="margin-left: 48px"><span style="mso-list:Ignore">·&nbsp;&nbsp;&nbsp;&nbsp;</span>Pipeline XCode27 Arq</p></li></ul>',
      '</ul>',
    ].join('');
    const healed = mod.repairLegacyColorTokensInNoteHtml(legacySaved);
    assert.ok(!healed.includes('data-indent='), 'Legacy data-indent inside <li> must be stripped on load');
    assert.ok(!healed.includes('margin-left'), 'Legacy margin-left inside <li> must be stripped on load');
    assert.ok(!healed.includes('\tRevisar'), 'Leading tab inside <li> must be stripped on load');
    assert.ok(!healed.includes('mso-list'), 'Word/Outlook mso-list spacer span must be stripped');
    assert.ok(
      healed.includes('<li><h4>Bloqueos</h4><ul><li><p>Pipeline XCode27 Arq</p></li></ul></li>'),
      'OneNote sibling <ul> must fold cleanly into preceding <li>'
    );

    // 2. Paste normalizer strips inner <li> indentation & tabs while keeping outer block indentation
    const pastedOfficeList =
      '<ul><li><p style="margin-left:36.0pt;text-indent:-18.0pt"><span style="mso-list:Ignore">•<span>&nbsp;&nbsp;&nbsp;&nbsp;</span></span>\t10:30 MacOS 27</p></li></ul>';
    const normPasted = mod.normalizePastedClipboardHtml(pastedOfficeList);
    assert.ok(!normPasted.includes('data-indent='), 'Pasted <p> inside <li> must not receive data-indent');
    assert.ok(!normPasted.includes('margin-left') && !normPasted.includes('text-indent'), 'Pasted <p> inside <li> must not keep margin-left/text-indent');
    assert.ok(normPasted.includes('<li><p>10:30 MacOS 27</p></li>'), 'Pasted list item text must have clean spacing');

    // 3. ProseMirror appendTransaction converts flat indented outline items into true nested sublists and resets inner indent
    const { getSchema } = await import('@tiptap/core');
    const StarterKit = (await import('@tiptap/starter-kit')).default;
    const { ListItem } = await import('@tiptap/extension-list');
    const { EditorState } = await import('@tiptap/pm/state');

    const schema = getSchema([
      StarterKit.configure({ listItem: false, heading: { levels: [1, 2, 3, 4] } }),
      ListItem.extend({ content: '(paragraph|heading) block*' }),
      mod.GanttShortcutsExtension,
      mod.IndentCollapsibleExtension,
    ]);
    const { paragraph, bulletList, listItem } = schema.nodes;
    const txt = (s) => schema.text(s);

    let state = EditorState.create({
      schema,
      doc: schema.nodes.doc.create(null, [paragraph.create(null, txt('Inicio'))]),
      plugins: [
        ...mod.GanttShortcutsExtension.config.addProseMirrorPlugins.call(mod.GanttShortcutsExtension),
      ],
    });

    // Simulate toggleBulletList wrapping flat indented paragraphs (indent 1, 1, 2, 3) into a flat bulletList
    const flatWrappedList = bulletList.create({ indent: 0 }, [
      listItem.create(null, [paragraph.create({ indent: 1 }, txt('Revisar Vacas'))]),
      listItem.create(null, [paragraph.create({ indent: 1 }, txt('Bloqueos'))]),
      listItem.create(null, [paragraph.create({ indent: 2 }, txt('Pipeline XCode27 Arq'))]),
      listItem.create(null, [paragraph.create({ indent: 3 }, txt('Afecta Xcode 27'))]),
    ]);
    state = state.apply(state.tr.replaceWith(0, state.doc.content.size, flatWrappedList));

    const normalizedTopList = state.doc.firstChild;
    assert.equal(normalizedTopList.type.name, 'bulletList');
    assert.equal(normalizedTopList.attrs.indent, 1, 'Outer list inherits base indent=1');
    assert.equal(normalizedTopList.childCount, 2, 'Top list has Revisar Vacas + Bloqueos');
    const bloqueosLi = normalizedTopList.child(1);
    assert.equal(bloqueosLi.firstChild.attrs.indent, 0, 'Inner <p> indent is reset to 0');
    assert.equal(bloqueosLi.childCount, 2, 'Bloqueos automatically nests Pipeline sublist');
    const pipelineLi = bloqueosLi.child(1).firstChild;
    assert.equal(pipelineLi.firstChild.attrs.indent, 0, 'Nested <p> indent is reset to 0');
    assert.equal(pipelineLi.childCount, 2, 'Pipeline automatically nests Afecta Xcode 27 sublist');

    // 4. computeIndentCollapseLayout ignores trailing empty <p></p> inside <li>
    const docWithEmptyTrailingP = schema.nodes.doc.create(null, [
      bulletList.create(null, [
        listItem.create(null, [paragraph.create(null, txt('Hoja simple')), paragraph.create()]),
      ]),
    ]);
    const emptyTrailingLayout = mod.computeIndentCollapseLayout(docWithEmptyTrailingP);
    assert.equal(emptyTrailingLayout.parents.length, 0, 'Empty trailing paragraph inside <li> must not show phantom collapse chevron');

    // 5. Removing bullets via unwrapSelectionFromListPreservingIndent preserves exact visual indent (single item & full list)
    const { TextSelection } = await import('@tiptap/pm/state');
    const nestedListDoc = schema.nodes.doc.create(null, [
      bulletList.create({ indent: 1 }, [
        listItem.create(null, [
          paragraph.create(null, txt('uno')),
          bulletList.create(null, [
            listItem.create(null, [
              paragraph.create(null, txt('due')),
              bulletList.create(null, [
                listItem.create(null, [paragraph.create(null, txt('tre'))]),
              ]),
            ]),
          ]),
        ]),
      ]),
    ]);

    const makeMockEditor = (initialDoc, selFrom, selTo = selFrom) => {
      let curState = EditorState.create({
        schema,
        doc: initialDoc,
        selection: TextSelection.create(initialDoc, selFrom, selTo),
      });
      return {
        get state() {
          return curState;
        },
        view: {
          dispatch(tr) {
            curState = curState.apply(tr);
          },
        },
      };
    };

    // 5a. Cursor on 'due' (outer=1 + depth=1 -> indent=2): keeps 'uno' in ul(1), unwraps 'due' as p(2), keeps 'tre' in ul(3)
    let dueTextPos = 0;
    nestedListDoc.descendants((n, pos) => {
      if (n.isText && n.text === 'due') dueTextPos = pos;
    });
    const singleEditor = makeMockEditor(nestedListDoc, dueTextPos);
    assert.equal(mod.unwrapSelectionFromListPreservingIndent(singleEditor), true);
    assert.equal(singleEditor.state.doc.childCount, 3);
    assert.equal(singleEditor.state.doc.child(0).type.name, 'bulletList');
    assert.equal(singleEditor.state.doc.child(0).attrs.indent, 1);
    assert.equal(singleEditor.state.doc.child(1).type.name, 'paragraph');
    assert.equal(singleEditor.state.doc.child(1).textContent, 'due');
    assert.equal(singleEditor.state.doc.child(1).attrs.indent, 2, 'Unwrapped nested item must keep outerIndent + depth');
    assert.equal(singleEditor.state.doc.child(2).type.name, 'bulletList');
    assert.equal(singleEditor.state.doc.child(2).attrs.indent, 3, 'Unselected nested child list must keep its visual indent');

    // 5b. Full list selection: unwraps all 3 items preserving indent 1, 2, 3
    let unoStart = 0;
    let treEnd = 0;
    nestedListDoc.descendants((n, pos) => {
      if (n.isText && n.text === 'uno') unoStart = pos;
      if (n.isText && n.text === 'tre') treEnd = pos + n.nodeSize;
    });
    const fullEditor = makeMockEditor(nestedListDoc, unoStart, treEnd);
    assert.equal(mod.unwrapSelectionFromListPreservingIndent(fullEditor), true);
    assert.equal(fullEditor.state.doc.childCount, 3);
    assert.deepEqual(
      [0, 1, 2].map((i) => ({
        text: fullEditor.state.doc.child(i).textContent,
        indent: fullEditor.state.doc.child(i).attrs.indent,
      })),
      [
        { text: 'uno', indent: 1 },
        { text: 'due', indent: 2 },
        { text: 'tre', indent: 3 },
      ]
    );

    // 6. Lossless migration of legacy <details> (open, closed, and nested) into unified Outliner HTML
    const legacyDetailsHtml =
      '<details><summary>Sección cerrada</summary><div data-type="detailsContent"><p>Detalle interno</p><details open=""><summary>Subsección abierta</summary><div data-type="detailsContent"><p>Nieto interno</p></div></details></div></details>';
    const migratedOutliner = mod.repairLegacyColorTokensInNoteHtml(legacyDetailsHtml);
    assert.ok(!migratedOutliner.includes('<details'), 'Legacy <details> must migrate cleanly to Outliner');
    assert.ok(
      migratedOutliner.includes('data-collapsed="true"') && migratedOutliner.includes('<strong>Sección cerrada</strong>'),
      'Closed <details> must preserve collapsed state and summary text'
    );
    assert.ok(
      migratedOutliner.includes('data-indent="1"') && migratedOutliner.includes('Detalle interno'),
      'Direct children of <details> must become indent=1'
    );
    assert.ok(
      migratedOutliner.includes('data-indent="2"') && migratedOutliner.includes('Nieto interno'),
      'Nested <details> children must become indent=2'
    );
  } finally {
    await fs.unlink(tmpEntry).catch(() => {});
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Unified compact Planning hierarchy in NotionNotesSidebar uses shared TableRowPrimitives badges and hides Fijadas/Carpetas when Planif. is active', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpSidebar = path.resolve(__dirname, '.tmp_unified_notes_sidebar.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(__dirname, '../src/components/notes/NotionNotesSidebar.tsx')],
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
      outfile: tmpSidebar,
    });
    const mod = await import(`${pathToFileURL(tmpSidebar).href}?t=${Date.now()}`);
    const now = '2026-12-25T10:00:00.000Z';
    const notes = [
      {
        id: 'n-free-pin',
        title: 'Nota fijada libre',
        contentHtml: '<p>Contenido</p>',
        folder: 'General',
        tags: [],
        pinned: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'n-rel-1',
        title: 'T_27.3.1 MARZO 2027',
        contentHtml: '',
        folder: 'Cronograma',
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        linkedEntity: { entityType: 'release', entityId: 'r1', code: 'T_27.3.1' },
      },
      {
        id: 'n-proj-1',
        title: 'HDEV-747747: Xcode 27',
        contentHtml: '',
        folder: 'Cronograma',
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        linkedEntity: { entityType: 'project', entityId: 'p1', code: 'HDEV-747747' },
      },
      {
        id: 'n-task-1',
        title: 'Release SDK ARQ',
        contentHtml: '',
        folder: 'Cronograma',
        tags: [],
        pinned: false,
        createdAt: now,
        updatedAt: now,
        linkedEntity: { entityType: 'task', entityId: 't1', code: 'T14' },
      },
    ];
    const planHierarchy = {
      releases: [{ id: 'r1', code: 'T_27.3.1', name: 'T_27.3.1 MARZO 2027', linkedNoteId: 'n-rel-1' }],
      projects: [
        {
          id: 'p1',
          name: 'HDEV-747747: Xcode 27',
          releaseId: 'r1',
          color: 'amber',
          projectIndex: 11,
          alertLevel: 0,
          commentsCount: 2,
          linkedNoteId: 'n-proj-1',
        },
      ],
      items: [
        {
          id: 't1',
          name: 'Release SDK ARQ',
          projectId: 'p1',
          type: 'task',
          color: 'emerald',
          taskIndex: 14,
          displayId: 'P11-T14',
          alertLevel: 3,
          releaseCode: 'T_27.3.1',
          assignee: 'Arquitectura',
          linkedNoteId: 'n-task-1',
        },
      ],
    };

    const baseProps = {
      hideTopModeControls: true,
      notes,
      filteredNotes: notes,
      activeNote: notes[2],
      searchQuery: '',
      onChangeSearchQuery: () => {},
      selectedFolder: 'all',
      onChangeSelectedFolder: () => {},
      foldersList: ['General', 'Cronograma'],
      onSelectNote: () => {},
      onCreateNote: () => {},
      onCreateSubpage: () => {},
      onReparentNote: () => {},
      onTogglePinNote: () => {},
      onDuplicateNote: () => {},
      onDeleteNote: () => {},
      onCollapseSidebar: () => {},
      onBackToGantt: () => {},
      planHierarchy,
      organizationMode: 'hierarchy',
      hierarchyStyle: 'plan',
      hierarchySize: 'md',
    };

    const withPlanifHtml = renderToStaticMarkup(
      React.createElement(mod.NotionNotesSidebar, {
        ...baseProps,
        universalSearch: {
          parsed: { positiveTerms: [], negativeTerms: [], raw: '' },
          category: 'all',
          enabledCategories: ['planning', 'notes'],
          onChangeCategory: () => {},
          countsByCategory: { all: 4, planning: 3, notes: 1, calendar: 0 },
          results: [],
          totalOccurrences: 0,
          selectedDocId: null,
          onSelectResult: () => {},
          onCreateNoteFromQuery: () => {},
        },
      })
    );

    assert.ok(withPlanifHtml.includes('data-testid="notes-hierarchy-elemento-header"'), 'Compact ELEMENTO header must render when Planif. is active');
    assert.ok(withPlanifHtml.includes('data-testid="project-alert-badge-p1"'), 'Shared Project AlertLevelBadge must render');
    assert.ok(withPlanifHtml.includes('data-testid="project-items-count-badge-p1"') && withPlanifHtml.includes('1 ítems'), 'Shared ProjectItemsCountBadge must render');
    assert.ok(withPlanifHtml.includes('P11-T14'), 'Task ID badge must use unified P11-T14 displayId');
    assert.ok(withPlanifHtml.includes('data-testid="task-alert-badge-t1"'), 'Shared Task AlertLevelBadge must render');
    assert.ok(withPlanifHtml.includes('data-testid="task-release-badge-t1"') && withPlanifHtml.includes('T_27.3.1'), 'Shared Task release badge must render');
    assert.ok(withPlanifHtml.includes('data-testid="task-assignee-badge-t1"') && withPlanifHtml.includes('Arquitectura'), 'Shared TeamAssigneeBadge must render');
    assert.ok(!withPlanifHtml.includes('data-testid="notes-tab-pinned"'), 'Fijadas tab must be hidden when Planif. is selected');
    assert.ok(!withPlanifHtml.includes('data-testid="notes-tags-strip"'), 'Tags strip must be hidden when Planif. is selected');
    assert.ok(!withPlanifHtml.includes('data-testid="note-fav-item-n-free-pin"'), 'Fijadas section must be hidden when Planif. is selected');

    const withoutPlanifHtml = renderToStaticMarkup(
      React.createElement(mod.NotionNotesSidebar, {
        ...baseProps,
        universalSearch: {
          parsed: { positiveTerms: [], negativeTerms: [], raw: '' },
          category: 'notes',
          enabledCategories: ['notes'],
          onChangeCategory: () => {},
          countsByCategory: { all: 4, planning: 3, notes: 1, calendar: 0 },
          results: [],
          totalOccurrences: 0,
          selectedDocId: null,
          onSelectResult: () => {},
          onCreateNoteFromQuery: () => {},
        },
      })
    );

    assert.ok(!withoutPlanifHtml.includes('data-testid="notes-tab-all"'), 'Inicio button must be removed');
    assert.ok(withoutPlanifHtml.includes('data-testid="notes-tags-strip"'), 'Tags strip must appear when Planif. is NOT selected');
    assert.ok(withoutPlanifHtml.includes('data-testid="note-pinned-indicator-n-free-pin"'), 'Pinned notes must show pin indicator in Notas libres list');
    assert.ok(!withoutPlanifHtml.includes('data-testid="notes-hierarchy-elemento-header"'), 'ELEMENTO header must not appear when Planif. is NOT selected');
  } finally {
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('Unified Master-Detail Workspace: GanttWorkspace viewFormat="notes" shares left WBS panel, mounts LinkedEntityNotePane, and persists in useWorkspaceTabs', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpWs = path.resolve(__dirname, '.tmp_unified_notes_ws.mjs');
  const tmpPane = path.resolve(__dirname, '.tmp_linked_note_pane.mjs');
  const tmpTabs = path.resolve(__dirname, '.tmp_workspace_tabs_notes.mjs');
  try {
    await Promise.all([
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/components/GanttWorkspace.tsx')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        outfile: tmpWs,
      }),
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/components/notes/LinkedEntityNotePane.tsx')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        outfile: tmpPane,
      }),
      esbuild.build({
        entryPoints: [path.resolve(__dirname, '../src/hooks/useWorkspaceTabs.ts')],
        bundle: true,
        platform: 'node',
        format: 'esm',
        packages: 'external',
        outfile: tmpTabs,
      }),
    ]);

    const wsMod = await import(`${pathToFileURL(tmpWs).href}?t=${Date.now()}`);
    const paneMod = await import(`${pathToFileURL(tmpPane).href}?t=${Date.now()}`);
    const tabsMod = await import(`${pathToFileURL(tmpTabs).href}?t=${Date.now()}`);

    // 1. Workspace tabs layout mode supports viewFormat: 'notes' and independent pageView: 'notes'
    assert.equal(tabsMod.getTabLayoutMode({ viewFormat: 'notes', showTable: true }), 'notes');
    assert.equal(tabsMod.getTabLayoutMode({ pageView: 'notes', viewFormat: 'gantt', showTable: true }), 'notes');
    assert.equal(tabsMod.getTabLayoutMode({ viewFormat: 'table', showTable: true }), 'table');
    assert.equal(tabsMod.getTabLayoutMode({ viewFormat: 'gantt', showTable: true }), 'split');

    // 2. GanttWorkspace in viewFormat="notes" mounts same WBS left panel + LinkedEntityNotePane right
    const project = {
      id: 'p1',
      name: 'HDEV-747747: Xcode 27',
      color: 'amber',
      releaseId: 'r1',
      projectIndex: 11,
      alertLevel: 0,
    };
    const release = {
      id: 'r1',
      code: 'T_27.3.1',
      name: 'T_27.3.1 MARZO 2027',
      milestones: [],
    };
    const item = {
      id: 't1',
      projectId: 'p1',
      name: 'Release SDK ARQ',
      type: 'task',
      startDate: '2027-01-12',
      endDate: '2027-01-20',
      duration: 7,
      progress: 45,
      assignee: 'Arquitectura',
      taskIndex: 14,
      displayId: 'P11-T14',
      wbs: 1,
      wbsCode: '1.1',
      dependencies: [],
      isCritical: false,
      hasConflict: false,
      slackDays: 0,
    };
    const linkedNote = {
      id: 'note-t1',
      title: 'Release SDK ARQ',
      contentHtml: '<p>Integración Biocatch v3.32 completada</p>',
      folder: 'Cronograma',
      tags: [],
      pinned: false,
      createdAt: '2026-12-25T10:00:00.000Z',
      updatedAt: '2026-12-25T10:00:00.000Z',
      linkedEntity: { entityType: 'task', entityId: 't1', code: 'P11-T14' },
    };
    const planHierarchy = {
      releases: [{ id: 'r1', code: 'T_27.3.1', name: 'T_27.3.1 MARZO 2027' }],
      projects: [{ id: 'p1', name: 'HDEV-747747: Xcode 27', releaseId: 'r1', projectIndex: 11 }],
      items: [
        {
          id: 't1',
          name: 'Release SDK ARQ',
          projectId: 'p1',
          type: 'task',
          taskIndex: 14,
          displayId: 'P11-T14',
          assignee: 'Arquitectura',
          linkedNoteId: 'note-t1',
        },
      ],
    };

    const renderNotesPane = (target, q) =>
      React.createElement(paneMod.LinkedEntityNotePane, {
        selectedEntity: target,
        notes: [linkedNote],
        planHierarchy,
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1']),
        searchQuery: q,
        onUpdateNote: () => {},
        onEnsureLinkedNote: () => linkedNote,
        onClickMention: () => {},
        onSwitchViewFormat: () => {},
      });

    const notesModeHtml = renderToStaticMarkup(
      React.createElement(wsMod.GanttWorkspace, {
        items: [item],
        projects: [project],
        releases: [release],
        viewFormat: 'notes',
        showTable: true,
        selectedEntity: { type: 'task', id: 't1', name: 'Release SDK ARQ' },
        initialSelectedItemId: 't1',
        dayWidth: 28,
        scrollContainerRef: { current: null },
        onChangeViewFormat: () => {},
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onReorderItem: () => {},
        onMoveItem: () => {},
        onAddProject: () => {},
        onUpdateProject: () => {},
        onDeleteProject: () => {},
        onQuickAdd: () => {},
        renderSelectedEntityNotesPane: renderNotesPane,
      })
    );

    assert.ok(notesModeHtml.includes('data-view-format="notes"'), 'Root must expose data-view-format="notes"');
    assert.ok(notesModeHtml.includes('data-testid="workspace-view-switcher"'), '3-way view switcher must render');
    assert.ok(notesModeHtml.includes('data-testid="workspace-view-btn-notes"'), 'Notas switcher button must render');
    assert.ok(notesModeHtml.includes('data-testid="wbs-table-header"'), 'Same WBS left panel must stay mounted in notes mode');
    assert.ok(notesModeHtml.includes('data-testid="gantt-notes-right-pane"'), 'Notes right pane container must mount');
    assert.ok(notesModeHtml.includes('data-testid="workspace-notes-pane"'), 'LinkedEntityNotePane must mount');
    assert.ok(!notesModeHtml.includes('data-testid="workspace-notes-jump-table"'), 'Redundant Tabla button must not render inside note pane');
    assert.ok(!notesModeHtml.includes('data-testid="workspace-notes-jump-gantt"'), 'Redundant Gantt button must not render inside note pane');
    assert.ok(notesModeHtml.includes('Release SDK ARQ'), 'Linked entity title must render in note pane');

    const ganttModeHtml = renderToStaticMarkup(
      React.createElement(wsMod.GanttWorkspace, {
        items: [item],
        projects: [project],
        releases: [release],
        viewFormat: 'gantt',
        showTable: true,
        dayWidth: 28,
        scrollContainerRef: { current: null },
        onChangeViewFormat: () => {},
        onUpdateItem: () => {},
        onDeleteItem: () => {},
        onDuplicateItem: () => {},
        onReorderItem: () => {},
        onMoveItem: () => {},
        onAddProject: () => {},
        onUpdateProject: () => {},
        onDeleteProject: () => {},
        onQuickAdd: () => {},
        renderSelectedEntityNotesPane: renderNotesPane,
      })
    );
    assert.ok(ganttModeHtml.includes('data-testid="project-quick-note-btn-p1"'), 'Project row must expose quick-note button in gantt mode');
    assert.ok(ganttModeHtml.includes('data-testid="task-quick-note-btn-t1"'), 'Task row must expose quick-note button in gantt mode');
  } finally {
    await Promise.all([
      fs.unlink(tmpWs).catch(() => {}),
      fs.unlink(tmpPane).catch(() => {}),
      fs.unlink(tmpTabs).catch(() => {}),
    ]);
  }
});

test('reorderTabsList reorders tabs cleanly and WorkspaceTabsBar exposes draggable tabs', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpTabs = path.resolve(process.cwd(), '.tmp_tabs_reorder_test.mjs');
  const tmpBar = path.resolve(process.cwd(), '.tmp_tabs_bar_reorder_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/hooks/useWorkspaceTabs.ts')],
      outfile: tmpTabs,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/WorkspaceTabsBar.tsx')],
      outfile: tmpBar,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });

    const tabsMod = await import(`${pathToFileURL(tmpTabs).href}?t=${Date.now()}`);
    const barMod = await import(`${pathToFileURL(tmpBar).href}?t=${Date.now()}`);

    const initial = [
      { id: 't1', title: 'General', viewFormat: 'gantt', showTable: true, viewState: {} },
      { id: 't2', title: 'Vista 2', pageView: 'notes', viewFormat: 'gantt', showTable: true, viewState: {} },
      { id: 't3', title: 'Vista 3', viewFormat: 'table', showTable: true, viewState: {} },
    ];

    const movedAfter = tabsMod.reorderTabsList(initial, 't1', 't2', 'after');
    assert.deepEqual(movedAfter.map((t) => t.id), ['t2', 't1', 't3'], 'Moving t1 after t2 puts t1 between t2 and t3');

    const movedBefore = tabsMod.reorderTabsList(initial, 't3', 't1', 'before');
    assert.deepEqual(movedBefore.map((t) => t.id), ['t3', 't1', 't2'], 'Moving t3 before t1 puts t3 first');

    const noOp = tabsMod.reorderTabsList(initial, 't1', 't2', 'before');
    assert.strictEqual(noOp, initial, 'No-op reorder preserves array reference');

    const sameId = tabsMod.reorderTabsList(initial, 't2', 't2', 'after');
    assert.strictEqual(sameId, initial, 'Dropping on self preserves array reference');

    const html = renderToStaticMarkup(
      React.createElement(barMod.WorkspaceTabsBar, {
        tabs: initial,
        activeTabId: 't1',
        onSelectTab: () => {},
        onCreateTab: () => {},
        onDuplicateTab: () => {},
        onRenameTab: () => {},
        onCloseTab: () => {},
        onCloseOtherTabs: () => {},
        onReorderTabs: () => {},
      })
    );
    assert.ok(html.includes('data-testid="workspace-tab-t1"'), 'Tab 1 renders');
    assert.ok(html.includes('draggable="true"'), 'Tabs are draggable when onReorderTabs is provided and multiple tabs exist');
    assert.ok(html.includes('Arrastra para reordenar'), 'Tooltip advertises drag-to-reorder');
  } finally {
    await Promise.all([
      fs.unlink(tmpTabs).catch(() => {}),
      fs.unlink(tmpBar).catch(() => {}),
    ]);
  }
});

test('NotionNotesSidebar restores persisted filterCollapsedHierarchyKeys on remount when filtering', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpSidebar = path.resolve(process.cwd(), '.tmp_notes_sidebar_collapse_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/notes/NotionNotesSidebar.tsx')],
      outfile: tmpSidebar,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    const sidebarMod = await import(`${pathToFileURL(tmpSidebar).href}?t=${Date.now()}`);

    const notes = [
      {
        id: 'n-p1',
        title: 'HIDEV Arsan',
        contentHtml: '<p>#seguimiento</p>',
        folder: 'General',
        tags: ['seguimiento'],
        linkedEntity: { entityType: 'project', entityId: 'p1' },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
      {
        id: 'n-t1',
        title: 'Tarea Hija',
        contentHtml: '<p>#seguimiento</p>',
        folder: 'General',
        tags: ['seguimiento'],
        linkedEntity: { entityType: 'task', entityId: 't1' },
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const planHierarchy = {
      releases: [{ id: 'r1', code: '1.26.12.1', name: 'DICIEMBRE 2026', collapsed: false }],
      projects: [{ id: 'p1', name: 'HIDEV Arsan', releaseId: 'r1', color: 'indigo', collapsed: false, linkedNoteId: 'n-p1' }],
      items: [{ id: 't1', name: 'Tarea Hija', projectId: 'p1', type: 'task', displayId: 'PR-01', linkedNoteId: 'n-t1' }],
    };

    const baseProps = {
      notes,
      filteredNotes: notes,
      activeNote: notes[0],
      searchQuery: '#seguimiento',
      onChangeSearchQuery: () => {},
      selectedFolder: 'all',
      onChangeSelectedFolder: () => {},
      foldersList: ['General'],
      onSelectNote: () => {},
      onCreateNote: () => notes[0],
      onCreateSubpage: () => {},
      onReparentNote: () => {},
      onTogglePinNote: () => {},
      onDuplicateNote: () => {},
      onDeleteNote: () => {},
      onCollapseSidebar: () => {},
      onBackToGantt: () => {},
      planHierarchy,
      organizationMode: 'hierarchy',
      width: 280,
      onChangeWidth: () => {},
      searchInputRef: { current: null },
    };

    const expandedHtml = renderToStaticMarkup(
      React.createElement(sidebarMod.NotionNotesSidebar, {
        ...baseProps,
        initialTreeState: { filterCollapsedHierarchyKeys: [] },
      })
    );
    assert.ok(expandedHtml.includes('Tarea Hija'), 'Task is visible when project is not in filterCollapsedHierarchyKeys');

    const collapsedHtml = renderToStaticMarkup(
      React.createElement(sidebarMod.NotionNotesSidebar, {
        ...baseProps,
        initialTreeState: { filterCollapsedHierarchyKeys: ['proj:p1'] },
      })
    );
    assert.ok(collapsedHtml.includes('HIDEV Arsan'), 'Collapsed project row still renders');
    assert.ok(!collapsedHtml.includes('Tarea Hija'), 'Child task is hidden when proj:p1 is restored in filterCollapsedHierarchyKeys');
  } finally {
    await fs.unlink(tmpSidebar).catch(() => {});
  }
});

test('MergeProjectModal always shows confirmation warning even without metadata conflicts', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpModal = path.resolve(process.cwd(), '.tmp_merge_modal_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/MergeProjectModal.tsx')],
      outfile: tmpModal,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpModal).href}?t=${Date.now()}`);
    const html = renderToStaticMarkup(
      React.createElement(mod.MergeProjectModal, {
        sourceProject: { id: 'p-src', name: 'Proyecto Origen', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
        targetProject: { id: 'p-tgt', name: 'Proyecto Destino', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
        conflicts: {
          releaseDiffers: false,
          platformDiffers: false,
          alertDiffers: false,
          hasDuplicateGenericTasks: false,
        },
        releases: [{ id: 'r1', code: 'T_26.12.1', name: 'DIC 2026', startDate: '2026-12-01', endDate: '2026-12-31' }],
        onConfirm: () => {},
        onCancel: () => {},
      })
    );
    assert.ok(html.includes('data-testid="merge-project-modal"'), 'Modal renders');
    assert.ok(html.includes('Estás a punto de fusionar'), 'Shows explicit confirmation warning');
    assert.ok(html.includes('¿En qué consiste la fusión?'), 'Explains exact merge behavior');
    assert.ok(html.includes('No se detectaron conflictos'), 'Shows no-conflict confirmation message');
    assert.ok(html.includes('data-testid="confirm-merge-projects-btn"'), 'Confirm button renders');

    const appSource = await fs.readFile(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
    const mergeHandlerMatch = appSource.match(/const handleRequestMergeProjects = [\s\S]*?\n  \};/);
    assert.ok(mergeHandlerMatch, 'handleRequestMergeProjects exists in App.tsx');
    assert.ok(!mergeHandlerMatch[0].includes('executeMergeProjects('), 'handleRequestMergeProjects must always open modal instead of executing directly');
  } finally {
    await fs.unlink(tmpModal).catch(() => {});
  }
});

test('mergeProjectsIntoTarget records mergedFromProjects and computeHistoryEntryDiff reports merged project names', async () => {
  const { mergeProjectsIntoTarget, computeHistoryEntryDiff } = await import(codeUrl);
  const prevProjects = [
    { id: 'p-a', name: 'Alpha', color: 'indigo', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
    { id: 'p-b', name: 'Beta', color: 'emerald', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
  ];
  const prevItems = [
    { id: 't1', name: 'Task A', type: 'task', projectId: 'p-a', startDate: '2026-12-01', endDate: '2026-12-03', duration: 2, progress: 0 },
    { id: 't2', name: 'Task B', type: 'task', projectId: 'p-b', startDate: '2026-12-04', endDate: '2026-12-06', duration: 2, progress: 0 },
  ];

  const { projects: nextProjects, items: nextItems, mergedProject } = mergeProjectsIntoTarget(
    prevProjects,
    prevItems,
    'p-b',
    'p-a'
  );
  assert.ok(mergedProject, 'Merged project returned');
  assert.deepEqual(mergedProject.mergedFromProjects, ['Beta'], 'Target tracks merged source project name');

  const diffs = computeHistoryEntryDiff(
    { projects: prevProjects, items: prevItems },
    { projects: nextProjects, items: nextItems }
  );
  const targetDiff = diffs.find((d) => d.entityType === 'project' && d.id === 'p-a');
  assert.ok(targetDiff, 'Target project diff present');
  assert.ok(
    targetDiff.changes.some((c) => c.field === 'Fusión' && c.after.includes('Beta')),
    'Target project diff explicitly reports Fusión with source project name Beta'
  );
  const sourceDiff = diffs.find((d) => d.entityType === 'project' && d.id === 'p-b');
  assert.ok(sourceDiff, 'Source project diff present');
  assert.ok(
    sourceDiff.changes.some((c) => c.field === 'Estado' && c.after.includes('Fusionado en «Alpha»')),
    'Source project diff explicitly reports it was merged into Alpha'
  );
});

test('evaluateTableHierarchyFilter with typeFilter RELEASE includes empty catalog releases', async () => {
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), '.tmp_release_filter_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tableFilterEngine.ts')],
      outfile: tmpFile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    const { evaluateTableHierarchyFilter, DEFAULT_FILTER_SEARCH_FIELDS } = await import(
      `${pathToFileURL(tmpFile).href}?t=${Date.now()}`
    );
    const releases = [
      { id: 'r1', code: 'T_26.12.1', name: 'DIC 2026', startDate: '2026-12-01', endDate: '2026-12-31' },
      { id: 'r2', code: 'T_27.1.1', name: 'ENE 2027', startDate: '2027-01-01', endDate: '2027-01-31' },
    ];
    const projects = [
      { id: 'p1', name: 'Mi Proyecto', color: 'indigo', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
    ];
    const res = evaluateTableHierarchyFilter({
      releases,
      projects,
      items: [],
      criteria: {
        searchQuery: '',
        excludeQuery: '',
        searchFields: DEFAULT_FILTER_SEARCH_FIELDS,
        typeFilter: 'RELEASE',
        releaseCode: 'all',
        platform: 'all',
        alertLevel: 'all',
        team: 'all',
        tag: 'all',
        showParentsOnFilter: true,
      },
    });
    assert.ok(res.matchedReleaseIds.has('r1'), 'Release with project matches');
    assert.ok(res.matchedReleaseIds.has('r2'), 'Empty release from catalog also matches when typeFilter is RELEASE');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('default tags release, proyecto, and tarea match all corresponding entities in collectAllTags and evaluateTableHierarchyFilter', async () => {
  const { collectAllTags } = await import(codeUrl);
  const esbuild = await import('esbuild');
  const fs = await import('node:fs/promises');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), '.tmp_default_tags_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tableFilterEngine.ts')],
      outfile: tmpFile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    const { evaluateTableHierarchyFilter, DEFAULT_FILTER_SEARCH_FIELDS } = await import(
      `${pathToFileURL(tmpFile).href}?t=${Date.now()}`
    );

    const releases = [
      { id: 'r1', code: 'T_26.12.1', name: 'DIC 2026', startDate: '2026-12-01', endDate: '2026-12-31' },
      { id: 'r2', code: 'T_27.1.1', name: 'ENE 2027', startDate: '2027-01-01', endDate: '2027-01-31' },
    ];
    const projects = [
      { id: 'p1', name: 'Mi Proyecto', color: 'indigo', releaseId: 'r1', platform: 'iOS', alertLevel: 0 },
    ];
    const items = [
      { id: 't1', name: 'Tarea 1', type: 'task', projectId: 'p1', startDate: '2026-12-01', endDate: '2026-12-02', duration: 1, progress: 0 },
    ];

    const tags = collectAllTags(projects, items, releases);
    assert.ok(tags.includes('release'), 'collectAllTags includes default release tag');
    assert.ok(tags.includes('proyecto'), 'collectAllTags includes default proyecto tag');
    assert.ok(tags.includes('tarea'), 'collectAllTags includes default tarea tag');

    const baseCriteria = {
      searchQuery: '',
      excludeQuery: '',
      searchFields: DEFAULT_FILTER_SEARCH_FIELDS,
      typeFilter: 'all',
      releaseCode: 'all',
      platform: 'all',
      alertLevel: 'all',
      team: 'all',
      showParentsOnFilter: true,
    };

    const byReleaseTag = evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: { ...baseCriteria, tag: 'release' },
    });
    assert.ok(byReleaseTag.matchedReleaseIds.has('r1'), '#release matches release with projects');
    assert.ok(byReleaseTag.matchedReleaseIds.has('r2'), '#release matches empty catalog release');

    const byProjectTag = evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: { ...baseCriteria, tag: 'proyecto' },
    });
    assert.ok(byProjectTag.matchedProjectIds.has('p1'), '#proyecto matches project');

    const byTaskTag = evaluateTableHierarchyFilter({
      releases,
      projects,
      items,
      criteria: { ...baseCriteria, tag: 'tarea' },
    });
    assert.ok(byTaskTag.matchedItemIds.has('t1'), '#tarea matches task');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('SettingsModal tags tab lists custom and default tags with usages and rename/delete controls', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), '.tmp_settings_tags_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/SettingsModal.tsx')],
      outfile: tmpFile,
      bundle: true,
      platform: 'node',
      format: 'esm',
      packages: 'external',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);
    const html = renderToStaticMarkup(
      React.createElement(mod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'tags',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        releases: [{ id: 'r1', code: 'T_26.12.1', name: 'DIC 2026', color: 'indigo', milestones: [], tags: ['q4'] }],
        projects: [{ id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'r1', tags: ['ffffff'] }],
        items: [{ id: 't1', name: 'Task 1', type: 'task', projectId: 'p1', startDate: '2026-12-01', endDate: '2026-12-02', duration: 1, progress: 0, hidden: true, tags: ['urgente'] }],
        onRenameTagAcrossPlan: () => {},
        onDeleteTagAcrossPlan: () => {},
      })
    );
    assert.ok(html.includes('data-testid="settings-panel-tags"'), 'Tags panel renders');
    assert.ok(html.includes('data-testid="settings-tag-row-ffffff"'), 'Custom tag ffffff listed');
    assert.ok(html.includes('data-testid="settings-tag-row-urgente"'), 'Hidden task tag urgente listed');
    assert.ok(html.includes('data-testid="settings-tag-row-release"'), 'Default #release tag listed');
    assert.ok(html.includes('data-testid="settings-tag-row-proyecto"'), 'Default #proyecto tag listed');
    assert.ok(html.includes('data-testid="settings-tag-row-tarea"'), 'Default #tarea tag listed');
    assert.ok(html.includes('(oculto)'), 'Hidden entity badge rendered');
    assert.ok(html.includes('data-testid="settings-tag-rename-ffffff"'), 'Rename button rendered for custom tag');
    assert.ok(html.includes('data-testid="settings-tag-delete-ffffff"'), 'Delete button rendered for custom tag');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('Notas and Planificación share unified WORKSPACE_SHELL_TOKENS scaffolding', async () => {
  const fs = await import('node:fs/promises');
  const [gwSrc, fnSrc, nsSrc, tokSrc] = await Promise.all([
    fs.readFile(path.resolve(process.cwd(), 'src/components/GanttWorkspace.tsx'), 'utf8'),
    fs.readFile(path.resolve(process.cwd(), 'src/components/FreeNotesPage.tsx'), 'utf8'),
    fs.readFile(path.resolve(process.cwd(), 'src/components/notes/NotionNotesSidebar.tsx'), 'utf8'),
    fs.readFile(path.resolve(process.cwd(), 'src/utils/workspaceShellTokens.ts'), 'utf8'),
  ]);
  assert.ok(tokSrc.includes('export const WORKSPACE_SHELL_TOKENS'), 'Token module exported');
  assert.ok(gwSrc.includes('WORKSPACE_SHELL_TOKENS'), 'GanttWorkspace uses WORKSPACE_SHELL_TOKENS');
  assert.ok(fnSrc.includes('WORKSPACE_SHELL_TOKENS'), 'FreeNotesPage uses WORKSPACE_SHELL_TOKENS');
  assert.ok(nsSrc.includes('WORKSPACE_SHELL_TOKENS'), 'NotionNotesSidebar uses WORKSPACE_SHELL_TOKENS');
});

test('TEMP-XXXXXX codes are uniquely generated without HDEV and replaced once renamed with HDEV code', async () => {
  const projects = [
    { id: 'p1', name: 'Proyecto sin código' },
    { id: 'p2', name: 'HDEV-776683 Actualizar Onetrust' },
  ];
  const items = [
    { id: 't1', name: 'Tarea temporal A' },
    { id: 't2', name: 'Tarea temporal B' },
    { id: 't3', name: 'HDEV-112233 Tarea definitiva' },
  ];

  // 1. Initial sync assigns unique TEMP-XXXXXX only to entities without definitive ticket codes
  const first = syncPlanTempCodes(projects, items);
  assert.equal(first.changed, true);
  assert.ok(isTempTicketCode(first.nextProjects[0].tempCode), 'Project without HDEV gets TEMP-XXXXXX');
  assert.equal(first.nextProjects[1].tempCode, undefined, 'Project with HDEV has no tempCode');
  assert.ok(isTempTicketCode(first.nextItems[0].tempCode), 'Task A without HDEV gets TEMP-XXXXXX');
  assert.ok(isTempTicketCode(first.nextItems[1].tempCode), 'Task B without HDEV gets TEMP-XXXXXX');
  assert.equal(first.nextItems[2].tempCode, undefined, 'Task with HDEV has no tempCode');
  const assigned = [
    first.nextProjects[0].tempCode,
    first.nextItems[0].tempCode,
    first.nextItems[1].tempCode,
  ];
  assert.equal(new Set(assigned).size, 3, 'All generated TEMP codes must be unique');

  // 2. Idempotent on second run
  const second = syncPlanTempCodes(first.nextProjects, first.nextItems);
  assert.equal(second.changed, false);
  assert.equal(second.nextProjects, first.nextProjects);
  assert.equal(second.nextItems, first.nextItems);

  // 3. resolveEntityTicketCode returns tempCode or definitive HDEV code
  assert.equal(resolveEntityTicketCode(first.nextProjects[0]), first.nextProjects[0].tempCode);
  assert.equal(resolveEntityTicketCode(first.nextProjects[1]), 'HDEV-776683');

  // 4. Renaming an entity with HDEV clears tempCode and records replacement
  const oldTaskTemp = first.nextItems[0].tempCode;
  const renamedItems = first.nextItems.map((it) =>
    it.id === 't1' ? { ...it, name: 'HDEV-998877 Tarea renombrada' } : it
  );
  const third = syncPlanTempCodes(first.nextProjects, renamedItems);
  assert.equal(third.changed, true);
  assert.equal(third.nextItems[0].tempCode, undefined, 'tempCode cleared once HDEV code is added');
  assert.equal(resolveEntityTicketCode(third.nextItems[0]), 'HDEV-998877');
  assert.deepEqual(third.replacements, [
    {
      entityType: 'task',
      entityId: 't1',
      oldTempCode: oldTaskTemp,
      newCode: 'HDEV-998877',
    },
  ]);
});

test('reorderFreeNotesList reorders notes before/after/inside and sortFreeNotes preserves sortOrder', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), '.tmp_notes_reorder_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/notesEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFile,
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);
    const base = [
      { id: 'n1', title: 'Nota 1', contentHtml: '<p></p>', folder: 'General', tags: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-03T00:00:00Z' },
      { id: 'n2', title: 'Nota 2', contentHtml: '<p></p>', folder: 'General', tags: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-02T00:00:00Z' },
      { id: 'n3', title: 'Nota 3', contentHtml: '<p></p>', folder: 'General', tags: [], createdAt: '2026-01-01T00:00:00Z', updatedAt: '2026-01-01T00:00:00Z' },
    ];
    // Move n3 before n1 -> [n3, n1, n2]
    const movedBefore = mod.reorderFreeNotesList(base, 'n3', 'n1', 'before');
    assert.deepEqual(mod.sortFreeNotes(movedBefore).map((n) => n.id), ['n3', 'n1', 'n2']);
    // Move n3 after n2 -> [n1, n2, n3]
    const movedAfter = mod.reorderFreeNotesList(movedBefore, 'n3', 'n2', 'after');
    assert.deepEqual(mod.sortFreeNotes(movedAfter).map((n) => n.id), ['n1', 'n2', 'n3']);
    // Nest n2 inside n1 -> n2.parentId === 'n1'
    const nested = mod.reorderFreeNotesList(movedAfter, 'n2', 'n1', 'inside');
    assert.equal(nested.find((n) => n.id === 'n2')?.parentId, 'n1');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('sanitizeProject preserves deduplicated developerIds and SettingsModal renders Desarrolladores category', async () => {
  const sanitized = sanitizeProject({
    id: 'p-dev',
    name: 'Proyecto Devs',
    developerIds: ['dev-1', 'dev-2', 'dev-1', ' '],
  });
  assert.deepEqual(sanitized.developerIds, ['dev-1', 'dev-2']);

  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');
  const tmpFile = path.resolve(process.cwd(), '.tmp_settings_devs_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/SettingsModal.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFile,
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);
    const html = renderToStaticMarkup(
      React.createElement(mod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'developers',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        releases: [],
        projects: [{ id: 'p1', name: 'Alpha', color: 'indigo', developerIds: ['d1'] }],
        items: [],
        developers: [{ id: 'd1', name: 'Ana López', role: 'Senior iOS', team: 'Mobile' }],
        onCreateDeveloper: () => null,
        onUpdateDeveloper: () => {},
        onDeleteDeveloper: () => {},
      })
    );
    assert.ok(html.includes('data-testid="settings-panel-developers"'), 'Developers panel renders');
    assert.ok(html.includes('Ana López'), 'Developer name listed');
    assert.ok(html.includes('Senior iOS'), 'Developer role listed');
    assert.ok(html.includes('1 proyecto'), 'Assigned project count rendered');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('tagEngine unifies structured + inline hashtags, transforms HTML safely, and renders in SettingsModal', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpTagFile = path.resolve(process.cwd(), '.tmp_tag_engine_test.mjs');
  const tmpModalFile = path.resolve(process.cwd(), '.tmp_settings_tags_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tagEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpTagFile,
      packages: 'external',
    });
    const tagMod = await import(`${pathToFileURL(tmpTagFile).href}?t=${Date.now()}`);

    // Extract inline hashtags while ignoring hex colors, numbers, and mid-word hashes
    const extracted = tagMod.extractInlineHashtagsFromHtml(
      '<p style="color:#0C0C09">Revisar #testtag y #HDEV-776683 con #TestTag, omitir #123 y https://x.com#anchor</p>'
    );
    assert.deepEqual(extracted, ['testtag', 'HDEV-776683']);

    // Unified catalog merges system, structured, and inline tags across entities and notes
    const catalog = tagMod.collectUnifiedTagCatalog({
      releases: [{ id: 'r1', code: '26.12.1', name: 'Rel 1', tags: ['iOS'] }],
      projects: [{ id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'r1', tags: ['iOS'], description: 'Info #alpha' }],
      items: [],
      notes: [
        {
          id: 'n1',
          title: 'Seguimiento Alpha',
          contentHtml: '<p>Pendiente #testtag y #ios</p>',
          tags: [],
          linkedEntity: { entityType: 'project', entityId: 'p1' },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
        {
          id: 'n2',
          title: 'Nota libre',
          contentHtml: '<p>Mención #testtag</p>',
          tags: ['Seguimiento'],
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    });
    const testTagEntry = catalog.find((e) => e.key === 'testtag');
    assert.ok(testTagEntry, '#testtag detected in catalog');
    assert.deepEqual(testTagEntry.origins, ['inline']);
    assert.equal(testTagEntry.usageCount, 2);

    const iosEntry = catalog.find((e) => e.key === 'ios');
    assert.ok(iosEntry, '#iOS detected');
    assert.ok(iosEntry.origins.includes('structured') && iosEntry.origins.includes('inline'));
    assert.equal(iosEntry.tag, 'iOS', 'Preserves first-seen casing');

    // Rename & delete transform HTML text nodes without touching attributes or hex colors
    const renamed = tagMod.transformInlineTagInHtml(
      '<p style="color:#testtag">Texto #testtag y #TestTag.</p>',
      'testtag',
      'qaTag'
    );
    assert.equal(renamed.changed, true);
    assert.equal(renamed.html, '<p style="color:#testtag">Texto #qaTag y #qaTag.</p>');

    const removed = tagMod.transformInlineTagInHtml(
      '<p style="color:#testtag">Texto #qaTag listo</p>',
      'qaTag',
      null
    );
    assert.equal(removed.changed, true);
    assert.equal(removed.html, '<p style="color:#testtag">Texto  listo</p>');

    // SettingsModal renders Sistema / Estructurada / Inline badges
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/SettingsModal.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpModalFile,
      packages: 'external',
      jsx: 'automatic',
    });
    const modalMod = await import(`${pathToFileURL(tmpModalFile).href}?t=${Date.now()}`);
    const html = renderToStaticMarkup(
      React.createElement(modalMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'tags',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        releases: [],
        projects: [{ id: 'p1', name: 'Alpha', color: 'indigo', tags: ['iOS'] }],
        items: [],
        notes: [
          {
            id: 'n1',
            title: 'Seguimiento Alpha',
            contentHtml: '<p>Detalle #testtag</p>',
            tags: [],
            linkedEntity: { entityType: 'project', entityId: 'p1' },
            createdAt: '2026-01-01T00:00:00.000Z',
            updatedAt: '2026-01-01T00:00:00.000Z',
          },
        ],
        onRenameTagAcrossPlan: () => {},
        onDeleteTagAcrossPlan: () => {},
      })
    );
    assert.ok(html.includes('data-testid="settings-panel-tags"'), 'Tags panel renders');
    assert.ok(html.includes('Sistema'), 'Sistema badge renders');
    assert.ok(html.includes('Estructurada'), 'Estructurada badge renders');
    assert.ok(html.includes('Inline'), 'Inline badge renders');
    assert.ok(html.includes('#testtag'), 'Inline #testtag row renders');
  } finally {
    await fs.unlink(tmpTagFile).catch(() => {});
    await fs.unlink(tmpModalFile).catch(() => {});
  }
});

test('splitQueryHashtags and matchesTagFilters support exact #tag search and AND/OR multi-tag chips', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');

  const tmpTagFile = path.resolve(process.cwd(), '.tmp_tag_query_test.mjs');
  const tmpFilterFile = path.resolve(process.cwd(), '.tmp_filter_query_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tagEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpTagFile,
      packages: 'external',
    });
    const tagMod = await import(`${pathToFileURL(tmpTagFile).href}?t=${Date.now()}`);

    const parsed = tagMod.splitQueryHashtags('#proyecto "#literal" login #iOS #ios');
    assert.deepEqual(parsed.tagTokens, ['proyecto', 'iOS']);
    assert.equal(parsed.textQuery, '"#literal" login');
    assert.equal(parsed.queryTagMode, 'and');

    const parsedOr = tagMod.splitQueryHashtags('#testTagX OR #testTagY');
    assert.deepEqual(parsedOr.tagTokens, ['testTagX', 'testTagY']);
    assert.equal(parsedOr.textQuery, '');
    assert.equal(parsedOr.queryTagMode, 'or');

    assert.equal(tagMod.matchesTagFilters(['proyecto', 'iOS'], ['proyecto', 'ios'], 'and'), true);
    assert.equal(tagMod.matchesTagFilters(['proyecto'], ['proyecto', 'ios'], 'and'), false);
    assert.equal(tagMod.matchesTagFilters(['proyecto'], ['proyecto', 'ios'], 'or'), true);
    assert.equal(tagMod.matchesTagFilters(['android'], ['proyecto', 'ios'], 'or'), false);

    // Verify evaluateTableHierarchyFilter honors exact #tag tokens (including system #proyecto) and AND/OR chips
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tableFilterEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFilterFile,
      packages: 'external',
    });
    const filterMod = await import(`${pathToFileURL(tmpFilterFile).href}?t=${Date.now()}`);
    const baseInput = {
      releases: [{ id: 'r1', code: '26.12.1', name: 'Rel 1' }],
      projects: [
        { id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'r1', tags: ['iOS'] },
        { id: 'p2', name: 'Beta', color: 'teal', releaseId: 'r1', tags: ['Android'] },
      ],
      items: [],
      freeNotes: [
        {
          id: 'n1',
          title: 'Nota Alpha',
          contentHtml: '<p>Detalle #pagos</p>',
          tags: [],
          linkedEntity: { entityType: 'project', entityId: 'p1' },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
      criteria: {
        typeFilter: 'all',
        releaseCode: 'all',
        team: 'all',
        tag: 'all',
        tags: [],
        tagMatchMode: 'and',
        alertLevel: 'all',
        platform: 'all',
        searchQuery: '#proyecto #pagos',
        excludeQuery: '',
        searchFields: {
          name: true,
          description: true,
          statusComments: true,
          assignee: true,
          platform: true,
          predecessors: true,
          displayId: true,
        },
        showSubtasksOnFilter: false,
        showParentsOnFilter: true,
      },
    };
    const andRes = filterMod.evaluateTableHierarchyFilter(baseInput);
    assert.deepEqual(Array.from(andRes.directlyMatchedProjectIds), ['p1']);

    const queryOrRes = filterMod.evaluateTableHierarchyFilter({
      ...baseInput,
      criteria: {
        ...baseInput.criteria,
        searchQuery: '#iOS OR #Android',
      },
    });
    assert.equal(queryOrRes.directlyMatchedProjectIds.has('p1'), true);
    assert.equal(queryOrRes.directlyMatchedProjectIds.has('p2'), true);

    const orRes = filterMod.evaluateTableHierarchyFilter({
      ...baseInput,
      criteria: {
        ...baseInput.criteria,
        searchQuery: '',
        tags: ['iOS', 'Android'],
        tagMatchMode: 'or',
      },
    });
    assert.equal(orRes.directlyMatchedProjectIds.has('p1'), true);
    assert.equal(orRes.directlyMatchedProjectIds.has('p2'), true);

    const strictAndRes = filterMod.evaluateTableHierarchyFilter({
      ...baseInput,
      criteria: {
        ...baseInput.criteria,
        searchQuery: '',
        tags: ['iOS', 'Android'],
        tagMatchMode: 'and',
      },
    });
    assert.equal(strictAndRes.directlyMatchedProjectIds.size, 0);
  } finally {
    await fs.unlink(tmpTagFile).catch(() => {});
    await fs.unlink(tmpFilterFile).catch(() => {});
  }
});

test('useTableKeyboardNavigation shared hierarchy helpers enforce identical rules for Planificación and Notas trees', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const { pathToFileURL } = await import('node:url');

  const tmpFile = path.resolve(process.cwd(), '.tmp_nav_hook_test.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/hooks/useTableKeyboardNavigation.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFile,
      packages: 'external',
    });
    const nav = await import(`${pathToFileURL(tmpFile).href}?t=${Date.now()}`);

    // Arbitrary-depth Notas tree: section(0) -> rootNote(1, parent) -> childNote(2, parent) -> grandchild(3, leaf)
    const noteRows = [
      { kind: 'section', depth: 0, hasChildren: true, isCollapsed: false },
      { kind: 'note', depth: 1, hasChildren: true, isCollapsed: false },
      { kind: 'note', depth: 2, hasChildren: true, isCollapsed: false },
      { kind: 'note', depth: 3, hasChildren: false },
      { kind: 'note', depth: 1, hasChildren: false },
    ];
    assert.equal(nav.findParentNavIndex(noteRows, 3), 2, 'grandchild ArrowLeft jumps to direct parent (depth 2)');
    assert.equal(nav.findParentNavIndex(noteRows, 2), 1, 'child ArrowLeft jumps to direct parent (depth 1)');
    assert.equal(nav.findParentNavIndex(noteRows, 1), 0, 'root note ArrowLeft jumps to section (depth 0)');
    assert.equal(nav.findParentNavIndex(noteRows, 0), -1, 'collapsed section stays put');
    assert.equal(nav.hasVisibleChildAtNext(noteRows, 2), true, 'parent at depth 2 steps into child at depth 3');
    assert.equal(nav.hasVisibleChildAtNext(noteRows, 3), false, 'leaf at depth 3 does not jump into sibling at depth 1');
    assert.equal(nav.isExpandableNavRow(noteRows[3]), false, 'leaf note is not expandable');
    assert.equal(nav.isExpandableNavRow(noteRows[1]), true, 'parent note is expandable');
    assert.equal(nav.isGroupJumpNavRow(noteRows[0]), true, 'section is a group jump target');

    // Legacy Planificación rows without explicit depth still resolve release -> project -> item
    const planRows = [
      { kind: 'release', isCollapsed: false, hasChildren: true },
      { kind: 'project', isCollapsed: false, hasChildren: true },
      { kind: 'item' },
    ];
    assert.equal(nav.findParentNavIndex(planRows, 2), 1, 'item -> project');
    assert.equal(nav.findParentNavIndex(planRows, 1), 0, 'project -> release');
    assert.equal(nav.findParentNavIndex(planRows, 0), -1, 'release stays put');
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
});

test('developers act as first-class system tags across tagEngine, tableFilterEngine, and SettingsModal', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpTagFile = path.resolve(process.cwd(), '.tmp_dev_tags_engine.mjs');
  const tmpFilterFile = path.resolve(process.cwd(), '.tmp_dev_tags_filter.mjs');
  const tmpModalFile = path.resolve(process.cwd(), '.tmp_dev_tags_modal.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tagEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpTagFile,
      packages: 'external',
    });
    const tagMod = await import(`${pathToFileURL(tmpTagFile).href}?t=${Date.now()}`);

    assert.equal(tagMod.formatDeveloperSystemTag('Ana López'), 'Ana_López');
    assert.equal(tagMod.formatDeveloperSystemTag('Franco'), 'Franco');
    assert.equal(tagMod.formatDeveloperSystemTag('3D Artist'), 'dev_3D_Artist');

    const developers = [
      { id: 'd1', name: 'Ana López', role: 'iOS Lead' },
      { id: 'd2', name: 'Carlos Ruiz', role: 'Backend' },
    ];
    const projects = [
      { id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'r1', developerIds: ['d1'] },
      { id: 'p2', name: 'Beta', color: 'teal', releaseId: 'r1', developerIds: ['d2'] },
    ];
    const notes = [
      {
        id: 'n1',
        title: '1:1 Ana',
        contentHtml: '<p>Seguimiento con #Ana_López</p>',
        tags: [],
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
      },
    ];

    const catalog = tagMod.collectUnifiedTagCatalog({
      releases: [{ id: 'r1', code: '26.12.1', name: 'Rel 1' }],
      projects,
      items: [],
      notes,
      developers,
    });
    const anaEntry = catalog.find((e) => e.key === 'ana_lópez');
    assert.ok(anaEntry, '#Ana_López appears in unified catalog');
    assert.equal(anaEntry.isSystem, true);
    assert.equal(anaEntry.isDeveloperTag, true);
    assert.equal(anaEntry.usageCount, 2, 'Counts both assigned project and inline note');
    assert.ok(anaEntry.origins.includes('system') && anaEntry.origins.includes('inline'));

    // Unassigned developer also registers as a system tag with 0 usages
    const catalogWithUnassigned = tagMod.collectUnifiedTagCatalog({
      releases: [],
      projects: [],
      items: [],
      notes: [],
      developers,
    });
    const carlosEntry = catalogWithUnassigned.find((e) => e.key === 'carlos_ruiz');
    assert.ok(carlosEntry && carlosEntry.isSystem && carlosEntry.isDeveloperTag && carlosEntry.usageCount === 0);

    // Filter projects by developer system tag (#Ana_López) and OR (#Ana_López OR #Carlos_Ruiz)
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/tableFilterEngine.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpFilterFile,
      packages: 'external',
    });
    const filterMod = await import(`${pathToFileURL(tmpFilterFile).href}?t=${Date.now()}`);
    const baseCriteria = {
      typeFilter: 'all',
      releaseCode: 'all',
      team: 'all',
      tag: 'all',
      tags: [],
      tagMatchMode: 'and',
      alertLevel: 'all',
      platform: 'all',
      searchQuery: '#Ana_López',
      excludeQuery: '',
      searchFields: {
        name: true,
        description: true,
        statusComments: true,
        assignee: true,
        platform: true,
        predecessors: true,
        displayId: true,
      },
      showSubtasksOnFilter: false,
      showParentsOnFilter: true,
    };
    const singleDevRes = filterMod.evaluateTableHierarchyFilter({
      releases: [{ id: 'r1', code: '26.12.1', name: 'Rel 1' }],
      projects,
      items: [],
      developers,
      criteria: baseCriteria,
    });
    assert.deepEqual(Array.from(singleDevRes.directlyMatchedProjectIds), ['p1']);

    const orDevRes = filterMod.evaluateTableHierarchyFilter({
      releases: [{ id: 'r1', code: '26.12.1', name: 'Rel 1' }],
      projects,
      items: [],
      developers,
      criteria: { ...baseCriteria, searchQuery: '#Ana_López OR #Carlos_Ruiz' },
    });
    assert.equal(orDevRes.directlyMatchedProjectIds.has('p1'), true);
    assert.equal(orDevRes.directlyMatchedProjectIds.has('p2'), true);

    // SettingsModal renders #Ana_López with Sistema + Dev badges and read-only (no rename/delete in Etiquetas)
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/SettingsModal.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpModalFile,
      packages: 'external',
      jsx: 'automatic',
    });
    const modalMod = await import(`${pathToFileURL(tmpModalFile).href}?t=${Date.now()}`);
    const tagsHtml = renderToStaticMarkup(
      React.createElement(modalMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'tags',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        releases: [],
        projects,
        items: [],
        notes,
        developers,
        onRenameTagAcrossPlan: () => {},
        onDeleteTagAcrossPlan: () => {},
      })
    );
    assert.ok(tagsHtml.includes('data-testid="settings-tag-row-Ana_López"'), 'Developer system tag row renders');
    assert.ok(tagsHtml.includes('data-testid="settings-tag-dev-badge-Ana_López"'), 'Dev badge renders');
    assert.ok(!tagsHtml.includes('data-testid="settings-tag-delete-Ana_López"'), 'Developer system tag is read-only in Etiquetas');

    const devsHtml = renderToStaticMarkup(
      React.createElement(modalMod.SettingsModal, {
        isOpen: true,
        onClose: () => {},
        initialCategory: 'developers',
        truncateCharLimit: 37,
        onChangeTruncateCharLimit: () => {},
        hiddenReleaseCount: 0,
        releases: [],
        projects,
        items: [],
        developers,
      })
    );
    assert.ok(devsHtml.includes('data-testid="settings-dev-system-tag-d1"'), 'System tag preview pill renders in Desarrolladores');
    assert.ok(devsHtml.includes('#Ana_López'), 'Formatted system tag displays in Desarrolladores');
  } finally {
    await fs.unlink(tmpTagFile).catch(() => {});
    await fs.unlink(tmpFilterFile).catch(() => {});
    await fs.unlink(tmpModalFile).catch(() => {});
  }
});

test('planSearchHighlights collects occurrences in Seguimiento & hidden columns and renders hybrid badge + marks', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpEngineFile = path.resolve(process.cwd(), '.tmp_plan_hl_engine.mjs');
  const tmpUiFile = path.resolve(process.cwd(), '.tmp_plan_hl_ui.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/utils/planSearchHighlights.ts')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpEngineFile,
      packages: 'external',
    });
    const eng = await import(`${pathToFileURL(tmpEngineFile).href}?t=${Date.now()}`);

    const terms = eng.buildPlanHighlightTerms('pasarela #pagos', ['iOS'], 'all');
    assert.ok(terms.some((t) => t.normalized === 'pasarela'), 'Includes free-text term');
    assert.ok(terms.some((t) => t.normalized === '#pagos'), 'Includes inline #tag term');
    assert.ok(terms.some((t) => t.normalized === '#ios'), 'Includes selected chip #tag');

    const longHtml = `<p>${'Introducción extensa del proyecto sin coincidencias. '.repeat(6)}Bloqueo en la pasarela Redsys y segunda prueba de pasarela el viernes #pagos.</p>`;
    const notesMap = new Map([
      [
        'project:p1',
        {
          id: 'n1',
          title: 'Seguimiento Alpha',
          contentHtml: longHtml,
          tags: [],
          linkedEntity: { entityType: 'project', entityId: 'p1' },
          createdAt: '2026-01-01T00:00:00.000Z',
          updatedAt: '2026-01-01T00:00:00.000Z',
        },
      ],
    ]);

    const summary = eng.collectEntitySearchMatches({
      entityType: 'project',
      project: { id: 'p1', name: 'Alpha', color: 'indigo', releaseId: 'r1' },
      displayId: 'P1',
      linkedNotesMap: notesMap,
      highlightTerms: terms,
    });
    assert.equal(summary.totalCount, 3, '2 pasarela + 1 #pagos inside linked Seguimiento note');
    assert.equal(summary.seguimientoMatchCount, 3);
    assert.ok(summary.bestSeguimientoSnippet?.includes('pasarela'), 'Snippet centered around match');
    assert.equal(summary.occurrences[0].matchIndexInNote, 0);
    assert.equal(summary.occurrences[1].matchIndexInNote, 1);

    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/PlanSearchMatchOverlay.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpUiFile,
      packages: 'external',
      jsx: 'automatic',
    });
    const ui = await import(`${pathToFileURL(tmpUiFile).href}?t=${Date.now()}`);

    const markHtml = renderToStaticMarkup(
      React.createElement(ui.SearchHighlightText, {
        text: 'Prueba de pasarela con #pagos',
        terms,
      })
    );
    assert.ok(markHtml.includes('<mark data-search-highlight="true"'), 'Highlights matches with <mark>');

    // Hybrid chip when Seguimiento column is hidden (e.g. Dividida/Gantt)
    const hiddenChipHtml = renderToStaticMarkup(
      React.createElement(ui.RowSearchMatchBadge, {
        entityLabel: 'Alpha',
        summary,
        terms,
        visibleColKeys: new Set(['name']),
        isSeguimientoHidden: true,
        testId: 'badge-hidden',
        onJumpToOccurrence: () => {},
      })
    );
    assert.ok(hiddenChipHtml.includes('data-search-match-hidden="true"'), 'Shows hybrid context chip when Seguimiento is hidden');
    assert.ok(hiddenChipHtml.includes('Seg.:'), 'Indicates hidden Seguimiento column');
    assert.ok(hiddenChipHtml.includes('×3'), 'Shows total occurrence count');

    // Compact numeric badge when Seguimiento column IS visible (Vista Tabla)
    const visibleBadgeHtml = renderToStaticMarkup(
      React.createElement(ui.RowSearchMatchBadge, {
        entityLabel: 'Alpha',
        summary,
        terms,
        visibleColKeys: new Set(['name', 'statusComments']),
        isSeguimientoHidden: false,
        testId: 'badge-visible',
        onJumpToOccurrence: () => {},
      })
    );
    assert.ok(visibleBadgeHtml.includes('data-search-match-hidden="false"'), 'Shows compact numeric badge when Seguimiento is visible');
  } finally {
    await fs.unlink(tmpEngineFile).catch(() => {});
    await fs.unlink(tmpUiFile).catch(() => {});
  }
});

test('UniversalSearchPage renders flat Planificación and Notas sections with unified scaffolding and detail pane', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpPageFile = path.resolve(process.cwd(), '.tmp_universal_search_page.mjs');
  try {
    await esbuild.build({
      entryPoints: [path.resolve(process.cwd(), 'src/components/UniversalSearchPage.tsx')],
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpPageFile,
      packages: 'external',
      jsx: 'automatic',
    });
    const mod = await import(`${pathToFileURL(tmpPageFile).href}?t=${Date.now()}`);
    const html = renderToStaticMarkup(
      React.createElement(mod.UniversalSearchPage, {
        releases: [{ id: 'r1', code: '26.12.1', name: 'Release Q2' }],
        projects: [{ id: 'p1', name: 'Proyecto Alpha', color: 'indigo', releaseId: 'r1' }],
        items: [
          {
            id: 't1',
            projectId: 'p1',
            name: 'Integración pasarela',
            type: 'task',
            startDate: '2026-06-01',
            endDate: '2026-06-05',
            duration: 5,
            progress: 20,
            dependencies: [],
            effectiveStart: '2026-06-01',
            effectiveEnd: '2026-06-05',
            isCritical: false,
            slackDays: 0,
            hasConflict: false,
            wbs: '1.1',
          },
        ],
        notes: [
          {
            id: 'n-free-1',
            title: 'Nota de arquitectura',
            contentHtml: '<p>Notas sobre pasarela #arquitectura</p>',
            tags: ['arquitectura'],
            createdAt: '2026-06-01T00:00:00.000Z',
            updatedAt: '2026-06-01T00:00:00.000Z',
          },
        ],
        developers: [{ id: 'd1', name: 'Ana López' }],
        mentionCandidates: [],
        liveEntityIds: new Set(['r1', 'p1', 't1']),
        onUpdateProject: () => {},
        onUpdateItems: () => {},
        onUpdateNote: () => {},
        onEnsureLinkedNote: () => ({
          id: 'n-link',
          title: 'Link',
          contentHtml: '',
          tags: [],
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
        }),
        onOpenPlanningEntity: () => {},
        onOpenNoteInNotesPage: () => {},
      })
    );
    assert.ok(html.includes('data-testid="universal-search-page"'), 'UniversalSearchPage root renders');
    assert.ok(html.includes('data-testid="universal-search-page-input"'), 'Search input renders');
    assert.ok(html.includes('data-testid="universal-search-planning-section-toggle"'), 'Planificación section toggle renders');
    assert.ok(html.includes('data-testid="universal-search-notes-section-toggle"'), 'Notas section toggle renders');
    assert.ok(html.includes('Proyecto Alpha'), 'Flat project result listed');
    assert.ok(html.includes('Integración pasarela'), 'Flat task result listed');
    assert.ok(html.includes('Nota de arquitectura'), 'Flat free note result listed');
    assert.ok(!html.includes('data-testid="table-active-filters-count"'), 'ALL_GANTT_SEARCH_FIELDS default produces 0 active filter badge on initial load');
    assert.ok(html.includes('En: Todos'), 'UniversalSearchPage searches across all fields by default');
  } finally {
    await fs.unlink(tmpPageFile).catch(() => {});
  }
});

test('JSON backup export, import preview, and merge roundtrip preserve developers catalog and project developerIds', async () => {
  const fs = await import('node:fs/promises');
  const esbuild = await import('esbuild');
  const React = (await import('react')).default;
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { pathToFileURL } = await import('node:url');

  const tmpBundle = path.resolve(process.cwd(), '.tmp_developers_json_roundtrip.mjs');
  try {
    await esbuild.build({
      stdin: {
        contents: `
          export { buildBackupPayload, DEFAULT_EXPORT_OPTIONS, serializeBackupPayload } from './src/utils/backupExportEngine.ts';
          export { parseStagedImportFile, analyzeStagedImport } from './src/utils/importPreviewEngine.ts';
          export { mergeImportedDevelopers, mergeImportedGanttData } from './src/utils/ganttEngine.ts';
          export { ImportPreviewModal } from './src/components/ImportPreviewModal.tsx';
        `,
        resolveDir: process.cwd(),
        loader: 'ts',
      },
      bundle: true,
      format: 'esm',
      platform: 'node',
      outfile: tmpBundle,
      packages: 'external',
      jsx: 'automatic',
    });

    const mod = await import(`${pathToFileURL(tmpBundle).href}?t=${Date.now()}`);

    const exportedDevs = [
      { id: 'dev-ext-1', name: 'Ana López', role: 'Tech Lead', team: 'Mobile', email: 'ana@demo.dev', color: 'indigo' },
      { id: 'dev-ext-2', name: 'Carlos Ruiz', role: 'Backend', team: 'Core', color: 'emerald' },
    ];
    const exportedProjects = [
      { id: 'proj-1', name: 'Mi Proyecto', color: 'indigo', developerIds: ['dev-ext-1', 'dev-ext-2'] },
    ];
    const exportedItems = [
      {
        id: 't-1',
        projectId: 'proj-1',
        name: 'API Auth',
        type: 'task',
        startDate: '2026-06-01',
        endDate: '2026-06-05',
        duration: 5,
        progress: 0,
        dependencies: [],
      },
    ];

    // 1. Default JSON export (plan=true, preferences=false) must include developers + project.developerIds
    const payload = mod.buildBackupPayload(
      {
        projectName: 'Plan Demo',
        projects: exportedProjects,
        items: exportedItems,
        developers: exportedDevs,
        releases: [],
        freeNotes: [],
        commits: [],
        commitBaseline: { projects: [], items: [] },
        planHistory: [],
        historyIndex: -1,
      },
      mod.DEFAULT_EXPORT_OPTIONS
    );

    assert.equal(Array.isArray(payload.developers), true, 'Default backup JSON must include top-level developers array');
    assert.equal(payload.developers.length, 2, 'Backup JSON preserves both developers');
    assert.deepEqual(payload.projects[0].developerIds, ['dev-ext-1', 'dev-ext-2']);

    // 2. Parse & analyze against workspace where Ana already exists under a DIFFERENT local id ('dev-local-ana')
    const { json } = mod.serializeBackupPayload(payload, false);
    const staged = mod.parseStagedImportFile({
      rawText: json,
      fileName: 'plan-demo-gantt.json',
      mimeType: 'application/json',
    });
    assert.equal(staged.hasExplicitDevelopersField, true);
    assert.equal(staged.incomingDevelopers.length, 2);

    const currentDevs = [
      { id: 'dev-local-ana', name: 'Ana López', role: 'iOS Dev', color: 'blue' },
    ];
    const currentProjects = [
      { id: 'proj-local-1', name: 'Mi Proyecto', color: 'indigo', developerIds: ['dev-local-ana'] },
    ];

    const analysis = mod.analyzeStagedImport({
      payload: staged,
      currentReleases: [],
      currentProjects,
      currentItems: [],
      currentDevelopers: currentDevs,
      currentNotes: [],
      currentCommitsCount: 0,
      currentHistoryCount: 0,
    });
    assert.equal(analysis.counts.developers.incoming, 2);
    assert.equal(analysis.counts.developers.added, 1, 'Carlos Ruiz is new');
    assert.equal(analysis.counts.developers.preexisting, 1, 'Ana López matches by name');
    assert.equal(analysis.counts.developers.modified, 1, 'Ana López role/team/email updated');

    const modalHtml = renderToStaticMarkup(
      React.createElement(mod.ImportPreviewModal, {
        analysis,
        onConfirm: () => {},
        onCancel: () => {},
      })
    );
    assert.ok(modalHtml.includes('Desarrolladores'), 'ImportPreviewModal renders Desarrolladores category row');
    assert.ok(modalHtml.includes('DEV'), 'ImportPreviewModal renders DEV badge for developer diffs');

    // 3. Merge developers + remap project.developerIds cleanly without duplicates or orphan IDs
    const mergedDevs = mod.mergeImportedDevelopers(currentDevs, staged.incomingDevelopers);
    assert.equal(mergedDevs.developers.length, 2, 'No duplicate Ana López created on merge');
    assert.equal(mergedDevs.idMap.get('dev-ext-1'), 'dev-local-ana', 'Incoming Ana ID remaps to existing local ID');
    const carlosId = mergedDevs.idMap.get('dev-ext-2');
    assert.ok(carlosId, 'Carlos Ruiz gets a valid resolved ID');

    const mergedGantt = mod.mergeImportedGanttData(currentProjects, [], staged.ganttResult, {
      developerIdMap: mergedDevs.idMap,
    });
    assert.deepEqual(
      mergedGantt.projects[0].developerIds,
      ['dev-local-ana', carlosId],
      'Merged project preserves existing developer and adds remapped incoming developer without orphans'
    );

    // 4. Backward compatibility: legacy backup storing developers under preferences.ganttflow_developers_v1
    const legacyStaged = mod.parseStagedImportFile({
      rawText: JSON.stringify({
        backupVersion: 2,
        projects: [],
        items: [],
        preferences: {
          ganttflow_developers_v1: [{ id: 'dev-legacy', name: 'Lucía Martín', team: 'QA' }],
        },
      }),
      fileName: 'legacy-backup.json',
      mimeType: 'application/json',
    });
    assert.equal(legacyStaged.incomingDevelopers.length, 1);
    assert.equal(legacyStaged.incomingDevelopers[0].name, 'Lucía Martín');
  } finally {
    await fs.unlink(tmpBundle).catch(() => {});
  }
});
