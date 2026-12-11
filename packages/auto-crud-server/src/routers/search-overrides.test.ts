import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { sql } from 'drizzle-orm';
import { pgTable, text } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { baseListInputSchema, createCrudRouter } from './_factory';
import type { CrudExtensionMetadata, CrudExtensionsProvider } from '../types/config';

const records = pgTable('records', {
  id: text('id').primaryKey(),
  title: text('title'),
  reference: text('reference'),
  email: text('email'),
  phone: text('phone'),
});
const schema = z.object({
  id: z.string(),
  title: z.string().nullable(),
  reference: z.string().nullable(),
  email: z.string().nullable(),
  phone: z.string().nullable(),
});
type SearchInput = Pick<
  z.input<typeof baseListInputSchema>,
  'search' | 'filters' | 'joinOperator'
>;

type Caller = {
  meta(): Promise<{ capabilities: { search: { enabled: boolean; fields: string[] } } }>;
  list(input: SearchInput): Promise<unknown>;
  export(input: SearchInput): Promise<unknown>;
  counts(input: { queries: Array<SearchInput & { key: string }> }): Promise<unknown>;
};

function fixture(
  metadata: CrudExtensionMetadata = {},
  disabled = false,
  searchMode?: 'text' | 'terms',
) {
  const execute = vi.fn(async (query: string, _params: unknown[]) => ({
    rows: query.includes('count(') ? [[0]] : [],
  }));
  const raw = drizzle(execute);
  const db = Object.assign(raw, {
    $counts: async (table: typeof records, conditions: Record<string, unknown>) => {
      const entries = Object.entries(conditions);
      const selection = Object.fromEntries(
        entries.map(([, where], i) => [
          `c${i}`,
          sql<number>`count(*) filter (where ${where ?? sql`true`})::int`,
        ]),
      );
      const [row] = await raw.select(selection).from(table);
      return Object.fromEntries(entries.map(([key], i) => [key, row![`c${i}`]]));
    },
  });
  const getMetadata = vi.fn(async () => metadata);
  const buildConditions = vi.fn<NonNullable<CrudExtensionsProvider['buildConditions']>>(
    async () => ({ search: sql`false` }),
  );
  const router = createCrudRouter({
    id: 'com.example.records',
    table: records,
    schema,
    selectSchema: schema,
    counts: true,
    search: disabled ? false : ['title', 'reference', 'email', 'phone'],
    searchMode,
  });
  const context = {
    db,
    crudExtensions: { getMetadata, buildConditions },
  };
  const caller = router.createCaller(context) as unknown as Caller;
  return { caller, router, db, execute, getMetadata, buildConditions };
}

describe('trusted field search overrides', () => {
  it.each(['list', 'export', 'counts'] as const)(
    'excludes disabled base fields from %s predicates',
    async (operation) => {
      const f = fixture({
        fields: {
          reference: { search: false },
          email: { search: false },
          phone: { search: false },
        },
      });
      if (operation === 'counts') {
        await f.caller.counts({ queries: [{ key: 'all', search: ' 2244 ' }] });
      } else {
        await f.caller[operation]({ search: ' 2244 ' });
      }
      for (const [query, params] of f.execute.mock.calls) {
        expect(query).toContain('"title" ilike');
        for (const field of ['reference', 'email', 'phone']) {
          expect(query).not.toContain(`"${field}" ilike`);
        }
        expect(params).toContain('%2244%');
      }
      expect(f.execute).toHaveBeenCalled();
      expect((await f.caller.meta()).capabilities.search).toEqual({
        enabled: true,
        fields: ['title'],
      });
    },
  );

  it('preserves base search when no override exists and does not expand the whitelist', async () => {
    const f = fixture({ fields: { id: { search: true } } });
    await f.caller.list({ search: '2244' });
    const query = f.execute.mock.calls[0]![0];
    for (const field of ['title', 'reference', 'email', 'phone']) {
      expect(query).toContain(`"${field}" ilike`);
    }
    expect(query).not.toContain('"id" ilike');
    expect((await f.caller.meta()).capabilities.search.fields).toEqual([
      'title',
      'reference',
      'email',
      'phone',
    ]);
  });

  it.each(['list', 'export', 'counts'] as const)(
    'fails closed in %s when every field is disabled',
    async (operation) => {
      const f = fixture({
        fields: Object.fromEntries(
          ['title', 'reference', 'email', 'phone'].map((id) => [id, { search: false }]),
        ),
      });
      f.buildConditions.mockResolvedValueOnce({});
      const request =
        operation === 'counts'
          ? f.caller.counts({ queries: [{ key: 'all', search: '2244' }] })
          : f.caller[operation]({ search: '2244' });
      await expect(request).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
      expect(f.execute).not.toHaveBeenCalled();
      expect((await f.caller.meta()).capabilities.search).toEqual({
        enabled: false,
        fields: [],
      });
    },
  );

  it('preserves extension-only search without enumerated capability fields', async () => {
    const f = fixture({
      fields: Object.fromEntries(
        ['title', 'reference', 'email', 'phone'].map((id) => [id, { search: false }]),
      ),
      capabilities: {
        search: { enabled: true, fields: [] },
        filters: { enabled: false, fields: [] },
        sort: { enabled: false, fields: [] },
      },
    });
    f.buildConditions.mockResolvedValue({
      search: sql`exists (select 1 where ${'extension'} = ${'2244'})`,
    });
    await f.caller.list({ search: '2244' });
    expect(f.execute.mock.calls[0]![0]).toContain('exists');
    expect((await f.caller.meta()).capabilities.search).toEqual({
      enabled: true,
      fields: [],
    });
  });

  it('keeps the router-wide search disable above provider capabilities', async () => {
    const f = fixture(
      {
        capabilities: {
          search: { enabled: true, fields: ['reference'] },
          filters: { enabled: false, fields: [] },
          sort: { enabled: false, fields: [] },
        },
      },
      true,
    );
    expect((await f.caller.meta()).capabilities.search).toEqual({
      enabled: false,
      fields: [],
    });
  });

  it('does not load metadata for requests without a search term', async () => {
    const f = fixture();
    await f.caller.list({});
    await f.caller.export({});
    expect(f.getMetadata).not.toHaveBeenCalled();
  });

  it('preserves compatibility with providers without getMetadata', async () => {
    const f = fixture();
    const context = {
      db: f.db,
      crudExtensions: { buildConditions: f.buildConditions },
    };
    const caller = f.router.createCaller(context) as unknown as Caller;
    await caller.list({ search: '2244' });
    expect(f.execute.mock.calls[0]![0]).toContain('"email" ilike');
    expect(f.getMetadata).not.toHaveBeenCalled();
  });
});

describe('multiple search terms', () => {
  for (const operation of ['list', 'export', 'counts'] as const) {
    it.each([',', '，', '、'])(
      `uses OR search in ${operation} with %s`,
      async (separator) => {
        const f = fixture({}, false, 'terms');
        f.buildConditions.mockImplementation(async ({ search }) => ({
          search: sql`'projection' ilike ${`%${search}%`}`,
        }));
        const input = { search: ['order54', 'order50', 'order49'].join(separator) };
        if (operation === 'counts') {
          await f.caller.counts({ queries: [{ key: 'all', ...input }] });
        } else {
          await f.caller[operation](input);
        }
        expect(f.buildConditions.mock.calls.map(([input]) => input.search)).toEqual([
          'order54',
          'order50',
          'order49',
        ]);
        expect(f.execute).toHaveBeenCalled();
        for (const [query, params] of f.execute.mock.calls) {
          expect(query).toContain('"title" ilike');
          expect(query).toContain("'projection' ilike");
          expect(query).toContain(' or ');
          for (const term of ['order54', 'order50', 'order49']) {
            expect(params).toContain(`%${term}%`);
          }
          expect(params).not.toContain(`%${input.search}%`);
        }
      },
    );
  }

  it('trims mixed separators and ignores empty and duplicate terms', async () => {
    const f = fixture({}, false, 'terms');
    await f.caller.list({ search: ' , order54 ， 、order50, order54、 ' });
    expect(f.buildConditions.mock.calls.map(([input]) => input.search)).toEqual([
      'order54',
      'order50',
    ]);
    expect(f.execute.mock.calls[0]![1]).not.toContain('%%');
  });

  it('preserves multiple terms without an extension provider', async () => {
    const f = fixture({}, false, 'terms');
    const caller = f.router.createCaller({ db: f.db }) as unknown as Caller;
    await caller.list({ search: 'order54、order50' });
    expect(f.execute.mock.calls[0]![1]).toEqual(
      expect.arrayContaining(['%order54%', '%order50%']),
    );
    expect(f.buildConditions).not.toHaveBeenCalled();
  });

  it('supports multiple terms when only extension fields are searchable', async () => {
    const f = fixture(
      {
        fields: Object.fromEntries(
          ['title', 'reference', 'email', 'phone'].map((id) => [id, { search: false }]),
        ),
      },
      false,
      'terms',
    );
    f.buildConditions.mockImplementation(async ({ search }) => ({
      search: sql`'projection' ilike ${`%${search}%`}`,
    }));
    await f.caller.list({ search: 'order54、order50' });
    const [query, params] = f.execute.mock.calls[0]!;
    expect(query).not.toContain('"title" ilike');
    expect(query).toContain("('projection' ilike");
    expect(query).toContain(' or ');
    expect(params).toEqual(expect.arrayContaining(['%order54%', '%order50%']));
  });

  it('keeps base and extension filters outside the OR search and builds filters once', async () => {
    const f = fixture({}, false, 'terms');
    f.buildConditions.mockImplementation(async ({ filters, search }) => ({
      ...(filters.length ? { filter: sql`'status' = ${'review'}` } : {}),
      search: sql`'projection' ilike ${`%${search}%`}`,
    }));
    await f.caller.list({
      search: 'order54、order50',
      joinOperator: 'and',
      filters: [
        {
          id: 'reference',
          value: 'store',
          variant: 'text',
          operator: 'eq',
          filterId: 'store',
        },
        {
          id: 'status',
          value: 'review',
          variant: 'select',
          operator: 'eq',
          filterId: 'status',
        },
      ],
    });
    expect(f.buildConditions.mock.calls.map(([input]) => input.filters.length)).toEqual([
      1, 0,
    ]);
    for (const [query, params] of f.execute.mock.calls) {
      expect(query).toContain('"reference" =');
      expect(query).toContain("'status' =");
      expect(query).toContain(' and ');
      expect(query).toContain(' or ');
      expect(params).toEqual(
        expect.arrayContaining(['store', 'review', '%order54%', '%order50%']),
      );
    }
  });
});

describe('ordinary text search compatibility', () => {
  for (const operation of ['list', 'export', 'counts'] as const) {
    it.each([
      [undefined, 'ACME, Inc'],
      ['text', 'ACME, Inc'],
      [undefined, '公司、分部'],
      ['text', '公司、分部'],
      [undefined, '公司，分部'],
      ['text', '公司，分部'],
    ] as const)(
      `keeps the full text in ${operation} with mode %s`,
      async (mode, search) => {
        const f = fixture({}, false, mode);
        f.buildConditions.mockImplementation(async ({ search }) => ({
          search: sql`'projection' ilike ${`%${search}%`}`,
        }));
        if (operation === 'counts') {
          await f.caller.counts({ queries: [{ key: 'all', search }] });
        } else {
          await f.caller[operation]({ search });
        }
        expect(f.buildConditions).toHaveBeenCalledOnce();
        expect(f.buildConditions.mock.calls[0]![0].search).toBe(search);
        expect(f.execute).toHaveBeenCalled();
        for (const [query, params] of f.execute.mock.calls) {
          expect(query).toContain('"title" ilike');
          expect(query).toContain("'projection' ilike");
          expect(params.filter((value) => typeof value === 'string')).toEqual(
            Array(5).fill(`%${search}%`),
          );
        }
      },
    );
  }

  it('preserves full text without an extension provider by default', async () => {
    const f = fixture();
    const caller = f.router.createCaller({ db: f.db }) as unknown as Caller;
    await caller.list({ search: 'ACME, Inc' });
    expect(
      f.execute.mock.calls[0]![1].filter((value) => typeof value === 'string'),
    ).toEqual(Array(4).fill('%ACME, Inc%'));
  });
});
