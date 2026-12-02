import type { Column, Row, Table } from '@tanstack/react-table';
import { dataTableConfig } from '@/config/data-table';
import type {
  ExtendedColumnFilter,
  FilterOperator,
  FilterVariant,
} from '@/types/data-table';

export function readRowId<T>(row: T, idKey: string): string | undefined {
  const value = (row as Record<string, unknown>)[idKey];
  return value === null || value === undefined ? undefined : String(value);
}

export function getSelectedTableRows<TData>(table: Table<TData>): Row<TData>[] {
  return table.options.meta?.selectedRows ?? table.getFilteredSelectedRowModel().rows;
}

/** Stable for one result set. Each mounted table observes its successful deletions. */
export interface RowSelectionScope<TData> {
  onDelete: (listener: (deleted: TData) => void) => () => void;
}

export function createRowSelectionScope<TData>() {
  const listeners = new Set<(row: TData) => void>();
  return {
    onDelete(listener: (row: TData) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    notifyDeleted(row: TData) {
      listeners.forEach((listener) => listener(row));
    },
  };
}

/** Infer a total only when the loaded page accounts for the whole result. */
export function getSelectionTotal<TData>(
  table: Table<TData>,
  loadedPageIndex = table.getState().pagination.pageIndex,
): number | undefined {
  if (table.options.rowCount !== undefined || !table.options.manualPagination) {
    return table.getRowCount();
  }
  const pages = table.getPageCount();
  if (pages === 0) return 0;
  if (pages === 1 && loadedPageIndex === 0) {
    return table.getFilteredRowModel().rows.length;
  }
  return undefined;
}

export function getColumnPinningStyle<TData>({
  column,
  withBorder = false,
}: {
  column: Column<TData>;
  withBorder?: boolean;
}): React.CSSProperties {
  const isPinned = column.getIsPinned();
  const isLastLeftPinnedColumn = isPinned === 'left' && column.getIsLastColumn('left');
  const isFirstRightPinnedColumn =
    isPinned === 'right' && column.getIsFirstColumn('right');

  return {
    boxShadow: withBorder
      ? isLastLeftPinnedColumn
        ? '-4px 0 4px -4px var(--border) inset'
        : isFirstRightPinnedColumn
          ? '4px 0 4px -4px var(--border) inset'
          : undefined
      : undefined,
    left: isPinned === 'left' ? `${column.getStart('left')}px` : undefined,
    right: isPinned === 'right' ? `${column.getAfter('right')}px` : undefined,
    opacity: isPinned ? 0.97 : 1,
    position: isPinned ? 'sticky' : 'relative',
    background: isPinned ? 'var(--background)' : 'var(--background)',
    // Let data columns absorb spare space so display columns keep their width.
    width: column.accessorFn && !isPinned ? undefined : column.getSize(),
    minWidth: column.getSize(),
    zIndex: isPinned ? 1 : undefined,
  };
}

export function getFilterOperators(filterVariant: FilterVariant) {
  const operatorMap: Record<FilterVariant, { label: string; value: FilterOperator }[]> = {
    text: dataTableConfig.textOperators,
    number: dataTableConfig.numericOperators,
    range: dataTableConfig.numericOperators,
    date: dataTableConfig.dateOperators,
    dateRange: dataTableConfig.dateOperators,
    boolean: dataTableConfig.booleanOperators,
    select: dataTableConfig.selectOperators,
    multiSelect: dataTableConfig.multiSelectOperators,
    tags: [{ label: '匹配', value: 'matches' }],
  };

  return operatorMap[filterVariant] ?? dataTableConfig.textOperators;
}

export function getDefaultFilterOperator(filterVariant: FilterVariant) {
  // dateRange should default to isBetween, not eq
  if (filterVariant === 'dateRange') {
    return 'isBetween' as const;
  }

  const operators = getFilterOperators(filterVariant);

  return operators[0]?.value ?? (filterVariant === 'text' ? 'iLike' : 'eq');
}

export function getValidFilters<TData>(
  filters: ExtendedColumnFilter<TData>[],
): ExtendedColumnFilter<TData>[] {
  return filters.filter((filter) => {
    if (filter.variant === 'tags')
      return filter.value.include.length + filter.value.exclude.length > 0;
    return (
      filter.operator === 'isEmpty' ||
      filter.operator === 'isNotEmpty' ||
      (Array.isArray(filter.value)
        ? filter.value.length > 0
        : filter.value !== '' && filter.value !== null && filter.value !== undefined)
    );
  });
}
