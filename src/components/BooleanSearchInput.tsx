import React, { useMemo } from 'react';
import { Search, X } from 'lucide-react';
import {
  parseBooleanSearchQuery,
  type ParsedBooleanQuery,
} from '../utils/universalSearchEngine';

export const DEFAULT_BOOLEAN_SEARCH_TOOLTIP =
  'Búsqueda booleana unificada: soporta "frase exacta", AND, OR, -excluir y paréntesis (sin acentos)';

export interface BooleanSyntaxBadgesProps {
  parsed: ParsedBooleanQuery;
  compact?: boolean;
  emptyHint?: React.ReactNode;
  trimmedQuery?: string;
}

/**
 * Shared boolean syntax indicator badges ("exacta", AND/OR, NOT, ⚠ warning)
 * rendered identically in Planificación/Informes and Notas.
 */
export const BooleanSyntaxBadges: React.FC<BooleanSyntaxBadgesProps> = ({
  parsed,
  compact = false,
  emptyHint,
  trimmedQuery,
}) => {
  const hasAnyBadge =
    parsed.hasExactPhrase ||
    parsed.hasBooleanOperators ||
    parsed.hasNegation ||
    Boolean(parsed.warning);

  if (!hasAnyBadge && (!emptyHint || Boolean(trimmedQuery))) {
    return null;
  }

  const badgeSizeClass = compact
    ? 'px-1 py-0 text-[9px] leading-[14px]'
    : 'px-1 py-0 text-[10px]';

  return (
    <div
      data-testid="boolean-syntax-badges"
      className={`flex items-center gap-1 ${compact ? 'shrink-0' : 'flex-wrap'}`}
    >
      {parsed.hasExactPhrase && (
        <span
          data-testid="boolean-badge-exact"
          className={`${badgeSizeClass} rounded bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 font-mono`}
          title="Coincidencia de frase exacta"
        >
          "exacta"
        </span>
      )}
      {parsed.hasBooleanOperators && (
        <span
          data-testid="boolean-badge-operators"
          className={`${badgeSizeClass} rounded bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 font-mono`}
          title="Operadores booleanos AND / OR activos"
        >
          AND/OR
        </span>
      )}
      {parsed.hasNegation && (
        <span
          data-testid="boolean-badge-negation"
          className={`${badgeSizeClass} rounded bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 font-mono`}
          title="Exclusión NOT / -término activa"
        >
          NOT
        </span>
      )}
      {parsed.warning ? (
        <span
          data-testid="boolean-badge-warning"
          className={`${compact ? 'text-[9.5px] max-w-[120px] truncate' : 'text-[10px]'} text-amber-600 dark:text-amber-400 font-medium`}
          title={parsed.warning}
        >
          ⚠ {parsed.warning}
        </span>
      ) : !trimmedQuery && emptyHint ? (
        <span>{emptyHint}</span>
      ) : null}
    </div>
  );
};

export interface BooleanSearchInputProps {
  value: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  showClear?: boolean;
  placeholder?: string;
  title?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
  inputTestId?: string;
  clearTestId?: string;
  clearTitle?: string;
  shortcutHint?: string;
  shortcutTitle?: string;
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  /** Optional pre-parsed boolean query; computed automatically when omitted */
  parsedQuery?: ParsedBooleanQuery;
  /** Render active boolean syntax badges inline inside the input box (used in horizontal toolbars) */
  showInlineSyntaxBadges?: boolean;
  /** Visual highlight when filters or popover are active */
  active?: boolean;
  variant?: 'toolbar' | 'sidebar';
  containerClassName?: string;
  inputClassName?: string;
  rightSlot?: React.ReactNode;
}

export const BooleanSearchInput: React.FC<BooleanSearchInputProps> = ({
  value,
  onChange,
  onClear,
  showClear,
  placeholder = 'Buscar… "exacta", AND, OR, -excluir',
  title = DEFAULT_BOOLEAN_SEARCH_TOOLTIP,
  inputRef,
  inputTestId,
  clearTestId,
  clearTitle = 'Limpiar búsqueda',
  shortcutHint,
  shortcutTitle,
  onKeyDown,
  parsedQuery,
  showInlineSyntaxBadges = false,
  active = false,
  variant = 'sidebar',
  containerClassName = '',
  inputClassName = '',
  rightSlot,
}) => {
  const computedParsed = useMemo(
    () => parsedQuery ?? parseBooleanSearchQuery(value),
    [parsedQuery, value]
  );

  const shouldShowClear = showClear !== undefined ? showClear : value.length > 0;
  const isToolbar = variant === 'toolbar';

  return (
    <div
      data-testid="boolean-search-input-container"
      data-variant={variant}
      className={`flex items-center gap-1.5 rounded-[8px] border transition-colors ${
        isToolbar ? 'pl-2.5 pr-1.5 h-7 max-w-full' : 'px-2.5 py-1.5'
      } ${
        active && isToolbar
          ? 'border-[#0C0C09] dark:border-indigo-400 bg-white dark:bg-[#191918] shadow-xs'
          : active && !isToolbar
          ? 'border-indigo-300 dark:border-indigo-500/70 bg-white dark:bg-[#191918]'
          : 'border-[#DFDFDA] dark:border-[#353533] bg-white/95 dark:bg-[#191918] hover:border-zinc-400 dark:hover:border-zinc-500'
      } focus-within:border-indigo-500 dark:focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/15 ${containerClassName}`}
    >
      <Search className="w-3.5 h-3.5 text-indigo-500 shrink-0 pointer-events-none" />
      <input
        ref={inputRef}
        type="text"
        data-testid={inputTestId}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        title={title}
        className={`flex-1 min-w-0 bg-transparent font-sans font-normal normal-case text-[#191918] dark:text-[#ECECE9] placeholder-[#8A8A84] dark:placeholder-[#7A7975] focus:outline-none ${
          isToolbar ? 'text-[11px]' : 'text-[13px]'
        } ${inputClassName}`}
      />
      {showInlineSyntaxBadges && value.trim().length > 0 && (
        <BooleanSyntaxBadges
          parsed={computedParsed}
          compact
          trimmedQuery={value.trim()}
        />
      )}
      {shouldShowClear ? (
        <button
          type="button"
          data-testid={clearTestId}
          aria-label={clearTitle}
          title={clearTitle}
          onClick={() => {
            if (onClear) {
              onClear();
            } else {
              onChange('');
            }
            inputRef?.current?.focus();
          }}
          className={`text-[#8A8A84] hover:text-[#191918] dark:hover:text-white cursor-pointer shrink-0 ${
            isToolbar ? 'p-0.5 rounded-full' : ''
          }`}
        >
          <X className={isToolbar ? 'w-3 h-3' : 'w-3.5 h-3.5'} />
        </button>
      ) : shortcutHint ? (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => inputRef?.current?.focus()}
          className="px-1.5 py-0.5 rounded-[4px] bg-[#EFEFEA] dark:bg-[#2F2F2D] text-[10px] font-mono font-medium text-[#787774] dark:text-[#969590] leading-none shrink-0 cursor-pointer"
          title={shortcutTitle}
        >
          {shortcutHint}
        </button>
      ) : null}
      {rightSlot}
    </div>
  );
};
