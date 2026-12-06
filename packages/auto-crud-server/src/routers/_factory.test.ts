import { describe, it, expect, expectTypeOf, vi } from 'vitest';
import { z } from 'zod';
import { z as z3 } from 'zod/v3';
import { sql } from 'drizzle-orm';
import {
  PgDialect,
  bigint,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import {
  baseExportInputSchema,
  baseGetInputSchema,
  baseListInputSchema,
  createCrudRouter,
} from './_factory';
import type { CrudRouterConfig } from '../types/config';

// ============================================================
// Mock 数据和 Schema
// ============================================================

const taskSchema = z.object({
  id: z.string(),
  title: z.string(),
  status: z.enum(['todo', 'done']),
  createdAt: z.date().optional(),
});

const insertTaskSchema = taskSchema.omit({ id: true, createdAt: true }).extend({
  id: z.string().optional(),
});

const updateTaskSchema = taskSchema.partial().omit({ id: true, createdAt: true });

type Task = z.infer<typeof taskSchema>;
type ListCaller = {
  list: (input: Record<string, unknown>) => Promise<any>;
};
type CrudCaller = {
  export: (input: Record<string, unknown>) => Promise<any>;
  get: (input: string | Record<string, unknown>) => Promise<any>;
  list: (input: Record<string, unknown>) => Promise<any>;
};
type MutationCaller = {
  create: (input: Record<string, unknown>) => Promise<any>;
  createMany: (input: Array<Record<string, unknown>>) => Promise<any>;
  import: (input: {
    rows: Array<Record<string, unknown>>;
    onConflict: string;
  }) => Promise<any>;
  upsert: (input: Record<string, unknown>) => Promise<any>;
  update: (input: { id: string; data: Record<string, unknown> }) => Promise<any>;
  updateMany: (input: { ids: string[]; data: Record<string, unknown> }) => Promise<any>;
};
type MetadataCaller = {
  meta: () => Promise<any>;
};

// Mock 数据库
function createMockDb() {
  const data: Task[] = [
    { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
    { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
  ];

  return {
    data,
    select: vi.fn().mockReturnThis(),
    from: vi.fn().mockReturnThis(),
    where: vi.fn().mockImplementation(() => ({
      then: (resolve: (value: Task[]) => void) => resolve([data[0]!]),
    })),
    insert: vi.fn().mockReturnThis(),
    values: vi.fn().mockReturnThis(),
    returning: vi
      .fn()
      .mockImplementation(() => [{ id: 'new-id', title: 'New Task', status: 'todo' }]),
    update: vi.fn().mockReturnThis(),
    set: vi.fn().mockReturnThis(),
    delete: vi.fn().mockReturnThis(),
    onConflictDoUpdate: vi.fn().mockReturnThis(),
    $dynamic: vi.fn().mockReturnThis(),
    limit: vi.fn().mockReturnThis(),
    offset: vi.fn().mockReturnThis(),
    orderBy: vi.fn().mockReturnThis(),
  };
}

function createListMockDb(rows: Task[]) {
  const builders: any[] = [];

  const createSelectBuilder = (getRows: () => unknown[]) => {
    let limitValue: number | undefined;
    let offsetValue = 0;

    const builder = {
      from: vi.fn(() => builder),
      where: vi.fn(() => builder),
      $dynamic: vi.fn(() => builder),
      orderBy: vi.fn(() => builder),
      limit: vi.fn((value: number) => {
        limitValue = value;
        return builder;
      }),
      offset: vi.fn((value: number) => {
        offsetValue = value;
        return builder;
      }),
      then: (resolve: (value: unknown[]) => void, reject: (reason: unknown) => void) => {
        const result = getRows();
        const paged =
          limitValue === undefined
            ? result
            : result.slice(offsetValue, offsetValue + limitValue);
        return Promise.resolve(paged).then(resolve, reject);
      },
    };

    builders.push(builder);
    return builder;
  };

  return {
    builders,
    select: vi.fn((selection?: Record<string, unknown>) => {
      if (selection && 'count' in selection) {
        return createSelectBuilder(() => [{ count: rows.length }]);
      }
      return createSelectBuilder(() => rows);
    }),
  };
}

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise;
    reject = rejectPromise;
  });

  return { promise, reject, resolve };
}

function createDeferredListMockDb(rows: Task[]) {
  const data = createDeferred<Task[]>();
  const count = createDeferred<Array<{ count: number }>>();
  const started: string[] = [];

  const createSelectBuilder = (
    kind: 'data' | 'count',
    result: Promise<Task[] | Array<{ count: number }>>,
  ) => {
    const builder = {
      from: vi.fn(() => builder),
      where: vi.fn(() => builder),
      $dynamic: vi.fn(() => builder),
      orderBy: vi.fn(() => builder),
      limit: vi.fn(() => builder),
      offset: vi.fn(() => builder),
      then: (
        onFulfilled: (value: Task[] | Array<{ count: number }>) => unknown,
        onRejected: (reason: unknown) => unknown,
      ) => {
        started.push(kind);
        return result.then(onFulfilled, onRejected);
      },
    };

    return builder;
  };

  return {
    count,
    data,
    started,
    select: vi.fn((selection?: Record<string, unknown>) =>
      selection && 'count' in selection
        ? createSelectBuilder('count', count.promise)
        : createSelectBuilder('data', data.promise),
    ),
    rows,
  };
}

function createBatchWriteMockDb(rows: Task[]) {
  const tx = {
    insert: vi.fn(() => tx),
    values: vi.fn(() => tx),
    onConflictDoNothing: vi.fn(() => tx),
    returning: vi.fn(() => rows),
  };
  const db = {
    transaction: vi.fn(async (callback: (transaction: typeof tx) => Promise<unknown>) =>
      callback(tx),
    ),
  };

  return { db, tx };
}

function collectSqlText(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) return value.map(collectSqlText).join('');
  if (typeof value !== 'object') return '';

  const object = value as { value?: unknown; queryChunks?: unknown };

  if (Array.isArray(object.value)) {
    return collectSqlText(object.value);
  }

  if (Array.isArray(object.queryChunks)) {
    return collectSqlText(object.queryChunks);
  }

  return '';
}

// Mock table
const mockTable = {
  id: { dataType: 'string', name: 'id' },
  title: { dataType: 'string', name: 'title' },
  status: { dataType: 'string', name: 'status' },
  deletedAt: { dataType: 'date', name: 'deletedAt' },
} as any;

const bigintTasks = pgTable('bigint_tasks', {
  id: bigint('id', { mode: 'string' }).primaryKey(),
  title: text('title').notNull(),
});

const bigintTaskSchema = z.object({
  id: z.string(),
  title: z.string(),
});

function listWhereQueries(db: ReturnType<typeof createListMockDb>) {
  const dialect = new PgDialect();
  return db.builders.map((builder) =>
    dialect.sqlToQuery(builder.where.mock.calls[0]?.[0] as never),
  );
}

// Mock procedure
const mockProcedure = {
  meta: vi.fn().mockReturnThis(),
  input: vi.fn().mockReturnThis(),
  output: vi.fn().mockReturnThis(),
  query: vi.fn().mockReturnThis(),
  mutation: vi.fn().mockReturnThis(),
};

const mockProcedureWithMeta = {
  ...mockProcedure,
  meta: vi.fn().mockReturnThis(),
};

function createProcedureMock() {
  return {
    meta: vi.fn().mockReturnThis(),
    input: vi.fn().mockReturnThis(),
    output: vi.fn().mockReturnThis(),
    query: vi.fn().mockReturnThis(),
    mutation: vi.fn().mockReturnThis(),
  };
}

// ============================================================
// 测试套件
// ============================================================

describe('createCrudRouter', () => {
  describe('基础配置', () => {
    it('should create router with all 8 CRUD procedures', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
      };

      const router = createCrudRouter(config);

      // 验证返回的 router 有 procedures 属性
      expect(router).toHaveProperty('procedures');
      expect(router.procedures).toHaveProperty('list');
      expect(router.procedures).toHaveProperty('get');
      expect(router.procedures).toHaveProperty('create');
      expect(router.procedures).toHaveProperty('update');
      expect(router.procedures).toHaveProperty('delete');
      expect(router.procedures).toHaveProperty('deleteMany');
      expect(router.procedures).toHaveProperty('updateMany');
      expect(router.procedures).toHaveProperty('upsert');
    });

    it("should use default idField as 'id'", () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
      };

      // 不应抛出错误
      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should accept custom idField', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        idField: 'customId',
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should omit default managed audit fields and custom omitFields from derived schemas', () => {
      const auditTable = pgTable('audit_items', {
        id: text('id').primaryKey(),
        title: text('title').notNull(),
        organizationId: text('organization_id'),
        createdAt: timestamp('created_at'),
        updatedAt: timestamp('updated_at'),
        createdBy: text('created_by'),
        createdByType: text('created_by_type'),
        updatedBy: text('updated_by'),
        updatedByType: text('updated_by_type'),
      });
      const createProcedure = createProcedureMock();
      const updateProcedure = createProcedureMock();

      createCrudRouter({
        table: auditTable,
        omitFields: ['organizationId'],
        procedure: {
          create: createProcedure as any,
          update: updateProcedure as any,
          default: createProcedureMock() as any,
        },
      });

      const createSchema = createProcedure.input.mock.calls[0]?.[0] as
        | z.ZodObject<z.ZodRawShape>
        | undefined;
      expect(createSchema?.shape).toHaveProperty('title');
      expect(createSchema?.shape).not.toHaveProperty('id');
      expect(createSchema?.shape).not.toHaveProperty('organizationId');
      expect(createSchema?.shape).not.toHaveProperty('createdAt');
      expect(createSchema?.shape).not.toHaveProperty('updatedAt');
      expect(createSchema?.shape).not.toHaveProperty('createdBy');
      expect(createSchema?.shape).not.toHaveProperty('createdByType');
      expect(createSchema?.shape).not.toHaveProperty('updatedBy');
      expect(createSchema?.shape).not.toHaveProperty('updatedByType');

      const updateInputSchema = updateProcedure.input.mock.calls[0]?.[0] as
        | z.ZodObject<z.ZodRawShape>
        | undefined;
      const updateDataSchema = updateInputSchema?.shape.data as
        | (z.ZodObject<z.ZodRawShape> & { shape: z.ZodRawShape })
        | undefined;
      expect(updateDataSchema?.shape).toHaveProperty('title');
      expect(updateDataSchema?.shape).not.toHaveProperty('createdBy');
      expect(updateDataSchema?.shape).not.toHaveProperty('createdByType');
      expect(updateDataSchema?.shape).not.toHaveProperty('updatedBy');
      expect(updateDataSchema?.shape).not.toHaveProperty('updatedByType');
    });

    it('should ignore default omit fields that are not present in derived schemas', () => {
      const minimalTable = pgTable('minimal_items', {
        id: text('id').primaryKey(),
        title: text('title').notNull(),
      });

      expect(() =>
        createCrudRouter({
          table: minimalTable,
          procedure: {
            default: createProcedureMock() as any,
          },
        }),
      ).not.toThrow();
    });

    it('should preserve optional id in auto-derived upsert schemas', () => {
      const upsertProcedure = createProcedureMock();
      const auditTable = pgTable('upsert_items', {
        id: text('id').primaryKey(),
        title: text('title').notNull(),
        createdAt: timestamp('created_at'),
      });

      createCrudRouter({
        table: auditTable,
        procedure: {
          upsert: upsertProcedure as any,
          default: createProcedureMock() as any,
        },
      });

      const upsertSchema = upsertProcedure.input.mock.calls[0]?.[0] as
        | z.ZodObject<z.ZodRawShape>
        | undefined;
      expect(upsertSchema?.shape).toHaveProperty('id');
      expect(upsertSchema?.shape).toHaveProperty('title');
      expect(upsertSchema?.shape).not.toHaveProperty('createdAt');
      expect(() => upsertSchema?.parse({ title: 'New item' })).not.toThrow();
      expect(() =>
        upsertSchema?.parse({ id: 'existing-id', title: 'Existing item' }),
      ).not.toThrow();
    });
  });

  describe('统一 procedure 配置（v2.0）', () => {
    it('should work without procedure config (default)', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
      };

      const router = createCrudRouter(config);
      expect(router.procedures).toBeDefined();
    });

    it('should work with single procedure', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        procedure: mockProcedure as any,
      };

      const router = createCrudRouter(config);
      expect(router.procedures).toBeDefined();
    });

    it('should treat a procedure builder with meta() as a single procedure', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        procedure: mockProcedureWithMeta as any,
      };

      expect(() => createCrudRouter(config)).not.toThrow();
      expect(mockProcedureWithMeta.output).toHaveBeenCalled();
    });

    it('should work with procedure map', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        procedure: {
          list: mockProcedure as any,
          get: mockProcedure as any,
          create: mockProcedure as any,
          default: mockProcedure as any,
        },
      };

      const router = createCrudRouter(config);
      expect(router.procedures).toBeDefined();
    });

    it('should work with procedure factory', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        procedure: (op: string) => mockProcedure as any,
      };

      const router = createCrudRouter(config);
      expect(router.procedures).toBeDefined();
    });

    it('should combine procedure with guard/scope/authorize', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        procedure: {
          list: mockProcedure as any,
          default: mockProcedure as any,
        },
        guard: (ctx, op) => true,
        scope: (ctx, table, op) => undefined,
        authorize: (ctx, resource, op) => true,
      };

      const router = createCrudRouter(config);
      expect(router.procedures).toBeDefined();
    });
  });

  describe('软删除配置', () => {
    it('should accept softDelete: true', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        softDelete: true,
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should accept softDelete as string (column name)', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        softDelete: 'deletedAt',
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should accept softDelete as full config', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        softDelete: {
          column: 'isDeleted',
          value: () => true,
        },
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });
  });

  describe('Middleware 配置', () => {
    it('should accept middleware config', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        middleware: {
          create: async ({ ctx, input, next }) => next(input),
        },
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should accept all middleware hooks', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        middleware: {
          list: async ({ next }) => next(),
          get: async ({ next }) => next(),
          create: async ({ next }) => next(),
          update: async ({ next }) => next(),
          delete: async ({ next }) => next(),
          deleteMany: async ({ next }) => next(),
          updateMany: async ({ next }) => next(),
          upsert: async ({ next }) => next(),
        },
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });
  });

  describe('可扩展 list 输入', () => {
    const listConfig = {
      table: mockTable,
      schema: insertTaskSchema,
      selectSchema: taskSchema,
    };

    it('should keep default list input behavior without custom listInputSchema', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      const result = await caller.list({ page: 1, perPage: 1 });

      expect(result).toMatchObject({
        total: 2,
        page: 1,
        perPage: 1,
        pageCount: 2,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.id).toBe('1');
    });

    it('keeps counting when a default route passes through an extra total field', async () => {
      const db = createListMockDb([{ id: '1', title: 'Task 1', status: 'todo' }]);
      const crudRouter = createCrudRouter({
        ...listConfig,
        listInputSchema: baseListInputSchema.passthrough(),
        middleware: {
          list: async ({ next }) => {
            const result = await next();
            expectTypeOf(result.total).toEqualTypeOf<number>();
            return result;
          },
        },
      });
      const caller = crudRouter.createCaller({ db } as any) as ListCaller;

      await expect(caller.list({ total: false })).resolves.toMatchObject({
        total: 1,
        pageCount: 1,
      });
      expect(db.select).toHaveBeenCalledTimes(2);
    });

    it('requires explicitly typed list inputs to declare total before opting in', () => {
      const schema = baseListInputSchema.extend({ total: z.boolean().optional() });
      expectTypeOf(schema).not.toMatchTypeOf<
        NonNullable<CrudRouterConfig['listInputSchema']>
      >();
    });

    it('skips only the count for an opted-in request with a union input schema', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo' },
        { id: '2', title: 'Task 2', status: 'done' },
      ];
      const db = createListMockDb(rows);
      const listInputSchema = z.discriminatedUnion('mode', [
        baseListInputSchema.extend({ mode: z.literal('simple') }).passthrough(),
        baseListInputSchema.extend({
          mode: z.literal('detailed'),
          total: z.boolean().optional(),
        }),
      ]);
      const crudRouter = createCrudRouter({
        ...listConfig,
        listInputSchema,
        middleware: {
          list: async ({ input: { page, perPage, joinOperator }, next }) => {
            const result = await next({ page, perPage, joinOperator, mode: 'simple' });
            expectTypeOf(result.total).toEqualTypeOf<number | undefined>();
            return result;
          },
        },
      });
      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      const page = { mode: 'detailed', page: 2, perPage: 1 };

      const result = await caller.list({ ...page, total: false });
      expect(result).toEqual({ data: [rows[1]], page: 2, perPage: 1, pageCount: -1 });
      expect(result).not.toHaveProperty('total');
      expect(db.select).toHaveBeenCalledTimes(1);

      await expect(caller.list({ ...page, total: 'false' })).rejects.toMatchObject({
        code: 'BAD_REQUEST',
      });

      for (const request of [
        page,
        { ...page, total: true },
        { ...page, mode: 'simple', total: false },
      ]) {
        await expect(caller.list(request)).resolves.toMatchObject({
          data: [rows[1]],
          total: 2,
          pageCount: 2,
        });
      }
      expect(db.select).toHaveBeenCalledTimes(7);
    });

    it.each(['union', 'discriminated union'])(
      'honors the selected Zod 3 %s branch',
      async (kind) => {
        const pagination = z3.object({
          page: z3.number().default(1),
          perPage: z3.number().default(10),
          joinOperator: z3.enum(['and', 'or']).default('and'),
        });
        const branches = [
          pagination.extend({ mode: z3.literal('legacy') }).passthrough(),
          pagination.extend({ mode: z3.literal('rows'), total: z3.boolean().optional() }),
        ] as const;
        const schema =
          kind === 'union' ? z3.union(branches) : z3.discriminatedUnion('mode', branches);
        const db = createListMockDb([]);
        const router = createCrudRouter({
          ...listConfig,
          listInputSchema: schema as unknown as z.ZodType<z3.infer<typeof schema>>,
        });
        const caller = router.createCaller({ db } as any) as ListCaller;

        await expect(
          caller.list({ mode: 'legacy', total: false }),
        ).resolves.toMatchObject({ total: 0, pageCount: 0 });
        await expect(caller.list({ mode: 'rows', total: false })).resolves.toMatchObject({
          pageCount: -1,
        });
        expect(db.select).toHaveBeenCalledTimes(3);
      },
    );

    it('uses the first matching union branch and skips only for an explicit false', async () => {
      const check = vi.fn(() => true);
      const listInputSchema = z
        .union([
          baseListInputSchema.extend({ mode: z.literal('legacy') }).passthrough(),
          baseListInputSchema.extend({ total: z.boolean().default(false) }),
        ])
        .refine(check);
      const db = createListMockDb([]);
      const router = createCrudRouter({ ...listConfig, listInputSchema });
      const caller = router.createCaller({ db } as any) as ListCaller;

      for (const input of [{ mode: 'legacy', total: false }, {}]) {
        await expect(caller.list(input)).resolves.toMatchObject({
          total: 0,
          pageCount: 0,
        });
      }
      const result = await caller.list({ total: false });
      expect(result).not.toHaveProperty('total');
      expect(result.pageCount).toBe(-1);
      expect(db.select).toHaveBeenCalledTimes(5);
      expect(check).toHaveBeenCalledTimes(3);
    });

    it.each<
      [string, z.ZodType<z.infer<typeof baseListInputSchema> & { total?: boolean }>]
    >([
      ['default', baseListInputSchema],
      ['optional total', baseListInputSchema.extend({ total: z.boolean().optional() })],
    ])(
      'rejects a missing total on an ordinary request (%s)',
      async (_name, listInputSchema) => {
        const db = createListMockDb([]);
        const crudRouter = createCrudRouter({
          ...listConfig,
          listInputSchema,
          middleware: {
            list: async ({ next }) => {
              const result = await next();
              Reflect.deleteProperty(result, 'total');
              return result;
            },
          },
        });
        const caller = crudRouter.createCaller({ db } as any) as ListCaller;

        await expect(caller.list({})).rejects.toMatchObject({
          code: 'INTERNAL_SERVER_ERROR',
        });
      },
    );

    it('rejects middleware output with a known page count when the total was skipped', async () => {
      const db = createListMockDb([]);
      const crudRouter = createCrudRouter({
        ...listConfig,
        listInputSchema: baseListInputSchema.extend({ total: z.boolean().optional() }),
        middleware: {
          list: async ({ next }) => ({ ...(await next()), pageCount: 0 }),
        },
      });
      const caller = crudRouter.createCaller({ db } as any) as ListCaller;

      await expect(caller.list({ total: false })).rejects.toMatchObject({
        code: 'INTERNAL_SERVER_ERROR',
      });
      expect(db.select).toHaveBeenCalledTimes(1);
    });

    it('should start list data and count queries concurrently', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ];
      const db = createDeferredListMockDb(rows);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      const resultPromise = caller.list({ page: 1, perPage: 10 });

      await vi.waitFor(() => {
        expect(db.started).toEqual(expect.arrayContaining(['data', 'count']));
      });
      db.count.resolve([{ count: 1 }]);
      db.data.resolve(rows);

      await expect(resultPromise).resolves.toMatchObject({
        data: rows,
        total: 1,
        pageCount: 1,
      });
    });

    it('should pass extended list input into list middleware', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const productListInputSchema = baseListInputSchema.extend({
        include: z
          .object({
            skus: z.boolean().optional(),
          })
          .optional(),
      });
      type ProductListInput = z.infer<typeof productListInputSchema>;
      let middlewareInput: ProductListInput | undefined;

      const crudRouter = createCrudRouter<
        typeof mockTable,
        { db: any },
        Task,
        z.infer<typeof insertTaskSchema>,
        z.infer<typeof updateTaskSchema>,
        ProductListInput
      >({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        listInputSchema: productListInputSchema,
        middleware: {
          list: async ({ input, next }) => {
            middlewareInput = input;
            return next(input);
          },
        },
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({ page: 1, perPage: 10, include: { skus: true } });

      expect(middlewareInput?.include?.skus).toBe(true);
    });

    it('should let next(input) reuse default pagination and count logic', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
        { id: '3', title: 'Task 3', status: 'todo', createdAt: new Date() },
      ]);
      const productListInputSchema = baseListInputSchema.extend({
        include: z.object({ skus: z.boolean().optional() }).optional(),
      });

      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        listInputSchema: productListInputSchema,
        middleware: {
          list: async ({ input, next }) => {
            if (input.include?.skus) {
              return next(input);
            }
            return next(input);
          },
        },
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      const result = await caller.list({
        page: 2,
        perPage: 1,
        include: { skus: true },
      });

      expect(result).toMatchObject({
        total: 3,
        page: 2,
        perPage: 1,
        pageCount: 3,
      });
      expect(result.data).toHaveLength(1);
      expect(result.data[0]?.id).toBe('2');
    });

    it('should ignore extended fields in the default list query', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
      ];
      const productListInputSchema = baseListInputSchema.extend({
        include: z.object({ skus: z.boolean().optional() }).optional(),
      });
      const createRouter = () =>
        createCrudRouter({
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
          listInputSchema: productListInputSchema,
        });

      const withIncludeCaller = createRouter().createCaller({
        db: createListMockDb(rows),
      } as any) as ListCaller;
      const withoutIncludeCaller = createRouter().createCaller({
        db: createListMockDb(rows),
      } as any) as ListCaller;

      const withInclude = await withIncludeCaller.list({
        page: 1,
        perPage: 2,
        include: { skus: true },
      });
      const withoutInclude = await withoutIncludeCaller.list({
        page: 1,
        perPage: 2,
      });

      expect(withInclude).toEqual(withoutInclude);
    });
  });

  describe('可扩展 get 输入', () => {
    it('should keep string id get input behavior without custom getInputSchema', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as CrudCaller;
      const result = await caller.get('1');

      expect(result).toMatchObject({ id: '1', title: 'Task 1' });
    });

    it('should pass extended get input into get middleware', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const productGetInputSchema = baseGetInputSchema.extend({
        include: z.object({ skus: z.boolean().optional() }).optional(),
      });
      type ProductGetInput = string | z.infer<typeof productGetInputSchema>;
      let middlewareInput: ProductGetInput | undefined;

      const crudRouter = createCrudRouter<
        typeof mockTable,
        { db: any },
        Task,
        z.infer<typeof insertTaskSchema>,
        z.infer<typeof updateTaskSchema>,
        z.infer<typeof baseListInputSchema>,
        ProductGetInput
      >({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        getInputSchema: productGetInputSchema,
        middleware: {
          get: async ({ id, input, next }) => {
            expect(id).toBe('1');
            middlewareInput = input;
            return next(input);
          },
        },
      });

      const caller = crudRouter.createCaller({ db } as any) as CrudCaller;
      const stringResult = await caller.get('1');
      const result = await caller.get({ id: '1', include: { skus: true } });

      expect(stringResult).toMatchObject({ id: '1' });
      expect(result).toMatchObject({ id: '1' });
      expect(
        typeof middlewareInput === 'string' ? undefined : middlewareInput?.include?.skus,
      ).toBe(true);
    });
  });

  describe('可扩展 export 输入', () => {
    it('should keep default export input behavior without custom exportInputSchema', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as CrudCaller;
      const result = await caller.export({ limit: 1 });

      expect(result).toMatchObject({
        total: 2,
        hasMore: true,
      });
      expect(result.data).toHaveLength(1);
    });

    it('should start export data and count queries concurrently', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ];
      const db = createDeferredListMockDb(rows);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as CrudCaller;
      const resultPromise = caller.export({ limit: 1 });

      await vi.waitFor(() => {
        expect(db.started).toEqual(expect.arrayContaining(['data', 'count']));
      });
      db.data.resolve(rows);
      db.count.resolve([{ count: 2 }]);

      await expect(resultPromise).resolves.toMatchObject({
        data: rows,
        total: 2,
        hasMore: true,
      });
    });

    it('should pass extended export input into export middleware', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const productExportInputSchema = baseExportInputSchema.extend({
        format: z.enum(['csv', 'xlsx']).optional(),
      });
      type ProductExportInput = z.infer<typeof productExportInputSchema>;
      let middlewareInput: ProductExportInput | undefined;

      const crudRouter = createCrudRouter<
        typeof mockTable,
        { db: any },
        Task,
        z.infer<typeof insertTaskSchema>,
        z.infer<typeof updateTaskSchema>,
        z.infer<typeof baseListInputSchema>,
        string,
        ProductExportInput
      >({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        exportInputSchema: productExportInputSchema,
        middleware: {
          export: async ({ input, next }) => {
            middlewareInput = input;
            return next(input);
          },
        },
      });

      const caller = crudRouter.createCaller({ db } as any) as CrudCaller;
      const result = await caller.export({ limit: 10, format: 'xlsx' });

      expect(result).toMatchObject({ total: 1, hasMore: false });
      expect(middlewareInput?.format).toBe('xlsx');
    });

    it('should ignore extended fields in the default export query', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        { id: '2', title: 'Task 2', status: 'done', createdAt: new Date() },
      ];
      const productExportInputSchema = baseExportInputSchema.extend({
        format: z.enum(['csv', 'xlsx']).optional(),
      });
      const createRouter = () =>
        createCrudRouter({
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
          exportInputSchema: productExportInputSchema,
        });

      const withFormatCaller = createRouter().createCaller({
        db: createListMockDb(rows),
      } as any) as CrudCaller;
      const withoutFormatCaller = createRouter().createCaller({
        db: createListMockDb(rows),
      } as any) as CrudCaller;

      const withFormat = await withFormatCaller.export({
        limit: 1,
        format: 'csv',
      });
      const withoutFormat = await withoutFormatCaller.export({ limit: 1 });

      expect(withFormat).toEqual(withoutFormat);
    });
  });

  describe('批量操作配置', () => {
    it('should accept maxBatchSize config', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        maxBatchSize: 50,
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should use default maxBatchSize of 100', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
      };

      // 默认值 100，不应报错
      expect(() => createCrudRouter(config)).not.toThrow();
    });
  });

  describe('列白名单配置', () => {
    it('should accept filterableColumns config', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        filterableColumns: ['title', 'status'],
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should accept sortableColumns config', () => {
      const config: CrudRouterConfig = {
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        sortableColumns: ['title', 'createdAt'],
      };

      expect(() => createCrudRouter(config)).not.toThrow();
    });

    it('should expose default query capabilities through metadata', async () => {
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db: createMockDb(),
      } as any) as MetadataCaller;
      const result = await caller.meta();

      expect(result.capabilities).toEqual({
        search: { enabled: false, fields: [] },
        filters: { enabled: true, fields: null },
        sort: { enabled: true, fields: null },
      });
    });

    it('should apply global search through search config and expose metadata', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        search: ['title'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller &
        MetadataCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: 'Task',
        joinOperator: 'and',
      });
      const meta = await caller.meta();

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      const sqlText = collectSqlText(whereArg);

      expect(db.builders[0]?.where).toHaveBeenCalledTimes(1);
      expect(sqlText).toContain('ilike');
      expect(sqlText).not.toContain('::text');
      expect(meta.capabilities.search).toEqual({
        enabled: true,
        fields: ['title'],
      });
    });

    it('should merge provider query capabilities into metadata', async () => {
      const getMetadata = vi.fn().mockResolvedValue({
        capabilities: {
          search: { enabled: true, fields: ['owner'] },
          filters: { enabled: true, fields: ['owner'] },
          sort: { enabled: true, fields: ['owner'] },
        },
      });
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        search: ['title'],
        filters: ['status'],
        sort: ['createdAt'],
      });

      const caller = crudRouter.createCaller({
        db: createMockDb(),
        crudExtensions: {
          getMetadata,
        },
      } as any) as MetadataCaller;
      const meta = await caller.meta();

      expect(meta.capabilities).toEqual({
        search: { enabled: true, fields: ['title', 'owner'] },
        filters: { enabled: true, fields: ['status', 'owner'] },
        sort: { enabled: true, fields: ['createdAt', 'owner'] },
      });
    });

    it('should restrict filters and sort through new capability config', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        filters: ['status'],
        sort: ['title'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller &
        MetadataCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        filters: [
          {
            id: 'title',
            value: 'Task',
            operator: 'iLike',
            variant: 'text',
            filterId: 'title',
          },
        ],
        sort: [{ id: 'status', desc: false }],
        joinOperator: 'and',
      });
      const meta = await caller.meta();

      expect(db.builders[0]?.where).not.toHaveBeenCalled();
      expect(db.builders[1]?.where).not.toHaveBeenCalled();
      expect(db.builders[0]?.orderBy).not.toHaveBeenCalled();
      expect(meta.capabilities.filters).toEqual({
        enabled: true,
        fields: ['status'],
      });
      expect(meta.capabilities.sort).toEqual({
        enabled: true,
        fields: ['title'],
      });
    });

    it('should disable search filters and sort explicitly', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        search: false,
        filters: false,
        sort: false,
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller &
        MetadataCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: 'Task',
        filters: [
          {
            id: 'status',
            value: 'todo',
            operator: 'eq',
            variant: 'select',
            filterId: 'status',
          },
        ],
        sort: [{ id: 'title', desc: false }],
        joinOperator: 'and',
      });
      const meta = await caller.meta();

      expect(db.builders[0]?.where).not.toHaveBeenCalled();
      expect(db.builders[1]?.where).not.toHaveBeenCalled();
      expect(db.builders[0]?.orderBy).not.toHaveBeenCalled();
      expect(meta.capabilities).toEqual({
        search: { enabled: false, fields: [] },
        filters: { enabled: false, fields: [] },
        sort: { enabled: false, fields: [] },
      });
    });

    it('should not let provider query handlers bypass explicit disable config', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const getMetadata = vi.fn().mockResolvedValue({
        capabilities: {
          search: { enabled: true, fields: ['owner'] },
          filters: { enabled: true, fields: ['owner'] },
          sort: { enabled: true, fields: ['owner'] },
        },
      });
      const searchEntityIds = vi.fn().mockResolvedValue(['1']);
      const matchEntityIds = vi.fn().mockResolvedValue(['1']);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        search: false,
        filters: false,
        sort: false,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          getMetadata,
          matchEntityIds,
          searchEntityIds,
        },
      } as any) as ListCaller & MetadataCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: 'Owner',
        filters: [
          {
            id: 'owner',
            value: 'user-1',
            operator: 'eq',
            variant: 'text',
            filterId: 'owner',
          },
        ],
        sort: [{ id: 'owner', desc: false }],
        joinOperator: 'and',
      });
      const meta = await caller.meta();

      expect(searchEntityIds).not.toHaveBeenCalled();
      expect(matchEntityIds).not.toHaveBeenCalled();
      expect(db.builders[0]?.where).not.toHaveBeenCalled();
      expect(db.builders[1]?.where).not.toHaveBeenCalled();
      expect(db.builders[0]?.orderBy).not.toHaveBeenCalled();
      expect(meta.capabilities).toEqual({
        search: { enabled: false, fields: [] },
        filters: { enabled: false, fields: [] },
        sort: { enabled: false, fields: [] },
      });
    });

    it('should reject conflicting new and legacy query capability config', () => {
      expect(() =>
        createCrudRouter({
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          search: ['title'],
          searchColumns: ['title'],
        }),
      ).toThrow('"search" and "searchColumns"');

      expect(() =>
        createCrudRouter({
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          filters: ['status'],
          filterableColumns: ['status'],
        }),
      ).toThrow('"filters" and "filterableColumns"');

      expect(() =>
        createCrudRouter({
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          sort: ['title'],
          sortableColumns: ['title'],
        }),
      ).toThrow('"sort" and "sortableColumns"');
    });

    it('should apply ordinary text filters through the table column', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        filterableColumns: ['title'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        filters: [
          {
            id: 'title',
            value: 'Task',
            operator: 'iLike',
            variant: 'text',
            filterId: 'title',
          },
        ],
        joinOperator: 'and',
      });

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      const sqlText = collectSqlText(whereArg);

      expect(db.builders[0]?.where).toHaveBeenCalledTimes(1);
      expect(sqlText).toContain('ilike');
      expect(sqlText).not.toContain('jsonb_typeof');
    });

    it('should apply jsonField filters as a jsonb text expression', async () => {
      const db = createListMockDb([
        { id: '1', title: '任务 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        filterableColumns: [{ id: 'title', jsonField: ['zh-CN', 'en-US', 'en', 'zh'] }],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        filters: [
          {
            id: 'title',
            value: '任务',
            operator: 'iLike',
            variant: 'text',
            filterId: 'title',
          },
        ],
        joinOperator: 'and',
      });

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      const sqlText = collectSqlText(whereArg);

      expect(sqlText).toContain('jsonb_typeof');
      expect(sqlText).toContain('->>');
      expect(sqlText).toContain('zh-CN');
      expect(sqlText).toContain('ilike');
    });

    it('should apply jsonField sortable columns as orderBy expressions', async () => {
      const db = createListMockDb([
        { id: '1', title: '任务 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        sortableColumns: [{ id: 'title', jsonField: ['zh-CN', 'en-US'] }],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        sort: [{ id: 'title', desc: false }],
      });

      const orderByArg = db.builders[0]?.orderBy.mock.calls[0]?.[0];
      const sqlText = collectSqlText(orderByArg);

      expect(sqlText).toContain('jsonb_typeof');
      expect(sqlText).toContain('->>');
      expect(sqlText).toContain('zh-CN');
      expect(sqlText).toContain(' asc');
    });

    it('should apply createdAt descending as the default list order when available', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: {
          ...mockTable,
          createdAt: { name: 'createdAt' },
        } as any,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
      });

      expect(db.builders[0]?.orderBy).toHaveBeenCalledTimes(1);
      expect(collectSqlText(db.builders[0]?.orderBy.mock.calls[0]?.[0])).toContain(
        ' desc',
      );
      expect(db.builders[0]?.orderBy.mock.calls[0]).toHaveLength(2);
    });

    it('should apply every requested sort and append a stable id tie-breaker', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        sortableColumns: ['title', 'status'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        sort: [
          { id: 'title', desc: false },
          { id: 'status', desc: true },
        ],
      });

      const orderByArgs = db.builders[0]?.orderBy.mock.calls[0] ?? [];
      expect(orderByArgs).toHaveLength(3);
      expect(collectSqlText(orderByArgs[0])).toContain(' asc');
      expect(collectSqlText(orderByArgs[1])).toContain(' desc');
      expect(collectSqlText(orderByArgs[2])).toContain(' asc');
    });

    it('should not append the id tie-breaker twice', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        sortableColumns: ['id'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        sort: [{ id: 'id', desc: true }],
      });

      expect(db.builders[0]?.orderBy.mock.calls[0]).toHaveLength(1);
    });

    it('resolves projected keys once for lists and exports and preserves the declared sort order', async () => {
      const db = createListMockDb([]);
      const id = 'com.example.tasks';
      const getMetadata = vi.fn(async () => ({
        fields: { score: { table: { sort: true } } },
      }));
      const sortExpressions = vi.fn(async () => ({ score: sql`score_key` }));
      const router = createCrudRouter({
        id,
        table: mockTable,
        schema: insertTaskSchema,
        selectSchema: taskSchema.extend({
          contactName: z.string().optional(),
          score: z.number().optional(),
        }),
        extensions: { getMetadata, sortExpressions },
      });
      const caller = router.createCaller({ db } as any) as CrudCaller & MetadataCaller;
      const metadata = await caller.meta();
      expect(metadata.capabilities?.sort?.fields).toContain('score');
      expect(metadata.capabilities?.sort?.fields).not.toContain('contactName');
      expect(getMetadata).toHaveBeenCalledWith({ id, projectedSorting: true });
      const sort = [
        { id: 'contactName', desc: false },
        { id: 'score', desc: true },
        { id: 'title', desc: false },
        { id: 'score', desc: false },
      ];
      await caller.list({ page: 1, perPage: 10, sort });
      await caller.export({ sort });
      expect(sortExpressions.mock.calls).toEqual([
        [{ id, fields: ['score'] }],
        [{ id, fields: ['score'] }],
      ]);
      const orders = db.builders.flatMap((builder) => builder.orderBy.mock.calls);
      expect(orders.map((args) => args.map(collectSqlText))).toEqual(
        Array(2).fill([
          'score_key desc nulls last',
          expect.stringContaining(' asc'),
          expect.stringContaining(' desc'),
        ]),
      );
      await expect(
        caller.list({ page: 1, perPage: 10, sort: [{ id: 'gone', desc: false }] }),
      ).rejects.toThrow('Unavailable extension sort field');
    });

    it('should not apply default createdAt ordering when sortableColumns excludes it', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: {
          ...mockTable,
          createdAt: { name: 'createdAt' },
        } as any,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        sortableColumns: ['title'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
      });

      expect(db.builders[0]?.orderBy).not.toHaveBeenCalled();
    });

    it('should apply custom expression columns for advanced orderBy cases', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        sortableColumns: [
          {
            id: 'title',
            expression: ({ table }) => sql<string>`lower(${table.title})`,
          },
        ],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        sort: [{ id: 'title', desc: true }],
      });

      const orderByArg = db.builders[0]?.orderBy.mock.calls[0]?.[0];
      const sqlText = collectSqlText(orderByArg);

      expect(sqlText).toContain('lower(');
      expect(sqlText).toContain(' desc');
    });

    it('should preserve id from imported rows for auto-derived upsert writes', async () => {
      const importTable = pgTable('import_items', {
        id: text('id').primaryKey(),
        title: text('title').notNull(),
        createdAt: timestamp('created_at'),
      });
      const selectBuilder = {
        from: vi.fn(() => selectBuilder),
        where: vi.fn(() => [{ id: 'row-1' }]),
      };
      const insertBuilder = {
        values: vi.fn(() => insertBuilder),
        onConflictDoUpdate: vi.fn(() => insertBuilder),
        returning: vi.fn(() => [{ id: 'row-1' }]),
      };
      const db = {
        select: vi.fn(() => selectBuilder),
        insert: vi.fn(() => insertBuilder),
      };
      const crudRouter = createCrudRouter({
        table: importTable,
      });

      const caller = crudRouter.createCaller({ db } as any) as MutationCaller;
      const result = await caller.import({
        rows: [{ id: 'row-1', title: 'Imported item' }],
        onConflict: 'upsert',
      });

      expect(insertBuilder.values).toHaveBeenCalledWith([
        { id: 'row-1', title: 'Imported item' },
      ]);
      expect(result).toEqual({ success: 0, updated: 1, skipped: 0, failed: [] });
    });

    it('should not filter expression columns that are not allowed', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        filterableColumns: ['status'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        filters: [
          {
            id: 'title',
            value: 'Task',
            operator: 'iLike',
            variant: 'text',
            filterId: 'title',
          },
        ],
        joinOperator: 'and',
      });

      expect(db.builders[0]?.where).not.toHaveBeenCalled();
      expect(db.builders[1]?.where).not.toHaveBeenCalled();
    });

    it('should not treat disallowed table filters as extension filters', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        filterableColumns: ['status'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await expect(
        caller.list({
          page: 1,
          perPage: 10,
          filters: [
            {
              id: 'title',
              value: 'Task',
              operator: 'iLike',
              variant: 'text',
              filterId: 'title',
            },
          ],
          joinOperator: 'and',
        }),
      ).resolves.toMatchObject({ total: 1 });

      expect(db.builders[0]?.where).not.toHaveBeenCalled();
      expect(db.builders[1]?.where).not.toHaveBeenCalled();
    });

    it('should apply global search through configured searchColumns', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
        searchColumns: ['title'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: 'Task',
        joinOperator: 'and',
      });

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      const sqlText = collectSqlText(whereArg);

      expect(db.builders[0]?.where).toHaveBeenCalledTimes(1);
      expect(sqlText).toContain('ilike');
      expect(sqlText).not.toContain('::text');
    });

    it('should retain text casts for non-text search columns', async () => {
      const searchTable = pgTable('search_items', {
        id: text('id').primaryKey(),
        rank: integer('rank').notNull(),
      });
      const db = createListMockDb([{ id: '1', rank: 10 }] as any);
      const crudRouter = createCrudRouter({
        table: searchTable,
        search: ['rank'],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: '10',
        joinOperator: 'and',
      });

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      expect(collectSqlText(whereArg)).toContain('::text');
    });

    it('should retain text casts for arbitrary SQL search expressions', async () => {
      const searchTable = pgTable('search_expression_items', {
        id: text('id').primaryKey(),
        rank: integer('rank').notNull(),
      });
      const db = createListMockDb([{ id: '1', rank: 10 }] as any);
      const crudRouter = createCrudRouter({
        table: searchTable,
        search: [
          {
            id: 'rank',
            expression: ({ table }) => sql<number>`${table.rank} + 1`,
          },
        ],
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        search: '10',
        joinOperator: 'and',
      });

      const whereArg = db.builders[0]?.where.mock.calls[0]?.[0];
      expect(collectSqlText(whereArg)).toContain('::text');
    });
  });

  describe('CRUD extension writes', () => {
    it('should expose extension metadata from ctx.crudExtensions', async () => {
      const getMetadata = vi.fn().mockResolvedValue({
        schema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
          },
        },
        fields: {
          owner: { label: 'Owner', search: true },
        },
      });
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db: createMockDb(),
        crudExtensions: {
          getMetadata,
        },
      } as any) as MetadataCaller;

      const result = await caller.meta();

      expect(getMetadata).toHaveBeenCalledWith({ id: 'com.example.tasks' });
      expect(result).toEqual({
        schema: {
          type: 'object',
          properties: {
            owner: { type: 'string' },
          },
        },
        fields: {
          owner: { label: 'Owner', search: true },
        },
        capabilities: {
          search: { enabled: false, fields: [] },
          filters: { enabled: true, fields: null },
          sort: { enabled: true, fields: null },
        },
      });
    });

    it.each([
      ...[
        { type: 'text', value: 'hello' },
        { type: 'select', value: 'imported' },
        { type: 'select', value: ['CN', 'US'] },
        { type: 'number', value: 0 },
        { type: 'boolean', value: false },
        { type: 'json', value: { nested: 'data' } },
        { type: 'date', value: '2026-09-17' },
        { type: 'datetime', value: '2026-09-17T00:00:00.000Z' },
        { type: 'text', value: '' },
        { type: 'text', value: null },
      ].map(({ type, value }) => ({
        name: `Host ${type} envelope with null refId and ${JSON.stringify(value)}`,
        projection: {
          pluginId: 'example',
          field: 'owner',
          type,
          value,
          refId: null,
          refEntity: null,
          display: 'Display label',
        },
        expected: value,
      })),
      {
        name: 'Host empty reference envelope',
        projection: { type: 'ref', refId: null, value: 'stale', display: 'Old user' },
        expected: null,
      },
      {
        name: 'reference value',
        projection: { value: 'user-1', display: 'User One' },
        expected: 'user-1',
      },
      {
        name: 'explicit reference ID',
        projection: { refId: 'user-1', value: 'legacy', display: 'User One' },
        expected: 'user-1',
      },
      {
        name: 'empty reference',
        projection: { refId: null, value: 'stale', display: 'Old User' },
        expected: null,
      },
      {
        name: 'undefined reference ID',
        projection: { refId: undefined, value: 'user-1', display: 'User One' },
        expected: 'user-1',
      },
      {
        name: 'empty value',
        projection: { value: null, display: 'Old User' },
        expected: null,
      },
      {
        name: 'multiple references',
        projection: { value: ['user-1', 'user-2'], display: 'Two users' },
        expected: ['user-1', 'user-2'],
      },
      { name: 'zero value', projection: { value: 0, display: 'Zero' }, expected: 0 },
      {
        name: 'false value',
        projection: { value: false, display: 'No' },
        expected: false,
      },
      { name: 'empty string', projection: { value: '', display: 'Empty' }, expected: '' },
      { name: 'raw reference', projection: 'user-1', expected: 'user-1' },
      { name: 'raw array', projection: ['user-1'], expected: ['user-1'] },
      {
        name: 'raw object',
        projection: { nested: 'data' },
        expected: { nested: 'data' },
      },
      {
        name: 'display-only legacy projection',
        projection: { display: 'User One' },
        expected: 'User One',
      },
    ])('returns $name without metadata opt-in', async ({ projection, expected }) => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const readProjection = vi.fn().mockResolvedValue({
        '1': {
          owner: projection,
        },
      });
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const getMetadata = vi.fn().mockRejectedValue(new Error('Metadata unavailable'));
      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          readProjection,
          getMetadata,
        },
      } as any) as CrudCaller;

      const result = await caller.list({
        page: 1,
        perPage: 10,
        joinOperator: 'and',
      });

      expect(readProjection).toHaveBeenCalledWith({
        id: 'com.example.tasks',
        entityIds: ['1'],
      });
      expect(result.data[0]).toMatchObject({
        id: '1',
        owner: expected,
      });
      const detail = await caller.get('1');
      expect(detail).toMatchObject({ owner: expected });
      const exported = await caller.export({});
      expect(exported.data[0]).toMatchObject({ owner: expected });
      expect(getMetadata).not.toHaveBeenCalled();
    });

    it.each([
      { refId: 'user-1', display: 'User One' },
      { type: 'ref', refId: 'user-1', display: 'User One' },
      { type: 'ref', value: 'user-1', display: 'User One' },
    ])(
      'preserves reference labels with the resolved raw ID for %j',
      async (projection) => {
        const db = createListMockDb([
          { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
        ]);
        const router = createCrudRouter({
          id: 'com.example.tasks',
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
        });
        const caller = router.createCaller({
          db,
          crudExtensions: {
            readProjection: vi.fn().mockResolvedValue({ '1': { owner: projection } }),
          },
        } as any) as CrudCaller;
        const expected = {
          owner: 'user-1',
          __crudExtensionProjection: {
            owner: { refId: 'user-1', display: 'User One' },
          },
        };

        const listed = await caller.list({ page: 1, perPage: 10, joinOperator: 'and' });
        expect(listed.data[0]).toMatchObject(expected);
        expect(await caller.get('1')).toMatchObject(expected);
        const exported = await caller.export({});
        expect(exported.data[0]).toMatchObject(expected);
      },
    );

    it.each(['and', 'or'] as const)(
      'composes %s extension predicates before list counts and export limits',
      async (joinOperator) => {
        const db = createListMockDb([]);
        const buildConditions = vi.fn(async () => ({
          filter: sql`exists (select 1 where ${'extension-owner'} = ${'user-1'})`,
          search: sql`exists (select 1 where ${'extension-search'} = ${'needle'})`,
        }));
        const matchEntityIds = vi.fn();
        const searchEntityIds = vi.fn();
        const router = createCrudRouter({
          id: 'com.example.tasks',
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
          filterableColumns: ['status'],
          searchColumns: ['title'],
        });
        const caller = router.createCaller({
          db,
          crudExtensions: { buildConditions, matchEntityIds, searchEntityIds },
        } as any) as CrudCaller;
        const input = {
          search: 'needle',
          joinOperator,
          filters: [
            {
              id: 'owner',
              value: 'user-1',
              operator: 'eq' as const,
              variant: 'select' as const,
              filterId: 'owner',
            },
            {
              id: 'status',
              value: 'todo',
              operator: 'eq' as const,
              variant: 'select' as const,
              filterId: 'status',
            },
          ],
        };
        await caller.list({ ...input, page: 2, perPage: 10 });
        await caller.export({ ...input, limit: 10 });
        expect(buildConditions).toHaveBeenCalledTimes(2);
        expect(buildConditions).toHaveBeenCalledWith({
          id: 'com.example.tasks',
          entityId: mockTable.id,
          filters: [input.filters[0]],
          search: 'needle',
          joinOperator,
        });
        expect(matchEntityIds).not.toHaveBeenCalled();
        expect(searchEntityIds).not.toHaveBeenCalled();
        const queries = listWhereQueries(db);
        expect(queries).toHaveLength(4);
        for (const query of queries) {
          expect(query.params).toEqual(
            expect.arrayContaining([
              'todo',
              'extension-owner',
              'user-1',
              'extension-search',
              'needle',
              '%needle%',
            ]),
          );
          expect(query.sql.replaceAll('(', '')).toContain(`${joinOperator} exists`);
          expect(query.sql.replaceAll('(', '')).toContain('or exists');
          expect(query.params.some(Array.isArray)).toBe(false);
        }
        expect(queries.every((query) => query.sql === queries[0]!.sql)).toBe(true);
      },
    );

    it.each(['filter', 'search'] as const)(
      'rejects legacy %s providers rather than accepting truncated IDs',
      async (mode) => {
        const db = createListMockDb([]);
        const legacy = vi.fn(async () => ['1']);
        const router = createCrudRouter({
          id: 'com.example.tasks',
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
        });
        const caller = router.createCaller({
          db,
          crudExtensions: { matchEntityIds: legacy, searchEntityIds: legacy },
        } as any) as CrudCaller;
        const input =
          mode === 'filter'
            ? {
                filters: [
                  {
                    id: 'owner',
                    value: ['pending'],
                    operator: 'eq' as const,
                    variant: 'multiSelect' as const,
                    filterId: 'owner',
                  },
                ],
              }
            : { search: 'pending' };
        await expect(
          caller.list({ ...input, page: 1, perPage: 10, joinOperator: 'and' }),
        ).rejects.toMatchObject({
          code: 'PRECONDITION_FAILED',
          message: expect.stringContaining('buildConditions'),
        });
        await expect(
          caller.export({ ...input, limit: 10, joinOperator: 'and' }),
        ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
        expect(legacy).not.toHaveBeenCalled();
        expect(listWhereQueries(db)).toEqual([]);
      },
    );

    it('rejects providers that omit a requested extension filter condition', async () => {
      const db = createListMockDb([]);
      const router = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });
      const caller = router.createCaller({
        db,
        crudExtensions: { buildConditions: async () => ({}) },
      } as any) as ListCaller;
      await expect(
        caller.list({
          page: 1,
          perPage: 10,
          joinOperator: 'and',
          filters: [
            {
              id: 'owner',
              value: 'missing',
              operator: 'eq',
              variant: 'select',
              filterId: 'owner',
            },
          ],
        }),
      ).rejects.toMatchObject({ code: 'PRECONDITION_FAILED' });
      expect(listWhereQueries(db)).toEqual([]);
    });

    it('keeps bigint base search when the extension search condition is false', async () => {
      const db = createListMockDb([]);
      const buildConditions = vi.fn(async () => ({ search: sql`false` }));
      const router = createCrudRouter({
        id: 'com.example.bigint-tasks',
        table: bigintTasks,
        schema: bigintTaskSchema.omit({ id: true }),
        updateSchema: bigintTaskSchema.omit({ id: true }).partial(),
        selectSchema: bigintTaskSchema,
        searchColumns: ['title'],
      });
      const caller = router.createCaller({
        db,
        crudExtensions: { buildConditions },
      } as any) as CrudCaller;
      await caller.list({ page: 1, perPage: 10, search: 'needle', joinOperator: 'and' });
      await caller.export({ limit: 10, search: 'needle', joinOperator: 'and' });
      for (const query of listWhereQueries(db)) {
        expect(query.sql).toMatch(/ or \(?false\)?/);
        expect(query.params).toContain('%needle%');
      }
    });

    it('uses a type-safe false predicate for empty bigint extension matches', async () => {
      const db = createListMockDb([]);
      const router = createCrudRouter({
        id: 'com.example.bigint-tasks',
        table: bigintTasks,
        schema: bigintTaskSchema.omit({ id: true }),
        updateSchema: bigintTaskSchema.omit({ id: true }).partial(),
        selectSchema: bigintTaskSchema,
        filterableColumns: ['id'],
      });
      const caller = router.createCaller({
        db,
        crudExtensions: { buildConditions: async () => ({ filter: sql`false` }) },
      } as any) as ListCaller;
      await caller.list({
        page: 1,
        perPage: 10,
        joinOperator: 'and',
        filters: [
          {
            id: 'owner',
            value: 'missing',
            operator: 'eq',
            variant: 'select',
            filterId: 'owner',
          },
        ],
      });
      for (const query of listWhereQueries(db)) {
        expect(query.sql).toBe('false');
        expect(query.params).toEqual([]);
      }
    });

    it('should strip direct extra fields from upsert table writes and persist them separately', async () => {
      const db = createMockDb();
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      await caller.upsert({
        id: 'new-id',
        title: 'New Task',
        status: 'todo',
        owner: 'user-1',
      });

      expect(db.values).toHaveBeenCalledWith({
        id: 'new-id',
        title: 'New Task',
        status: 'todo',
      });
      expect(db.onConflictDoUpdate.mock.calls[0]?.[0].set).toEqual({
        id: 'new-id',
        title: 'New Task',
        status: 'todo',
      });
      expect(saveExtraValues).toHaveBeenCalledWith({
        id: 'com.example.tasks',
        entityId: 'new-id',
        rawValues: {
          id: 'new-id',
          title: 'New Task',
          status: 'todo',
          owner: 'user-1',
        },
        baseValues: {
          id: 'new-id',
          title: 'New Task',
          status: 'todo',
        },
        extraValues: {
          owner: 'user-1',
        },
        tx: undefined,
      });
    });

    it('should keep legacy ext payload compatibility', async () => {
      const db = createMockDb();
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      await caller.upsert({
        id: 'new-id',
        title: 'New Task',
        status: 'todo',
        ext: {
          owner: 'user-1',
        },
      });

      expect(db.values).toHaveBeenCalledWith({
        id: 'new-id',
        title: 'New Task',
        status: 'todo',
      });
      expect(saveExtraValues).toHaveBeenCalledWith(
        expect.objectContaining({
          extraValues: {
            owner: 'user-1',
          },
        }),
      );
    });

    it('should persist createMany extension values through one bulk provider call', async () => {
      const rows: Task[] = [
        { id: '2', title: 'Task 2', status: 'done' },
        { id: '1', title: 'Task 1', status: 'todo' },
      ];
      const { db, tx } = createBatchWriteMockDb(rows);
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const saveExtraValuesMany = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: { saveExtraValues, saveExtraValuesMany },
      } as any) as MutationCaller;
      const result = await caller.createMany([
        { id: '1', title: 'Task 1', status: 'todo', owner: 'user-1' },
        { id: '2', title: 'Task 2', status: 'done', owner: 'user-2' },
      ]);

      expect(result.count).toBe(2);
      expect(saveExtraValues).not.toHaveBeenCalled();
      expect(saveExtraValuesMany).toHaveBeenCalledTimes(1);
      expect(saveExtraValuesMany).toHaveBeenCalledWith({
        id: 'com.example.tasks',
        rows: [
          {
            entityId: '2',
            rawValues: {
              id: '2',
              title: 'Task 2',
              status: 'done',
              owner: 'user-2',
            },
            baseValues: { id: '2', title: 'Task 2', status: 'done' },
            extraValues: { owner: 'user-2' },
          },
          {
            entityId: '1',
            rawValues: {
              id: '1',
              title: 'Task 1',
              status: 'todo',
              owner: 'user-1',
            },
            baseValues: { id: '1', title: 'Task 1', status: 'todo' },
            extraValues: { owner: 'user-1' },
          },
        ],
        tx,
      });
    });

    it('should support bulk-only providers for single-row writes', async () => {
      const db = createMockDb();
      const saveExtraValuesMany = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: { saveExtraValuesMany },
      } as any) as MutationCaller;
      await caller.create({
        title: 'New Task',
        status: 'todo',
        owner: 'user-1',
      });

      expect(saveExtraValuesMany).toHaveBeenCalledWith({
        id: 'com.example.tasks',
        rows: [
          expect.objectContaining({
            entityId: 'new-id',
            extraValues: { owner: 'user-1' },
          }),
        ],
        tx: undefined,
      });
    });

    it('should retain per-row createMany persistence for legacy providers', async () => {
      const rows: Task[] = [
        { id: '1', title: 'Task 1', status: 'todo' },
        { id: '2', title: 'Task 2', status: 'done' },
      ];
      const { db } = createBatchWriteMockDb(rows);
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: { saveExtraValues },
      } as any) as MutationCaller;
      await caller.createMany([
        { id: '1', title: 'Task 1', status: 'todo', owner: 'user-1' },
        { id: '2', title: 'Task 2', status: 'done', owner: 'user-2' },
      ]);

      expect(saveExtraValues).toHaveBeenCalledTimes(2);
    });

    it('should save create extra values inside a shared transaction', async () => {
      const tx = createMockDb();
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
          callback(tx),
        ),
      };
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      await caller.create({
        title: 'New Task',
        status: 'todo',
        owner: 'user-1',
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(tx.values).toHaveBeenCalledWith({
        title: 'New Task',
        status: 'todo',
      });
      expect(saveExtraValues).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: 'new-id',
          extraValues: {
            owner: 'user-1',
          },
          tx,
        }),
      );
    });

    it('should roll back create base write when extra value persistence fails', async () => {
      const committedRows: unknown[] = [];
      const pendingRows: unknown[] = [];
      const tx = createMockDb();
      tx.values.mockImplementation((row: unknown) => {
        pendingRows.push(row);
        return tx;
      });
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          try {
            const result = await callback(tx);
            committedRows.push(...pendingRows);
            return result;
          } finally {
            pendingRows.length = 0;
          }
        }),
      };
      const saveExtraValues = vi.fn().mockRejectedValue(new Error('plugin save failed'));
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      await expect(
        caller.create({
          title: 'New Task',
          status: 'todo',
          owner: 'user-1',
        }),
      ).rejects.toThrow('plugin save failed');

      expect(committedRows).toEqual([]);
      expect(pendingRows).toEqual([]);
    });

    it('should emit create lifecycle hook inside the shared transaction', async () => {
      const tx = createMockDb();
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
          callback(tx),
        ),
      };
      const hooks = {
        emit: vi.fn().mockResolvedValue(undefined),
      };
      const crudRouter = createCrudRouter({
        id: 'com.wordrhyme.shop.stores',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        hooks,
      } as any) as MutationCaller;

      await caller.create({
        title: 'New Task',
        status: 'todo',
      });

      expect(db.transaction).toHaveBeenCalledTimes(1);
      expect(hooks.emit).toHaveBeenCalledWith(
        'com.wordrhyme.shop.stores.create',
        expect.objectContaining({
          entityId: 'new-id',
          extraValues: {},
          row: expect.objectContaining({ id: 'new-id' }),
        }),
        {
          dispatch: 'hook',
          mode: 'effect',
          tx,
        },
      );
    });

    it.each([
      {
        id: 'com.wordrhyme.shop.stores',
        pluginId: 'com.wordrhyme.shop',
        hookId: 'shop.stores.create',
      },
      {
        id: 'com.example.catalog.products',
        pluginId: 'com.example.catalog',
        hookId: 'com-example-catalog.products.create',
      },
    ])(
      'should derive lifecycle hook id from plugin context for $pluginId',
      async ({ id, pluginId, hookId }) => {
        const tx = createMockDb();
        const db = {
          transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
            callback(tx),
          ),
        };
        const hooks = {
          emit: vi.fn().mockResolvedValue(undefined),
        };
        const crudRouter = createCrudRouter({
          id,
          table: mockTable,
          schema: insertTaskSchema,
          updateSchema: updateTaskSchema,
          selectSchema: taskSchema,
        });

        const caller = crudRouter.createCaller({
          db,
          hooks,
          pluginId,
        } as any) as MutationCaller;

        await caller.create({
          title: 'New Task',
          status: 'todo',
        });

        expect(hooks.emit).toHaveBeenCalledWith(
          hookId,
          expect.objectContaining({
            entityId: 'new-id',
          }),
          expect.objectContaining({
            tx,
          }),
        );
      },
    );

    it('should roll back create base write when lifecycle hook fails', async () => {
      const committedRows: unknown[] = [];
      const pendingRows: unknown[] = [];
      const tx = createMockDb();
      tx.values.mockImplementation((row: unknown) => {
        pendingRows.push(row);
        return tx;
      });
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          try {
            const result = await callback(tx);
            committedRows.push(...pendingRows);
            return result;
          } finally {
            pendingRows.length = 0;
          }
        }),
      };
      const hooks = {
        emit: vi.fn().mockRejectedValue(new Error('lifecycle failed')),
      };
      const crudRouter = createCrudRouter({
        id: 'com.wordrhyme.shop.stores',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        hooks,
      } as any) as MutationCaller;

      await expect(
        caller.create({
          title: 'New Task',
          status: 'todo',
        }),
      ).rejects.toThrow('lifecycle failed');

      expect(committedRows).toEqual([]);
      expect(pendingRows).toEqual([]);
    });

    it('should emit lifecycle hooks for custom non-dotted crud ids', async () => {
      const tx = createMockDb();
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) =>
          callback(tx),
        ),
      };
      const hooks = {
        emit: vi.fn().mockResolvedValue(undefined),
      };
      const crudRouter = createCrudRouter({
        id: 'customStore',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        hooks,
      } as any) as MutationCaller;

      await caller.create({
        title: 'New Task',
        status: 'todo',
      });

      expect(hooks.emit).toHaveBeenCalledWith(
        'customStore.create',
        expect.objectContaining({
          entityId: 'new-id',
        }),
        expect.objectContaining({
          tx,
        }),
      );
    });

    it('should scope extension-only updateMany before saving extra values', async () => {
      const selectBuilder = {
        from: vi.fn(() => selectBuilder),
        where: vi.fn(() => [{ id: '1' }]),
      };
      const db = {
        select: vi.fn(() => selectBuilder),
        update: vi.fn(),
      };
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      const result = await caller.updateMany({
        ids: ['1', '2'],
        data: {
          owner: 'user-1',
        },
      });

      expect(result).toEqual({ updated: 1 });
      expect(db.update).not.toHaveBeenCalled();
      expect(selectBuilder.where).toHaveBeenCalledTimes(1);
      expect(saveExtraValues).toHaveBeenCalledTimes(1);
      expect(saveExtraValues).toHaveBeenCalledWith(
        expect.objectContaining({
          entityId: '1',
          extraValues: {
            owner: 'user-1',
          },
        }),
      );
    });

    it('should persist updateMany extension values through one bulk provider call', async () => {
      const selectBuilder = {
        from: vi.fn(() => selectBuilder),
        where: vi.fn(() => [{ id: '1' }, { id: '2' }]),
      };
      const db = {
        select: vi.fn(() => selectBuilder),
        update: vi.fn(),
      };
      const saveExtraValuesMany = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: { saveExtraValuesMany },
      } as any) as MutationCaller;
      const result = await caller.updateMany({
        ids: ['1', '2'],
        data: { owner: 'user-1' },
      });

      expect(result).toEqual({ updated: 2 });
      expect(saveExtraValuesMany).toHaveBeenCalledTimes(1);
      expect(saveExtraValuesMany).toHaveBeenCalledWith({
        id: 'com.example.tasks',
        rows: [
          expect.objectContaining({ entityId: '1', extraValues: { owner: 'user-1' } }),
          expect.objectContaining({ entityId: '2', extraValues: { owner: 'user-1' } }),
        ],
        tx: undefined,
      });
    });

    it('should reject unmappable createMany extension values before writing', async () => {
      const committedRows: unknown[] = [];
      const pendingRows: unknown[] = [];
      const tx = {
        insert: vi.fn(() => tx),
        values: vi.fn((rows: unknown[]) => {
          pendingRows.push(...rows);
          return tx;
        }),
        onConflictDoNothing: vi.fn(() => tx),
        returning: vi.fn(() => [
          { id: 'created-id', title: 'Created Task', status: 'todo' },
        ]),
      };
      const db = {
        transaction: vi.fn(async (callback: (tx: unknown) => Promise<unknown>) => {
          try {
            const result = await callback(tx);
            committedRows.push(...pendingRows);
            return result;
          } finally {
            pendingRows.length = 0;
          }
        }),
      };
      const saveExtraValues = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: {
          saveExtraValues,
        },
      } as any) as MutationCaller;

      await expect(
        caller.createMany([
          {
            title: 'Skipped Task',
            status: 'todo',
            owner: 'skipped-owner',
          },
          {
            title: 'Created Task',
            status: 'todo',
            owner: 'created-owner',
          },
        ]),
      ).rejects.toThrow('provide a stable id');

      expect(db.transaction).not.toHaveBeenCalled();
      expect(tx.values).not.toHaveBeenCalled();
      expect(saveExtraValues).not.toHaveBeenCalled();
      expect(committedRows).toEqual([]);
      expect(pendingRows).toEqual([]);
    });

    it('should reject duplicate createMany ids when extension values are present', async () => {
      const { db, tx } = createBatchWriteMockDb([]);
      const saveExtraValuesMany = vi.fn().mockResolvedValue(undefined);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({
        db,
        crudExtensions: { saveExtraValuesMany },
      } as any) as MutationCaller;

      await expect(
        caller.createMany([
          { id: 'duplicate', title: 'Task 1', status: 'todo', owner: 'user-1' },
          { id: 'duplicate', title: 'Task 2', status: 'done' },
        ]),
      ).rejects.toThrow('require unique ids');

      expect(db.transaction).not.toHaveBeenCalled();
      expect(tx.values).not.toHaveBeenCalled();
      expect(saveExtraValuesMany).not.toHaveBeenCalled();
    });

    it('should reject extra fields before writing when no provider is available', async () => {
      const db = createMockDb();
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as MutationCaller;

      await expect(
        caller.upsert({
          id: 'new-id',
          title: 'New Task',
          status: 'todo',
          owner: 'user-1',
        }),
      ).rejects.toThrow('CRUD extension persistence is not available');
      expect(db.values).not.toHaveBeenCalled();
    });

    it('should reject search when neither base nor extension search is available', async () => {
      const db = createListMockDb([
        { id: '1', title: 'Task 1', status: 'todo', createdAt: new Date() },
      ]);
      const crudRouter = createCrudRouter({
        id: 'com.example.tasks',
        table: mockTable,
        schema: insertTaskSchema,
        updateSchema: updateTaskSchema,
        selectSchema: taskSchema,
      });

      const caller = crudRouter.createCaller({ db } as any) as ListCaller;

      await expect(
        caller.list({
          page: 1,
          perPage: 10,
          search: 'Task',
          joinOperator: 'and',
        }),
      ).rejects.toThrow('CRUD search is not available');
      expect(db.builders).toHaveLength(0);
    });
  });
});
