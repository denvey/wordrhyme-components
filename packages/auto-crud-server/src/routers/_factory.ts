/**
 * Auto-CRUD Router Factory v2.0
 * 自动生成 tRPC CRUD 路由
 *
 * 统一 API 设计：
 * - procedure 支持三种形式（单一/映射/工厂）
 * - guard/scope/authorize 可与任意 procedure 形式组合
 * - 所有配置项可自由组合，无互斥模式
 */

import { TRPCError } from '@trpc/server';
import {
  aliasedTableColumn,
  and,
  asc,
  desc,
  eq,
  getTableColumns,
  ilike,
  inArray,
  isNull,
  or,
  sql,
} from 'drizzle-orm';
import type { AnyColumn, SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import { createInsertSchema, createSelectSchema } from 'drizzle-zod';
import { z } from 'zod';
import { importIssue } from '../lib/import-errors';
import { router, publicProcedure } from '../trpc';
import type { DateRangeResolver } from '../lib/filter-columns';
import { filterColumns } from '../lib/filter-columns';
import { dataTableConfig } from '../config/data-table';
import { isZodObject, nonEmpty } from '../lib/schema-utils';
import type {
  CrudRouterConfig,
  CrudResourceMetadata,
  CrudOperation,
  WriteOperation,
  AnyProcedure,
  SoftDeleteOption,
  SoftDeleteConfig,
  CrudMiddleware,
  CrudProcedures,
  GetInput,
  ListInput,
  ListPageResult,
  CountsInput,
  CountsResult,
  ExportInput,
  ExportResult,
  ImportInput,
  ImportResult,
  ProcedureConfig,
  ProcedureMap,
  ProcedureFactory,
  CrudColumnRef,
  CrudColumnCapability,
  CrudCapabilityMetadata,
  CrudExtensionFilter,
  CrudExtensionMetadata,
  CrudExtensionValueWrite,
  CrudExtensionsConfig,
  CrudExtensionsProvider,
} from '../types/config';

// Re-export types for backward compatibility
export type {
  CrudCapabilityMetadata,
  CrudColumnCapability,
  CrudColumnConfig,
  CrudColumnExpression,
  CrudColumnRef,
  CrudExtensionFilter,
  CrudExtensionMetadata,
  CrudExtensionValueWrite,
  CrudExtensionsConfig,
  CrudExtensionsProvider,
  CrudRouterConfig,
  AnyProcedure,
  CrudProcedures,
} from '../types/config';
export type { ListResult, ExportResult, ImportResult } from '../types/config';

// ============================================================
// 内部类型：统一的配置表示
// ============================================================

/**
 * createCrudRouter 返回类型
 * 不携带泛型参数 — 类型安全由各 procedure 的 .output() 保证
 */
type CrudRouterReturn = ReturnType<typeof router> & {
  procedures: CrudProcedures;
};

type CrudExtensionConfigRef<TContext = unknown> = {
  id?: string;
  searchMode?: CrudRouterConfig['searchMode'];
  extensions?: CrudExtensionsConfig<TContext>;
};

type CrudLifecycleOperation = 'create' | 'update' | 'delete' | 'upsert';

type CrudLifecycleHooks = {
  emit: <T>(
    hookId: string,
    data: T,
    options?: {
      mode?: 'event' | 'pipe' | 'effect';
      dispatch?: 'auto' | 'command' | 'hook';
      tx?: unknown;
    },
  ) => Promise<T>;
};

function normalizePluginRouteId(pluginId: string): string {
  return pluginId.replace(/^com\.wordrhyme\./, '').replace(/\./g, '-');
}

interface ResolvedConfig<TContext, TSelect> {
  procedureFactory: (operation: CrudOperation) => AnyProcedure;
  guard?: (ctx: TContext, operation: CrudOperation) => boolean | Promise<boolean>;
  getScope: (ctx: TContext, table: PgTable, operation: CrudOperation) => SQL | undefined;
  getInject: (ctx: TContext, operation: WriteOperation) => Record<string, unknown>;
  checkAuthorize: (
    ctx: TContext,
    resource: TSelect,
    operation: CrudOperation,
  ) => Promise<boolean>;
}

interface ResolvedSoftDelete {
  column: string;
  getValue: () => unknown;
}

// ============================================================
// 软删除配置解析
// ============================================================

function resolveSoftDelete(
  option: SoftDeleteOption | undefined,
): ResolvedSoftDelete | null {
  if (!option) return null;

  if (option === true) {
    return { column: 'deletedAt', getValue: () => new Date() };
  }

  if (typeof option === 'string') {
    return { column: option, getValue: () => new Date() };
  }

  const config = option as SoftDeleteConfig;
  return {
    column: config.column,
    getValue: config.value ?? (() => new Date()),
  };
}

// ============================================================
// 配置解析：统一 API（v2.0）
// ============================================================

/**
 * 判断 procedure 配置的类型
 */
function isProcedureLike(config: unknown): boolean {
  if (!config || typeof config !== 'object') return false;

  const candidate = config as Record<string, unknown>;
  return ['input', 'output', 'query', 'mutation', 'use'].some(
    (key) => typeof candidate[key] === 'function',
  );
}

function isProcedureMap(config: ProcedureConfig | undefined): config is ProcedureMap {
  if (!config) return false;
  if (typeof config === 'function') return false;
  if (isProcedureLike(config)) return false;
  // 检查是否是对象且包含已知的操作键
  if (typeof config === 'object' && config !== null) {
    const keys = Object.keys(config);
    const validKeys = [
      'meta',
      'list',
      'get',
      'create',
      'update',
      'delete',
      'deleteMany',
      'updateMany',
      'upsert',
      'export',
      'import',
      'createMany',
      'default',
    ];
    return keys.some((k) => validKeys.includes(k));
  }
  return false;
}

function isProcedureFactory(
  config: ProcedureConfig | undefined,
): config is ProcedureFactory {
  return typeof config === 'function';
}

/**
 * 解析 procedure 配置为工厂函数
 */
function resolveProcedureFactory(
  config: ProcedureConfig | undefined,
): (op: CrudOperation) => AnyProcedure {
  // 未配置：使用默认 publicProcedure
  if (!config) {
    return () => publicProcedure;
  }

  // 工厂函数：直接使用
  if (isProcedureFactory(config)) {
    return config;
  }

  // 对象映射：转换为工厂函数
  if (isProcedureMap(config)) {
    const map = config;
    const defaultProc = map.default ?? publicProcedure;
    return (op: CrudOperation) => map[op] ?? defaultProc;
  }

  // 单一 procedure：所有操作共用
  return () => config as AnyProcedure;
}

function resolveConfig<TTable extends PgTable, TContext, TSelect, TInsert, TUpdate>(
  config: CrudRouterConfig<TTable, TContext, TSelect, TInsert, TUpdate>,
): ResolvedConfig<TContext, TSelect> {
  // v2.0 统一 API：所有配置项可自由组合
  const procedureFactory = resolveProcedureFactory(config.procedure);

  return {
    procedureFactory,
    guard: config.guard,
    getScope: (ctx, tbl, op) => config.scope?.(ctx, tbl, op),
    getInject: (ctx, op) => config.inject?.(ctx, op) ?? {},
    checkAuthorize: async (ctx, resource, op) => {
      if (config.authorize) {
        return config.authorize(ctx, resource, op);
      }
      return true;
    },
  };
}

function resolveMetaProcedure(
  config: ProcedureConfig | undefined,
  fallback: AnyProcedure,
): AnyProcedure {
  return isProcedureMap(config) ? (config.meta ?? fallback) : fallback;
}

// ============================================================
// Schema 定义
// ============================================================

export const tagFilterValueSchema = z
  .object({
    include: z.array(z.string().min(1)).max(100),
    exclude: z.array(z.string().min(1)).max(100),
    match: z.enum(['any', 'all']),
  })
  .strict()
  .refine(
    ({ include, exclude }) => !include.some((id) => exclude.includes(id)),
    'A tag cannot be both included and excluded',
  );

const ordinaryFilterSchema = z
  .object({
    id: z.string(),
    value: z.union([z.string(), z.array(z.string())]),
    variant: z.enum(
      dataTableConfig.filterVariants.filter((variant) => variant !== 'tags'),
    ),
    operator: z.enum(
      dataTableConfig.operators.filter((operator) => operator !== 'matches'),
    ),
    filterId: z.string(),
  })
  .superRefine((filter, ctx) => {
    if (
      (filter.variant === 'number' || filter.variant === 'range') &&
      ['eq', 'ne', 'lt', 'lte', 'gt', 'gte'].includes(filter.operator) &&
      (typeof filter.value !== 'string' ||
        filter.value.trim() === '' ||
        !Number.isFinite(Number(filter.value)))
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['value'],
        message: 'Numeric comparisons require a single finite number',
      });
    }
  });

const filterItemSchema = z.union([
  ordinaryFilterSchema,
  z.object({
    id: z.string(),
    filterId: z.string(),
    variant: z.literal('tags'),
    operator: z.literal('matches'),
    value: tagFilterValueSchema,
  }),
]);

export const baseListInputSchema = z.object({
  page: z.number().min(1).default(1),
  perPage: z.number().min(1).max(100).default(10),
  sort: z
    .array(
      z.object({
        id: z.string(),
        desc: z.boolean(),
      }),
    )
    .optional(),
  search: z.string().trim().optional(),
  filters: z.array(filterItemSchema).optional(),
  joinOperator: z.enum(['and', 'or']).default('and'),
});

const skipListTotal = Symbol('skipListTotal');

// Mark the output of the branch that Zod actually selects. A loose branch may
// also return total: false, but it never receives the mark by passing it through.
function listSchemaWithOptionalTotal(schema: z.ZodTypeAny): z.ZodTypeAny {
  if (isZodObject(schema)) {
    return Object.hasOwn(schema.shape, 'total')
      ? schema.transform((input) =>
          input.total === false ? { ...input, [skipListTotal]: true } : input,
        )
      : schema;
  }
  if (!('options' in schema) || !Array.isArray(schema.options)) return schema;
  const options: z.ZodTypeAny[] = schema.options;
  if (!options.every((option) => typeof option?.parseAsync === 'function')) return schema;
  const marked = options.map(listSchemaWithOptionalTotal);
  if (marked.every((option, index) => option === options[index])) return schema;
  const def = { ...schema._def, options: marked };
  if (typeof schema.clone === 'function') return schema.clone(def);

  // Zod 3 unions have no clone(). Their discriminated variant also stores a
  // lookup table pointing at the original branches.
  if ('optionsMap' in schema && schema.optionsMap instanceof Map) {
    Object.assign(def, {
      optionsMap: new Map(
        Array.from(schema.optionsMap, ([key, option]) => [
          key,
          marked[options.indexOf(option)],
        ]),
      ),
    });
  }
  const Union = schema.constructor as new (definition: typeof def) => z.ZodTypeAny;
  return new Union(def);
}

export const baseGetInputSchema = z.object({
  id: z.string(),
});

const defaultGetInputSchema = z.union([z.string(), baseGetInputSchema]);

export const baseExportInputSchema = z.object({
  sort: z
    .array(
      z.object({
        id: z.string(),
        desc: z.boolean(),
      }),
    )
    .optional(),
  search: z.string().trim().optional(),
  filters: z.array(filterItemSchema).optional(),
  joinOperator: z.enum(['and', 'or']).default('and'),
  limit: z.number().min(1).optional(),
});

const importInputSchema = z.object({
  rows: z.array(z.unknown()).min(1).max(1000),
  onConflict: z.enum(['skip', 'upsert', 'error']).default('skip'),
});

// ============================================================
// Schema 解析
// ============================================================

const DEFAULT_OMIT_FIELDS = [
  'id',
  'createdAt',
  'updatedAt',
  'createdBy',
  'createdByType',
  'updatedBy',
  'updatedByType',
] as const;

function shouldEnableCrudExtensionSchema<TContext>(
  config: CrudExtensionConfigRef<TContext>,
): boolean {
  return Boolean(config.id) && config.extensions !== false;
}

function withCrudExtensionInput<TContext>(
  schema: z.ZodTypeAny,
  config: CrudExtensionConfigRef<TContext>,
): z.ZodTypeAny {
  if (!shouldEnableCrudExtensionSchema(config) || !isZodObject(schema)) {
    return schema;
  }
  return schema.passthrough();
}

/**
 * 解析并派生 Schema
 * - 优先使用显式传入的 Schema
 * - 否则从 Drizzle table 自动派生
 */
function resolveSchemas<TTable extends PgTable>(
  config: CrudRouterConfig<TTable>,
  idField = 'id',
): {
  selectSchema: z.ZodTypeAny;
  schema: z.ZodObject<z.ZodRawShape>;
  upsertSchema: z.ZodTypeAny;
  importSchema: z.ZodTypeAny;
  updateSchema: z.ZodTypeAny;
} {
  const { table } = config;
  const omitFields = [...new Set([...DEFAULT_OMIT_FIELDS, ...(config.omitFields ?? [])])];

  // 1. schema: 主 Schema（用于 create/upsert）
  let schema: z.ZodObject<z.ZodRawShape>;
  let upsertSchema: z.ZodTypeAny;
  let importSchema: z.ZodTypeAny;
  if (config.schema) {
    // 严格模式：验证是否为 ZodObject
    if (!isZodObject(config.schema)) {
      throw new Error(
        '[createCrudRouter] schema must be a ZodObject (not ZodEffects or other types). ' +
          "If you're using .refine() or .transform(), please remove them from schema.",
      );
    }
    schema = config.schema as z.ZodObject<z.ZodRawShape>;
    upsertSchema = schema;
    importSchema = schema;
  } else {
    const rawSchema = createInsertSchema(table);

    // 严格模式：检查 drizzle-zod 返回类型
    if (!isZodObject(rawSchema)) {
      throw new Error(
        '[createCrudRouter] drizzle-zod returned non-ZodObject schema. ' +
          'This may be due to table refinements. ' +
          'Please provide schema explicitly.',
      );
    }

    // 构建 omit 配置
    const omitConfig = Object.fromEntries(
      omitFields
        .filter((field) => field in rawSchema.shape)
        .map((field) => [field, true as const]),
    ) as Record<string, true>;

    schema = (rawSchema as z.ZodObject<z.ZodRawShape>).omit(omitConfig);
    const idSchema = (rawSchema as z.ZodObject<z.ZodRawShape>).shape[idField] as
      | z.ZodTypeAny
      | undefined;
    const schemaWithOptionalId =
      idSchema && !(idField in schema.shape)
        ? schema.extend({ [idField]: idSchema.optional() } as z.ZodRawShape)
        : schema;
    upsertSchema = schemaWithOptionalId;
    importSchema = schemaWithOptionalId;
  }

  schema = withCrudExtensionInput(schema, config) as z.ZodObject<z.ZodRawShape>;
  upsertSchema = withCrudExtensionInput(upsertSchema, config);
  importSchema = withCrudExtensionInput(importSchema, config);

  // 2. selectSchema: 优先使用配置，其次使用 schema，最后从 table 创建
  let selectSchema: z.ZodTypeAny;
  if (config.selectSchema) {
    selectSchema = config.selectSchema;
  } else if (config.schema) {
    // 如果用户提供了 schema 但没有 selectSchema，使用 schema 作为基础
    selectSchema = schema;
  } else {
    // 完全自动派生模式：从 table 创建
    selectSchema = createSelectSchema(table);
  }

  // 3. updateSchema: 优先使用配置，否则从 schema 派生
  const updateSchema = (
    config.updateSchema
      ? withCrudExtensionInput(config.updateSchema, config)
      : schema.partial().refine(nonEmpty, {
          message: 'Update payload cannot be empty. At least one field is required.',
        })
  ) as z.ZodTypeAny;

  return { selectSchema, schema, upsertSchema, importSchema, updateSchema };
}

// ============================================================
// 辅助函数
// ============================================================

type ColumnTarget = AnyColumn | SQL;

function getColumnRefId<TTable extends PgTable>(
  columnRef: CrudColumnRef<TTable>,
): string {
  return typeof columnRef === 'string' ? columnRef : columnRef.id;
}

function findColumnRef<TTable extends PgTable>(
  columnId: string,
  allowedColumns: CrudColumnCapability<TTable> | undefined,
): CrudColumnRef<TTable> | undefined {
  if (!Array.isArray(allowedColumns)) return undefined;
  return allowedColumns?.find((columnRef) => getColumnRefId(columnRef) === columnId);
}

function validateColumn<TTable extends PgTable>(
  columnId: string,
  allowedColumns: CrudColumnCapability<TTable> | undefined,
): boolean {
  if (allowedColumns === false) return false;
  if (allowedColumns === undefined) {
    return true;
  }
  return findColumnRef(columnId, allowedColumns) !== undefined;
}

type ColumnCapabilityConfig<TTable extends PgTable> = Pick<
  CrudRouterConfig<TTable>,
  | 'search'
  | 'filters'
  | 'sort'
  | 'searchColumns'
  | 'filterableColumns'
  | 'sortableColumns'
>;

function resolveColumnCapability<TTable extends PgTable>(
  config: ColumnCapabilityConfig<TTable>,
  nextKey: 'search' | 'filters' | 'sort',
  legacyKey: 'searchColumns' | 'filterableColumns' | 'sortableColumns',
): CrudColumnCapability<TTable> | undefined {
  const nextValue = config[nextKey] as CrudColumnCapability<TTable> | undefined;
  const legacyValue = config[legacyKey] as CrudColumnRef<TTable>[] | undefined;

  if (nextValue !== undefined && legacyValue !== undefined) {
    throw new Error(
      `[createCrudRouter] "${nextKey}" and "${legacyKey}" cannot be used together.`,
    );
  }

  const value = (nextValue !== undefined ? nextValue : legacyValue) as
    | CrudColumnCapability<TTable>
    | undefined;

  if (value === undefined) return undefined;
  if (value === false) return false;
  if (Array.isArray(value)) return value;

  throw new Error(
    `[createCrudRouter] "${nextKey}" must be an array of column refs or false.`,
  );
}

function readCapabilityFields<TTable extends PgTable>(
  columns: CrudColumnCapability<TTable> | undefined,
): string[] | null {
  if (columns === false) return [];
  if (Array.isArray(columns)) return columns.map(getColumnRefId);
  return null;
}

function buildCrudCapabilities<TTable extends PgTable>(
  searchColumns: CrudColumnCapability<TTable> | undefined,
  filterableColumns: CrudColumnCapability<TTable> | undefined,
  sortableColumns: CrudColumnCapability<TTable> | undefined,
): CrudCapabilityMetadata {
  const searchFields = readCapabilityFields(searchColumns) ?? [];

  return {
    search: {
      enabled: searchFields.length > 0,
      fields: searchFields,
    },
    filters: {
      enabled: filterableColumns !== false,
      fields: readCapabilityFields(filterableColumns),
    },
    sort: {
      enabled: sortableColumns !== false,
      fields: readCapabilityFields(sortableColumns),
    },
  };
}

function uniqueCapabilityFields(...fields: Array<string[] | undefined>): string[] {
  return Array.from(new Set(fields.flatMap((fieldList) => fieldList ?? [])));
}

function mergeSearchCapability(
  base: CrudCapabilityMetadata['search'],
  extension: CrudCapabilityMetadata['search'] | undefined,
  disabled: boolean,
): CrudCapabilityMetadata['search'] {
  if (disabled) {
    return { enabled: false, fields: [] };
  }

  const fields = uniqueCapabilityFields(base.fields, extension?.fields);
  return {
    enabled: base.enabled || extension?.enabled === true || fields.length > 0,
    fields,
  };
}

function mergeFieldCapability(
  base: CrudCapabilityMetadata['filters'],
  extension: CrudCapabilityMetadata['filters'] | undefined,
  disabled: boolean,
): CrudCapabilityMetadata['filters'] {
  if (disabled) {
    return { enabled: false, fields: [] };
  }

  const enabled = base.enabled || extension?.enabled === true;
  if (!enabled) {
    return { enabled: false, fields: [] };
  }

  return {
    enabled: true,
    fields:
      base.fields === null || extension?.fields === null
        ? null
        : uniqueCapabilityFields(base.fields, extension?.fields),
  };
}

function mergeCrudCapabilities(
  base: CrudCapabilityMetadata,
  extension: CrudCapabilityMetadata | undefined,
  disabled: {
    filters: boolean;
    search: boolean;
    sort: boolean;
  },
): CrudCapabilityMetadata {
  return {
    search: mergeSearchCapability(base.search, extension?.search, disabled.search),
    filters: mergeFieldCapability(base.filters, extension?.filters, disabled.filters),
    sort: mergeFieldCapability(base.sort, extension?.sort, disabled.sort),
  };
}

function allowsSearch(fields: CrudExtensionMetadata['fields'], id: string): boolean {
  const field = fields?.[id];
  return !(
    field &&
    typeof field === 'object' &&
    'search' in field &&
    field.search === false
  );
}

function projectedSortFields(metadata: CrudExtensionMetadata) {
  const declared = Object.entries(metadata.fields ?? {}).flatMap(([id, field]) =>
    isObjectRecord(field) && isObjectRecord(field.table) && field.table.sort === true
      ? [id]
      : [],
  );
  return new Set([...declared, ...(metadata.capabilities?.sort?.fields ?? [])]);
}

function withCrudCapabilities(
  metadata: CrudExtensionMetadata | undefined,
  capabilities: CrudCapabilityMetadata,
  disabled: {
    filters: boolean;
    search: boolean;
    sort: boolean;
  },
): CrudExtensionMetadata {
  const merged = mergeCrudCapabilities(capabilities, metadata?.capabilities, disabled);
  const fields = merged.search.fields.filter((id) => allowsSearch(metadata?.fields, id));
  return {
    ...(metadata ?? {}),
    capabilities: {
      ...merged,
      search: {
        enabled:
          merged.search.enabled &&
          (merged.search.fields.length === 0 ||
            fields.length > 0 ||
            (metadata?.capabilities?.search?.enabled === true &&
              metadata.capabilities.search.fields.length === 0)),
        fields,
      },
    },
  };
}

function getTableColumn<TTable extends PgTable>(
  table: TTable,
  columnId: string,
): AnyColumn | undefined {
  return table[columnId as keyof TTable] as AnyColumn | undefined;
}

function normalizeJsonFields(jsonField: string | string[]): string[] {
  return (Array.isArray(jsonField) ? jsonField : [jsonField]).filter(
    (field) => field.length > 0,
  );
}

function buildJsonFieldTextExpression(
  column: AnyColumn,
  jsonField: string | string[],
): SQL {
  const fields = normalizeJsonFields(jsonField);

  if (fields.length === 0) {
    throw new Error('[createCrudRouter] jsonField must include at least one json key.');
  }

  const objectFields = fields.map((field) => sql`${column} ->> ${field}`);

  return sql<string>`case jsonb_typeof(${column})
    when 'object' then coalesce(${sql.join(objectFields, sql`, `)}, '')
    when 'string' then ${column} #>> '{}'
    else ''
  end`;
}

function resolveColumnTarget<TTable extends PgTable>({
  table,
  columnId,
  allowedColumns,
}: {
  table: TTable;
  columnId: string;
  allowedColumns: CrudColumnCapability<TTable> | undefined;
}): ColumnTarget | undefined {
  const columnRef = findColumnRef(columnId, allowedColumns);

  if (allowedColumns === false) {
    return undefined;
  }

  if (Array.isArray(allowedColumns) && columnRef === undefined) {
    return undefined;
  }

  if (columnRef && typeof columnRef !== 'string') {
    if (columnRef.expression) {
      return columnRef.expression({ table });
    }

    const column = getTableColumn(table, columnRef.id);
    if (!column) return undefined;

    if (columnRef.jsonField) {
      return buildJsonFieldTextExpression(column, columnRef.jsonField);
    }

    return column;
  }

  return getTableColumn(table, columnId);
}

const CRUD_EXTENSION_FILTER = Symbol('auto-crud-extension-filter');
const CRUD_EXTENSION_SEARCH = Symbol('auto-crud-extension-search');

type CrudExtensionInput = (ListInput | ExportInput) & {
  [CRUD_EXTENSION_FILTER]?: SQL;
  [CRUD_EXTENSION_SEARCH]?: SQL;
};

function isObjectRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function readCrudTarget(config: { id?: string }): { id: string } | null {
  const id = config.id;
  if (!id) return null;
  return { id };
}

function buildCrudLifecycleHookId<TContext>(
  config: CrudExtensionConfigRef<TContext>,
  operation: CrudLifecycleOperation,
  ctx?: TContext,
): string | null {
  const target = readCrudTarget(config);
  if (!target) return null;

  const pluginId = (ctx as { pluginId?: unknown } | undefined)?.pluginId;
  if (typeof pluginId === 'string' && target.id.startsWith(`${pluginId}.`)) {
    const resourceId = target.id.slice(pluginId.length + 1);
    if (resourceId) {
      return `${normalizePluginRouteId(pluginId)}.${resourceId}.${operation}`;
    }
  }

  return `${target.id}.${operation}`;
}

function getCrudLifecycleHooks(ctx: unknown): CrudLifecycleHooks | null {
  const hooks = (ctx as { hooks?: CrudLifecycleHooks | null })?.hooks;
  return typeof hooks?.emit === 'function' ? hooks : null;
}

function shouldWrapCrudLifecycleTransaction<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
): boolean {
  return Boolean(
    buildCrudLifecycleHookId(config, 'create', ctx) && getCrudLifecycleHooks(ctx),
  );
}

async function emitCrudWriteLifecycle<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  operation: CrudLifecycleOperation,
  payload: Record<string, unknown>,
): Promise<void> {
  const hookId = buildCrudLifecycleHookId(config, operation, ctx);
  const hooks = getCrudLifecycleHooks(ctx);
  if (!hookId || !hooks) return;

  await hooks.emit(hookId, payload, {
    dispatch: 'hook',
    mode: 'effect',
    tx: (ctx as { tx?: unknown })?.tx,
  });
}

function resolveCrudExtensions<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
): CrudExtensionsProvider | null {
  const extensions = config.extensions;
  if (extensions === false) return null;

  if (typeof extensions === 'function') {
    return extensions(ctx) ?? null;
  }

  if (extensions) return extensions;
  if (!config.id) return null;

  return (
    (ctx as { crudExtensions?: CrudExtensionsProvider | null })?.crudExtensions ?? null
  );
}

function getTableColumnNames<TTable extends PgTable>(table: TTable): Set<string> {
  try {
    const columns = getTableColumns(table) as Record<string, unknown>;
    const names = Object.keys(columns);
    if (names.length > 0) return new Set(names);
  } catch {
    // Unit-test mocks and custom table-like objects may not carry Drizzle's symbols.
  }

  return new Set(
    Object.keys(table as Record<string, unknown>).filter((key) => !key.startsWith('_')),
  );
}

type SplitCrudExtensionInput<TInput> = {
  data: TInput;
  rawValues: Record<string, unknown>;
  baseValues: Record<string, unknown>;
  extraValues: Record<string, unknown> | null;
};

function splitCrudExtensionWriteInput<TInput>(
  inputData: TInput,
  tableColumnNames: Set<string>,
): SplitCrudExtensionInput<TInput> {
  if (!isObjectRecord(inputData)) {
    return {
      data: inputData,
      rawValues: {},
      baseValues: {},
      extraValues: null,
    };
  }

  const rawValues: Record<string, unknown> = { ...inputData };
  delete rawValues.__crudExtensionProjection;
  if (isObjectRecord(rawValues.ext)) {
    rawValues.ext = { ...rawValues.ext };
    delete (rawValues.ext as Record<string, unknown>).__crudExtensionProjection;
  }
  const baseValues: Record<string, unknown> = {};
  const extraValues: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rawValues)) {
    if (key === 'ext') {
      if (isObjectRecord(value)) {
        Object.assign(extraValues, value);
      }
      continue;
    }

    if (tableColumnNames.has(key)) {
      baseValues[key] = value;
    } else {
      extraValues[key] = value;
    }
  }

  return {
    data: baseValues as TInput,
    rawValues,
    baseValues,
    extraValues: Object.keys(extraValues).length > 0 ? extraValues : null,
  };
}

function createCrudExtensionValueWrite(
  entityId: unknown,
  input: SplitCrudExtensionInput<unknown>,
): CrudExtensionValueWrite | null {
  const { extraValues } = input;
  if (!extraValues) return null;
  if (entityId === null || entityId === undefined || String(entityId).length === 0) {
    return null;
  }

  return {
    entityId: String(entityId),
    rawValues: input.rawValues,
    baseValues: input.baseValues,
    extraValues,
  };
}

async function persistCrudExtensionValueWrites<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  rows: CrudExtensionValueWrite[],
  preferBulk: boolean,
): Promise<void> {
  const target = readCrudTarget(config);
  if (!target || rows.length === 0) return;

  const provider = resolveCrudExtensions(ctx, config);
  if (!provider?.saveExtraValues && !provider?.saveExtraValuesMany) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'CRUD extension persistence is not available',
    });
  }

  const tx = (ctx as { tx?: unknown })?.tx;
  if ((preferBulk || !provider.saveExtraValues) && provider.saveExtraValuesMany) {
    await provider.saveExtraValuesMany({ id: target.id, rows, tx });
    return;
  }

  await Promise.all(
    rows.map(async (row) => provider.saveExtraValues!({ id: target.id, ...row, tx })),
  );
}

async function saveCrudExtraValues<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  entityId: unknown,
  input: SplitCrudExtensionInput<unknown>,
) {
  const row = createCrudExtensionValueWrite(entityId, input);
  if (!row) return;
  await persistCrudExtensionValueWrites(ctx, config, [row], false);
}

async function runCrudExtensionWriteTransaction<TContext extends { db: any }, TResult>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  input: SplitCrudExtensionInput<unknown>,
  operation: (ctx: TContext & { tx?: unknown }) => Promise<TResult>,
): Promise<TResult> {
  if (
    (input.extraValues || shouldWrapCrudLifecycleTransaction(ctx, config)) &&
    (ctx as { tx?: unknown }).tx === undefined &&
    typeof ctx.db?.transaction === 'function'
  ) {
    return ctx.db.transaction((tx: unknown) =>
      operation({
        ...ctx,
        db: tx,
        tx,
      } as TContext & { tx?: unknown }),
    );
  }

  return operation(ctx as TContext & { tx?: unknown });
}

function assertCrudExtraValuesWritable<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  input: SplitCrudExtensionInput<unknown>,
) {
  const target = readCrudTarget(config);
  if (!target || !input.extraValues) return;

  const provider = resolveCrudExtensions(ctx, config);
  if (!provider?.saveExtraValues && !provider?.saveExtraValuesMany) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'CRUD extension persistence is not available',
    });
  }
}

function assertCrudExtraValuesWritableForRows<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  inputs: Array<SplitCrudExtensionInput<unknown>>,
) {
  if (inputs.some((input) => input.extraValues)) {
    assertCrudExtraValuesWritable(
      ctx,
      config,
      inputs.find((input) => input.extraValues)!,
    );
  }
}

function assertCrudExtraValuesMappableForRows(
  inputs: Array<SplitCrudExtensionInput<unknown>>,
  idField: string,
): void {
  const idCounts = new Map<string, number>();

  for (const input of inputs) {
    const inputId = isObjectRecord(input.data) ? input.data[idField] : undefined;
    if (inputId !== null && inputId !== undefined && String(inputId).length > 0) {
      const normalizedId = String(inputId);
      idCounts.set(normalizedId, (idCounts.get(normalizedId) ?? 0) + 1);
    }
  }

  for (const input of inputs) {
    if (input.extraValues) {
      const inputId = isObjectRecord(input.data) ? input.data[idField] : undefined;
      if (inputId === null || inputId === undefined || String(inputId).length === 0) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message:
            'Batch CRUD extension writes require every row with extra values to provide a stable id.',
        });
      }

      const normalizedId = String(inputId);
      if (idCounts.get(normalizedId) !== 1) {
        throw new TRPCError({
          code: 'PRECONDITION_FAILED',
          message: `Batch CRUD extension writes require unique ids; duplicate id "${normalizedId}" was provided.`,
        });
      }
    }
  }
}

async function saveCrudExtraValuesForRows<TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  idField: string,
  results: Array<Record<string, unknown>>,
  inputs: Array<SplitCrudExtensionInput<unknown>>,
) {
  const inputsWithExtra = inputs.filter((input) => input.extraValues);
  if (inputsWithExtra.length === 0) return;
  assertCrudExtraValuesMappableForRows(inputs, idField);

  const inputById = new Map<string, SplitCrudExtensionInput<unknown>>();
  for (const input of inputs) {
    if (!isObjectRecord(input.data)) continue;

    const inputId = input.data[idField];
    if (inputId !== null && inputId !== undefined && String(inputId).length > 0) {
      inputById.set(String(inputId), input);
    }
  }

  const rows = results.flatMap((result) => {
    const resultId = result[idField];
    const input =
      resultId !== null && resultId !== undefined
        ? inputById.get(String(resultId))
        : undefined;

    if (!input?.extraValues) return [];

    const row = createCrudExtensionValueWrite(resultId, input);
    return row ? [row] : [];
  });

  await persistCrudExtensionValueWrites(ctx, config, rows, true);
}

function createCrudBatchTransactionInput(
  inputs: Array<SplitCrudExtensionInput<unknown>>,
): SplitCrudExtensionInput<unknown> {
  return {
    data: {},
    rawValues: {},
    baseValues: {},
    extraValues: inputs.some((input) => input.extraValues) ? {} : null,
  };
}

function readProjectionValue(value: unknown): unknown {
  if (!isObjectRecord(value)) return value;
  // Host envelopes include refId: null for non-reference fields as well.
  if (typeof value.type === 'string' && value.type !== 'ref' && 'value' in value) {
    return value.value;
  }
  if ('refId' in value && value.refId !== undefined) return value.refId;
  if ('value' in value) return value.value;
  if ('display' in value && value.display !== null && value.display !== undefined) {
    return value.display;
  }
  return value;
}

async function enrichCrudRows<TContext, TRow extends Record<string, unknown>>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  idField: string,
  rows: TRow[],
): Promise<TRow[]> {
  const target = readCrudTarget(config);
  if (!target || rows.length === 0) return rows;

  const provider = resolveCrudExtensions(ctx, config);
  if (!provider?.readProjection) return rows;

  const entityIds = rows
    .map((row) => row[idField])
    .filter(
      (id): id is string | number =>
        (typeof id === 'string' && id.length > 0) || typeof id === 'number',
    )
    .map(String);
  if (entityIds.length === 0) return rows;

  const projections = await provider.readProjection({
    id: target.id,
    entityIds,
  });

  return rows.map((row) => {
    const rowId = row[idField];
    const projected =
      rowId !== null && rowId !== undefined ? projections[String(rowId)] : undefined;
    if (!projected || Object.keys(projected).length === 0) return row;

    return {
      ...row,
      __crudExtensionProjection: Object.fromEntries(
        Object.entries(projected).flatMap(([field, value]) =>
          isObjectRecord(value) &&
          (value.type === 'ref' || (typeof value.type !== 'string' && 'refId' in value))
            ? [
                [
                  field,
                  {
                    refId: readProjectionValue(value) ?? null,
                    display: typeof value.display === 'string' ? value.display : null,
                  },
                ],
              ]
            : [],
        ),
      ),
      ...Object.fromEntries(
        Object.entries(projected).map(([field, value]) => [
          field,
          readProjectionValue(value),
        ]),
      ),
    };
  });
}

function isAllowedBaseCrudColumn<TTable extends PgTable>(
  table: TTable,
  columnId: string,
  allowedColumns: CrudColumnCapability<TTable> | undefined,
): boolean {
  if (allowedColumns === false) return false;
  if (Array.isArray(allowedColumns)) {
    return (
      resolveColumnTarget({
        table,
        columnId,
        allowedColumns,
      }) !== undefined
    );
  }
  return getTableColumn(table, columnId) !== undefined;
}

function isKnownBaseCrudColumn<TTable extends PgTable>(
  table: TTable,
  columnId: string,
  allowedColumns: CrudColumnCapability<TTable> | undefined,
): boolean {
  return (
    getTableColumn(table, columnId) !== undefined ||
    findColumnRef(columnId, allowedColumns) !== undefined
  );
}

async function applyCrudExtensionFilters<TTable extends PgTable, TContext>(
  ctx: TContext,
  config: CrudExtensionConfigRef<TContext>,
  table: TTable,
  idField: string,
  filterableColumns: CrudColumnCapability<TTable> | undefined,
  searchColumns: CrudColumnCapability<TTable> | undefined,
  input: ListInput | ExportInput,
): Promise<CrudExtensionInput> {
  const target = readCrudTarget(config);
  const filters = input.filters ?? [];
  const terms = splitSearch(input.search, config.searchMode);
  const search = terms[0] ?? '';
  if (!target || (filters.length === 0 && !search)) return input;

  const filtersDisabled = filterableColumns === false;
  const searchDisabled = searchColumns === false;
  const baseFilters: typeof filters = [];
  const extensionFilters: typeof filters = [];
  for (const filter of filters) {
    if (filtersDisabled) {
      continue;
    }

    if (isAllowedBaseCrudColumn(table, filter.id, filterableColumns)) {
      baseFilters.push(filter);
    } else if (isKnownBaseCrudColumn(table, filter.id, filterableColumns)) {
      continue;
    } else {
      extensionFilters.push(filter);
    }
  }

  if (extensionFilters.length === 0 && !search) {
    return { ...input, filters: baseFilters };
  }

  const provider = resolveCrudExtensions(ctx, config);

  const extensionSearch = search && !searchDisabled;
  if (!provider?.buildConditions) {
    if (extensionFilters.length > 0 || (extensionSearch && provider?.searchEntityIds)) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message:
          'CRUD extension queries require a provider with buildConditions; upgrade the Host/provider',
      });
    }
    if (
      extensionSearch &&
      !buildCrudSearchCondition({
        table,
        search,
        searchColumns,
        searchMode: config.searchMode,
      })
    ) {
      throw new TRPCError({
        code: 'PRECONDITION_FAILED',
        message: 'CRUD search is not available',
      });
    }
    return { ...input, filters: baseFilters };
  }
  if (extensionFilters.length === 0 && !extensionSearch)
    return { ...input, filters: baseFilters };
  const entityId = getTableColumn(table, idField);
  if (!entityId)
    throw new TRPCError({
      code: 'INTERNAL_SERVER_ERROR',
      message: 'CRUD identity column is unavailable',
    });
  // Only a trusted in-process provider constructs these conditions. Input never carries SQL.
  const conditions = await provider.buildConditions({
    id: target.id,
    entityId,
    filters: extensionFilters as CrudExtensionFilter[],
    ...(input.joinOperator ? { joinOperator: input.joinOperator } : {}),
    ...(extensionSearch ? { search } : {}),
  });
  const searches: SQL[] = conditions.search ? [conditions.search] : [];
  if (extensionSearch) {
    for (const term of terms.slice(1)) {
      const result = await provider.buildConditions({
        id: target.id,
        entityId,
        filters: [],
        ...(input.joinOperator ? { joinOperator: input.joinOperator } : {}),
        search: term,
      });
      if (result.search) searches.push(result.search);
    }
  }
  const searchCondition = or(...searches);
  if (extensionFilters.length > 0 && !conditions.filter) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'CRUD extension filter condition is unavailable',
    });
  }
  if (
    extensionSearch &&
    !searchCondition &&
    !buildCrudSearchCondition({
      table,
      search,
      searchColumns,
      searchMode: config.searchMode,
    })
  ) {
    throw new TRPCError({
      code: 'PRECONDITION_FAILED',
      message: 'CRUD search is not available',
    });
  }
  return {
    ...input,
    filters: baseFilters,
    ...(extensionFilters.length > 0 && conditions.filter
      ? { [CRUD_EXTENSION_FILTER]: conditions.filter }
      : {}),
    ...(extensionSearch && searchCondition
      ? { [CRUD_EXTENSION_SEARCH]: searchCondition }
      : {}),
  };
}

function combineExtensionFilter(
  base: SQL | undefined,
  input: CrudExtensionInput,
): SQL | undefined {
  const extension = input[CRUD_EXTENSION_FILTER];
  return input.joinOperator === 'or' ? or(base, extension) : and(base, extension);
}

function buildCrudSearchWithExtensions<TTable extends PgTable>(
  table: TTable,
  input: CrudExtensionInput,
  searchColumns: CrudColumnCapability<TTable> | undefined,
  searchMode: CrudRouterConfig['searchMode'],
): SQL | undefined {
  const baseCondition = buildCrudSearchCondition({
    table,
    search: input.search,
    searchColumns,
    searchMode,
  });
  const extensionCondition = input[CRUD_EXTENSION_SEARCH];
  if (extensionCondition === undefined) return baseCondition;
  return baseCondition ? or(baseCondition, extensionCondition) : extensionCondition;
}

function splitSearch(
  search: string | undefined,
  mode: CrudRouterConfig['searchMode'],
): string[] {
  const term = search?.trim();
  if (!term) return [];
  if (mode !== 'terms') return [term];
  return [
    ...new Set(
      term
        .split(/[,，、]/)
        .map((term) => term.trim())
        .filter(Boolean),
    ),
  ];
}

function buildCrudSearchCondition<TTable extends PgTable>({
  table,
  search,
  searchColumns,
  searchMode,
}: {
  table: TTable;
  search: string | undefined;
  searchColumns: CrudColumnCapability<TTable> | undefined;
  searchMode?: CrudRouterConfig['searchMode'];
}): SQL | undefined {
  const terms = splitSearch(search, searchMode);
  if (terms.length === 0 || !Array.isArray(searchColumns) || searchColumns.length === 0) {
    return undefined;
  }

  const conditions = searchColumns.flatMap((columnRef) => {
    const column = resolveColumnTarget({
      table,
      columnId: getColumnRefId(columnRef),
      allowedColumns: searchColumns,
    });
    if (!column) return [];

    const isJsonTextExpression =
      typeof columnRef !== 'string' &&
      columnRef.expression === undefined &&
      columnRef.jsonField !== undefined;
    const isTextColumn = 'dataType' in column && column.dataType === 'string';

    // Only known text columns and the library's own JSON text expression stay
    // unwrapped. Arbitrary SQL expressions may return non-text values, so they
    // retain the compatibility cast unless they resolve to a text AnyColumn.
    return terms.map((term) => {
      const pattern = `%${term}%`;
      return isTextColumn || isJsonTextExpression
        ? ilike(column, pattern)
        : ilike(sql`${column}::text`, pattern);
    });
  });

  if (conditions.length === 0) return undefined;
  if (conditions.length === 1) return conditions[0];
  return or(...conditions);
}

function combineConditions(...conditions: Array<SQL | undefined>): SQL | undefined {
  const filtered = conditions.filter(
    (condition): condition is SQL => condition !== undefined,
  );
  if (filtered.length === 0) return undefined;
  if (filtered.length === 1) return filtered[0];
  return and(...filtered);
}

// ============================================================
// createCrudRouter - 类型防火墙版
// ============================================================

export const baseCountsInputSchema = z
  .object({
    queries: z
      .array(
        baseListInputSchema
          .pick({ filters: true, search: true, joinOperator: true })
          .extend({
            key: z
              .string()
              .trim()
              .min(1)
              .max(100)
              .refine((key) => !['__proto__', 'constructor', 'prototype'].includes(key), {
                message: 'Count query key is reserved',
              }),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict()
  .refine(
    (input) =>
      new Set(input.queries.map((query) => query.key)).size === input.queries.length,
    { message: 'Count query keys must be unique' },
  );

/**
 * 创建 CRUD Router
 *
 * 类型安全由各 procedure 的 .output() 保证，
 * 返回类型不携带深层 Drizzle 泛型，避免 TypeScript OOM。
 *
 * @typeParam TTable - Drizzle 表类型
 * @typeParam TContext - 上下文类型（包含 db）
 * @typeParam TSelect - 查询返回类型
 * @typeParam TInsert - 创建输入类型
 * @typeParam TUpdate - 更新输入类型
 */
export function createCrudRouter<
  TTable extends PgTable = PgTable,
  TContext = unknown,
  TSelect = unknown,
  TInsert = unknown,
  TUpdate = unknown,
  TListInput extends ListInput = ListInput,
  TGetInput extends GetInput = GetInput,
  TExportInput extends ExportInput = ExportInput,
  TListSelect = never,
>(
  config: CrudRouterConfig<
    TTable,
    TContext,
    TSelect,
    TInsert,
    TUpdate,
    TListInput,
    TGetInput,
    TExportInput,
    TListSelect
  >,
): CrudRouterReturn {
  const {
    table,
    idField = 'id',
    maxBatchSize = 100,
    maxExportSize = 5000,
    softDelete: softDeleteOption,
    middleware = {},
  } = config;
  const searchColumns = resolveColumnCapability(config, 'search', 'searchColumns');
  const filterableColumns = resolveColumnCapability(
    config,
    'filters',
    'filterableColumns',
  );
  const sortableColumns = resolveColumnCapability(config, 'sort', 'sortableColumns');
  const capabilities = buildCrudCapabilities(
    searchColumns,
    filterableColumns,
    sortableColumns,
  );
  const disabledCapabilities = {
    search: searchColumns === false,
    filters: filterableColumns === false,
    sort: sortableColumns === false,
  };

  // 解析 Schema（自动派生或使用显式传入的）
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const { selectSchema, schema, upsertSchema, importSchema, updateSchema } =
    resolveSchemas(config as unknown as CrudRouterConfig<TTable>, idField);

  // ===== 构建 output schemas（类型防火墙核心） =====
  // .output() 让 tRPC 使用 Zod schema 推导的输出类型，
  // 而非从 Drizzle 查询实现推导，切断深层泛型链
  const entityOutputSchema = withCrudExtensionInput(selectSchema, config) as z.ZodTypeAny;
  const listInputSchema = config.listInputSchema ?? baseListInputSchema;
  const rowsOnlySchema = listSchemaWithOptionalTotal(listInputSchema);
  const optionalTotal = rowsOnlySchema !== listInputSchema;
  const resolvedListInputSchema = optionalTotal
    ? (raw: unknown) =>
        (raw && typeof raw === 'object' && 'total' in raw && raw.total === false
          ? rowsOnlySchema
          : listInputSchema
        ).parseAsync(raw)
    : listInputSchema;

  const fullListOutputSchema = z.object({
    data: z.array(entityOutputSchema),
    total: optionalTotal ? z.number().optional() : z.number(),
    page: z.number(),
    perPage: z.number(),
    pageCount: z.number(),
  });
  const listOutputSchema = config.listSelectSchema
    ? z
        .discriminatedUnion('projected', [
          fullListOutputSchema.extend({ projected: z.literal(false).optional() }),
          fullListOutputSchema.extend({
            data: z.array(config.listSelectSchema),
            projected: z.literal(true),
          }),
        ])
        // Middleware sees the branch; the client response keeps its existing shape.
        .transform(({ projected: _projected, ...page }) => page)
    : fullListOutputSchema;
  const metadataOutputSchema = z.object({
    schema: z.unknown().optional(),
    fields: z.record(z.string(), z.unknown()).optional(),
    errors: z.array(z.string()).optional(),
    capabilities: z.object({
      search: z.object({
        enabled: z.boolean(),
        fields: z.array(z.string()),
      }),
      filters: z.object({
        enabled: z.boolean(),
        fields: z.array(z.string()).nullable(),
      }),
      sort: z.object({
        enabled: z.boolean(),
        fields: z.array(z.string()).nullable(),
      }),
    }),
  });

  const deleteManyOutputSchema = z.object({ deleted: z.number() });
  const updateManyOutputSchema = z.object({ updated: z.number() });

  const upsertOutputSchema = z.object({
    data: selectSchema,
    isNew: z.boolean(),
  });

  const exportOutputSchema = z.object({
    data: z.array(entityOutputSchema),
    total: z.number(),
    hasMore: z.boolean(),
  });

  const createManyOutputSchema = z.object({
    created: z.array(entityOutputSchema),
    count: z.number(),
  });

  const importOutputSchema = z.object({
    success: z.number(),
    updated: z.number(),
    skipped: z.number(),
    failed: z.array(
      z.object({
        row: z.number(),
        errors: z.array(z.string()),
        issues: z
          .array(
            z
              .object({
                code: z.string(),
                path: z.array(z.string()),
                message: z.string(),
                params: z.record(z.string(), z.unknown()),
              })
              .nullable(),
          )
          .optional(),
      }),
    ),
  });

  // 解析配置
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const resolved = resolveConfig(config as any) as ResolvedConfig<TContext, TSelect>;
  const resource: CrudResourceMetadata<TTable>['__crudResource'] = Object.freeze({
    table,
    idField,
  });
  const procedureFactory = resolved.procedureFactory;
  resolved.procedureFactory = (operation) =>
    procedureFactory(operation).meta({
      __crudResource: resource,
      __crudOperation: operation,
    } satisfies CrudResourceMetadata<TTable>);
  const metaProcedure = resolveMetaProcedure(
    config.procedure,
    resolved.procedureFactory('list'),
  ).meta({
    __crudResource: resource,
    __crudOperation: 'list',
  } satisfies CrudResourceMetadata<TTable>);
  const softDelete = resolveSoftDelete(softDeleteOption);
  const resolvedGetInputSchema = config.getInputSchema
    ? (z.union([
        z.string(),
        config.getInputSchema as z.ZodTypeAny,
      ]) as z.ZodType<TGetInput>)
    : (defaultGetInputSchema as unknown as z.ZodType<TGetInput>);
  const resolvedExportInputSchema = (config.exportInputSchema ??
    baseExportInputSchema) as z.ZodType<TExportInput>;

  // 类型断言 - 使用完整泛型
  const m = middleware as CrudMiddleware<
    TContext,
    TSelect,
    TInsert,
    TUpdate,
    TListInput,
    TGetInput,
    TExportInput,
    TListSelect
  >;

  // 辅助函数
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getIdColumn = () => (table as any)[idField];
  const tableColumnNames = getTableColumnNames(table);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const getSoftDeleteColumn = () =>
    softDelete ? (table as any)[softDelete.column] : null;

  const buildConflictSet = (ctx: TContext, fields: Record<string, unknown>) => {
    const set = { ...fields, ...resolved.getInject(ctx, 'update') };
    // RETURNING must keep the key used to match imported extension values.
    delete set[idField];
    if (!Object.values(set).some((value) => value !== undefined)) {
      // A key-only conflict still needs a valid SET to return the existing row.
      set[idField] = sql`${getIdColumn()}`;
    }
    return set;
  };

  const buildOrderByExpressions = async (
    ctx: TContext,
    requestedSort: Array<{ id: string; desc: boolean }> | undefined,
    useCreatedAtDefault: boolean,
  ): Promise<SQL[]> => {
    let sortFields: Array<{ id: string; desc: boolean }> = [];
    if (requestedSort && requestedSort.length > 0) {
      sortFields = requestedSort;
    } else if (useCreatedAtDefault && getTableColumn(table, 'createdAt')) {
      sortFields = [{ id: 'createdAt', desc: true }];
    }
    const fields = new Map<string, { desc: boolean; column?: ColumnTarget }>();
    let projected: string[] = [];
    for (const { id, desc } of sortFields) {
      if (fields.has(id) || !validateColumn(id, sortableColumns)) continue;
      const ref = findColumnRef(id, sortableColumns);
      if (tableColumnNames.has(id) || (typeof ref === 'object' && ref.expression)) {
        const column = resolveColumnTarget({
          table,
          columnId: id,
          allowedColumns: sortableColumns,
        });
        if (column) fields.set(id, { desc, column });
      } else if (config.id && config.extensions !== false) {
        projected.push(id);
        fields.set(id, { desc });
      }
    }

    let keys: Record<string, SQL> = {};
    if (projected.length && config.id) {
      const provider = resolveCrudExtensions(ctx, config);
      // Older clients can send computed display columns from the response schema.
      // A display column can still have an explicitly declared projection.
      const displayFields = projected.filter((id) =>
        [selectSchema, config.listSelectSchema].some(
          (row) => row && isZodObject(row) && Object.hasOwn(row.shape, id),
        ),
      );
      if (displayFields.length && (!provider?.sortExpressions || provider.getMetadata)) {
        const declared =
          provider?.sortExpressions && provider.getMetadata
            ? projectedSortFields(
                await provider.getMetadata({ id: config.id, projectedSorting: true }),
              )
            : undefined;
        for (const id of displayFields) {
          if (!declared?.has(id)) fields.delete(id);
        }
        projected = projected.filter((id) => fields.has(id));
      }
      if (projected.length) {
        if (!provider?.sortExpressions) {
          throw new TRPCError({
            code: 'PRECONDITION_FAILED',
            message: 'Requested extension sort requires provider support',
          });
        }
        keys = await provider.sortExpressions({ id: config.id, fields: projected });
      }
    }

    const expressions: SQL[] = [];
    for (const [id, field] of fields) {
      const direction = field.desc ? desc : asc;
      if (field.column) expressions.push(direction(field.column));
      else {
        if (!Object.hasOwn(keys, id) || !keys[id]) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Unavailable extension sort field',
          });
        }
        expressions.push(sql`${direction(keys[id])} nulls last`);
      }
    }

    // Keep stable pagination for equal native or projected sort values.
    const first = fields.values().next().value;
    if (first && !fields.has(idField)) {
      const idColumn = getTableColumn(table, idField);
      if (idColumn) expressions.push(first.desc ? desc(idColumn) : asc(idColumn));
    }
    return expressions;
  };

  const buildWhere = (
    ctx: TContext,
    operation: CrudOperation,
    additionalCondition?: SQL,
  ): SQL | undefined => {
    const conditions: SQL[] = [];

    // 用户定义的 scope
    const scopeCondition = resolved.getScope(ctx, table, operation);
    if (scopeCondition) {
      conditions.push(scopeCondition);
    }

    // Major #4: 软删除模式下，所有操作都应该排除已删除记录
    // 这样可以防止更新/删除已软删除的数据
    if (softDelete) {
      const col = getSoftDeleteColumn();
      if (col) {
        conditions.push(isNull(col));
      }
    }

    // 额外条件（如 id = xxx）
    if (additionalCondition) {
      conditions.push(additionalCondition);
    }

    if (conditions.length === 0) return undefined;
    if (conditions.length === 1) return conditions[0];
    return and(...conditions);
  };

  const withGuard = async (ctx: TContext, operation: CrudOperation) => {
    if (resolved.guard) {
      // upsert 需要同时具备 create 和 update 权限
      if (operation === 'upsert') {
        const canCreate = await resolved.guard(ctx, 'create');
        const canUpdate = await resolved.guard(ctx, 'update');
        if (!canCreate || !canUpdate) {
          throw new TRPCError({
            code: 'FORBIDDEN',
            message: 'Forbidden: upsert requires both create and update permissions',
          });
        }
        return;
      }

      const allowed = await resolved.guard(ctx, operation);
      if (!allowed) {
        throw new TRPCError({
          code: 'FORBIDDEN',
          message: `Forbidden: ${operation} not allowed`,
        });
      }
    }
  };

  const withAuthorize = async (
    ctx: TContext,
    resource: TSelect | null | undefined,
    operation: CrudOperation,
  ) => {
    if (!resource) return;
    const allowed = await resolved.checkAuthorize(ctx, resource, operation);
    if (!allowed) {
      throw new TRPCError({
        code: 'FORBIDDEN',
        message: `Forbidden: Cannot ${operation} this resource`,
      });
    }
  };

  const querySearch = async (ctx: TContext, search?: string) => {
    if (!search?.trim() || !Array.isArray(searchColumns)) return searchColumns;
    const target = readCrudTarget(config);
    const provider = resolveCrudExtensions(ctx, config);
    if (!target || !provider?.getMetadata) return searchColumns;
    const metadata = await provider.getMetadata({ id: target.id });
    return searchColumns.filter((column) =>
      allowsSearch(metadata.fields, getColumnRefId(column)),
    );
  };

  const queryWhere = async (ctx: TContext, input: ListInput) => {
    const columns = await querySearch(ctx, input.search);
    const effectiveInput = (await applyCrudExtensionFilters(
      ctx,
      config,
      table,
      idField,
      filterableColumns,
      columns,
      input,
    )) as ListInput & CrudExtensionInput;
    const validatedFilters = effectiveInput.filters?.filter((filter) =>
      validateColumn(filter.id, filterableColumns),
    );

    const filterCondition = validatedFilters?.length
      ? filterColumns({
          table,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          filters: validatedFilters as any,
          joinOperator: effectiveInput.joinOperator,
          resolveColumn: (columnId) => {
            const id = String(columnId);
            if (id === idField) return getTableColumn(table, idField);
            return resolveColumnTarget({
              table,
              columnId: id,
              allowedColumns: filterableColumns,
            });
          },
          resolveDateRange: (ctx as { resolveDateRange?: DateRangeResolver })
            .resolveDateRange,
        })
      : undefined;

    const searchCondition = buildCrudSearchWithExtensions(
      table,
      effectiveInput,
      columns,
      config.searchMode,
    );
    const where = buildWhere(
      ctx,
      'list',
      combineConditions(
        combineExtensionFilter(filterCondition, effectiveInput),
        searchCondition,
      ),
    );

    return { effectiveInput, where };
  };

  // ========== Procedures 定义 ==========
  const procedures = {
    meta: metaProcedure
      .output(metadataOutputSchema)
      .query(async ({ ctx }: { ctx: TContext }) => {
        await withGuard(ctx, 'list');

        const target = readCrudTarget(config);
        if (!target) return withCrudCapabilities({}, capabilities, disabledCapabilities);

        const provider = resolveCrudExtensions(ctx, config);
        if (!provider?.getMetadata) {
          return withCrudCapabilities({}, capabilities, disabledCapabilities);
        }

        const projectedSorting = !!provider.sortExpressions && sortableColumns !== false;
        const metadata = await provider.getMetadata({
          id: target.id,
          ...(projectedSorting ? { projectedSorting: true } : {}),
        });
        const result = withCrudCapabilities(metadata, capabilities, disabledCapabilities);
        if (projectedSorting) {
          const available = new Set([
            ...tableColumnNames,
            ...projectedSortFields(metadata),
          ]);
          result.capabilities!.sort.fields = Array.isArray(sortableColumns)
            ? sortableColumns
                .filter(
                  (ref) =>
                    available.has(getColumnRefId(ref)) ||
                    (typeof ref === 'object' && ref.expression),
                )
                .map(getColumnRefId)
            : [...available];
        }
        return result;
      }),

    ...(config.counts
      ? {
          counts: resolved
            .procedureFactory('list')
            .input(baseCountsInputSchema)
            .output(
              z.object({ counts: z.record(z.string(), z.number().int().nonnegative()) }),
            )
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            .query(
              async ({
                ctx,
                input,
              }: {
                ctx: TContext & { db: any };
                input: CountsInput;
              }) => {
                await withGuard(ctx, 'list');
                const count = async (batch: CountsInput): Promise<CountsResult> => {
                  if (typeof ctx.db.$counts !== 'function') {
                    throw new TRPCError({
                      code: 'PRECONDITION_FAILED',
                      message:
                        'Batch counts require a database provider with scoped $counts support',
                    });
                  }
                  const conditions: Record<string, SQL | undefined> = Object.create(null);
                  for (const query of batch.queries) {
                    const { where } = await queryWhere(ctx, {
                      ...query,
                      page: 1,
                      perPage: 1,
                    });
                    conditions[query.key] = where;
                  }
                  return { counts: await ctx.db.$counts(table, conditions) };
                };
                return m.counts
                  ? m.counts({
                      ctx,
                      input,
                      next: async (modified) => count(modified ?? input),
                    })
                  : count(input);
              },
            ),
        }
      : {}),

    // 列表查询
    list: resolved
      .procedureFactory('list')
      .input(resolvedListInputSchema)
      .output(listOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .query(
        async ({
          ctx,
          input,
        }: {
          ctx: TContext & { db: any };
          input: TListInput & { [skipListTotal]?: boolean };
        }) => {
          await withGuard(ctx, 'list');
          const skipTotal = input[skipListTotal] === true;
          if (skipTotal) delete input[skipListTotal];

          // 核心查询逻辑
          const doList = async (
            listInput: TListInput,
          ): Promise<ListPageResult<TSelect, TListInput, TListSelect>> => {
            const extra = await config.query?.({
              ctx,
              input: listInput,
              operation: 'list',
            });
            const select = extra?.select;
            if (select) {
              if (!config.listSelectSchema) {
                throw new TRPCError({
                  code: 'INTERNAL_SERVER_ERROR',
                  message: 'List projections require listSelectSchema',
                });
              }
              const fields = Object.entries(select);
              const columns = getTableColumns(table);
              if (
                fields.length === 0 ||
                fields.some(
                  ([key, column]) =>
                    !Object.hasOwn(columns, key) || columns[key] !== column,
                )
              ) {
                throw new TRPCError({
                  code: 'INTERNAL_SERVER_ERROR',
                  message:
                    'List projections require table columns under their original field names',
                });
              }
            }
            const { effectiveInput, where: baseWhere } = await queryWhere(ctx, listInput);
            const where = combineConditions(baseWhere, extra?.where);
            const offset = (effectiveInput.page - 1) * effectiveInput.perPage;

            let query = (select ? ctx.db.select(select) : ctx.db.select())
              .from(table)
              .$dynamic();
            if (where) {
              query = query.where(where);
            }

            const orderByExpressions =
              extra?.orderBy ??
              (await buildOrderByExpressions(ctx, effectiveInput.sort, true));
            if (orderByExpressions.length > 0) {
              query = query.orderBy(...orderByExpressions);
            }

            const data = Promise.resolve(
              query.limit(effectiveInput.perPage).offset(offset),
            ).then((rows) =>
              select
                ? rows
                : enrichCrudRows(
                    ctx,
                    config,
                    idField,
                    rows as Array<Record<string, unknown>>,
                  ),
            );
            const count = async () => {
              if (skipTotal) return undefined;
              let countQuery = ctx.db
                .select({ count: sql<number>`count(*)::int` })
                .from(table)
                .$dynamic();
              if (where) countQuery = countQuery.where(where);
              return (await countQuery)[0]?.count ?? 0;
            };
            const [rows, total] = await Promise.all([data, count()]);

            return {
              data: rows,
              ...(select ? { projected: true } : {}),
              ...(total === undefined ? {} : { total }),
              page: effectiveInput.page,
              perPage: effectiveInput.perPage,
              pageCount:
                total === undefined ? -1 : Math.ceil(total / effectiveInput.perPage),
            } as ListPageResult<TSelect, TListInput, TListSelect>;
          };

          if (!m.list) return doList(input);

          const result = await m.list({
            ctx,
            input,
            next: (modifiedInput) => doList(modifiedInput ?? input),
          });
          if (
            optionalTotal &&
            (skipTotal
              ? result.total !== undefined || result.pageCount !== -1
              : result.total === undefined || result.pageCount === -1)
          ) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message:
                'List middleware returned pagination inconsistent with the requested total',
            });
          }
          return result;
        },
      ),

    // 单条查询
    get: resolved
      .procedureFactory('get')
      .input(resolvedGetInputSchema)
      .output(entityOutputSchema.nullable())
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .query(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: TGetInput }) => {
          await withGuard(ctx, 'get');

          // 核心查询逻辑
          const doGet = async (getInput: TGetInput): Promise<TSelect | null> => {
            const id = typeof getInput === 'string' ? getInput : getInput.id;
            const idCondition = eq(getIdColumn(), id);
            const where = buildWhere(ctx, 'get', idCondition);
            const [item] = await ctx.db.select().from(table).where(where!);
            await withAuthorize(ctx, item as TSelect, 'get');
            if (!item) return null;
            const [enriched] = await enrichCrudRows(ctx, config, idField, [
              item as Record<string, unknown>,
            ]);
            return (enriched as TSelect | undefined) ?? null;
          };

          const id = typeof input === 'string' ? input : input.id;

          // middleware 模式
          if (m.get) {
            return m.get({
              ctx,
              id,
              input,
              next: async (modifiedInput?: TGetInput) => doGet(modifiedInput ?? input),
            });
          }

          return doGet(input);
        },
      ),

    // 创建
    create: resolved
      .procedureFactory('create')
      .input(schema)
      .output(entityOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: TInsert }) => {
          await withGuard(ctx, 'create');

          // 核心创建逻辑
          const doCreate = async (inputData: TInsert): Promise<TSelect> => {
            const splitInput = splitCrudExtensionWriteInput(inputData, tableColumnNames);
            assertCrudExtraValuesWritable(ctx, config, splitInput);
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              splitInput,
              async (writeCtx) => {
                const injectData = resolved.getInject(writeCtx, 'create');
                const data = { ...(splitInput.data as object), ...injectData };
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const [created] = await writeCtx.db
                  .insert(table)
                  .values(data as any)
                  .returning();
                await saveCrudExtraValues(
                  writeCtx,
                  config,
                  (created as Record<string, unknown> | undefined)?.[idField],
                  splitInput,
                );
                await emitCrudWriteLifecycle(writeCtx, config, 'create', {
                  input: inputData,
                  row: created as Record<string, unknown> | undefined,
                  entityId: (created as Record<string, unknown> | undefined)?.[idField],
                  rawValues: splitInput.rawValues,
                  baseValues: splitInput.baseValues,
                  extraValues: splitInput.extraValues ?? {},
                });
                return created as TSelect;
              },
            );
          };

          // middleware 模式
          if (m.create) {
            return m.create({
              ctx,
              input,
              next: async (modifiedInput?: TInsert) => doCreate(modifiedInput ?? input),
            });
          }

          return doCreate(input);
        },
      ),

    // 更新
    update: resolved
      .procedureFactory('update')
      .input(z.object({ id: z.string(), data: updateSchema }))
      .output(entityOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({
          ctx,
          input,
        }: {
          ctx: TContext & { db: any };
          input: { id: string; data: TUpdate };
        }) => {
          await withGuard(ctx, 'update');

          const idCondition = eq(getIdColumn(), input.id);
          const where = buildWhere(ctx, 'update', idCondition);

          // 预取资源用于 authorize
          const [existing] = await ctx.db.select().from(table).where(where!);
          await withAuthorize(ctx, existing as TSelect, 'update');

          if (!existing) {
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Resource not found or access denied',
            });
          }

          // 核心更新逻辑
          const doUpdate = async (updateData: TUpdate): Promise<TSelect> => {
            const splitUpdate = splitCrudExtensionWriteInput(
              updateData,
              tableColumnNames,
            );
            assertCrudExtraValuesWritable(ctx, config, splitUpdate);
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              splitUpdate,
              async (writeCtx) => {
                const injectData = resolved.getInject(writeCtx, 'update');
                const data = { ...(splitUpdate.data as object), ...injectData };
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                let updated = existing as TSelect;
                if (Object.keys(data).length > 0) {
                  [updated] = await writeCtx.db
                    .update(table)
                    .set(data as any)
                    .where(where!)
                    .returning();
                }
                await saveCrudExtraValues(writeCtx, config, input.id, splitUpdate);
                await emitCrudWriteLifecycle(writeCtx, config, 'update', {
                  id: input.id,
                  input: updateData,
                  row: updated as Record<string, unknown>,
                  existing: existing as Record<string, unknown>,
                  entityId: input.id,
                  rawValues: splitUpdate.rawValues,
                  baseValues: splitUpdate.baseValues,
                  extraValues: splitUpdate.extraValues ?? {},
                });
                return updated as TSelect;
              },
            );
          };

          // middleware 模式
          if (m.update) {
            return m.update({
              ctx,
              id: input.id,
              data: input.data,
              existing: existing as TSelect,
              next: async (modifiedData?: TUpdate) =>
                doUpdate(modifiedData ?? input.data),
            });
          }

          return doUpdate(input.data);
        },
      ),

    // 删除（支持软删除）
    delete: resolved
      .procedureFactory('delete')
      .input(z.string())
      .output(entityOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: string }) => {
          await withGuard(ctx, 'delete');

          const idCondition = eq(getIdColumn(), input);
          const where = buildWhere(ctx, 'delete', idCondition);

          const [existing] = await ctx.db.select().from(table).where(where!);
          await withAuthorize(ctx, existing as TSelect, 'delete');

          if (!existing) {
            throw new TRPCError({
              code: 'NOT_FOUND',
              message: 'Resource not found or access denied',
            });
          }

          // 核心删除逻辑
          const doDelete = async (): Promise<TSelect> => {
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              {
                data: {},
                rawValues: { id: input },
                baseValues: {},
                extraValues: null,
              },
              async (writeCtx) => {
                let deleted;
                if (softDelete) {
                  [deleted] = await writeCtx.db
                    .update(table)
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    .set({ [softDelete.column]: softDelete.getValue() } as any)
                    .where(where!)
                    .returning();
                } else {
                  [deleted] = await writeCtx.db.delete(table).where(where!).returning();
                }
                if (!deleted) {
                  throw new TRPCError({
                    code: 'NOT_FOUND',
                    message: 'Resource not found or access denied',
                  });
                }
                await emitCrudWriteLifecycle(writeCtx, config, 'delete', {
                  id: input,
                  row: deleted as Record<string, unknown> | undefined,
                  existing: existing as Record<string, unknown>,
                  entityId: input,
                });
                return deleted as TSelect;
              },
            );
          };

          // middleware 模式
          if (m.delete) {
            return m.delete({
              ctx,
              id: input,
              existing: existing as TSelect,
              next: doDelete,
            });
          }

          return doDelete();
        },
      ),

    // 批量删除（支持软删除）
    // Note: 批量操作仅执行 guard 和 scope 校验，不执行逐条 authorize
    // 如需 ABAC 逐条校验，请使用 middleware 自行实现
    deleteMany: resolved
      .procedureFactory('deleteMany')
      .input(z.array(z.string()).max(maxBatchSize))
      .output(deleteManyOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: string[] }) => {
          await withGuard(ctx, 'deleteMany');

          const idsCondition = inArray(getIdColumn(), input);
          const where = buildWhere(ctx, 'deleteMany', idsCondition);

          // 核心删除逻辑
          const doDeleteMany = async (): Promise<{ deleted: number }> => {
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              {
                data: {},
                rawValues: { ids: input },
                baseValues: {},
                extraValues: null,
              },
              async (writeCtx) => {
                const emitLifecycle = shouldWrapCrudLifecycleTransaction(
                  writeCtx,
                  config,
                );
                // Soft-delete RETURNING contains the updated row, so preserve the
                // pre-write snapshot for the existing delete lifecycle contract.
                const existingRows: Record<string, unknown>[] =
                  emitLifecycle && softDelete
                    ? await writeCtx.db.select().from(table).where(where!).for('update')
                    : [];
                const existingById = new Map(
                  existingRows.map((row) => [row[idField], row]),
                );
                // Only update locked rows; later matches have no pre-write snapshot.
                const deleteWhere =
                  emitLifecycle && softDelete
                    ? and(where, inArray(getIdColumn(), [...existingById.keys()]))
                    : where;
                const query = softDelete
                  ? writeCtx.db
                      .update(table)
                      .set({ [softDelete.column]: softDelete.getValue() })
                      .where(deleteWhere!)
                  : writeCtx.db.delete(table).where(where!);
                // Keep the lightweight projection when no lifecycle is configured.
                const deleted: Record<string, unknown>[] = emitLifecycle
                  ? await query.returning()
                  : await query.returning({ id: getIdColumn() });

                if (emitLifecycle) {
                  for (const row of deleted) {
                    const id = row[idField];
                    await emitCrudWriteLifecycle(writeCtx, config, 'delete', {
                      id,
                      row,
                      existing: softDelete ? existingById.get(id) : row,
                      entityId: id,
                    });
                  }
                }
                return { deleted: deleted.length };
              },
            );
          };

          // middleware 模式
          if (m.deleteMany) {
            return m.deleteMany({
              ctx,
              ids: input,
              next: doDeleteMany,
            });
          }

          return doDeleteMany();
        },
      ),

    // 批量更新
    // Note: 批量操作仅执行 guard 和 scope 校验，不执行逐条 authorize
    // 如需 ABAC 逐条校验，请使用 middleware 自行实现
    updateMany: resolved
      .procedureFactory('updateMany')
      .input(
        z.object({
          ids: z.array(z.string()).max(maxBatchSize),
          data: updateSchema,
        }),
      )
      .output(updateManyOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({
          ctx,
          input,
        }: {
          ctx: TContext & { db: any };
          input: { ids: string[]; data: TUpdate };
        }) => {
          await withGuard(ctx, 'updateMany');

          const idsCondition = inArray(getIdColumn(), input.ids);
          const where = buildWhere(ctx, 'updateMany', idsCondition);

          // 核心更新逻辑
          // Performance: 只返回 id 以减少数据传输
          const doUpdateMany = async (
            updateData: TUpdate,
          ): Promise<{ updated: number }> => {
            const splitUpdate = splitCrudExtensionWriteInput(
              updateData,
              tableColumnNames,
            );
            assertCrudExtraValuesWritable(ctx, config, splitUpdate);
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              splitUpdate,
              async (writeCtx) => {
                const injectData = resolved.getInject(writeCtx, 'update');
                const data = { ...(splitUpdate.data as object), ...injectData };
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                let updated: Array<Record<string, unknown>> = input.ids.map((id) => ({
                  [idField]: id,
                }));
                if (Object.keys(data).length > 0) {
                  updated = await writeCtx.db
                    .update(table)
                    .set(data as any)
                    .where(where!)
                    .returning({ [idField]: getIdColumn() });
                } else {
                  updated = await writeCtx.db
                    .select({ [idField]: getIdColumn() })
                    .from(table)
                    .where(where!);
                }
                const extensionRows = updated.flatMap((row) => {
                  const extensionRow = createCrudExtensionValueWrite(
                    row[idField],
                    splitUpdate,
                  );
                  return extensionRow ? [extensionRow] : [];
                });
                await persistCrudExtensionValueWrites(
                  writeCtx,
                  config,
                  extensionRows,
                  true,
                );
                return { updated: updated.length };
              },
            );
          };

          // middleware 模式
          if (m.updateMany) {
            return m.updateMany({
              ctx,
              ids: input.ids,
              data: input.data,
              next: async (modifiedData?: TUpdate) =>
                doUpdateMany(modifiedData ?? input.data),
            });
          }

          return doUpdateMany(input.data);
        },
      ),

    // Upsert（存在则更新，不存在则创建）
    upsert: resolved
      .procedureFactory('upsert')
      .input(upsertSchema)
      .output(upsertOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: TInsert }) => {
          await withGuard(ctx, 'upsert');

          // 核心 upsert 逻辑
          const doUpsert = async (
            inputData: TInsert,
          ): Promise<{ data: TSelect; isNew: boolean }> => {
            const splitInput = splitCrudExtensionWriteInput(inputData, tableColumnNames);
            assertCrudExtraValuesWritable(ctx, config, splitInput);
            // 先尝试查询是否存在
            // eslint-disable-next-line @typescript-eslint/no-explicit-any
            const inputId = (splitInput.data as any)[idField];
            let isNew = true;
            let existing: TSelect | null = null;

            if (inputId != null) {
              const idCondition = eq(getIdColumn(), inputId);
              // 软删除模式下，upsert 也应该排除已删除记录
              const where = buildWhere(ctx, 'get', idCondition);
              const [found] = await ctx.db.select().from(table).where(where!);
              existing = found as TSelect | null;
              isNew = !existing;

              // Critical #1: 如果是更新，执行 authorize 校验
              if (!isNew && existing) {
                await withAuthorize(ctx, existing, 'update');
              }
            }

            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              splitInput,
              async (writeCtx) => {
                // INSERT values must use create injection even when a conflict is expected.
                // Update expressions belong only in the atomic conflict SET below.
                const injectData = resolved.getInject(writeCtx, 'create');
                const data = { ...(splitInput.data as object), ...injectData };
                // An explicit upsert key identifies the lookup/authorization target.
                if (inputId != null) data[idField] = inputId;

                // 使用 onConflictDoUpdate
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const [result] = await writeCtx.db
                  .insert(table)
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  .values(data as any)
                  .onConflictDoUpdate({
                    target: getIdColumn(),
                    set: buildConflictSet(writeCtx, splitInput.baseValues),
                  })
                  .returning();

                await saveCrudExtraValues(
                  writeCtx,
                  config,
                  (result as Record<string, unknown> | undefined)?.[idField] ?? inputId,
                  splitInput,
                );

                await emitCrudWriteLifecycle(writeCtx, config, 'upsert', {
                  input: inputData,
                  row: result as Record<string, unknown>,
                  existing: existing as Record<string, unknown> | null,
                  isNew,
                  entityId:
                    (result as Record<string, unknown> | undefined)?.[idField] ?? inputId,
                  rawValues: splitInput.rawValues,
                  baseValues: splitInput.baseValues,
                  extraValues: splitInput.extraValues ?? {},
                });

                return { data: result as TSelect, isNew };
              },
            );
          };

          // middleware 模式
          if (m.upsert) {
            return m.upsert({
              ctx,
              input,
              next: async (modifiedInput?: TInsert) => doUpsert(modifiedInput ?? input),
            });
          }

          return doUpsert(input);
        },
      ),

    // 导出（限量查询，无分页）
    export: resolved
      .procedureFactory('export')
      .input(resolvedExportInputSchema)
      .output(exportOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .query(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: TExportInput }) => {
          await withGuard(ctx, 'export');

          const doExport = async (
            exportInput: ExportInput,
          ): Promise<ExportResult<TSelect>> => {
            const extra = await config.query?.({
              ctx,
              input: exportInput as TExportInput,
              operation: 'export',
            });
            const columns = await querySearch(ctx, exportInput.search);
            const effectiveInput = (await applyCrudExtensionFilters(
              ctx,
              config,
              table,
              idField,
              filterableColumns,
              columns,
              {
                page: 1,
                perPage: Math.min(
                  Math.max(exportInput.limit ?? maxExportSize, 1),
                  maxExportSize,
                ),
                joinOperator: exportInput.joinOperator ?? 'and',
                ...exportInput,
              },
            )) as ExportInput;
            const effectiveLimit = Math.min(
              Math.max(effectiveInput.limit ?? maxExportSize, 1),
              maxExportSize,
            );

            const validatedFilters = effectiveInput.filters?.filter((filter) =>
              validateColumn(filter.id, filterableColumns),
            );

            const filterCondition = validatedFilters?.length
              ? filterColumns({
                  table,
                  // eslint-disable-next-line @typescript-eslint/no-explicit-any
                  filters: validatedFilters as any,
                  joinOperator: effectiveInput.joinOperator ?? 'and',
                  resolveColumn: (columnId) => {
                    const id = String(columnId);
                    if (id === idField) return getTableColumn(table, idField);
                    return resolveColumnTarget({
                      table,
                      columnId: id,
                      allowedColumns: filterableColumns,
                    });
                  },
                  resolveDateRange: (ctx as { resolveDateRange?: DateRangeResolver })
                    .resolveDateRange,
                })
              : undefined;

            const searchCondition = buildCrudSearchWithExtensions(
              table,
              effectiveInput,
              columns,
              config.searchMode,
            );
            const where = buildWhere(
              ctx,
              'export',
              combineConditions(
                combineExtensionFilter(filterCondition, effectiveInput),
                searchCondition,
                extra?.where,
              ),
            );

            let query = ctx.db.select().from(table).$dynamic();
            if (where) {
              query = query.where(where);
            }

            const orderByExpressions =
              extra?.orderBy ??
              (await buildOrderByExpressions(ctx, effectiveInput.sort, false));
            if (orderByExpressions.length > 0) {
              query = query.orderBy(...orderByExpressions);
            }

            // 查询总数以计算 hasMore
            let countQuery = ctx.db
              .select({ count: sql<number>`count(*)::int` })
              .from(table)
              .$dynamic();
            if (where) {
              countQuery = countQuery.where(where);
            }

            const dataPromise = Promise.resolve(query.limit(effectiveLimit));
            const countPromise = Promise.resolve(countQuery);
            const enrichedDataPromise = dataPromise.then(async (data) =>
              enrichCrudRows(
                ctx,
                config,
                idField,
                data as Array<Record<string, unknown>>,
              ),
            );
            const [enrichedData, countResult] = await Promise.all([
              enrichedDataPromise,
              countPromise,
            ]);
            const total = countResult[0]?.count ?? 0;

            return {
              data: enrichedData as TSelect[],
              total,
              hasMore: total > enrichedData.length,
            };
          };

          const exportInput = input;

          if (m.export) {
            return m.export({
              ctx,
              input: exportInput,
              next: async (modifiedInput?: TExportInput) =>
                doExport(modifiedInput ?? exportInput),
            });
          }

          return doExport(exportInput);
        },
      ),

    // 批量创建
    createMany: resolved
      .procedureFactory('createMany')
      .input(z.array(schema).min(1).max(maxBatchSize))
      .output(createManyOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({ ctx, input }: { ctx: TContext & { db: any }; input: TInsert[] }) => {
          await withGuard(ctx, 'createMany');

          const doCreateMany = async (
            items: TInsert[],
          ): Promise<{ created: TSelect[]; count: number }> => {
            const splitItems = items.map((item) =>
              splitCrudExtensionWriteInput(item, tableColumnNames),
            );
            assertCrudExtraValuesWritableForRows(ctx, config, splitItems);
            assertCrudExtraValuesMappableForRows(splitItems, idField);
            return runCrudExtensionWriteTransaction(
              ctx,
              config,
              createCrudBatchTransactionInput(splitItems),
              async (writeCtx) => {
                const injectData = resolved.getInject(writeCtx, 'create');
                const values = splitItems.map(({ data }) => ({
                  ...(data as object),
                  ...injectData,
                }));
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                const created = await writeCtx.db
                  .insert(table)
                  .values(values as any)
                  .onConflictDoNothing()
                  .returning();
                await saveCrudExtraValuesForRows(
                  writeCtx,
                  config,
                  idField,
                  created as Array<Record<string, unknown>>,
                  splitItems,
                );
                return { created: created as TSelect[], count: created.length };
              },
            );
          };

          if (m.createMany) {
            return m.createMany({
              ctx,
              input,
              next: async (modifiedInput?: TInsert[]) =>
                doCreateMany(modifiedInput ?? input),
            });
          }

          return doCreateMany(input);
        },
      ),

    // 导入（接受 unknown[] 逐行验证）
    import: resolved
      .procedureFactory('import')
      .input(importInputSchema)
      .output(importOutputSchema)
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      .mutation(
        async ({
          ctx,
          input,
        }: {
          ctx: TContext & { db: any };
          input: z.infer<typeof importInputSchema>;
        }) => {
          await withGuard(ctx, 'import');

          const doImport = async (importData: ImportInput): Promise<ImportResult> => {
            const validRows: Array<{
              data: TInsert;
              rawValues: Record<string, unknown>;
              baseValues: Record<string, unknown>;
              extraValues: Record<string, unknown> | null;
            }> = [];
            const failed: ImportResult['failed'] = [];

            // 逐行验证
            for (let i = 0; i < importData.rows.length; i++) {
              const row = importData.rows[i];
              const result = importSchema.safeParse(row, { reportInput: true });
              if (result.success) {
                const splitRow = splitCrudExtensionWriteInput(
                  result.data as TInsert,
                  tableColumnNames,
                );
                validRows.push(splitRow);
              } else {
                const errors = result.error.issues.map(
                  (issue) => `${issue.path.join('.')}: ${issue.message}`,
                );
                failed.push({
                  row: i,
                  errors,
                  issues: result.error.issues.map((issue) => importIssue(issue, row)),
                });

                // onConflict="error" 时遇到验证失败直接中止
                if (importData.onConflict === 'error') {
                  return { success: 0, updated: 0, skipped: 0, failed };
                }
              }
            }

            if (validRows.length === 0) {
              return { success: 0, updated: 0, skipped: 0, failed };
            }
            assertCrudExtraValuesWritableForRows(ctx, config, validRows);
            assertCrudExtraValuesMappableForRows(validRows, idField);

            const { insertedCount, updatedCount } =
              await runCrudExtensionWriteTransaction(
                ctx,
                config,
                createCrudBatchTransactionInput(validRows),
                async (writeCtx) => {
                  // 批量插入有效行
                  const injectData = resolved.getInject(writeCtx, 'create');
                  const values = validRows.map((row) => ({
                    ...(row.data as object),
                    ...injectData,
                  }));

                  let insertedCount = 0;
                  let updatedCount = 0;

                  if (importData.onConflict === 'upsert') {
                    // upsert: 存在则更新，不存在则新建
                    // 先查已存在的 ID 数量，用于区分 insert vs update
                    const existingIds = await writeCtx.db
                      .select({ id: getIdColumn() })
                      .from(table)
                      .where(
                        inArray(
                          getIdColumn(),
                          values.map((v: any) => (v as any)[idField]).filter(Boolean),
                        ),
                      );
                    const existingCount = existingIds.length;

                    // Let Drizzle resolve both explicit column names and configured casing.
                    const importedFields: Record<string, SQL> = {};
                    for (const key of Object.keys(validRows[0]!.baseValues)) {
                      const column = getTableColumn(table, key);
                      if (column) {
                        importedFields[key] =
                          sql`${aliasedTableColumn(column, 'excluded')}`;
                      }
                    }

                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const results = await writeCtx.db
                      .insert(table)
                      .values(values as any)
                      .onConflictDoUpdate({
                        target: getIdColumn(),
                        set: buildConflictSet(writeCtx, importedFields),
                      })
                      .returning({ id: getIdColumn() });
                    await saveCrudExtraValuesForRows(
                      writeCtx,
                      config,
                      idField,
                      results.map((result: { id: unknown }) => ({
                        [idField]: result.id,
                      })),
                      validRows,
                    );

                    updatedCount = Math.min(existingCount, results.length);
                    insertedCount = results.length - updatedCount;
                  } else {
                    // skip: 跳过冲突行
                    // eslint-disable-next-line @typescript-eslint/no-explicit-any
                    const inserted = await writeCtx.db
                      .insert(table)
                      .values(values as any)
                      .onConflictDoNothing()
                      .returning({ id: getIdColumn() });
                    await saveCrudExtraValuesForRows(
                      writeCtx,
                      config,
                      idField,
                      inserted.map((result: { id: unknown }) => ({
                        [idField]: result.id,
                      })),
                      validRows,
                    );
                    insertedCount = inserted.length;
                    updatedCount = 0;
                  }

                  return { insertedCount, updatedCount };
                },
              );

            const skipped = validRows.length - insertedCount - updatedCount;

            return {
              success: insertedCount,
              updated: updatedCount,
              skipped,
              failed,
            };
          };

          const importData = input as ImportInput;

          if (m.import) {
            return m.import({
              ctx,
              input: importData,
              next: async (modifiedInput?: ImportInput) =>
                doImport(modifiedInput ?? importData),
            });
          }

          return doImport(importData);
        },
      ),
  };

  // 返回增强的 router，带有 .procedures 属性
  const crudRouter = router(procedures);
  return Object.assign(crudRouter, { procedures }) as CrudRouterReturn;
}
