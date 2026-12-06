import { useReducer, useCallback, useMemo, useRef, useEffect, useState } from 'react';
import { z } from 'zod';
import { toast as sonnerToast } from 'sonner';
import { hashKey, keepPreviousData, replaceEqualDeep } from '@tanstack/react-query';
import {
  parseAsInteger,
  parseAsString,
  parseAsStringEnum,
  useQueryState,
} from '@/hooks/use-url-state';
import { filterSignature, useReadableFilters } from '@/hooks/use-readable-filters';
import { useSorting, type TableSortState } from '@/hooks/use-sorting';
import { createRowSelectionScope, type RowSelectionScope } from '@/lib/data-table';
import { coerceRowValues } from '@/lib/import';
import { createTableSchema } from '@/lib/schema-bridge/zod-to-columns';
import { getDefaultSortingForSchema, type AutoCrudSorting } from '@/lib/default-sorting';
import { mergeFields } from '@/lib/field-config';
import type { Fields } from '@/components/auto-crud/auto-crud-table';
import type { ViewCountSource } from '@/components/auto-crud/saved-views';
import type { BatchSearchFilter, BatchSearchState } from '@/lib/batch-search';
import type { QueryKeys, TableFilterState } from '@/types/data-table';
import {
  BATCH_SEARCH_FILTER_ID,
  BATCH_SEARCH_LOCAL_IDS,
  isBatchSearchFilter,
} from '@/lib/batch-search';

/**
 * Toast 适配器接口
 * 用户可以注入自己的 toast 实现
 */
export interface ToastAdapter {
  success: (message: string) => void;
  error: (message: string) => void;
  info?: (message: string) => void;
  warning?: (message: string) => void;
}

/** 默认 toast 适配器（使用 sonner） */
const defaultToastAdapter: ToastAdapter = {
  success: sonnerToast.success,
  error: sonnerToast.error,
  info: sonnerToast.info,
  warning: sonnerToast.warning,
};

const EMPTY_ROWS: never[] = [];

/** 空 toast 适配器（禁用通知） */
export const noopToastAdapter: ToastAdapter = {
  success: () => {},
  error: () => {},
  info: () => {},
  warning: () => {},
};

type JsonSchemaProperty = {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  properties?: Record<string, JsonSchemaProperty>;
  items?: JsonSchemaProperty;
};

type JsonSchemaObject = {
  type?: string;
  properties?: Record<string, JsonSchemaProperty>;
  required?: string[];
};

type AutoCrudMetadata = {
  schema?: unknown;
  fields?: Fields;
  errors?: string[];
  capabilities?: AutoCrudQueryCapabilities;
};

export interface AutoCrudQueryCapabilities {
  search?: { enabled: boolean; fields: string[] };
  filters?: { enabled: boolean; fields: string[] | null };
  sort?: { enabled: boolean; fields: string[] | null };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isJsonSchemaObject(value: unknown): value is JsonSchemaObject {
  return isRecord(value) && isRecord(value.properties);
}

function readJsonSchemaType(property: JsonSchemaProperty): string | undefined {
  return Array.isArray(property.type)
    ? property.type.find((item) => item !== 'null')
    : property.type;
}

function jsonPropertyToZod(
  property: JsonSchemaProperty,
  required: boolean,
): z.ZodTypeAny {
  const enumValues = property.enum?.filter(
    (value): value is string => typeof value === 'string',
  );
  let schema: z.ZodTypeAny;

  if (enumValues && enumValues.length > 0) {
    schema = z.enum(enumValues as [string, ...string[]]);
  } else {
    const type = readJsonSchemaType(property);
    switch (type) {
      case 'number':
      case 'integer':
        schema = z.number();
        break;
      case 'boolean':
        schema = z.boolean();
        break;
      case 'array':
        schema = z.array(z.unknown());
        break;
      case 'object':
        schema = z.record(z.string(), z.unknown());
        break;
      case 'string':
        schema =
          property.format === 'date' || property.format === 'date-time'
            ? z.coerce.date()
            : z.string();
        break;
      default:
        schema = z.unknown();
    }
  }

  return required ? schema : schema.optional();
}

function mergeMetadataSchema<TSchema extends z.ZodObject<z.ZodRawShape>>(
  baseSchema: TSchema,
  metadataSchema: unknown,
): z.ZodObject<z.ZodRawShape> {
  if (!isJsonSchemaObject(metadataSchema)) return baseSchema;

  const required = new Set(
    Array.isArray(metadataSchema.required)
      ? metadataSchema.required.filter(
          (field): field is string => typeof field === 'string',
        )
      : [],
  );
  const extensionShape: Record<string, z.ZodTypeAny> = {};

  for (const [field, property] of Object.entries(metadataSchema.properties ?? {})) {
    if (field in baseSchema.shape) continue;
    extensionShape[field] = jsonPropertyToZod(property, required.has(field));
  }

  return Object.keys(extensionShape).length > 0
    ? baseSchema.extend(extensionShape)
    : baseSchema;
}

function readMetadataFields(fields: unknown): Fields | undefined {
  return isRecord(fields) ? (fields as Fields) : undefined;
}

/**
 * Modal 状态类型
 */
export type ModalVariant = 'dialog' | 'sheet';

interface ModalState<T> {
  createOpen: boolean;
  editOpen: boolean;
  deleteOpen: boolean;
  viewOpen: boolean;
  selected: T | null;
  /** 复制源数据（用于复制行功能） */
  copySource: T | null;
  variant: ModalVariant;
}

/**
 * Modal 状态 Actions
 */
type ModalAction<T> =
  | { type: 'OPEN_CREATE' }
  | { type: 'OPEN_CREATE_WITH_COPY'; payload: T }
  | { type: 'OPEN_EDIT'; payload: T }
  | { type: 'OPEN_DELETE'; payload: T }
  | { type: 'DELETE_SUCCEEDED'; payload: T }
  | { type: 'OPEN_VIEW'; payload: T }
  | { type: 'CLOSE_ALL' }
  | { type: 'SET_VARIANT'; payload: ModalVariant };

/**
 * Hook 返回值类型（用于判断是数据转换还是完全自定义）
 * - 返回对象 = 数据转换，继续执行默认 mutation
 * - 返回 true/false = 完全自定义，跳过默认 mutation
 */
type HookResult<T> = T | boolean;

/**
 * 统一的 hooks 配置
 */
export interface CrudHooks<TSchema extends z.ZodObject<z.ZodRawShape>, TListItem> {
  /**
   * 创建前钩子
   * - 返回对象: 作为转换后的数据，继续执行默认创建
   * - 返回 true: 表示已自定义处理成功，跳过默认创建
   * - 返回 false: 表示自定义处理失败，跳过默认创建
   */
  beforeCreate?: (
    values: z.infer<TSchema>,
  ) => HookResult<z.infer<TSchema>> | Promise<HookResult<z.infer<TSchema>>>;
  /**
   * 更新前钩子
   * - 返回对象: 作为转换后的数据，继续执行默认更新
   * - 返回 true/false: 完全自定义处理
   */
  beforeUpdate?: (
    values: z.infer<TSchema>,
    original: TListItem,
  ) => HookResult<z.infer<TSchema>> | Promise<HookResult<z.infer<TSchema>>>;
  /**
   * 删除前钩子
   * - 返回 true: 表示已自定义处理成功（如软删除）
   * - 返回 false: 表示自定义处理失败
   * - 返回 undefined/void: 继续执行默认删除
   */
  beforeDelete?: (item: TListItem) => boolean | void | Promise<boolean | void>;
  /** 操作成功回调 */
  onSuccess?: (op: 'create' | 'update' | 'delete', payload: unknown) => void;
  /** 操作失败回调 */
  onError?: (op: 'create' | 'update' | 'delete', error: Error) => void;
}

/**
 * Hook 配置选项
 */
export interface UseAutoCrudResourceOptions<
  TSchema extends z.ZodObject<z.ZodRawShape>,
  TListItem,
> {
  /** 主键字段名（默认: "id"） */
  idKey?: keyof TListItem & string;
  /** 默认弹窗模式 */
  defaultVariant?: ModalVariant;
  /** 统一钩子配置 */
  hooks?: CrudHooks<TSchema, TListItem>;
  /**
   * Toast 配置
   * - undefined: 使用内置 sonner（默认）
   * - false: 禁用所有通知
   * - ToastAdapter: 注入自定义 toast 实现
   */
  toast?: ToastAdapter | false;
  /**
   * 自定义导出数据获取函数（escape hatch）
   *
   * 通常不需要传此参数：
   * - 导出选中行：纯客户端，零配置
   * - 导出筛选结果：router 有 export procedure 时自动可用
   *
   * 仅当需要完全自定义导出逻辑时才使用（如队列导出、自定义接口等）
   * 传入后优先级高于 router.export
   */
  exportFetcher?: (
    params: any,
  ) => Promise<{ data: Record<string, unknown>[]; total: number; hasMore: boolean }>;
  /**
   * 默认排序。
   * - undefined: schema 有 createdAt 时默认 createdAt desc
   * - false: 不应用默认排序
   */
  defaultSort?: AutoCrudSorting | false;
}

/**
 * 导入结果类型（与服务端保持一致）
 */
/** Serializable validation details; excludes the submitted cell value. */
export interface ImportIssue {
  code: string;
  path: string[];
  message: string;
  params: Record<string, unknown>;
}

export interface ImportResult {
  success: number;
  updated: number;
  skipped: number;
  failed: Array<{ row: number; errors: string[]; issues?: Array<ImportIssue | null> }>;
}

/**
 * Hook 返回值类型
 */
export interface UseAutoCrudResourceReturn<
  TSchema extends z.ZodObject<z.ZodRawShape>,
  TListItem,
> {
  queryKeys?: Partial<QueryKeys>;
  /** Page-local criteria; shared by list and export without entering the URL. */
  batchSearch?: BatchSearchState;
  /** Shared by all filter controls, list queries, and exports. */
  filterState?: TableFilterState<z.output<TSchema>>;
  /** 主键字段名（默认: "id"） */
  idKey?: keyof TListItem & string;
  tableData: {
    data: TListItem[];
    /** @internal Scope of the effective list query and its confirmed deletions. */
    selectionScope?: RowSelectionScope<TListItem>;
    /** True while showing rows from the previous request. */
    isPlaceholderData?: boolean;
    /** @internal Used by AutoCrudTable to refresh saved-view counts. */
    countSource?: ViewCountSource;
    pageCount: number;
    /** Total rows matching the current search and filters. */
    total?: number;
    isLoading: boolean;
    /** 是否正在获取数据（用于显示微妙的加载指示器） */
    isFetching: boolean;
    error?: Error | null;
  };
  /** Optional schema override from host metadata. */
  schema?: z.ZodObject<z.ZodRawShape>;
  /** Whether the initial field metadata is still loading. */
  metadataPending?: boolean;
  /** Optional field config override from host metadata. */
  fields?: Fields;
  /** Query capabilities reported by auto-crud-server metadata. */
  capabilities?: AutoCrudQueryCapabilities;
  /** Default sorting used by this resource's list query. */
  defaultSort?: AutoCrudSorting;
  /** Sorting shared by the list request and its table controls. */
  sortState?: TableSortState;
  modal: ModalState<TListItem>;
  mutations: {
    isCreating: boolean;
    isUpdating: boolean;
    isDeleting: boolean;
    isImporting: boolean;
  };
  handlers: {
    openCreate: () => void;
    openEdit: (row: TListItem) => void;
    openDelete: (row: TListItem) => void;
    openView: (row: TListItem) => void;
    copyRow: (row: TListItem) => void;
    closeModals: () => void;
    submitCreate: (values: z.infer<TSchema>) => void;
    submitUpdate: (values: z.infer<TSchema>) => void;
    /** The table waits for a returned promise and ignores its resolved value. */
    confirmDelete: () => void;
    deleteMany: (rows: TListItem[]) => void;
    updateMany: (rows: TListItem[], data: Record<string, unknown>) => void;
    setVariant: (variant: ModalVariant) => void;
    /** 刷新当前列表数据 */
    refresh?: () => Promise<unknown>;
    /** 导入数据（router 有 import 路由时自动可用） */
    import: ((rows: Record<string, unknown>[]) => Promise<ImportResult>) | null;
    /** 导出筛选结果（router 有 export procedure 或传入 exportFetcher 时自动可用）。导出选中行由 AutoCrudTable 内部处理 */
    export: (() => Promise<Record<string, unknown>[]>) | null;
  };
}

/**
 * Modal 状态 Reducer
 */
function modalReducer<T>(state: ModalState<T>, action: ModalAction<T>): ModalState<T> {
  switch (action.type) {
    case 'OPEN_CREATE':
      return {
        ...state,
        createOpen: true,
        deleteOpen: false,
        selected: null,
        copySource: null,
      };
    case 'OPEN_CREATE_WITH_COPY':
      return {
        ...state,
        createOpen: true,
        deleteOpen: false,
        selected: null,
        copySource: action.payload,
      };
    case 'OPEN_EDIT':
      return { ...state, editOpen: true, deleteOpen: false, selected: action.payload };
    case 'OPEN_DELETE':
      return { ...state, deleteOpen: true, selected: action.payload };
    case 'DELETE_SUCCEEDED': {
      if (!state.deleteOpen || state.selected !== action.payload) return state;
      const otherModalOpen = state.createOpen || state.editOpen || state.viewOpen;
      return {
        ...state,
        deleteOpen: false,
        selected: otherModalOpen ? state.selected : null,
      };
    }
    case 'OPEN_VIEW':
      return { ...state, viewOpen: true, deleteOpen: false, selected: action.payload };
    case 'CLOSE_ALL':
      return {
        ...state,
        createOpen: false,
        editOpen: false,
        deleteOpen: false,
        viewOpen: false,
        selected: null,
        copySource: null,
      };
    case 'SET_VARIANT':
      return { ...state, variant: action.payload };
    default:
      return state;
  }
}

/**
 * tRPC Router 接口定义（宽松类型以兼容实际 tRPC router）
 * import 为可选 — 传入 router 时自动检测是否存在
 */
interface CrudRouter {
  list: {
    useQuery: (input?: any, opts?: any) => any;
  };
  create: {
    useMutation: (opts?: any) => any;
  };
  update: {
    useMutation: (opts?: any) => any;
  };
  delete: {
    useMutation: (opts?: any) => any;
  };
  deleteMany?: {
    useMutation: (opts?: any) => any;
  };
  updateMany?: {
    useMutation: (opts?: any) => any;
  };
  /** 导入路由（mutation，由 createCrudRouter 自动生成） */
  import?: {
    useMutation: (opts?: any) => any;
  };
  /** 导出路由（query，由 createCrudRouter 自动生成） */
  export?: {
    useQuery: (input?: any, opts?: any) => any;
  };
  /** 元数据路由（query，由 createCrudRouter 自动生成） */
  meta?: {
    useQuery: (input?: any, opts?: any) => any;
  };
}

/**
 * 自动生成的查询参数（由内部 URL 状态管理生成）
 */
export interface AutoQueryParams {
  page: number;
  perPage: number;
  sort: Array<{ id: string; desc: boolean }>;
  search?: string;
  filters: any[];
  joinOperator: 'and' | 'or';
}

/**
 * Hook 配置参数
 */
export interface UseAutoCrudResourceParams<
  TSchema extends z.ZodObject<z.ZodRawShape>,
  TListItem,
> {
  /** tRPC router (如 trpc.tasks) */
  router: CrudRouter;
  /** URL keys shared with the table, for multiple resources on one page. */
  queryKeys?: Partial<QueryKeys>;
  /** Zod schema */
  schema: TSchema;
  /** Field filter configuration shared with AutoCrudTable. */
  fields?: Fields;
  /**
   * 查询参数变换函数
   *
   * 默认零配置：hook 内部自动管理 URL 状态（分页、排序、筛选），
   * 传入此函数可注入额外参数或修改自动生成的参数。
   *
   * @example
   * ```tsx
   * // 注入租户 ID
   * query: (params) => ({ ...params, tenantId: currentTenant.id })
   *
   * // 覆盖默认分页
   * query: (params) => ({ ...params, perPage: 20 })
   * ```
   */
  query?: (params: AutoQueryParams) => Record<string, unknown>;
  /** tRPC operation context shared by list and automatic export requests. */
  queryContext?: Record<string, unknown>;
  /** 其他配置选项 */
  options?: UseAutoCrudResourceOptions<TSchema, TListItem>;
}

/**
 * Hook 主函数
 */
export function useAutoCrudResource<
  TSchema extends z.ZodObject<z.ZodRawShape>,
  TListItem = z.output<TSchema>,
>({
  router,
  queryKeys,
  schema,
  query: queryTransform,
  queryContext,
  fields,
  options = {},
}: UseAutoCrudResourceParams<TSchema, TListItem>): UseAutoCrudResourceReturn<
  TSchema,
  TListItem
> {
  const {
    idKey = 'id' as keyof TListItem & string,
    defaultVariant = 'dialog',
    hooks,
    toast: toastAdapter,
    exportFetcher,
    defaultSort: defaultSortOption,
  } = options;

  // 使用注入的 toast 或默认 sonner
  const toast = useMemo(
    () =>
      toastAdapter === false ? noopToastAdapter : (toastAdapter ?? defaultToastAdapter),
    [toastAdapter],
  );

  // Stabilize hooks reference to avoid handler rebuilds when hooks object changes
  const hooksRef = useRef(hooks);
  useEffect(() => {
    hooksRef.current = hooks;
  }, [hooks]);

  const metadataQuery = router.meta?.useQuery(undefined, {
    staleTime: 30_000,
  });
  const metadata = metadataQuery?.data as AutoCrudMetadata | undefined;
  const resolvedSchema = useMemo(
    () => mergeMetadataSchema(schema, metadata?.schema),
    [schema, metadata?.schema],
  );
  const capabilities = metadata?.capabilities;
  const sortFields = useMemo(() => {
    const sort = capabilities?.sort;
    if (sort?.enabled === false) return new Set<string>();
    return sort?.fields ? new Set(sort.fields) : undefined;
  }, [capabilities?.sort]);
  const defaultSorting = useMemo(() => {
    if (defaultSortOption === false) return [];
    const defaults = defaultSortOption ?? getDefaultSortingForSchema(resolvedSchema);
    return sortFields ? defaults.filter(({ id }) => sortFields.has(id)) : defaults;
  }, [defaultSortOption, resolvedSchema, sortFields]);
  const metadataFields = useMemo(
    () => readMetadataFields(metadata?.fields),
    [metadata?.fields],
  );

  // ========== URL 状态管理（内部自动 or 外部传入） ==========
  // 从 schema 推导 columns（用于 useReadableFilters）
  const columns = useMemo(
    () =>
      createTableSchema(resolvedSchema as any, {
        overrides: Object.fromEntries(
          Object.entries(mergeFields(metadataFields, fields) ?? {}).flatMap(
            ([key, field]) => {
              const filter = field.filter;
              return filter && typeof filter === 'object' && filter.variant
                ? [[key, { meta: { variant: filter.variant } }]]
                : [];
            },
          ),
        ),
      }).map((column) => ({
        id: column.id,
        accessorKey: 'accessorKey' in column ? String(column.accessorKey) : undefined,
        meta: column.meta,
      })),
    [resolvedSchema, fields, metadataFields],
  );

  // 内部 URL 状态：分页、排序、joinOperator
  const [page] = useQueryState(queryKeys?.page ?? 'page', parseAsInteger.withDefault(1));
  const [perPage] = useQueryState(
    queryKeys?.perPage ?? 'perPage',
    parseAsInteger.withDefault(10),
  );
  const sortState = useSorting(queryKeys?.sort ?? 'sort', defaultSorting, sortFields);
  const [sort] = sortState;
  const [joinOperator] = useQueryState(
    queryKeys?.joinOperator ?? 'joinOperator',
    parseAsStringEnum(['and', 'or']).withDefault('and'),
  );
  const [search] = useQueryState('search', parseAsString.withDefault(''), {
    shallow: false,
  });

  // 内部 URL 状态：筛选
  const [filters, setFilters] = useReadableFilters<z.output<TSchema>>(columns, {
    shallow: false,
    resetPageKey: queryKeys?.page ?? 'page',
    localFilterIds: BATCH_SEARCH_LOCAL_IDS,
  });
  const filterState = useMemo(
    () => ({ filters, onFiltersChange: setFilters }),
    [filters, setFilters],
  );
  const batchSearchFilter = filters.find(isBatchSearchFilter) ?? null;
  const onBatchSearchChange = useCallback(
    (filter: BatchSearchFilter | null) => {
      setFilters((previous) => {
        const next = previous.filter(
          (item) => item.filterId !== BATCH_SEARCH_FILTER_ID && item.id !== filter?.id,
        );
        if (filter)
          next.push({
            ...filter,
            id: filter.id as Extract<keyof z.output<TSchema>, string>,
          });
        return next;
      });
    },
    [setFilters],
  );
  const batchSearch = useMemo<BatchSearchState>(
    () => ({
      filter: batchSearchFilter,
      onFilterChange: onBatchSearchChange,
    }),
    [batchSearchFilter, onBatchSearchChange],
  );
  // useReadableFilters hydrates newly discovered fields in an effect. Wait for
  // that commit as well as metadata, so the first request includes URL filters.
  const metadataPending = Boolean(metadataQuery?.isPending);
  const [filtersReady, setFiltersReady] = useState(!metadataPending);
  useEffect(() => setFiltersReady(!metadataPending), [metadataPending]);
  const listReady = !metadataPending && filtersReady;

  // Keep navigation fixed when comparing result sets, including transforms that use offsets or cursors.
  const firstPageParams = useMemo<AutoQueryParams>(
    () => ({
      page: 1,
      perPage: 10,
      sort: defaultSorting,
      filters,
      joinOperator,
      ...(search.trim() ? { search: search.trim() } : {}),
    }),
    [defaultSorting, filters, joinOperator, search],
  );
  const firstPageInput = useMemo(
    () => (queryTransform ? queryTransform({ ...firstPageParams }) : firstPageParams),
    [queryTransform, firstPageParams],
  );
  const queryInput = useMemo(() => {
    if (
      page === firstPageParams.page &&
      perPage === firstPageParams.perPage &&
      sort === firstPageParams.sort
    )
      return firstPageInput;
    const autoParams = { ...firstPageParams, page, perPage, sort };
    return queryTransform ? queryTransform(autoParams) : autoParams;
  }, [page, perPage, sort, firstPageParams, firstPageInput, queryTransform]);
  const previousCriteria = useRef<unknown>(undefined);
  const selectionCriteria = useMemo(() => {
    const criteria =
      firstPageInput?.filters === filters
        ? { ...firstPageInput, filters: filterSignature(filters) }
        : firstPageInput;
    // Adapters can use inputs such as bigint with their own query-key serializer.
    return replaceEqualDeep(previousCriteria.current, criteria);
  }, [firstPageInput, filters]);
  useEffect(() => {
    previousCriteria.current = selectionCriteria;
  }, [selectionCriteria]);
  const selectionScope = useMemo(
    () => createRowSelectionScope<TListItem>(),
    [router.list, selectionCriteria],
  );

  // tRPC Query 和 Mutations
  // 使用 keepPreviousData 保持旧数据显示，避免分页时的闪烁
  const hasReadyListData = useRef(false);
  const listQuery = router.list.useQuery(queryInput, {
    ...(queryContext !== undefined ? { trpc: { context: queryContext } } : {}),
    enabled: listReady,
    placeholderData: hasReadyListData.current ? keepPreviousData : undefined,
    staleTime: 0,
  });
  // Incomplete query inputs may have cached data; only reuse data from ready inputs.
  useEffect(() => {
    if (listReady && listQuery.data !== undefined) {
      hasReadyListData.current = true;
    }
  }, [listReady, listQuery.data]);
  // A disabled query may still expose cached rows for the incomplete input.
  const listData = listReady ? listQuery.data : undefined;
  const tableRows = listData?.data ?? EMPTY_ROWS;
  // Only table navigation affects this comparison. The router owns the identity of transformed inputs.
  const navigationKey = useMemo(
    () => hashKey([page, perPage, sort, filters, joinOperator, search.trim()]),
    [page, perPage, sort, filters, joinOperator, search],
  );
  const [refreshVersion, requestCountsRefresh] = useReducer(
    (version: number) => version + 1,
    0,
  );
  const refreshResource = useCallback(() => {
    requestCountsRefresh();
    return listQuery.refetch();
  }, [listQuery]);

  const createMutation = router.create.useMutation();
  const updateMutation = router.update.useMutation();
  const deleteMutation = router.delete.useMutation();
  const deleteManyMutation = router.deleteMany?.useMutation();
  const updateManyMutation = router.updateMany?.useMutation();
  const importMutation = router.import?.useMutation();

  // Export query（enabled: false = 不自动执行，通过 refetch() 按需触发）
  const exportInput = useMemo(() => {
    if (!queryInput) return {};
    const { page: _p, perPage: _pp, ...rest } = queryInput;
    return rest;
  }, [queryInput]);
  const exportQuery = router.export?.useQuery(exportInput, {
    enabled: false,
    ...(queryContext !== undefined ? { trpc: { context: queryContext } } : {}),
  });

  // Modal 状态管理
  const [modal, dispatch] = useReducer(modalReducer<TListItem>, {
    createOpen: false,
    editOpen: false,
    deleteOpen: false,
    viewOpen: false,
    selected: null,
    copySource: null,
    variant: defaultVariant,
  });

  // Handlers: Modal 控制
  const openCreate = useCallback(() => dispatch({ type: 'OPEN_CREATE' }), []);
  const openEdit = useCallback(
    (row: TListItem) => dispatch({ type: 'OPEN_EDIT', payload: row }),
    [],
  );
  const openDelete = useCallback(
    (row: TListItem) => dispatch({ type: 'OPEN_DELETE', payload: row }),
    [],
  );
  const openView = useCallback(
    (row: TListItem) => dispatch({ type: 'OPEN_VIEW', payload: row }),
    [],
  );
  const closeModals = useCallback(() => dispatch({ type: 'CLOSE_ALL' }), []);
  const setVariant = useCallback(
    (variant: ModalVariant) => dispatch({ type: 'SET_VARIANT', payload: variant }),
    [],
  );

  // Handlers: Create
  const submitCreate = useCallback(
    async (values: z.infer<TSchema>) => {
      const currentHooks = hooksRef.current;
      try {
        // 调用 beforeCreate 钩子
        if (currentHooks?.beforeCreate) {
          const result = await currentHooks.beforeCreate(values);

          // 返回 boolean = 完全自定义处理
          if (typeof result === 'boolean') {
            if (result) {
              toast.success('创建成功');
              closeModals();
              refreshResource();
              currentHooks?.onSuccess?.('create', values);
            }
            return;
          }

          // 返回对象 = 数据转换，继续执行默认创建
          values = result;
        }

        createMutation.mutate(values, {
          onSuccess: (data: unknown) => {
            toast.success('创建成功');
            closeModals();
            refreshResource();
            currentHooks?.onSuccess?.('create', data);
          },
          onError: (error: unknown) => {
            const err = error as Error;
            toast.error(`创建失败: ${err.message}`);
            currentHooks?.onError?.('create', err);
          },
        });
      } catch (error) {
        const err = error as Error;
        toast.error(`创建失败: ${err.message}`);
        currentHooks?.onError?.('create', err);
      }
    },
    [createMutation, closeModals, refreshResource],
  );

  // Handlers: Update
  const submitUpdate = useCallback(
    async (values: z.infer<TSchema>) => {
      const currentHooks = hooksRef.current;
      if (!modal.selected) return;

      try {
        // 调用 beforeUpdate 钩子
        if (currentHooks?.beforeUpdate) {
          const result = await currentHooks.beforeUpdate(values, modal.selected);

          // 返回 boolean = 完全自定义处理
          if (typeof result === 'boolean') {
            if (result) {
              toast.success('更新成功');
              closeModals();
              refreshResource();
              currentHooks?.onSuccess?.('update', values);
            }
            return;
          }

          // 返回对象 = 数据转换，继续执行默认更新
          values = result;
        }

        const id = modal.selected[idKey];
        updateMutation.mutate(
          { id, data: values } as { id: string | number; data: z.infer<TSchema> },
          {
            onSuccess: (data: unknown) => {
              toast.success('更新成功');
              closeModals();
              refreshResource();
              currentHooks?.onSuccess?.('update', data);
            },
            onError: (error: unknown) => {
              const err = error as Error;
              toast.error(`更新失败: ${err.message}`);
              currentHooks?.onError?.('update', err);
            },
          },
        );
      } catch (error) {
        const err = error as Error;
        toast.error(`更新失败: ${err.message}`);
        currentHooks?.onError?.('update', err);
      }
    },
    [modal.selected, idKey, updateMutation, closeModals, refreshResource],
  );

  // Handlers: Delete
  const confirmDelete = useCallback(async () => {
    const currentHooks = hooksRef.current;
    if (!modal.selected) return;

    let data: unknown = modal.selected;
    try {
      const handled = currentHooks?.beforeDelete
        ? await currentHooks.beforeDelete(modal.selected)
        : undefined;
      if (handled === false) return;
      if (handled !== true) {
        const id = modal.selected[idKey];
        data =
          typeof deleteMutation.mutateAsync === 'function'
            ? await deleteMutation.mutateAsync(id)
            : await new Promise<unknown>((resolve, reject) => {
                deleteMutation.mutate(id, { onSuccess: resolve, onError: reject });
              });
      }
    } catch (error) {
      const err = error as Error;
      toast.error(`删除失败: ${err.message}`);
      currentHooks?.onError?.('delete', err);
      return;
    }
    toast.success('删除成功');
    selectionScope.notifyDeleted(modal.selected);
    dispatch({ type: 'DELETE_SUCCEEDED', payload: modal.selected });
    refreshResource();
    currentHooks?.onSuccess?.('delete', data);
  }, [modal.selected, idKey, deleteMutation, refreshResource, toast, selectionScope]);

  // Handlers: Delete Many
  const deleteMany = useCallback(
    (rows: TListItem[]) => {
      const currentHooks = hooksRef.current;
      if (!deleteManyMutation) {
        toast.error('批量删除功能未启用');
        return;
      }
      const ids = rows.map((row) => row[idKey] as string);
      deleteManyMutation.mutate(ids, {
        onSuccess: (data: unknown) => {
          toast.success(`成功删除 ${ids.length} 条记录`);
          refreshResource();
          currentHooks?.onSuccess?.('delete', data);
        },
        onError: (error: unknown) => {
          const err = error as Error;
          toast.error(`批量删除失败: ${err.message}`);
          currentHooks?.onError?.('delete', err);
        },
      });
    },
    [deleteManyMutation, idKey, refreshResource],
  );

  // Handlers: Update Many
  const updateMany = useCallback(
    (rows: TListItem[], data: Record<string, unknown>) => {
      const currentHooks = hooksRef.current;
      if (!updateManyMutation) {
        toast.error('批量更新功能未启用');
        return;
      }
      const ids = rows.map((row) => row[idKey] as string);
      updateManyMutation.mutate(
        { ids, data },
        {
          onSuccess: (result: unknown) => {
            toast.success(`成功更新 ${ids.length} 条记录`);
            refreshResource();
            currentHooks?.onSuccess?.('update', result);
          },
          onError: (error: unknown) => {
            const err = error as Error;
            toast.error(`批量更新失败: ${err.message}`);
            currentHooks?.onError?.('update', err);
          },
        },
      );
    },
    [updateManyMutation, idKey, refreshResource],
  );

  // Handlers: Copy Row (复制行并打开创建弹窗)
  const copyRow = useCallback((row: TListItem) => {
    dispatch({ type: 'OPEN_CREATE_WITH_COPY', payload: row });
  }, []);

  // Handlers: Import (如果 router 支持)
  const handleImport = useCallback(
    async (rows: Record<string, unknown>[]): Promise<ImportResult> => {
      if (!importMutation) {
        throw new Error('Import not supported: router has no import procedure');
      }
      // CSV 解析后所有值都是 string，根据 schema 做类型转换
      const coercedRows = coerceRowValues(rows, schema);
      const result = await importMutation.mutateAsync({
        rows: coercedRows,
        onConflict: 'upsert',
      });
      refreshResource();
      return result as ImportResult;
    },
    [importMutation, refreshResource, schema],
  );

  // Handlers: Export — 导出筛选结果
  // 优先级：exportFetcher（自定义） > router.export（自动检测）
  const handleExport = useCallback(async (): Promise<Record<string, unknown>[]> => {
    let result;
    // 优先使用自定义 exportFetcher
    if (exportFetcher) {
      const { page: _p, perPage: _pp, ...exportParams } = queryInput ?? {};
      result = await exportFetcher(exportParams);
    } else if (exportQuery) {
      const response = await exportQuery.refetch();
      if (response.error) throw response.error;
      result = response.data;
    } else {
      throw new Error('Export not supported');
    }

    if (!result || !Array.isArray(result.data)) {
      throw new Error('Export returned no data. Please retry.');
    }
    if (result.hasMore !== false || result.total > result.data.length) {
      throw new Error('Export results are incomplete. Narrow your filters and retry.');
    }
    return result.data as Record<string, unknown>[];
  }, [exportFetcher, exportQuery, queryInput]);

  const canExport = !!(exportFetcher || exportQuery);

  const refresh = useCallback(async (): Promise<unknown> => {
    if (!listReady) return;
    return refreshResource();
  }, [refreshResource, listReady]);

  // 返回值
  return {
    idKey,
    queryKeys,
    batchSearch,
    filterState,
    tableData: {
      data: tableRows as TListItem[],
      selectionScope,
      isPlaceholderData: Boolean(listQuery.isPlaceholderData),
      countSource: {
        navigationKey: listData && !listQuery.isPlaceholderData ? navigationKey : null,
        refreshVersion,
        isFetching: listQuery.isFetching,
      },
      pageCount: listData?.pageCount ?? 0,
      ...(typeof listData?.total === 'number' ? { total: listData.total } : {}),
      isLoading: !listReady || listQuery.isLoading,
      isFetching: !listReady || listQuery.isFetching,
      error: listQuery.error,
    },
    schema: resolvedSchema,
    metadataPending,
    fields: metadataFields,
    capabilities,
    defaultSort: defaultSorting,
    sortState,
    modal,
    mutations: {
      isCreating: createMutation.isPending,
      isUpdating: updateMutation.isPending,
      isDeleting: deleteMutation.isPending,
      isImporting: importMutation?.isPending ?? false,
    },
    handlers: {
      openCreate,
      openEdit,
      openDelete,
      openView,
      copyRow,
      closeModals,
      submitCreate,
      submitUpdate,
      confirmDelete,
      deleteMany,
      updateMany,
      setVariant,
      refresh,
      import: importMutation ? handleImport : null,
      export: canExport ? handleExport : null,
    },
  };
}
