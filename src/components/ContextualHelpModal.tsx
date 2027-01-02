import React, { useEffect, useState } from 'react';
import {
  BookOpen,
  Calendar,
  FileText,
  FolderKanban,
  Keyboard,
  Table2,
  X,
} from 'lucide-react';
export type UnifiedViewFormat = 'gantt' | 'table' | 'notes';

export type ContextualHelpSection =
  | 'gantt-timeline'
  | 'gantt-table'
  | 'gantt-notes'
  | 'notes'
  | 'calendar'
  | 'global';

export interface ContextualHelpModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentView: 'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search';
  viewFormat: UnifiedViewFormat;
  onOpenFullHelp?: () => void;
}

interface ShortcutItem {
  keys: string;
  desc: string;
}

interface SectionDoc {
  id: ContextualHelpSection;
  label: string;
  subtitle: string;
  icon: React.ReactNode;
  highlights: string[];
  shortcuts: ShortcutItem[];
}

export function resolveContextualHelpSection(
  currentView: 'gantt' | 'history' | 'help' | 'notes' | 'calendar' | 'search',
  viewFormat: UnifiedViewFormat
): ContextualHelpSection {
  if (currentView === 'notes') return 'notes';
  if (currentView === 'calendar') return 'calendar';
  if (currentView === 'gantt') {
    if (viewFormat === 'table') return 'gantt-table';
    if (viewFormat === 'notes') return 'gantt-notes';
    return 'gantt-timeline';
  }
  return 'global';
}

const SECTION_DOCS: SectionDoc[] = [
  {
    id: 'notes',
    label: 'Notas',
    subtitle: 'Editor enriquecido, #tags priorizados, secciones colapsables y Seguimiento',
    icon: <FileText className="w-3.5 h-3.5" />,
    highlights: [
      'Los 6 #tags más usados aparecen siempre visibles bajo el buscador con selección múltiple; al pulsarlos se añaden como criterio #tag en la búsqueda.',
      'Escribe # en el buscador para ver el autocompletado automático de tags (aceptable con clic o Tab).',
      'Las notas de planificación (Releases, Proyectos y Tareas) llevan automáticamente #Seguimiento y se agrupan en la sección desplegable Seguimiento.',
      'Haz clic derecho en cualquier elemento de Seguimiento o resultado de búsqueda → «Ir a Planificación» para saltar directo al cronograma.',
      '⌘C / Ctrl+C copia por defecto con formato enriquecido limpio (Teams / OneNote / correo); ⌘⇧V pega texto plano sin formato.',
    ],
    shortcuts: [
      { keys: '⌘K / Ctrl+K', desc: 'Enfocar búsqueda de notas' },
      { keys: '⌘⇧F', desc: 'Búsqueda universal' },
      { keys: '⌘\\', desc: 'Ocultar / mostrar barra lateral' },
      { keys: 'Tab / Shift+Tab', desc: 'Aumentar / reducir sangría en listas y bloques' },
      { keys: '⌘⇧← / ⌘⇧→', desc: 'Colapsar / expandir todos los bloques indentados y desplegables' },
      { keys: '⌘⌥← / ⌘⌥→', desc: 'Colapsar / expandir el bloque indentado actual' },
      { keys: '← / → (en sidebar)', desc: 'Colapsar / expandir sección o fila enfocada' },
      { keys: 'Shift+← / Shift+→', desc: 'Colapsar / expandir todas las secciones del sidebar' },
      { keys: '⌘C / ⌘⇧V', desc: 'Copiar con formato enriquecido / Pegar sin formato' },
      { keys: '⌘Z / ⌘⇧Z', desc: 'Deshacer / rehacer' },
    ],
  },
  {
    id: 'gantt-timeline',
    label: 'Planificación · Gantt',
    subtitle: 'Cronograma visual interactivo, dependencias, hitos y ruta crítica',
    icon: <FolderKanban className="w-3.5 h-3.5" />,
    highlights: [
      'Arrastra barras o sus bordes para mover o redimensionar tareas; las dependencias activas se propagan automáticamente.',
      'Usa el selector Tabla | Gantt | Notas para cambiar el panel derecho manteniendo la misma jerarquía y filtros.',
      'Oculta el panel izquierdo con el botón PanelLeft para trabajar en Gantt a pantalla completa.',
      'Haz clic derecho sobre cualquier fila para editar, duplicar, enfocar, asignar release o eliminar.',
    ],
    shortcuts: [
      { keys: '↑ / ↓ (o K / J)', desc: 'Moverse a la fila anterior / siguiente' },
      { keys: 'Alt + ↑ / ↓', desc: 'Saltar entre Proyectos y Releases' },
      { keys: '← / →', desc: 'Colapsar / expandir fila o bajar al hijo' },
      { keys: 'Shift + ← / →', desc: 'Colapsar todo el árbol / alternar tareas de release' },
      { keys: 'Espacio', desc: 'Alternar expandir / colapsar fila' },
      { keys: 'E / N / F', desc: 'Editar elemento / Nueva tarea o proyecto / Modo Enfoque' },
      { keys: 'O o .', desc: 'Abrir menú contextual de la fila' },
      { keys: '/', desc: 'Enfocar barra de búsqueda booleana' },
      { keys: '⌘/Ctrl + Rueda', desc: 'Zoom continuo en el cronograma' },
      { keys: 'T', desc: 'Alternar diseño Tabla / Dividida / Timeline' },
    ],
  },
  {
    id: 'gantt-table',
    label: 'Planificación · Tabla',
    subtitle: 'Tabla WBS completa editable, redimensionable y con filtros guardados',
    icon: <Table2 className="w-3.5 h-3.5" />,
    highlights: [
      'Edita nombres, fechas, duración, avance, equipo, plataforma y alertas directamente en línea.',
      'Arrastra el borde derecho de la columna ELEMENTO (180–680 px) para ajustar el espacio del resto de columnas.',
      'La columna ELEMENTO permanece fija al hacer scroll horizontal por el resto de columnas.',
      'Usa la barra de búsqueda booleana ("frase exacta", AND, OR, -excluir) y guarda filtros reutilizables.',
    ],
    shortcuts: [
      { keys: '↑ / ↓ (o K / J)', desc: 'Fila anterior / siguiente' },
      { keys: '← / →', desc: 'Colapsar / expandir Release o Proyecto' },
      { keys: 'Shift + ← / →', desc: 'Colapsar todo / alternar tareas de release' },
      { keys: 'Home / End', desc: 'Ir a la primera / última fila visible' },
      { keys: 'E / N', desc: 'Editar elemento seleccionado / Crear nuevo' },
      { keys: 'O o .', desc: 'Menú contextual de fila' },
      { keys: '/', desc: 'Enfocar búsqueda y filtros' },
    ],
  },
  {
    id: 'gantt-notes',
    label: 'Planificación · Notas',
    subtitle: 'Vista maestro-detalle: árbol WBS a la izquierda y nota vinculada a la derecha',
    icon: <FileText className="w-3.5 h-3.5" />,
    highlights: [
      'Selecciona cualquier Release, Proyecto o Tarea a la izquierda para editar al instante su nota de seguimiento a la derecha.',
      'Las Releases y Proyectos muestran automáticamente las notas de sus subelementos debajo del editor.',
      'Puedes ocultar el panel izquierdo con el botón PanelLeft para escribir a ancho completo.',
    ],
    shortcuts: [
      { keys: 'Tab / Shift+Tab', desc: 'Indentar / desindentar listas en el editor' },
      { keys: '⌘⇧← / ⌘⇧→', desc: 'Colapsar / expandir bloques indentados' },
      { keys: '⌘C / ⌘⇧V', desc: 'Copiar con formato / Pegar texto plano' },
      { keys: '/', desc: 'Buscar elementos en el panel WBS' },
    ],
  },
  {
    id: 'calendar',
    label: 'Calendario',
    subtitle: 'Cuadrícula mensual de fechas, Quality Gates y etiquetas detectadas',
    icon: <Calendar className="w-3.5 h-3.5" />,
    highlights: [
      'Agrupa automáticamente fechas de Releases, QGs, tareas e hitos detectados en el plan y en tus notas.',
      'Haz clic en cualquier entrada de la agenda para saltar directamente al elemento o nota de origen.',
      'Filtra por etiquetas (#tags) para centrarte en hitos o entregas concretas.',
    ],
    shortcuts: [
      { keys: '⌘[ / ⌘]', desc: 'Volver atrás / avanzar en el historial de navegación' },
      { keys: 'A', desc: 'Abrir / cerrar esta ayuda contextual' },
      { keys: 'Escape', desc: 'Cerrar ayuda o paneles abiertos' },
    ],
  },
  {
    id: 'global',
    label: 'Globales',
    subtitle: 'Navegación entre pestañas, historial, guardado y paneles',
    icon: <Keyboard className="w-3.5 h-3.5" />,
    highlights: [
      'Cada pestaña del workspace (General, Vista 2…) guarda de forma independiente su vista (Planificación o Notas), filtros y posición exacta de scroll.',
      'Usa los botones Atrás / Adelante en la barra superior para moverte por tu historial reciente de navegación.',
      'El panel lateral derecho se superpone sin desplazar el contenido ni las barras de herramientas.',
    ],
    shortcuts: [
      { keys: 'A', desc: 'Abrir / cerrar ayuda y atajos contextuales' },
      { keys: 'Escape', desc: 'Cerrar modal, menú, enfoque o selección' },
      { keys: '⌘[ / ⌘] (o Alt+←/→)', desc: 'Atrás / Adelante en el historial de navegación' },
      { keys: 'Alt + 1..9', desc: 'Cambiar entre pestañas del workspace' },
      { keys: '⌘S / Ctrl+S', desc: 'Exportar copia JSON' },
      { keys: '⌘Z / ⌘Y', desc: 'Deshacer / Rehacer cambios del plan' },
      { keys: 'D / G / H / V', desc: 'Panel Detalles / Ajustes / Historial / Notas de versión' },
    ],
  },
];

export const ContextualHelpModal: React.FC<ContextualHelpModalProps> = ({
  isOpen,
  onClose,
  currentView,
  viewFormat,
  onOpenFullHelp,
}) => {
  const contextualId = resolveContextualHelpSection(currentView, viewFormat);
  const [selectedSection, setSelectedSection] = useState<ContextualHelpSection>(contextualId);

  useEffect(() => {
    if (isOpen) {
      setSelectedSection(resolveContextualHelpSection(currentView, viewFormat));
    }
  }, [isOpen, currentView, viewFormat]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const activeDoc =
    SECTION_DOCS.find((s) => s.id === selectedSection) ?? SECTION_DOCS[0];

  return (
    <div
      data-testid="contextual-help-modal"
      role="dialog"
      aria-modal="true"
      aria-label={`Ayuda y atajos: ${activeDoc.label}`}
      onClick={onClose}
      className="fixed inset-0 z-[130] bg-black/45 backdrop-blur-[2px] flex items-center justify-center p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl max-h-[84vh] bg-white dark:bg-[#191918] border border-[#0C0C09] dark:border-zinc-700 rounded-[8px] shadow-2xl flex flex-col overflow-hidden text-[#0C0C09] dark:text-[#F4F4F1]"
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-[#E2E2DC] dark:border-zinc-800 bg-[#F4F4F1] dark:bg-[#141413] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="w-7 h-7 rounded-[5px] bg-[#0C0C09] dark:bg-zinc-100 text-white dark:text-[#0C0C09] flex items-center justify-center shrink-0">
              <Keyboard className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold truncate">
                  Guía y atajos — {activeDoc.label}
                </h2>
                {selectedSection === contextualId && (
                  <span
                    data-testid="contextual-help-current-badge"
                    className="px-1.5 py-0 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[10px] font-mono font-semibold shrink-0"
                  >
                    Vista actual
                  </span>
                )}
              </div>
              <p className="text-[11px] text-[#6B6B66] dark:text-zinc-400 truncate">
                {activeDoc.subtitle}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-testid="contextual-help-close-btn"
            onClick={onClose}
            title="Cerrar (Esc)"
            aria-label="Cerrar ayuda contextual"
            className="w-7 h-7 rounded-[5px] flex items-center justify-center text-[#6B6B66] dark:text-zinc-400 hover:bg-black/[0.06] dark:hover:bg-white/[0.08] hover:text-[#0C0C09] dark:hover:text-white transition cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Section Switcher */}
        <div className="px-4 py-2 border-b border-[#EAEAE5] dark:border-zinc-800/80 bg-[#F9F9F7] dark:bg-[#171716] flex items-center gap-1 flex-wrap shrink-0">
          {SECTION_DOCS.map((sec) => {
            const isSelected = sec.id === selectedSection;
            return (
              <button
                key={sec.id}
                type="button"
                data-testid={`contextual-help-tab-${sec.id}`}
                onClick={() => setSelectedSection(sec.id)}
                className={`px-2 py-1 rounded-[5px] text-[11px] font-medium inline-flex items-center gap-1.5 transition cursor-pointer ${
                  isSelected
                    ? 'bg-[#0C0C09] text-white dark:bg-zinc-100 dark:text-[#0C0C09] font-semibold'
                    : 'text-[#6B6B66] dark:text-zinc-400 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] hover:text-[#0C0C09] dark:hover:text-zinc-100'
                }`}
              >
                {sec.icon}
                <span>{sec.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Contextual Documentation Highlights */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-mono uppercase font-bold tracking-wider text-[#6B6B66] dark:text-zinc-400">
              Documentación rápida
            </div>
            <ul className="space-y-1.5 text-xs text-[#37352F] dark:text-zinc-300 leading-relaxed list-disc pl-4">
              {activeDoc.highlights.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          </div>

          {/* Shortcuts Grid */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-mono uppercase font-bold tracking-wider text-[#6B6B66] dark:text-zinc-400">
              Atajos de teclado
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {activeDoc.shortcuts.map((sc) => (
                <div
                  key={sc.keys}
                  className="px-2.5 py-2 rounded-[5px] bg-[#F4F4F1] dark:bg-zinc-900 border border-[#E2E2DC] dark:border-zinc-800 flex items-center justify-between gap-2 text-[11.5px]"
                >
                  <span className="text-[#37352F] dark:text-zinc-300 leading-snug">
                    {sc.desc}
                  </span>
                  <kbd className="px-1.5 py-0.5 rounded-[4px] bg-white dark:bg-zinc-800 border border-[#D4D4CE] dark:border-zinc-700 font-mono text-[10.5px] font-semibold text-[#0C0C09] dark:text-zinc-100 shrink-0 whitespace-nowrap">
                    {sc.keys}
                  </kbd>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-4 py-2.5 border-t border-[#E2E2DC] dark:border-zinc-800 bg-[#F9F9F7] dark:bg-[#141413] flex items-center justify-between gap-2 text-[11px] text-[#6B6B66] dark:text-zinc-400 shrink-0">
          <span>
            Pulsa <kbd className="px-1 py-0.5 rounded bg-white dark:bg-zinc-800 border border-[#D4D4CE] dark:border-zinc-700 font-mono text-[10px]">Esc</kbd> o{' '}
            <kbd className="px-1 py-0.5 rounded bg-white dark:bg-zinc-800 border border-[#D4D4CE] dark:border-zinc-700 font-mono text-[10px]">A</kbd> para cerrar
          </span>
          {onOpenFullHelp && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenFullHelp();
              }}
              className="inline-flex items-center gap-1 text-indigo-600 dark:text-indigo-400 hover:underline font-medium cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Abrir guía completa</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
