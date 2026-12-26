# Metodología de Desarrollo y Principios Universales de Ingeniería y UX

Principios genéricos y reutilizables aplicables a cualquier aplicación web o de escritorio.

---

## 1. Verificación Obligatoria en Vivo (UI Real antes de dar por cerrada una tarea)

- **Nunca dar por terminada una tarea solo porque compila o pasan los tests unitarios/SSR.** Los tests estáticos no ejercitan interacciones reales de DOM, editores enriquecidos, eventos de teclado, hover, portapapeles ni scroll.
- **Probar cada cambio directamente en la interfaz real antes de publicar**:
  - Recorrer el flujo completo del usuario (clics, atajos de teclado, hover, cambios de pestaña, scroll).
  - Verificar **0 errores en la consola del navegador** (excepciones de transacciones o estados indefinidos pueden abortar silenciosamente actualizaciones de UI).
  - Confirmar visualmente que iconos, tooltips, dimensiones, alineaciones y estados reflejan fielmente el cambio solicitado.

---

## 2. Cero Duplicación de Componentes ni Funcionalidades

- **Reutilizar exactamente los mismos componentes** cuando distintas vistas muestren estructuras o datos equivalentes, en lugar de duplicar marcado con estilos parecidos.
- **No duplicar funcionalidades ni controles redundantes** salvo petición explícita del usuario. Si una acción ya se resuelve de forma nativa o desde otro control existente, evitar botones duplicados que añaden ruido visual.

---

## 3. Estabilidad Visual y Cero Saltos de Layout

- **Dimensiones fijas en controles interactivos**: los botones, pestañas y selectores nunca deben cambiar de ancho ni desplazar elementos vecinos al activarse o desactivarse.
- **Cabeceras y buscadores estables**: cambiar de modo o filtro no debe mover ni alterar la posición o el estilo de los controles globales.
- **Contenedores de scroll y elementos `sticky`**: evitar `overflow: hidden` en ancestros de elementos `position: sticky` (usar `overflow: clip`); unificar contenedores de scroll cuando corresponda y reiniciar desplazamientos al cambiar de modo.
- **Paneles contextuales superpuestos (overlay)**: los paneles secundarios desplegables deben superponerse sin desplazar ni comprimir la barra de herramientas ni el área principal de trabajo.

---

## 4. Persistencia e Independencia de Estado por Pestaña / Vista

- Cada pestaña o vista abierta debe conservar de forma independiente su modo activo, filtros, selección y **posición exacta de scroll**, restaurando el mismo punto al regresar a ella.

---

## 5. Descubribilidad, Secciones Colapsables y Consistencia de Atajos

- **Toda sección o elemento desplegable/colapsable** debe incluir:
  - Indicador visual claro (flecha/chevron giratorio) y tooltip descriptivo.
  - Capacidad de colapsarse y expandirse libremente **incluso durante una búsqueda o filtro activo**.
  - **Atajos de teclado estándar** coherentes en toda la aplicación (`←` colapsar, `→` expandir, `Shift+←` / `Shift+→` colapsar/expandir todo; usando modificador `⌘`/`Ctrl` dentro de editores de texto para no interferir con el cursor ni la selección).
- **Todo botón de icono** debe llevar tooltip claro con su acción y atajo de teclado cuando aplique.
- **Feedback explícito**: si un control no aplica en el contexto actual, deshabilitarlo o mostrar un aviso breve en lugar de ignorar el clic en silencio.
- **Preferir interacciones estándar del sistema**: por ejemplo, copiado enriquecido por defecto en `⌘C`/`Ctrl+C` y pegado sin formato en `⌘⇧V`/`Ctrl+Shift+V`.

---

## 6. Organización Escalable y Búsqueda Unificada

- **Priorizar los elementos más frecuentes** en listas de filtros o etiquetas visibles, con una opción compacta para desplegar el resto.
- **Integrar los filtros rápidos con el campo de búsqueda** (selección múltiple reflejada como criterios en la búsqueda y autocompletado al escribir prefijos como `#`).

---

## 7. Honestidad Técnica y Disciplina de Entrega

- Nunca afirmar que una funcionalidad existe o está resuelta sin haberla verificado en el código y en la interfaz real.
- Integrar, verificar tests + build de producción y publicar de forma atómica únicamente tras validar en vivo.
