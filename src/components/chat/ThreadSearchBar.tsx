import React from 'react';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Safe pure-React text highlighting (no raw HTML injection).
 */
export function renderHighlightedText(text: string, query: string): React.ReactNode {
  const trimmed = query.trim();
  if (!trimmed) return text;
  const regex = new RegExp(`(${escapeRegExp(trimmed)})`, 'gi');
  const parts = text.split(regex);
  if (parts.length <= 1) return text;

  const lowerQuery = trimmed.toLowerCase();
  return parts.map((part, idx) =>
    part.toLowerCase() === lowerQuery ? (
      <mark
        key={idx}
        className="bg-[#FEF08A] text-link-text-strong rounded-sm px-0.5 font-semibold"
      >
        {part}
      </mark>
    ) : (
      <React.Fragment key={idx}>{part}</React.Fragment>
    )
  );
}

export function ThreadSearchBar({
  query,
  onQueryChange,
  matchCount,
  activeMatchIndex,
  onPrev,
  onNext,
  onClose,
  placeholder = 'Search messages in this thread...',
}: {
  query: string;
  onQueryChange: (next: string) => void;
  matchCount: number;
  activeMatchIndex: number;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  placeholder?: string;
}) {
  return (
    <div className="flex items-center gap-2 px-3 py-2 bg-link-tint border-b border-link-tint-border text-xs">
      <Search className="w-3.5 h-3.5 text-link-text-muted shrink-0" />
      <input
        type="text"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (e.shiftKey) onPrev();
            else onNext();
          } else if (e.key === 'Escape') {
            e.preventDefault();
            onClose();
          }
        }}
        placeholder={placeholder}
        autoFocus
        className="flex-1 bg-transparent text-link-text-strong placeholder-[#8A948A] focus:outline-none min-w-0"
      />
      {query.trim() && (
        <span className="text-[11px] font-mono text-link-text-muted shrink-0">
          {matchCount === 0 ? '0 matches' : `${activeMatchIndex + 1} / ${matchCount}`}
        </span>
      )}
      <div className="flex items-center gap-0.5 shrink-0">
        <button
          type="button"
          onClick={onPrev}
          disabled={matchCount === 0}
          title="Previous match (Shift+Enter)"
          className="p-1 rounded hover:bg-link-surface-hover disabled:opacity-35 text-link-text"
        >
          <ChevronUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onNext}
          disabled={matchCount === 0}
          title="Next match (Enter)"
          className="p-1 rounded hover:bg-link-surface-hover disabled:opacity-35 text-link-text"
        >
          <ChevronDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close search (Esc)"
          className="p-1 rounded hover:bg-link-surface-hover text-link-text-muted"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
