# Reglas del Proyecto (Gantt-Planner)

## Validación Obligatoria en el Navegador Interno

Antes de dar por finalizado o publicar cualquier cambio de interfaz o comportamiento, es **obligatorio** validarlo visual y funcionalmente en el **navegador interno** (comprobando el flujo real de usuario y la posición/comportamiento de los elementos afectados), además de ejecutar los tests automatizados y el build.

## Publicación Automática y Determinística al Finalizar Cada Feature

Al terminar de implementar cualquier **feature, mejora o corrección** en la rama `main` (salvo que el usuario indique explícitamente no publicar, p. ej. *"no publiques"* / *"sin publicar"*), es **obligatorio** publicar antes de dar por finalizada la respuesta:

1. Ejecuta el script determinístico unificado:
   ```bash
   node scripts/publish.mjs patch "<Título breve en español>" "<Descripción clara; separada por ; si hay varios puntos>"
   ```
   *(Usa `minor` o `major` en lugar de `patch` cuando la entidad del cambio lo requiera.)*
2. Este script realiza de forma atómica e idempotente:
   - Incremento de versión (`package.json`, `src/types/gantt.ts`, `src/data/releaseNotes.ts`, `tests/ganttEngine.test.mjs`) mediante `scripts/bump-version.mjs` si la versión local coincide con `origin/main`.
   - Verificación completa: `npm test` y `npm run build`.
   - `git add -A`, `git commit -m "vX.Y.Z: ..."` y `git push origin main` (validado también por `.githooks/pre-push`).
3. **No finalices la tarea ni respondas como completada** mientras queden cambios sin commitear o commits sin subir en `main`. El hook `Stop` configurado en `.agents/hooks.json` (`.agents/hooks/enforce-publish.mjs`) bloquea determinísticamente la parada del agente si quedan cambios pendientes sin publicar.

---

## Glosario Oficial de Elementos de UI

Usa estos nombres como vocabulario común al hablar sobre la interfaz de la aplicación.

### Esquema Visual (ASCII)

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

### Tabla de Referencia de Elementos

| Zona | Nombre del elemento | Descripción | Componente |
|---|---|---|---|
| **Barra superior** | **Barra superior (Header)** | Franja fija superior de 48 px presente en toda la app. | `src/App.tsx` |
| **Barra superior** | **Barra de pestañas** | Pestañas internas para mantener varias vistas del cronograma abiertas (crear, duplicar, renombrar, cerrar). | `src/components/WorkspaceTabsBar.tsx` |
| **Barra superior** | **Botón de Notas** | Cambia entre el Cronograma y la Página de Notas / Búsqueda Universal (`⌘⇧F`). | `src/App.tsx` |
| **Barra superior** | **Botón de Calendario** | Abre la vista mensual de fechas y Quality Gates detectados (muestra contador). | `src/App.tsx` |
| **Barra superior** | **Indicadores de ocultos** | Pills ámbar que avisan si hay proyectos o releases ocultas y permiten restaurarlos. | `src/App.tsx` |
| **Barra superior** | **Botón Nuevo Proyecto** | Botón de icono `+ carpeta` que lanza el Asistente de Nuevo Proyecto. | `src/App.tsx` |
| **Barra superior** | **Grupo Importar / Exportar** | Acciones para importar JSON/CSV, exportar JSON y desplegar el menú de Excel (completo o vista filtrada). | `src/App.tsx` |
| **Barra superior** | **Selector de tema** | Alterna entre modo claro y modo oscuro. | `src/App.tsx` |
| **Barra superior** | **Botón de Ajustes** | Abre el Modal de Ajustes del sistema. | `src/App.tsx` |
| **Barra superior** | **Pill de Conflictos** | Badge rojo con el número de conflictos de dependencias; abre la pestaña *Warnings*. | `src/App.tsx` |
| **Barra superior** | **Botón del Panel derecho** | Abre o cierra el Panel lateral derecho (muestra punto ámbar si hay cambios sin commit). | `src/App.tsx` |
| **Barra superior** | **Drawer de Métricas** | Franja desplegable bajo el header con KPIs: duración total, avance global, hitos, holgura y ruta crítica. | `src/App.tsx` |
| **Cronograma** | **Banner de Modo Enfoque** | Franja superior azul activa cuando se aísla una release, proyecto o tarea y sus relacionados. | `src/App.tsx` |
| **Cronograma** | **Banner de Línea Base** | Franja superior que indica contra qué commit/línea base se está comparando el plan. | `src/App.tsx` |
| **Cronograma** | **Toolbar del cronograma** | Barra de controles de visualización: modo de vista (Tabla / Dividida / Timeline), columnas y presets, multilínea, separadores, estilo y tamaño de jerarquía, fines de semana, ruta crítica, hitos de release, botón *Hoy*, métricas y zoom. | `src/components/GanttWorkspace.tsx` |
| **Cronograma** | **Barra de búsqueda y filtros** | Buscador booleano (*Contiene* / *No contiene*), selector de campos, filtros (Tipo, Release, Plataforma, Alerta, Equipo, Etiqueta) y gestión de filtros guardados. | `src/components/SearchFilterBar.tsx` |
| **Cronograma** | **Tabla WBS** | Panel izquierdo jerárquico con **Filas de Release**, **Filas de Proyecto** y **Filas de Tarea / Hito**, edición inline y menú de cabecera de columna. | `src/components/GanttWorkspace.tsx` / `src/components/UnifiedTableCells.tsx` |
| **Cronograma** | **Lienzo Gantt (Timeline)** | Panel derecho con la **Cabecera de calendario**, **Barras de tarea**, **Rombos de hito**, **Flechas de dependencia**, **Líneas guía de release** y **Línea de hoy**. | `src/components/GanttWorkspace.tsx` |
| **Cronograma** | **Barra de estado inferior** | Pie de la tabla con contadores de coincidencias y chips para limpiar filtros activos. | `src/components/TableStatusBar.tsx` |
| **Cronograma** | **Menú contextual de fila** | Menú de clic derecho para acciones rápidas sobre una tarea, un proyecto o una selección múltiple. | `src/components/TableRowContextMenu.tsx` |
| **Cronograma** | **Barra flotante de multiselección** | Barra flotante inferior al marcar varias filas para desplazar fechas o aplicar cambios en lote. | `src/components/GanttWorkspace.tsx` |
| **Panel derecho** | **Panel lateral derecho** | Panel acoplado a la derecha con 4 pestañas de inspección y control. | `src/components/RightSidePanel.tsx` |
| **Panel derecho** | **Inspector (Pestaña Detalles)** | Muestra y edita propiedades, fechas, etiquetas, dependencias y notas de seguimiento del elemento seleccionado. | `src/components/RightSidePanel.tsx` / `src/components/notes/LinkedNoteSeguimientoEditor.tsx` |
| **Panel derecho** | **Pestaña Cambios** | Lista agrupada por jerarquía de las modificaciones recientes de la sesión. | `src/components/RightSidePanel.tsx` |
| **Panel derecho** | **Pestaña Commits** | Historial de commits del plan para guardar versiones, activar Línea Base, comparar dos commits o restaurar. | `src/components/CommitHistorySidebar.tsx` |
| **Panel derecho** | **Pestaña Warnings** | Central de alertas con dos subpestañas: **Conflictos** (dependencias rotas) y **Duplicados** (posibles elementos repetidos). | `src/components/RightSidePanel.tsx` |
| **Vistas dedicadas** | **Página de Notas** | Espacio de trabajo con **Sidebar de notas y árbol del plan**, **Editor de nota** (tipo Notion con menciones, chips y plantillas), control de ancho, **Timeline embebido** y **Búsqueda Universal**. | `src/components/FreeNotesPage.tsx` / `src/components/notes/NotionNotesSidebar.tsx` / `src/components/NotionLiteEditor.tsx` |
| **Vistas dedicadas** | **Página de Calendario** | Cuadrícula mensual y **Agenda lateral** con fechas, Quality Gates y etiquetas extraídas del plan y las notas. | `src/components/CalendarPage.tsx` |
| **Vistas dedicadas** | **Página de Historial** | Línea temporal completa de snapshots del plan con deshacer, rehacer y revertir cambios. | `src/components/PlanHistoryPage.tsx` |
| **Vistas dedicadas** | **Página de Ayuda** | Documentación integrada de funcionalidades y atajos de teclado. | `src/components/HelpPage.tsx` |
| **Modales** | **Modal de Ajustes** | Ventana de configuración con categorías: *General*, *Proyectos*, *Releases*, *Historial*, *Ayuda* y *Versiones*. | `src/components/SettingsModal.tsx` |
| **Modales** | **Asistente de Nuevo Proyecto** | Modal guiado de 3 pasos para crear un proyecto con su release, plataforma y tareas iniciales. | `src/components/ProjectWizardModal.tsx` |
| **Modales** | **Modal de Crear Proyecto Rápido** | Formulario simple para crear un proyecto nuevo eligiendo nombre, release, plataforma, alerta y color. | `src/App.tsx` |
| **Modales** | **Modal de Tarea** | Formulario completo para crear o editar una tarea o hito. | `src/components/TaskFormModal.tsx` |
| **Modales** | **Modal de Detalles de Proyecto** | Edición completa de un proyecto (color, candado, release, plataforma, nivel de alerta y descripción). | `src/components/GanttWorkspace.tsx` |
| **Modales** | **Modal de Releases** | Gestión del catálogo de releases, sus hitos y visibilidad. | `src/components/ReleasesModal.tsx` |
| **Modales** | **Modal de Fusión de Proyectos** | Resolución de conflictos al combinar un proyecto dentro de otro. | `src/components/MergeProjectModal.tsx` |
| **Modales** | **Modal de Vista Previa de Importación** | Revisión previa de archivos JSON/CSV para elegir entre reemplazar o fusionar datos. | `src/components/ImportPreviewModal.tsx` |
| **Modales** | **Alerta de Proyecto Bloqueado** | Diálogo de aviso cuando se intenta modificar un proyecto con candado, con opción de desbloqueo. | `src/components/ProjectLockedAlertModal.tsx` |
| **Modales** | **Modal de Notas de Versión** | Historial de cambios (*changelog*) por versión de la aplicación. | `src/components/ReleaseNotesModal.tsx` |
| **Overlays** | **Overlay de Arrastrar y Soltar** | Pantalla semitransparente que aparece al arrastrar un archivo JSON/CSV sobre la ventana para importarlo. | `src/App.tsx` |
