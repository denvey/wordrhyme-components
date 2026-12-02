import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  type UseQueryOptions,
} from '@tanstack/react-query';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  useAutoCrudResource,
  type AutoQueryParams,
} from '@/hooks/use-auto-crud-resource';
import { AutoCrudTable } from './auto-crud-table';
import { AutoTable } from './auto-table';

const schema = z.object({ id: z.string(), sku: z.string(), name: z.string() });
type Product = z.infer<typeof schema>;
type ListInput = AutoQueryParams & { image: string; offset?: number };
type Page = { data: Product[]; pageCount: number; total: number };
const first = { id: 'a', sku: 'sku-a', name: 'First product' };
const second = { id: 'b', sku: 'a', name: 'Second product' };
const third = { id: 'c', sku: 'sku-c', name: 'Third product' };

function page(row: Product, total = 2): Page {
  return { data: [row], total, pageCount: total };
}

function createRouter(
  name: string,
  load: (input: ListInput) => Page | Promise<Page>,
  remove = vi.fn<(id: string) => Promise<void>>(),
) {
  const mutation = { useMutation: () => ({ isPending: false, mutate: vi.fn() }) };
  return {
    list: {
      useQuery(input: ListInput, options: UseQueryOptions<Page>) {
        return useQuery({
          ...options,
          queryKey: [name, input],
          queryFn: () => load(input),
        });
      },
    },
    create: mutation,
    update: mutation,
    delete: { useMutation: () => ({ isPending: false, mutateAsync: remove }) },
  };
}

function renderCatalog(
  router: ReturnType<typeof createRouter>,
  query: (params: AutoQueryParams, image: string) => Record<string, unknown> = (
    params,
    image,
  ) => ({ ...params, image }),
) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const onExport = vi.fn();
  function Catalog({ source, image }: { source: typeof router; image: string }) {
    const resource = useAutoCrudResource({
      router: source,
      schema,
      query: (params) => query(params, image),
      options: { toast: false },
    });
    return (
      <AutoCrudTable
        schema={schema}
        resource={resource}
        locale="zh-CN"
        onExport={onExport}
        table={{ search: { debounceMs: 0 } }}
        actions={{
          row: [{ type: 'delete' }],
          batch: [{ type: 'export', label: 'Export selection' }],
        }}
      />
    );
  }
  const ui = (source: typeof router, image: string) => (
    <QueryClientProvider client={client}>
      <Catalog source={source} image={image} />
    </QueryClientProvider>
  );
  const view = render(ui(router, 'first'));
  return {
    onExport,
    change: (source: typeof router, image: string) => view.rerender(ui(source, image)),
  };
}

function rowCheckbox() {
  return screen.getByRole<HTMLButtonElement>('checkbox', { name: 'Select row' });
}

function renderStandalone(data: Product[], pageCount: number) {
  const selected = vi.fn<(rows: Product[]) => void>();
  const ui = (rows: Product[], pages: number, idKey = 'id', pagePending = false) => (
    <AutoTable
      schema={schema}
      data={rows}
      pageCount={pages}
      idKey={idKey}
      pagePending={pagePending}
      onSelectedRowsChange={selected}
    />
  );
  const { rerender } = render(ui(data, pageCount));
  return {
    show: (...args: Parameters<typeof ui>) => rerender(ui(...args)),
    selection: () => selected.mock.lastCall?.[0],
  };
}

function navigate(page: number) {
  act(() => {
    window.history.replaceState(null, '', `/products?perPage=1&page=${page}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  });
}

beforeAll(() => {
  Element.prototype.scrollIntoView = vi.fn();
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
});
beforeEach(() => window.history.replaceState(null, '', '/products?perPage=1'));
afterEach(cleanup);

describe('selection across server pages', () => {
  it.each(['image', 'router'] as const)(
    'clears the old selection when the %s changes without a CRUD id',
    async (change) => {
      const router = createRouter('products', (params) =>
        page(params.image === 'first' ? first : second),
      );
      const catalog = renderCatalog(router);
      await screen.findByText(first.name);
      fireEvent.click(rowCheckbox());
      expect(screen.getByRole('button', { name: 'Export selection' })).toBeTruthy();
      if (change === 'image') catalog.change(router, 'second');
      else
        catalog.change(
          createRouter('other-products', () => page(second)),
          'first',
        );
      await screen.findByText(second.name);
      expect(screen.queryByRole('button', { name: 'Export selection' })).toBeNull();
      expect(rowCheckbox().getAttribute('aria-checked')).toBe('false');
    },
  );

  it('disables both checkboxes on previous results while a new search is loading', async () => {
    let finish!: (result: Page) => void;
    const pending = new Promise<Page>((resolve) => {
      finish = resolve;
    });
    const load = vi.fn((params: ListInput) => (params.search ? pending : page(first)));
    renderCatalog(createRouter('products', load));
    await screen.findByText(first.name);
    fireEvent.change(screen.getByPlaceholderText('搜索'), {
      target: { value: second.name },
    });
    await waitFor(() =>
      expect(load).toHaveBeenCalledWith(expect.objectContaining({ search: second.name })),
    );
    expect(screen.getByText(first.name)).toBeTruthy();
    const header = screen.getByRole<HTMLButtonElement>('checkbox', {
      name: 'Select all',
    });
    expect(header.disabled).toBe(true);
    expect(rowCheckbox().disabled).toBe(true);
    fireEvent.click(header);
    fireEvent.click(rowCheckbox());
    await act(async () => {
      finish(page(second));
    });
    await screen.findByText(second.name);
    expect(rowCheckbox().disabled).toBe(false);
    expect(screen.queryByRole('button', { name: 'Export selection' })).toBeNull();
  });

  it('keeps selections when the router uses offset pagination', async () => {
    const router = createRouter('offset-products', (input) =>
      page(input.offset ? second : first),
    );
    const catalog = renderCatalog(
      router,
      ({ page, perPage, sort, ...filters }, image) => ({
        ...filters,
        image,
        offset: (page - 1) * perPage,
        limit: perPage,
        orderBy: sort,
      }),
    );
    await screen.findByText(first.name);
    fireEvent.click(rowCheckbox());
    fireEvent.click(screen.getByRole('button', { name: '下一页' }));
    await screen.findByText(second.name);
    fireEvent.click(rowCheckbox());
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Export selection' }));
    });
    expect(catalog.onExport).toHaveBeenCalledWith(
      expect.objectContaining({ rows: [first, second] }),
    );
  });

  it.each(['success', 'failure'] as const)(
    'reconciles a single-row deletion after %s and preserves the other page',
    async (outcome) => {
      let products = [first, second, third];
      const remove = vi.fn(async (id: string) => {
        if (outcome === 'failure') throw new Error('Delete failed');
        products = products.filter((row) => row.id !== id);
      });
      const catalog = renderCatalog(
        createRouter(
          'products',
          (params) => page(products[params.page - 1]!, products.length),
          remove,
        ),
      );
      await screen.findByText(first.name);
      fireEvent.click(rowCheckbox());
      fireEvent.click(screen.getByRole('button', { name: '下一页' }));
      await screen.findByText(second.name);
      fireEvent.click(rowCheckbox());
      fireEvent.pointerDown(screen.getByRole('button', { name: 'Open menu' }));
      fireEvent.click(await screen.findByRole('menuitem', { name: '删除' }));
      const dialog = await screen.findByRole('alertdialog');
      fireEvent.click(within(dialog).getByRole('button', { name: '确认删除' }));
      await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
      await screen.findByText(outcome === 'success' ? third.name : second.name);
      expect(remove).toHaveBeenCalledWith(second.id);
      await act(async () => {
        fireEvent.click(screen.getByRole('button', { name: 'Export selection' }));
      });
      expect(catalog.onExport).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'selected',
          rows: outcome === 'success' ? [first] : [first, second],
        }),
      );
    },
  );

  it('clears a settled zero-page result and preserves selection while loading', () => {
    const table = renderStandalone([first], 2);
    fireEvent.click(rowCheckbox());
    table.show([], 0, 'id', true);
    expect(table.selection()).toEqual([first]);
    table.show([], 0);
    expect(table.selection()).toEqual([]);
  });

  it('keeps first-page selections when a refresh leaves the current page out of range', () => {
    const table = renderStandalone([first], 2);
    fireEvent.click(rowCheckbox());
    navigate(2);
    table.show([second], 2);
    table.show([], 1);
    expect(table.selection()).toEqual([first]);
    navigate(1);
    table.show([first], 1);
    expect(rowCheckbox().getAttribute('aria-checked')).toBe('true');
  });

  it('rebuilds row IDs when the same data array is used with a new idKey', () => {
    const rows = [first];
    const table = renderStandalone(rows, 2);
    table.show(rows, 2, 'sku');
    fireEvent.click(rowCheckbox());
    navigate(2);
    table.show([second], 2, 'sku');
    expect(rowCheckbox().getAttribute('aria-checked')).toBe('false');
    expect(table.selection()).toEqual([first]);
  });
});
