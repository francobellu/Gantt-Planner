#!/usr/bin/env node
import { chromium } from 'playwright';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const OUTPUT_DIR = path.join(ROOT_DIR, 'docs', 'ui-glossary', 'images');
const GLOSSARY_MD_PATH = path.join(ROOT_DIR, 'docs', 'UI_GLOSSARY.md');
const BASE_URL = process.env.GLOSSARY_BASE_URL || 'http://localhost:5173/';
const VIEWPORT = { width: 1440, height: 900 };

/**
 * Canonical 41 UI elements matching AGENTS.md "Tabla de Referencia de Elementos" (lines 62-102).
 */
export const UI_GLOSSARY_ELEMENTS = [
  // Barra superior (12)
  {
    zone: 'Barra superior',
    name: 'Barra superior (Header)',
    slug: 'header',
    description: 'Franja fija superior de 48 px presente en toda la app.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Barra de pestañas',
    slug: 'workspace-tabs-bar',
    description: 'Pestañas internas para mantener varias vistas del cronograma abiertas (crear, duplicar, renombrar, cerrar).',
    component: '`src/components/WorkspaceTabsBar.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Botón de Notas',
    slug: 'btn-notas',
    description: 'Cambia entre el Cronograma y la Página de Notas / Búsqueda Universal (`⌘⇧F`).',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Botón de Calendario',
    slug: 'btn-calendario',
    description: 'Abre la vista mensual de fechas y Quality Gates detectados (muestra contador).',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Indicadores de ocultos',
    slug: 'indicadores-ocultos',
    description: 'Pills ámbar que avisan si hay proyectos o releases ocultas y permiten restaurarlos.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Botón Nuevo Proyecto',
    slug: 'btn-nuevo-proyecto',
    description: 'Botón de icono `+ carpeta` que lanza el Asistente de Nuevo Proyecto.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Grupo Importar / Exportar',
    slug: 'grupo-importar-exportar',
    description: 'Acciones para importar JSON/CSV, exportar JSON y desplegar el menú de Excel (completo o vista filtrada).',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Selector de tema',
    slug: 'selector-tema',
    description: 'Alterna entre modo claro y modo oscuro.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Botón de Ajustes',
    slug: 'btn-ajustes',
    description: 'Abre el Modal de Ajustes del sistema.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Pill de Conflictos',
    slug: 'pill-conflictos',
    description: 'Badge rojo con el número de conflictos de dependencias; abre la pestaña *Warnings*.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Botón del Panel derecho',
    slug: 'btn-panel-derecho',
    description: 'Abre o cierra el Panel lateral derecho (muestra punto ámbar si hay cambios sin commit).',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Barra superior',
    name: 'Drawer de Métricas',
    slug: 'drawer-metricas',
    description: 'Franja desplegable bajo el header con KPIs: duración total, avance global, hitos, holgura y ruta crítica.',
    component: '`src/App.tsx`',
  },

  // Cronograma (9)
  {
    zone: 'Cronograma',
    name: 'Banner de Modo Enfoque',
    slug: 'banner-modo-enfoque',
    description: 'Franja superior azul activa cuando se aísla una release, proyecto o tarea y sus relacionados.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Banner de Línea Base',
    slug: 'banner-linea-base',
    description: 'Franja superior que indica contra qué commit/línea base se está comparando el plan.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Toolbar del cronograma',
    slug: 'toolbar-cronograma',
    description: 'Barra de controles de visualización: modo de vista (Tabla / Dividida / Timeline), columnas y presets, multilínea, separadores, estilo y tamaño de jerarquía, fines de semana, ruta crítica, hitos de release, botón *Hoy*, métricas y zoom.',
    component: '`src/components/GanttWorkspace.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Barra de búsqueda y filtros',
    slug: 'barra-busqueda-filtros',
    description: 'Buscador booleano (*Contiene* / *No contiene*), selector de campos, filtros (Tipo, Release, Plataforma, Alerta, Equipo, Etiqueta) y gestión de filtros guardados.',
    component: '`src/components/SearchFilterBar.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Tabla WBS',
    slug: 'tabla-wbs',
    description: 'Panel izquierdo jerárquico con **Filas de Release**, **Filas de Proyecto** y **Filas de Tarea / Hito**, edición inline y menú de cabecera de columna.',
    component: '`src/components/GanttWorkspace.tsx` / `src/components/UnifiedTableCells.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Lienzo Gantt (Timeline)',
    slug: 'lienzo-gantt',
    description: 'Panel derecho con la **Cabecera de calendario**, **Barras de tarea**, **Rombos de hito**, **Flechas de dependencia**, **Líneas guía de release** y **Línea de hoy**.',
    component: '`src/components/GanttWorkspace.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Barra de estado inferior',
    slug: 'barra-estado-inferior',
    description: 'Pie de la tabla con contadores de coincidencias y chips para limpiar filtros activos.',
    component: '`src/components/TableStatusBar.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Menú contextual de fila',
    slug: 'menu-contextual-fila',
    description: 'Menú de clic derecho para acciones rápidas sobre una tarea, un proyecto o una selección múltiple.',
    component: '`src/components/TableRowContextMenu.tsx`',
  },
  {
    zone: 'Cronograma',
    name: 'Barra flotante de multiselección',
    slug: 'barra-flotante-multiseleccion',
    description: 'Barra flotante inferior al marcar varias filas para desplazar fechas o aplicar cambios en lote.',
    component: '`src/components/GanttWorkspace.tsx`',
  },

  // Panel derecho (5)
  {
    zone: 'Panel derecho',
    name: 'Panel lateral derecho',
    slug: 'panel-lateral-derecho',
    description: 'Panel acoplado a la derecha con 4 pestañas de inspección y control.',
    component: '`src/components/RightSidePanel.tsx`',
  },
  {
    zone: 'Panel derecho',
    name: 'Inspector (Pestaña Detalles)',
    slug: 'inspector-detalles',
    description: 'Muestra y edita propiedades, fechas, etiquetas, dependencias y notas de seguimiento del elemento seleccionado.',
    component: '`src/components/RightSidePanel.tsx` / `src/components/notes/LinkedNoteSeguimientoEditor.tsx`',
  },
  {
    zone: 'Panel derecho',
    name: 'Pestaña Cambios',
    slug: 'pestana-cambios',
    description: 'Lista agrupada por jerarquía de las modificaciones recientes de la sesión.',
    component: '`src/components/RightSidePanel.tsx`',
  },
  {
    zone: 'Panel derecho',
    name: 'Pestaña Commits',
    slug: 'pestana-commits',
    description: 'Historial de commits del plan para guardar versiones, activar Línea Base, comparar dos commits o restaurar.',
    component: '`src/components/CommitHistorySidebar.tsx`',
  },
  {
    zone: 'Panel derecho',
    name: 'Pestaña Warnings',
    slug: 'pestana-warnings',
    description: 'Central de alertas con dos subpestañas: **Conflictos** (dependencias rotas) y **Duplicados** (posibles elementos repetidos).',
    component: '`src/components/RightSidePanel.tsx`',
  },

  // Vistas dedicadas (4)
  {
    zone: 'Vistas dedicadas',
    name: 'Página de Notas',
    slug: 'pagina-notas',
    description: 'Espacio de trabajo con **Sidebar de notas y árbol del plan**, **Editor de nota** (tipo Notion con menciones, chips y plantillas), control de ancho, **Timeline embebido** y **Búsqueda Universal**.',
    component: '`src/components/FreeNotesPage.tsx` / `src/components/notes/NotionNotesSidebar.tsx` / `src/components/NotionLiteEditor.tsx`',
  },
  {
    zone: 'Vistas dedicadas',
    name: 'Página de Calendario',
    slug: 'pagina-calendario',
    description: 'Cuadrícula mensual y **Agenda lateral** con fechas, Quality Gates y etiquetas extraídas del plan y las notas.',
    component: '`src/components/CalendarPage.tsx`',
  },
  {
    zone: 'Vistas dedicadas',
    name: 'Página de Historial',
    slug: 'pagina-historial',
    description: 'Línea temporal completa de snapshots del plan con deshacer, rehacer y revertir cambios.',
    component: '`src/components/PlanHistoryPage.tsx`',
  },
  {
    zone: 'Vistas dedicadas',
    name: 'Página de Ayuda',
    slug: 'pagina-ayuda',
    description: 'Documentación integrada de funcionalidades y atajos de teclado.',
    component: '`src/components/HelpPage.tsx`',
  },

  // Modales (10)
  {
    zone: 'Modales',
    name: 'Modal de Ajustes',
    slug: 'modal-ajustes',
    description: 'Ventana de configuración con categorías: *General*, *Proyectos*, *Releases*, *Historial*, *Ayuda* y *Versiones*.',
    component: '`src/components/SettingsModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Asistente de Nuevo Proyecto',
    slug: 'asistente-nuevo-proyecto',
    description: 'Modal guiado de 3 pasos para crear un proyecto con su release, plataforma y tareas iniciales.',
    component: '`src/components/ProjectWizardModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Crear Proyecto Rápido',
    slug: 'modal-crear-proyecto-rapido',
    description: 'Formulario simple para crear un proyecto nuevo eligiendo nombre, release, plataforma, alerta y color.',
    component: '`src/App.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Tarea',
    slug: 'modal-tarea',
    description: 'Formulario completo para crear o editar una tarea o hito.',
    component: '`src/components/TaskFormModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Detalles de Proyecto',
    slug: 'modal-detalles-proyecto',
    description: 'Edición completa de un proyecto (color, candado, release, plataforma, nivel de alerta y descripción).',
    component: '`src/components/GanttWorkspace.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Releases',
    slug: 'modal-releases',
    description: 'Gestión del catálogo de releases, sus hitos y visibilidad.',
    component: '`src/components/ReleasesModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Fusión de Proyectos',
    slug: 'modal-fusion-proyectos',
    description: 'Resolución de conflictos al combinar un proyecto dentro de otro.',
    component: '`src/components/MergeProjectModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Vista Previa de Importación',
    slug: 'modal-vista-previa-importacion',
    description: 'Revisión previa de archivos JSON/CSV para elegir entre reemplazar o fusionar datos.',
    component: '`src/components/ImportPreviewModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Alerta de Proyecto Bloqueado',
    slug: 'alerta-proyecto-bloqueado',
    description: 'Diálogo de aviso cuando se intenta modificar un proyecto con candado, con opción de desbloqueo.',
    component: '`src/components/ProjectLockedAlertModal.tsx`',
  },
  {
    zone: 'Modales',
    name: 'Modal de Notas de Versión',
    slug: 'modal-notas-version',
    description: 'Historial de cambios (*changelog*) por versión de la aplicación.',
    component: '`src/components/ReleaseNotesModal.tsx`',
  },

  // Overlays (1)
  {
    zone: 'Overlays',
    name: 'Overlay de Arrastrar y Soltar',
    slug: 'overlay-arrastrar-soltar',
    description: 'Pantalla semitransparente que aparece al arrastrar un archivo JSON/CSV sobre la ventana para importarlo.',
    component: '`src/App.tsx`',
  },
];

async function isServerReachable(url) {
  try {
    const res = await fetch(url, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServerRunning() {
  if (await isServerReachable(BASE_URL)) {
    return null;
  }
  console.log(`Server not reachable at ${BASE_URL}; starting Vite dev server...`);
  const child = spawn('npx', ['vite', '--port', '5173', '--strictPort'], {
    cwd: ROOT_DIR,
    stdio: 'ignore',
    detached: false,
  });
  for (let i = 0; i < 60; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await isServerReachable(BASE_URL)) {
      return child;
    }
  }
  child.kill('SIGTERM');
  throw new Error(`Timed out waiting for Vite server at ${BASE_URL}`);
}

function imgPath(slug) {
  return path.join(OUTPUT_DIR, `${slug}.png`);
}

function clampClip(box, pad = 0) {
  const x = Math.max(0, Math.floor(box.x - pad));
  const y = Math.max(0, Math.floor(box.y - pad));
  const right = Math.min(VIEWPORT.width, Math.ceil(box.x + box.width + pad));
  const bottom = Math.min(VIEWPORT.height, Math.ceil(box.y + box.height + pad));
  return {
    x,
    y,
    width: Math.max(1, right - x),
    height: Math.max(1, bottom - y),
  };
}

async function captureClipped(page, locator, slug, pad = 16) {
  await locator.waitFor({ state: 'visible', timeout: 10000 });
  const box = await locator.boundingBox();
  if (!box || box.width <= 0 || box.height <= 0) {
    throw new Error(`Invalid bounding box for ${slug}`);
  }
  const clip = clampClip(box, pad);
  await page.screenshot({ path: imgPath(slug), clip });
  console.log(`✓ ${slug}.png (${clip.width}x${clip.height})`);
}

async function captureUnionClip(page, locators, slug, pad = 16) {
  const boxes = [];
  for (const loc of locators) {
    if (await loc.isVisible().catch(() => false)) {
      const b = await loc.boundingBox();
      if (b && b.width > 0 && b.height > 0) boxes.push(b);
    }
  }
  if (boxes.length === 0) {
    throw new Error(`No visible locators for union clip ${slug}`);
  }
  const minX = Math.min(...boxes.map((b) => b.x));
  const minY = Math.min(...boxes.map((b) => b.y));
  const maxX = Math.max(...boxes.map((b) => b.x + b.width));
  const maxY = Math.max(...boxes.map((b) => b.y + b.height));
  const clip = clampClip({ x: minX, y: minY, width: maxX - minX, height: maxY - minY }, pad);
  await page.screenshot({ path: imgPath(slug), clip });
  console.log(`✓ ${slug}.png (${clip.width}x${clip.height})`);
}

async function captureFullViewport(page, slug) {
  await page.screenshot({ path: imgPath(slug) });
  console.log(`✓ ${slug}.png (${VIEWPORT.width}x${VIEWPORT.height})`);
}

function generateGlossaryMarkdown() {
  const asciiDiagram = `\`\`\`text
+---------------------------------------------------------------------------------------------------+
| BARRA SUPERIOR (Header)                                                                           |
| [Pestañas de vista +] | [Notas] [Calendario] [Ocultos]     [+Proy] [Imp/Exp/XLS] [Tema] [⚙] [⚠] [◫]|
+---------------------------------------------------------------------------------------------------+
| [Drawer de Métricas (desplegable: Duración · Avance · Hitos · Holgura · Ruta Crítica)]            |
+---------------------------------------------------------------------------------------------------+
| [Banner de Modo Enfoque / Banner de Línea Base (condicionales)]                                   |
+----------------------------------------------------------------------+----------------------------+
| TOOLBAR DEL CRONOGRAMA                                               | PANEL LATERAL DERECHO      |
| [Vista: Tabla|Dividida|Timeline] [Columnas] [Jerarquía] [Hoy] [Zoom] | [Detalles][Cambios]        |
+----------------------------------------------------------------------+ [Commits] [Warnings]       |
| BARRA DE BÚSQUEDA Y FILTROS                                          |                            |
| [Contiene / No contiene] [Tipo] [Release] [Plat] [Alerta] [Filtros]  | - Inspector (propiedades,  |
+---------------------------------+------------------------------------+   seguimiento, etiquetas)  |
| TABLA WBS (Izquierda)           | LIENZO GANTT / TIMELINE (Derecha)  | - Cambios recientes        |
| ▾ Release                       | [Cabecera de calendario]           | - Commits y Línea Base     |
|   ▾ Proyecto                    |   ████████  (Barra de tarea)       | - Warnings:                |
|     • Tarea / ◆ Hito            |      └─► ████ (Flecha dependencia) |   · Conflictos             |
|     • Tarea                     |          ◆    (Rombo de hito)      |   · Duplicados             |
|                                 |          ┆    (Línea de hoy / Rel) |                            |
+---------------------------------+------------------------------------+                            |
| BARRA DE ESTADO INFERIOR: [Contadores] [Chips de filtros activos ×]  |                            |
| [Barra flotante de multiselección (al marcar varias filas)]          |                            |
+----------------------------------------------------------------------+----------------------------+

Vistas dedicadas (reemplazan el Cronograma):
- Página de Notas: [Sidebar de notas y árbol del plan] | [Editor de nota / Timeline embebido]
- Página de Calendario: [Cuadrícula mensual] | [Agenda lateral]
- Página de Historial · Página de Ayuda
\`\`\``;

  const rows = UI_GLOSSARY_ELEMENTS.map((el) => {
    const imgMd = `![${el.name}](./ui-glossary/images/${el.slug}.png)`;
    return `| **${el.zone}** | **${el.name}** | ${imgMd} | ${el.description} | ${el.component} |`;
  }).join('\n');

  const md = `# Glosario Visual Oficial de Elementos de UI (Gantt-Planner)

Referencia visual permanente de los **${UI_GLOSSARY_ELEMENTS.length} elementos de interfaz** definidos en \`AGENTS.md\`.
Todas las capturas han sido generadas automáticamente en modo claro (\`1440×900\`) mediante:

\`\`\`bash
npm run docs:glossary
\`\`\`

## Esquema Visual (ASCII)

${asciiDiagram}

## Tabla de Referencia Visual de Elementos (${UI_GLOSSARY_ELEMENTS.length})

| Zona | Nombre del elemento | Captura | Descripción | Componente |
|---|---|---|---|---|
${rows}
`;

  fs.mkdirSync(path.dirname(GLOSSARY_MD_PATH), { recursive: true });
  fs.writeFileSync(GLOSSARY_MD_PATH, md, 'utf8');
  console.log(`\nGenerated ${GLOSSARY_MD_PATH}`);
}

async function seedConflictViaImport(page) {
  // Import a tiny 2-task project in Merge mode where task 2 depends on task 1 but starts earlier,
  // deterministically triggering a real dependency conflict (Pill de Conflictos + Warnings -> Conflictos).
  const conflictJson = JSON.stringify({
    version: '1.73.0',
    projects: [
      {
        id: 'proj-conflict-demo',
        name: 'Migración Core iOS',
        color: 'rose',
        platform: 'iOS',
        alertLevel: 2,
      },
    ],
    items: [
      {
        id: 'task-conflict-demo-1',
        projectId: 'proj-conflict-demo',
        title: 'Definición Arquitectura SDK',
        type: 'task',
        startDate: '2026-05-11',
        duration: 5,
        progress: 60,
        dependencies: [],
      },
      {
        id: 'task-conflict-demo-2',
        projectId: 'proj-conflict-demo',
        title: 'Integración QA Dispositivos',
        type: 'task',
        startDate: '2026-05-04',
        duration: 4,
        progress: 20,
        dependencies: ['task-conflict-demo-1'],
      },
    ],
  });

  await page.getByTestId('file-import-input').setInputFiles({
    name: 'plan-conflict-seed.json',
    mimeType: 'application/json',
    buffer: Buffer.from(conflictJson, 'utf8'),
  });
  await page.getByTestId('import-preview-modal').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(200);
  // Capture 38: Modal de Vista Previa de Importación right here while it's open!
  await captureClipped(
    page,
    page.locator('[data-testid="import-preview-modal"] > div').first(),
    'modal-vista-previa-importacion',
    16
  );
  // Confirm in Merge mode so existing projects stay and conflict project is added
  await page.getByTestId('import-mode-merge').click();
  await page.waitForTimeout(100);
  await page.getByTestId('import-confirm-btn').click();
  await page.getByTestId('import-preview-modal').waitFor({ state: 'hidden', timeout: 10000 });
  await page.waitForTimeout(300);
}

async function main() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const spawnedServer = await ensureServerRunning();
  const browser = await chromium.launch({ headless: true });

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 2,
      colorScheme: 'light',
    });
    const page = await context.newPage();

    // Load fresh app in light mode
    await page.goto(BASE_URL, { waitUntil: 'networkidle' });
    await page.waitForSelector('[data-testid="gantt-workspace-root"]', { timeout: 15000 });
    // Ensure light mode
    const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
    if (isDark) {
      await page.getByTestId('header-theme-toggle-btn').click();
      await page.waitForTimeout(200);
    }

    // Create a second project via Wizard so we have pending changes, 2+ projects with different platforms
    // (needed for MergeProjectModal, hidden projects indicator, commits, etc.)
    await page.getByTestId('header-new-project-wizard-btn').click();
    await page.getByTestId('project-wizard-modal').waitFor({ state: 'visible' });
    // Capture 32: Asistente de Nuevo Proyecto right here!
    await captureClipped(
      page,
      page.locator('[data-testid="project-wizard-modal"] > div').first(),
      'asistente-nuevo-proyecto',
      16
    );

    await page.getByTestId('wizard-project-name-input').fill('App Android Pagos');
    await page.getByTestId('wizard-next-btn').click();
    await page.getByTestId('wizard-step-2').waitFor({ state: 'visible' });
    await page.getByTestId('wizard-next-btn').click();
    await page.getByTestId('wizard-step-3').waitFor({ state: 'visible' });
    await page.getByTestId('wizard-confirm-create-btn').click();
    await page.getByTestId('project-wizard-modal').waitFor({ state: 'hidden' });
    await page.waitForTimeout(300);

    // Also create a second workspace tab so Barra de pestañas looks authentic
    await page.getByTestId('workspace-tab-add-btn').click();
    await page.waitForTimeout(200);
    // Switch back to first tab so all data is visible
    await page.locator('[data-testid^="workspace-tab-"]').first().click();
    await page.waitForTimeout(200);

    // Seed a real dependency conflict via Import (and capture Modal de Vista Previa de Importación)
    await seedConflictViaImport(page);

    // Close right panel if open to capture clean main cronograma views first
    const rightPanel = page.getByTestId('right-side-panel');
    if (await rightPanel.isVisible().catch(() => false)) {
      await page.getByTestId('close-right-sidebar-btn').click();
      await page.waitForTimeout(200);
    }

    // =========================================================================
    // BARRA SUPERIOR (12)
    // =========================================================================
    await captureClipped(page, page.locator('header'), 'header', 0);
    await captureClipped(page, page.getByTestId('workspace-tabs-bar'), 'workspace-tabs-bar', 12);
    await captureClipped(page, page.getByTestId('header-notes-btn'), 'btn-notas', 16);
    await captureClipped(page, page.getByTestId('header-calendar-btn'), 'btn-calendario', 16);
    await captureClipped(page, page.getByTestId('header-new-project-wizard-btn'), 'btn-nuevo-proyecto', 16);
    await captureClipped(page, page.getByTestId('header-import-export-group'), 'grupo-importar-exportar', 16);
    await captureClipped(page, page.getByTestId('header-theme-toggle-btn'), 'selector-tema', 16);
    await captureClipped(page, page.getByTestId('header-settings-btn'), 'btn-ajustes', 16);
    await captureClipped(page, page.getByTestId('toggle-commits-sidebar-btn'), 'btn-panel-derecho', 16);

    // Pill de Conflictos
    const conflictsPill = page.getByTestId('header-conflicts-pill');
    if (await conflictsPill.isVisible().catch(() => false)) {
      await captureClipped(page, conflictsPill, 'pill-conflictos', 16);
    } else {
      throw new Error('header-conflicts-pill is not visible; conflict seeding failed');
    }

    // Indicadores de ocultos: hide 1 project via Ajustes -> Proyectos so amber pill appears
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('settings-modal').waitFor({ state: 'visible' });
    // Capture 31: Modal de Ajustes (General)
    await captureClipped(
      page,
      page.locator('[data-testid="settings-modal"] > div').first(),
      'modal-ajustes',
      16
    );

    // Go to Proyectos tab -> uncheck first project checkbox so hidden-projects amber pill appears
    await page.getByTestId('settings-category-projects').click();
    await page.waitForTimeout(200);
    const projCheckboxes = page.locator('[data-testid="settings-modal"] input[type="checkbox"]');
    if ((await projCheckboxes.count()) > 0) {
      await projCheckboxes.first().click();
      await page.waitForTimeout(150);
    }

    // Also capture 36: Modal de Releases (embedded inside Settings -> Releases)
    await page.getByTestId('settings-category-releases').click();
    await page.waitForTimeout(250);
    await captureClipped(
      page,
      page.locator('[data-testid="settings-modal"] > div').first(),
      'modal-releases',
      16
    );

    // Also capture 40: Modal de Notas de Versión (Settings -> Versiones/Changelog)
    await page.getByTestId('settings-category-changelog').click();
    await page.waitForTimeout(250);
    await captureClipped(
      page,
      page.locator('[data-testid="settings-modal"] > div').first(),
      'modal-notas-version',
      16
    );

    // Close Settings modal to capture Indicadores de ocultos in header
    await page.getByTestId('close-settings-modal-btn').click();
    await page.getByTestId('settings-modal').waitFor({ state: 'hidden' });
    await page.waitForTimeout(200);

    await captureUnionClip(
      page,
      [
        page.getByTestId('header-hidden-projects-btn'),
        page.getByTestId('header-reset-hidden-releases-btn'),
      ],
      'indicadores-ocultos',
      16
    );

    // Restore all projects visibility via Ajustes -> Proyectos -> "Todos" or re-check
    await page.getByTestId('header-hidden-projects-btn').click();
    await page.getByTestId('settings-modal').waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    const selectAllBtn = page.locator('[data-testid="settings-modal"] button', { hasText: /Todos|Seleccionar todos/i }).first();
    if (await selectAllBtn.isVisible().catch(() => false)) {
      await selectAllBtn.click();
    } else {
      await projCheckboxes.first().click();
    }
    await page.waitForTimeout(150);

    // Capture 33: Modal de Crear Proyecto Rápido (via Ajustes -> Proyectos -> Nuevo Proyecto)
    await page.locator('[data-add-project-dropdown-btn="true"]').click();
    await page.getByTestId('create-project-modal').waitFor({ state: 'visible' });
    await page.waitForTimeout(150);
    await captureClipped(
      page,
      page.locator('[data-testid="create-project-modal"] > div').first(),
      'modal-crear-proyecto-rapido',
      16
    );
    await page.keyboard.press('Escape');
    if (await page.getByTestId('create-project-modal').isVisible().catch(() => false)) {
      await page.locator('[aria-label="Cerrar modal de creación de proyecto"]').click();
    }
    await page.waitForTimeout(200);

    // Drawer de Métricas
    await page.getByTestId('header-toggle-metrics-btn').click();
    await page.waitForTimeout(200);
    const metricsDrawer = page.locator('div', { hasText: 'Métricas Clave del Proyecto' }).filter({ has: page.locator('text=Duración Total') }).last();
    await captureClipped(page, metricsDrawer, 'drawer-metricas', 0);
    await page.getByTestId('header-toggle-metrics-btn').click();
    await page.waitForTimeout(150);

    // =========================================================================
    // CRONOGRAMA (9)
    // =========================================================================
    await captureClipped(page, page.getByTestId('cronograma-toolbar'), 'toolbar-cronograma', 0);
    // Barra de búsqueda y filtros (open advanced filters panel so search + boolean + dropdowns are visible)
    await page.getByTestId('table-advanced-filters-btn').click();
    await page.getByTestId('table-advanced-filters-panel').waitFor({ state: 'visible' });
    await page.waitForTimeout(150);
    await captureUnionClip(
      page,
      [
        page.getByTestId('table-unified-filter-bar'),
        page.getByTestId('table-advanced-filters-panel'),
      ],
      'barra-busqueda-filtros',
      12
    );
    await page.getByTestId('table-advanced-filters-btn').click();
    await page.waitForTimeout(150);

    // Tabla WBS (left pane from x=0 to split handle)
    const scrollContainerBox = await page.getByTestId('unified-scroll-container').boundingBox();
    const splitHandleBox = await page.getByTestId('gantt-split-handle').boundingBox();
    if (scrollContainerBox && splitHandleBox) {
      const wbsClip = clampClip({
        x: scrollContainerBox.x,
        y: scrollContainerBox.y,
        width: splitHandleBox.x - scrollContainerBox.x,
        height: scrollContainerBox.height,
      }, 0);
      await page.screenshot({ path: imgPath('tabla-wbs'), clip: wbsClip });
      console.log(`✓ tabla-wbs.png (${wbsClip.width}x${wbsClip.height})`);
    } else {
      await captureClipped(page, page.getByTestId('wbs-table-header'), 'tabla-wbs', 0);
    }

    // Lienzo Gantt (Timeline)
    await captureClipped(page, page.getByTestId('gantt-timeline-pane'), 'lienzo-gantt', 0);

    // Barra de estado inferior (with an active filter chip so both counters & chips show!)
    await page.getByTestId('table-search-input').fill('App');
    await page.waitForTimeout(200);
    await captureClipped(page, page.getByTestId('gantt-status-bar'), 'barra-estado-inferior', 0);
    await page.getByTestId('table-search-input').fill('');
    await page.waitForTimeout(200);

    // Menú contextual de fila (click first task context menu button)
    const firstTaskCtxBtn = page.locator('[data-testid^="task-context-menu-btn-"]').first();
    await firstTaskCtxBtn.click();
    await page.getByTestId('wbs-context-menu').waitFor({ state: 'visible' });
    await page.waitForTimeout(150);
    await captureClipped(page, page.getByTestId('wbs-context-menu'), 'menu-contextual-fila', 16);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(150);

    // Barra flotante de multiselección (Meta+click 2 task rows)
    const taskNameRows = page.locator('[data-testid^="task-name-container-"]');
    const taskCount = await taskNameRows.count();
    if (taskCount >= 2) {
      await taskNameRows.nth(0).click({ modifiers: ['Meta'] });
      await page.waitForTimeout(100);
      await taskNameRows.nth(1).click({ modifiers: ['Meta'] });
      await page.getByTestId('multi-select-action-bar').waitFor({ state: 'visible', timeout: 5000 });
      await page.waitForTimeout(150);
      await captureClipped(page, page.getByTestId('multi-select-action-bar'), 'barra-flotante-multiseleccion', 16);
      await page.getByTestId('multi-select-clear').click();
      await page.waitForTimeout(150);
    } else {
      throw new Error('Not enough tasks for multi-select-action-bar');
    }

    // Banner de Modo Enfoque (open project context menu -> Focus)
    const firstProjCtxBtn = page.locator('[data-testid^="project-context-menu-btn-"]').first();
    await firstProjCtxBtn.click();
    await page.getByTestId('wbs-context-menu').waitFor({ state: 'visible' });
    await page.locator('[data-testid^="focus-project-"]').first().click();
    await page.getByTestId('focus-mode-active-banner').waitFor({ state: 'visible' });
    await page.waitForTimeout(150);
    await captureClipped(page, page.getByTestId('focus-mode-active-banner'), 'banner-modo-enfoque', 4);
    await page.getByTestId('exit-focus-mode-btn').click();
    await page.getByTestId('focus-mode-active-banner').waitFor({ state: 'hidden' });
    await page.waitForTimeout(150);

    // =========================================================================
    // PANEL DERECHO (5) + BANNER DE LÍNEA BASE + MODAL DE TAREA
    // =========================================================================
    // Click a task row to select it and open Inspector (Detalles)
    await page.locator('[data-testid^="task-name-container-"]').first().click();
    await page.waitForTimeout(250);
    if (!(await rightPanel.isVisible().catch(() => false))) {
      await page.getByTestId('toggle-commits-sidebar-btn').click();
      await rightPanel.waitFor({ state: 'visible' });
    }
    await page.getByTestId('sidebar-tab-details').click();
    await page.waitForTimeout(250);

    // Panel lateral derecho & Inspector (Pestaña Detalles)
    await captureClipped(page, rightPanel, 'panel-lateral-derecho', 0);
    await captureClipped(page, rightPanel, 'inspector-detalles', 0);

    // Modal de Tarea (formulario completo de edición/creación de tarea en el Inspector)
    // Open a fresh task edit/form view by clicking "+ Tarea" on a project header so all task fields are shown
    const addTaskBtn = page.locator('[data-testid^="project-header-add-task-btn-"]').first();
    if (await addTaskBtn.isVisible().catch(() => false)) {
      await addTaskBtn.click();
      await page.waitForTimeout(250);
    }
    await captureClipped(page, rightPanel, 'modal-tarea', 0);

    // Pestaña Cambios
    await page.getByTestId('sidebar-tab-changes').click();
    await page.waitForTimeout(200);
    const changesSubtab = page.getByTestId('sidebar-changes-subtab-element');
    if (await changesSubtab.isVisible().catch(() => false)) {
      await changesSubtab.click();
      await page.waitForTimeout(200);
    }
    await captureClipped(page, rightPanel, 'pestana-cambios', 0);

    // Pestaña Commits + save commit + activate Baseline -> Banner de Línea Base
    await page.getByTestId('sidebar-tab-commits').click();
    await page.getByTestId('commit-history-sidebar').waitFor({ state: 'visible' });
    await page.waitForTimeout(200);

    const commitInput = page.getByTestId('commit-message-input');
    const createCommitBtn = page.getByTestId('create-commit-btn');
    await commitInput.fill('Snapshot Línea Base Q2');
    await page.waitForTimeout(100);
    if (await createCommitBtn.isEnabled().catch(() => false)) {
      await createCommitBtn.click();
      await page.waitForTimeout(300);
    }
    const baselineToggle = page.locator('[data-testid^="commit-baseline-toggle-"]').first();
    await baselineToggle.click();
    await page.getByTestId('active-baseline-banner').waitFor({ state: 'visible' });
    await page.waitForTimeout(200);

    await captureClipped(page, rightPanel, 'pestana-commits', 0);
    await captureClipped(page, page.getByTestId('active-baseline-banner'), 'banner-linea-base', 4);
    await page.getByTestId('clear-baseline-btn').click();
    await page.waitForTimeout(150);

    // Pestaña Warnings (open via header-conflicts-pill which guarantees Warnings -> Conflicts tab)
    const headerConflictsPill = page.getByTestId('header-conflicts-pill');
    if (await headerConflictsPill.isVisible().catch(() => false)) {
      await headerConflictsPill.click();
    } else {
      await page.getByTestId('sidebar-tab-warnings').click();
    }
    await page.getByTestId('warnings-panel').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(200);
    await captureClipped(page, rightPanel, 'pestana-warnings', 0);

    // Close right panel for modal captures
    await page.getByTestId('close-right-sidebar-btn').click();
    await page.waitForTimeout(150);

    // =========================================================================
    // MODALES RESTANTES (Detalles Proyecto, Alerta Bloqueado, Fusión, Importación)
    // =========================================================================
    // 35: Modal de Detalles de Proyecto
    await page.locator('[data-testid^="project-context-menu-btn-"]').first().click();
    await page.getByTestId('wbs-context-menu').waitFor({ state: 'visible' });
    await page.locator('[data-testid^="project-info-btn-"]').first().click();
    await page.getByTestId('project-modal-name-input').waitFor({ state: 'visible' });
    await page.waitForTimeout(200);
    const projDetailsDialog = page.locator('div.fixed.inset-0').filter({ has: page.getByTestId('project-modal-name-input') }).locator('> div').first();
    await captureClipped(page, projDetailsDialog, 'modal-detalles-proyecto', 16);
    await page.getByTestId('close-project-modal-btn').click();
    await page.waitForTimeout(200);

    // 39: Alerta de Proyecto Bloqueado (select project -> Bloquear -> Desbloquear in RightSidePanel)
    await page.locator('[data-testid^="project-name-container-"]').first().click();
    await page.waitForTimeout(200);
    if (!(await rightPanel.isVisible().catch(() => false))) {
      await page.getByTestId('toggle-commits-sidebar-btn').click();
      await rightPanel.waitFor({ state: 'visible' });
    }
    await page.getByTestId('sidebar-tab-details').click();
    await page.waitForTimeout(200);
    await rightPanel.getByRole('button', { name: 'Bloquear', exact: true }).click();
    await page.waitForTimeout(200);
    await rightPanel.getByRole('button', { name: 'Desbloquear', exact: true }).click();
    await page.getByTestId('project-locked-alert-modal').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(200);
    await captureClipped(
      page,
      page.locator('[data-testid="project-locked-alert-modal"] > div').first(),
      'alerta-proyecto-bloqueado',
      16
    );
    // Unlock it and close right panel so we can drag-merge cleanly next
    await page.getByTestId('confirm-unlock-project-btn').click();
    await page.getByTestId('project-locked-alert-modal').waitFor({ state: 'hidden' });
    await page.getByTestId('close-right-sidebar-btn').click();
    await page.waitForTimeout(200);

    // 37: Modal de Fusión de Proyectos (drag a project handle onto the center of another project with different attributes)
    const dragHandles = page.locator('[data-testid^="project-drag-handle-"]');
    const projContainers = page.locator('[data-testid^="project-name-container-"]');
    const handleCount = await dragHandles.count();
    let mergeCaptured = false;
    if (handleCount >= 2) {
      // Ensure the last project (App Android Pagos) has a different platform/alert from the first project
      const srcHandle = dragHandles.last();
      const dstContainer = projContainers.first();
      const srcBox = await srcHandle.boundingBox();
      const dstBox = await dstContainer.boundingBox();
      if (srcBox && dstBox) {
        await page.mouse.move(srcBox.x + srcBox.width / 2, srcBox.y + srcBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(dstBox.x + dstBox.width / 2, dstBox.y + dstBox.height / 2, { steps: 15 });
        await page.waitForTimeout(150);
        await page.mouse.up();
        await page.waitForTimeout(300);
        const mergeModal = page.getByTestId('merge-project-modal');
        if (await mergeModal.isVisible().catch(() => false)) {
          await captureClipped(page, mergeModal.locator('> div').first(), 'modal-fusion-proyectos', 16);
          await page.keyboard.press('Escape');
          if (await mergeModal.isVisible().catch(() => false)) {
            await mergeModal.locator('button', { hasText: /Cancelar/i }).click();
          }
          mergeCaptured = true;
        }
      }
    }
    if (!mergeCaptured) {
      throw new Error('Could not trigger merge-project-modal via drag-to-merge');
    }
    await page.waitForTimeout(200);

    // =========================================================================
    // OVERLAYS (1): Overlay de Arrastrar y Soltar
    // =========================================================================
    await page.evaluate(() => {
      const rootEl = document.querySelector('#root > div');
      if (!rootEl) return;
      const dt = new DataTransfer();
      dt.items.add(new File(['{}'], 'plan.json', { type: 'application/json' }));
      const evt = new DragEvent('dragenter', {
        bubbles: true,
        cancelable: true,
        dataTransfer: dt,
      });
      rootEl.dispatchEvent(evt);
    });
    await page.locator('text=Suelta tu archivo aquí').waitFor({ state: 'visible', timeout: 5000 });
    await page.waitForTimeout(150);
    await captureFullViewport(page, 'overlay-arrastrar-soltar');
    // Dismiss drag overlay via dragleave
    await page.evaluate(() => {
      const rootEl = document.querySelector('#root > div');
      if (!rootEl) return;
      const evt = new DragEvent('dragleave', { bubbles: true, cancelable: true });
      rootEl.dispatchEvent(evt);
    });
    await page.waitForTimeout(150);

    // =========================================================================
    // VISTAS DEDICADAS (4)
    // =========================================================================
    // 27: Página de Notas
    await page.getByTestId('header-notes-btn').click();
    await page.getByTestId('free-notes-page').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    await captureFullViewport(page, 'pagina-notas');

    // 28: Página de Calendario
    await page.getByTestId('header-calendar-btn').click();
    await page.getByTestId('calendar-page').waitFor({ state: 'visible' });
    await page.waitForTimeout(300);
    await captureFullViewport(page, 'pagina-calendario');

    // 29: Página de Historial (dedicated full page via sessionStorage lastView = 'history')
    await page.evaluate(() => {
      window.sessionStorage.setItem(
        'ganttflow_page_view_state_v1',
        JSON.stringify({ lastView: 'history' })
      );
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('plan-history-page').waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await captureFullViewport(page, 'pagina-historial');

    // 30: Página de Ayuda (dedicated full page via sessionStorage lastView = 'help')
    await page.evaluate(() => {
      window.sessionStorage.setItem(
        'ganttflow_page_view_state_v1',
        JSON.stringify({ lastView: 'help' })
      );
    });
    await page.reload({ waitUntil: 'networkidle' });
    await page.locator('h1, h2').filter({ hasText: /Ayuda|Guía|Atajos/i }).first().waitFor({ state: 'visible', timeout: 10000 });
    await page.waitForTimeout(300);
    await captureFullViewport(page, 'pagina-ayuda');

    // Generate docs/UI_GLOSSARY.md
    generateGlossaryMarkdown();

    // Verify all 41 PNGs exist and are > 1 KB
    const missing = [];
    const tooSmall = [];
    for (const el of UI_GLOSSARY_ELEMENTS) {
      const p = imgPath(el.slug);
      if (!fs.existsSync(p)) {
        missing.push(el.slug);
      } else {
        const size = fs.statSync(p).size;
        if (size < 1024) {
          tooSmall.push(`${el.slug} (${size}B)`);
        }
      }
    }

    if (missing.length > 0 || tooSmall.length > 0) {
      throw new Error(
        `Verification failed! Missing: [${missing.join(', ')}], Too small: [${tooSmall.join(', ')}]`
      );
    }

    console.log(`\nALL ${UI_GLOSSARY_ELEMENTS.length} UI glossary screenshots captured and verified (> 1 KB)!`);
  } finally {
    await browser.close();
    if (spawnedServer) {
      spawnedServer.kill('SIGTERM');
    }
  }
}

main().catch((err) => {
  console.error('\nFailed to capture UI glossary:', err);
  process.exit(1);
});
