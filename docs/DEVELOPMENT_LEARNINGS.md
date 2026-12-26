# Metodología de Desarrollo y Learnings (Gantt-Planner)

Registro vivo de reglas prácticas, aprendizajes de ingeniería y principios de UX acordados durante el desarrollo del proyecto.

---

## 1. Verificación Obligatoria en Vivo (UI Real antes de dar por cerrada una tarea)

- **Nunca dar por terminada una tarea de UI solo porque compila o pasan los tests SSR.** Los tests SSR no ejecutan interacciones de DOM, TipTap, scroll, hover ni eventos de teclado reales.
- **Probar cada cambio directamente en el navegador interno (`http://localhost:5173/`) antes de publicar**:
  - Ejecutar el flujo real de usuario (clics, teclado, hover, cambios de pestaña, scroll).
  - Verificar **0 errores en la consola del navegador** (p. ej., un `RangeError: Applying a mismatched transaction` en TipTap solo aparece al interactuar en vivo y aborta silenciosamente actualizaciones de estado posteriores).
  - Confirmar visualmente que iconos, tooltips, tamaños, alineaciones y estados realmente cambian como se espera.

---

## 2. Reutilización Estricta de Componentes (Cero Duplicación Visual)

- Cuando dos vistas muestran la misma estructura o datos (p. ej., filas de Release/Proyecto/Tarea entre **Planificación** y **Notas**, o cabeceras/buscadores), **usar exactamente los mismos componentes compartidos** (`TableRowPrimitives`, `SearchFilterBar`, etc.) en lugar de duplicar JSX con estilos parecidos.
- Evitar duplicar botones con la misma acción (p. ej., eliminar botones redundantes como `Modo foco` si ya existe el botón de ocultar panel lateral, o botones de cambio de vista duplicados en subcabeceras).

---

## 3. Estabilidad Visual y Cero Saltos de Layout

- **Los controles de navegación y selectores nunca deben cambiar de tamaño ni desplazarse al pulsarlos.** Usar selectores segmentados de ancho fijo (p. ej., `grid-cols-3` en `Inicio | Fijadas | Carpetas`) en lugar de botones que expanden/contraen texto dinámicamente.
- **Al cambiar entre modos o activar/desactivar secciones**, la cabecera, el icono del panel lateral y la barra de búsqueda deben permanecer inmóviles en su posición y estilo exactos.
- **Scroll horizontal y elementos sticky**: no usar `overflow: hidden` en ancestros de elementos `position: sticky` (usar `overflow: clip`); mantener un único contenedor de scroll X/Y cuando corresponda y resetear `scrollLeft` al cambiar de vista.
- **Paneles superpuestos (overlay)**: el panel lateral derecho debe superponerse sobre el contenido sin desplazar ni comprimir toolbars ni el cronograma.

---

## 4. Independencia y Persistencia por Pestaña del Workspace

- Cada pestaña interna (`General`, `Vista 2`, etc.) debe mantener **de forma totalmente independiente**:
  - Su vista activa (`Planificación` vs `Notas`, y dentro de Planificación: `Tabla` / `Gantt` / `Notas`).
  - Su estado completo de UI (filtros, búsqueda, elemento/nota activa, sidebar colapsado).
  - Su **posición exacta de scroll** (leyendo el contenedor real de scroll de cada modo: `tableRootRef` en `Tabla`/`Notas`, `splitPaneRef` en `Gantt`, y `hierarchyScrollTop`/`editorScrollTop` en `FreeNotesPage`).

---

## 5. Descubribilidad, Indicadores Visuales y Consistencia de Atajos

- **Todo elemento desplegable/colapsable** (como `Fijadas` o `Planificación`) debe tener un indicador visual claro (flecha/chevron giratorio) y tooltip descriptivo.
- **Todo botón de icono** debe tener `title` (tooltip) claro que indique qué hace y, cuando aplica, su atajo de teclado.
- **Feedback explícito**: si un botón no puede actuar en el contexto actual (p. ej., `Colapsar` en una nota sin bloques colapsables, o `PanelLeft` en vista `Tabla`), debe deshabilitarse o mostrar un aviso breve en lugar de ignorar el clic en silencio.
- **Consistencia de atajos entre vistas**: mantener la misma convención direccional (`←` colapsar, `→` expandir) entre **Planificación** y **Notas** (usando modificador `⌘⇧← / ⌘⇧→` y `⌘⌥← / ⌘⌥→` dentro del editor de texto para no interferir con el cursor ni la selección).

---

## 6. Honestidad Técnica y Comunicación

- Nunca asumir ni inventar que una funcionalidad existe en la UI sin haberlo comprobado en el código y en el navegador. Si no existe todavía, decirlo directamente y ofrecer implementarlo.
- Publicar de forma atómica con `node scripts/publish.mjs` solo después de verificar en vivo, pasar `npm test` y `npm run build`.
