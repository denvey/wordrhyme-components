import { describe, expect, it } from 'vitest';
import { drizzle } from 'drizzle-orm/pg-proxy';
import { sql } from 'drizzle-orm';
import { integer, pgTable, text } from 'drizzle-orm/pg-core';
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
