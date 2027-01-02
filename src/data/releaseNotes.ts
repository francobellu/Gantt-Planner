export interface ReleaseNoteEntry {
  version: string;
  date: string;
  title: string;
  isLatest?: boolean;
  features?: string[];
  improvements?: string[];
  fixes?: string[];
}

export const RELEASE_NOTES: ReleaseNoteEntry[] = [
  {
    version: '1.84.14',
    date: '02 Ene 2027 · 13:42',
    title: 'Incluye notas, elementos de Planificación y páginas de Ayuda en el historial de navegación',
    isLatest: true,
    features: [
      'Registra y restaura selectedEntity (releases, proyectos, tareas e hitos), noteId por pestaña (activeNoteIdByTabId) y páginas/overlays de ayuda (ayuda contextual y Ajustes → Ayuda) en el historial Atrás/Adelante con tooltips descriptivos y límite de 100 entradas',
      'Añade onCategoryChange en SettingsModal.tsx para sincronizar la categoría Ayuda con App.tsx',
    ],
  },
  {
    version: '1.84.13',
    date: '02 Ene 2027 · 13:03',
    title: 'Convierte elementos de Ajustes → Etiquetas en enlaces a su vista detalle',
    features: [
      'Añade onOpenTagUsage en SettingsModal.tsx y App.tsx para que cada chip REL, PROY, TAREA, HITO o NOTA cierre Ajustes y abra directamente su vista detalle en Planificación → Detalle o Notas',
    ],
  },
  {
    version: '1.84.12',
    date: '02 Ene 2027 · 12:59',
    title: 'Define y filtra por las 3 categorías de etiquetas en Ajustes',
    features: [
      'Añade la definición clara de las 3 categorías (Sistema, Estructurada e Inline) y un selector de filtros con contadores en Ajustes → Etiquetas (SettingsModal.tsx)',
    ],
  },
  {
    version: '1.84.11',
    date: '02 Ene 2027 · 12:57',
    title: 'Asigna automáticamente el tag de sistema 🚀 <release.code> a cada Release',
    features: [
      'Incluye el código de la propia release como etiqueta de sistema automática con icono 🚀 en tagEngine.ts, tableFilterEngine.ts y ProjectDetailView.tsx (omitiendo releases ocultas)',
    ],
  },
  {
    version: '1.84.10',
    date: '02 Ene 2027 · 12:44',
    title: 'Selector de Plataforma solo con iconos en barra de Propiedades',
    features: [
      'Muestra únicamente los iconos de plataforma (Apple iOS/Android) y chevron en los botones de Propiedades de proyectos y tareas, conservando tooltip y etiquetas dentro del popover',
    ],
  },
  {
    version: '1.84.9',
    date: '02 Ene 2027 · 12:41',
    title: 'Normaliza tags autodetectados y guardados de release a T_AA.M.1',
    features: [
      'Convierte expresiones cortas de release (27.2, 27/2, 27/03, etc.) al formato canónico T_27.2.1 en detectReleasesInText (dateDetector.ts)',
      'Migra automáticamente tags guardados en proyectos, tareas, releases y notas al cargar/sanitizar (ganttEngine.ts, notesEngine.ts, tagEngine.ts)',
      'Mantiene la búsqueda compatible entre 27.2, 27/2, T_27.2 y T_27.2.1',
    ],
  },
  {
    version: '1.84.8',
    date: '02 Ene 2027 · 12:35',
    title: 'Asigna automáticamente el tag de la release a proyectos y tareas',
    features: [
      'Incluye el código de la release asignada (o heredada del proyecto padre) como etiqueta de sistema automática con icono 🚀 en tagEngine.ts, tableFilterEngine.ts y ProjectDetailView.tsx',
      'Mantiene la agrupación por tipología junto a los demás tags de release',
    ],
  },
  {
    version: '1.84.7',
    date: '02 Ene 2027 · 12:32',
    title: 'Ordena las etiquetas de Detalle por tipología',
    features: [
      'Agrupa y ordena los chips en project-detail-tags-section por tipología (tipo de entidad, desarrolladores, manuales/estructuradas, hashtags inline, releases, Quality Gates y fechas) con orden alfabético numérico dentro de cada grupo',
    ],
  },
  {
    version: '1.84.6',
    date: '02 Ene 2027 · 12:31',
    title: 'Usa iconos existentes en selectores de Propiedades (Plataforma, Release y Alerta)',
    features: [
      'Reemplaza los selects nativos de Plataforma, Release y Nivel de alerta en Detalle por desplegables compactos con AppleIosIcon/AndroidIcon, icono 🚀 de tags de release y badges de ALERT_LEVEL_CONFIG',
      'Unifica el estado de popovers de Propiedades con cierre por Escape en fase capture sin deseleccionar el elemento',
    ],
  },
  {
    version: '1.84.5',
    date: '02 Ene 2027 · 12:28',
    title: 'Corrige contador de Desarrolladores y muestra chips al colapsar',
    features: [
      'Filtra IDs huérfanos o duplicados en el contador de Desarrolladores de la vista Detalle para coincidir con el selector',
      'Muestra los chips de desarrolladores asignados inline en la cabecera cuando la sección está colapsada',
    ],
  },
  {
    version: '1.84.4',
    date: '02 Ene 2027 · 12:25',
    title: 'Compacta barra de Propiedades en Detalle con título editable y selector de color',
    features: [
      'Convierte el título principal de proyectos y tareas en edición inline estilo Notion y elimina los campos de nombre redundantes dentro de Propiedades',
      'Sustituye los 13 círculos sueltos de color por un selector de color en popover compacto',
      'Agrupa plataforma, release, alerta, estado actualizado y acciones (bloquear/eliminar) en una única barra horizontal densa',
      'Evita que pulsar Escape al cancelar la edición del título o cerrar el popover de color deseleccione el elemento',
    ],
  },
  {
    version: '1.84.3',
    date: '02 Ene 2027 · 12:20',
    title: 'Agrupa etiquetas manuales junto a los chips superiores en Detalle',
    features: [
      'Mueve la creación y eliminación de etiquetas manuales (+ tag inline con datalist y × en cada chip manual) a la barra superior de etiquetas en ProjectDetailView.tsx y elimina el bloque duplicado dentro de Propiedades',
    ],
  },
  {
    version: '1.84.2',
    date: '02 Ene 2027 · 12:13',
    title: 'Oculta pestaña Conflictos/Warnings en Panel derecho durante vista Detalle',
    features: [
      'Añade prop hideWarningsTab a RightSidePanel.tsx y la activa desde App.tsx cuando la vista es Detalle, dejando solo Cambios y Commits en el panel derecho (con fallback automático a Cambios)',
    ],
  },
  {
    version: '1.84.1',
    date: '02 Ene 2027 · 12:11',
    title: 'Selector superior de páginas con estilo underline tabs',
    features: [
      'Cambia header-page-selector (Planificación, Notas, Calendario y Buscar) en App.tsx a pestañas planas con línea inferior activa (border-b-2) para aligerar la barra superior',
    ],
  },
  {
    version: '1.84.0',
    date: '02 Ene 2027 · 12:02',
    title: 'Vista Detalle unificada con secciones colapsables y persistentes',
    features: [
      'Migra los controles de formulario del Inspector (nombre, color, plataforma, release, alerta, actualizado, fechas/progreso, etiquetas manuales, bloquear y eliminar) a la sección colapsable Propiedades en ProjectDetailView',
      'Hace colapsables todas las secciones de Detalle (Propiedades, Desarrolladores, Subtareas e hitos, Nota principal, Notas de subtareas y Notas libres por etiqueta) recordando su estado en localStorage (ganttflow_detail_sections_v1)',
      'Oculta la pestaña Detalles del Panel lateral derecho cuando la vista activa es Detalle, conservando Cambios, Commits y Warnings (salta a Cambios por defecto)',
    ],
  },
  {
    version: '1.83.10',
    date: '02 Ene 2027 · 11:51',
    title: 'Evita duplicar el editor Seguimiento en el Inspector cuando Detalle está abierto',
    features: [
      'Añade prop hideDuplicateSeguimientoEditor a RightSidePanel.tsx para ocultar el editor de Seguimiento (en proyectos y tareas) cuando la vista activa es Detalle (ProjectDetailView), manteniéndolo intacto en Gantt y Tabla',
    ],
  },
  {
    version: '1.83.9',
    date: '02 Ene 2027 · 11:47',
    title: 'Etiquetas autodetectadas e inline sincronizadas en el Inspector',
    features: [
      'Añade extracción y chips de etiquetas derivadas (nota de Seguimiento + descripción/notas) en RightSidePanel.tsx para proyectos y tareas, logrando paridad exacta con ProjectDetailView',
    ],
  },
  {
    version: '1.83.8',
    date: '02 Ene 2027 · 11:37',
    title: 'Renombra selector de cabecera de Release a Fuerte | Suave',
    features: [
      'Renombra las etiquetas Plan | Compacto a Fuerte | Suave en el menú Vista de GanttWorkspace.tsx y aclara su tooltip como contraste de cabecera de Release',
    ],
  },
  {
    version: '1.83.7',
    date: '02 Ene 2027 · 11:36',
    title: 'Elimina referencias de Plan/Compacto en Notas y actualiza tooltips',
    features: [
      'Elimina el selector sin uso Plan/Compacto y props hierarchyStyle/onChangeHierarchyStyle de FreeNotesPage.tsx y su paso desde App.tsx',
      'Actualiza los tooltips en GanttWorkspace.tsx quitando la referencia a Notas',
    ],
  },
  {
    version: '1.83.6',
    date: '02 Ene 2027 · 11:30',
    title: 'Mover botón Vista al header del panel izquierdo de Planificación',
    features: [
      'Traslada toolbar-tools-trigger-btn a planificacion-toolbar-left junto a + Nuevo Proyecto y ancla su popover a left-0 para dejar limpio el encabezado de Detalle (ProjectDetailView)',
      'Mantiene la posición derecha cuando embeddedInNotes está activo',
    ],
  },
  {
    version: '1.83.5',
    date: '02 Ene 2027 · 11:27',
    title: 'Códigos temporales solo numéricos (TEMP-######) y migración automática',
    features: [
      'Cambia TEMP_TICKET_CODE_REGEX y generateTempTicketCode en ganttEngine.ts para usar exclusivamente 6 dígitos (0-9, sin letras)',
      'Migra automáticamente los códigos temporales antiguos con letras (como TEMP-HPVBTZ) a códigos numéricos únicos registrando el reemplazo',
      'Actualiza el test unitario en tests/ganttEngine.test.mjs',
    ],
  },
  {
    version: '1.83.4',
    date: '02 Ene 2027 · 11:24',
    title: 'Notas libres por etiqueta a ancho completo en Detalle de proyecto',
    features: [
      'Cambia el contenedor de detail-tagged-note en ProjectDetailView de grid de 2 columnas a columna única (space-y-2) con tarjetas w-full igual que el resto de notas',
    ],
  },
  {
    version: '1.83.3',
    date: '02 Ene 2027 · 11:15',
    title: 'Elimina botones redundantes Gantt y Tabla en Detalle de proyecto',
    features: [
      'Quita detail-goto-gantt-btn y detail-goto-table-btn de la cabecera de ProjectDetailView al existir ya los selectores de vista en la barra superior',
      'Limpia los imports sin usar GanttChart y Table2',
    ],
  },
  {
    version: '1.83.2',
    date: '02 Ene 2027 · 02:56',
    title: 'Soporte de etiquetas release numéricas (27.2 y 27/2) en buscador y autocompletado',
    features: [
      'Permite detectar códigos release numéricos con punto o barra (27.2, 27/2, 26.12.1) en extractTrailingTagToken, splitQueryHashtags y SearchFilterBar',
      'Trata . y / como equivalentes en filterTagSuggestionsForToken y matchesTagFilters para que 27.2 y #27.2 encuentren y sugieran #27/2 sin fricción',
      'Añade aserciones de equivalencia en ganttEngine.test.mjs',
    ],
  },
  {
    version: '1.83.1',
    date: '02 Ene 2027 · 02:53',
    title: 'Navegación Tab y Shift+Tab en sugerencias de etiquetas',
    features: [
      'Cambia Tab y Shift+Tab en SearchFilterBar y NotionLiteEditor para recorrer hacia delante y hacia atrás los elementos del desplegable de etiquetas sin insertar prematuramente, confirmando con Enter',
      'Actualiza las etiquetas de ayuda en los dos desplegables',
    ],
  },
  {
    version: '1.83.0',
    date: '02 Ene 2027 · 02:50',
    title: 'Autodetección de etiquetas sin # en buscador y notas',
    features: [
      'Añade helpers compartidos extractTrailingTagToken y filterTagSuggestionsForToken en tagEngine (opción 1: ≥3 letras sin #, excluyendo #proyecto/#tarea/#release y operadores AND/OR/NOT',
      'con # siguen todas)',
      'Integra autodetección sin # en SearchFilterBar (Planificación, Notas y Buscar) aceptando con Tab, clic o ↓+Enter, mientras Enter directo, Espacio o Esc conservan el texto normal y se resetea al borrar',
      'Integra el mismo desplegable en NotionLiteEditor (Notas libres, Seguimiento y ProjectDetailView) insertando #etiqueta al aceptar',
    ],
  },
  {
    version: '1.82.2',
    date: '02 Ene 2027 · 02:19',
    title: 'Tags autodetectados integrados en detalle de elemento y búsquedas',
    features: [
      'Extrae todos los chips autodetectados (release, qg, date, hashtag) en tagEngine.ts y los incluye en el catálogo unificado, getEffectiveNoteTags y getUnifiedEntityTags',
      'Muestra la tira unificada de tags (sistema, desarrolladores, estructurados y autodetectados con color e icono por tipo) en ProjectDetailView (Planificación y Buscar)',
      'Actualiza UniversalSearchPage, FreeNotesPage y NotionNotesSidebar para mostrar y autocompletar también releases, Quality Gates y fechas autodetectadas',
      'Permite #códigos con punto (como #T_26.12.1) en splitQueryHashtags sin capturar puntuación final',
    ],
  },
  {
    version: '1.82.1',
    date: '02 Ene 2027 · 02:15',
    title: 'Catálogo de desarrolladores incluido en exportación e importación JSON',
    features: [
      'Incluye el array developers de primera clase en el JSON del plan por defecto (backupExportEngine) y lo excluye de preferences para evitar duplicados',
      'Añade mergeImportedDevelopers y remapeo de project.developerIds en ganttEngine para fusionar por ID o nombre sin duplicados ni huérfanos',
      'Actualiza importPreviewEngine e ImportPreviewModal para mostrar categoría Desarrolladores, badge DEV, diff de desarrolladores por proyecto y compatibilidad con backups antiguos',
      'Sincroniza developersStore en memoria al importar en modos Limpio y Fusionar',
    ],
  },
  {
    version: '1.82.0',
    date: '02 Ene 2027 · 01:53',
    title: 'Nueva pantalla de Búsqueda Universal (Planificación y Notas)',
    features: [
      'Añade la pantalla dedicada Buscar en el selector superior (Planificación | Notas | Calendario | Buscar) activable con ⌘F / Ctrl+F, ⌘⇧F o la tecla B',
      'Panel izquierdo unificado con buscador avanzado, autocompletado de etiquetas # y dos secciones planas colapsables (Planificación sin jerarquía con badge y popover de ocurrencias + Notas libres)',
      'Panel derecho con detalle completo de planificación (ProjectDetailView) o editor de nota libre idéntico a Notas con banner de navegación de coincidencias (F3 / ⌘G)',
      'Amplía SearchFilterBar con ámbito por defecto configurable (todos los campos en Buscar) y truncado seguro de chips largos',
    ],
  },
  {
    version: '1.81.0',
    date: '02 Ene 2027 · 01:23',
    title: 'Resaltado híbrido de ocurrencias de búsqueda en Planificación y salto a Detalle',
    features: [
      'Nuevo motor planSearchHighlights.ts y componentes SearchHighlightText y RowSearchMatchBadge (PlanSearchMatchOverlay.tsx) que resaltan términos de texto libre y #tags inline en amarillo dentro de celdas visibles (Nombre, Código, Equipo y Seguimiento centrado en el match con contador 1/N)',
      'muestra chip híbrido de contexto (Seg.: término ×N) cuando la coincidencia está en una columna oculta en Dividida/Gantt y badge compacto en Vista Tabla',
      'popover portaleado con todos los fragmentos resaltados y salto en 1 clic a Detalle con barra F3 / ⌘G (SearchContextBanner) y resaltado en NotionLiteEditor',
      'añade test unitario/SSR',
    ],
  },
  {
    version: '1.80.9',
    date: '02 Ene 2027 · 01:01',
    title: 'Cada desarrollador funciona como etiqueta de sistema (#Nombre_Apellido)',
    features: [
      'Añade formatDeveloperSystemTag y resolveProjectDeveloperTags en tagEngine.ts para registrar cada desarrollador del catálogo como etiqueta de sistema de solo lectura (isSystem y isDeveloperTag)',
      'integra el filtrado exacto por desarrollador en tableFilterEngine.ts y GanttWorkspace',
      'muestra los tags automáticos de desarrolladores junto a #proyecto en el Inspector (RightSidePanel) excluyéndolos de duplicados',
      'muestra badge Sistema · Dev en el autocompletado # de Planificación y Notas y en Ajustes → Etiquetas y Desarrolladores',
      'sincroniza el renombrado automático del tag en todo el plan y notas al renombrar un desarrollador',
      'añade test unitario y SSR',
    ],
  },
  {
    version: '1.80.8',
    date: '02 Ene 2027 · 00:51',
    title: 'Añadir chevron desplegable a Privadas y quitar desplegable vacío en notas hoja',
    features: [
      'Iguala la cabecera Privadas de Notas con Fijadas añadiendo el icono ChevronRight rotativo, contador de elementos y botón + al pasar el cursor',
      'elimina el chevron desplegable y la fila Añadir subpágina en notas sin subpáginas (usando espaciador fijo de 18px para mantener los iconos alineados a 0px)',
    ],
  },
  {
    version: '1.80.7',
    date: '02 Ene 2027 · 00:45',
    title: 'Unificar navegación jerárquica de Notas y Planificación y alinear iconos',
    features: [
      'Extiende useTableKeyboardNavigation.ts como motor único compartido entre Planificación y Notas (soporte de depth arbitrario, section/note, findParentNavIndex, isExpandableNavRow, hasVisibleChildAtNext, getRowsSnapshot y onActivate)',
      'elimina los dos listeners de teclado duplicados y conflictivos en NotionNotesSidebar.tsx (-115 líneas netas)',
      'añade metadatos de navegación a Fijadas, Privadas, Seguimiento, releases, proyectos, tareas y notas',
      'alinea todos los iconos en caja fija 16x16 (0px de desalineación entre Fijadas y Privadas)',
      'añade test unitario para los helpers de jerarquía',
    ],
  },
  {
    version: '1.80.6',
    date: '02 Ene 2027 · 00:28',
    title: 'Corregir OR con #tags, ancho del desplegable y contadores en Notas',
    features: [
      'Evita que los chips en modo Y bloqueen expresiones booleanas explícitas (#testTagX OR #testTagY) en Notas',
      'splitQueryHashtags ahora infiere queryTagMode=or y limpia operadores OR/AND colgantes en Planificación',
      'ajusta el desplegable # con ResizeObserver al ancho exacto del input (0px de desborde)',
      'unifica la franja de tags de Notas sobre selectedNotesTags, elimina el badge AND/OR duplicado y hace que el contador de coincidencias sume solo resultados visibles',
      'no cuenta chips visibles en el badge del botón de filtros',
    ],
  },
  {
    version: '1.80.5',
    date: '02 Ene 2027 · 00:17',
    title: 'Autocompletado #tag unificado y chips multietiqueta Y/O en buscadores',
    features: [
      'Añade autocompletado portaleado al escribir # en SearchFilterBar (compartido en Planificación y Notas) con badges de origen (Sistema/Estructurada/Inline), conteo de usos y navegación por teclado (↑↓, Enter/Tab, Esc)',
      'convierte la sugerencia elegida en chips exactos con conmutador Y (AND) / O (OR) cuando hay 2+ etiquetas',
      'añade splitQueryHashtags y matchesTagFilters en tagEngine.ts para coincidencia exacta de #tag en texto libre incluyendo etiquetas de sistema',
      'añade test unitario para splitQueryHashtags y filtrado multietiqueta',
    ],
  },
  {
    version: '1.80.4',
    date: '02 Ene 2027 · 00:02',
    title: 'Unificar sistema de etiquetas estructuradas e inline',
    features: [
      'Nuevo motor tagEngine.ts que unifica etiquetas de sistema, chips estructurados y #hashtags inline en notas y descripciones',
      'el filtro Etiqueta en GanttWorkspace y ProjectDetailView ahora detecta #hashtags inline',
      'Ajustes → Etiquetas muestra badges Sistema/Estructurada/Inline y permite renombrar o eliminar en lote tanto chips como ocurrencias inline en notas',
      'se añade test unitario/SSR para tagEngine y se hace resiliente el test de guía de hito al cambio de día',
    ],
  },
  {
    version: '1.80.3',
    date: '01 Ene 2027 · 23:32',
    title: 'Mostrar solo notas libres en la página Notas',
    features: [
      'Oculto la sección Seguimiento y filtro búsqueda y editor en FreeNotesPage para notas libres (!linkedEntity)',
      'quito Abrir en Notas de la nota principal en ProjectDetailView',
      'y mantengo la última nota libre activa al ir a Notas',
    ],
  },
  {
    version: '1.80.2',
    date: '01 Ene 2027 · 23:06',
    title: 'Desplegable Notas de subtareas en 1 columna por fecha de fin',
    features: [
      'Convierto Notas de subtareas en ProjectDetailView en un desplegable colapsable en una única columna, ordenado cronológicamente de forma ascendente por fecha de fin (endDate)',
    ],
  },
  {
    version: '1.80.1',
    date: '01 Ene 2027 · 23:04',
    title: 'Popup de notas al pasar el cursor sobre subtareas',
    features: [
      'Añado popup flotante con createPortal en ProjectDetailView al hacer hover sobre cualquier subtarea o hito mostrando su código, título, vista previa de notas vinculadas y fechas sin recortes',
    ],
  },
  {
    version: '1.80.0',
    date: '01 Ene 2027 · 22:45',
    title: 'Catálogo de desarrolladores y vista Detalle proyecto',
    features: [
      'Añado catálogo global de desarrolladores en Ajustes y asignación múltiple en proyectos (con creación rápida inline en Inspector y Detalle)',
      'sustituyo la tercera pestaña de Planificación por ProjectDetailView mostrando desarrolladores, subtareas interactivas y notas asociadas (principal, subtareas y notas libres por etiqueta)',
    ],
  },
  {
    version: '1.79.71',
    date: '01 Ene 2027 · 22:16',
    title: 'Habilitar navegación por teclado dentro de Seguimiento en Notas',
    features: [
      'Añado data-notes-nav-item y soporte de data-collapsed en las filas de Fijadas, Releases, Proyectos y Tareas dentro de NotionNotesSidebar, y fuerzo hierarchy en FreeNotesPage cuando freeNotesOnly está activo para que un estado previo list no oculte las secciones',
    ],
  },
  {
    version: '1.79.70',
    date: '01 Ene 2027 · 21:58',
    title: 'Mostrar siempre secciones y selector Jerarquía/Lista en Notas',
    features: [
      'Restauro notes-org-mode-toggle y los filtros de categoría en el panel izquierdo de Notas y cambio el modo por defecto a hierarchy para que Fijadas, Notas libres y Seguimiento aparezcan siempre visibles y navegables',
    ],
  },
  {
    version: '1.79.69',
    date: '01 Ene 2027 · 21:49',
    title: 'Navegación por teclado en panel izquierdo de Notas',
    features: [
      'Añado atajos equivalentes a Planificación (flechas/K/J, Home/End, Alt+↑/↓ entre secciones, ←/→/Espacio para colapsar o expandir, Shift+←/→ para todo y Enter) en NotionNotesSidebar cubriendo Fijadas, Seguimiento, Notas libres y todos los subelementos',
    ],
  },
  {
    version: '1.79.68',
    date: '01 Ene 2027 · 21:45',
    title: 'Reordenar notas por arrastre con indicador de destino',
    features: [
      'Añado sortOrder persistente en FreeNote, reorderFreeNotesList en notesEngine, reorderNote con Undo en useFreeNotes, y drag-and-drop con línea azul de destino (antes/después/dentro) tanto en renderTreeRow como en renderOccurrenceCard de NotionNotesSidebar',
    ],
  },
  {
    version: '1.79.67',
    date: '01 Ene 2027 · 21:33',
    title: 'Selector exclusivo Planificación/Notas/Calendario y atajos P/N/C',
    features: [
      'Unifico Planificación, Notas y Calendario en un selector segmentado exclusivo',
      'configuro atajos globales P, N y C (retirando C de Cambios)',
      'y mantengo el elemento seleccionado de Planificación al pasar a Notas evitando que FreeNotesPage sobrescriba activeNoteId al montar',
    ],
  },
  {
    version: '1.79.66',
    date: '01 Ene 2027 · 21:19',
    title: 'Generar códigos únicos TEMP-XXXXXX y sustituirlos por HDEV',
    features: [
      'Asigno códigos temporales únicos TEMP-XXXXXX a proyectos y tareas sin código definitivo (preservándolos en sanitizeProject/sanitizeGanttItem), sustituyo los badges P1/#P1/P1-T1 en Tabla, Gantt, Inspector y Notas, y los reemplazo automáticamente al renombrar con un código HDEV',
    ],
  },
  {
    version: '1.79.65',
    date: '01 Ene 2027 · 01:26',
    title: 'Incluir Notas en el ciclo del atajo T',
    features: [
      'El atajo T incluye ahora la vista Notas (Tabla → Dividida → Cronograma → Notas → Dividida → Tabla) cuando hay un elemento seleccionado, y mantiene el ciclo original si no hay selección',
    ],
  },
  {
    version: '1.79.64',
    date: '01 Ene 2027 · 01:23',
    title: 'Buscador persistente en Gantt y botonera en panel izquierdo',
    features: [
      'Mantengo la barra de búsqueda visible a todo ancho sobre el cronograma al colapsar el panel izquierdo en Gantt (sin salto vertical) y muevo la botonera compacta Tabla/Gantt/Notas junto a Planificación en todas las vistas',
    ],
  },
  {
    version: '1.79.63',
    date: '01 Ene 2027 · 01:15',
    title: 'Evitar recorte del panel Búsqueda avanzada y filtros',
    features: [
      'Renderizo el panel de búsqueda avanzada y filtros mediante createPortal en document.body con position fixed para que nunca se recorte por el overflow ni por la altura del panel lateral izquierdo',
    ],
  },
  {
    version: '1.79.62',
    date: '01 Ene 2027 · 01:08',
    title: 'Mantener buscador fuera de la barra superior al colapsar',
    features: [
      'Elimino el salto del buscador a cronograma-toolbar al colapsar el panel izquierdo en Gantt y añado el divisor vertical junto al selector de vista para igualar el comportamiento de Notas',
    ],
  },
  {
    version: '1.79.61',
    date: '01 Ene 2027 · 00:57',
    title: 'Corregir oclusión del menú Vista',
    features: [
      'Aíslo el stacking context de unified-scroll-container con z-0 para evitar que la barra de búsqueda lateral tape o recorte los menús Vista y Columnas en Tabla, Gantt y Notas',
    ],
  },
  {
    version: '1.79.60',
    date: '01 Ene 2027 · 00:51',
    title: 'Separar apertura por clic y hover del menú Vista',
    features: [
      'Separa toolsPopoverPinned y toolsPopoverHovered en GanttWorkspace con cierre por clic fuera y Escape para que el desplegable Vista se pueda fijar abierto por clic de forma independiente al hover y a los submenús internos',
    ],
  },
  {
    version: '1.79.59',
    date: '01 Ene 2027 · 00:45',
    title: 'Mantener barra de búsqueda en el panel izquierdo en Tabla, Gantt y Notas',
    features: [
      'Extiende showSearchInsideLeftPanel a Tabla, Gantt y Notas con altura fija h-[71px] y un espaciador equivalente sobre timeline-calendar-header para que ni el buscador ni ELEMENTO salten al cambiar de vista',
    ],
  },
  {
    version: '1.79.58',
    date: '01 Ene 2027 · 00:40',
    title: 'Agrupar herramientas de vista en panel desplegable al pasar el cursor',
    features: [
      'Reúne Columnas, Separadores, Plan/Compacto, S/M/L, Fines de semana, Ruta crítica, Contraer/Expandir, Hitos, Ajustar zoom, Hoy y Métricas detrás del botón compacto Vista con apertura por hover y clic en GanttWorkspace',
    ],
  },
  {
    version: '1.79.57',
    date: '01 Ene 2027 · 00:33',
    title: 'Igualar altura de cabecera derecha entre Notas y Planificación',
    features: [
      'Cambia h-11 (44px) a min-h-[42px] h-[42px] en FreeNotesPage para eliminar el salto vertical de 2px respecto a cronograma-toolbar',
    ],
  },
  {
    version: '1.79.56',
    date: '01 Ene 2027 · 00:22',
    title: 'Mover botón Nuevo Proyecto a la cabecera del panel izquierdo de Planificación',
    features: [
      'Traslada header-new-project-wizard-btn desde la barra superior global al extremo derecho de planificacion-toolbar-left en GanttWorkspace con el mismo tamaño y estilo que notes-create-btn',
    ],
  },
  {
    version: '1.79.55',
    date: '01 Ene 2027 · 00:15',
    title: 'Scaffolding único WORKSPACE_SHELL_TOKENS y divisor continuo 1px',
    features: [
      'Centraliza colores, bordes y controles compartidos de Notas y Planificación en workspaceShellTokens.ts',
      'Reemplaza la barra negra de 6px del separador por un divisor sutil continuo de 1px igual que en Notas',
      'Extiende el borde inferior de la cabecera derecha hasta el borde derecho',
    ],
  },
  {
    version: '1.79.54',
    date: '01 Ene 2027 · 00:08',
    title: 'Separador vertical continuo y bordes unificados entre Planificación y Notas',
    features: [
      'Extiende el separador vertical sutil (#E2E2DC) a través de la barra superior de Planificación alineado con splitWidth',
      'Elimina la línea horizontal entre [◫] Planificación y el buscador lateral en vista Notas para unificar el aspecto con NotionNotesSidebar',
    ],
  },
  {
    version: '1.79.53',
    date: '01 Ene 2027 · 00:03',
    title: 'Paridad visual y funcional de búsqueda (#Seguimiento) en panel izquierdo',
    features: [
      'Incluye linked.tags en tableFilterEngine para que #Seguimiento encuentre los mismos elementos en Planificación que en Notas',
      'Corrige el badge [1] de SearchFilterBar (showParentsOnFilter por defecto es true)',
      'Añade placeholder, pill de atajo / y fila de conteo bajo la barra de búsqueda lateral en GanttWorkspace',
    ],
  },
  {
    version: '1.79.52',
    date: '31 Dic 2026 · 23:56',
    title: 'Unificar borde y ancho de la barra de búsqueda lateral',
    features: [
      'Iguala el aspecto de BooleanSearchInput y SearchFilterBar en modo sidebar: usa borde suave índigo cuando hay filtros activos en lugar de borde negro intenso y ocupa todo el ancho del panel lateral',
    ],
  },
  {
    version: '1.79.51',
    date: '31 Dic 2026 · 23:53',
    title: 'Evitar solapar la barra de formato con el menú de bloque en Notas',
    features: [
      'Oculta el menú flotante de formato (bubbleCoords) mientras el menú contextual del tirador de bloque (actionMenuUnit) está abierto en NotionLiteEditor',
    ],
  },
  {
    version: '1.79.50',
    date: '31 Dic 2026 · 23:50',
    title: 'Opciones de colores más fuertes en texto y fondo de Notas',
    features: [
      'Añade 10 colores intensos/de alto contraste a NOTION_TEXT_COLORS y 10 fondos vivos a NOTION_BG_COLORS en NotionPopupMenus manteniendo la paleta clásica y el grid de 5 columnas',
    ],
  },
  {
    version: '1.79.49',
    date: '31 Dic 2026 · 23:46',
    title: 'Seleccionar bloque entero al clicar su tirador en Notas',
    features: [
      'Al hacer clic sin arrastrar sobre block-drag-handle en NotionLiteEditor selecciona todo el bloque (o su subárbol) con TextSelection manteniendo el menú de bloque',
      'Actualiza tooltip',
    ],
  },
  {
    version: '1.79.48',
    date: '31 Dic 2026 · 23:42',
    title: 'Igualar estilo de la barra de búsqueda con Notas',
    features: [
      'Pasa searchInputVariant=\'sidebar\' a SearchFilterBar cuando se muestra dentro del panel lateral izquierdo de Planificación (vista Notas) para igualar exactamente su estilo con la página de Notas',
    ],
  },
  {
    version: '1.79.47',
    date: '31 Dic 2026 · 23:38',
    title: 'Alinear posición exacta del botón de panel izquierdo',
    features: [
      'Iguala la altura (44px) y el padding lateral (px-2.5) de cronograma-toolbar con NotionNotesSidebar para que el botón de ocultar/mostrar panel izquierdo no se mueva ni un píxel al cambiar entre Notas y Gantt',
    ],
  },
  {
    version: '1.79.46',
    date: '31 Dic 2026 · 23:36',
    title: 'Barra de búsqueda en panel izquierdo y botón lateral unificado',
    features: [
      'Mueve SearchFilterBar dentro del panel izquierdo (wbs-sidebar-search-bar) encima de ELEMENTO en la vista Notas de GanttWorkspace manteniendo la alineación en Gantt',
      'Unifica visualmente el botón de ocultar/mostrar panel izquierdo con el de la página de Notas',
    ],
  },
  {
    version: '1.79.45',
    date: '31 Dic 2026 · 23:30',
    title: 'Pestaña Etiquetas en Ajustes con usos, renombrar y eliminar',
    features: [
      'Añade la categoría Etiquetas en SettingsModal con listado completo de etiquetas por defecto y personalizadas, elementos asignados (incluidos ocultos), búsqueda, renombrar y eliminar en todo el plan',
    ],
  },
  {
    version: '1.79.44',
    date: '31 Dic 2026 · 23:19',
    title: 'Evitar sugerir etiquetas ya asignadas en el panel derecho',
    features: [
      'Añade excludedTags en TagInput para impedir sugerir o duplicar las etiquetas por defecto (#release, #proyecto, #tarea) y ya asignadas',
      'Incluye releases al calcular allTags en RightSidePanel',
    ],
  },
  {
    version: '1.79.43',
    date: '31 Dic 2026 · 23:17',
    title: 'Etiquetas editables en Inspector de Releases',
    features: [
      'Conecta TagInput y onUpdateRelease en RightSidePanel para añadir y quitar etiquetas personalizadas en releases junto al chip por defecto #release',
    ],
  },
  {
    version: '1.79.42',
    date: '31 Dic 2026 · 23:14',
    title: 'Etiquetas por defecto release, proyecto y tarea',
    features: [
      'Asigna de forma efectiva los tags por defecto release (releases), proyecto (proyectos) y tarea (tareas) en ganttEngine, tableFilterEngine y GanttWorkspace',
      'Incluye releases vacías al filtrar por etiqueta release',
      'Añade test unitario',
    ],
  },
  {
    version: '1.79.41',
    date: '31 Dic 2026 · 23:08',
    title: 'Mostrar todas las releases al filtrar por Tipo: Release',
    features: [
      'Incluye las releases vacías del catálogo en tableFilterEngine y GanttWorkspace cuando el filtro de tipo es RELEASE',
      'Añade test unitario',
    ],
  },
  {
    version: '1.79.40',
    date: '31 Dic 2026 · 22:52',
    title: 'Explicación detallada en modal de fusión de proyectos',
    features: [
      'Detalla en MergeProjectModal qué sucede con tareas/hitos, seguimiento/descripción, etiquetas/URL, eliminación del origen, historial y deshacer (⌘Z)',
    ],
  },
  {
    version: '1.79.39',
    date: '31 Dic 2026 · 22:50',
    title: 'Modal obligatorio y registro de fusión en historial',
    features: [
      'Muestra siempre el modal de confirmación antes de fusionar proyectos incluso sin conflictos',
      'Registra mergedFromProjects y detalla los proyectos fusionados en el historial y panel de cambios',
    ],
  },
  {
    version: '1.79.38',
    date: '31 Dic 2026 · 22:43',
    title: 'Tooltips con atajos de teclado en botones',
    features: [
      'Añade atajos faltantes en tooltips de navegación (⌥←/⌥→), vistas Tabla/Gantt (T), panel derecho (I o ]) y pestañas Detalles/Cambios (D/C)',
    ],
  },
  {
    version: '1.79.37',
    date: '31 Dic 2026 · 22:38',
    title: 'Persistencia de árbol en Notas y reordenar pestañas',
    features: [
      'Persiste el estado colapsado/expandido del árbol de Notas por pestaña al volver a ella',
      'Añade reordenamiento de pestañas por arrastrar y soltar y menú contextual',
      'Incluye tests unitarios/SSR para ambos comportamientos',
    ],
  },
  {
    version: '1.79.36',
    date: '31 Dic 2026 · 22:01',
    title: 'Estado independiente por pestaña en Notas y botones Notas/Calendario a la izquierda',
    features: [
      'Conservación por pestaña de búsqueda/etiquetas (#seguimiento), filtros estructurados y nota activa al cambiar de pestaña',
      'Sincronización de notesViewState al duplicar/crear/cerrar pestañas e indicador de filtro activo en Notas',
      'Botones Notas y Calendario reubicados junto a los botones de navegación Atrás/Adelante en la barra superior',
    ],
  },
  {
    version: '1.79.35',
    date: '27 Dic 2026 · 15:03',
    title: 'Arrastre parcial multinivel en listas (estilo Notion), cierre del popup al arrastrar y numeración jerárquica 1/a/i',
    features: [
      'Soportar selección parcial que comienza dentro de una sublista y termina en un hermano superior moviendo solo los elementos seleccionados sin arrastrar al padre no seleccionado',
      'ocultar el menú flotante de selección al iniciar el arrastre',
      'aplicar numeración jerárquica 1. -> a. -> i. en listas numeradas anidadas',
    ],
  },
  {
    version: '1.79.34',
    date: '27 Dic 2026 · 13:58',
    title: 'Arrastre estilo Notion con ghost preview, línea de destino con anidado y resaltado al soltar',
    features: [
      'Añadir vista previa fantasma semitransparente siguiendo el cursor durante el arrastre de bloques y selecciones multi-bloque',
      'añadir detección horizontal de nivel raíz vs anidado en la línea azul de destino ajustando la sangría relativa al soltar',
      'mostrar resaltado azul suave sobre el bloque recién movido',
    ],
  },
  {
    version: '1.79.33',
    date: '27 Dic 2026 · 13:44',
    title: 'Arrastre completo de selecciones multi-bloque mixtas (listas + hermanos)',
    features: [
      'Permitir arrastrar desde el tirador izquierdo cualquier selección multi-bloque completa incluso al mezclar listas con hijos y elementos hermanos de distinto nivel, manteniendo la selección tras soltar',
    ],
  },
  {
    version: '1.79.32',
    date: '26 Dic 2026 · 19:53',
    title: 'Movimiento completo de bloques multi-selección y jerarquías, y estabilidad en listas anidadas',
    features: [
      'Corregir Subir/Bajar/Duplicar/Eliminar y arrastre para actuar sobre el bloque o selección multi-bloque completa respetando subárboles indentados sin partir padres e hijos',
      'añadir safeNodeAt para evitar RangeError al editar/reemplazar contenido',
      'bloquear beforeinput insertParagraph duplicado tras Enter en listas anidadas para mantener los sub-elementos correctamente anidados y colapsables',
    ],
  },
  {
    version: '1.79.31',
    date: '26 Dic 2026 · 14:27',
    title: 'Actualizar página de Ayuda con todos los atajos de Notas',
    features: [
      'Añadir bloque de atajos de Notas, desplegables, tags y portapapeles en la sección 9 de HelpPage.tsx (⌘⌥←/→, ⌘Enter, ⌘⇧., ⌘⇧←/→, ⌘C/⌘⇧V, Tab en #tag y barra lateral)',
    ],
  },
  {
    version: '1.79.30',
    date: '26 Dic 2026 · 14:22',
    title: 'Atajos de teclado para desplegables en el editor de Notas',
    features: [
      'Añadir ⌘Enter y soporte de bloques details en ⌘⌥←/→ y ⌘⇧.',
      'corregir transacción TipTap en toggleCurrentIndentCollapse',
      'actualizar tooltips con atajos',
    ],
  },
  {
    version: '1.79.29',
    date: '26 Dic 2026 · 14:10',
    title: 'Ir a Planificación en menú contextual de Notas e historial de navegación Atrás/Adelante',
    features: [
      'Añadir opción Ir a Planificación al menú de clic derecho en Seguimiento y resultados de búsqueda de Notas',
      'añadir historial de navegación en sesión con botones Atrás/Adelante y atajos ⌘[/⌘] y Alt+←/→ en la barra superior',
    ],
  },
  {
    version: '1.79.28',
    date: '26 Dic 2026 · 13:56',
    title: 'Tags priorizados multiselección en búsqueda, autocompletado #tag, sección Seguimiento y colapso con atajos',
    features: [
      'Asignar tag Seguimiento a notas de planificación y renombrar sección a Seguimiento',
      'mostrar los 6 tags más usados siempre visibles con selección múltiple en búsqueda, +N más y autocompletado al escribir #',
      'eliminar botón de plantillas',
      'permitir colapsar/expandir secciones con clic y atajos ←/→ y Shift+←/→ durante búsquedas',
      'generalizar docs/DEVELOPMENT_LEARNINGS.md',
    ],
  },
  {
    version: '1.79.27',
    date: '26 Dic 2026 · 13:36',
    title: 'Sustituir Carpetas por sistema unificado de Tags en Notas',
    features: [
      'Eliminar selector de carpeta en editor y botón Carpetas en barra lateral',
      'reemplazar por desplegable Tags con creación, renombrado, borrado, persistencia local, autocompletado en + tag y filtrado por #tags manuales e inline',
    ],
  },
  {
    version: '1.79.26',
    date: '26 Dic 2026 · 13:22',
    title: 'Sección Notas libres desplegable en la barra lateral de Notas',
    features: [
      'Convertir Notas libres en sección desplegable con flecha giratoria, contador y tooltip consistente con Fijadas y Planificación',
    ],
  },
  {
    version: '1.79.25',
    date: '26 Dic 2026 · 13:15',
    title: 'Eliminar botón Inicio y dejar Carpetas independiente en Notas',
    features: [
      'Quitar el botón Inicio y el contenedor segmentado de la barra lateral de Notas, dejando Carpetas como botón desplegable independiente con flecha giratoria y chip de carpeta activa',
    ],
  },
  {
    version: '1.79.24',
    date: '26 Dic 2026 · 13:11',
    title: 'Copiar enriquecido por defecto, ⌘⇧V sin formato, chincheta en Notas y quitar pestaña Fijadas',
    features: [
      'Copiar con formato enriquecido por defecto en ⌘C/Ctrl+C y pegar texto plano sin formato en ⌘⇧V/Ctrl+Shift+V',
      'eliminar botón Copiar formato y pestaña Fijadas (dejando Inicio | Carpetas fijo)',
      'mostrar icono de chincheta en notas fijadas dentro de Notas libres',
    ],
  },
  {
    version: '1.79.23',
    date: '26 Dic 2026 · 12:59',
    title: 'Selector fijo Inicio/Fijadas/Carpetas, atajos ⌘⇧←/→ en Notas y guía de learnings',
    features: [
      'Convertir Inicio/Fijadas/Carpetas en selector segmentado de ancho fijo sin cambios de tamaño',
      'añadir atajos ⌘⇧←/→ y ⌘⌥←/→ en el editor de Notas sincronizados con el icono Colapsar',
      'crear docs/DEVELOPMENT_LEARNINGS.md',
    ],
  },
  {
    version: '1.79.22',
    date: '26 Dic 2026 · 12:54',
    title: 'Gestión de carpetas en Notas y corrección del botón Colapsar',
    features: [
      'Añadir creación, edición y borrado de carpetas personalizadas en Notas con persistencia local',
      'corregir transacción TipTap en setAllIndentCollapsed para que el botón Colapsar/Expandir cambie su icono y tooltip sin errores y soporte bloques details',
    ],
  },
  {
    version: '1.79.21',
    date: '26 Dic 2026 · 12:47',
    title: 'Eliminar botón duplicado Modo foco en Notas',
    features: [
      'Quitar botón redundante Modo foco de la barra superior de FreeNotesPage y añadir tooltip explicativo al selector de carpeta de la nota',
    ],
  },
  {
    version: '1.79.20',
    date: '26 Dic 2026 · 12:43',
    title: 'Fijar botón PanelLeft en Tabla y guardar scroll/estado UI por pestaña',
    features: [
      'Evitar que PanelLeft cambie de Tabla a Gantt y permitir ocultar panel izquierdo en Notas',
      'guardar y restaurar scroll vertical (tableRootRef/splitPaneRef) y estado completo de FreeNotesPage por cada pestaña del workspace',
    ],
  },
  {
    version: '1.79.19',
    date: '26 Dic 2026 · 12:40',
    title: 'Sincronizar vista Notas/Planificación por pestaña desde el header',
    features: [
      'Persistir pageView independiente por pestaña al pulsar el botón Notas del header, al volver de Calendario y al restaurar la pestaña activa',
    ],
  },
  {
    version: '1.79.18',
    date: '26 Dic 2026 · 01:59',
    title: 'Ancho máximo por defecto en Notas y eliminar selector Borde máx.',
    features: [
      'Eliminar botón y popover de selector de ancho (Borde máx.) y asas de redimensionado lateral en FreeNotesPage',
      'usar ancho completo 100% por defecto',
    ],
  },
  {
    version: '1.79.17',
    date: '26 Dic 2026 · 01:52',
    title: 'Sección Planificación colapsable y desplegable Fijadas en Notas',
    features: [
      'Sustituir botón Planif. por sección Planificación colapsada por defecto',
      'mantener Fijadas, cabecera y buscador fijos sin saltos',
      'añadir flecha desplegable y tooltip a Fijadas y Planificación',
    ],
  },
  {
    version: '1.79.16',
    date: '26 Dic 2026 · 01:45',
    title: 'Eliminar botón MD de la cabecera de LinkedEntityNotePane',
    features: [
      'Dejar la cabecera del panel derecho de notas en el Workspace Unificado únicamente con el breadcrumb jerárquico, eliminando también el botón de copiar Markdown',
    ],
  },
  {
    version: '1.79.15',
    date: '26 Dic 2026 · 01:44',
    title: 'Eliminar botones redundantes Tabla y Gantt de la cabecera de LinkedEntityNotePane',
    features: [
      'Quitar los botones duplicados Tabla y Gantt del panel derecho de notas en el Workspace Unificado (ya presentes en la toolbar principal), dejando solo la acción de copiar Markdown',
    ],
  },
  {
    version: '1.79.14',
    date: '26 Dic 2026 · 01:31',
    title: 'Añadir botón Planif. en Notas para mostrar u ocultar notas de elementos de planificación',
    features: [
      'Añadir toggle compacto Planif. en la cabecera de NotionNotesSidebar cuando la página Notas está en modo freeNotesOnly para incluir u ocultar las notas vinculadas a Releases, Proyectos y Tareas junto a las Notas libres',
    ],
  },
  {
    version: '1.79.13',
    date: '26 Dic 2026 · 01:24',
    title: 'Escalar y centrar verticalmente barras y etiquetas del Gantt (S/M/L) y ocultar botones no pertinentes en Notas',
    features: [
      'Escalar proporcionalmente barras, etiquetas y puntas de Release, Proyecto y Tarea con S/M/L centrándolas verticalmente en cada fila del diagrama',
      'ocultar selector de columnas y métricas en vista Notas',
    ],
  },
  {
    version: '1.79.12',
    date: '26 Dic 2026 · 01:19',
    title: 'Eliminar doble marco azul cuadrado en filas de Release seleccionadas',
    features: [
      'Quitar el boxShadow cuadrado duplicado del contenedor externo y celda sticky en filas de Release seleccionadas para que el redondeo superior y el borde inferior recto queden limpios',
    ],
  },
  {
    version: '1.79.11',
    date: '26 Dic 2026 · 01:18',
    title: 'Hacer visible el redondeo izquierdo de Release con fondo transparente en el contenedor externo',
    features: [
      'Quitar el fondo sólido del wrapper externo de la fila de Release para que el rounded-tl-[6px]/rounded-l-[6px] de la celda sticky de Elemento se vea claramente y permanezca fijo al hacer scroll horizontal',
    ],
  },
  {
    version: '1.79.10',
    date: '26 Dic 2026 · 01:15',
    title: 'Unificar borde redondeado de barras de Release en Tabla, Gantt y Notas sin desplazamiento',
    features: [
      'Aplicar rounded-l-[6px]/rounded-tl-[6px] directamente en la celda sticky de Elemento para que las barras de Release se vean idénticas en Tabla, Gantt y Notas sin moverse al hacer scroll horizontal',
    ],
  },
  {
    version: '1.79.9',
    date: '26 Dic 2026 · 01:13',
    title: 'Quitar borde inferior redondeado en Releases expandidas',
    features: [
      'Aplicar rounded-t-[6px] rounded-b-none y pb-0 cuando una Release está expandida para que conecte limpiamente con sus proyectos, manteniendo rounded-[6px] cuando está colapsada',
    ],
  },
  {
    version: '1.79.8',
    date: '26 Dic 2026 · 01:11',
    title: 'Quitar esquina redondeada móvil en el borde izquierdo de Release en vista Tabla',
    features: [
      'Usar rounded-none en las filas de Release en vista Tabla (manteniendo rounded-[6px] en Gantt y Notas) para que el borde izquierdo no cambie al iniciar el scroll horizontal',
    ],
  },
  {
    version: '1.79.7',
    date: '26 Dic 2026 · 01:07',
    title: 'Alinear barras de Release y resetear scrollLeft al cambiar entre Tabla, Gantt y Notas',
    features: [
      'Unificar geometría flush (px-0 border-y) de las filas de Release en Tabla, Gantt y Notas para evitar cualquier desplazamiento al cambiar de vista',
      'resetear tableRootRef.scrollLeft al cambiar viewFormat para que Elemento quede siempre visible',
    ],
  },
  {
    version: '1.79.6',
    date: '26 Dic 2026 · 01:05',
    title: 'Alinear a x=0 la fila de Release en vista Tabla para eliminar el desplazamiento de 5px',
    features: [
      'Quitar padding horizontal (px-1) y borde izquierdo en las filas de Release cuando viewFormat es table para que sticky left-0 coincida exactamente con Proyectos y Tareas sin moverse al iniciar el scroll',
    ],
  },
  {
    version: '1.79.5',
    date: '26 Dic 2026 · 01:03',
    title: 'Permitir redimensionar libremente la columna Elemento en vista Tabla',
    features: [
      'Usar unifiedColWidths.name (340px por defecto, redimensionable 180-680px) en vista Tabla sin forzar fullNameColumnWidth',
      'inicializar el drag desde nameColumnWidth y recortar títulos largos sin pisar las columnas vecinas',
    ],
  },
  {
    version: '1.79.4',
    date: '26 Dic 2026 · 01:00',
    title: 'Corregir scroll horizontal y sticky de filas Release en vista Tabla',
    features: [
      'Cambiar overflow-hidden por overflow-clip en las filas de Release para que la columna Elemento permanezca fija (sticky left-0) igual que Proyectos y Tareas al hacer scroll horizontal',
      'unificar scroll X/Y en tableRootRef en modo Tabla para mantener la barra horizontal siempre visible en pantalla',
    ],
  },
  {
    version: '1.79.3',
    date: '26 Dic 2026 · 00:50',
    title: 'Limpieza UI: Notas libres puras, botón Panel izquierdo y ancho responsive en Notas',
    features: [
      'Ocultar la franja heredada Jerarquía|Lista|Planif.|Calend. en la página de Notas libres del header (freeNotesOnly)',
      'sustituir el botón duplicado de tabla por un icono compacto PanelLeft en la toolbar de GanttWorkspace',
      'limitar el ancho máximo del panel izquierdo (max-w-[58%]) en modo Notas para garantizar visibilidad del editor en pantallas estrechas',
    ],
  },
  {
    version: '1.79.2',
    date: '26 Dic 2026 · 00:40',
    title: 'Ocultar barra Cronograma y mostrar Fijadas/Carpetas cuando solo está Notas activo',
    features: [
      'Restringir showEmbeddedTimeline y canToggleTimelinePane a cuando la categoría Planif. está activa en FreeNotesPage para evitar que aparezca la barra Cronograma y se oculten Inicio/Fijadas/Carpetas en vista solo Notas',
    ],
  },
  {
    version: '1.79.1',
    date: '26 Dic 2026 · 00:30',
    title: 'Pestañas del workspace independientes entre Planificación y Notas',
    features: [
      'Cada pestaña (General, Vista 2...) guarda su propia vista (pageView gantt/notes, viewFormat Tabla/Gantt/Notas y búsqueda independiente)',
      'icono de Notas en WorkspaceTabsBar',
      'sincronización automática al cambiar de pestaña con clic o Alt+1..9',
    ],
  },
  {
    version: '1.79.0',
    date: '26 Dic 2026 · 00:23',
    title: 'Workspace Unificado Master-Detail (Tabla | Gantt | Notas)',
    features: [
      'Nuevo modo Notas dentro de GanttWorkspace compartiendo el mismo panel izquierdo WBS y buscador',
      'nuevo componente LinkedEntityNotePane con breadcrumb, editor NotionLiteEditor, notas de subelementos y saltos rápidos a Tabla/Gantt',
      'iconos rápidos de nota en filas y búsqueda en contenido de notas vinculadas',
      'página Notas del header enfocada en Notas libres (Opción 1 separada)',
    ],
  },
  {
    version: '1.78.9',
    date: '25 Dic 2026 · 22:50',
    title: 'Unificación compacta entre vistas de Planificación y Notas',
    features: [
      'Componentes compartidos de badges inline (Nivel, ítems, release, alerta y equipo) en TableRowPrimitives',
      'IDs unificados P-T y cabecera compacta ELEMENTO en el árbol de Notas cuando Planif. está activo',
      'Fijadas y Carpetas visibles solo cuando Planif. no está seleccionado',
    ],
  },
  {
    version: '1.78.8',
    date: '25 Dic 2026 · 21:24',
    title: 'Reubicación de Plan/Compacto y S/M/L en barra superior unificada de Notas',
    features: [
      'Mueve los controles Plan/Compacto y S/M/L desde el panel izquierdo de NotionNotesSidebar a la franja superior derecha compartida en FreeNotesPage para evitar saltos de posición al activar o desactivar el filtro Notas',
    ],
  },
  {
    version: '1.78.7',
    date: '21 Dic 2026 · 19:55',
    title: 'Alineación visual de sidebar de Notas con Planificación',
    features: [
      'Colapsa Fijadas por defecto en modo unificado jerarquía',
      'alinea la barra de estado inferior con el formato de Planificación (Listo · contadores · Total) y oculta el botón redundante Volver al Cronograma cuando la franja superior unificada está activa',
    ],
  },
  {
    version: '1.78.6',
    date: '21 Dic 2026 · 19:49',
    title: 'Sincronización del separador de paneles entre Planificación y Notas',
    features: [
      'Comparte y persiste el ancho del separador (splitWidth <-> sidebarWidth) en App.tsx al cambiar entre Planificación y Página de Notas para mantener ambos paneles alineados en la misma posición',
    ],
  },
  {
    version: '1.78.5',
    date: '21 Dic 2026 · 19:48',
    title: 'Fix pérdida/retroceso de texto al teclear rápido en Notas (Edge Windows)',
    features: [
      'Evita que ecos retrasados de React/setContent sobrescriban pulsaciones rápidas en NotionLiteEditor (cola de HTML en vuelo + debounce de 120ms con flush en blur/unmount)',
      'debouncia la persistencia en useFreeNotes (200ms con flush en beforeunload/pagehide) y añade guarda por secuencia/timestamp en sincronización entre pestañas',
    ],
  },
  {
    version: '1.78.4',
    date: '21 Dic 2026 · 19:41',
    title: 'Unificación de barra de búsqueda y pop-up de filtros en Notas',
    features: [
      'Reutiliza SearchFilterBar directamente dentro de NotionNotesSidebar (mismo BooleanSearchInput, pop-up avanzado estilo Gmail de 450px y chips de filtros guardados) eliminando ~209 líneas netas duplicadas entre Planificación y Notas',
    ],
  },
  {
    version: '1.78.3',
    date: '21 Dic 2026 · 19:32',
    title: 'Estabilizar altura de párrafos vacíos en Notas (Edge Windows)',
    features: [
      'Añade min-height: 1.65em en los párrafos del Editor de nota para evitar saltos verticales del texto inferior al escribir el primer carácter en líneas vacías en Edge/Windows',
    ],
  },
  {
    version: '1.78.2',
    date: '21 Dic 2026 · 19:28',
    title: 'Menú contextual con clic derecho en Lista y Jerarquía (Planif., Notas y Calend.)',
    features: [
      'Habilita el menú contextual con clic derecho en todos los elementos de la Página de Notas tanto en vista Lista como en Jerarquía: elementos de Planificación (Release, Proyecto, Tarea, Hito), Notas libres y elementos de Calendario',
    ],
  },
  {
    version: '1.78.1',
    date: '21 Dic 2026 · 19:21',
    title: 'Barra superior fija y unificada en Página de Notas',
    features: [
      'Mantiene siempre fija en la misma posición superior la franja con Jerarquía|Lista, categorías (Todos/Planif./Notas/Calend.) y el selector Cronograma|Nota en todos los modos de la Página de Notas, eliminando los controles duplicados dentro del Sidebar de notas para que ningún botón salte al cambiar entre Planif. y Planif.+Notas',
    ],
  },
  {
    version: '1.78.0',
    date: '21 Dic 2026 · 18:49',
    title: 'Unificación del plegado en Notas a mecanismo único Outliner',
    features: [
      'Elimina el segundo mecanismo de plegado (<details> / @tiptap/extension-details) y el atajo >> manteniendo el menú / con Bloque desplegable (Outliner)',
      'migra automáticamente sin pérdida las notas guardadas con <details>',
      'añade arrastre/duplicado atómico de padre+subárbol indentado, plegado de tablas con indent y auto-expansión en Búsqueda Universal',
    ],
  },
  {
    version: '1.77.2',
    date: '21 Dic 2026 · 17:40',
    title: 'Conservar sangría al quitar viñetas en el Editor de nota',
    features: [
      'Conserva el nivel de sangría (outerListIndent + profundidad) al quitar viñetas, listas numeradas o checklists mediante el menú contextual, atajo Ctrl+., barra / o Backspace al inicio del elemento, manteniendo la conversión de ida y vuelta sin pérdida',
    ],
  },
  {
    version: '1.77.1',
    date: '21 Dic 2026 · 16:40',
    title: 'Corrección de sangría, viñetas y colapso de listas en Notas',
    features: [
      'Elimina sangrías y tabuladores heredados dentro de elementos de lista (incluyendo encabezados en viñetas, pegado desde OneNote/Office y notas ya guardadas)',
      'convierte esquemas de párrafos indentados en sublistas anidadas reales al activar viñetas',
      'sitúa siempre el chevron de colapso antes del bullet point sin solaparse con los tiradores +/⋮⋮ y responde al primer clic',
      'corrige el solapamiento entre + tag y Guardado en la barra superior de Notas',
    ],
  },
  {
    version: '1.77.0',
    date: '21 Dic 2026 · 13:57',
    title: 'Mejoras UX en Notas, editor, atajos de jerarquía y hora en Versiones',
    features: [
      'Garantiza títulos únicos automáticos (Sin título 1, 2, 3...) visibles en nota y sidebar',
      'añade modal de confirmación antes de eliminar notas y pila completa de Undo/Redo con Cmd/Ctrl+Z',
      'corrige Tab/Shift+Tab en padres con listas o colapsados, espaciado constante de viñetas con chevron antes del punto, placeholder sin solapamiento e iconos +/⋮⋮ siguiendo la sangría',
      'añade atajos de teclado en jerarquía mixta y hora (HH:MM) junto a la fecha en el panel de Versiones',
    ],
  },
  {
    version: '1.76.0',
    date: '18 Dic 2026',
    title: 'Unificación Opción A: GanttWorkspace y Panel derecho en Notas',
    features: [
      'Reutiliza el GanttWorkspace completo dentro de Notas (Jerarquía + Planif.) compartiendo el mismo panel izquierdo WBS, menú contextual, multiselección a la izquierda, zoom y scroll',
      'habilita el Panel lateral derecho (Inspector) en Notas y añade tests SSR y Playwright E2E',
    ],
  },
  {
    version: '1.75.0',
    date: '18 Dic 2026',
    title: 'Paridad del panel izquierdo de Planificación en Notas',
    features: [
      'Replica en la lista de la Página de Notas las funcionalidades del panel izquierdo de Planificación: edición inline, menú contextual completo (URL, bloqueo, visibilidad, color, enfoque, duplicar), multiselección con acciones en lote, botones rápidos de creación, separadores/multilínea y barra de estado',
    ],
  },
  {
    version: '1.74.1',
    date: '17 Dic 2026',
    title: 'Preservar posición de scroll y toggles entre Planificación y Notas',
    features: [
      'Mantiene automáticamente el scroll vertical y horizontal al cambiar entre Planificación (Cronograma) y la Página de Notas en ambos sentidos',
      'preserva todos los botones y toggles de visualización (S/M/L, Plan/Compacto, separadores, fines de semana, ruta crítica, hitos de release y zoom) entre vistas y recargas',
      'añade pruebas SSR y E2E en Playwright',
    ],
  },
  {
    version: '1.74.0',
    date: '17 Dic 2026',
    title: 'Glosario visual completo con capturas de los 41 elementos de UI',
    features: [
      'Añade docs/UI_GLOSSARY.md con capturas reales PNG de cada uno de los 41 elementos de la interfaz en docs/ui-glossary/images/ y el script reproducible scripts/capture-ui-glossary.mjs (npm run docs:glossary)',
    ],
  },
  {
    version: '1.73.0',
    date: '17 Dic 2026',
    title: 'Conmutador Todos en Notas y suite E2E Playwright',
    features: [
      'Convierte el botón Todos de la Página de Notas en un conmutador real con estado vacío limpio',
      'añade suite E2E smoke con Playwright (5 flujos críticos en Chromium via npm run test:e2e)',
    ],
  },
  {
    version: '1.72.6',
    date: '17 Dic 2026',
    title: 'Regla de verificación e invariantes UI y skill de testing SSR',
    features: [
      'Añade la skill .agents/skills/gantt-testing-and-ui-verification/SKILL.md para tests SSR/esbuild y verificación en navegador',
      'añade la regla .agents/rules/verification-and-ui-invariants.md con guardrails de verificación factual e invariantes de createdAt y tarjetas de diff en Commits',
    ],
  },
  {
    version: '1.72.5',
    date: '17 Dic 2026',
    title: 'Fecha de creación (createdAt) y tarjetas de diff en Commits más claras',
    features: [
      'Añade fecha de creación (createdAt) a proyectos y tareas al crear, duplicar o importar y la muestra en el Inspector (Detalles)',
      'mejora las tarjetas de cambios y comparación de commits mostrando tipo explícito (Tarea creada / Proyecto creado / Hito creado), sin flechas \'— →\' en elementos nuevos y sin truncar fechas completas',
    ],
  },
  {
    version: '1.72.4',
    date: '17 Dic 2026',
    title: 'Glosario oficial de elementos de UI',
    features: [
      'Añade a AGENTS.md el glosario oficial de elementos de UI y el esquema visual ASCII de la interfaz como referencia compartida',
    ],
  },
  {
    version: '1.72.3',
    date: '17 Dic 2026',
    title: 'Persistir el estado de los botones de Jerarquía en Notas al cambiar de vista',
    features: [
      'Guardados y restaurados enabledCategories (Todos/Planif./Notas/Calend.) y detailPaneMode (Cronograma/Nota) en FreeNotesViewStateSnapshot para que no se reinicien al navegar entre Planificación y Notas',
    ],
  },
  {
    version: '1.72.2',
    date: '17 Dic 2026',
    title: 'Ajustar scroll externo y ocultar filas vacías en Cronograma embebido en Notas',
    features: [
      'Expone externalVerticalScrollRef en GanttWorkspace para sincronizar scroll vertical',
      'oculta las filas empty-project cuando embeddedInNotes está activo',
    ],
  },
  {
    version: '1.72.1',
    date: '17 Dic 2026',
    title: 'Mostrar Cronograma Gantt automáticamente en Notas solo cuando Planif. es el único conmutador activo en Jerarquía',
    features: [
      'En FreeNotesPage, el panel derecho cambia automáticamente a Cronograma Gantt únicamente cuando en Jerarquía está activo solo el conmutador Planif.',
      'si Notas o Calend. también están activos, mantiene el editor de Nota por defecto',
    ],
  },
  {
    version: '1.72.0',
    date: '17 Dic 2026',
    title: 'Cronología Gantt reutilizada en el panel derecho de Notas (Jerarquía) con conmutador Cronograma | Nota',
    features: [
      'Añadido modo embeddedInNotes (viewFormat=\'gantt\', showTable=false) y filtros estructurados externos en GanttWorkspace sin duplicar código',
      'Conmutador Cronograma | Nota en FreeNotesPage que muestra por defecto la cronología Gantt al buscar resultados de Planificación en Jerarquía (manteniendo el editor para notas libres)',
      'Filtros avanzados (Tipo, Release, Plataforma, Equipo, Alerta) sincronizados desde App.tsx entre el panel izquierdo de Notas y el Gantt embebido',
    ],
  },
  {
    version: '1.71.2',
    date: '16 Dic 2026',
    title: 'Mostrar texto completo sin recortes en las diferencias de importación',
    features: [
      'Eliminado truncateText en importPreviewEngine.ts para que Título y Contenido muestren siempre el texto íntegro antes y después',
      'Sustituido truncate/break-all por whitespace-pre-wrap break-words en ImportPreviewModal.tsx para mostrar las diferencias completas sin recortes',
    ],
  },
  {
    version: '1.71.1',
    date: '16 Dic 2026',
    title: 'Conmutadores independientes de categorías en Notas (Jerarquía y Lista) y ampliación libre del panel lateral',
    features: [
      'Los botones Planif., Notas y Calend. ahora son conmutadores independientes visibles tanto en Jerarquía como en Lista (con soporte multi-categoría en executeUniversalSearch)',
      'Eliminado el límite fijo de 380px en NotionNotesSidebar para permitir ampliar libremente el panel de búsqueda de Notas',
    ],
  },
  {
    version: '1.71.0',
    date: '16 Dic 2026',
    title: 'Modal de previsualización de importación (Clean vs Fusión con visor de diferencias)',
    features: [
      'Nuevo motor importPreviewEngine.ts y modal ImportPreviewModal.tsx que permite elegir entre Importación limpia (reemplazar todo) o Fusionar con existentes',
      'Muestra conteo detallado de elementos a importar, nuevos y preexistentes (con/sin cambios) y lista las diferencias campo a campo para validación explícita antes de aplicar cambios',
    ],
  },
  {
    version: '1.70.5',
    date: '16 Dic 2026',
    title: 'Evitar colisión de linkedNoteId al duplicar tareas y auto-reparar notas compartidas',
    features: [
      'resolveLinkedNoteForEntity ahora ignora linkedNoteId pertenecientes a otra entidad para que migrateLegacySeguimientoToNotes separe automáticamente notas compartidas con su título correcto',
      'handleDuplicateItem limpia linkedNoteId: undefined al duplicar tareas',
    ],
  },
  {
    version: '1.70.4',
    date: '16 Dic 2026',
    title: 'Excluir metadatos del texto indexado en la búsqueda de Notas',
    features: [
      'buildUniversalSearchIndex en universalSearchEngine.ts ahora indexa solo código, título y cuerpo de las notas (sin concatenar metadatos ni subtítulos), evitando falsas coincidencias fuera del texto visible mientras los filtros avanzados gestionan los metadatos estructurados',
    ],
  },
  {
    version: '1.70.3',
    date: '16 Dic 2026',
    title: 'Mostrar exactamente dónde coincide el término cuando está en el nombre o descripción del elemento',
    features: [
      'SearchContextBanner ahora muestra y resalta el nombre completo del elemento del Gantt o la descripción donde se produjo la coincidencia cuando el cuerpo de la nota vinculada no contiene el término',
    ],
  },
  {
    version: '1.70.2',
    date: '16 Dic 2026',
    title: 'Auto-scroll garantizado a la primera ocurrencia al clicar en resultados de Notas',
    features: [
      'Ordenado setContent antes de setSearchHighlights en NotionLiteEditor con doble rAF y auto-expansión de bloques details cerrados',
      'Añadido searchScrollSeq en FreeNotesPage para re-centrar la primera ocurrencia incluso al volver a clicar el elemento ya seleccionado o navegar con F3',
    ],
  },
  {
    version: '1.70.1',
    date: '16 Dic 2026',
    title: 'Quitar previews de snippets en búsqueda universal de Notas y fijar altura uniforme',
    features: [
      'Eliminados los textos de vista previa (snippets) en las tarjetas de búsqueda universal y filas de árbol de NotionNotesSidebar',
      'Las tarjetas de resultados ahora mantienen exactamente la misma altura configurable (S/M/L: 36/50/62 px) y tamaño de badge que Planificación',
    ],
  },
  {
    version: '1.70.0',
    date: '16 Dic 2026',
    title: 'Unificación del árbol de Cronograma y filtros avanzados en el panel izquierdo de Notas',
    features: [
      'Fase 1: las filas de Release, Proyecto y Tarea en Notas (estilo Plan) ahora renderizan exactamente los mismos componentes ReleaseRowHeader, ProjectRowHeader y TaskRowHeader de TableRowPrimitives',
      'Fase 2: añadido botón y popover de filtros avanzados (Tipo, Release, Plataforma, Equipo y Alerta) con chips activos en la barra de búsqueda de Notas',
    ],
  },
  {
    version: '1.69.2',
    date: '16 Dic 2026',
    title: 'Sincronizar color de icono de tareas entre Planificación y Notas',
    features: [
      'Pasar dataTaskColor: itemEffectiveColor al EntityIdBadge de tareas en GanttWorkspace para evitar el fallback a índigo con clases hex',
      'Usar getItemEffectiveColor en notesPlanHierarchy (App) y universalSearchEngine para que Planificación, Cronograma y Notas muestren exactamente el mismo color efectivo por tarea',
    ],
  },
  {
    version: '1.69.1',
    date: '16 Dic 2026',
    title: 'UI de búsqueda booleana unificada entre Planificación y Notas',
    features: [
      'Componente compartido BooleanSearchInput y BooleanSyntaxBadges reutilizado en Planificación, Cronograma, Informes y Notas',
      'Mismo estilo visual, placeholder booleano y badges activos de sintaxis (frase exacta, AND/OR, NOT y avisos de sintaxis) manteniendo los filtros avanzados propios de Planificación',
    ],
  },
  {
    version: '1.69.0',
    date: '16 Dic 2026',
    title: 'Algoritmo de búsqueda booleana unificado entre Planificación/Cronograma y Notas',
    features: [
      'Exportado matchesBooleanSearchQuery desde universalSearchEngine y adoptado en tableFilterEngine (Releases, Proyectos y Tareas/Hitos) para compartir exactamente el mismo motor booleano sin acentos (AND, OR, NOT/-, frases exactas y paréntesis) en toda la app',
      'Incluido el contenido de notas vinculadas de Releases en la búsqueda de Planificación y actualizado el tooltip del buscador',
    ],
  },
  {
    version: '1.68.5',
    date: '16 Dic 2026',
    title: 'Permitir colapsar Releases y Proyectos en la vista Jerarquía de Notas durante búsquedas o filtros',
    features: [
      'Corregido el bloqueo de expansión forzada (!isFiltering) en NotionNotesSidebar usando un estado temporal filterCollapsedHierarchyKeys que se reinicia al cambiar de búsqueda y permite colapsar/expandir Releases y Proyectos libremente durante búsquedas o filtros sin alterar el estado sincronizado de Planificación',
    ],
  },
  {
    version: '1.68.4',
    date: '15 Dic 2026',
    title: 'Mostrar barra Plan/Compacto y S/M/L también en la vista Planificación (Tabla)',
    features: [
      'Movidos los controles de estilo (Plan / Compacto) y tamaño (S / M / L) fuera del bloque exclusivo de Cronograma para que aparezcan en la barra superior tanto en Planificación (Tabla) como en Cronograma (Gantt)',
    ],
  },
  {
    version: '1.68.3',
    date: '15 Dic 2026',
    title: 'Estilo tarjeta redondeada unificado en Planificación, Cronograma y Notas',
    features: [
      'Aplicado el estilo de tarjetas redondeadas (rounded-[6px] con separación sutil) para las cabeceras de Release tanto en Planificación/Cronograma como en Notas, manteniendo la altura exacta de fila ROW_HEIGHT para alinear barras y flechas SVG',
      'Ajustada la altura compacta S a 36px en ambas vistas',
    ],
  },
  {
    version: '1.68.2',
    date: '15 Dic 2026',
    title: 'Alineación píxel a píxel entre jerarquía de Notas y Planificación',
    features: [
      'Unificada la altura exacta S/M/L (38px/50px/62px) mediante la constante compartida HIERARCHY_ROW_HEIGHT_PX en Planificación, Cronograma y Notas',
      'Eliminados los bordes redondeados y huecos entre releases en el modo Plan de Notas para lograr filas rectangulares continuas idénticas a Planificación, con mismo padding, badges sin recorte y contador N proj',
    ],
  },
  {
    version: '1.68.1',
    date: '15 Dic 2026',
    title: 'Snippets de búsqueda limpios y tarjetas de ocurrencia unificadas con Planificación',
    features: [
      'Ajustada la prioridad de snippets en universalSearchEngine para mostrar metadatos solo cuando la coincidencia está en un metadato y omitir snippets duplicados con metadatos cuando la coincidencia ya está en el título',
      'Unificadas las tarjetas de ocurrencia en Notas (renderOccurrenceCard) con EntityIdBadge, colores reales del Gantt y títulos en hasta 2 líneas para no truncar coincidencias',
    ],
  },
  {
    version: '1.68.0',
    date: '15 Dic 2026',
    title: 'Plantillas rápidas de Notas configurables en Ajustes y menos espacio antes de Notas de subelementos',
    features: [
      'Añadida tarjeta Plantillas rápidas de Notas en Ajustes → General para activar/desactivarlas en notas vacías, crear, editar, eliminar y restaurar plantillas predeterminadas (persistidas en localStorage)',
      'Reducido el espacio vacío entre el editor y Notas de subelementos mediante altura compacta (min-h-[64px]) en notas vinculadas de Release/Proyecto y margen superior ajustado',
    ],
  },
  {
    version: '1.67.0',
    date: '15 Dic 2026',
    title: 'Estilo y tamaño (S/M/L) sincronizados en Planificación y visibilidad simétrica de Releases',
    features: [
      'Sincronizados el estilo visual (Plan / Compacto) y el tamaño de filas (S / M / L) entre Planificación, Cronograma y Notas mediante estado compartido en App',
      'Reemplazado ROW_HEIGHT fijo por altura dinámica (38px / 50px / 62px) con barras de Gantt adaptativas y selectores directos en la barra de Cronograma/Planificación',
      'Unificada la visibilidad de Releases en ambas vistas: solo se muestran releases no ocultas que tengan sub-elementos asignados o una nota vinculada con contenido no vacío',
    ],
  },
  {
    version: '1.66.0',
    date: '15 Dic 2026',
    title: 'Jerarquía de Notas unificada con Planificación, estilos/tamaños configurables y estado sincronizado',
    features: [
      'Reutilizadas las primitivas compartidas de TableRowPrimitives (EntityIdBadge, RowCollapseChevron, TreeBranchRail y colores reales del Gantt) en el árbol jerárquico de Notas sin duplicar diseño',
      'Añadidos selector de estilo visual (Planificación / Compacto) y tamaño configurable (S / M / L) persistidos en localStorage',
      'Sincronizado el estado de expansión y colapsado de Releases y Proyectos entre Planificación/Cronograma y la vista de Notas',
      'Añadidos drag & drop (mover/reordenar tareas y asignar proyectos a releases) y menú contextual con clic derecho en el árbol de Notas reutilizando los handlers de App',
    ],
  },
  {
    version: '1.65.2',
    date: '15 Dic 2026',
    title: 'Cerrar panel derecho al hacer segundo clic sobre la barra',
    features: [
      'Al hacer clic por segunda vez sobre una barra seleccionada (tarea, proyecto o release) se cierra automáticamente el panel derecho de detalles',
      'Sincronizada la deselección al cerrar el panel derecho con X para que volver a pulsar la misma barra lo reabra al instante',
    ],
  },
  {
    version: '1.65.1',
    date: '15 Dic 2026',
    title: 'Edición fluida de nombres y menú contextual para selección múltiple',
    features: [
      'Corregida la edición de nombres de tareas y proyectos (tabla WBS y panel lateral) usando borrador local para permitir espacios al final y vaciar el texto sin perder caracteres al escribir',
      'Añadido menú popup contextual dedicado para selección múltiple (clic derecho, botón ⋯ o botón Acciones en la barra inferior) con solo opciones aplicables a varios elementos (desplazar fechas, mostrar/ocultar, bloquear/desbloquear proyectos, color en lote, duplicar ítems y eliminar selección)',
    ],
  },
  {
    version: '1.65.0',
    date: '14 Dic 2026',
    title: 'Almacenamiento limpio, monitor UTF-8 1:1 y exportación JSON modular',
    features: [
      'Eliminadas redundancias de almacenamiento (escenarios legacy en IDB/LS, releases duplicados en state v2 y doble conteo de Notas Libres)',
      'Unificado el monitor de almacenamiento en bytes UTF-8 reales para cuadrar 1:1 con el archivo JSON exportado',
      'Añadido selector modular de exportación JSON (Plan, Releases, Notas, Commits/Baseline, Historial y Preferencias) con formato compacto/legible, presets, indicador de último backup y limpieza de commits',
      'Importación JSON simétrica que restaura todos los módulos seleccionados y sincroniza preferencias automáticamente',
    ],
  },
  {
    version: '1.64.3',
    date: '12 Dic 2026',
    title: 'Iconos vectoriales coloreados unificados en Planificación, Cronograma y Notas',
    features: [
      'Sustituido el punto de color en los badges de tareas de Planificación y Cronograma por el icono CheckSquare coloreado con el color de la tarea',
      'Añadidos Rocket en releases, FolderKanban en proyectos y Diamond coloreado en hitos, unificando la iconografía vectorial en Planificación, Cronograma y Notas',
    ],
  },
  {
    version: '1.64.2',
    date: '12 Dic 2026',
    title: 'Iconos y badges 100% unificados entre Jerarquía y Lista',
    features: [
      'Unificados los iconos, badges de tipo (REL, PROY, TAREA, HITO, NOTA, CAL) y orden visual [Icono][Tipo][Código][Título] en todas las filas del árbol Jerarquía (incluyendo padres de contexto y modo normal) para que sean idénticos a la vista Lista',
    ],
  },
  {
    version: '1.64.1',
    date: '12 Dic 2026',
    title: 'Formato unificado de tarjetas de ocurrencias en Jerarquía y Lista',
    features: [
      'Unificado el diseño de las tarjetas de resultados de búsqueda entre Jerarquía y Lista (borde índigo sobre título y snippet, badges de tipo y código alineados y sangrado jerárquico)',
      'Resaltado de todas las apariciones del término dentro de los snippets en ambos modos',
    ],
  },
  {
    version: '1.64.0',
    date: '12 Dic 2026',
    title: 'Búsqueda universal booleana directamente en modo Jerarquía',
    features: [
      'Habilitada la búsqueda booleana universal dentro del árbol Jerarquía sin saltar a Lista',
      'Nodos coincidentes muestran título resaltado, contador de ocurrencias y snippet compacto con ramas auto-expandidas',
      'Coincidencias de Calendario visibles al final del árbol en modo Jerarquía',
      'Alternar entre Jerarquía y Lista conserva la búsqueda escrita y Cmd/Ctrl+Shift+F respeta el modo activo',
    ],
  },
  {
    version: '1.63.0',
    date: '12 Dic 2026',
    title: 'Barra lateral de Notas unificada en 2 modos (Jerarquía y Lista)',
    features: [
      'Unificados los modos Manual y Plana en una única barra lateral persistente con solo 2 modos: Jerarquía (árbol) y Lista (plana tipo Notational Velocity)',
      'Eliminado el cambio entre dos sidebars y el botón redundante Árbol',
      'Buscador booleano universal siempre montado arriba sin pérdida de foco',
      'Retrocompatibilidad automática de preferencia manual hacia list',
    ],
  },
  {
    version: '1.62.0',
    date: '12 Dic 2026',
    title: 'Unificación de Búsqueda Universal y Notas con edición en vivo',
    features: [
      'Unificado el panel de detalle de Búsqueda Universal con el editor editable completo de Notas (NotionLiteEditor) eliminando la vista previa de solo lectura',
      'Resaltado en vivo de ocurrencias con ProseMirror Decorations sin mutar el HTML guardado y navegación F3/Cmd+G',
      'Entradas de Calendario abren la nota editable origen debajo de una tarjeta contextual',
      'Consolidado el acceso en un único botón Notas en la barra superior manteniendo Cmd/Ctrl+Shift+F global',
    ],
  },
  {
    version: '1.61.2',
    date: '12 Dic 2026',
    title: 'Fin automático en hito IOP para tickets SCR (configurable por tipo)',
    features: [
      'Asignación automática de fecha de fin en el hito IOP de la Release asociada al crear o clasificar elementos de tipo SCR (incluidos HDEV-)',
      'Selector configurable de hito de fin automático por Tipo Ticket en Ajustes → General (p. ej. IOP, QG5, QG8 o Sin hito)',
    ],
  },
  {
    version: '1.61.1',
    date: '12 Dic 2026',
    title: 'Auto-detección de plataforma desde [iOS] y [And] en nombre de tickets',
    features: [
      'Asignación automática de plataforma por defecto al crear, importar o renombrar proyectos/tareas según [iOS] (iOS), [And]/[Android] (Android) o ambos (iOS/Android)',
      'Conserva siempre los cambios manuales posteriores de plataforma si no cambian las etiquetas en el nombre',
    ],
  },
  {
    version: '1.61.0',
    date: '12 Dic 2026',
    title: 'Fusión Notas+Seguimiento, auto-creación de notas y Tipo Ticket configurable',
    features: [
      'Fusionadas las columnas Notas/Descripción y Seguimiento en una sola columna Seguimiento/Notas sin pérdida de datos (migrando description y notes a la nota vinculada)',
      'Generación automática de una página de nota vinculada para cada Release, Proyecto y Tarea/Hito aunque esté vacía',
      'Nueva columna Tipo Ticket (DIGI, SCR con HDEV por defecto, SSM) con cambio manual en tabla y reglas de prefijos configurables en Ajustes → General',
    ],
  },
  {
    version: '1.60.0',
    date: '12 Dic 2026',
    title: 'Búsqueda Universal estilo Notational Velocity (Cmd/Ctrl+Shift+F)',
    features: [
      'Nuevo motor de búsqueda universal booleana (comillas exactas, AND, OR, NOT/-excluir y paréntesis) sobre Planificación, Notas y Calendario sin duplicar notas vinculadas',
      'Interfaz de 2 paneles integrada en Notas Libres con píldoras de origen, extracto de primera ocurrencia, resaltado AST seguro y navegación de ocurrencias (F3 / Cmd+G)',
      'Atajo global Cmd/Ctrl+Shift+F, botón Buscar en cabecera, Editar nota aquí in-place, creación de nota sin resultados y retorno con Esc a la vista anterior',
    ],
  },
  {
    version: '1.59.2',
    date: '11 Dic 2026',
    title: 'Soporte multilínea en filas de Release en vista Tabla',
    features: [
      'Pasado isFixedRowHeight dinámico a renderUnifiedReleaseCell en GanttWorkspace para que la columna Seguimiento de Releases respete el modo Multilínea igual que Proyectos y Tareas',
    ],
  },
  {
    version: '1.59.1',
    date: '11 Dic 2026',
    title: 'Blindaje de persistencia de Notas con espejo síncrono y timeouts en IndexedDB',
    features: [
      'Añadido timeout de seguridad (2.5s) en openIdbDatabase, idbGet e idbSet para evitar que un IndexedDB bloqueado o colgado impida guardar',
      'Añadido espejo síncrono en localStorage (<1.5 MB) reconciliado por timestamp con IndexedDB para que ninguna recarga inmediata o fallo de IndexedDB pierda notas',
      'Evitado remontaje del editor de Seguimiento al escribir el primer carácter',
    ],
  },
  {
    version: '1.59.0',
    date: '11 Dic 2026',
    title: 'Notas de subelementos visibles en página de nota y panel lateral de Seguimiento',
    features: [
      'Nueva sección desplegable Notas de subelementos en FreeNotesPage para Releases (proyectos y tareas) y Proyectos (tareas/hitos) con acceso directo a cada subnota',
      'Misma vista en vivo de notas de subelementos integrada en el panel lateral derecho de Seguimiento y Detalles sin duplicación de datos',
    ],
  },
  {
    version: '1.58.2',
    date: '11 Dic 2026',
    title: 'Corrección de persistencia de Notas en IndexedDB al recargar',
    features: [
      'Filtrado el self-echo de BroadcastChannel con IDB_TAB_SENDER_ID en indexedDbStorage para que la misma pestaña no sobrescriba sus propias ediciones',
      'Reemplazado skipNextPersistRef por lastHydratedNotesRef por igualdad de referencia en useFreeNotes para que ninguna edición del usuario pueda omitirse al guardar en IndexedDB',
      'Reseteo de cachedDbPromise en onblocked de IndexedDB',
    ],
  },
  {
    version: '1.58.1',
    date: '11 Dic 2026',
    title: 'Corrección crítica: visibilidad de notas tras sincronización y Abrir en Notas',
    features: [
      'Corregido bulkUpsertNotes para actualizar notas existentes sin provocar bucle infinito al sincronizar títulos',
      'Añadido flag isHydrated en useFreeNotes para evitar que los efectos de migración/sincronización se ejecuten antes de cargar IndexedDB',
      'Corregido filtro selectedFolder (\'all\' en lugar de \'Todas\') al abrir una nota desde Seguimiento',
    ],
  },
  {
    version: '1.58.0',
    date: '11 Dic 2026',
    title: 'Sincronización bidireccional de nombres y vista jerárquica en Notas',
    features: [
      'Sincronización automática bidireccional entre el nombre de Release, Proyecto o Tarea y el título de su nota vinculada (con actualización de código/ticket)',
      'Nuevo selector Jerarquía (Release → Proyecto → Tarea) vs Manual en la barra lateral de Notas Libres, conservando siempre la posición manual elegida por el usuario',
    ],
  },
  {
    version: '1.57.1',
    date: '10 Dic 2026',
    title: 'Corrección del botón Abrir en Notas desde Seguimiento',
    features: [
      'Eliminado closure obsoleto de navigateToView dentro de linkedNoteBridge (usando navigateToViewRef.current) que impedía volver a Notas tras navegar al Cronograma',
      'Sincronizado pageViewStateRef.current.notes.activeNoteId al abrir una nota vinculada para que FreeNotesPage siempre abra la nota seleccionada y no la anterior',
    ],
  },
  {
    version: '1.57.0',
    date: '10 Dic 2026',
    title: 'Limpieza de barras en Notas, coloreado de celdas en tablas y título enlazado',
    features: [
      'Eliminada la barra superior fija de edición duplicada (manteniendo menú flotante al seleccionar, /, @ y moviendo Colapsar todo a la cabecera)',
      'Eliminados los tiradores y barras [+] redundantes sobre tablas y movida la barra de opciones de tabla flotante justo encima de la tabla activa con selector de color de fondo de celdas',
      'Eliminado el banner superior de página vinculada en Notas Libres y convertido el título en enlace directo al elemento del Cronograma',
    ],
  },
  {
    version: '1.56.1',
    date: '10 Dic 2026',
    title: 'Corrección de tokens de color {c:#HEX} en migración de Seguimiento',
    features: [
      'Corregida la conversión de {c:#HEX}...{/c} a <span style="color:#HEX"> al migrar Seguimiento a Notas Libres evitando caracteres literales y falsos #tags',
      'Reparación automática al cargar notas ya migradas que conservaran tokens {c:#HEX}...{/c} en su HTML',
    ],
  },
  {
    version: '1.56.0',
    date: '10 Dic 2026',
    title: 'Seguimiento unificado con páginas de Notas Libres',
    features: [
      'Cada Release, Proyecto y Tarea enlaza su campo Seguimiento a una única página de Nota sin duplicaciones (migración automática de statusComments y creación bajo demanda)',
      'Columna Seguimiento en Tabla y exportación Excel RichText renderizadas directamente desde el HTML de la nota vinculada',
      'Editor NotionLiteEditor embebido en el panel lateral de Seguimiento y en Detalles con acceso directo a Notas Libres, Calendario y búsqueda',
    ],
  },
  {
    version: '1.55.2',
    date: '09 Dic 2026',
    title: 'Soporte de cabeceras H1-H4 dentro de listas OneNote',
    features: [
      'Extiende ListItem y TaskItem para admitir cabeceras H1-H4 como primer hijo de viñetas',
      'Detecta y preserva cabeceras dentro de listas anidadas copiadas desde OneNote en Windows y Edge',
    ],
  },
  {
    version: '1.55.1',
    date: '09 Dic 2026',
    title: 'Pegado de cabeceras OneNote Mac y tablas de diseño',
    features: [
      'Detección de escala Cocoa 1pt=1px (16px/14px/12px/11px) al copiar desde OneNote Mac',
      'Desenvuelto automático de tablas de diseño de una columna sin borde y bloques role=heading anidados',
      'Preservación de selecciones de cabecera en línea sin salto de párrafo y limpieza de font-weight normal',
    ],
  },
  {
    version: '1.55.0',
    date: '09 Dic 2026',
    title: 'Ancho completo, colapsado por indentación y pegado OneNote en Notas',
    features: [
      'Selector de ancho configurable (Estrecho, Estándar, Ancho y Borde máximo 100%) con slider y bordes arrastrables persistentes en Notas Libres',
      'Bloques y listas anidados colapsables/expandibles según indentación con indicador de elementos ocultos y atajo ⌘⇧.',
      'Preservación de niveles de título (H1–H4) e indentación al copiar y pegar HTML desde Microsoft OneNote',
    ],
  },
  {
    version: '1.54.1',
    date: '07 Dic 2026',
    title: 'Priorizar código de ticket sobre ID y soporte de #tags en Notas',
    features: [
      'Priorizado el número de ticket (extractTicketCode) frente al ID interno P#/displayId en Calendario, Tabla y menciones',
      'Añadido reconocimiento en vivo de #etiquetas, fechas, Releases y QGs en el editor de Notas Libres con filtro por etiqueta',
    ],
  },
  {
    version: '1.54.0',
    date: '07 Dic 2026',
    title: 'Chips de Release (aa/m, aa/mm) y reconocimiento en vivo en el editor',
    features: [
      'Reconocimiento automático de Releases en formato aa/m, aa/mm, aa/m/, aa.m y T_aa.m.1 renderizadas como chip de Release',
      'Decoración en vivo de fichas de Fechas, Releases, Quality Gates y #etiquetas directamente dentro de la caja editable de Seguimiento',
    ],
  },
  {
    version: '1.53.0',
    date: '07 Dic 2026',
    title: 'Detector de fechas, Quality Gates, #etiquetas y página Calendario',
    features: [
      'Detección automática de fechas (dd/mm/aaaa, d/m, 27.3, mierc 3 feb, 16 de Diciembre), Quality Gates del catálogo (QG1-QG9, RC, UAT, PREPRO, 1L, IOP) y #etiquetas como fichas clicables en Seguimiento y Notas',
      'Nueva página Calendario con cuadrícula mensual, agenda vinculada por elemento y navegación bidireccional',
    ],
  },
  {
    version: '1.52.4',
    date: '07 Dic 2026',
    title: 'Base de detector de fechas y etiquetas en texto',
    features: [
      'Añadido detector de fechas numéricas y en español con soporte de etiquetas # y renderizado en fichas dentro de Seguimiento',
    ],
  },
  {
    version: '1.52.3',
    date: '07 Dic 2026',
    title: 'Preservar color de texto en negrita dentro de Seguimiento',
    features: [
      'Eliminado text-[#0C0C09] dark:text-white de <strong> en FormattedStatusText para que herede el color aplicado con {c:#HEX} tanto en la vista Tabla como en el panel de detalle',
    ],
  },
  {
    version: '1.52.2',
    date: '07 Dic 2026',
    title: 'Barra de búsqueda adaptable sin recortes en pantallas estrechas',
    features: [
      'Convertida cronograma-toolbar a min-h-[42px] con flex-wrap y py-1 para expandirse limpiamente a 2 líneas sin cortar la barra de búsqueda ni los chips',
      'Añadido max-w-full responsivo en SearchFilterBar',
    ],
  },
  {
    version: '1.52.1',
    date: '07 Dic 2026',
    title: 'Nombre completo sin truncamientos en vista tabla',
    features: [
      'En la vista Tabla los nombres de releases, proyectos y tareas se muestran siempre completos sin truncado por límite de caracteres ni elipsis',
      'En modo multilínea se ajustan en varias líneas con edición inline y en modo 50px fijo la columna Elemento se ensancha al contenido completo',
    ],
  },
  {
    version: '1.52.0',
    date: '07 Dic 2026',
    title: 'Limpiar historial al hacer commit y migrar commits a IndexedDB',
    features: [
      'Opción configurable en Ajustes > General (activa por defecto) para reiniciar el historial de cambios al crear un commit',
      'Migración automática de commits y baseline a IndexedDB con monitorización en Almacenamiento local',
    ],
  },
  {
    version: '1.51.3',
    date: '07 Dic 2026',
    title: 'Re-escanear duplicados y borrar cualquiera de los 2 elementos duplicados',
    features: [
      'Añadir botón Re-escanear en la pestaña Duplicados (también en estado vacío) que reemplaza los descartes previos con un escaneo fresco integrado con Undo/Redo',
      'Añadir botones directos en cada par duplicado para eliminar cualquiera de los 2 elementos respetando bloqueos e historial',
    ],
  },
  {
    version: '1.51.2',
    date: '07 Dic 2026',
    title: 'Eliminar tareas, hitos y proyectos desde el panel lateral de detalle',
    features: [
      'Añadir botón Eliminar visible en la cabecera y pie del RightSidePanel tanto para tareas/hitos como para proyectos',
      'Conectar onDeleteProject con confirmación y protección de proyectos bloqueados',
      'Limpiar la selección tras eliminar el elemento activo',
    ],
  },
  {
    version: '1.51.1',
    date: '07 Dic 2026',
    title: 'Soporte de Undo/Redo para operaciones de Duplicados',
    features: [
      'Registrar descartar duplicado y descartar todos los duplicados en el historial Undo/Redo (Cmd+Z / Cmd+Shift+Z)',
      'Restaurar alertas de duplicados descartadas al deshacer, rehacer, restaurar snapshot o revertir cambio selectivo',
      'Añadir insignia Duplicados en PlanHistoryPage',
    ],
  },
  {
    version: '1.51.0',
    date: '07 Dic 2026',
    title: 'Migración a IndexedDB y monitor de almacenamiento en Ajustes',
    features: [
      'Migración automática y transparente de Notas Libres, Historial y Escenarios desde localStorage a IndexedDB (alta capacidad) con limpieza de cuota y sincronización entre pestañas',
      'Nuevo panel de Almacenamiento local en Ajustes con barras de uso, desglose por módulo y botones de limpieza/backup',
      'Compactación automática de respaldo para entornos sin IndexedDB',
    ],
  },
  {
    version: '1.50.0',
    date: '06 Dic 2026',
    title: 'Indentación con Tab y Shift+Tab en Notas Libres',
    features: [
      'Soporte completo de Tab y Shift+Tab para indentar y desindentar párrafos y títulos (hasta 6 niveles con data-indent y margin-left)',
      'Anidado y extracción rápida en desplegables con Tab/Shift+Tab',
      'Indentación en listas, checklists y bloques de código manteniendo el foco dentro del editor',
    ],
  },
  {
    version: '1.49.2',
    date: '06 Dic 2026',
    title: 'Mantener visibles los tiradores y botones de tabla al acercar el cursor',
    features: [
      'Añadir zona de tolerancia (halo) en handleCanvasMouseMove y margen derecho pr-7 en el lienzo para que los controles de columna, fila y + sobre tablas no desaparezcan al cruzar el borde',
      'Mejorar el área clicable de los tiradores de columna y fila',
    ],
  },
  {
    version: '1.49.1',
    date: '06 Dic 2026',
    title: 'Convertir texto dentro de desplegable en desplegable anidado',
    features: [
      'Corregir detección de bloque activo dentro de detailsContent usando detailsSummary',
      'Permitir convertir párrafos y bloques dentro de un desplegable en desplegables anidados sin desenvolver el desplegable padre',
    ],
  },
  {
    version: '1.49.0',
    date: '06 Dic 2026',
    title: 'Mover bloques dentro de desplegables y convertir listas a desplegables',
    features: [
      'Conversión de selecciones de listas y múltiples bloques en desplegables individuales estilo Notion',
      'Drag & drop de bloques, listas y desplegables dentro de desplegables (abiertos o cerrados) con zona visual Soltar dentro y extracción limpia',
      'Placeholder visual para desplegables vacíos',
    ],
  },
  {
    version: '1.48.0',
    date: '06 Dic 2026',
    title: 'Side panel jerárquico estilo Notion en Notas Libres',
    features: [
      'Rediseño del panel lateral de Notas con estética Notion en modo claro y oscuro',
      'Búsqueda rápida con ⌘K y pestañas Inicio/Fijadas/Carpetas',
      'Árbol jerárquico de subpáginas con parentId, creación directa (+), arrastrar y soltar y menú contextual',
      'Barra lateral colapsable (⌘\) y redimensionable',
    ],
  },
  {
    version: '1.47.1',
    date: '06 Dic 2026',
    title: 'Limpieza de archivo temporal de test',
    features: [
      'Eliminar archivo temporal residual de prueba en tests',
    ],
  },
  {
    version: '1.47.0',
    date: '06 Dic 2026',
    title: 'Menús pop-up estilo Notion y gestión rápida de tablas',
    features: [
      'Pop-up flotante de selección tipo Notion con Convertir en, formato completo, limpiar formato y selector de color/fondo con Usados recientemente',
      'Menú de bloque mejorado desde ⋮⋮ con conversión y colores',
      'Controles directos sobre tablas (+ derecha para columna, + abajo para fila y menús por columna/fila para insertar o eliminar)',
    ],
  },
  {
    version: '1.46.0',
    date: '06 Dic 2026',
    title: 'Toggle Lists y reordenación individual de listas',
    features: [
      'Soporte de Listas desplegables (Toggle Lists) colapsables en Notas Libres mediante @tiptap/extension-details, atajo >> , menú / y botón de barra',
      'Reordenación drag & drop y botones + / ⋮⋮ individuales para cada viñeta y checkbox de lista',
      'Exportación a Markdown (<details>) y copia con formato compatible con Teams y OneNote',
    ],
  },
  {
    version: '1.45.0',
    date: '06 Dic 2026',
    title: 'Página de Notas Libres tipo Notion (Tiptap)',
    features: [
      'Nueva página de Notas Libres accesible desde el botón Notas en la barra superior con editor enriquecido Tiptap v3',
      'Soporte completo de Undo/Redo, tablas editables, drag & drop de bloques, checklists interactivos, callouts, código, colores y menú /',
      'Menciones @ clicables hacia releases, proyectos, tareas e hitos con navegación automática al Gantt',
      'Modo foco, plantillas rápidas de 1 clic, copia con formato para Teams y OneNote, exportación .md e integración en backup JSON',
    ],
  },
  {
    version: '1.44.11',
    date: '06 Dic 2026',
    title: 'Campo Seguimiento en búsqueda avanzada y fix SIN RELEASE en Tipo Release',
    features: [
      'Añadido el campo independiente Seguimiento (statusComments) al selector de campos de búsqueda avanzada y corregido el filtrado de Tipo: Release para no incluir SIN RELEASE al buscar texto',
    ],
  },
  {
    version: '1.44.10',
    date: '06 Dic 2026',
    title: 'Aplicar límite de caracteres de truncado en Vista Tabla y Dividida',
    features: [
      'Eliminado el bypass de displayTruncateLimit en Vista Tabla y al ensanchar el divisor para respetar siempre el límite configurado en Ajustes (expandiéndose al pasar el cursor o editar)',
    ],
  },
  {
    version: '1.44.9',
    date: '06 Dic 2026',
    title: 'Scroll animado vertical y horizontal al seleccionar desde el panel derecho',
    features: [
      'Añadido scroll suave en ambos ejes (splitPaneRef vertical evitando cabecera sticky y scrollContainerRef horizontal para barras/hitos del cronograma) con reintento tras expandir nodos colapsados',
    ],
  },
  {
    version: '1.44.8',
    date: '06 Dic 2026',
    title: 'Seleccionar elemento en tabla desde cualquier pestaña del panel derecho',
    features: [
      'Habilitada la selección en tabla (con auto-expansión de release/proyecto y scroll) al hacer clic en elementos de Detalles, Cambios, Commits y Warnings en RightSidePanel sin cambiar de pestaña',
    ],
  },
  {
    version: '1.44.7',
    date: '06 Dic 2026',
    title: 'Pestañas solo con iconos en el panel lateral derecho',
    features: [
      'Eliminadas las etiquetas de texto de las pestañas Detalles, Cambios y Warnings en RightSidePanel dejando iconos, contadores y tooltips accesibles para evitar solapamientos con el botón de cierre',
    ],
  },
  {
    version: '1.44.6',
    date: '06 Dic 2026',
    title: 'Badges con código de ticket y patrón de IDs P11-T2',
    features: [
      'Mostrado el código de ticket (p. ej. DIGI-23360 o HDEV-747747) en EntityIdBadge cuando exista en el nombre con fallback al ID WBS',
      'actualizado el patrón de IDs de tareas de P11T2 a P11-T2 en motor, tabla, panel lateral y exportación Excel',
    ],
  },
  {
    version: '1.44.5',
    date: '06 Dic 2026',
    title: 'Aceptar code Slash en Ctrl + - para teclados ISO en macOS',
    features: [
      'Eliminada la exclusión e.key !== / al detectar code Slash con Ctrl en macOS, ya que Chromium reporta key / con layout ASCII al pulsar Ctrl + - en teclados españoles/italianos',
    ],
  },
  {
    version: '1.44.4',
    date: '06 Dic 2026',
    title: 'Corregir detección de Ctrl + - en teclados ISO/macOS y tachado CSS',
    features: [
      'Añadida detección compatible con teclados españoles/ISO en macOS (keyCode 189/173, Slash sin /, NumpadSubtract, _ y 0x1F) para Ctrl + -, desactivado styleWithCSS antes de strikeThrough y soporte de text-decoration: line-through al serializar',
    ],
  },
  {
    version: '1.44.3',
    date: '06 Dic 2026',
    title: 'Atajos reversibles en editor Seguimiento (* espacio, Cmd+-, Cmd+.)',
    features: [
      'Añadida conversión automática reversible de * + espacio (o - + espacio) a viñeta, Cmd/Ctrl + - para alternar texto tachado y Cmd/Ctrl + . para alternar viñeta en el editor principal y en la edición de subtareas',
    ],
  },
  {
    version: '1.44.2',
    date: '06 Dic 2026',
    title: 'Edición WYSIWYG unificada del seguimiento de subtareas desde el proyecto',
    features: [
      'Agrupado el seguimiento de subtareas en una sola nota unificada por tarea y añadida edición inline WYSIWYG (lápiz o doble clic, barra de formato, colores, pegado formateado y Ctrl/Cmd+Enter) directamente desde el panel de seguimiento del proyecto',
    ],
  },
  {
    version: '1.44.1',
    date: '06 Dic 2026',
    title: 'Priorizar nota propia del proyecto en Seguimiento al colapsar',
    features: [
      'En filas de proyecto colapsadas, se muestra siempre la nota propia del proyecto si existe y solo se usa el rollup de subtareas como fallback cuando el proyecto no tiene nota propia',
    ],
  },
  {
    version: '1.44.0',
    date: '05 Dic 2026',
    title: 'Nota única editable de Seguimiento con fecha de última edición',
    features: [
      'Convertido Seguimiento en una única caja WYSIWYG editable por elemento con fecha de última edición y auto-guardado al salir',
      'unificadas notas previas sin pérdida de datos y actualizado el indicador Editado en la tabla',
    ],
  },
  {
    version: '1.43.10',
    date: '05 Dic 2026',
    title: 'Evitar duplicación infinita del grupo virtual Hitos Externos',
    features: [
      'Filtrado el grupo virtual EXTERNAL_MILESTONES_GROUP_ID y deduplicados IDs de proyectos en groupItemsByProject, sanitizeScenario y effectiveProjects para evitar que se persistan copias fantasma de Hitos Externos y autolimpiar escenarios existentes',
    ],
  },
  {
    version: '1.43.9',
    date: '05 Dic 2026',
    title: 'Edición inline WYSIWYG de comentarios de seguimiento',
    features: [
      'Añadido updateStatusCommentInEntity en ganttEngine y edición inline WYSIWYG (con barra de formato, colores, listas, pegado formateado, Ctrl/Cmd+Enter y doble clic) en los comentarios de seguimiento',
    ],
  },
  {
    version: '1.43.8',
    date: '05 Dic 2026',
    title: 'Copiar y pegar texto formateado desde la columna Seguimiento',
    features: [
      'Permitida selección de texto en la columna Seguimiento sin activar arrastre ni abrir el panel',
      'añadido onCopy con HTML semántico y Markdown en FormattedStatusText',
      'añadido botón de copia rápida con formato en cada celda de Seguimiento',
    ],
  },
  {
    version: '1.43.7',
    date: '05 Dic 2026',
    title: 'Conmutador de vistas en ciclo ida y vuelta (Tabla ↔ Dividida ↔ Cronograma)',
    features: [
      'Actualizado cycleLayoutMode y el conmutador de vistas para alternar en secuencia Tabla → Dividida → Cronograma → Dividida → Tabla con tooltips dinámicos según la dirección',
    ],
  },
  {
    version: '1.43.6',
    date: '05 Dic 2026',
    title: 'Expandir calendario en zoom out horizontal y vertical',
    features: [
      'Medido el viewport del timeline con ResizeObserver para extender los días del calendario al hacer zoom out hasta cubrir todo el ancho y expandir el cuerpo del calendario verticalmente hasta el fondo del contenedor',
    ],
  },
  {
    version: '1.43.5',
    date: '04 Dic 2026',
    title: 'Eliminar parpadeo al arrastrar proyectos',
    features: [
      'Usado hit-testing por snapshots sin desplazamiento en startProjectRowReorderDrag y memoizado el cambio de dragOverProject para eliminar el parpadeo al reordenar entre releases',
    ],
  },
  {
    version: '1.43.4',
    date: '04 Dic 2026',
    title: 'Atajo Shift + → para conmutar colapsado',
    features: [
      'Configurado Shift + Flecha Derecha para conmutar entre expandir y colapsar las tareas de los proyectos de la release activa (o todas las releases), actualizado tooltip y Ayuda',
    ],
  },
  {
    version: '1.43.3',
    date: '04 Dic 2026',
    title: 'Mejora visual y precisión al arrastrar proyectos',
    features: [
      'Reducida zona central de fusión al 26% (37% superior/inferior para reordenar fácilmente)',
      'Desplazado el ghost de arrastre fuera de la fila objetivo para no taparla',
      'Ocultado el badge flotante Sin release cuando no aplica',
    ],
  },
  {
    version: '1.43.2',
    date: '04 Dic 2026',
    title: 'Atajos C y Shift+C para colapsado',
    features: [
      'Añadido atajo C para colapsar/expandir tareas de los proyectos de la release activa y Shift+C para colapsar/expandir todas las releases, con tooltips y documentación en Ayuda',
    ],
  },
  {
    version: '1.43.1',
    date: '04 Dic 2026',
    title: 'Posición exacta al arrastrar proyecto entre releases',
    features: [
      'Al arrastrar un proyecto a otra release o Sin release se inserta exactamente antes o después del proyecto sobre el que se suelta (y desplaza solo las filas a partir de ese punto)',
    ],
  },
  {
    version: '1.43.0',
    date: '04 Dic 2026',
    title: 'Fusión de proyectos por drag and drop',
    features: [
      'Añadida zona central (50%) de fusión al arrastrar un proyecto sobre otro con resaltado distintivo sin desplazamiento de filas',
      'Combinación automática de seguimiento, etiquetas, descripción y tareas con modal ligero solo si hay conflictos de release, plataforma, alerta o tareas genéricas',
    ],
  },
  {
    version: '1.42.1',
    date: '04 Dic 2026',
    title: 'Fix drop de proyecto sobre filas hijas de otra release',
    features: [
      'Corregido el hit-testing al arrastrar un proyecto sobre tareas, filas + Nueva Tarea o + Nuevo Proyecto de otra release o Sin release',
    ],
  },
  {
    version: '1.42.0',
    date: '04 Dic 2026',
    title: 'Iconos de plataforma y colapsado por release',
    features: [
      'Sustituido el texto de plataforma en la tabla por iconos iOS/Android con mini selector desplegable',
      'Añadido colapsado/expandido de todas las tareas de proyectos por release (en cabecera y clic derecho) y de todas las releases (en barra superior y clic derecho)',
    ],
  },
  {
    version: '1.41.4',
    date: '04 Dic 2026',
    title: 'Colores, sangrías y copiar/pegar formateado en seguimiento',
    features: [
      'Añadido selector de color de texto, botones/atajos de sangría (Tab / Shift+Tab) y copiar/pegar con formato HTML en comentarios de seguimiento',
      'Preservados colores y sangrías en la exportación RichText a Excel',
    ],
  },
  {
    version: '1.41.3',
    date: '04 Dic 2026',
    title: 'Animación al arrastrar proyecto entre releases',
    features: [
      'Añadido desplazamiento animado de los proyectos existentes en la release destino al arrastrar un proyecto desde otra release',
    ],
  },
  {
    version: '1.41.2',
    date: '04 Dic 2026',
    title: 'Campos visibles fuera de Fechas y configuración',
    features: [
      'Movidos Color, Plataforma, Release, Nivel Alerta y Actualizado fuera del bloque colapsable Fechas y configuración en el detalle de proyecto',
    ],
  },
  {
    version: '1.41.1',
    date: '04 Dic 2026',
    title: 'Coloreado en menú contextual de release y proyecto',
    features: [
      'Movido Colorear proyectos de la release al menú contextual (clic derecho) de Release y Colorear tareas al menú contextual de Proyecto, eliminándolos del panel de Detalles',
    ],
  },
  {
    version: '1.41.0',
    date: '04 Dic 2026',
    title: 'Editor WYSIWYG en seguimiento y Excel RichText',
    features: [
      'Caja de texto de seguimiento convertida a editor WYSIWYG (contentEditable) que renderiza negrita, cursiva, tachado, código y listas directamente al escribir',
      'Exportación a Excel migrada a exceljs con RichText real en la columna de Seguimiento',
    ],
  },
  {
    version: '1.40.3',
    date: '04 Dic 2026',
    title: 'Subpestañas y foco en Warnings',
    features: [
      'Añadidas 2 subpestañas dentro de Warnings: Conflictos y Duplicados',
      'Al clicar el triángulo de un proyecto o tarea se abre la subpestaña correspondiente enfocando y desplazándose hasta su warning',
    ],
  },
  {
    version: '1.40.2',
    date: '04 Dic 2026',
    title: 'Triángulo de duplicados en columna Nombre y fix Actualizado',
    features: [
      'Eliminado el botón índigo de duplicados de la cabecera',
      'Añadido el botón triángulo de warning en la columna del nombre para proyectos y tareas duplicadas abriendo la pestaña Warnings',
      'Evitado que el arrastre de fila bloquee el clic del botón Actualizado en la tabla',
    ],
  },
  {
    version: '1.40.1',
    date: '04 Dic 2026',
    title: 'Unificar pestaña Warnings',
    features: [
      'Unificadas las pestañas Conflictos y Duplicados en una sola pestaña Warnings con icono de triángulo en el panel lateral',
      'Los badges de conflictos y duplicados en la cabecera abren directamente la pestaña Warnings',
    ],
  },
  {
    version: '1.40.0',
    date: '04 Dic 2026',
    title: 'Badge de duplicados en cabecera con estilo neutro y dismiss persistente',
    features: [
      'Sustituido el aviso warning de duplicados por un badge adicional en la cabecera junto al de conflictos sin color de warning',
      'nueva pestaña Duplicados en el panel lateral indicando de qué elemento es posible duplicado con navegación directa',
      'botones para descartar individualmente o en bloque de forma persistente',
    ],
  },
  {
    version: '1.39.0',
    date: '04 Dic 2026',
    title: 'Arrastrar proyectos entre releases y a Sin release',
    features: [
      'Al arrastrar un proyecto en la tabla se puede soltar sobre otra release, sobre uno de sus proyectos o sobre la zona Sin release para reasignarlo',
      'resalta la release destino y muestra la etiqueta de destino',
    ],
  },
  {
    version: '1.38.0',
    date: '04 Dic 2026',
    title: 'Coloración automática de proyectos y tareas',
    features: [
      'Los proyectos nuevos y las tareas nuevas reciben automáticamente el color menos usado dentro de su release o proyecto',
      'botones en el panel lateral para aplicar el algoritmo a proyectos de una release y a tareas de un proyecto existentes (los proyectos bloqueados conservan su color)',
    ],
  },
  {
    version: '1.37.1',
    date: '04 Dic 2026',
    title: 'Campo Actualizado editable desde el panel lateral y corregido en proyectos',
    features: [
      'El flag Actualizado ahora se puede cambiar desde el panel lateral de detalle (tareas y proyectos)',
      'corregido que sanitizeProject descartaba el valor, impidiendo cambiarlo desde la tabla en proyectos',
      'el flag se puede alternar aunque el proyecto esté bloqueado',
    ],
  },
  {
    version: '1.37.0',
    date: '04 Dic 2026',
    title: 'Detector antiduplicado y mejoras en comentarios',
    features: [
      'Detector antiduplicado al crear o renombrar proyectos y tareas con ajustes de sensibilidad en Ajustes',
      'mejoras en panel de comentarios y seguimiento',
      'ajustes de estilos de fila',
    ],
  },
  {
    version: '1.36.1',
    date: '02 Dic 2026',
    title: 'Atajos Option+Tab y Shift+Option+Tab para navegar entre pestañas',
    features: [
      'Añadido atajo bidireccional circular Option+Tab (pestaña siguiente) y Shift+Option+Tab (pestaña anterior) en App.tsx y useWorkspaceTabs.ts, operativo incluso con el foco en el buscador',
      'Mejorado también Option+1..9 para soportar teclados macOS en español mediante e.code (Digit1..Digit9)',
    ],
  },
  {
    version: '1.36.0',
    date: '02 Dic 2026',
    title: 'Pestañas internas de trabajo en la barra superior (Opción 1)',
    features: [
      'Añadidas pestañas internas integradas en el Header (0px de altura vertical extra) mediante WorkspaceTabsBar y useWorkspaceTabs, persistidas en localStorage',
      'Cada pestaña mantiene de forma independiente su búsqueda, filtros, modo de 3 vistas (Solo Cronograma/Dividida/Tabla), nodos colapsados, selección y scroll compartiendo los mismos datos en vivo',
      'Soporta crear (+), duplicar (Shift+Clic o menú contextual), renombrar con doble clic, cerrar otras, atajos Alt+1..9, abrir cualquier filtro guardado directamente en una pestaña nueva (↗) y sincronización en vivo vía evento storage entre pestañas del navegador',
    ],
  },
  {
    version: '1.35.4',
    date: '01 Dic 2026',
    title: 'Selector de Proyectos movido a Ajustes → Proyectos y cabecera despejada',
    features: [
      'Movida la selección, búsqueda, creación y eliminación de proyectos desde el menú desplegable de la cabecera a la nueva categoría Ajustes → Proyectos (sin recorte de nombres, con release asignada, candado de bloqueo y conteo de tareas)',
      'Añadido indicador ámbar discreto en la cabecera cuando haya proyectos ocultos para abrir Ajustes → Proyectos en un clic',
      'Cabecera superior liberada',
    ],
  },
  {
    version: '1.35.3',
    date: '01 Dic 2026',
    title: 'Conmutador cíclico de 3 vistas animadas y cabecera simplificada',
    features: [
      'Convertido el botón izquierdo del toolbar en conmutador cíclico único de 3 estados (1: Solo Cronograma → 2: Lista + Cronograma → 3: Vista Tabla, atajo T) con iconos dedicados de 28x28px y tooltips informativos',
      'Añadidas transiciones animadas FLIP horizontales (220ms), animación de altura de filas (180ms) y compensación exacta de ancla de scroll incluso en saltos directos Tabla → Solo Cronograma',
      'Eliminado el botón redundante de la barra superior para dejar un único punto de control',
    ],
  },
  {
    version: '1.35.2',
    date: '01 Dic 2026',
    title: 'Respetar Mostrar padres desmarcado en búsquedas con Tipo=Todos',
    features: [
      'Corregido evaluateTableHierarchyFilter para que con Mostrar padres desmarcado en Tipo=Todos solo incluya proyectos y releases que coincidan directamente sin arrastrar padres de subtareas coincidentes',
      'Actualizado GanttWorkspace (displayRows y visibleProjectGroups) para ocultar cabeceras de release/proyecto padre no coincidentes y suprimir la guía de árbol colgante en filas planas',
    ],
  },
  {
    version: '1.35.1',
    date: '01 Dic 2026',
    title: 'Botón único Tabla/Cronograma y badges de ID sin micro-progreso',
    features: [
      'Restaurado el botón único compacto en la barra superior que muestra el formato de destino (Tabla o Cronograma) con el mismo clic, atajo T y animación FLIP',
      'Eliminada la micro-barra inferior de progreso dentro de los badges de ID de tarea y proyecto (EntityIdBadge)',
    ],
  },
  {
    version: '1.35.0',
    date: '01 Dic 2026',
    title: 'Tabla Única (Tabla ↔ Cronograma) y eliminación de Planificación redundante',
    features: [
      'Sustituida la página duplicada Planificación (ReportsView.tsx) y el prototipo LAB por un único GanttWorkspace vivo con selector superior Tabla | Cronograma (atajo T), compensación de ancla de scroll (0px) y animación FLIP de 180ms',
      'Mantenido Seguimiento multilínea completo, notas, etiquetas y todas las ediciones inline',
      'Añadida columna Elemento fija (sticky left-0) en Tabla, columnas y presets completos activables también en Cronograma, reordenación drag-and-drop de filas/proyectos en Tabla y menú Excel con exportación de Vista Filtrada junto al Excel Completo',
      'Reducción neta de 2.139 líneas en src/ frente a v1.33.5 (-4.521 líneas frente a v1.34.2) y -92 kB en el bundle de producción',
    ],
  },
  {
    version: '1.34.2',
    date: '01 Dic 2026',
    title: 'Seguimiento completo, notas y paridad visual en prototipo Tabla Única',
    features: [
      'Restaurada la columna Seguimiento completa (texto íntegro multilínea, origen rollup en proyectos colapsados, fecha, deltas de progreso/alerta, contador y botón + Comentar) igual que en Planificación',
      'Añadida columna Notas multilínea, etiquetas completas y badges rápidos de Alerta/Seguimiento en Cronograma cuando esas columnas están ocultas',
    ],
  },
  {
    version: '1.34.1',
    date: '01 Dic 2026',
    title: 'Animación de altura de filas y anclaje de scroll en Tabla Única',
    features: [
      'Añadido anclaje de scroll (0px de salto vertical) y animación FLIP de 180ms entre filas multilínea y 50px fijos al cambiar formato o modo multilínea en el prototipo Tabla Única',
      'Añadida entrada suave del panel Timeline y barra superior compacta de altura fija (42px) en una sola línea',
    ],
  },
  {
    version: '1.34.0',
    date: '01 Dic 2026',
    title: 'Prototipo aislado de Tabla Única (Tabla ↔ Cronograma sin desmontar)',
    features: [
      'Creado src/components/UnifiedTablePrototype.tsx con una única tabla flex-grid que alterna instantáneamente entre formato Tabla completa (12 columnas, multilínea opcional) y Tabla + Timeline con flechas SVG, scroll vertical nativo compartido, divisores redimensionables y todos los componentes compartidos',
      'Accesible desde el icono de laboratorio en la barra superior sin afectar las vistas actuales',
    ],
  },
  {
    version: '1.33.5',
    date: '01 Dic 2026',
    title: 'Botones Nuevo Proyecto y Excel movidos a la barra superior como iconos',
    features: [
      'Movido Nuevo Proyecto (solo icono FolderPlus, abriendo el asistente guiado desde cualquier vista) a la izquierda de la botonera superior derecha',
      'Movido Excel (solo icono con emblema verde X de hoja de cálculo) junto al grupo Importar/Exportar y eliminados de la barra secundaria de Planificación',
    ],
  },
  {
    version: '1.33.4',
    date: '30 Nov 2026',
    title: 'Hook compartido useSavedFilters para filtros guardados en ambas vistas',
    features: [
      'Creado src/hooks/useSavedFilters.ts (upsertFilter, patchFilter, removeFilter, reload sobre SAVED_FILTERS_STORAGE_KEY) y migrados SearchFilterBar y ReportsView, eliminando ~150 líneas duplicadas de CRUD/localStorage y preservando selectedTeam y selectedTag al crear nuevos filtros en Planificación',
    ],
  },
  {
    version: '1.33.3',
    date: '30 Nov 2026',
    title: 'Estilos de selección de fila unificados entre Cronograma y Planificación',
    features: [
      'Añadido src/utils/rowStyleTokens.ts con barra lateral de selección de 5px, fondo de selección y bandas de proyecto compartidos',
      'Cronograma ahora usa la misma barra de 5px y el mismo fondo de selección que Planificación',
    ],
  },
  {
    version: '1.33.2',
    date: '30 Nov 2026',
    title: 'Badges de alerta y comentarios unificados entre Cronograma y Planificación',
    features: [
      'Añadidos AlertLevelBadge y CommentsCountBadge compartidos en TableRowPrimitives.tsx y usados en filas de proyecto y tarea de Cronograma y en las columnas Proyecto y Comentarios de Planificación',
      'Mismo aspecto y etiqueta Nivel N en ambas vistas',
    ],
  },
  {
    version: '1.33.1',
    date: '30 Nov 2026',
    title: 'Unificación sin riesgo de tokens de color, drawer de comentarios y equipos',
    features: [
      'Extraídos PROJECT_ACCENT_COLORS, getProjectAccent y ALERT_LEVEL_CONFIG a src/utils/themeTokens.ts',
      'Extraído EntityCommentsDrawer compartido en StatusCommentsPanel.tsx y collectAvailableTeams en tableFilterEngine.ts, eliminando duplicación en GanttWorkspace y ReportsView',
    ],
  },
  {
    version: '1.33.0',
    date: '30 Nov 2026',
    title: 'Componente único compartido para cada fila (Release, Proyecto y Tarea)',
    features: [
      'Creados ProjectRowHeader y TaskRowHeader junto a ReleaseRowHeader en TableRowPrimitives.tsx y usados en ambas vistas (Cronograma y Planificación)',
      'Alineación horizontal idéntica píxel a píxel con TreeBranchRail inline y espaciador fijo de chevron en proyectos sin hijos',
    ],
  },
  {
    version: '1.32.2',
    date: '30 Nov 2026',
    title: 'Sincronización automática de columnas visibles con el filtro guardado activo',
    features: [
      'Al cambiar columnas visibles en Cronograma (Equipo, Fechas, Dur, Slack, Deps) se actualiza automáticamente ganttVisibleColumns en el filtro guardado activo',
      'En Planificación también se sincroniza el filtro guardado activo al aplicar presets de columnas y al reordenar columnas',
    ],
  },
  {
    version: '1.32.1',
    date: '30 Nov 2026',
    title: 'Filas de proyectos y tareas unificadas entre Cronograma y Planificación',
    features: [
      'Añadidos componentes compartidos TreeBranchRail y EntityIdBadge en TableRowPrimitives.tsx y unificado RowCollapseChevron/RowDragHandle en ambas vistas',
      'Centrado verticalmente el conector └ en Planificación',
      'Eliminados badges redundantes de plataforma en Cronograma y movidos alerta y comentarios a la derecha del nombre para eliminar el hueco vacío tras el ID',
    ],
  },
  {
    version: '1.32.0',
    date: '30 Nov 2026',
    title: 'Motor único de filtrado jerárquico para Cronograma y Planificación',
    features: [
      'Extraído evaluateTableHierarchyFilter en src/utils/tableFilterEngine.ts como única fuente de verdad para filtrado, propagación de jerarquía, violaciones de release y contadores de barra de estado',
      'Eliminadas ~440 líneas duplicadas entre GanttWorkspace y ReportsView',
    ],
  },
  {
    version: '1.31.3',
    date: '30 Nov 2026',
    title: 'Paridad exacta de filtros y alertas entre Cronograma y Planificación',
    features: [
      'Cronograma ahora cuenta solo tareas e hitos que cumplen el filtro activo (excluyendo subtareas ocultas por el filtro) tanto en la barra de estado inferior como en el badge de violaciones de cada Release',
    ],
  },
  {
    version: '1.31.2',
    date: '29 Nov 2026',
    title: 'Barra de Release unificada entre Cronograma y Planificación',
    features: [
      'Extraído componente compartido ReleaseRowHeader en TableRowPrimitives.tsx usado por ambas vistas',
      'Unificado truncado a una línea, chevron, botones hover (Ocultar y Enfocar) y conteo filtrado de violaciones y proyectos',
    ],
  },
  {
    version: '1.31.1',
    date: '29 Nov 2026',
    title: 'Eliminar filas redundantes de creación rápida en Cronograma',
    features: [
      'Elimina las filas inline + Nueva Tarea al final de cada proyecto, + Nuevo Proyecto al final de cada release y la barra inferior (+ Nueva Tarea | + Nuevo Hito | + Nuevo Proyecto) en Cronograma al ser redundantes con el menú contextual y los atajos de teclado',
    ],
  },
  {
    version: '1.31.0',
    date: '29 Nov 2026',
    title: 'Unificar formato visual de filas y menú contextual (clic derecho)',
    features: [
      'Alinea márgenes (px-3), separación (gap-2), orden de iconos ([⋮⋮] [v] [ID]), color del tirador de arrastre (RowDragHandle), orden y conteo filtrado de badges de Release y añade el componente compartido TableRowContextMenu para clic derecho en Cronograma y Planificación',
    ],
  },
  {
    version: '1.30.0',
    date: '29 Nov 2026',
    title: 'Fase 2 de unificación: motor de filtrado compartido y primitivas visuales de fila',
    features: [
      'Extrae las reglas compartidas de búsqueda y filtrado (tableFilterEngine.ts) y las piezas visuales comunes de fila (TableRowPrimitives.tsx: píldora +N subtareas/proyectos y badges de Release) para garantizar paridad exacta entre Cronograma y Planificación',
    ],
  },
  {
    version: '1.29.0',
    date: '29 Nov 2026',
    title: 'Unificar motores comunes de tabla (TableStatusBar y useTableKeyboardNavigation)',
    features: [
      'Extrae el componente compartido TableStatusBar (desglose de contadores, chips de filtros activos y barra inferior fija) y el hook compartido useTableKeyboardNavigation (navegación por filas, árbol y acciones contextuales), eliminando ~500 líneas duplicadas entre Cronograma y Planificación',
    ],
  },
  {
    version: '1.28.10',
    date: '29 Nov 2026',
    title: 'Corregir conteo de tareas filtradas en barra inferior de Cronograma',
    features: [
      'Usa effectiveItems filtrados en lugar de todos los items del proyecto en la barra de estado de Cronograma para que el contador de tareas e hitos coincida exactamente con Planificación',
    ],
  },
  {
    version: '1.28.9',
    date: '29 Nov 2026',
    title: 'Desglose unificado de Releases, Proyectos, Tareas, Hitos y Total en la barra inferior',
    features: [
      'Muestra en la barra de estado de Cronograma y Planificación los contadores consistentes de releases activas, proyectos, tareas, hitos y su suma total (con formato coinciden/total cuando hay filtros aplicados, sin variar al plegar ni contar releases vacías)',
    ],
  },
  {
    version: '1.28.8',
    date: '29 Nov 2026',
    title: 'Unificar barra de estado inferior fija en Cronograma y Planificación',
    features: [
      'Fija la barra inferior de Cronograma con sticky bottom-0 y el mismo diseño, contador de registros, chips de filtros activos con botón Limpiar y recordatorio de atajos que Planificación',
    ],
  },
  {
    version: '1.28.7',
    date: '29 Nov 2026',
    title: 'Unificar altura de cabecera de calendario y tabla a 40px',
    features: [
      'Reduce HEADER_HEIGHT de 60px a 40px (20px meses + 18px días + 2px borde) en Cronograma y fija la cabecera de Planificación a 40px para que la primera fila arranque exactamente a la misma altura vertical en ambas vistas',
    ],
  },
  {
    version: '1.28.6',
    date: '29 Nov 2026',
    title: 'Unificar bordes y resaltado de fila seleccionada en Planificación con Cronograma',
    features: [
      'Aplica el mismo marco índigo de 2px y barra lateral izquierda de 5px (inset shadow por celda td para compatibilidad total con border-collapse) y fondo bg-indigo-100/80 a filas seleccionadas de proyectos, tareas y releases en Planificación',
    ],
  },
  {
    version: '1.28.5',
    date: '29 Nov 2026',
    title: 'Alinear barra superior izquierda entre Cronograma y Planificación',
    features: [
      'Sustituye la píldora ancha Planificación (N) por un icono compacto de 28x28px con separador vertical idéntico al de Cronograma para que el buscador y los filtros guardados no salten al cambiar de vista',
    ],
  },
  {
    version: '1.28.4',
    date: '29 Nov 2026',
    title: 'Restaurar atajo V para Versiones y asignar T para alternar Cronograma / Planificación',
    features: [
      'Restaura el atajo V para abrir Configuración · Versiones y asigna la tecla T (Tabla / Timeline) para alternar entre Cronograma y Planificación, actualizando tooltips, barra de estado y página de Ayuda',
    ],
  },
  {
    version: '1.28.3',
    date: '29 Nov 2026',
    title: 'Corregir badge fantasma de filtro por columnas ocultas e igualar altura de filas a 50px',
    features: [
      'Evita contar las columnas ocultas como un filtro activo en SearchFilterBar para que el badge coincida con la barra inferior y Cronograma',
      'aplica altura mínima de 50px a todas las filas de Planificación (Release, Proyecto y Tareas/Hitos)',
    ],
  },
  {
    version: '1.28.2',
    date: '29 Nov 2026',
    title: 'Corregir resultados ocultos por releases plegadas y checkboxes Mostrar padres / Mostrar hijos',
    features: [
      'Evita que releases o proyectos plegados oculten filas filtradas en Planificación cuando sus cabeceras no están visibles',
      'añade los checkboxes Mostrar padres (en Cronograma fijo y solo lectura) y Mostrar hijos en el panel de filtros',
    ],
  },
  {
    version: '1.28.1',
    date: '29 Nov 2026',
    title: 'Contenedor full-bleed y barra de estado unificados entre Cronograma y Planificación',
    features: [
      'Elimina el margen y borde exterior del Cronograma para usar el mismo layout full-bleed que Planificación',
      'iguala la altura de la barra superior y añade una barra de estado inferior coherente en ambas vistas con accesos rápidos',
    ],
  },
  {
    version: '1.28.0',
    date: '29 Nov 2026',
    title: 'Atajos de teclado completos para navegación y acciones en tablas',
    features: [
      'Navegación por filas (↑/↓, J/K, Alt+↑/↓, Home/End), expansión/colapso de árbol (→/←, Espacio, Shift+→/←), panel lateral (Enter/D Detalles, C Cambios, I/] alternar, / búsqueda, Esc escalonado) y acciones contextuales (F enfoque, O/. opciones, E editar, N crear) en Cronograma y Planificación, documentados en Ayuda',
    ],
  },
  {
    version: '1.27.4',
    date: '29 Nov 2026',
    title: 'Botón único de cambio de vista y atajo V',
    features: [
      'Sustituye el selector Cronograma/Planificación por un botón único dinámico con el icono y texto de la vista destino',
      'elimina los atajos P y C y asigna V para alternar entre ambas vistas',
    ],
  },
  {
    version: '1.27.3',
    date: '29 Nov 2026',
    title: 'Unificar visualmente las filas de Release entre Cronograma y Planificación',
    features: [
      'Muestra nombre de release, código uniforme, contador discreto de proyectos y badge de desalineaciones en ambas vistas',
      'unifica el estilo de selección índigo y deja los botones Ocultar/Enfocar de Cronograma visibles al pasar el ratón',
    ],
  },
  {
    version: '1.27.2',
    date: '29 Nov 2026',
    title: 'Separador redimensionable en el panel lateral derecho',
    features: [
      'Permite arrastrar el borde izquierdo del panel derecho para ajustar su ancho (280px–820px o hasta 65% de la ventana), con doble clic para restablecer, soporte de teclado y persistencia en localStorage',
    ],
  },
  {
    version: '1.27.1',
    date: '29 Nov 2026',
    title: 'Mostrar todos los cambios en el panel lateral sin selección',
    features: [
      'La pestaña Cambios del panel derecho muestra todos los cambios agrupados por release y proyecto cuando no hay ningún elemento seleccionado',
      'actualiza el contador y la etiqueta de la subpestaña a Todos',
    ],
  },
  {
    version: '1.27.0',
    date: '29 Nov 2026',
    title: 'Estado unificado compartido entre Cronograma y Planificación',
    features: [
      'Al cambiar entre Cronograma y Planificación (pestañas o atajos C/P) se sincronizan automáticamente búsqueda, exclusión, filtros activos, filtro guardado, nodos de árbol colapsados/expandidos y expansiones contextuales (+N subtareas/proyectos)',
      'Cada vista conserva de forma independiente su layout físico (zoom, ancho del divisor y scroll horizontal de fechas en Cronograma',
      'columnas, presets y scroll horizontal en Planificación)',
    ],
  },
  {
    version: '1.26.1',
    date: '29 Nov 2026',
    title: 'Igualar altura de etiquetas de ID en Planificación con Cronograma (h-7)',
    features: [
      'Las etiquetas coloradas de ID de proyectos, tareas e hitos en Planificación pasan de h-6 a h-7 (28px, texto 10.5px) para coincidir exactamente con Cronograma',
    ],
  },
  {
    version: '1.26.0',
    date: '29 Nov 2026',
    title: 'Unificar expansión contextual (+N subtareas/proyectos) en Cronograma y simplificar panel de filtros',
    features: [
      'Cronograma incorpora la píldora contextual \'+N subtareas\' en proyectos y \'+N proyectos\' en releases al filtrar, desplegando hijos ocultos como contexto atenuado y recordando el estado al cambiar de vista',
      'En el panel de búsqueda avanzada \'Incluir subtareas de proyectos coincidentes\' pasa a ser el segundo elemento y la selección de campos (\'En: Nombre\') aparece colapsada por defecto',
    ],
  },
  {
    version: '1.25.2',
    date: '29 Nov 2026',
    title: 'Simplificar Detalles del Historial con total de registros de elementos',
    features: [
      'Se elimina la lista completa redundante de tareas de la instantánea dentro de Detalles dejando únicamente el resumen numérico y la tabla de cambios exactos',
      'El indicador \'Registros\' muestra ahora el total de elementos en la tabla del plan (Releases + Proyectos + Tareas + Hitos)',
    ],
  },
  {
    version: '1.25.1',
    date: '29 Nov 2026',
    title: 'Mover registro, releases, proyectos, tareas e hitos al área de Detalles del Historial',
    features: [
      'Se limpia la cabecera de cada tarjeta del Historial dejando fecha/hora, tipo de acción y estado actual',
      'El número de registro y los contadores desglosados de Releases, Proyectos, Tareas e Hitos se muestran en el área desplegable de Detalles con tooltips explicativos',
    ],
  },
  {
    version: '1.25.0',
    date: '29 Nov 2026',
    title: 'Opción \'Deshacer este cambio\' selectivo en el Historial',
    features: [
      'Se añade el botón \'Deshacer este cambio\' junto a \'Restaurar versión\' en el Historial (tanto en vista Cronológica como Agrupada)',
      'Revierte únicamente la modificación concreta de ese registro (creación, eliminación, edición de campos, reordenación, releases o columnas) sobre el plan actual conservando todos los cambios posteriores',
    ],
  },
  {
    version: '1.24.3',
    date: '29 Nov 2026',
    title: 'Resaltado claro de selección en filas de la tabla del Cronograma',
    features: [
      'Se corrige la sobreescritura de boxShadow inline que ocultaba el anillo de selección en filas de tareas y proyectos de la tabla WBS',
      'Las filas seleccionadas (tareas, hitos, proyectos y releases) muestran ahora un marco interior nítido, barra lateral destacada y fondo de contraste claro',
    ],
  },
  {
    version: '1.24.2',
    date: '29 Nov 2026',
    title: 'Zoom fluido a 60fps con interpolación logarítmica y sincronización sin saltos',
    features: [
      'El zoom con Ctrl/Cmd + rueda o trackpad en Cronograma ahora utiliza interpolación exponencial logarítmica a 60fps mediante requestAnimationFrame para eliminar saltos bruscos',
      'Se aísla el render en liveDayWidth durante el gesto y se sincroniza scrollLeft en useLayoutEffect antes del repintado del navegador para eliminar parpadeos horizontales',
    ],
  },
  {
    version: '1.24.1',
    date: '29 Nov 2026',
    title: 'Etiquetas de ID con ancho uniforme, misma altura que la barra y micro-progreso',
    features: [
      'Las etiquetas de proyecto y tarea en Cronograma igualan la altura de las barras del diagrama (h-7) con ancho mínimo uniforme (56px) y micro-barra de progreso integrada',
      'Se aplica la misma alineación uniforme con micro-progreso en Planificación (h-6, min-w 56px)',
    ],
  },
  {
    version: '1.24.0',
    date: '29 Nov 2026',
    title: 'Atajo H para Historial, ordenación/agrupación por días y hints informativos',
    features: [
      'Se añade el atajo H para abrir Configuración/Historial directamente',
      'En Historial la fecha y hora pasan a ser la primera información visible de cada registro y se añade agrupación por días, orden ascendente/descendente y filtro por día',
      'Se aclara el conteo de tareas y proyectos de cada instantánea y se añaden tooltips informativos (hints) en Historial, Métricas, Configuración y Panel de Detalles',
    ],
  },
  {
    version: '1.23.0',
    date: '29 Nov 2026',
    title: 'Atajos de teclado rápidos de navegación (P, C, G, V, A)',
    features: [
      'Se añaden atajos de una sola tecla sin modificadores fuera de campos de texto: P para ir a Planificación, C para Cronograma, G para Configuración General, V para Configuración/Versiones y A para Configuración/Ayuda',
      'Se actualizan los tooltips de cabecera y la guía de Atajos en Ayuda',
    ],
  },
  {
    version: '1.22.5',
    date: '29 Nov 2026',
    title: 'Atenuar barras no relacionadas solo al seleccionar y no en hover',
    features: [
      'Al pasar el ratón por las filas o barras del Cronograma las demás tareas y flechas mantienen su visibilidad completa',
      'El atenuado de barras y flechas no relacionadas ahora se activa únicamente al seleccionar una tarea/hito o una flecha de dependencia',
    ],
  },
  {
    version: '1.22.4',
    date: '28 Nov 2026',
    title: 'Desmarcar por defecto la reprogramación automática de sucesoras',
    features: [
      'La casilla de reprogramación automática de sucesoras aparece desmarcada por defecto tanto en el panel lateral de Detalles como en el modal de edición de tareas',
    ],
  },
  {
    version: '1.22.3',
    date: '28 Nov 2026',
    title: 'Aplicar cambios al instante en el panel de Detalles sin botón Guardar',
    features: [
      'Todos los campos de tareas e hitos en el panel lateral de Detalles (nombre, notas, tipo, proyecto, equipo, color, plataforma, release, alerta, fechas, duración, progreso y predecesoras) se guardan automáticamente al editarse',
      'Se elimina el botón manual Guardar Cambios del panel de Detalles',
    ],
  },
  {
    version: '1.22.2',
    date: '28 Nov 2026',
    title: 'Respetar color individual de tareas e hitos en Planificación',
    features: [
      'Los badges de ID de tareas e hitos en Planificación ahora usan el color efectivo de cada tarea/hito (getItemEffectiveColor) en lugar del color del proyecto padre, manteniéndose sincronizados con Cronograma',
    ],
  },
  {
    version: '1.22.1',
    date: '28 Nov 2026',
    title: 'Sacar tipo, equipo, color y metadatos fuera de Fechas y progreso',
    features: [
      'En el panel lateral de detalles de tarea/hito se muestran directamente Tipo, Proyecto, Equipo/Responsable, selector de color, Plataforma, Release y Nivel de Alerta fuera del bloque desplegable Fechas y progreso',
      'El bloque Fechas y progreso queda dedicado únicamente a fechas, duración, progreso y holgura libre',
    ],
  },
  {
    version: '1.22.0',
    date: '28 Nov 2026',
    title: 'Persistencia de estado al cambiar entre páginas',
    features: [
      'Cronograma y Planificación recuerdan automáticamente su estructura (nodos colapsados, ancho del panel dividido, pestaña activa y enfoque)',
      'Se conservan la búsqueda, exclusión, filtros activos, filtro guardado seleccionado y selección múltiple al ir y volver entre vistas',
      'Se restaura la posición de scroll horizontal y vertical en cada vista (y en Historial y Ayuda) durante la sesión',
    ],
  },
  {
    version: '1.21.3',
    date: '28 Nov 2026',
    title: 'Expansión prioritaria del nombre y tope exacto en el separador de Cronograma',
    features: [
      'Al arrastrar o hacer doble clic en el separador de Cronograma, la columna de nombre se expande con prioridad revelando progresivamente los nombres completos hasta que todos son visibles íntegramente',
      'El separador hace tope exactamente cuando todos los nombres y columnas visibles caben completos sin espacio sobrante a la derecha',
    ],
  },
  {
    version: '1.21.2',
    date: '28 Nov 2026',
    title: 'Mantener fondo oscuro al seleccionar una Release en Planificación',
    features: [
      'Corregido el estilo de selección de filas Release en Planificación para conservar el fondo oscuro de alto contraste (#1C1C18) con anillo índigo en lugar de ponerse blanca (bg-indigo-50/80)',
    ],
  },
  {
    version: '1.21.1',
    date: '28 Nov 2026',
    title: 'Doble clic en separador de Cronograma para expandir/restaurar panel izquierdo',
    features: [
      'Añadido doble clic en el separador de paneles del Cronograma para expandir el panel izquierdo a todo el ancho disponible manteniendo el separador visible',
      'Un segundo doble clic restaura suavemente el ancho anterior donde estaba el separador',
    ],
  },
  {
    version: '1.21.0',
    date: '28 Nov 2026',
    title: 'Undo/Redo completo para columnas, layout y releases',
    features: [
      'Ampliado PlanHistoryEntry.snapshot para guardar y restaurar releases y el layout de columnas de Planificación (orden, visibilidad, anchos y preset activo)',
      'Registrados en Undo/Redo todos los cambios de columnas: mover/reordenar arrastrando (con animación FLIP al deshacer), ocultar/mostrar, mostrar todas, redimensionar, doble clic expandir/restaurar y aplicar presets',
      'Registrados en Undo/Redo los cambios del catálogo de Releases y añadidos badges en el historial',
    ],
  },
  {
    version: '1.20.0',
    date: '28 Nov 2026',
    title: 'Arrastrar y soltar elementos en Planificación',
    features: [
      'Añadido drag-and-drop con tirador (GripVertical) para reordenar tareas/hitos y moverlos entre proyectos en Planificación',
      'Arrastra proyectos para reordenarlos dentro de su Release o soltarlos sobre otra Release para reasignarlos',
      'Animación FLIP vertical suave al soltar e indicadores visuales de destino (antes/después/dentro)',
    ],
  },
  {
    version: '1.19.6',
    date: '28 Nov 2026',
    title: 'Release de solo lectura en Planificación',
    features: [
      'Desactivada la edición inline del nombre de la Release en la tabla de Planificación para evitar abrir un editor accidental al hacer clic',
    ],
  },
  {
    version: '1.19.5',
    date: '28 Nov 2026',
    title: 'Jerarquía visual estilo Cronograma en Planificación',
    features: [
      'Añadidas líneas conectoras de árbol continuas en el color de cada proyecto (├ intermedias y └ en la última tarea) en la tabla de Planificación',
      'Añadido badge coloreado con el código de tarea/hito (p. ej. P3T1, con rombo en hitos y etiqueta EXT si es externo) igual que en Cronograma',
    ],
  },
  {
    version: '1.19.4',
    date: '28 Nov 2026',
    title: 'Animación de desplazamiento al reordenar columnas',
    features: [
      'Añadida animación FLIP horizontal exacta al arrastrar y soltar columnas en Planificación (cabecera y todas las celdas sincronizadas)',
      'La columna movida se desliza por encima con resaltado sutil mientras las columnas intermedias se apartan en dirección opuesta',
      'Indicador direccional de inserción (borde izquierdo o derecho) según el sentido del arrastre',
    ],
  },
  {
    version: '1.19.3',
    date: '28 Nov 2026',
    title: 'Desplazamiento exacto hacia la posición Y del padre al expandir/colapsar',
    features: [
      'Calculado --anim-delta-y exacto ((parentRowIndex - rowIndex) * ROW_HEIGHT) para cada fila y barra del timeline en Cronograma de modo que todos los hijos se desplacen limpiamente hasta detrás de su padre sin huecos ni solapamientos',
      'Elevado z-index de cabeceras Release y ajustado desplazamiento proporcional en Planificación',
    ],
  },
  {
    version: '1.19.2',
    date: '28 Nov 2026',
    title: 'Animación de expand/collapse con desplazamiento real hacia el elemento padre',
    features: [
      'Las filas hijas ahora se deslizan hacia arriba con scaleY y transform-origin superior metiéndose bajo la cabecera padre (z-index escalonado Release > Proyecto > Tarea) al colapsar, y emergen en cascada desde el padre al expandir en Cronograma y Planificación',
    ],
  },
  {
    version: '1.19.1',
    date: '28 Nov 2026',
    title: 'Columna ID opcional (oculta por defecto) y eliminación de Jerarquía en Planificación',
    features: [
      'Movida la columna ID (displayId) a CRONO_COLUMNS como columna seleccionable, redimensionable y oculta por defecto en Planificación',
      'Eliminada la columna redundante Jerarquía (duplicada con Tipo y el árbol visual)',
      'Franja lateral de color de proyecto movida a la fila para mantenerse visible aunque ID esté oculta',
    ],
  },
  {
    version: '1.19.0',
    date: '28 Nov 2026',
    title: 'Cabeceras interactivas en Planificación y panel de Detalles simplificado',
    features: [
      'Doble clic en cualquier parte de la cabecera de columna en Planificación para expandir al texto completo y restaurar',
      'Menú contextual con clic derecho en cabeceras de columna para mostrar/ocultar columnas sincronizando automáticamente el filtro guardado activo',
      'Panel de Detalles simplificado con Descripción inmediatamente tras el Nombre y secciones expandibles para Fechas/Progreso y Predecesoras',
    ],
  },
  {
    version: '1.18.4',
    date: '28 Nov 2026',
    title: 'Rollup automático con subtareas ocultas, desplegable de notas y código de ticket',
    features: [
      'Activado el rollup de Notas de subtareas, Seguimiento y Etiquetas siempre que las subtareas del proyecto estén ocultas (por filtro o por colapso manual)',
      'Desplegable colapsado por defecto con chevron animado para Notas de subtareas',
      'Uso automático del código de ticket (HDEV-..., HUAT-..., DIGI-...) en lugar del código P1T2 cuando existe en el nombre de la tarea',
    ],
  },
  {
    version: '1.18.3',
    date: '28 Nov 2026',
    title: 'Ajuste multilínea automático al reducir el ancho de columnas en Planificación',
    features: [
      'EditableReportTextCell renderiza texto con whitespace-pre-wrap y break-words en modo lectura y cambia a textarea al editar para no truncar al estrechar columnas',
      'Eliminados truncate, whitespace-nowrap y line-clamp-2 en Nombre, Proyecto, Equipo, Dependencia, Cumplimiento y Seguimiento',
      'Ancho mínimo de redimensionamiento reducido a 48px',
    ],
  },
  {
    version: '1.18.2',
    date: '28 Nov 2026',
    title: 'Reducir a la mitad el tiempo de animación expand/collapse en Cronograma y Planificación',
    features: [
      'Duraciones de keyframes CSS y transiciones de filas/chevrons reducidas al 50% (140ms/130ms/120ms/100ms) en Cronograma y Planificación',
      'Timers de sincronización de expansión y colapso ajustados a 145ms/150ms/120ms',
    ],
  },
  {
    version: '1.18.1',
    date: '28 Nov 2026',
    title: 'Doble clic en separador de columna para expandir al texto completo y restaurar',
    features: [
      'Al hacer doble clic en el separador de cualquier columna en Planificación se calcula y aplica el ancho completo para ver todo el texto sin truncar (hasta 960px)',
      'Un segundo doble clic restaura exactamente el tamaño anterior',
      'Evitada interferencia de mouseup sin arrastre con el toggle de doble clic',
    ],
  },
  {
    version: '1.18.0',
    date: '28 Nov 2026',
    title: 'Soporte completo de etiquetas (tags) con autocompletado y filtro',
    features: [
      'Nuevo campo opcional tags en proyectos, tareas e hitos con normalización sin duplicados, sanitización JSON, diffs en Historial y exportación Excel',
      'Componente reutilizable TagInput con pills #etiqueta y autocompletado en Planificación (columna opcional Etiquetas con rollup en proyectos), RightSidePanel y Paso 1 del Wizard',
      'Filtro por etiqueta integrado en SearchFilterBar para Planificación y Cronograma (compatible con filtros guardados y barra inferior sticky)',
    ],
  },
  {
    version: '1.17.4',
    date: '28 Nov 2026',
    title: 'Añadir campo Descripción en el Paso 1 del asistente de proyectos',
    features: [
      'Nuevo campo opcional Descripción en la primera pantalla del ProjectWizardModal',
      'Se persiste al crear el proyecto y se muestra en el Paso 3 de resumen si se rellena',
    ],
  },
  {
    version: '1.17.3',
    date: '28 Nov 2026',
    title: 'Corregir asignación indebida de release en proyectos creados sin release',
    features: [
      'Evitado que effectiveProjects y la carga desde localStorage sobrescriban proyectos con releaseId vacío con la primera release disponible',
      'Los proyectos creados con Sin release se mantienen correctamente en Sin Release tras crearlos y al recargar la página',
    ],
  },
  {
    version: '1.17.2',
    date: '28 Nov 2026',
    title: 'Ordenar panel de filtros: filtro Equipo, sin No contiene y Columnas colapsadas',
    features: [
      'Eliminado el campo No contiene del panel de búsqueda avanzada',
      'Añadido selector de Equipo en Planificación y Cronograma (integrado también en filtros guardados y barra inferior)',
      'Sección de Columnas visibles colapsada por defecto con despliegue animado al hacer clic',
    ],
  },
  {
    version: '1.17.1',
    date: '28 Nov 2026',
    title: 'Estilo y animación de expand/collapse en Planificación igual que Cronograma',
    features: [
      'Chevron rotatorio de 240ms cubic-bezier(0.22,1,0.36,1) y animaciones suaves de expansión/colapso de filas en Planificación',
      'Jerarquía visual clara idéntica a Cronograma con cabeceras oscuras para Releases, borde lateral y badge de color por Proyecto, e indentación con conector └ para tareas e hitos',
    ],
  },
  {
    version: '1.17.0',
    date: '28 Nov 2026',
    title: 'Bitácora de seguimiento por comentarios con rollup en proyectos',
    features: [
      'Nuevo campo Seguimiento (hilo cronológico de comentarios) en proyectos, tareas e hitos con actualización atómica opcional de Nivel de Alerta y Progreso %',
      'Drawer rápido y columna Seguimiento en Planificación + badge 💬 en Cronograma y sección integrada en RightSidePanel',
      'Agregación automática (rollup) de seguimiento y notas de subtareas en la fila del proyecto al filtrar por Tipo: Proyecto y en la exportación Excel',
    ],
  },
  {
    version: '1.16.0',
    date: '28 Nov 2026',
    title: 'Plegado jerárquico y expansión bajo demanda (+N) de Releases y Proyectos en Planificación',
    features: [
      'Añade chevron de colapso/expansión en filas de Release y Proyecto en Planificación (colapsar oculta siempre todos los descendientes)',
      'Muestra píldoras +N proyectos / +N subtareas en resultados filtrados para desplegar hijos ocultos como contexto sin perder el filtro',
      'Marca las filas de contexto visualmente (borde índigo + etiqueta contexto) y muestra el contador +N de contexto en la barra inferior sticky',
    ],
  },
  {
    version: '1.15.2',
    date: '28 Nov 2026',
    title: 'Barra inferior sticky con parámetros de filtro activos (sin columnas) en Planificación',
    features: [
      'Añade overflow-hidden a los contenedores flex en vista Planificación para garantizar barra inferior y scroll horizontal siempre fijos',
      'Muestra en la barra inferior sticky todos los parámetros de filtro activos (Contiene, No contiene, En, Tipo, Plat., Alerta, Release, + Subtareas) con cierre individual y botón Limpiar, excluyendo columnas',
    ],
  },
  {
    version: '1.15.1',
    date: '28 Nov 2026',
    title: 'Barra inferior y scroll horizontal fijos (sticky) en Planificación',
    features: [
      'Fija el contenedor raíz de App a h-screen overflow-hidden en la vista Planificación para que la tabla haga scroll interno, manteniendo siempre fijos la cabecera, la barra de scroll horizontal y la barra inferior de estado (sticky bottom-0)',
    ],
  },
  {
    version: '1.15.0',
    date: '28 Nov 2026',
    title: 'Tabla de Planificación a pantalla completa con barra única compacta',
    features: [
      'Elimina márgenes exteriores y borde de tarjeta en la vista Planificación para ocupar el 100% del ancho y alto disponibles',
      'Fusiona cabecera, pestaña y barra de filtros en una única barra compacta (~120px más de filas visibles)',
      'Expande la tabla horizontalmente (min-w-full w-max) y compacta la barra de estado inferior',
    ],
  },
  {
    version: '1.14.0',
    date: '27 Nov 2026',
    title: 'Limpieza de barras: elimina botones redundantes Guardar filtro, Filtros guardados y Formato: Completo',
    features: [
      'Elimina el botón redundante Guardar filtro de Cronograma',
      'Elimina los desplegables redundantes Filtros guardados y Formato: Completo de Planificación',
      'Centraliza la selección de columnas, creación y edición de filtros guardados en el panel unificado estilo Gmail y sus píldoras',
    ],
  },
  {
    version: '1.13.4',
    date: '27 Nov 2026',
    title: 'Mejora de margen y posición del badge junto al icono de opciones de búsqueda',
    features: [
      'Añade mayor margen derecho en la píldora de búsqueda y coloca el badge contador en línea al lado del icono de filtros sin solaparlo',
    ],
  },
  {
    version: '1.13.3',
    date: '27 Nov 2026',
    title: 'Ajuste dinámico de altura del panel de búsqueda al viewport disponible',
    features: [
      'Calcula dinámicamente maxHeight según el espacio real bajo la barra de búsqueda (window.innerHeight - rect.bottom - 16px) para que el pie con Crear filtro y Actualizar nunca quede fuera de la ventana en Planificación ni Cronograma',
    ],
  },
  {
    version: '1.13.2',
    date: '27 Nov 2026',
    title: 'Pie fijo en panel de búsqueda estilo Gmail para que Crear filtro y Actualizar sean siempre visibles',
    features: [
      'Limita la altura del panel avanzado con scroll interno en el cuerpo de criterios',
      'Mantiene fija la cabecera y la barra inferior con Restablecer, Actualizar, Crear filtro y Buscar en cualquier tamaño de pantalla',
    ],
  },
  {
    version: '1.13.1',
    date: '27 Nov 2026',
    title: 'Limpieza de archivo temporal de test',
    features: [
      'Elimina archivo temporal de bundle SSR en tests/',
    ],
  },
  {
    version: '1.13.0',
    date: '27 Nov 2026',
    title: 'Buscador unificado estilo Gmail con filtros avanzados, exclusión, columnas y edición completa de filtros guardados',
    features: [
      'Píldora única de búsqueda estilo Gmail con panel desplegable de criterios completos (Contiene, No contiene, campos, tipo, plataforma, alerta, release y subtareas)',
      'Selector de columnas visibles integrado en el panel de Planificación',
      'Pills de filtros guardados con aplicación en 1 clic y edición completa (texto, exclusión, criterios y columnas) mediante lápiz',
      'Chips removibles de filtros activos en Cronograma y Planificación',
    ],
  },
  {
    version: '1.12.5',
    date: '27 Nov 2026',
    title: 'Actualizar guía de Ayuda con las nuevas funcionalidades',
    features: [
      'Añade sección 10 sobre Planificación, Wizard de proyectos (QG5 y presets DIGI/ARQ/QA), clic derecho contextual, enfoque multi-proyecto, filtros unificados y auto-ajuste de columnas',
      'Actualiza las secciones de Configuración, Exportación JSON (Cmd/Ctrl+S) y Ajustar Zoom con Modo Enfoque',
    ],
  },
  {
    version: '1.12.4',
    date: '27 Nov 2026',
    title: 'Selector directo de columnas al guardar filtros y perfiles',
    features: [
      'Añade selector de columnas directamente dentro del menú Filtros guardados al guardar con columnas actuales',
      'Mantiene siempre visible la barra Guardar perfil de columnas tanto en la pestaña Formatos como en Columnas',
    ],
  },
  {
    version: '1.12.3',
    date: '27 Nov 2026',
    title: 'Scroll aislado en Ayuda, pestaña Planificación y Catálogo Releases en Configuración',
    features: [
      'Corrige el scroll de la página de Ayuda dentro del modal de Configuración (overflow-y-auto, overscroll-contain y bloqueo de scroll del body)',
      'Renombra la pestaña y página de informes a Planificación',
      'Mueve el acceso al Catálogo de Releases al panel de Configuración eliminando la subpestaña duplicada',
    ],
  },
  {
    version: '1.12.2',
    date: '27 Nov 2026',
    title: 'Atajo Cmd/Ctrl+S para exportar JSON',
    features: [
      'Intercepta Cmd+S / Ctrl+S globalmente para exportar el cronograma en formato JSON en lugar del diálogo del navegador',
      'Actualiza el tooltip del botón de exportar JSON con el atajo Cmd/Ctrl+S',
    ],
  },
  {
    version: '1.12.1',
    date: '27 Nov 2026',
    title: 'Mover página de Ayuda al panel de Configuración',
    features: [
      'Mueve la guía de Ayuda como categoría dedicada dentro del panel de Configuración',
      'Elimina la pestaña Ayuda de la barra superior dejando solo Cronograma e Informes',
    ],
  },
  {
    version: '1.12.0',
    date: '27 Nov 2026',
    title: 'Wizard de proyectos, enfoque multi-proyecto, formato+columnas unificado y filtros guardados en barra',
    features: [
      'Añade Wizard guiado de 3 pasos para crear proyectos con subtareas en el Informe de Planificación con límite QG5 automático, inicio Hoy/Otra fecha y presets DIGI (MC), ARQ (ARQ) y QA (QA)',
      'Añade enfoque en uno o más proyectos desde el clic derecho y barra de enfoque en el Informe de Planificación',
      'Unifica los botones de Formato y Columnas en un único selector con pestañas Formatos y Columnas',
      'Mueve Filtros guardados dentro de la barra de búsqueda/filtros tanto en Informe de Planificación como en Cronograma',
    ],
  },
  {
    version: '1.11.32',
    date: '27 Nov 2026',
    title: 'Menú contextual clic derecho para crear elementos en Informe de Planificación',
    features: [
      'Añade menú contextual con clic derecho sobre filas de Release, Proyecto, Tarea o Hito en el Informe de Planificación',
      'Permite crear nueva tarea en el proyecto, nuevo hito en el proyecto, nuevo proyecto en la release y nuevo hito externo directamente desde la tabla',
      'Abre automáticamente el panel de detalles del nuevo elemento creado',
    ],
  },
  {
    version: '1.11.31',
    date: '27 Nov 2026',
    title: 'Ancho mínimo automático de columnas en Informe de Planificación',
    features: [
      'Calcula por defecto el ancho mínimo óptimo de cada columna según su contenido y cabecera sin desperdiciar espacio horizontal',
      'Usa w-max en las tablas del informe para respetar exactamente los anchos ajustados',
      'Permite doble clic en el divisor de cualquier columna para restablecerla al ancho auto-ajustado',
    ],
  },
  {
    version: '1.11.30',
    date: '27 Nov 2026',
    title: 'Acceso directo al panel de configuración',
    features: [
      'Elimina el popup desplegable del botón superior derecho y abre directamente el panel de Configuración',
      'Mueve el botón Recargar app al pie de la barra lateral de Configuración',
    ],
  },
  {
    version: '1.11.29',
    date: '27 Nov 2026',
    title: 'Barra de búsqueda y filtros unificada',
    features: [
      'Unifica la barra de búsqueda y filtros entre Cronograma e Informe de Planificación con SearchFilterBar sin duplicados',
      'Añade selector de campos de búsqueda (En: ...) y casilla Subtareas al Informe de Planificación',
      'Añade filtros de Tipo y Release al Cronograma',
    ],
  },
  {
    version: '1.11.28',
    date: '27 Nov 2026',
    title: 'Ajustar zoom respetando el modo enfoque',
    features: [
      'Ajustar zoom maximiza ahora el proyecto, release o tarea enfocados cuando el modo enfoque está activo',
      'Sincroniza el origen temporal del canvas para desplazar exactamente al elemento enfocado',
      'Actualiza el tooltip y notificación del botón Ajustar zoom según el enfoque activo',
    ],
  },
  {
    version: '1.11.27',
    date: '26 Nov 2026',
    title: 'Rediseño de Configuración estilo macOS, limpieza de Releases y Ayuda en barra principal',
    features: [
      'Eliminadas opciones redundantes de ocultar/mostrar release en ReleasesModal',
      'Rediseñado SettingsModal con barra lateral izquierda de categorías (General, Releases, Historial y Versiones/Changelog) y panel derecho de detalle',
      'Movida la página de Ayuda al selector principal junto a Cronograma e Informes',
    ],
  },
  {
    version: '1.11.26',
    date: '26 Nov 2026',
    title: 'Comparación de hasta 2 commits y subpestañas en Cambios (Del elemento / Commits)',
    features: [
      'Permitida la activación de hasta 2 botones de comparación entre commits distintos mostrando el diff directo A -> B y deshabilitando un 3.º',
      'Reorganizadas las pestañas del RightSidePanel en Detalles, Cambios (con subpestañas Del elemento y Commits) y Conflictos',
    ],
  },
  {
    version: '1.11.25',
    date: '26 Nov 2026',
    title: 'Vista agrupada en Historial de Cambios y pestaña Cambios en panel derecho',
    features: [
      'Añadida vista Agrupado (Release -> Proyecto -> Tarea/Hito) en PlanHistoryPage con resumen neto por campo y cronología desplegable con restauración',
      'Añadida pestaña Cambios en RightSidePanel mostrando los cambios agrupados del elemento seleccionado y sus hijos',
    ],
  },
  {
    version: '1.11.24',
    date: '24 Nov 2026',
    title: 'Hitos externos independientes por defecto, checkbox en panel derecho y retirada de TaskFormModal',
    features: [
      'Retirado TaskFormModal de App.tsx creando tareas e hitos directamente en el panel derecho',
      'Los hitos nuevos nacen externos por defecto sin proyecto ni release y se agrupan en sección independiente Hitos Externos',
      'Añadido checkbox Hito externo en RightSidePanel y botón rápido + Nuevo Hito',
    ],
  },
  {
    version: '1.11.23',
    date: '24 Nov 2026',
    title: 'Dependencias visuales por puerto (FS/FF/SS/SF) sin desplazar fechas',
    features: [
      'Mapeado automático de puerto origen/destino en barras del cronograma a FS, FF, SS o SF',
      'Bloqueo preventivo con aviso y sugerencia cuando la dependencia implicaría mover fechas de la tarea destino',
    ],
  },
  {
    version: '1.11.22',
    date: '24 Nov 2026',
    title: 'Jerarquía Rail + Banda Dual y animación fluida al colapsar proyectos',
    features: [
      'Aplicada Propuesta 3 (rail de árbol izquierdo, tinte dual WBS+Cronograma y cierre inferior del grupo por color de proyecto)',
      'Actualizada animación de colapsar/expandir a acordeón fluido de 280ms sincronizado en WBS y Cronograma',
    ],
  },
  {
    version: '1.11.21',
    date: '24 Nov 2026',
    title: 'Generar URL automática para elementos DIGI, HDEV y HUAT',
    features: [
      'Añadido campo url autogenerado para elementos cuyo nombre comienza por DIGI-, HDEV- o HUAT- apuntando a https://hdev.bancsabadell.com/browse/<ID>',
      'Mostrado enlace clicable en detalles del RightSidePanel y opción Abrir enlace en menú contextual derecho',
    ],
  },
  {
    version: '1.11.20',
    date: '24 Nov 2026',
    title: 'Corregir z-index de barra de herramientas del Cronograma sobre cabecera WBS',
    features: [
      'Subido z-index de cronograma-toolbar de z-30 a z-40 para evitar que el botón de columnas y cabecera WBS se superpongan a los menús desplegables de filtro',
    ],
  },
  {
    version: '1.11.19',
    date: '24 Nov 2026',
    title: 'Añadir checkboxes de Subtareas y Predecesoras en barra de filtros del Cronograma',
    features: [
      'Añadido checkbox Subtareas (desactivado por defecto) para controlar la visibilidad de subtareas no coincidentes de proyectos filtrados',
      'Añadido checkbox Predecesoras (excluido por defecto) para incluir opcionalmente el texto y código de las tareas predecesoras en la búsqueda',
    ],
  },
  {
    version: '1.11.18',
    date: '24 Nov 2026',
    title: 'Añadir filtros guardados con formato de columnas específico en Informe Planificación',
    features: [
      'Permitido guardar filtros combinados con formato y orden de columnas específico',
      'Añadido renombrado, edición de formato vinculado y eliminación de filtros guardados en Informe Planificación',
    ],
  },
  {
    version: '1.11.17',
    date: '23 Nov 2026',
    title: 'Simplificar formatos con orden de columnas, añadir filtro por tipo y ajustar selector Plat.',
    features: [
      'Eliminados presets predeterminados dejando solo Completo',
      'Guardado y restaurado del orden de columnas por formato',
      'Añadido filtro por Tipo junto al buscador en Informe Planificación',
      'Renombrado selector de plataforma a Plat. sin opción Todas',
    ],
  },
  {
    version: '1.11.16',
    date: '23 Nov 2026',
    title: 'Eliminar Código WBS, simplificar formatos predeterminados y permitir renombrado',
    features: [
      'Eliminada columna redundante Código WBS en informe y exportación Excel',
      'Conservados solo formatos predeterminados Completo y Resumen Ejecutivo',
      'Añadida edición y renombrado interactivo de formatos con persistencia local',
    ],
  },
  {
    version: '1.11.15',
    date: '23 Nov 2026',
    title: 'Sincronización por pestaña y actualización de presets de formato en Informes',
    features: [
      'Sincroniza el preset activo por pestaña evitando desajustes al alternar entre Cronograma y Releases',
      'Actualiza presets personalizados existentes al guardar con el mismo nombre',
      'Muestra tooltip con nombre completo del formato activo y añade verificación ampliada en suite de tests',
    ],
  },
  {
    version: '1.11.14',
    date: '23 Nov 2026',
    title: 'Selector de formatos y presets de columnas en Informe Planificación',
    features: [
      'Añade selector de formatos predeterminados y personalizados para columnas visibles en Informe Planificación',
      'Permite guardar y nombrar presets de configuración de columnas con persistencia en localStorage',
      'Permite alternar instantáneamente entre vistas y formatos',
    ],
  },
  {
    version: '1.11.13',
    date: '23 Nov 2026',
    title: 'Unificar fila única por tarea en informe Cronograma Completo',
    features: [
      'Consolida tareas con múltiples dependencias en 1 sola fila en Cronograma Completo y Excel',
      'Agrupa dependencias con badges en la misma celda de la tabla',
      'Elimina subfilas redundantes manteniendo paridad 1:1 con la vista Cronograma',
    ],
  },
  {
    version: '1.11.12',
    date: '23 Nov 2026',
    title: 'ID único para proyectos y tareas (P1, T1, P1T1), badge coloreado en tabla y columna ID en Informes',
    features: [
      'Añadido taskIndex estable y displayId único (P1, T1, P1T1) en motor y creación de tareas',
      'Etiqueta coloreada con el ID de cada tarea en la tabla del cronograma con el mismo estilo que los proyectos',
      'Reemplazada la columna # por la columna ID en las 3 pestañas de Informes',
    ],
  },
  {
    version: '1.11.11',
    date: '23 Nov 2026',
    title: 'Eliminado botón redundante Volver al Gantt en Informes',
    features: [
      'Eliminado el botón Volver al Gantt de la cabecera de Informes al existir ya el selector principal Cronograma | Informes en la barra superior',
    ],
  },
  {
    version: '1.11.10',
    date: '23 Nov 2026',
    title: 'Columnas Nivel de Alerta y Notas en Cronograma Completo y reordenación drag-and-drop',
    features: [
      'Añadidas las columnas editables Nivel de Alerta y Notas / Descripción al informe Cronograma Completo y exportación Excel',
      'Soporte de reordenación de columnas mediante arrastrar y soltar encabezados en las 3 pestañas de Informes con persistencia en localStorage',
    ],
  },
  {
    version: '1.11.9',
    date: '23 Nov 2026',
    title: 'Detalle completo de proyectos en el RightSidePanel',
    features: [
      'Añadido soporte completo para proyectos en el panel lateral derecho con cabecera de badges, edición de nombre, color, release, plataforma y nivel de alerta, métricas de tareas/hitos/equipos y listado clicable de tareas e hitos hijos',
    ],
  },
  {
    version: '1.11.8',
    date: '23 Nov 2026',
    title: 'Selector principal Cronograma | Informes y botones Importar/Exportar a la derecha',
    features: [
      'Creado selector segmentado de páginas principales al mismo nivel (Cronograma | Informes) en la cabecera',
      'Movidos los botones de Importar y Exportar a la derecha de la misma barra superior',
    ],
  },
  {
    version: '1.11.7',
    date: '23 Nov 2026',
    title: 'Abrir RightSidePanel con detalles al seleccionar filas en Informes',
    features: [
      'Al seleccionar una tarea, proyecto o release en cualquiera de las 3 pestañas de Informes se abre el panel derecho en la pestaña Detalles mostrando el elemento seleccionado y resaltando la fila',
    ],
  },
  {
    version: '1.11.6',
    date: '23 Nov 2026',
    title: 'Ocultar automáticamente el RightSidePanel al clicar fuera',
    features: [
      'El panel lateral derecho se oculta al hacer clic en áreas de la pantalla que no requieren su visibilidad, manteniéndose abierto al interactuar con el propio panel, botones de toggle/conflictos, filas/barras seleccionables y diálogos',
    ],
  },
  {
    version: '1.11.5',
    date: '23 Nov 2026',
    title: 'Columna Equipo en informes Cronograma Completo y Resumen Proyectos',
    features: [
      'Añadida columna configurable y redimensionable Equipo en las pestañas 1 (Cronograma Completo, editable inline por tarea) y 2 (Resumen Proyectos, equipos agregados del proyecto) además de la exportación Excel y búsqueda',
    ],
  },
  {
    version: '1.11.4',
    date: '23 Nov 2026',
    title: 'Cajas de descripción redimensionables y conservación de filtros al seleccionar',
    features: [
      'Las cajas de texto de descripción y notas en panel derecho, modal de tarea e inspector de proyecto ahora son redimensionables verticalmente (resize-y)',
      'Seleccionar un proyecto o tarea filtrada para ver sus detalles en el panel derecho ya no limpia los filtros activos de búsqueda, plataforma o alerta',
    ],
  },
  {
    version: '1.11.3',
    date: '23 Nov 2026',
    title: 'Nivel de alerta en tareas y selección desde tabla en panel de detalle',
    features: [
      'Soporte de alertLevel (0-3) en tareas e hitos desde el panel derecho, modal de tarea, tabla y cronograma completo',
      'Clicar proyectos o tareas en la tabla selecciona el elemento y actualiza el panel de detalle derecho igual que desde el cronograma',
    ],
  },
  {
    version: '1.11.2',
    date: '23 Nov 2026',
    title: 'Creación de tareas y proyectos sin release desde la barra inferior',
    features: [
      'El botón + Nuevo Proyecto de la barra inferior ahora inicia sin release seleccionada (opción Sin release) y crea proyectos fuera de releases',
      'El botón + Nueva Tarea de la barra inferior crea tareas directamente sin ninguna release asociada mediante handleCreateUnassignedTask',
    ],
  },
  {
    version: '1.11.1',
    date: '23 Nov 2026',
    title: 'Edición directa de la descripción existente en Resumen Proyectos',
    features: [
      'La celda de Descripción en Resumen Proyectos ahora carga el texto completo existente dentro del textarea editable en lugar de mostrarlo duplicado en solo lectura',
    ],
  },
  {
    version: '1.11.0',
    date: '23 Nov 2026',
    title: 'Informes con columnas configurables, redimensionables y edición directa',
    features: [
      'Añade selector de columnas visibles por pestaña en ReportsView persistido en localStorage',
      'Añade tiradores para redimensionar el ancho de cada columna en Cronograma Completo, Resumen Proyectos y Catálogo Releases',
      'Permite editar directamente textos, fechas, duraciones, holgura, progreso, plataformas, niveles de alerta y releases desde las tablas de informes',
    ],
  },
  {
    version: '1.10.23',
    date: '23 Nov 2026',
    title: 'Ghost apilado y movimiento sincronizado en arrastre múltiple',
    features: [
      'El ghost flotante muestra todas las tareas seleccionadas apiladas al arrastrar',
      'Las barras arrastradas en el cronograma siguen el cursor de forma inmediata sin retraso respecto a la tabla',
    ],
  },
  {
    version: '1.10.22',
    date: '22 Nov 2026',
    title: 'Arrastre múltiple de tareas seleccionadas',
    features: [
      'Permite seleccionar múltiples tareas con Cmd/Ctrl+Clic o Shift+Clic en tabla y cronograma y arrastrarlas juntas tanto en fechas como en orden vertical entre o dentro de proyectos',
    ],
  },
  {
    version: '1.10.21',
    date: '22 Nov 2026',
    title: 'Evitar re-animación de filas al soltar drag-and-drop',
    features: [
      'La transición de posición vertical (top/height) solo se aplica durante colapsado y expandido (isCollapseAnimating), evitando que la fila desplazada vuelva a moverse al soltar',
    ],
  },
  {
    version: '1.10.20',
    date: '22 Nov 2026',
    title: 'Animación de colapso/expansión más lenta (450ms) y posición fija sin salto de scroll',
    features: [
      'Se añade animación de colapso de 450ms tanto en filas de tabla como en barras del cronograma antes de ocultar los hijos y se ralentiza la expansión a 450ms',
      'Se fija la posición vertical de la barra colapsada mediante anclaje de scroll y espaciador inferior dinámico para evitar saltos al colapsar cerca del final',
    ],
  },
  {
    version: '1.10.19',
    date: '22 Nov 2026',
    title: 'Animación sincronizada en tabla al colapsar y expandir',
    features: [
      'Las filas de la tabla utilizan posicionamiento vertical con transición suave en top y altura del contenedor para deslizarse sincronizadas con el cronograma al colapsar o expandir',
    ],
  },
  {
    version: '1.10.18',
    date: '22 Nov 2026',
    title: 'Animación al colapsar y expandir releases y proyectos',
    features: [
      'Rotación suave del chevron en cabeceras de release y proyecto al colapsar o expandir',
      'Animación progresiva de entrada en filas y barras al expandir',
      'Desplazamiento vertical fluido en el cronograma al colapsar o expandir grupos',
    ],
  },
  {
    version: '1.10.17',
    date: '22 Nov 2026',
    title: 'Nuevo Proyecto sin borde, cabecera fija y barra de proyecto coloreada',
    features: [
      'El botón Nuevo Proyecto adopta el estilo sin borde en índigo y crea directamente el proyecto heredando la release padre',
      'Botón de configuración de columnas fijado a la izquierda del separador y eliminación de textos # / Orden y Nombre',
      'La barra de resumen de proyecto en el cronograma usa el mismo color asignado al proyecto en la tabla',
    ],
  },
  {
    version: '1.10.16',
    date: '22 Nov 2026',
    title: 'Botón Nueva Tarea sin borde, creación directa y limpieza de botones DIGI/SCR',
    features: [
      'El botón Nueva Tarea pasa a mostrarse sin borde y con texto coloreado en índigo',
      'Al hacer clic crea directamente una tarea heredando automáticamente el proyecto y la release padres',
      'Se eliminan los botones Tarea DIGI y Tarea SCR en proyectos vacíos dejando únicamente Nueva Tarea',
    ],
  },
  {
    version: '1.10.15',
    date: '22 Nov 2026',
    title: 'Animación estable sin parpadeos y arrastre vertical desde barras del cronograma',
    features: [
      'Se corrige la oscilación al intercambiar filas congelando las posiciones base (snapshot) al iniciar el arrastre en lugar de leer getBoundingClientRect() durante la transición CSS',
      'Se añade soporte para reordenar tareas, hitos y proyectos arrastrando verticalmente directamente desde sus barras en el cronograma',
    ],
  },
  {
    version: '1.10.14',
    date: '22 Nov 2026',
    title: 'Animación en vivo de intercambio en tabla y cronograma al arrastrar',
    features: [
      'Al arrastrar una tarea o proyecto también se desplaza su barra correspondiente en el cronograma',
      'Los elementos desplazados animan suavemente su posición (translateY con transition duration-200) para ocupar el lugar original del elemento arrastrado',
    ],
  },
  {
    version: '1.10.13',
    date: '22 Nov 2026',
    title: 'Checkbox de selección múltiple visible solo con Ctrl/Cmd+Clic',
    features: [
      'El checkbox de selección múltiple en filas de proyecto y tarea solo se muestra cuando el elemento está seleccionado mediante Ctrl/Cmd+Clic',
    ],
  },
  {
    version: '1.10.12',
    date: '22 Nov 2026',
    title: 'Evitar recorte de insignias en filas de proyecto y tarea',
    features: [
      'Permite que el contenedor del nombre de proyecto y tarea encoja (min-w-0 shrink) en reposo para que las insignias como \'X ítems\' o indicadores de hito nunca queden recortadas',
    ],
  },
  {
    version: '1.10.11',
    date: '22 Nov 2026',
    title: 'Menú contextual con clic derecho para acciones de proyecto/tarea y pie de proyecto simplificado',
    features: [
      'Se mueven los botones de acción de filas de proyecto y tarea a un menú contextual con clic derecho (wbs-context-menu) evitando solapamientos en Chrome',
      'Se deja únicamente el botón Nueva Tarea en el pie de proyecto heredando automáticamente proyecto y release padres',
    ],
  },
  {
    version: '1.10.10',
    date: '22 Nov 2026',
    title: 'Eliminación de botones chevron redundantes en proyectos y tareas',
    features: [
      'Se eliminan las flechas arriba/abajo redundantes en las filas de proyectos y tareas manteniendo el asa de arrastre flotante GripVertical',
    ],
  },
  {
    version: '1.10.9',
    date: '22 Nov 2026',
    title: 'Arrastre visual flotante para filas de Proyecto',
    features: [
      'Se añade asa de arrastre y vista previa flotante siguiendo el puntero en las filas de proyecto',
      'Reordenamiento directo de proyectos dentro de la misma release mediante moveProject con indicador de destino antes/después',
    ],
  },
  {
    version: '1.10.8',
    date: '22 Nov 2026',
    title: 'Arrastre visual siguiendo el puntero y publicación automática determinística',
    features: [
      'Al arrastrar tareas en tabla WBS aparece una tarjeta flotante siguiendo el puntero y en el cronograma las barras se mueven 1:1 con silueta de encaje.',
      'Se añade flujo determinístico de publicación automática con Stop hook (.agents/hooks.json), regla AGENTS.md y script scripts/publish.mjs.',
    ],
  },
  {
    version: '1.10.7',
    date: '22 Nov 2026',
    title: 'Configuración de hitos en barra de cronograma y cierre universal de modales',
    features: [
      'Se mueve el botón de configuración de hitos de release visibles a la barra de herramientas del cronograma.',
      'Todas las ventanas modales se cierran ahora al hacer clic fuera o al pulsar la tecla Escape.',
    ],
  },
  {
    version: '1.10.6',
    date: '20 Nov 2026',
    title: 'Barra de release con color de proyecto y doble punta en cada extremo',
    features: [
      'La barra de release adopta el color de la barra de proyecto (#0C0C09 / zinc-200 en modo oscuro) y añade dos puntas en cada extremo para diferenciarla visualmente',
    ],
  },
  {
    version: '1.10.5',
    date: '20 Nov 2026',
    title: 'Barra de release en forma de corchete y versionado automático en pre-push',
    features: [
      'La barra de release adopta la misma forma de corchete que la barra de proyecto manteniendo su color índigo',
      'Se añade hook .githooks/pre-push y regla de workspace para exigir el incremento de versión en cada publicación a main',
    ],
  },
  {
    version: '1.10.4',
    date: '19 Nov 2026',
    title: 'Traslado del aviso de conflictos a la nueva pestaña Conflictos del panel lateral derecho',
    features: [
      'Se elimina el banner de conflictos sobre el diagrama y se traslada toda la lista de conflictos y el botón de reprogramación automática a una nueva pestaña Conflictos en el panel lateral derecho, accesible también desde un indicador compacto en la barra superior.',
    ],
  },
  {
    version: '1.10.3',
    date: '19 Nov 2026',
    title: 'Unificación de detalles y edición de tareas en el panel lateral derecho',
    features: [
      'La pestaña Detalles del panel lateral derecho integra ahora la edición completa de tareas e hitos (nombre, tipo, proyecto, equipo, color, plataforma, release, fechas, duración, progreso, dependencias y notas), evitando que se abra un modal/popover al editar una tarea existente.',
    ],
  },
  {
    version: '1.10.2',
    date: '19 Nov 2026',
    title: 'Visibilidad del tirador de progreso en barras de tareas',
    features: [
      'Se reubica el tirador de progreso en el borde inferior de la barra (clamp entre los bordes izquierdo y derecho) para evitar que quede oculto tras los puertos de dependencia y tiradores de redimensionamiento.',
    ],
  },
  {
    version: '1.10.1',
    date: '18 Nov 2026',
    title: 'Panel lateral derecho unificado con pestañas de Detalles (tarea, proyecto, release) y Commits',
    features: [
      'El panel lateral derecho incorpora las pestañas Detalles y Commits. Al hacer clic sobre una tarea, hito, proyecto o release en el cronograma se abre automáticamente la pestaña Detalles en el panel lateral en lugar de un popover flotante.',
    ],
  },
  {
    version: '1.10.0',
    date: '18 Nov 2026',
    title: 'Línea base visual sobre commits, calendario de días laborables y festivos, auto-planificación en 1 clic, progreso en barra y nombre completo sin solapamiento',
    features: [
      'Se implementa la comparación visual de Línea Base contra cualquier commit (con barra fantasma y desviación en días), el modo opcional de días laborables Lun-Vie con festivos configurables, la auto-planificación en 1 clic respetando bloqueos, el tirador de progreso directo en cada barra y la elevación z-50 del nombre completo en tabla.',
    ],
  },
  {
    version: '1.9.10',
    date: '18 Nov 2026',
    title: 'Ancho completo en pantallas grandes y barra de release limpia con hitos centrados de alta visibilidad',
    features: [
      'Se elimina el límite de 1920px para aprovechar todo el ancho de pantallas grandes. La barra de release muestra código, mes, fechas, duración tras la fecha de fin y progreso por encima de la barra sin icono, dejando los rombos de hitos centrados verticalmente y destacados en ámbar.',
    ],
  },
  {
    version: '1.9.9',
    date: '18 Nov 2026',
    title: 'Redimensionamiento de fecha de inicio en barras e historial de commits en panel lateral',
    features: [
      'Las barras de tareas permiten ajustar la fecha de inicio manteniendo fija la de fin desde su extremo izquierdo. Se añade además un historial de cambios basado en commits con comentario y un botón de panel lateral en la barra superior para consultar cada commit y sus diferencias.',
    ],
  },
  {
    version: '1.9.8',
    date: '18 Nov 2026',
    title: 'Scroll vertical con rueda del ratón, zoom con Ctrl/Cmd+rueda y desplegable de equipos con color consistente',
    features: [
      'La rueda del ratón realiza scroll vertical en el diagrama mientras que Ctrl/Cmd + rueda aplica zoom. Además, el campo Responsable/Rol en el modal de tarea muestra un desplegable con los equipos existentes y mantiene siempre el mismo color por defecto para cada equipo.',
    ],
  },
  {
    version: '1.9.7',
    date: '18 Nov 2026',
    title: 'Hitos de release visibles sobre la barra con tooltip de solo fecha y limpieza de botones duplicados en tabla',
    features: [
      'Los rombos de hitos de release ahora se renderizan por encima de la barra de release (z-30) mostrando únicamente la fecha al pasar el cursor, y se eliminan los 2 botones duplicados de la cabecera izquierda de la tabla.',
    ],
  },
  {
    version: '1.9.6',
    date: '14 Nov 2026',
    title: 'Holgura automática restringida a dependencias Fin-Inicio (FS)',
    features: [
      'La holgura libre automática solo se calcula y muestra en tareas que tienen sucesoras con dependencia Fin-Inicio (FS).',
    ],
  },
  {
    version: '1.9.5',
    date: '14 Nov 2026',
    title: 'Corrección de hooks en el modal de edición de tareas',
    features: [
      'Se corrige un error de orden de hooks de React en TaskFormModal al abrir la edición de tareas desde el estado cerrado.',
    ],
  },
  {
    version: '1.9.4',
    date: '14 Nov 2026',
    title: 'Selección múltiple para mover tareas y proyectos juntos y holgura automática visible en barras del cronograma',
    features: [
      'Se añade multiselección (checkbox, Cmd/Ctrl+Clic, Shift+Clic) en tabla y cronograma para arrastrar o desplazar múltiples tareas y proyectos juntos manteniendo fechas relativas, barra flotante de desplazamiento rápido (-7d/-1d/+1d/+7d) con protección de proyectos bloqueados, y visualización automática de la barra fantasma de holgura libre en tareas con sucesoras.',
    ],
  },
  {
    version: '1.9.3',
    date: '13 Nov 2026',
    title: 'Cálculo e indicación automática de holgura libre (Slack) dadas las tareas siguientes',
    features: [
      'Motor CPM calcula holgura libre exacta con sucesoras',
      'Indicador automático de holgura y tareas siguientes en tabla de cronograma',
      'Panel lateral con sucesoras directas y tarea límite',
      'Vista previa y ajuste en modal de edición',
    ],
  },
  {
    version: '1.9.2',
    date: '11 Nov 2026',
    title: 'Bloqueo de proyectos en el cronograma y aviso interactivo de desbloqueo',
    features: [
      'Bloqueo de proyectos en el cronograma: nuevo botón de candado directamente en cada fila de proyecto de la tabla WBS y en las propiedades del proyecto para protegerlo frente a movimientos o ediciones accidentales.',
      'Aviso automático para desbloquear: al intentar arrastrar barras o hitos en el diagrama, editar fechas/duración/holgura/nombres, reordenar tareas o modificar dependencias de un proyecto bloqueado, el cambio se detiene y salta una ventana modal que permite desbloquear el proyecto con un solo clic.',
    ],
    improvements: [
      'Indicador visual de bloqueo tanto en la fila del proyecto como en su barra resumen del diagrama Gantt.',
      'Protección contra cascada automática de fechas sobre tareas pertenecientes a proyectos bloqueados y registro en el Historial de Versiones.',
    ],
  },
  {
    version: '1.9.1',
    date: '09 Nov 2026',
    title: 'Filtros unificados de plataforma y alerta en todos los informes y nuevo formato con viñetas en Resumen Proyectos',
    isLatest: false,
    features: [
      'Filtros completos en todos los informes de plan: las 3 pestañas de informes («Cronograma Completo», «Resumen Proyectos» y «Catálogo Releases») incorporan los mismos controles interactivos que la tabla principal: filtro visual por plataforma (con iconos iOS y Android) y filtro por nivel de alerta (0 a 3 con indicadores por color), aplicados de forma coherente.',
      'Formato estructurado de descripción compuesta en Resumen Proyectos: la columna de descripción combina la descripción general del proyecto seguida de una línea en blanco y la lista de subtareas con viñetas en formato «* <nombre tarea> <descripción tarea>».',
    ],
    improvements: [
      'Badges indicadores del nivel de alerta en las filas de proyecto del informe «Cronograma Completo».',
      'Filtrado sincronizado en «Catálogo Releases» que filtra automáticamente aquellas releases asociadas a proyectos que coincidan con la plataforma o el nivel de alerta seleccionado.',
    ],
  },
  {
    version: '1.9.0',
    date: '08 Nov 2026',
    title: 'Campo Nivel de Alerta (0 a 3) en proyectos y filtrado multinivel en la barra de herramientas',
    isLatest: false,
    features: [
      'Nivel de Alerta (0 a 3) en proyectos: cada proyecto dispone de un nuevo atributo de nivel de alerta configurable (0 = Normal/Sin alerta, 1 = Baja, 2 = Media, 3 = Alta/Crítica), visible mediante un badge indicador en la fila del proyecto en la tabla WBS.',
      'Filtro por Nivel de Alerta en la barra del Cronograma: nuevo menú desplegable de filtro que permite aislar proyectos según su nivel de alerta (Todas, Nivel 0, Nivel 1, Nivel 2, Nivel 3) combinable simultáneamente con el filtro de plataforma y el buscador por texto.',
      'Columna Nivel de Alerta y descripciones compuestas en Informes de plan (Resumen Proyectos): la pestaña «Resumen Proyectos» tanto en pantalla como en la exportación Excel incluye la columna «Nivel de Alerta» y desglosa en la columna «Descripción» la descripción del proyecto junto con cada una de sus subtareas en formato «<nombre tarea> <descripción tarea>» separadas por salto de línea.',
    ],
    improvements: [
      'Configuración del Nivel de Alerta tanto en la ventana modal de nuevo proyecto como en la modal de edición e inspección del proyecto existente.',
      'Registro del cambio de Nivel de Alerta en las diferencias de estado del Historial de Versiones del plan.',
    ],
  },
  {
    version: '1.8.9',
    date: '08 Nov 2026',
    title: 'Identificación de elementos en avisos de conflicto y navegación directa con un clic',
    isLatest: false,
    features: [
      'Identificación y navegación interactiva desde el aviso de conflicto: cuando existen tareas o hitos con fechas anteriores al fin de sus predecesoras, el banner indica explícitamente cada elemento afectado (con su proyecto) y al hacer clic navega, despliega, centra y abre automáticamente el detalle del elemento en el cronograma.',
    ],
    improvements: [
      'Alerta detallada de conflicto de predecesoras dentro del panel lateral de inspección del elemento seleccionado.',
    ],
  },
  {
    version: '1.8.8',
    date: '08 Nov 2026',
    title: 'Filtro desplegable de plataforma con iconos, limpieza de barras de Release en tabla y eliminación de selector duplicado',
    isLatest: false,
    features: [
      'Menú desplegable de filtro por plataforma con iconos nativos: el selector de plataforma en la barra del cronograma muestra directamente los iconos de iOS, Android y ambos iconos juntos (para filtrar proyectos y tareas multiplataforma).',
    ],
    improvements: [
      'Barras de Release minimalistas en la tabla: se eliminaron el icono de cohete y el nombre largo de la release en las cabeceras de la tabla izquierda, mostrando únicamente el código que empieza por T_.',
      'Eliminación del selector de plataforma duplicado en la barra superior principal, centralizando el filtrado en la barra de herramientas del cronograma.',
    ],
  },
  {
    version: '1.8.7',
    date: '08 Nov 2026',
    title: 'Detalle exacto de estados en el Historial, plataforma iOS/Android con iconos e iconos limpios en Releases',
    isLatest: false,
    features: [
      'Descripción exacta de cambios de estado en el Historial: cada entrada muestra explícitamente qué campos cambiaron (Antes → Después) en proyectos, tareas e hitos tanto en la tarjeta principal como en una nueva tabla de «Cambios exactos en esta versión».',
      'Plataforma «iOS/Android» e iconos nativos en la tabla: se sustituyó el valor «Multiplataforma» por «iOS/Android» y se representa visualmente la plataforma en las filas de proyecto de la tabla con los iconos de iOS y Android.',
    ],
    improvements: [
      'Botones compactos solo-icono en barras de Release: los botones de Ocultar y Enfocar en las cabeceras de release muestran únicamente su icono con tooltip descriptivo para ahorrar espacio horizontal.',
    ],
  },
  {
    version: '1.8.6',
    date: '08 Nov 2026',
    title: 'Limpieza visual de nombres de proyecto en el diagrama Gantt y columna Proyecto en Historial',
    isLatest: false,
    features: [
      'Columna Proyecto en el Historial de Cambios: en el desglose de tareas de cada versión del historial se sustituyó el ID técnico interno (t-17936...) por el nombre legible del Proyecto al que pertenece cada tarea.',
    ],
    improvements: [
      'Nombres de proyecto limpios en el diagrama Gantt y selectores: se eliminó el prefijo técnico P1:, P9: encima de las barras del cronograma y en los desplegables de filtro/modal, manteniendo los códigos WBS únicamente en la columna WBS de la tabla izquierda.',
    ],
  },
  {
    version: '1.8.5',
    date: '08 Nov 2026',
    title: 'Cobertura completa del calendario hasta el fin de todas las barras de Release visibles',
    isLatest: false,
    features: [
      'Cobertura automática de Releases en el calendario: el cálculo de límites temporales incluye siempre el inicio, fin e hitos de todas las barras de release visibles y ventanas de proyectos vacíos.',
    ],
    fixes: [
      'Corrección de corte prematuro del calendario: se solucionó el problema por el cual la barra del calendario y las columnas de días se detenían en la última tarea (p. ej. 15 de marzo) cuando existían barras de release posteriores (p. ej. T_27.3.1 o T_27.4.1 hasta finales de marzo o abril).',
    ],
  },
  {
    version: '1.8.4',
    date: '08 Nov 2026',
    title: 'Barra de calendario sticky, panel de herramientas visible, ID fijo de proyectos, tareas SCR con Release y propagación Proyecto → Hijos',
    isLatest: false,
    features: [
      'Tareas SCR asociadas a Release: al igual que las tareas DIGI, las tareas de tipo SCR están asociadas a una release y ajustan automáticamente sus fechas al rango de dicha release.',
      'Propagación de Release y Plataforma a hijos con sobreescritura individual: al cambiar la release o la plataforma en un proyecto, los valores se propagan automáticamente a todas sus tareas hijas, permitiendo después que cada tarea sobreescriba su propia release o plataforma.',
      'ID único y fijo por proyecto: cada proyecto conserva su código identificador (P1, P2, etc. y prefijo WBS) de forma invariante aunque se reordenen los proyectos hacia arriba o hacia abajo.',
    ],
    fixes: [
      'Barra de calendario sticky durante el scroll vertical: sincronización de desplazamiento vertical y apilamiento z-index para que la cabecera del calendario permanezca fija justo debajo de la barra del cronograma.',
      'Visibilidad completa del panel de herramientas: elevación del apilamiento de la barra superior (z-50) sobre la barra del cronograma (z-30) para evitar que el menú desplegable de herramientas quede oculto.',
    ],
  },
  {
    version: '1.8.3',
    date: '08 Nov 2026',
    title: 'Reubicación del botón de exportación Excel a la vista de Informes y simplificación de barra superior',
    isLatest: false,
    features: [
      'Descarga de Excel centralizada en Informes: botón de acción con icono de descarga exclusivo en la vista de hojas de cálculo (.xlsx) para exportar el libro con sus 3 pestañas.',
    ],
    improvements: [
      'Barra superior simplificada: eliminación del botón directo de Excel de la barra superior para evitar duplicidad de iconos y separar claramente el respaldo técnico (JSON) de la exportación de reportes (Excel).',
      'Acceso rápido a Informes y Excel: tooltip clarificado en el botón de Informes de la cabecera para acceder directamente a las tablas y a la descarga de Excel.',
    ],
  },
  {
    version: '1.8.2',
    date: '04 Nov 2026',
    title: 'Corrección de barra de búsqueda y eliminación de sombras de fines de semana en barras de tareas',
    isLatest: false,
    features: [
      'Búsqueda y filtro de plataforma optimizados en la barra superior del cronograma, garantizando visibilidad continua y total claridad de las filas de release.',
    ],
    fixes: [
      'Ubicación óptima de la barra de búsqueda y filtro de plataformas: trasladada a la barra de herramientas del cronograma (sticky top-12), evitando que se superponga o tape las filas de release e información de duración y proyectos en la tabla WBS.',
      'Alineación perfecta de cabecera de tabla: la cabecera de la tabla WBS permanece en sticky top-0 con altura sincronizada a 60px, sin desplazamientos que corten las releases.',
      'Eliminación de sombras de fines de semana sobre las barras de tareas: las barras de tareas y de hitos ahora cuentan con elevación z-20 y capas de fondo optimizadas (z-[1]) para que el sombreado de fines de semana se dibuje estrictamente de fondo y nunca opaque o corte las barras del diagrama.',
    ],
  },
  {
    version: '1.8.1',
    date: '04 Nov 2026',
    title: 'Interfaz despejada: eliminación de botones de zoom y deshacer/rehacer, y favicon oficial',
    isLatest: false,
    features: [
      'Favicon oficial en pestaña del navegador: el icono distintivo GitBranch se muestra como icono oficial de la aplicación al cargar la web.',
    ],
    improvements: [
      'Eliminación de los botones redundantes de Zoom (+/-) en la barra del cronograma para maximizar el espacio de visualización.',
      'Eliminación de los botones de Deshacer y Rehacer de la cabecera superior, preservando los atajos de teclado completos (Ctrl+Z, Ctrl+Shift+Z, ⌘Z, ⌘⇧Z) y la página de Historial.',
      'Eliminación del texto de marca GanttFlow y su icono de la barra superior para optimizar el espacio horizontal disponible.',
    ],
  },
  {
    version: '1.8.0',
    date: '04 Nov 2026',
    title: 'Filtro por búsqueda y plataforma en tabla, dependencias entre proyectos colapsados, reordenación y barra sticky',
    isLatest: false,
    features: [
      'Búsqueda en tiempo real por texto (nombre, notas, asignado) y filtro de plataforma (Todas, iOS, Android, Multiplataforma) directamente desde la cabecera de la tabla WBS.',
      'Visualización de dependencias entre proyectos colapsados: al colapsar proyectos, las dependencias entre tareas de distintos proyectos se conectan automáticamente desde y hacia las barras de resumen de los proyectos.',
      'Reordenar proyectos dentro de una misma release: botones de subir y bajar posición entre proyectos de la misma release directamente en la tabla.',
      'Cambiar el color de todas las tareas de un proyecto de una sola vez, tanto desde el selector de la fila del proyecto como desde el modal de edición.',
      'Expansión al pasar el ratón (hover) sobre nombres truncados: visualiza el nombre completo desplazando temporalmente a la derecha los demás elementos de la fila.',
      'Barra superior del cronograma fija (sticky top-12) y cabeceras sincronizadas que no desaparecen al hacer scroll vertical.',
    ],
    improvements: [
      'Eliminación de la etiqueta de release repetida en las barras de proyecto (los proyectos ya se agrupan visiblemente dentro de su release).',
      'Eliminación del botón "Gestionar" redundante en las cabeceras de release de la tabla WBS.',
    ],
  },
  {
    version: '1.7.1',
    date: '04 Nov 2026',
    title: 'Soporte completo para proyectos sin tareas, estado vacío visual y prevención de vistas en blanco',
    features: [
      'Fila informativa de estado vacío en tabla WBS con botones directos para añadir tareas.',
      'Barra visual de ventana de release en el cronograma para proyectos con 0 tareas (nunca queda el diagrama en blanco).',
      'Botón rápido de creación de tarea DIGI automática cubriendo la release asignada.',
      'Manejo enriquecido de Modo Enfoque en proyectos vacíos con aviso y acción directa para crear tarea o salir de enfoque.',
    ],
  },
  {
    version: '1.7.0',
    date: '04 Nov 2026',
    title: 'Selección en diagrama de proyectos/releases, enfoque contextual y botones compactos',
    features: [
      'Selección directa de proyectos y releases en el diagrama de Gantt',
      'Modo enfoque contextual sobre el elemento seleccionado (tarea, proyecto o release)',
      'Botones de Importar y Exportar (JSON/Excel) trasladados a la barra superior',
      'Botón de Releases reubicado en el menú de Herramientas',
      'Botones de cabecera exclusivamente con icono y tooltips informativos',
    ],
  },
  {
    version: '1.6.0',
    date: '04 Nov 2026',
    title: 'Barra dedicada de cronograma con botones compactos y corrección de sombreado',
    features: [
      'Barra de herramientas dedicada para el cronograma directamente sobre el diagrama.',
      'Botones de cronograma con formato icono-único (sin texto) y tooltips hints flotantes para máximo ahorro de espacio.',
      'Botón interactivo de versión con pantalla modal de Notas de Versión (Release Notes).',
    ],
    improvements: [
      'Limpieza del menú superior "Herramientas", eliminando la cuadrícula redundante de opciones del cronograma.',
      'Controles rápidos de zoom (+ / -) y alternancia de tabla WBS integrados en la barra del cronograma.',
    ],
    fixes: [
      'Aislamiento del sombreado de fines de semana (z-20): las columnas de sábado y domingo ya no afectan ni se superponen a las barras de release y proyecto.',
      'Posicionamiento z-30 para los rombos de hitos de release (QG4, QG5) y el marcador del día actual (HOY).',
    ],
  },
  {
    version: '1.5.0',
    date: '04 Nov 2026',
    title: 'Plataforma en tareas, menú secundario de cabecera y script de versionado automático',
    features: [
      'Campo tecnología/plataforma a nivel de tarea (iOS, Android, Multiplataforma o herencia por defecto del proyecto).',
      'Etiquetas visuales de plataforma en la tabla de tareas WBS y en el panel lateral de inspección.',
      'Columna de plataforma por tarea en la exportación jerárquica a Excel (.xlsx).',
    ],
    improvements: [
      'Menú secundario "Herramientas" para descongestionar la barra superior de elementos solapados.',
      'Script automatizado de versionado `bump-version.mjs` para sincronización íntegra entre package.json, types y tests.',
      'Cabeceras anti-caché en Vercel para garantizar la visualización inmediata de cada nueva versión desplegada.',
    ],
    fixes: [
      'Sincronización de versiones en despliegues sin retención de caché.',
    ],
  },
  {
    version: '1.4.0',
    date: '03 Nov 2026',
    title: 'Exportación jerárquica Excel, informes en la app, modo enfoque y límite de truncado',
    features: [
      'Exportación Excel con dependencias detalladas una a una por fila y con nombre legible en vez de código.',
      'Nueva página "Informes" con 3 pestañas estilo hoja de cálculo (Cronograma Completo, Resumen Proyectos, Catálogo Releases).',
      'Modalidad Enfoque (Focus Mode) para aislar un proyecto o tarea con salida mediante tecla Escape o pulsación de botón.',
      'Límite de caracteres de truncado configurable desde el panel de Ajustes Generales.',
    ],
    improvements: [
      'Botón para restablecer la visibilidad de releases ocultas.',
      'Selector de filtro por plataforma tecnológica en cabecera.',
    ],
    fixes: [
      'Asegurada la visibilidad de nombres de proyecto largos en el diagrama sin cortes.',
    ],
  },
  {
    version: '1.3.0',
    date: '03 Nov 2026',
    title: 'Hitos externos, sombreado de fines de semana y líneas de separación configurables',
    features: [
      'Hitos externos marcados con distintivo ámbar para hitos fuera de releases.',
      'Sombreado configurable de columnas de fines de semana (sábados y domingos).',
      'Líneas horizontales de separación entre filas configurables.',
    ],
    improvements: [
      'Ocultación selectiva de releases y proyectos en el cronograma.',
      'Truncado inteligente de nombres a 37 caracteres sin cortes abruptos.',
    ],
    fixes: [
      'Centrado de etiquetas de hitos sobre las líneas guía del calendario.',
    ],
  },
  {
    version: '1.2.0',
    date: '02 Nov 2026',
    title: 'Historial de cambios (Undo/Redo), página de ayuda y asignación de releases',
    features: [
      'Sistema de Deshacer y Rehacer (Undo/Redo) con página completa de historial de snapshots.',
      'Página de Ayuda con documentación y guía visual de atajos.',
      'Asignación obligatoria de release al crear un proyecto y tarea automática DIGI.',
    ],
    improvements: [
      'Preservación persistente en almacenamiento local contra pérdidas de datos en recargas.',
    ],
    fixes: [
      'Alineación y cálculo de duración completa de releases hasta su último hito.',
    ],
  },
  {
    version: '1.1.0',
    date: '02 Nov 2026',
    title: 'Edición interactiva de dependencias en diagrama y catálogo de releases',
    features: [
      'Creación, reconexión y eliminación de flechas de dependencia directamente sobre las barras del diagrama.',
      'Catálogo de 16 hitos de release (QG1 a QG5) con guías verticales de alineación.',
      'Selector desplegable múltiple de proyectos para visualización selectiva en el Gantt.',
    ],
    improvements: [
      'Validación de dependencias circulares en tiempo real (anti-ciclos).',
      'Líneas ortogonales con esquinas redondeadas tipo fillet.',
    ],
  },
  {
    version: '1.0.0',
    date: '01 Nov 2026',
    title: 'Lanzamiento inicial de GanttFlow',
    features: [
      'Diagrama de Gantt interactivo con división de paneles (WBS Table + Timeline Canvas).',
      'Motor de Ruta Crítica (CPM) y cálculo de holgura (Total Slack).',
      'Exportación e importación de proyectos en JSON y Excel.',
      'Soporte de temas Claro y Oscuro.',
    ],
  },
];
