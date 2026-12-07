import React, { useContext } from 'react';
import { Calendar } from 'lucide-react';
import { detectDatesInText } from '../utils/dateDetector';

export const DateChipNavigationContext = React.createContext<
  ((isoDate: string) => void) | undefined
>(undefined);

export const DateChipBadge: React.FC<{
  rawText: string;
  isoDate: string;
  onOpenDate?: (isoDate: string) => void;
}> = ({ rawText, isoDate, onOpenDate }) => {
  const ctxOpen = useContext(DateChipNavigationContext);
  const handleOpen = onOpenDate ?? ctxOpen;

  return (
    <button
      type="button"
      data-testid="detected-date-chip"
      data-detected-date={isoDate}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        if (!handleOpen) return;
        e.stopPropagation();
        handleOpen(isoDate);
      }}
      title={`Fecha detectada: ${isoDate} · Clic para ver en Calendario`}
      className="inline-flex items-center gap-1 px-1.5 py-0 rounded-[4px] bg-sky-50 dark:bg-sky-950/50 border border-sky-300/80 dark:border-sky-700/80 text-sky-800 dark:text-sky-200 hover:bg-sky-100 dark:hover:bg-sky-900/60 hover:border-sky-400 text-[11px] font-medium leading-snug align-baseline cursor-pointer transition mx-0.5 select-text"
    >
      <Calendar className="w-2.5 h-2.5 shrink-0 text-sky-600 dark:text-sky-400" />
      <span>{rawText}</span>
    </button>
  );
};

export const TextWithDateChips: React.FC<{
  text: string;
  onOpenDate?: (isoDate: string) => void;
}> = ({ text, onOpenDate }) => {
  const matches = detectDatesInText(text);
  if (matches.length === 0) {
    return <>{text}</>;
  }

  const parts: React.ReactNode[] = [];
  let cursor = 0;
  matches.forEach((m, idx) => {
    if (m.startIndex > cursor) {
      parts.push(text.slice(cursor, m.startIndex));
    }
    parts.push(
      <DateChipBadge
        key={`dt-${idx}-${m.startIndex}`}
        rawText={m.rawText}
        isoDate={m.isoDate}
        onOpenDate={onOpenDate}
      />
    );
    cursor = m.endIndex;
  });
  if (cursor < text.length) {
    parts.push(text.slice(cursor));
  }

  return <>{parts}</>;
};
