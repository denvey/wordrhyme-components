import { describe, expect, it, vi } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { sql } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
import { z } from 'zod';
import { createCrudRouter } from './_factory';

function setup(existing: boolean, inferColumnName = false) {
  const table = pgTable('versioned_items', {
    id: text('id').primaryKey(),
    totalPriceCents: (inferColumnName
      ? integer()
      : integer('total_price_cents')
    ).notNull(),
    version: integer('version').notNull().default(1),
  });
  const queries: Array<{ query: string; params: unknown[] }> = [];
  const db = drizzle(
    async (query, params) => {
      queries.push({ query, params });
      if (query.startsWith('select')) {
        return { rows: existing ? [['item', 100, 7]] : [] };
      }
      return {
        rows: query.includes('returning "id",') ? [['item', 200, 8]] : [['item']],
      };
    },
    inferColumnName ? { casing: 'snake_case' } : {},
  );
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

  it.each([false, true])(
    'uses physical import columns and server updates (inferred=%s)',
    async (inferred) => {
      const { caller, queries } = setup(true, inferred);
      await caller.import({
        rows: [{ id: 'item', totalPriceCents: 200, version: 2 }],
        onConflict: 'upsert',
      });
      const statement = queries.find((entry) => entry.query.startsWith('insert'))!;
      expect(statement.query).toContain(
        '"total_price_cents" = "excluded"."total_price_cents"',
      );
      expect(statement.query).not.toContain('"totalPriceCents"');
      expect(statement.query).not.toContain('"excluded"."version"');
      expect(statement.query).toContain('"version" = "versioned_items"."version" + 1');
      expect(statement.params).toContain(1);
      expect(statement.params).not.toContain(2);
    },
  );
});

describe.each(['id', 'recordKey'])('upsert conflict identity with %s', (idField) => {
  const identityTable = pgTable(`injected_${idField}`, {
    [idField]: text('record_key').primaryKey(),
    title: text('title').notNull(),
  });
  it('keeps the imported key for conflict updates and extension writes', async () => {
    const queries: Array<{ query: string; params: unknown[] }> = [];
    const db = drizzle(async (query, params) => {
      queries.push({ query, params });
      return { rows: [[params[0]]] };
    });
    const saveExtraValuesMany = vi.fn();
    const router = createCrudRouter({
      id: 'shop.items',
      table: identityTable,
      idField,
      inject: (_, operation) =>
        operation === 'update' ? { [idField]: 'replacement' } : {},
    });
    const caller = router.createCaller({
      db,
      tx: db,
      crudExtensions: { saveExtraValuesMany },
    } as any) as any;
    await caller.import({
      rows: [{ [idField]: 'original', title: 'after', ext: { color: 'red' } }],
      onConflict: 'upsert',
    });
    const insert = queries.find((entry) => entry.query.startsWith('insert'))!;
    expect(insert.params).toEqual(['original', 'after']);
    expect(insert.query.split('do update set')[1]).not.toContain('"record_key" =');
    expect(saveExtraValuesMany).toHaveBeenCalledWith(
      expect.objectContaining({
        rows: [
          expect.objectContaining({
            entityId: 'original',
            extraValues: { color: 'red' },
          }),
        ],
      }),
    );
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
      const caller = router.createCaller({ db } as any) as any;
      const result = await caller.upsert({
        [idField]: 'original',
      });
      expect(result.data[idField]).toBe('original');
      await caller.import({ rows: [{ [idField]: 'original' }], onConflict: 'upsert' });
      const inserts = queries.filter((query) => query.startsWith('insert'));
      expect(inserts).toHaveLength(2);
      for (const query of inserts) {
        expect(query).toContain(
          `do update set "record_key" = "key_only_${idField}"."record_key"`,
        );
      }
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
