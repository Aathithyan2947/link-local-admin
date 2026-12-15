import type { ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { PaginationMeta } from '@/lib/api';
import { Button } from './button';
import { Spinner } from './card';

export interface Column<T> {
  header: ReactNode;
  cell: (row: T, index: number) => ReactNode;
  className?: string;
}

interface DataTableProps<T> {
  columns: Column<T>[];
  rows: T[];
  loading?: boolean;
  meta?: PaginationMeta;
  onPageChange?: (page: number) => void;
  emptyMessage?: string;
  rowKey: (row: T) => string | number;
  /** What the rows are, for "Showing 1 to 10 of 42 Addresses". */
  itemLabel?: string;
  /** The Figma's pager: ‹ 1 2 3 … 9 › instead of Prev / Next. */
  numberedPages?: boolean;
  rowClassName?: (row: T) => string | undefined;
  /** Makes the whole row clickable (e.g. to open its detail). Links inside a cell should stop propagation. */
  onRowClick?: (row: T) => void;
}

export function DataTable<T>({
  columns,
  rows,
  loading,
  meta,
  onPageChange,
  emptyMessage = 'No records found',
  rowKey,
  itemLabel,
  numberedPages,
  rowClassName,
  onRowClick,
}: DataTableProps<T>) {
  return (
    <div className="overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-sm">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50/60 text-xs uppercase tracking-wide text-gray-500">
              {columns.map((c, i) => (
                <th key={i} className={cn('px-5 py-3.5 font-semibold', c.className)}>
                  {c.header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={columns.length}>
                  <Spinner />
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-5 py-16 text-center text-gray-400">
                  {emptyMessage}
                </td>
              </tr>
            ) : (
              rows.map((row, ri) => (
                <tr
                  key={rowKey(row)}
                  onClick={onRowClick ? () => onRowClick(row) : undefined}
                  className={cn(
                    'border-b border-gray-50 last:border-0 hover:bg-gray-50/50',
                    onRowClick && 'cursor-pointer',
                    rowClassName?.(row),
                  )}
                >
                  {columns.map((c, ci) => (
                    <td key={ci} className={cn('px-5 py-3.5 text-gray-700', c.className)}>
                      {c.cell(row, ri)}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {meta && meta.total > 0 && (
        <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3 text-sm text-gray-500">
          <span>
            Showing {(meta.page - 1) * meta.pageSize + 1} to{' '}
            {Math.min(meta.page * meta.pageSize, meta.total)} of {meta.total}
            {itemLabel ? ` ${itemLabel}` : ''}
          </span>
          {numberedPages ? (
            <PageNumbers page={meta.page} totalPages={meta.totalPages} onPageChange={onPageChange} />
          ) : (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page <= 1}
                onClick={() => onPageChange?.(meta.page - 1)}
              >
                Prev
              </Button>
              <span className="px-2">
                {meta.page} / {meta.totalPages}
              </span>
              <Button
                variant="outline"
                size="sm"
                disabled={meta.page >= meta.totalPages}
                onClick={() => onPageChange?.(meta.page + 1)}
              >
                Next
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The pages to show: the first, the last, and the current one with its neighbours; gaps as "…". */
export function pageWindow(page: number, totalPages: number): (number | '…')[] {
  const keep = new Set([1, totalPages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= totalPages));
  const out: (number | '…')[] = [];
  let prev = 0;
  for (const p of [...keep].sort((a, b) => a - b)) {
    if (p - prev === 2) out.push(prev + 1);
    else if (p - prev > 2) out.push('…');
    out.push(p);
    prev = p;
  }
  return out;
}

function PageNumbers({
  page,
  totalPages,
  onPageChange,
}: {
  page: number;
  totalPages: number;
  onPageChange?: (page: number) => void;
}) {
  const box = 'flex h-8 min-w-8 items-center justify-center rounded-lg px-2 text-sm font-medium';
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <button
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPageChange?.(page - 1)}
        className={cn(box, 'text-gray-500 hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent')}
      >
        <ChevronLeft className="h-4 w-4" />
      </button>
      {pageWindow(page, totalPages).map((p, i) =>
        p === '…' ? (
          <span key={`gap-${i}`} className={cn(box, 'text-gray-400')}>…</span>
        ) : (
          <button
            key={p}
            aria-current={p === page ? 'page' : undefined}
            onClick={() => onPageChange?.(p)}
            className={cn(box, p === page ? 'bg-brand-600 text-white' : 'text-gray-600 hover:bg-gray-100')}
          >
            {p}
          </button>
        ),
      )}
      <button
        aria-label="Next page"
        disabled={page >= totalPages}
        onClick={() => onPageChange?.(page + 1)}
        className={cn(box, 'text-gray-500 hover:bg-gray-100 disabled:opacity-40 disabled:hover:bg-transparent')}
      >
        <ChevronRight className="h-4 w-4" />
      </button>
    </nav>
  );
}
