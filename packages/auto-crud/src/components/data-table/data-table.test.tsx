import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { getCoreRowModel, useReactTable } from '@tanstack/react-table';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatDate, setDateFormatter } from '@/lib/format';
import { zhCN } from '@/i18n/locale';
import type { TablePaginationOptions } from '@/types/data-table';
import { DataTable } from './data-table';
import { DataTablePagination } from './data-table-pagination';

const DATE = '2026-01-01T00:30:00.000Z';

afterEach(() => {
  act(() => {
    setDateFormatter(undefined);
  });
  cleanup();
});

function makeTable(total: number | null = 394) {
  const column = {
    columnDef: {
      cell: () => formatDate(DATE),
    },
    getIsPinned: () => false,
    getIsLastColumn: () => false,
    getIsFirstColumn: () => false,
    getStart: () => 0,
    getAfter: () => 0,
    getSize: () => 120,
  };
  const cell = {
    id: 'created-at',
    column,
    getContext: () => ({}),
  };
  const row = {
    id: 'row-1',
    getIsSelected: () => false,
    getVisibleCells: () => [cell],
  };

  return {
    options: {
      manualPagination: true,
      ...(total !== null ? { rowCount: total } : {}),
    },
    getHeaderGroups: () => [],
    getRowModel: () => ({ rows: [row] }),
    getAllColumns: () => [column],
    getLeftVisibleLeafColumns: () => [],
    getCenterVisibleLeafColumns: () => [column],
    getRightVisibleLeafColumns: () => [],
    getFilteredSelectedRowModel: () => ({ rows: [] }),
    getFilteredRowModel: () => ({ rows: [row] }),
    getRowCount: () => total ?? 1,
    getState: () => ({ pagination: { pageSize: 10, pageIndex: 0 } }),
    getPageCount: () => 1,
    getCanPreviousPage: () => false,
    getCanNextPage: () => false,
    setPageSize: vi.fn(),
    setPageIndex: vi.fn(),
    previousPage: vi.fn(),
    nextPage: vi.fn(),
  };
}

function PaginatedTable({
  pagination,
  pageCount = 7475,
  loadingContent,
}: {
  pagination?: TablePaginationOptions;
  pageCount?: number;
  loadingContent?: ReactNode;
}) {
  const table = useReactTable({
    columns: [],
    data: [],
    getCoreRowModel: getCoreRowModel(),
    manualPagination: true,
    initialState: { pagination: { pageIndex: 27, pageSize: 10 } },
    pageCount,
  });
  return (
    <DataTable table={table} pagination={pagination} loadingContent={loadingContent} />
  );
}

it('restores the empty row when conditional loading content becomes false', () => {
  const ui = (pending: boolean) => (
    <PaginatedTable loadingContent={pending && <span>Loading stores</span>} />
  );
  const { rerender } = render(ui(true));
  const table = screen.getByRole('table', { busy: true });
  expect(screen.getByText('Loading stores')).toBeTruthy();
  expect(screen.queryByText('No results.')).toBeNull();

  rerender(ui(false));
  expect(table.hasAttribute('aria-busy')).toBe(false);
  expect(screen.queryByText('Loading stores')).toBeNull();
  expect(screen.getByText('No results.')).toBeTruthy();

  rerender(<PaginatedTable loadingContent={null} />);
  expect(table.getAttribute('aria-busy')).toBe('true');
  expect(screen.queryByRole('status', { busy: true })).toBeNull();
  expect(screen.queryByText('No results.')).toBeNull();
});

describe('data table pagination', () => {
  const pagination = { showPageJump: true, locale: zhCN.pagination };
  const pageInput = () =>
    screen.getByRole<HTMLInputElement>('textbox', { name: '跳转到页' });

  it('edits the localized current page in place and commits on Enter or blur', () => {
    render(<PaginatedTable pagination={pagination} />);
    const input = pageInput();
    expect(input.value).toBe('28');
    expect(input.previousSibling?.textContent).toBe('第 ');
    expect(input.nextSibling?.textContent).toBe(' / 7475 页');
    expect(screen.queryByRole('button', { name: '跳转到页' })).toBeNull();

    act(() => input.focus());
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 2]);
    fireEvent.change(input, { target: { value: '56' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(pageInput().value).toBe('56');
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    expect(pageInput().value).toBe('57');

    const updated = pageInput();
    act(() => updated.focus());
    fireEvent.change(updated, { target: { value: '1' } });
    expect(screen.getByRole('button', { name: '首页' }).hasAttribute('disabled')).toBe(
      false,
    );
    act(() => updated.blur());
    expect(screen.getByRole('button', { name: '首页' }).hasAttribute('disabled')).toBe(
      true,
    );
  });

  it('restores invalid or cancelled edits and gives an explicit navigation click priority', () => {
    render(<PaginatedTable pagination={pagination} />);
    const input = pageInput();
    for (const value of ['', '0', '1.5', '7476', 'abc']) {
      act(() => input.focus());
      fireEvent.change(input, { target: { value } });
      act(() => input.blur());
      expect(input.value).toBe('28');
    }
    act(() => input.focus());
    fireEvent.change(input, { target: { value: '42' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input.value).toBe('28');

    act(() => input.focus());
    fireEvent.change(input, { target: { value: '56' } });
    const next = screen.getByRole('button', { name: '下一页' });
    fireEvent.pointerDown(next);
    act(() => next.focus());
    fireEvent.click(next);
    expect(pageInput().value).toBe('29');
  });

  it('keeps the read-only default and disables jumping with an unknown page count', () => {
    const { rerender } = render(<PaginatedTable />);
    expect(screen.getByText('Page 28 of 7475')).toBeTruthy();
    expect(screen.queryByRole('textbox')).toBeNull();
    rerender(
      <PaginatedTable
        pageCount={-1}
        pagination={{ ...pagination, pageJumpLabel: 'Choose page' }}
      />,
    );
    expect(
      screen.getByRole<HTMLInputElement>('textbox', { name: 'Choose page' }).disabled,
    ).toBe(true);
  });

  it('restores the inline field when the full pagination fits again', () => {
    let resize = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(measure: () => void) {
          resize = measure;
        }
        observe() {}
        disconnect() {}
      },
    );
    const available = vi.spyOn(Element.prototype, 'clientWidth', 'get');
    try {
      render(<PaginatedTable pagination={{ ...pagination, responsive: true }} />);
      const editor = pageInput().parentElement!;
      vi.spyOn(editor, 'getBoundingClientRect').mockReturnValue(
        new DOMRect(0, 0, 120, 32),
      );
      available.mockReturnValue(100);
      act(resize);
      expect(screen.queryByRole('textbox')).toBeNull();
      expect(screen.getByText('第 28 / 7475 页')).toBeTruthy();
      available.mockReturnValue(160);
      act(resize);
      expect(pageInput().value).toBe('28');
    } finally {
      available.mockRestore();
      vi.unstubAllGlobals();
    }
  });
});

describe('data table pagination with an unknown total', () => {
  function Pager({ rowCount }: { rowCount: number }) {
    const table = useReactTable({
      data: Array.from({ length: rowCount }, (_, id) => ({ id })),
      columns: [{ accessorKey: 'id' }],
      getCoreRowModel: getCoreRowModel(),
      manualPagination: true,
      pageCount: -1,
      initialState: { pagination: { pageIndex: 0, pageSize: 10 } },
    });
    return <DataTablePagination table={table} />;
  }

  it('advances from a full page and stops on a short page', () => {
    const { rerender } = render(<Pager rowCount={10} />);
    const next = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Go to next page',
    });
    const last = screen.getByRole<HTMLButtonElement>('button', {
      name: 'Go to last page',
    });

    expect(next.disabled).toBe(false);
    expect(last.disabled).toBe(true);
    fireEvent.click(next);
    expect(screen.getByText('2')).toBeTruthy();

    rerender(<Pager rowCount={1} />);
    expect(next.disabled).toBe(true);
    fireEvent.click(next);
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.queryByText('3')).toBeNull();
  });
});

describe('data table date formatter', () => {
  it('rerenders existing cells when the effective formatter changes', () => {
    const defaultValue = formatDate(DATE);
    render(<DataTable table={makeTable() as never} />);

    let disposeFirst: () => void = () => undefined;
    act(() => {
      disposeFirst = setDateFormatter(() => 'first');
    });
    expect(screen.getByText('first')).toBeTruthy();

    let disposeSecond: () => void = () => undefined;
    act(() => {
      disposeSecond = setDateFormatter(() => 'second');
    });
    expect(screen.getByText('second')).toBeTruthy();

    act(() => {
      disposeSecond();
    });
    expect(screen.getByText('first')).toBeTruthy();

    act(() => {
      disposeFirst();
    });
    expect(screen.getByText(defaultValue)).toBeTruthy();
  });

  it('shows the total number of rows matching the current query', () => {
    render(<DataTable table={makeTable() as never} />);

    expect(screen.getByText('Total: 394')).toBeTruthy();
  });

  it('does not label the current page size as the total for manual pagination', () => {
    render(<DataTable table={makeTable(null) as never} />);

    expect(screen.queryByText(/^Total:/)).toBeNull();
  });

  it('keeps the latest formatter when an older registration is released first', () => {
    const defaultValue = formatDate(DATE);
    render(<DataTable table={makeTable() as never} />);

    let disposeFirst: () => void = () => undefined;
    act(() => {
      disposeFirst = setDateFormatter(() => 'first');
    });

    let disposeSecond: () => void = () => undefined;
    act(() => {
      disposeSecond = setDateFormatter(() => 'second');
    });

    act(() => {
      disposeFirst();
    });
    expect(screen.getByText('second')).toBeTruthy();

    act(() => {
      disposeSecond();
    });
    expect(screen.getByText(defaultValue)).toBeTruthy();
  });
});
