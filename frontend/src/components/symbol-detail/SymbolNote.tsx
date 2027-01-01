import React, { useState } from 'react';
import { NOTE_MAX, loadNote, saveNote } from '../../utils/symbolNotes';

/** The symbol's note, saved as it is typed. Give it a `key` of the symbol. */
export const SymbolNote: React.FC<{ symbol: string }> = ({ symbol }) => {
  const [note, setNote] = useState(() => loadNote(symbol));
  return (
    <textarea
      aria-label={`Note on ${symbol}`}
      autoFocus
      rows={3}
      maxLength={NOTE_MAX}
      value={note}
      placeholder={`Your note on ${symbol}`}
      onChange={(e) => {
        setNote(e.target.value);
        saveNote(symbol, e.target.value);
      }}
      className="w-full shrink-0 resize-y rounded-md border border-line-strong bg-surface px-2 py-1.5 text-[12px] text-fg outline-none focus:border-accent"
    />
  );
};
