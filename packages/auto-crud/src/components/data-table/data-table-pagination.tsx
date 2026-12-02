import type { Table } from '@tanstack/react-table';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';

import { Button, Input } from '@wordrhyme/shadcn';
import { useEffect, useRef, useState } from 'react';
import type { TablePaginationOptions } from '@/types/data-table';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@wordrhyme/shadcn';
import { enUSActionBar, enUSPagination } from '@/i18n/locale';
import { getSelectedTableRows, getSelectionTotal } from '@/lib/data-table';
import { cn } from '@/lib/utils';

interface DataTablePaginationProps<TData>
  extends React.ComponentProps<'div'>, TablePaginationOptions {
  table: Table<TData>;
  pageSizeOptions?: number[];
}

export function DataTablePagination<TData>({
  table,
  pageSizeOptions = [10, 20, 30, 40, 50],
  alwaysShowFirstLast = false,
  responsive = false,
  showPageJump = false,
  locale: localeProp,
  pageJumpLabel,
  className,
  ...props
}: DataTablePaginationProps<TData>) {
  const locale = { ...enUSPagination, ...localeProp };
  const jumpLabel = pageJumpLabel ?? locale.pageJump;
  const pageJump = useRef<HTMLDivElement>(null);
  const container = useRef<HTMLDivElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const controls = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLDivElement>(null);
  const [hasSpace, setHasSpace] = useState(false);
  const hideExtras = responsive && !hasSpace;
  const hiddenClass = hideExtras
    ? 'absolute invisible pointer-events-none left-0 top-0'
    : undefined;
  const { pageIndex, pageSize } = table.getState().pagination;
  const currentPage = pageIndex + 1;
  const pageCount = table.getPageCount();
  const knownPageCount = pageCount >= 0;
  const pageSlot = '{currentPage}';
  const [beforeInput, afterInput] =
    showPageJump && knownPageCount
      ? locale.page(currentPage, pageCount, pageSlot).split(pageSlot)
      : [];
  const canJump = Number.isFinite(pageCount) && pageCount > 0;
  const canGoNext =
    table.getCanNextPage() && (knownPageCount || table.options.data.length >= pageSize);
  const total =
    table.options.rowCount ??
    (table.options.manualPagination ? undefined : table.getRowCount());
  const selectedCount = getSelectedTableRows(table).length;
  const selectionTotal =
    table.options.meta?.selectedRows !== undefined
      ? getSelectionTotal(table)
      : table.getFilteredRowModel().rows.length;

  useEffect(() => {
    if (
      !responsive ||
      !container.current ||
      !summary.current ||
      !controls.current ||
      !navigation.current
    )
      return;
    if (typeof ResizeObserver === 'undefined') return;
    const root = container.current;
    const info = summary.current;
    const group = controls.current;
    const nav = navigation.current;
    const jump = pageJump.current;
    const gap = (node: HTMLElement) => parseFloat(getComputedStyle(node).columnGap) || 0;
    const width = (node: HTMLElement): number => {
      const children = Array.from(node.children) as HTMLElement[];
      return (
        children.reduce((sum, child) => {
          const style = getComputedStyle(child);
          // Measure the full page editor even when compact mode shows its read-only label.
          const measured = jump?.parentElement === child ? jump : child;
          return (
            sum +
            (child === nav ? width(nav) : measured.getBoundingClientRect().width) +
            (parseFloat(style.marginLeft) || 0) +
            (parseFloat(style.marginRight) || 0)
          );
        }, 0) +
        Math.max(0, children.length - 1) * gap(node)
      );
    };
    const measure = () => {
      const style = getComputedStyle(root);
      const available =
        root.clientWidth -
        (parseFloat(style.paddingLeft) || 0) -
        (parseFloat(style.paddingRight) || 0);
      const required = style.flexDirection.startsWith('column')
        ? Math.max(width(info), width(group))
        : width(info) + width(group) + gap(root);
      setHasSpace(available + 0.5 >= required);
    };
    const observer = new ResizeObserver(measure);
    for (const node of [
      root,
      info,
      group,
      nav,
      ...info.children,
      ...group.children,
      ...nav.children,
      ...(jump ? [jump] : []),
    ])
      observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, [responsive, showPageJump, alwaysShowFirstLast, total !== undefined]);

  return (
    <div
      ref={container}
      className={cn(
        'flex w-full flex-col-reverse items-center justify-between gap-4 overflow-auto p-1 sm:flex-row sm:gap-8',
        responsive && 'relative',
        className,
      )}
      {...props}
    >
      <div
        ref={summary}
        className="flex flex-1 items-center gap-6 whitespace-nowrap text-muted-foreground text-sm"
      >
        <span>
          {selectionTotal === undefined || selectedCount > selectionTotal
            ? (locale.selectedCount ?? enUSActionBar.selected)(selectedCount)
            : locale.selected(selectedCount, selectionTotal)}
        </span>
        {total !== undefined && <span>{locale.total(total)}</span>}
      </div>
      <div
        ref={controls}
        onPointerDownCapture={(event) => {
          // An explicit navigation or page-size click takes precedence over a pending edit.
          const input = event.currentTarget.ownerDocument.activeElement;
          if (
            input instanceof HTMLInputElement &&
            pageJump.current?.contains(input) &&
            event.target instanceof Element &&
            event.target.closest('button')
          ) {
            input.value = String(currentPage);
          }
        }}
        className={cn(
          'flex items-center gap-4 sm:gap-6 lg:gap-8',
          responsive
            ? 'flex-row flex-wrap justify-center whitespace-nowrap [&>*]:shrink-0'
            : 'flex-col-reverse sm:flex-row',
        )}
      >
        <div className="flex items-center space-x-2">
          <p className="whitespace-nowrap font-medium text-sm">{locale.rowsPerPage}</p>
          <Select
            value={`${table.getState().pagination.pageSize}`}
            onValueChange={(value) => {
              table.setPageSize(Number(value));
            }}
          >
            <SelectTrigger className="h-8 w-18 data-size:h-8">
              <SelectValue placeholder={table.getState().pagination.pageSize} />
            </SelectTrigger>
            <SelectContent side="top">
              {pageSizeOptions.map((pageSize) => (
                <SelectItem key={pageSize} value={`${pageSize}`}>
                  {pageSize}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex items-center justify-center font-medium text-sm">
          {(!showPageJump || hideExtras) &&
            (knownPageCount ? locale.page(currentPage, pageCount) : currentPage)}
          {showPageJump && (
            <div
              ref={pageJump}
              className={cn(
                'flex w-max items-center gap-1 whitespace-nowrap',
                hiddenClass,
              )}
              aria-hidden={hideExtras || undefined}
            >
              {beforeInput}
              <Input
                key={`${pageIndex}-${pageCount}`}
                aria-label={jumpLabel}
                type="text"
                inputMode="numeric"
                enterKeyHint="go"
                defaultValue={currentPage}
                disabled={!canJump || hideExtras}
                className="h-8 min-w-10 px-1 text-center tabular-nums"
                style={{ width: `calc(${String(pageCount).length}ch + 1rem)` }}
                onFocus={(event) => event.currentTarget.select()}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' && event.key !== 'Escape') return;
                  event.preventDefault();
                  if (event.key === 'Escape')
                    event.currentTarget.value = String(currentPage);
                  event.currentTarget.blur();
                }}
                onBlur={(event) => {
                  const input = event.currentTarget;
                  const value = input.value;
                  const page = Number(value);
                  input.value = String(currentPage);
                  if (
                    /^\d+$/.test(value) &&
                    page >= 1 &&
                    page <= pageCount &&
                    page !== currentPage
                  ) {
                    table.setPageIndex(page - 1);
                  }
                }}
              />
              {afterInput}
            </div>
          )}
        </div>
        <div ref={navigation} className="flex items-center space-x-2">
          <Button
            aria-label={locale.firstPage}
            variant="outline"
            size="icon"
            className={cn(
              'size-8',
              alwaysShowFirstLast ? 'flex' : 'hidden lg:flex',
              hiddenClass,
            )}
            onClick={() => table.setPageIndex(0)}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronsLeft />
          </Button>
          <Button
            aria-label={locale.previousPage}
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => table.previousPage()}
            disabled={!table.getCanPreviousPage()}
          >
            <ChevronLeft />
          </Button>
          <Button
            aria-label={locale.nextPage}
            variant="outline"
            size="icon"
            className="size-8"
            onClick={() => table.nextPage()}
            disabled={!canGoNext}
          >
            <ChevronRight />
          </Button>
          <Button
            aria-label={locale.lastPage}
            variant="outline"
            size="icon"
            className={cn(
              'size-8',
              alwaysShowFirstLast ? 'flex' : 'hidden lg:flex',
              hiddenClass,
            )}
            onClick={() => table.setPageIndex(table.getPageCount() - 1)}
            disabled={!canJump || !canGoNext}
          >
            <ChevronsRight />
          </Button>
        </div>
      </div>
    </div>
  );
}
