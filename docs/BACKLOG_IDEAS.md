# Backlog de Ideas y Posibles Mejoras (Gantt-Planner)

Documento vivo para registrar mejoras potenciales, decisiones de producto y propuestas de unificación antes de implementarlas.

---

## 1. Unificación de la Página de Planificación y la Página de Notas

### Estado actual (verificado en código)
- **Planificación (`gantt`)** y **Notas (`notes`)** son hoy dos vistas hermanas de primer nivel en `src/App.tsx`.
- Dentro de **Notas** (modo *Jerarquía* con *Planif.* activo), el **Timeline embebido** ya reutiliza el mismo `GanttWorkspace` (`embeddedInNotes: true`, `showTable: false`), por lo que **sí permite edición real** en el lienzo Gantt (arrastrar barras, cambiar fechas, dependencias, ruta crítica, hitos de release y zoom).

### Funcionalidades que hoy SOLO existen en Planificación (no en Notas)
| # | Funcionalidad | Dónde vive hoy | Viabilidad de traerla a Notas / Unificar |
|---|---|---|---|
| 1 | **Tabla WBS completa** (22 columnas configurables, presets, edición inline en celdas, multilínea y separadores) | `GanttWorkspace.tsx` + `UnifiedTableCells.tsx` | **Media-Alta**: el panel izquierdo de Notas es un árbol compacto; podría ofrecer un toggle para expandir a Tabla WBS completa. |
| 2 | **Panel lateral derecho** (**Inspector / Detalles**, **Cambios**, **Commits / Línea Base** y **Warnings**) | `RightSidePanel.tsx` (oculto en `App.tsx` cuando `currentView === 'notes'`) | **Alta (muy fácil)**: quitar la restricción en `App.tsx` para permitir abrir el Panel lateral derecho también desde Notas. |
| 3 | **Banners de Modo Enfoque y Línea Base** | `App.tsx` (solo renderizados en la vista `gantt`) | **Alta (muy fácil)**: mover los banners por encima del área principal para que sean visibles en ambas vistas. |
| 4 | **Barra de estado inferior** (contadores de coincidencias + chips de filtros activos) | `TableStatusBar.tsx` | **Alta**: adaptable al pie del panel izquierdo o del lienzo unificado. |
| 5 | **Barra flotante de multiselección** (desplazar fechas y editar varias filas en lote) | `GanttWorkspace.tsx` | **Media**: requiere checkboxes/selección múltiple en el árbol de Notas. |
| 6 | **Pestañas múltiples de vista** (varias vistas con filtros/layout independientes) | `WorkspaceTabsBar.tsx` | **Media**: actualmente al pulsar una pestaña vuelve a `gantt`; podrían ser pestañas unificadas que recuerden también si muestran Notas o Cronograma. |
| 7 | **Filtros guardados** | `SearchFilterBar.tsx` + `useSavedFilters.ts` | **Alta**: reutilizable en el buscador unificado de Notas. |

### Opciones de arquitectura para unificar
- **Opción A — Fusión progresiva (recomendada)**: Habilitar primero las piezas de bajo esfuerzo y alto valor dentro de Notas (**Panel lateral derecho**, **Banners de Enfoque/Línea Base** y **Filtros guardados**), manteniendo **Planificación** para trabajo intensivo de tabla/multiselección.
- **Opción B — Vista única unificada**: Eliminar la separación entre Planificación y Notas y convertir la app en un único espacio con modos intercambiables (*Árbol + Notas*, *Árbol + Cronograma*, *Tabla WBS + Cronograma*, *Solo Tabla*).

---

## 2. Otras ideas candidatas de mejora
- **Ampliar la suite E2E con Playwright** (`e2e/gantt-smoke.spec.ts`): añadir pruebas reales de arrastre de barras de tarea, edición inline en Tabla WBS, importación JSON/CSV desde el modal de vista previa y comparación de 2 commits.
- **Automatizar la regeneración del Glosario Visual** (`npm run docs:glossary` → `docs/UI_GLOSSARY.md`) como chequeo opcional o antes de releases *minor/major*.
- **Edición de dependencias y multiselección rápida desde el Inspector / Notas** para no tener que volver a la Tabla WBS al trabajar desde el editor de seguimiento.
