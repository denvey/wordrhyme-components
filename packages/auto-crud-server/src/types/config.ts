/**
 * Auto-CRUD 配置类型定义 v2.0
 * 统一 API 设计：可组合而非互斥
 * 完整泛型支持：Schema → Config → Middleware → Procedures
 */

import type { AnyColumn, SQL } from 'drizzle-orm';
import type { PgTable } from 'drizzle-orm/pg-core';
import type { z } from 'zod';

// ============================================================
// 基础类型
// ============================================================

export type CrudOperation =
  | 'list'
  | 'get'
  | 'create'
  | 'update'
  | 'delete'
  | 'deleteMany'
  | 'updateMany'
  | 'upsert'
  | 'export'
  | 'import'
  | 'createMany';

/**
 * Server-side metadata attached to every generated procedure.
 * The `meta` endpoint uses the read operation `list`.
 * Reserved keys describe the generated route; unrelated caller metadata is preserved.
 */
export interface CrudResourceMetadata<TTable extends PgTable = PgTable> {
  __crudResource: Readonly<{ table: TTable; idField: string }>;
  __crudOperation: CrudOperation;
}

export type WriteOperation = 'create' | 'update';

/**
 * 表字段键类型提取
 * 用于 omitFields 的强类型支持
 */
export type TableColumnKeys<T extends PgTable> = keyof T['_']['columns'];

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type AnyProcedure = any;

/**
 * 过滤/排序字段的自定义 SQL expression。
 *
 * 普通字段无需配置 expression，直接使用字段名即可；jsonb、i18n、派生字段等
 * 需要自定义查询目标时，可通过 expression 显式返回 Drizzle SQL 片段或列对象。
 */
export type CrudColumnExpression<TTable extends PgTable = PgTable> = (params: {
  table: TTable;
}) => SQL | AnyColumn;

/**
 * 过滤/排序字段配置。
 *
 * - string: 普通表字段，继续使用 table[id]
 * - object.jsonField: 从 jsonb 字段中提取一个或多个 key 作为文本查询目标
 * - object.expression: 高级场景自定义 SQL expression
 */
export interface CrudColumnConfig<TTable extends PgTable = PgTable> {
  /** 前端传入的逻辑字段名，同时默认对应 table 上的列名 */
  id: string;
  /** jsonb 对象内部要读取的字段；数组按顺序 coalesce 作为 fallback */
  jsonField?: string | string[];
  /** 高级场景自定义查询目标，优先级高于 jsonField */
  expression?: CrudColumnExpression<TTable>;
}

export type CrudColumnRef<TTable extends PgTable = PgTable> =
  | string
  | CrudColumnConfig<TTable>;

export type CrudColumnCapability<TTable extends PgTable = PgTable> =
  | false
  | CrudColumnRef<TTable>[];

export interface CrudCapabilityMetadata {
  search: { enabled: boolean; fields: string[] };
  filters: { enabled: boolean; fields: string[] | null };
  sort: { enabled: boolean; fields: string[] | null };
}

// ============================================================
// 软删除配置
// ============================================================

export interface SoftDeleteConfig {
  /** 软删除标记列名 */
  column: string;
  /**
   * 删除时设置的值
   * - 默认: () => new Date()
   * - 可自定义为其他值，如 true（用于 isDeleted 布尔字段）
   */
  value?: () => unknown;
}

/**
 * 软删除配置类型
 * - string: 列名（使用默认值 new Date()）
 * - boolean: true 表示使用默认列名 'deletedAt'
 * - SoftDeleteConfig: 完整配置
 */
export type SoftDeleteOption = string | boolean | SoftDeleteConfig;

// ============================================================
// 通用类型
// ============================================================

/**
 * 列表查询输入类型
 */
export interface ListInput {
  page: number;
  perPage: number;
  sort?: Array<{ id: string; desc: boolean }>;
  search?: string;
  filters?: Array<{
    id: string;
    value:
      | string
      | string[]
      | { include: string[]; exclude: string[]; match: 'any' | 'all' };
    variant: string;
    operator: string;
    filterId: string;
  }>;
  joinOperator: 'and' | 'or';
}

/** Named filters for a single batch count. */
export type CountQuery = Pick<ListInput, 'search' | 'filters' | 'joinOperator'> & {
  key: string;
};
export interface CountsInput {
  queries: CountQuery[];
}
export interface CountsResult {
  counts: Record<string, number>;
}

/** 列表查询结果类型 */
export interface ListResult<TSelect> {
  data: TSelect[];
  total: number;
  page: number;
  perPage: number;
  pageCount: number;
}

/** A passthrough index signature alone does not declare a total field. */
type DeclaredListTotal<TInput> = Extract<Required<TInput>, { total: unknown }>['total'];

type ListPagination<TInput extends ListInput> =
  false extends DeclaredListTotal<TInput>
    ? Omit<ListResult<never>, 'data' | 'total'> & { total?: number }
    : Omit<ListResult<never>, 'data'>;

/** `projected` is server-only: preserve it when transforming middleware results. */
export type ListPageResult<
  TSelect,
  TInput extends ListInput,
  TListSelect = never,
> = ListPagination<TInput> &
  (
    | { data: TSelect[]; projected?: false }
    | ([TListSelect] extends [never] ? never : { data: TListSelect[]; projected: true })
  );

/**
 * 单条查询输入类型
 * - string: 兼容旧的 get(id) 调用
 * - object: 支持通过 getInputSchema 扩展 include 等控制参数
 */
export type GetInput = string | { id: string };

/**
 * 导出查询输入类型（复用 ListInput 的筛选/排序，无分页）
 */
export interface ExportInput {
  sort?: Array<{ id: string; desc: boolean }>;
  search?: string;
  filters?: Array<{
    id: string;
    value:
      | string
      | string[]
      | { include: string[]; exclude: string[]; match: 'any' | 'all' };
    variant: string;
    operator: string;
    filterId: string;
  }>;
  joinOperator?: 'and' | 'or';
  /** 导出数量限制，会被 clamp 到 [1, maxExportSize] */
  limit?: number;
}

export interface CrudExtensionMetadata {
  schema?: unknown;
  fields?: Record<string, unknown>;
  errors?: string[];
  /** 扩展提供的查询能力，会与 router 基础能力合并。 */
  capabilities?: CrudCapabilityMetadata;
}

export interface CrudExtensionFilter {
  id: string;
  value:
    | string
    | string[]
    | { include: string[]; exclude: string[]; match: 'any' | 'all' };
  variant: string;
  operator: string;
  filterId?: string | undefined;
}

export interface CrudExtensionValueWrite {
  entityId: string;
  rawValues: Record<string, unknown>;
  baseValues: Record<string, unknown>;
  extraValues: Record<string, unknown>;
}

export interface CrudExtensionsProvider {
  getMetadata?: (input: {
    id: string;
    projectedSorting?: boolean;
  }) => Promise<CrudExtensionMetadata>;
  /** Trusted provider resolves only fields the resource owner may sort. */
  sortExpressions?: (input: {
    id: string;
    fields: string[];
  }) => Promise<Record<string, SQL>>;
  saveExtraValues?: (
    input: { id: string; tx?: unknown } & CrudExtensionValueWrite,
  ) => Promise<void>;
  /**
   * Optional bulk persistence path used by createMany, updateMany, and import.
   *
   * Providers should implement this when extension values are stored in a
   * database. The router falls back to saveExtraValues for backward
   * compatibility when this method is absent. Batch create/import rows with
   * extension values must provide stable, unique entity ids.
   */
  saveExtraValuesMany?: (input: {
    id: string;
    rows: CrudExtensionValueWrite[];
    tx?: unknown;
  }) => Promise<void>;
  /**
   * Field projections may be raw values or envelopes containing refId, value,
   * and display. Host envelopes with a non-ref type return value directly.
   * Otherwise list/get/export return a defined refId (including null), then
   * value when present. Providers should put editable values in value, including
   * ID arrays for multi-reference fields. display is a legacy fallback only when
   * no raw value exists. Envelopes with type "ref" or a legacy untyped refId
   * also expose the resolved raw ID and display in
   * __crudExtensionProjection on each row, allowing consumers to show the
   * existing reference label without requiring access to the target's search API.
   */
  readProjection?: (input: {
    id: string;
    entityIds: string[];
    fields?: string[];
  }) => Promise<Record<string, Record<string, unknown>>>;
  /**
   * Trusted server-side provider only: compose tenant-scoped SQL predicates.
   * No matching ID arrays are materialized. Conditions join the base query
   * before permissions, count, pagination and export limits are applied.
   * Non-empty filters require a filter condition; a search with no matches
   * should return SQL false. Never accept SQL supplied by an HTTP client.
   */
  buildConditions?: (input: {
    id: string;
    entityId: AnyColumn;
    filters: CrudExtensionFilter[];
    joinOperator?: 'and' | 'or';
    search?: string;
  }) => Promise<{ filter?: SQL; search?: SQL }>;
  /** Legacy API; list/export require buildConditions for extension matching. */
  matchEntityIds?: (input: {
    id: string;
    filters: CrudExtensionFilter[];
    joinOperator?: 'and' | 'or';
    limit?: number;
  }) => Promise<string[]>;
  /** Legacy ID lookup; not used by the list/export query path. */
  searchEntityIds?: (input: {
    id: string;
    search: string;
    limit?: number;
  }) => Promise<string[]>;
}

export type CrudExtensionsConfig<TContext = unknown> =
  | false
  | CrudExtensionsProvider
  | ((ctx: TContext) => CrudExtensionsProvider | null | undefined);

/**
 * 导出查询结果类型
 */
export interface ExportResult<TSelect> {
  data: TSelect[];
  total: number;
  /** 是否还有更多数据未导出（total > data.length） */
  hasMore: boolean;
}

/**
 * 导入行失败详情
 */
/** Serializable validation details; excludes the submitted cell value. */
export interface ImportIssue {
  code: string;
  path: string[];
  message: string;
  params: Record<string, unknown>;
}

export interface ImportFailedRow {
  /** 行号（0-indexed） */
  row: number;
  /** 验证错误信息列表 */
  errors: string[];
  /** Optional details for localized presentation; errors remains backwards compatible. */
  issues?: Array<ImportIssue | null>;
}

/**
 * 导入结果类型
 */
export interface ImportResult {
  /** 成功新建的行数 */
  success: number;
  /** 更新的行数（onConflict="upsert" 时） */
  updated: number;
  /** 跳过的行数（如重复 ID，onConflict="skip" 时） */
  skipped: number;
  /** 失败的行详情 */
  failed: ImportFailedRow[];
}

/**
 * 导入输入类型
 */
export interface ImportInput {
  /** 待导入的数据行（客户端已解析为对象数组） */
  rows: unknown[];
  /**
   * 冲突处理策略
   * - "skip": 跳过冲突行（默认）
   * - "upsert": 存在则更新，不存在则新建
   * - "error": 冲突行计入失败
   */
  onConflict?: 'skip' | 'upsert' | 'error';
}

// ============================================================
// Middleware 参数类型（导出供 helpers 使用）
// ============================================================

export interface ListMiddlewareParams<
  TContext,
  TSelect,
  TListInput extends ListInput = ListInput,
  TListSelect = never,
> {
  ctx: TContext;
  input: TListInput;
  next: (input?: TListInput) => Promise<ListPageResult<TSelect, TListInput, TListSelect>>;
}

export interface GetMiddlewareParams<
  TContext,
  TSelect,
  TGetInput extends GetInput = GetInput,
> {
  ctx: TContext;
  id: string;
  input: TGetInput;
  next: (input?: TGetInput) => Promise<TSelect | null>;
}

export interface CreateMiddlewareParams<TContext, TSelect, TInsert> {
  ctx: TContext;
  input: TInsert;
  next: (input?: TInsert) => Promise<TSelect>;
}

export interface UpdateMiddlewareParams<TContext, TSelect, TUpdate> {
  ctx: TContext;
  id: string;
  data: TUpdate;
  existing: TSelect;
  next: (data?: TUpdate) => Promise<TSelect>;
}

export interface DeleteMiddlewareParams<TContext, TSelect> {
  ctx: TContext;
  id: string;
  existing: TSelect;
  next: () => Promise<TSelect>;
}

export interface DeleteManyMiddlewareParams<TContext> {
  ctx: TContext;
  ids: string[];
  next: () => Promise<{ deleted: number }>;
}

export interface UpdateManyMiddlewareParams<TContext, TUpdate> {
  ctx: TContext;
  ids: string[];
  data: TUpdate;
  next: (data?: TUpdate) => Promise<{ updated: number }>;
}

export interface UpsertMiddlewareParams<TContext, TSelect, TInsert> {
  ctx: TContext;
  input: TInsert;
  next: (input?: TInsert) => Promise<{ data: TSelect; isNew: boolean }>;
}

export interface ExportMiddlewareParams<
  TContext,
  TSelect,
  TExportInput extends ExportInput = ExportInput,
> {
  ctx: TContext;
  input: TExportInput;
  next: (input?: TExportInput) => Promise<ExportResult<TSelect>>;
}

export interface ImportMiddlewareParams<TContext> {
  ctx: TContext;
  input: ImportInput;
  next: (input?: ImportInput) => Promise<ImportResult>;
}

export interface CreateManyMiddlewareParams<TContext, TSelect, TInsert> {
  ctx: TContext;
  input: TInsert[];
  next: (input?: TInsert[]) => Promise<{ created: TSelect[]; count: number }>;
}

// ============================================================
// 操作包装器（Middleware 模式）- 完整泛型支持
// ============================================================

/**
 * 操作包装器 - 类似 tRPC middleware 的 next 模式
 *
 * 功能：
 * - 修改输入数据（传参给 next）
 * - 修改返回值（处理 next 的结果）
 * - 执行副作用（日志、通知、审计）
 * - 条件拦截（不调用 next 直接返回/抛错）
 * - 包装事务（try/catch 包裹 next）
 *
 * @typeParam TContext - 上下文类型
 * @typeParam TSelect - 查询返回类型（从 selectSchema 推断）
 * @typeParam TInsert - 创建输入类型（从 insertSchema 推断）
 * @typeParam TUpdate - 更新输入类型（从 updateSchema 推断）
 *
 * @example
 * // 修改输入 + 执行副作用
 * middleware: {
 *   create: async ({ ctx, input, next }) => {
 *     const data = { ...input, slug: slugify(input.title) };
 *     const result = await next(data);
 *     await sendNotification(result);
 *     return result;
 *   },
 * }
 */
export interface CrudMiddleware<
  TContext = unknown,
  TSelect = unknown,
  TInsert = unknown,
  TUpdate = unknown,
  TListInput extends ListInput = ListInput,
  TGetInput extends GetInput = GetInput,
  TExportInput extends ExportInput = ExportInput,
  TListSelect = never,
> {
  /**
   * 列表查询包装器
   */
  list?: (
    params: ListMiddlewareParams<TContext, TSelect, TListInput, NoInfer<TListSelect>>,
  ) => Promise<ListPageResult<TSelect, TListInput, NoInfer<TListSelect>>>;

  /** Batch counts use list authorization, but do not run row enrichment. */
  counts?: (params: {
    ctx: TContext;
    input: CountsInput;
    next: (input?: CountsInput) => Promise<CountsResult>;
  }) => Promise<CountsResult>;

  /**
   * 单条查询包装器
   */
  get?: (
    params: GetMiddlewareParams<TContext, TSelect, TGetInput>,
  ) => Promise<TSelect | null>;

  /**
   * 创建包装器
   */
  create?: (
    params: CreateMiddlewareParams<TContext, TSelect, TInsert>,
  ) => Promise<TSelect>;

  /**
   * 更新包装器
   * existing: 更新前的记录
   */
  update?: (
    params: UpdateMiddlewareParams<TContext, TSelect, TUpdate>,
  ) => Promise<TSelect>;

  /**
   * 删除包装器
   * existing: 删除前的记录
   */
  delete?: (params: DeleteMiddlewareParams<TContext, TSelect>) => Promise<TSelect>;

  /**
   * 批量删除包装器
   */
  deleteMany?: (
    params: DeleteManyMiddlewareParams<TContext>,
  ) => Promise<{ deleted: number }>;

  /**
   * 批量更新包装器
   */
  updateMany?: (
    params: UpdateManyMiddlewareParams<TContext, TUpdate>,
  ) => Promise<{ updated: number }>;

  /**
   * Upsert 包装器
   * isNew: 是否为新建（冲突检测后）
   */
  upsert?: (
    params: UpsertMiddlewareParams<TContext, TSelect, TInsert>,
  ) => Promise<{ data: TSelect; isNew: boolean }>;

  /**
   * 导出包装器
   * 可用于审计日志、限流、异步队列调度
   */
  export?: (
    params: ExportMiddlewareParams<TContext, TSelect, TExportInput>,
  ) => Promise<ExportResult<TSelect>>;

  /**
   * 导入包装器
   * 可用于审计日志、限流、异步队列调度
   */
  import?: (params: ImportMiddlewareParams<TContext>) => Promise<ImportResult>;

  /**
   * 批量创建包装器
   */
  createMany?: (
    params: CreateManyMiddlewareParams<TContext, TSelect, TInsert>,
  ) => Promise<{ created: TSelect[]; count: number }>;
}

// ============================================================
// Procedure 配置类型（统一 API）
// ============================================================

/**
 * Procedure 映射对象
 * 按操作指定不同的 procedure，支持 default 回退
 */
export interface ProcedureMap {
  meta?: AnyProcedure;
  list?: AnyProcedure;
  get?: AnyProcedure;
  create?: AnyProcedure;
  update?: AnyProcedure;
  delete?: AnyProcedure;
  deleteMany?: AnyProcedure;
  updateMany?: AnyProcedure;
  upsert?: AnyProcedure;
  export?: AnyProcedure;
  import?: AnyProcedure;
  createMany?: AnyProcedure;
  /** 未指定操作时的默认 procedure */
  default?: AnyProcedure;
}

/**
 * Procedure 工厂函数
 * 根据操作类型动态返回 procedure
 */
export type ProcedureFactory = (operation: CrudOperation) => AnyProcedure;

/**
 * 统一的 Procedure 配置
 * 支持三种形式：
 * 1. 单一 procedure - 所有操作共用
 * 2. 对象映射 - 按操作指定
 * 3. 工厂函数 - 动态生成
 *
 * @example
 * // 形式 1：单一 procedure
 * procedure: protectedProcedure
 *
 * // 形式 2：对象映射（推荐常用场景）
 * procedure: {
 *   list: publicProcedure,
 *   get: publicProcedure,
 *   create: editorProcedure,
 *   delete: adminProcedure,
 *   default: protectedProcedure,
 * }
 *
 * // 形式 3：工厂函数（适合复杂逻辑）
 * procedure: (op) => {
 *   if (['list', 'get'].includes(op)) return publicProcedure;
 *   return protectedProcedure.meta({ permission: { action: op, subject: 'Task' } });
 * }
 */
export type ProcedureConfig = AnyProcedure | ProcedureMap | ProcedureFactory;

// ============================================================
// 统一配置类型（v2.0）
// ============================================================

type CrudQueryOptions<TTable extends PgTable> = {
  where?: SQL;
  orderBy?: SQL[];
  select?: Partial<TTable['_']['columns']>;
};

/**
 * CRUD Router 配置
 *
 * v2.0 统一 API 设计：
 * - 所有配置项可自由组合，无互斥模式
 * - procedure 支持多种形式（单一/映射/工厂）
 * - guard/scope/authorize 可与任意 procedure 形式组合
 *
 * @example
 * // 简单场景：公开读，保护写
 * createCrudRouter({
 *   table: posts,
 *   insertSchema,
 *   updateSchema,
 *   procedure: {
 *     list: publicProcedure,
 *     get: publicProcedure,
 *     default: protectedProcedure,
 *   },
 * })
 *
 * // 复杂场景：自定义 procedure + 行级安全
 * createCrudRouter({
 *   table: posts,
 *   insertSchema,
 *   updateSchema,
 *   procedure: adminProcedure,
 *   scope: (ctx, table) => eq(table.tenantId, ctx.user.tenantId),
 *   authorize: (ctx, resource) => resource.ownerId === ctx.user.id,
 * })
 */
export interface CrudRouterConfig<
  TTable extends PgTable = PgTable,
  TContext = unknown,
  TSelect = unknown,
  TInsert = unknown,
  TUpdate = unknown,
  TListInput extends ListInput = ListInput,
  TGetInput extends GetInput = GetInput,
  TExportInput extends ExportInput = ExportInput,
  TListSelect = never,
> {
  // ========== 必填配置 ==========

  /** Drizzle 表定义 */
  table: TTable;

  // ========== 可选扩展配置 ==========

  /**
   * Globally unique extension target id for this CRUD.
   *
   * Optional. Only consumers that enable entity extension fields need this.
   * CRUDs without an explicit id keep the normal AutoCrud behavior and ignore
   * field extensions.
   *
   * Example: "com.example.shop.stores".
   */
  id?: string;

  /**
   * Optional dynamic field provider.
   *
   * - undefined: when `id` is present, `createCrudRouter` will use
   *   `ctx.crudExtensions` if the request context provides it.
   * - false: disable dynamic fields for this CRUD even if the context has a
   *   provider.
   * - provider/function: explicitly use this provider.
   */
  extensions?: CrudExtensionsConfig<TContext>;

  /** Opt in after supplying any list-specific filter transformations in middleware.counts. */
  counts?: boolean;

  // ========== Schema 配置 ==========

  /**
   * 主 Schema（用于 create/upsert 输入验证）
   * - 如果不传，自动从 table 派生并排除 omitFields
   * - updateSchema 默认为 schema.partial().refine(nonEmpty)
   *
   * @example
   * // 自动派生
   * createCrudRouter({ table: tasks })
   *
   * // 显式传入
   * createCrudRouter({ table: tasks, schema: taskSchema })
   */
  schema?: z.ZodType<TInsert>;

  /**
   * 更新输入 Schema（可选）
   * - 如果不传，自动从 schema.partial() 派生
   * - 传入时覆盖自动派生
   *
   * @example
   * createCrudRouter({
   *   table: tasks,
   *   schema: taskSchema,
   *   updateSchema: customUpdateSchema,  // 覆盖自动派生
   * })
   */
  updateSchema?: z.ZodType<TUpdate>;

  /** 查询返回 Schema */
  selectSchema?: z.ZodType<TSelect>;

  /** Row schema used only when query.select projects a list request.
   * Other requests use selectSchema. In middleware, check result.projected before
   * reading fields that may be absent from the projected row shape.
   */
  listSelectSchema?: z.ZodType<TListSelect>;

  /**
   * 列表查询输入 Schema（可选）
   * - 默认使用内置基础列表输入：page、perPage、sort、filters、joinOperator
   * - 业务侧可以基于 baseListInputSchema.extend(...) 增加自定义参数
   * - 声明 total: z.boolean().optional() 后，list({ total: false }) 会跳过计数
   * - 自定义字段会保留给 middleware.list 使用
   *
   * @example
   * listInputSchema: baseListInputSchema.extend({
   *   include: z.object({ skus: z.boolean().optional() }).optional(),
   * })
   */
  listInputSchema?: z.ZodType<
    TListInput & { total?: DeclaredListTotal<NoInfer<TListInput>> }
  >;

  /**
   * 单条查询输入 Schema（可选）
   * - 默认兼容 get(id) 和 get({ id })
   * - 业务侧可以基于 baseGetInputSchema.extend(...) 增加 include 等控制参数
   * - 配置后仍保留 get(id) 字符串调用兼容性
   * - 默认查询逻辑只读取 id，额外字段会保留给 middleware.get 使用
   */
  getInputSchema?: z.ZodType<Extract<TGetInput, { id: string }>>;

  /**
   * 导出查询输入 Schema（可选）
   * - 默认使用内置基础导出输入：sort、filters、joinOperator、limit
   * - 业务侧可以基于 baseExportInputSchema.extend(...) 增加自定义参数
   * - 默认查询逻辑只读取基础字段，额外字段会保留给 middleware.export 使用
   */
  exportInputSchema?: z.ZodType<TExportInput>;

  /** Additional request conditions, ANDed before count/pagination/export limits.
   * orderBy, when provided, replaces the normal ordering. Scope and guards still apply.
   * For list only, select reads a nonempty subset of the table's columns under their
   * original field names. It requires listSelectSchema and skips extension enrichment.
   */
  query?: (params: {
    ctx: TContext;
    input: TListInput | TExportInput;
    operation: 'list' | 'export';
  }) => CrudQueryOptions<TTable> | Promise<CrudQueryOptions<TTable>>;

  /**
   * Procedure 配置（统一字段）
   *
   * 支持三种形式：
   * 1. 单一 procedure - 所有操作共用
   * 2. 对象映射 - 按操作指定（推荐）
   * 3. 工厂函数 - 动态生成
   *
   * 默认: publicProcedure
   */
  procedure?: ProcedureConfig;

  // ========== 权限控制（可与 procedure 组合） ==========

  /**
   * 操作级守卫（RBAC）
   * 在 scope 之前执行，快速拒绝无权限请求
   *
   * @example
   * guard: (ctx, op) => op === 'delete' ? ctx.user.role === 'admin' : true
   */
  guard?: (ctx: TContext, operation: CrudOperation) => boolean | Promise<boolean>;

  /**
   * 行级过滤（RLS）
   * 返回 SQL 条件，自动注入到 WHERE 子句
   *
   * @example
   * scope: (ctx, table) => eq(table.tenantId, ctx.user.tenantId)
   */
  scope?: (ctx: TContext, table: PgTable, operation: CrudOperation) => SQL | undefined;

  /**
   * 强制注入字段（写入时）
   * 返回的字段会强制覆盖用户输入（防止伪造）。
   * 单条 upsert 保留显式 idField 作为查询、授权和 INSERT 的冲突键。
   * 未提供时 create 注入仍可生成主键。单条 upsert 和导入的冲突更新都不会修改主键。
   *
   * @example
   * inject: (ctx) => ({ tenantId: ctx.user.tenantId, createdBy: ctx.user.id })
   */
  inject?: (ctx: TContext, operation: WriteOperation) => Record<string, unknown>;

  /**
   * 资源级检查（ABAC）
   * 在 get/update/delete 时，预取资源后调用
   *
   * @example
   * authorize: (ctx, resource, op) => resource.ownerId === ctx.user.id
   */
  authorize?: (
    ctx: TContext,
    resource: TSelect,
    operation: CrudOperation,
  ) => boolean | Promise<boolean>;

  // ========== 其他配置 ==========

  /**
   * 要从 schema 排除的字段（自动派生时使用）
   * @default ["id", "createdAt", "updatedAt", "createdBy", "createdByType", "updatedBy", "updatedByType"]
   */
  omitFields?: TableColumnKeys<TTable>[];

  /** ID 字段名，默认 "id" */
  idField?: string;

  /**
   * 全局搜索列白名单。
   *
   * 不配置时不启用全局搜索；传数组时启用并只搜索指定字段；传 false 显式禁用。
   *
   * @example
   * search: ['title', { id: 'name', jsonField: ['zh-CN', 'en-US'] }]
   */
  search?: CrudColumnCapability<TTable>;

  /** 搜索文本模式；默认整串匹配，terms 显式启用逗号、中文逗号和顿号分隔的任一匹配。 */
  searchMode?: 'text' | 'terms';

  /**
   * 可过滤列白名单。
   *
   * 不配置时保持兼容行为：所有真实表字段可过滤；传数组时只允许指定字段；
   * 传 false 显式禁用过滤。
   */
  filters?: CrudColumnCapability<TTable>;

  /**
   * 可排序列白名单。
   *
   * 不配置时保持兼容行为：所有真实表字段可排序；传数组时只允许指定字段；
   * 传 false 显式禁用排序。
   */
  sort?: CrudColumnCapability<TTable>;

  /**
   * 可过滤的列白名单。
   *
   * @deprecated Use `filters` instead.
   *
   * 普通字段使用字符串；jsonb/i18n 字段可用对象配置 jsonField，
   * 由服务端显式生成 text expression，前端仍然传 id。
   *
   * @example
   * filterableColumns: [
   *   'status',
   *   { id: 'name', jsonField: ['zh-CN', 'en-US', 'en', 'zh'] },
   * ]
   */
  filterableColumns?: CrudColumnRef<TTable>[];
  /**
   * 全局搜索列白名单。
   *
   * @deprecated Use `search` instead.
   *
   * 当列表/导出输入包含 `search` 时，默认查询会对这些列做文本化 ILIKE
   * 搜索，并与其他筛选条件按 AND 组合。扩展字段搜索仍由
   * `CrudExtensionsProvider.searchEntityIds` 处理。
   *
   * @example
   * searchColumns: ['title', { id: 'name', jsonField: ['zh-CN', 'en-US'] }]
   */
  searchColumns?: CrudColumnRef<TTable>[];
  /**
   * 可排序的列白名单。
   *
   * @deprecated Use `sort` instead.
   *
   * 与 filterableColumns 相同，普通字段使用字符串，jsonb/i18n 字段可配置 jsonField。
   */
  sortableColumns?: CrudColumnRef<TTable>[];
  /** 批量操作的最大数量限制，默认 100 */
  maxBatchSize?: number;

  /**
   * 导出数量上限，默认 5000
   * 超过此数量时 export 路由返回 hasMore=true
   * 消费端可通过 middleware.export 接入异步队列处理大量数据
   */
  maxExportSize?: number;

  /**
   * 软删除配置
   * 开启后：
   * - delete 操作 → UPDATE ... SET {column} = {value}
   * - deleteMany 操作 → UPDATE ... SET {column} = {value} WHERE id IN (...)
   * - list/get 操作 → 自动添加 WHERE {column} IS NULL
   *
   * @example
   * // 使用默认列名 'deletedAt'
   * softDelete: true
   *
   * // 指定列名
   * softDelete: 'deletedAt'
   *
   * // 完整配置（用于布尔字段）
   * softDelete: { column: 'isDeleted', value: () => true }
   */
  softDelete?: SoftDeleteOption;

  /**
   * 操作中间件
   * 类似 tRPC middleware 的 next 模式，完全控制操作流程
   *
   * @example
   * // 完整控制
   * middleware: {
   *   create: async ({ ctx, input, next }) => {
   *     const data = { ...input, slug: slugify(input.title) };
   *     const result = await next(data);
   *     await sendNotification(result);
   *     return result;
   *   },
   * }
   *
   * @example
   * // 使用工具函数简化
   * import { afterMiddleware, beforeMiddleware } from "@wordrhyme/auto-crud-server";
   *
   * middleware: {
   *   create: afterMiddleware(async (ctx, result) => {
   *     await sendEmail(result);
   *   }),
   *   update: beforeMiddleware(async (ctx, data) => {
   *     return { ...data, updatedAt: new Date() };
   *   }),
   * }
   */
  middleware?: CrudMiddleware<
    TContext,
    TSelect,
    TInsert,
    TUpdate,
    TListInput,
    TGetInput,
    TExportInput,
    NoInfer<TListSelect>
  >;
}

// ============================================================
// Procedures 返回类型（用于 createCrudRouter 返回类型）
// ============================================================

export interface CrudProcedures {
  counts?: AnyProcedure;
  meta: AnyProcedure;
  list: AnyProcedure;
  get: AnyProcedure;
  create: AnyProcedure;
  update: AnyProcedure;
  delete: AnyProcedure;
  deleteMany: AnyProcedure;
  updateMany: AnyProcedure;
  upsert: AnyProcedure;
  export: AnyProcedure;
  import: AnyProcedure;
  createMany: AnyProcedure;
}
