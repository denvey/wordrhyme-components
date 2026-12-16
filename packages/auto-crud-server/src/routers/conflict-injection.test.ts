import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { sql } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { createCrudRouter } from './_factory';

const table = pgTable('versioned_items', {
  id: text('id').primaryKey(),
  totalPriceCents: integer('total_price_cents').notNull(),
  version: integer('version').notNull().default(1),
});
function setup(existing: boolean) {
  const queries: Array<{ query: string; params: unknown[] }> = [];
  const db = drizzle(async (query, params) => {
    queries.push({ query, params });
    if (query.startsWith('select')) {
      return { rows: existing ? [['item', 100, 7]] : [] };
    }
    return { rows: query.includes('returning "id",') ? [['item', 200, 8]] : [['item']] };
  });
  const router = createCrudRouter({
    table,
    inject: (_ctx, operation) =>
      operation === 'create' ? { version: 1 } : { version: sql`${table.version} + 1` },
  });
  return { queries, caller: router.createCaller({ db } as any) as any };
}

describe('conflict write injection', () => {
  it.each([false, true])(
    'keeps update expressions out of INSERT when existing=%s',
    async (existing) => {
      const { caller, queries } = setup(existing);
      await caller.upsert({ id: 'item', totalPriceCents: 200 });
      const statement = queries.find((entry) => entry.query.startsWith('insert'))!;
      const [insert, update] = statement.query.split('on conflict');
      expect(insert).not.toContain('"versioned_items"."version"');
      expect(statement.params).toContain(1);
      expect(update).toContain('"version" = "versioned_items"."version" + 1');
      expect(update!.match(/\+ 1/g)).toHaveLength(1);
    },
  );

  it('uses physical import columns and lets update injection override stale input', async () => {
    const { caller, queries } = setup(true);
    await caller.import({
      rows: [{ id: 'item', totalPriceCents: 200, version: 2 }],
      onConflict: 'upsert',
    });
    const statement = queries.find((entry) => entry.query.startsWith('insert'))!;
    expect(statement.query).toContain(
      '"total_price_cents" = excluded."total_price_cents"',
    );
    expect(statement.query).not.toContain('excluded."totalPriceCents"');
    expect(statement.query).not.toContain('excluded."version"');
    expect(statement.query).toContain('"version" = "versioned_items"."version" + 1');
    expect(statement.params).toContain(1);
    expect(statement.params).not.toContain(2);
  });
});

describe.each(['id', 'recordKey'])('upsert conflict identity with %s', (idField) => {
  const identityTable = pgTable(`injected_${idField}`, {
    [idField]: text('record_key').primaryKey(),
    title: text('title').notNull(),
  });
  function identitySetup(existing: boolean) {
    const queries: Array<{ query: string; params: unknown[] }> = [];
    const authorize = vi.fn(() => true);
    const db = drizzle(async (query, params) => {
      queries.push({ query, params });
      if (query.startsWith('select'))
        return { rows: existing ? [[params[0], 'before']] : [] };
      // Return the identity actually passed to INSERT, rather than discarding VALUES.
      return { rows: [[params[0], 'after']] };
    });
    const router = createCrudRouter({
      table: identityTable,
      idField,
      schema: z.object({ [idField]: z.string().optional(), title: z.string() }),
      selectSchema: z.object({ [idField]: z.string(), title: z.string() }),
      inject: (_ctx, operation) =>
        operation === 'create'
          ? { [idField]: 'generated', title: 'server-created' }
          : { [idField]: 'update-generated', title: 'server-updated' },
      authorize,
    });
    return { caller: router.createCaller({ db } as any) as any, queries, authorize };
  }
  it.each([
    { existing: true, key: 'original' },
    { existing: false, key: 'original' },
    { existing: true, key: '' },
  ])(
    'keeps the explicit lookup key through INSERT when existing=$existing key="$key"',
    async ({ existing, key }) => {
      const { caller, queries, authorize } = identitySetup(existing);
      const result = await caller.upsert({ [idField]: key, title: 'after' });
      expect(queries[0]?.params).toEqual([key]);
      const insert = queries.find((entry) => entry.query.startsWith('insert'))!;
      expect(insert.params[0]).toBe(key);
      expect(insert.params).not.toContain('generated');
      expect(insert.params).not.toContain('update-generated');
      expect(insert.query.split('do update set')[1]).not.toContain('"record_key" =');
      expect(insert.params).toContain('server-created');
      expect(insert.params).toContain('server-updated');
      expect(result.data[idField]).toBe(key);
      expect(result.isNew).toBe(!existing);
      if (existing)
        expect(authorize).toHaveBeenCalledWith(
          expect.anything(),
          expect.objectContaining({ [idField]: key }),
          'update',
        );
    },
  );
  it.each([false, true])(
    'returns an unchanged identity for a key-only conflict update (undefined injection=%s)',
    async (undefinedInjection) => {
      const keyTable = pgTable(`key_only_${idField}`, {
        [idField]: text('record_key').primaryKey(),
        title: text('title').default(''),
      });
      const queries: string[] = [];
      const db = drizzle(async (query) => {
        queries.push(query);
        return { rows: [['original', '']] };
      });
      const router = createCrudRouter({
        table: keyTable,
        idField,
        inject: () => (undefinedInjection ? { title: undefined } : {}),
      });
      const result = await (router.createCaller({ db } as any) as any).upsert({
        [idField]: 'original',
      });
      expect(result.data[idField]).toBe('original');
      expect(queries.find((query) => query.startsWith('insert'))).toContain(
        `do update set "record_key" = "key_only_${idField}"."record_key"`,
      );
    },
  );
  it('keeps create injection overriding an explicit key on ordinary create', async () => {
    const { caller, queries } = identitySetup(false);
    const result = await caller.create({ [idField]: 'original', title: 'after' });
    expect(queries.find((entry) => entry.query.startsWith('insert'))?.params[0]).toBe(
      'generated',
    );
    expect(result[idField]).toBe('generated');
  });
  it('uses create injection to generate an omitted key', async () => {
    const { caller, queries } = identitySetup(false);
    const result = await caller.upsert({ title: 'after' });
    expect(queries.some((entry) => entry.query.startsWith('select'))).toBe(false);
    expect(queries.find((entry) => entry.query.startsWith('insert'))?.params[0]).toBe(
      'generated',
    );
    expect(result.data[idField]).toBe('generated');
  });
});
