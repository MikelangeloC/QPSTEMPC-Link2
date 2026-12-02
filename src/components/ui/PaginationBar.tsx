import React from 'react';
import { secondaryBtnClass } from './Primitives.tsx';

export function PaginationBar({
  page,
  pageSize,
  total,
  itemLabel = 'records',
  onPageChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  itemLabel?: string;
  onPageChange: (nextPage: number) => void;
}) {
  if (total <= pageSize) return null;

  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const start = page * pageSize + 1;
  const end = Math.min((page + 1) * pageSize, total);

  return (
    <nav
      aria-label={`${itemLabel} pagination`}
      className="mt-3 pt-3 border-t border-link-border-subtle flex flex-wrap items-center justify-between gap-2 text-xs text-link-text-muted"
    >
      <span className="tabular-nums" aria-live="polite" aria-atomic="true">
        Showing {start.toLocaleString()}–{end.toLocaleString()} of {total.toLocaleString()} {itemLabel}
      </span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={page === 0}
          onClick={() => onPageChange(Math.max(0, page - 1))}
          className={`${secondaryBtnClass} py-1.5 px-3 text-xs disabled:opacity-45`}
        >
          Previous
        </button>
        <span className="font-mono text-[11px] tabular-nums">
          Page {page + 1} / {totalPages}
        </span>
        <button
          type="button"
          disabled={(page + 1) * pageSize >= total}
          onClick={() => onPageChange(page + 1)}
          className={`${secondaryBtnClass} py-1.5 px-3 text-xs disabled:opacity-45`}
        >
          Next
        </button>
      </div>
    </nav>
  );
}
