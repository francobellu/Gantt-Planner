# Glosario Visual Oficial de Elementos de UI (Gantt-Planner)

Referencia visual permanente de los **41 elementos de interfaz** definidos en `AGENTS.md`.
Todas las capturas han sido generadas automáticamente en modo claro (`1440×900`) mediante:

```bash
npm run docs:glossary
```

## Esquema Visual (ASCII)

```text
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
```

## Tabla de Referencia Visual de Elementos (41)

| Zona | Nombre del elemento | Captura | Descripción | Componente |
|---|---|---|---|---|
| **Barra superior** | **Barra superior (Header)** | ![Barra superior (Header)](./ui-glossary/images/header.png) | Franja fija superior de 48 px presente en toda la app. | `src/App.tsx` |
| **Barra superior** | **Barra de pestañas** | ![Barra de pestañas](./ui-glossary/images/workspace-tabs-bar.png) | Pestañas internas para mantener varias vistas del cronograma abiertas (crear, duplicar, renombrar, cerrar). | `src/components/WorkspaceTabsBar.tsx` |
| **Barra superior** | **Botón de Notas** | ![Botón de Notas](./ui-glossary/images/btn-notas.png) | Cambia entre el Cronograma y la Página de Notas / Búsqueda Universal (`⌘⇧F`). | `src/App.tsx` |
| **Barra superior** | **Botón de Calendario** | ![Botón de Calendario](./ui-glossary/images/btn-calendario.png) | Abre la vista mensual de fechas y Quality Gates detectados (muestra contador). | `src/App.tsx` |
| **Barra superior** | **Indicadores de ocultos** | ![Indicadores de ocultos](./ui-glossary/images/indicadores-ocultos.png) | Pills ámbar que avisan si hay proyectos o releases ocultas y permiten restaurarlos. | `src/App.tsx` |
| **Barra superior** | **Botón Nuevo Proyecto** | ![Botón Nuevo Proyecto](./ui-glossary/images/btn-nuevo-proyecto.png) | Botón de icono `+ carpeta` que lanza el Asistente de Nuevo Proyecto. | `src/App.tsx` |
| **Barra superior** | **Grupo Importar / Exportar** | ![Grupo Importar / Exportar](./ui-glossary/images/grupo-importar-exportar.png) | Acciones para importar JSON/CSV, exportar JSON y desplegar el menú de Excel (completo o vista filtrada). | `src/App.tsx` |
| **Barra superior** | **Selector de tema** | ![Selector de tema](./ui-glossary/images/selector-tema.png) | Alterna entre modo claro y modo oscuro. | `src/App.tsx` |
| **Barra superior** | **Botón de Ajustes** | ![Botón de Ajustes](./ui-glossary/images/btn-ajustes.png) | Abre el Modal de Ajustes del sistema. | `src/App.tsx` |
| **Barra superior** | **Pill de Conflictos** | ![Pill de Conflictos](./ui-glossary/images/pill-conflictos.png) | Badge rojo con el número de conflictos de dependencias; abre la pestaña *Warnings*. | `src/App.tsx` |
| **Barra superior** | **Botón del Panel derecho** | ![Botón del Panel derecho](./ui-glossary/images/btn-panel-derecho.png) | Abre o cierra el Panel lateral derecho (muestra punto ámbar si hay cambios sin commit). | `src/App.tsx` |
| **Barra superior** | **Drawer de Métricas** | ![Drawer de Métricas](./ui-glossary/images/drawer-metricas.png) | Franja desplegable bajo el header con KPIs: duración total, avance global, hitos, holgura y ruta crítica. | `src/App.tsx` |
| **Cronograma** | **Banner de Modo Enfoque** | ![Banner de Modo Enfoque](./ui-glossary/images/banner-modo-enfoque.png) | Franja superior azul activa cuando se aísla una release, proyecto o tarea y sus relacionados. | `src/App.tsx` |
| **Cronograma** | **Banner de Línea Base** | ![Banner de Línea Base](./ui-glossary/images/banner-linea-base.png) | Franja superior que indica contra qué commit/línea base se está comparando el plan. | `src/App.tsx` |
| **Cronograma** | **Toolbar del cronograma** | ![Toolbar del cronograma](./ui-glossary/images/toolbar-cronograma.png) | Barra de controles de visualización: modo de vista (Tabla / Dividida / Timeline), columnas y presets, multilínea, separadores, estilo y tamaño de jerarquía, fines de semana, ruta crítica, hitos de release, botón *Hoy*, métricas y zoom. | `src/components/GanttWorkspace.tsx` |
| **Cronograma** | **Barra de búsqueda y filtros** | ![Barra de búsqueda y filtros](./ui-glossary/images/barra-busqueda-filtros.png) | Buscador booleano (*Contiene* / *No contiene*), selector de campos, filtros (Tipo, Release, Plataforma, Alerta, Equipo, Etiqueta) y gestión de filtros guardados. | `src/components/SearchFilterBar.tsx` |
| **Cronograma** | **Tabla WBS** | ![Tabla WBS](./ui-glossary/images/tabla-wbs.png) | Panel izquierdo jerárquico con **Filas de Release**, **Filas de Proyecto** y **Filas de Tarea / Hito**, edición inline y menú de cabecera de columna. | `src/components/GanttWorkspace.tsx` / `src/components/UnifiedTableCells.tsx` |
| **Cronograma** | **Lienzo Gantt (Timeline)** | ![Lienzo Gantt (Timeline)](./ui-glossary/images/lienzo-gantt.png) | Panel derecho con la **Cabecera de calendario**, **Barras de tarea**, **Rombos de hito**, **Flechas de dependencia**, **Líneas guía de release** y **Línea de hoy**. | `src/components/GanttWorkspace.tsx` |
| **Cronograma** | **Barra de estado inferior** | ![Barra de estado inferior](./ui-glossary/images/barra-estado-inferior.png) | Pie de la tabla con contadores de coincidencias y chips para limpiar filtros activos. | `src/components/TableStatusBar.tsx` |
| **Cronograma** | **Menú contextual de fila** | ![Menú contextual de fila](./ui-glossary/images/menu-contextual-fila.png) | Menú de clic derecho para acciones rápidas sobre una tarea, un proyecto o una selección múltiple. | `src/components/TableRowContextMenu.tsx` |
| **Cronograma** | **Barra flotante de multiselección** | ![Barra flotante de multiselección](./ui-glossary/images/barra-flotante-multiseleccion.png) | Barra flotante inferior al marcar varias filas para desplazar fechas o aplicar cambios en lote. | `src/components/GanttWorkspace.tsx` |
| **Panel derecho** | **Panel lateral derecho** | ![Panel lateral derecho](./ui-glossary/images/panel-lateral-derecho.png) | Panel acoplado a la derecha con 4 pestañas de inspección y control. | `src/components/RightSidePanel.tsx` |
| **Panel derecho** | **Inspector (Pestaña Detalles)** | ![Inspector (Pestaña Detalles)](./ui-glossary/images/inspector-detalles.png) | Muestra y edita propiedades, fechas, etiquetas, dependencias y notas de seguimiento del elemento seleccionado. | `src/components/RightSidePanel.tsx` / `src/components/notes/LinkedNoteSeguimientoEditor.tsx` |
| **Panel derecho** | **Pestaña Cambios** | ![Pestaña Cambios](./ui-glossary/images/pestana-cambios.png) | Lista agrupada por jerarquía de las modificaciones recientes de la sesión. | `src/components/RightSidePanel.tsx` |
| **Panel derecho** | **Pestaña Commits** | ![Pestaña Commits](./ui-glossary/images/pestana-commits.png) | Historial de commits del plan para guardar versiones, activar Línea Base, comparar dos commits o restaurar. | `src/components/CommitHistorySidebar.tsx` |
| **Panel derecho** | **Pestaña Warnings** | ![Pestaña Warnings](./ui-glossary/images/pestana-warnings.png) | Central de alertas con dos subpestañas: **Conflictos** (dependencias rotas) y **Duplicados** (posibles elementos repetidos). | `src/components/RightSidePanel.tsx` |
| **Vistas dedicadas** | **Página de Notas** | ![Página de Notas](./ui-glossary/images/pagina-notas.png) | Espacio de trabajo con **Sidebar de notas y árbol del plan**, **Editor de nota** (tipo Notion con menciones, chips y plantillas), control de ancho, **Timeline embebido** y **Búsqueda Universal**. | `src/components/FreeNotesPage.tsx` / `src/components/notes/NotionNotesSidebar.tsx` / `src/components/NotionLiteEditor.tsx` |
| **Vistas dedicadas** | **Página de Calendario** | ![Página de Calendario](./ui-glossary/images/pagina-calendario.png) | Cuadrícula mensual y **Agenda lateral** con fechas, Quality Gates y etiquetas extraídas del plan y las notas. | `src/components/CalendarPage.tsx` |
| **Vistas dedicadas** | **Página de Historial** | ![Página de Historial](./ui-glossary/images/pagina-historial.png) | Línea temporal completa de snapshots del plan con deshacer, rehacer y revertir cambios. | `src/components/PlanHistoryPage.tsx` |
| **Vistas dedicadas** | **Página de Ayuda** | ![Página de Ayuda](./ui-glossary/images/pagina-ayuda.png) | Documentación integrada de funcionalidades y atajos de teclado. | `src/components/HelpPage.tsx` |
| **Modales** | **Modal de Ajustes** | ![Modal de Ajustes](./ui-glossary/images/modal-ajustes.png) | Ventana de configuración con categorías: *General*, *Proyectos*, *Releases*, *Historial*, *Ayuda* y *Versiones*. | `src/components/SettingsModal.tsx` |
| **Modales** | **Asistente de Nuevo Proyecto** | ![Asistente de Nuevo Proyecto](./ui-glossary/images/asistente-nuevo-proyecto.png) | Modal guiado de 3 pasos para crear un proyecto con su release, plataforma y tareas iniciales. | `src/components/ProjectWizardModal.tsx` |
| **Modales** | **Modal de Crear Proyecto Rápido** | ![Modal de Crear Proyecto Rápido](./ui-glossary/images/modal-crear-proyecto-rapido.png) | Formulario simple para crear un proyecto nuevo eligiendo nombre, release, plataforma, alerta y color. | `src/App.tsx` |
| **Modales** | **Modal de Tarea** | ![Modal de Tarea](./ui-glossary/images/modal-tarea.png) | Formulario completo para crear o editar una tarea o hito. | `src/components/TaskFormModal.tsx` |
| **Modales** | **Modal de Detalles de Proyecto** | ![Modal de Detalles de Proyecto](./ui-glossary/images/modal-detalles-proyecto.png) | Edición completa de un proyecto (color, candado, release, plataforma, nivel de alerta y descripción). | `src/components/GanttWorkspace.tsx` |
| **Modales** | **Modal de Releases** | ![Modal de Releases](./ui-glossary/images/modal-releases.png) | Gestión del catálogo de releases, sus hitos y visibilidad. | `src/components/ReleasesModal.tsx` |
| **Modales** | **Modal de Fusión de Proyectos** | ![Modal de Fusión de Proyectos](./ui-glossary/images/modal-fusion-proyectos.png) | Resolución de conflictos al combinar un proyecto dentro de otro. | `src/components/MergeProjectModal.tsx` |
| **Modales** | **Modal de Vista Previa de Importación** | ![Modal de Vista Previa de Importación](./ui-glossary/images/modal-vista-previa-importacion.png) | Revisión previa de archivos JSON/CSV para elegir entre reemplazar o fusionar datos. | `src/components/ImportPreviewModal.tsx` |
| **Modales** | **Alerta de Proyecto Bloqueado** | ![Alerta de Proyecto Bloqueado](./ui-glossary/images/alerta-proyecto-bloqueado.png) | Diálogo de aviso cuando se intenta modificar un proyecto con candado, con opción de desbloqueo. | `src/components/ProjectLockedAlertModal.tsx` |
| **Modales** | **Modal de Notas de Versión** | ![Modal de Notas de Versión](./ui-glossary/images/modal-notas-version.png) | Historial de cambios (*changelog*) por versión de la aplicación. | `src/components/ReleaseNotesModal.tsx` |
| **Overlays** | **Overlay de Arrastrar y Soltar** | ![Overlay de Arrastrar y Soltar](./ui-glossary/images/overlay-arrastrar-soltar.png) | Pantalla semitransparente que aparece al arrastrar un archivo JSON/CSV sobre la ventana para importarlo. | `src/App.tsx` |
