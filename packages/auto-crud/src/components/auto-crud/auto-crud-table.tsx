'use client';

import type { TagAssignmentProps } from './tag-filter';
import { CrudResourceContext, useAutoCrudConfig } from './auto-crud-provider';
import { TagAssignment, TagCell } from './tag-filter';

import type { TablePaginationOptions } from '@/types/data-table';

import type { CellContext, ColumnMeta, Table } from '@tanstack/react-table';
import type { z } from 'zod';
import type {
  AutoCrudQueryCapabilities,
  UseAutoCrudResourceReturn,
} from '@/hooks/use-auto-crud-resource';
import type { ColumnOverrides } from '@/lib/schema-bridge/types';
import type { JsonSchemaFormScope } from '@wordrhyme/formily-shadcn';
import type { ModalVariant } from './form-modal';
import type { CrudPermissions } from '@/types/permissions';
import type { DataTableClassNames } from '@/types/data-table';
import { AutoTable, type AutoTableProps, type FilterMode } from './auto-table';
import type { ResolvedSavedViewsConfig } from './saved-views';
import type {
  BatchActionConfig,
  BatchActionItem,
  BatchBuiltinActionItem,
  BatchUpdateField,
} from './auto-table-action-bar';
import { CrudFormModal } from './crud-form-modal';
import type { AutoFormProps } from './auto-form';
import {
  ReadPrettyBooleanLocale,
  ReadPrettyRenderers,
  ReadPrettyValue,
} from './read-pretty-field';
import { Button } from '@wordrhyme/shadcn';
import { DropdownMenuItem } from '@wordrhyme/ui';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@wordrhyme/ui';
import {
  parseZodField,
  memoCell,
  renderCell,
  type ResolvedActionItem,
} from '@/lib/schema-bridge/zod-to-columns';
import { useRowActionDialog, type RowActionDialogProps } from '@/lib/row-action-dialog';
import { formatDate } from '@/lib/format';
import { humanize } from '@/lib/humanize';
import { Badge } from '@wordrhyme/shadcn';
import { ImportDialog } from './import-dialog';
import type { ExportMode } from './export-dialog';
import { Download, Loader2, RefreshCw, Upload } from 'lucide-react';
import { getSelectedTableRows, readRowId } from '@/lib/data-table';
import {
  exportAllToCSV,
  getExportColumnIds,
  getVisibleExportColumns,
} from '@/lib/export';
import { getDefaultSortingForSchema } from '@/lib/default-sorting';
import * as React from 'react';
import { toast } from 'sonner';
import { type LocaleProp, resolveLocale } from '@/i18n/locale';
import {
  dataSources,
  tablePagination,
  normalizeHasMore,
  normalizeDataSourceConfig,
  normalizeOptions,
  type AutoCrudDataSourceConfig,
  type AutoCrudDataSourceEntry,
} from '@/lib/registries';
import { crudActions } from '@/lib/crud-actions';
import { matchesPosition, type ActionPosition } from '@/position';
import { readCrudReferenceOption } from '@/lib/crud-reference-projection';
import { buildFormOverrides, mergeFieldPart, mergeFields } from '@/lib/field-config';
import { flexRender, getCoreRowModel, useReactTable } from '@tanstack/react-table';
import { createTableSchema } from '@/lib/schema-bridge/zod-to-columns';

/**
 * 筛选器独立配置
 * 可独立于 table.meta 配置筛选器行为
 */
export interface FilterConfig {
  /** 是否启用筛选（默认跟随 table.meta.variant 推断） */
  enabled?: boolean;
  /** Allow exact batch matching from the search input's double-click dialog. */
  batch?: boolean;
  /** 筛选器类型 */
  variant?:
    | 'text'
    | 'number'
    | 'range'
    | 'date'
    | 'dateRange'
    | 'boolean'
    | 'select'
    | 'tags'
    | 'multiSelect';
  /** select/multiSelect 的选项列表 */
  options?: FieldOption[];
  /** select/multiSelect 的动态选项源 */
  dataSource?: AutoCrudDataSourceConfig;
  /** range 的最小/最大值 */
  range?: [number, number];
  /** Latest selectable calendar day (YYYY-MM-DD), or today in the Host time zone. */
  maxDate?: string;
  /** number 的单位 */
  unit?: string;
  /** 过滤器占位符 */
  placeholder?: string;
  /** 排序权重，数值越小越靠前 */
  index?: number;
  /** 是否在筛选栏中隐藏（隐藏筛选但不影响表格列显示） */
  hidden?: boolean;
  /** 控制在哪些筛选模式下显示（未设置则在所有模式显示） */
  modes?: Array<'simple' | 'advanced' | 'command'>;
}

export interface FieldOption {
  /** Optional semantic color and dot for status badges. */
  badgeTone?: 'neutral' | 'success' | 'warning' | 'info';
  label: string;
  value: string;
  searchText?: string | string[];
  count?: number;
  icon?: React.FC<React.SVGProps<SVGSVGElement>>;
  disabled?: boolean;
}

export type FieldTableDisplay = 'auto' | 'text' | 'badge' | 'date' | 'datetime';

/**
 * 统一字段配置
 * 支持共用配置 + 表格/表单特定配置
 */
export interface Field {
  /** 字段标签（表格和表单共用） */
  label?: string;
  /** Enable tag display, filtering and assignment actions using the table id and resource idKey. */
  tags?: boolean;
  /** Format default table/detail text and CSV values; undefined keeps the default. */
  format?: (
    value: unknown,
    context: { row: Record<string, unknown>; target: 'display' | 'export' },
  ) => string | undefined;
  /** 字段级静态选项（表单、筛选、展示共用） */
  enum?: FieldOption[];
  /** 字段级动态选项源（表单、筛选、展示共用） */
  dataSource?: AutoCrudDataSourceConfig;
  /** 是否隐藏（表格和表单都隐藏） */
  hidden?: boolean;
  /** 是否参与 AutoCrud 全局搜索 */
  search?: boolean;
  /**
   * 筛选器独立配置
   * - FilterConfig: 详细配置
   * - false: 禁用筛选（简写，等价于 { enabled: false }）
   * 独立于 table.meta 控制筛选器行为，不影响表格列显示/隐藏
   */
  filter?: FilterConfig | false;
  /**
   * 表格特定配置
   * - object: 详细配置
   * - false: 隐藏表格列（简写，等价于 { hidden: true }）
   */
  table?:
    | {
        /** 是否在表格中隐藏 */
        hidden?: boolean;
        /** 表格列标签 */
        label?: string;
        /** 排序权重，数值越小越靠前 */
        index?: number;
        /** 仅用于表格展示的静态值标签；与 dataSource 同时配置时覆盖同值的动态标签 */
        options?: FieldOption[];
        /** 仅用于表格展示的动态值标签源 */
        dataSource?: AutoCrudDataSourceConfig;
        /** 声明式展示模式；覆盖普通 cell，保留调用方已解析的 table.component 单元格 */
        display?: FieldTableDisplay;
        /** 该列的类名；th 应用于表头，td 应用于正文单元格 */
        classNames?: ColumnMeta<unknown, unknown>['classNames'];
        /** 列元数据 */
        meta?: Record<string, unknown>;
        /** 其他列配置 */
        [key: string]: unknown;
      }
    | false;
  /**
   * 表单特定配置
   * - object: 详细配置（Formily Schema）
   * - false: 隐藏表单字段（简写，等价于 { "x-hidden": true }）
   */
  form?:
    | {
        /** 是否在表单中隐藏 */
        'x-hidden'?: boolean;
        /** 组件类型 */
        'x-component'?: string;
        /** 组件属性 */
        'x-component-props'?: Record<string, unknown>;
        /** 其他表单配置 */
        [key: string]: unknown;
      }
    | false;
}

export type Fields = Record<string, Field>;

const DEFAULT_FORM_MANAGED_FIELDS = [
  'id',
  'createdAt',
  'updatedAt',
  'createdBy',
  'createdByType',
  'updatedBy',
  'updatedByType',
] as const;

const DEFAULT_IMPORT_MANAGED_FIELDS = [
  'createdAt',
  'updatedAt',
  'createdBy',
  'createdByType',
  'updatedBy',
  'updatedByType',
] as const;

const DEFAULT_HIDDEN_AUDIT_FIELDS = [
  'createdBy',
  'createdByType',
  'updatedBy',
  'updatedByType',
] as const;

function isDefaultHiddenAuditField(key: string): boolean {
  return DEFAULT_HIDDEN_AUDIT_FIELDS.includes(
    key as (typeof DEFAULT_HIDDEN_AUDIT_FIELDS)[number],
  );
}

function isFieldTableExplicitlyVisible(config?: Field): boolean {
  return (
    config?.hidden === false ||
    (config?.table !== false &&
      typeof config?.table === 'object' &&
      config.table.hidden === false)
  );
}

function isTableOverrideExplicitlyVisible(config?: Record<string, any>): boolean {
  return config?.hidden === false;
}

/** 内置操作项（覆盖默认行为或调整位置） */
type ActionMeta = {
  id?: string;
  order?: number;
  hidden?: boolean;
};

export type AutoCrudRowOpenOptions<T> =
  | { type: 'view' | 'edit' | 'copy' | 'delete'; row: T }
  | { type: 'custom'; component: React.ReactElement<RowActionDialogProps> };

export interface AutoCrudRowActionContext<T> {
  /** Unified entry point. Unavailable built-in operations are ignored. */
  open: (options: AutoCrudRowOpenOptions<T>) => void;
  /** Menu primitive from the same runtime instance as the owning menu. */
  MenuItem: typeof DropdownMenuItem;
  crudId: string;
  idKey: string;
  row: T;
  rowId?: string;
  openView: (row: T) => void;
  openEdit?: (row: T) => void;
  copyRow?: (row: T) => void;
  openDelete?: (row: T) => void;
}

type ActionComponent<TContext> =
  | React.ReactNode
  | ((context: TContext) => React.ReactNode);

export type RowBuiltinActionType = 'view' | 'edit' | 'copy' | 'delete';

export type RowBuiltinActionItem<T> = ActionMeta & {
  type: RowBuiltinActionType;
  onClick?: (row: T) => void;
  label?: string;
  separator?: boolean;
};

export type RowCustomActionItem<T> = ActionMeta & {
  type: 'custom';
  label?: string;
  onClick?: (row: T) => void;
  component?: ActionComponent<AutoCrudRowActionContext<T>>;
  position?: ActionPosition;
  /** Place a registered custom action before the named builtin, when present. */
  before?: RowBuiltinActionType;
  separator?: boolean;
  variant?: 'default' | 'destructive';
};

/**
 * Row action item.
 *
 * - Custom-only config keeps builtin row actions and appends custom actions.
 * - Including any builtin type takes over builtin ordering.
 */
export type RowActionItem<T> = RowBuiltinActionItem<T> | RowCustomActionItem<T>;

export type RowActionConfig<T> =
  | RowActionItem<T>[]
  | ((defaults: RowBuiltinActionItem<T>[]) => RowActionItem<T>[]);

/** @deprecated Use RowActionItem instead. */
export type ActionItem<T> = RowActionItem<T>;

/** @deprecated Use RowActionConfig instead. */
export type ActionConfig<T> = RowActionConfig<T>;

export type AutoCrudActionsConfig<T> = {
  toolbar?: ToolbarActionConfig;
  row?: RowActionConfig<T>;
  batch?: BatchActionConfig<T>;
};

export type AutoCrudActionConfig<T> = RowActionConfig<T> | AutoCrudActionsConfig<T>;

/**
 * 顶部工具栏内置操作项
 */
export type ToolbarBuiltinActionType = 'refresh' | 'create' | 'import' | 'export';

export type ToolbarBuiltinActionItem = ActionMeta & {
  type: ToolbarBuiltinActionType;
  /** 替代默认的行为 */
  onClick?: () => void;
  /** 替代默认的标签文本 */
  label?: string;
  /** 替代整个按钮的渲染 */
  component?: ActionComponent<AutoCrudToolbarContext>;
};

/**
 * 顶部工具栏自定义操作项
 */
export type ToolbarCustomActionItem = ActionMeta & {
  type: 'custom';
  /** 渲染自定义内容 */
  component: ActionComponent<AutoCrudToolbarContext>;
  /** start/end 仅在无内置项时生效（默认 end）；也可指定锚点的 before/after。 */
  position?: ActionPosition;
};

export type ToolbarActionItem = ToolbarBuiltinActionItem | ToolbarCustomActionItem;

export type ToolbarActionConfig =
  | ToolbarActionItem[]
  | ((defaults: ToolbarBuiltinActionItem[]) => ToolbarActionItem[]);

export interface AutoCrudToolbarContext {
  crudId: string;
  idKey: string;
  rowIds: string[];
  selectedRowIds: string[];
  selectedCount: number;
  refresh?: () => Promise<unknown>;
  openImport?: () => void;
  exportData?: () => Promise<void>;
  openCreate?: () => void;
  isRefreshing: boolean;
  isExporting: boolean;
}

export type AutoCrudToolbarResolver = (
  targetId: string,
  ownerActions: readonly ToolbarActionItem[],
  context: AutoCrudToolbarContext,
) => ToolbarActionItem[];

let autoCrudToolbarResolver: AutoCrudToolbarResolver | null = null;

export function setToolbarResolver(resolver: AutoCrudToolbarResolver | null): void {
  autoCrudToolbarResolver = resolver;
}

function getDefaultToolbarActions(): ToolbarBuiltinActionItem[] {
  return [
    { type: 'refresh' },
    { type: 'import' },
    { type: 'export' },
    { type: 'create' },
  ];
}

function getDefaultRowActions<T>(): RowBuiltinActionItem<T>[] {
  return [{ type: 'view' }, { type: 'edit' }, { type: 'copy' }, { type: 'delete' }];
}

function getDefaultBatchActions<T>(): BatchBuiltinActionItem<T>[] {
  return [{ type: 'batchUpdate' }, { type: 'delete' }];
}

function isCustomAction(action: { type: string }): boolean {
  return action.type === 'custom';
}

function resolveOwnerActions<
  TAction extends { type: string; position?: ActionPosition },
  TDefault extends TAction,
>(
  config: readonly TAction[] | ((defaults: TDefault[]) => readonly TAction[]) | undefined,
  defaults: readonly TDefault[],
): TAction[] {
  const resolved = typeof config === 'function' ? config([...defaults]) : config;
  const items = resolved !== undefined && resolved.length > 0 ? [...resolved] : [];

  if (items.length === 0) {
    return [...defaults];
  }

  const hasBuiltin = items.some((item) => !isCustomAction(item));
  if (hasBuiltin) {
    return items;
  }

  const startItems = items.filter(
    (item) => isCustomAction(item) && matchesPosition(item.position, 'start'),
  );
  const endItems = items.filter(
    (item) => isCustomAction(item) && !matchesPosition(item.position, 'start'),
  );

  return [...startItems, ...defaults, ...endItems];
}

function resolveOwnerToolbarActions(
  toolbar: ToolbarActionConfig | undefined,
): ToolbarActionItem[] {
  return resolveOwnerActions<ToolbarActionItem, ToolbarBuiltinActionItem>(
    toolbar,
    getDefaultToolbarActions(),
  );
}

function resolveOwnerRowActions<T>(
  actions: RowActionConfig<T> | undefined,
): RowActionItem<T>[] {
  return resolveOwnerActions<RowActionItem<T>, RowBuiltinActionItem<T>>(
    actions,
    getDefaultRowActions<T>(),
  );
}

function resolveOwnerBatchActions<T>(
  actions: BatchActionConfig<T> | undefined,
): BatchActionItem<T>[] {
  return resolveOwnerActions<BatchActionItem<T>, BatchBuiltinActionItem<T>>(
    actions,
    getDefaultBatchActions<T>(),
  );
}

function isUnifiedActionsConfig<T>(
  actions: AutoCrudActionConfig<T> | undefined,
): actions is AutoCrudActionsConfig<T> {
  return typeof actions === 'object' && actions !== null && !Array.isArray(actions);
}

function readRowIds<T>(rows: readonly T[], idKey: string): string[] {
  return rows.flatMap((row) => {
    const value = readRowId(row, idKey);
    return value === undefined ? [] : [value];
  });
}

function areStringArraysEqual(
  left: readonly string[],
  right: readonly string[],
): boolean {
  return (
    left.length === right.length && left.every((value, index) => value === right[index])
  );
}

function haveSameRowSelection<T>(
  left: readonly T[],
  right: readonly T[],
  idKey: string,
): boolean {
  if (left.length !== right.length) return false;

  const leftIds = readRowIds(left, idKey);
  const rightIds = readRowIds(right, idKey);
  if (leftIds.length === left.length && rightIds.length === right.length) {
    return areStringArraysEqual(leftIds, rightIds);
  }

  return left.every((row, index) => row === right[index]);
}

function readToolbarAction(
  actions: readonly ToolbarActionItem[],
  type: ToolbarBuiltinActionType,
): ToolbarBuiltinActionItem | undefined {
  return actions.find(
    (action): action is ToolbarBuiltinActionItem => action.type === type,
  );
}

function resolveToolbarActionsWithResolver(
  targetId: string | undefined,
  ownerActions: ToolbarActionItem[],
  context: AutoCrudToolbarContext,
): ToolbarActionItem[] {
  const resolver = autoCrudToolbarResolver;
  return targetId !== undefined && targetId.length > 0 && resolver !== null
    ? resolver(targetId, ownerActions, context)
    : ownerActions;
}

function reportExportError(error: unknown): void {
  toast.error(error instanceof Error ? error.message : String(error));
}

/** Unformatted rows without denied fields, and visible localized business columns. */
export interface AutoCrudExportContext {
  mode: 'selected' | 'filtered';
  rows: Record<string, unknown>[];
  columns: Array<{ id: string; label: string }>;
}

export interface AutoCrudTableProps<TSchema extends z.ZodObject<z.ZodRawShape>> {
  /** Public CRUD id. Used by hosts to document the extension target. */
  id?: string;
  /** 页面标题 */
  title?: string;
  /** 页面描述 */
  description?: string;
  /** Zod schema */
  schema: TSchema;
  /** useAutoCrudResource hook 返回值 */
  resource: UseAutoCrudResourceReturn<TSchema, z.output<TSchema>>;
  /**
   * 统一字段配置
   * 支持共用配置（label, hidden）+ 表格/表单特定配置
   */
  fields?: Fields;
  /** Details share form layout and field formatting by default. */
  view?: {
    /** Explicitly reuse custom list cells with a separate, single-row table context. */
    presentation?: 'table';
    /** Detail-only column overrides; the list presentation is unchanged. */
    overrides?: NonNullable<
      Parameters<typeof createTableSchema<TSchema>>[1]
    >['overrides'];
  };
  /** 表格配置 */
  table?: {
    /** Disabled by default. Pass true or a config to enable; requires viewStorage and a stable id. */
    views?: AutoTableProps<TSchema>['views'];
    /** Optional controls; overrides the application registration for this CRUD id. */
    pagination?: TablePaginationOptions;
    /** Return null or false to hide the indicator while the request remains active. */
    renderLoading?: (phase: 'initial' | 'refresh') => React.ReactNode;
    /** 按元素分组的全局表格类名；列级 th/td 类名优先 */
    classNames?: DataTableClassNames;
    /** 隐藏的列 */
    hidden?: string[];
    /** 列覆盖配置 */
    overrides?: Record<string, any>;
    /**
     * 过滤模式配置
     * - 单个值: 只使用该模式，不显示切换按钮
     * - 数组: 第一个为默认值，显示切换按钮
     */
    filterModes?: FilterMode | FilterMode[];
    /** 全局搜索框；默认在存在 search: true 字段时显示 */
    search?: AutoTableProps<TSchema>['search'];
    /** Page-local batch search. Enabled by filter.batch fields; false disables it. */
    batchSearch?: false | import('@/lib/batch-search').BatchSearchConfig;
    /**
     * 批量更新字段配置
     * - 只需传字段名数组，options 自动从 schema enum 推导
     * - 也可以传完整配置覆盖 label 或 options
     */
    batchFields?: (string | BatchUpdateField)[];
    /**
     * 多选后悬浮批量操作栏配置
     * 用法类同 `actions` 行操作和 `toolbar` 顶部工具栏。
     * 只传 custom 时保留默认批量操作；包含任意内置 type 时完全接管顺序。
     * @deprecated Use actions.batch instead.
     */
    batchActions?: BatchActionConfig<z.output<TSchema>>;
    /** 默认排序 */
    defaultSort?: any[];
  } & Pick<
    AutoTableProps<TSchema>,
    | 'getRowId'
    | 'expandedRow'
    | 'rowFooter'
    | 'defaultExpanded'
    | 'enableRowSelection'
    | 'selectionColumn'
    | 'additionalSelection'
    | 'initialColumnVisibility'
    | 'queryKeys'
  >;
  /** 表单配置 */
  form?: {
    /** 表单覆盖配置（兼容旧 API，优先级低于 fieldOverrides） */
    overrides?: Record<string, any>;
    /** Formily schema expression/reaction scope */
    scope?: JsonSchemaFormScope;
    /** 表单列数 */
    columns?: number;
    /** 标签布局：top 为上下布局，left/right 为左右布局并指定标签文字对齐 */
    labelAlign?: AutoFormProps<TSchema>['labelAlign'];
    /** 左右布局时的标签宽度，数字单位为 px，也支持 CSS 宽度字符串 */
    labelWidth?: AutoFormProps<TSchema>['labelWidth'];
    /** 弹窗自定义容器类名（支持控制大小、最大高度等） */
    className?: string;
  };

  /** 行操作配置，或统一的 toolbar/row/batch 操作配置。 */
  actions?: AutoCrudActionConfig<z.output<TSchema>>;
  /**
   * 顶层工具栏操作配置
   * 用法类同 `actions` 行操作。一旦配置了包含内置 `type` 的数组，它将完全接管右侧工具栏！
   * @deprecated Use actions.toolbar instead.
   */
  toolbar?: ToolbarActionConfig;
  /** @deprecated Use toolbar instead. */
  toolbarActions?: ToolbarActionConfig;
  /**
   * 权限配置
   * 控制按钮显示和字段访问
   *
   * @example
   * ```tsx
   * const permissions = useMemo(() => ({
   *   can: {
   *     create: user.role === 'admin',
   *     update: user.role === 'admin' || user.role === 'editor',
   *     delete: user.role === 'admin',
   *     export: true,
   *     import: true,
   *   },
   *   deny: user.role === 'user' ? ['salary', 'ssn'] : [],
   * }), [user.role]);
   *
   * <AutoCrudTable permissions={permissions} ... />
   * ```
   */
  permissions?: CrudPermissions;
  /**
   * 语言配置
   * - 内置语言 key：`"zh-CN"`（默认）、`"en-US"`
   * - 部分覆盖对象：以 zh-CN 为基础深合并
   *
   * @example
   * ```tsx
   * <AutoCrudTable locale="en-US" ... />
   * <AutoCrudTable locale={{ toolbar: { create: "Add New" } }} ... />
   * ```
   */
  locale?: LocaleProp;
  /**
   * 自定义新建按钮点击事件
   * 如果提供，将覆盖默认的打开新建弹窗行为
   */
  onCreate?: () => void;
  /** Owns export delivery when supplied. Rejections propagate without CSV fallback. */
  onExport?: (context: AutoCrudExportContext) => Promise<void>;
}

function applyResourceTablePresentation(
  fields: Fields | undefined,
  resourceFields: Fields | undefined,
): Fields | undefined {
  if (!fields || !resourceFields) return fields;

  return Object.fromEntries(
    Object.entries(fields).map(([key, config]) => {
      const table = resourceFields[key]?.table;
      return [
        key,
        table === undefined
          ? config
          : {
              ...config,
              table: mergeFieldPart(config.table, table),
            },
      ];
    }),
  );
}

function normalizeFieldOptions(options?: FieldOption[]): FieldOption[] | undefined {
  if (!options || options.length === 0) return undefined;

  return options.map((option) => ({
    ...option,
    value: String(option.value),
  }));
}

function getTableConfig(config: Field) {
  return config.table && typeof config.table === 'object' ? config.table : undefined;
}

function getTableOptions(config: Field): FieldOption[] | undefined {
  const table = getTableConfig(config);
  if (table?.options) return normalizeFieldOptions(table.options);
  if (table?.dataSource) return undefined;
  return normalizeFieldOptions(config.enum);
}

function getTableDataSource(config: Field): AutoCrudDataSourceConfig | undefined {
  return getTableConfig(config)?.dataSource ?? config.dataSource;
}

function toTableOptions(options?: FieldOption[]) {
  return options?.map(({ label, value, searchText, count, icon }) => ({
    label,
    value,
    searchText: Array.isArray(searchText) ? searchText.join(' ') : searchText,
    count,
    icon,
  }));
}

function toBatchOptions(options?: FieldOption[]) {
  return options?.map(({ label, value }) => ({ label, value }));
}

const POPUP_SCROLL_LOAD_THRESHOLD = 24;

function isNearPopupScrollBottom(target: HTMLElement) {
  return (
    target.scrollHeight - target.scrollTop - target.clientHeight <=
    POPUP_SCROLL_LOAD_THRESHOLD
  );
}

function mergeFilterOptions(
  current: FieldOption[] | undefined,
  incoming: FieldOption[],
): FieldOption[] {
  const optionsByValue = new Map((current ?? []).map((option) => [option.value, option]));
  for (const option of incoming) {
    optionsByValue.set(option.value, option);
  }

  return Array.from(optionsByValue.values());
}

type DynamicFilterState = {
  hasMoreByField: Record<string, boolean>;
  labelOptionsByField: Record<string, FieldOption[]>;
  loadingByField: Record<string, boolean>;
  optionsByField: Record<string, FieldOption[]>;
  registeredByField: Record<string, boolean>;
  searchValues: Record<string, string>;
  searchableByField: Record<string, boolean>;
  loadMore: (field: string) => void;
  setSearchValue: (field: string, value: string) => void;
};

type ResolveDataSourceEntry = {
  field: string;
  values: string[];
  source: NonNullable<ReturnType<typeof normalizeDataSourceConfig>>;
};

type DynamicResolveState = {
  optionsByField: Record<string, FieldOption[]>;
};

function getFilterDataSource(config: Field): AutoCrudDataSourceConfig | undefined {
  if (config.filter && typeof config.filter === 'object') {
    return config.filter.dataSource ?? config.dataSource;
  }

  return config.dataSource;
}

function shouldLoadDynamicFilterOptions(config: Field): boolean {
  if (config.filter === false) return false;
  if (normalizeFieldOptions(config.enum)) return false;

  if (config.filter && typeof config.filter === 'object') {
    if (config.filter.enabled === false || config.filter.hidden === true) return false;
    if (normalizeFieldOptions(config.filter.options)) return false;
  }

  return normalizeDataSourceConfig(getFilterDataSource(config)) !== undefined;
}

function isResolveValuePresent(value: unknown): boolean {
  return value !== null && value !== undefined && String(value).length > 0;
}

function getResolveValues(
  rows: readonly Record<string, unknown>[],
  field: string,
): string[] {
  const values = new Set<string>();

  for (const row of rows) {
    const value = row[field];
    const items = Array.isArray(value) ? value : [value];

    for (const item of items) {
      if (isResolveValuePresent(item)) {
        values.add(String(item));
      }
    }
  }

  return Array.from(values);
}

function normalizeResolveCacheValue(value: unknown): unknown {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(normalizeResolveCacheValue);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value as Record<string, unknown>)
        .sort()
        .map((key) => [
          key,
          normalizeResolveCacheValue((value as Record<string, unknown>)[key]),
        ]),
    );
  }
  return value === undefined ? { __autoCrudUndefined: true } : value;
}

function resolveRecordSignature(record: Record<string, unknown>): string {
  return JSON.stringify(
    Object.keys(record)
      .sort()
      .map((key) => [key, normalizeResolveCacheValue(record[key])]),
  );
}

function resolveRecordCacheKey(
  sourceKey: string,
  field: string,
  record: Record<string, unknown>,
): string {
  return `${sourceKey}\u0000${field}\u0000${String(record[field])}\u0000${resolveRecordSignature(record)}`;
}

function mergeFieldOptions(
  current: FieldOption[] | undefined,
  incoming: FieldOption[] | undefined,
): FieldOption[] | undefined {
  if ((!current || current.length === 0) && (!incoming || incoming.length === 0)) {
    return undefined;
  }

  return mergeFilterOptions(current, incoming ?? []);
}

function shouldResolveOptions(
  field: string,
  config: Field | undefined,
  hiddenColumns: Set<string>,
): config is Field {
  if (!config) return false;
  if (hiddenColumns.has(field)) return false;
  if (getTableOptions(config) && !getTableConfig(config)?.dataSource) return false;
  return normalizeDataSourceConfig(getTableDataSource(config)) !== undefined;
}

function useRegistryVersion(subscribe: (listener: () => void) => () => void) {
  const [version, setVersion] = React.useState(0);

  React.useEffect(
    () => subscribe(() => setVersion((current) => current + 1)),
    [subscribe],
  );

  return version;
}

function useCrudActionsVersion(): number {
  return React.useSyncExternalStore(
    crudActions.subscribe,
    crudActions.getSnapshot,
    crudActions.getSnapshot,
  );
}

function useDynamicFilterOptions(fields?: Fields): DynamicFilterState {
  const registryVersion = useRegistryVersion(dataSources.subscribe);
  const [searchValues, setSearchValues] = React.useState<Record<string, string>>({});
  const [hasMoreByField, setHasMoreByField] = React.useState<Record<string, boolean>>({});
  const [labelOptionsByField, setLabelOptionsByField] = React.useState<
    Record<string, FieldOption[]>
  >({});
  const [loadingByField, setLoadingByField] = React.useState<Record<string, boolean>>({});
  const [optionsByField, setOptionsByField] = React.useState<
    Record<string, FieldOption[]>
  >({});
  const controllersRef = React.useRef<Record<string, AbortController | undefined>>({});
  const hasMoreByFieldRef = React.useRef<Record<string, boolean>>({});
  const loadingByFieldRef = React.useRef<Record<string, boolean>>({});
  const optionsByFieldRef = React.useRef<Record<string, FieldOption[]>>({});
  const pageByFieldRef = React.useRef<Record<string, number>>({});
  const requestVersionsRef = React.useRef<Record<string, number>>({});
  const searchValuesRef = React.useRef<Record<string, string>>({});
  const sourceEntriesByFieldRef = React.useRef<
    Record<string, NonNullable<ReturnType<typeof normalizeDataSourceConfig>>>
  >({});
  const timersRef = React.useRef<
    Record<string, ReturnType<typeof setTimeout> | undefined>
  >({});
  const loadedSourcesRef = React.useRef(
    new Map<
      string,
      {
        key: string;
        entry: AutoCrudDataSourceEntry | undefined;
        search: string | undefined;
      }
    >(),
  );

  const sourceEntries = React.useMemo(() => {
    if (!fields) return [];

    return Object.entries(fields).flatMap(([field, config]) => {
      if (!shouldLoadDynamicFilterOptions(config)) return [];

      const source = normalizeDataSourceConfig(getFilterDataSource(config));
      return source ? [{ field, source }] : [];
    });
  }, [fields]);

  const sourceEntriesByField = React.useMemo(
    () => Object.fromEntries(sourceEntries.map(({ field, source }) => [field, source])),
    [sourceEntries],
  );

  React.useEffect(() => {
    searchValuesRef.current = searchValues;
  }, [searchValues]);

  React.useEffect(() => {
    sourceEntriesByFieldRef.current = sourceEntriesByField;
  }, [sourceEntriesByField]);

  const registeredByField = React.useMemo(
    () =>
      Object.fromEntries(
        sourceEntries.map(({ field, source }) => [
          field,
          dataSources.get(source.key) !== undefined,
        ]),
      ),
    [sourceEntries, registryVersion],
  );

  const searchableByField = React.useMemo(
    () =>
      Object.fromEntries(
        sourceEntries.map(({ field, source }) => [
          field,
          dataSources.get(source.key)?.search === true,
        ]),
      ),
    [sourceEntries, registryVersion],
  );

  const setFieldState = React.useCallback(
    <T,>(
      setter: React.Dispatch<React.SetStateAction<Record<string, T>>>,
      ref: React.MutableRefObject<Record<string, T>>,
      field: string,
      value: T,
    ) => {
      ref.current = {
        ...ref.current,
        [field]: value,
      };
      setter(ref.current);
    },
    [],
  );

  const removeInactiveFieldState = React.useCallback(
    <T,>(
      setter: React.Dispatch<React.SetStateAction<Record<string, T>>>,
      ref: React.MutableRefObject<Record<string, T>>,
      activeFields: Set<string>,
    ) => {
      const nextEntries = Object.entries(ref.current).filter(([field]) =>
        activeFields.has(field),
      );
      if (nextEntries.length === Object.keys(ref.current).length) return;

      ref.current = Object.fromEntries(nextEntries) as Record<string, T>;
      setter(ref.current);
    },
    [],
  );

  const setFieldOptions = React.useCallback((field: string, options: FieldOption[]) => {
    optionsByFieldRef.current = {
      ...optionsByFieldRef.current,
      [field]: options,
    };
    setOptionsByField(optionsByFieldRef.current);
  }, []);

  const setFieldLoading = React.useCallback(
    (field: string, loading: boolean) => {
      setFieldState(setLoadingByField, loadingByFieldRef, field, loading);
    },
    [setFieldState],
  );

  const setFieldHasMore = React.useCallback(
    (field: string, hasMore: boolean) => {
      setFieldState(setHasMoreByField, hasMoreByFieldRef, field, hasMore);
    },
    [setFieldState],
  );

  const clearFieldRequest = React.useCallback((field: string) => {
    const timer = timersRef.current[field];
    if (timer) clearTimeout(timer);
    timersRef.current[field] = undefined;

    controllersRef.current[field]?.abort();
    controllersRef.current[field] = undefined;
  }, []);

  const resetField = React.useCallback(
    (field: string, { clearLabels = false }: { clearLabels?: boolean } = {}) => {
      clearFieldRequest(field);
      setFieldOptions(field, []);
      setFieldLoading(field, false);
      setFieldHasMore(field, false);
      pageByFieldRef.current = {
        ...pageByFieldRef.current,
        [field]: 0,
      };
      if (clearLabels) {
        setLabelOptionsByField((current) => {
          const { [field]: _, ...rest } = current;
          return rest;
        });
      }
    },
    [clearFieldRequest, setFieldHasMore, setFieldLoading, setFieldOptions],
  );

  const loadFieldOptions = React.useCallback(
    (field: string, append = false) => {
      if (append) {
        if (loadingByFieldRef.current[field] || !hasMoreByFieldRef.current[field]) {
          return;
        }
      }

      const source = sourceEntriesByFieldRef.current[field];
      const entry = source ? dataSources.get(source.key) : undefined;
      if (!source || !entry) {
        resetField(field);
        return;
      }

      const requestVersion = (requestVersionsRef.current[field] ?? 0) + 1;
      requestVersionsRef.current = {
        ...requestVersionsRef.current,
        [field]: requestVersion,
      };

      clearFieldRequest(field);
      const controller =
        typeof AbortController === 'undefined' ? undefined : new AbortController();
      controllersRef.current[field] = controller;

      const search = entry.search ? (searchValuesRef.current[field] ?? '') : undefined;
      const page = entry.loadMore
        ? append
          ? (pageByFieldRef.current[field] ?? 0) + 1
          : 1
        : undefined;

      setFieldLoading(field, true);
      if (!append) {
        setFieldHasMore(field, false);
      }

      const timer = setTimeout(
        () => {
          void Promise.resolve(
            entry.load({
              field,
              type: 'filter',
              page,
              pageSize: entry.loadMore ? entry.pageSize : undefined,
              query: search,
              search,
              values: {},
              signal: controller?.signal,
            }),
          ).then(
            (result) => {
              if (
                requestVersionsRef.current[field] !== requestVersion ||
                controller?.signal.aborted
              ) {
                return;
              }

              const options = normalizeOptions(result);
              const nextOptions = append
                ? mergeFilterOptions(optionsByFieldRef.current[field], options)
                : options;
              const hasMore = normalizeHasMore(result);

              setFieldOptions(field, nextOptions);
              setLabelOptionsByField((current) => ({
                ...current,
                [field]: mergeFilterOptions(current[field], nextOptions),
              }));
              pageByFieldRef.current = {
                ...pageByFieldRef.current,
                [field]: page ?? 0,
              };
              setFieldHasMore(field, hasMore);
              setFieldLoading(field, false);
            },
            (error: unknown) => {
              if (
                requestVersionsRef.current[field] !== requestVersion ||
                controller?.signal.aborted
              ) {
                return;
              }

              console.warn(
                `[AutoCrud] Failed to load filter data source "${source.key}".`,
                error,
              );

              if (!append) {
                loadedSourcesRef.current.delete(field);
                setFieldOptions(field, []);
                setFieldHasMore(field, false);
                pageByFieldRef.current = {
                  ...pageByFieldRef.current,
                  [field]: 0,
                };
              }
              setFieldLoading(field, false);
            },
          );
        },
        !append && entry.search ? entry.debounceMs : 0,
      );
      timersRef.current[field] = timer;
    },
    [clearFieldRequest, resetField, setFieldHasMore, setFieldLoading, setFieldOptions],
  );

  const setSearchValue = React.useCallback((field: string, value: string) => {
    searchValuesRef.current = {
      ...searchValuesRef.current,
      [field]: value,
    };
    setSearchValues((current) =>
      current[field] === value
        ? current
        : {
            ...current,
            [field]: value,
          },
    );
  }, []);

  React.useEffect(() => {
    if (sourceEntries.length === 0) {
      loadedSourcesRef.current.clear();
      hasMoreByFieldRef.current = {};
      loadingByFieldRef.current = {};
      optionsByFieldRef.current = {};
      pageByFieldRef.current = {};
      Object.keys(controllersRef.current).forEach(clearFieldRequest);
      setHasMoreByField({});
      setLoadingByField({});
      setOptionsByField({});
      return;
    }

    const activeFields = new Set(sourceEntries.map(({ field }) => field));
    removeInactiveFieldState(setHasMoreByField, hasMoreByFieldRef, activeFields);
    removeInactiveFieldState(setLoadingByField, loadingByFieldRef, activeFields);
    removeInactiveFieldState(setOptionsByField, optionsByFieldRef, activeFields);

    for (const field of Object.keys(controllersRef.current)) {
      if (!activeFields.has(field)) clearFieldRequest(field);
    }

    for (const field of loadedSourcesRef.current.keys()) {
      if (!activeFields.has(field)) loadedSourcesRef.current.delete(field);
    }

    for (const { field, source } of sourceEntries) {
      const entry = dataSources.get(source.key);
      const search = entry?.search ? (searchValues[field] ?? '') : undefined;
      const previous = loadedSourcesRef.current.get(field);
      // Presentation updates must not cancel or restart an unchanged lookup.
      if (
        previous?.key === source.key &&
        previous.entry === entry &&
        previous.search === search
      ) {
        continue;
      }

      loadedSourcesRef.current.set(field, { key: source.key, entry, search });
      loadFieldOptions(field);
    }
  }, [
    clearFieldRequest,
    loadFieldOptions,
    removeInactiveFieldState,
    sourceEntries,
    registryVersion,
    searchValues,
  ]);

  React.useEffect(
    () => () => {
      for (const field of Object.keys(controllersRef.current)) {
        clearFieldRequest(field);
      }
      // Effect replay must be able to reload requests canceled by cleanup.
      loadedSourcesRef.current.clear();
    },
    [clearFieldRequest],
  );

  return React.useMemo(
    () => ({
      hasMoreByField,
      labelOptionsByField,
      loadingByField,
      optionsByField,
      registeredByField,
      searchValues,
      searchableByField,
      loadMore: (field: string) => loadFieldOptions(field, true),
      setSearchValue,
    }),
    [
      hasMoreByField,
      labelOptionsByField,
      loadingByField,
      optionsByField,
      registeredByField,
      searchValues,
      searchableByField,
      loadFieldOptions,
      setSearchValue,
    ],
  );
}

function rowHasResolveValue(
  row: Record<string, unknown>,
  field: string,
  value: string,
): boolean {
  const rowValue = row[field];
  const values = Array.isArray(rowValue) ? rowValue : [rowValue];
  return values.some(
    (item) => item !== null && item !== undefined && String(item) === value,
  );
}

function resolveExtraFields(
  entry: { resolveFields?: AutoCrudDataSourceEntry['resolveFields'] },
  field: string,
): string[] {
  const configured =
    typeof entry.resolveFields === 'function'
      ? entry.resolveFields({ field })
      : entry.resolveFields;

  return Array.from(
    new Set(
      (configured ?? []).filter(
        (key): key is string => typeof key === 'string' && key.length > 0,
      ),
    ),
  );
}

function buildResolveRecords(
  rows: readonly Record<string, unknown>[],
  field: string,
  values: readonly string[],
  extraFields: readonly string[],
): Record<string, unknown>[] {
  return values.map((value) => {
    const row = rows.find((candidate) => rowHasResolveValue(candidate, field, value));
    const record: Record<string, unknown> = { [field]: value };

    for (const extraField of extraFields) {
      if (row && Object.prototype.hasOwnProperty.call(row, extraField)) {
        record[extraField] = row[extraField];
      }
    }

    return record;
  });
}

function useDynamicResolveOptions(
  fields: Fields | undefined,
  rows: readonly Record<string, unknown>[],
  hiddenColumns: readonly string[],
): DynamicResolveState {
  const registryVersion = useRegistryVersion(dataSources.subscribe);
  const [optionsByField, setOptionsByField] = React.useState<
    Record<string, FieldOption[]>
  >({});
  const cacheRef = React.useRef(new Map<string, FieldOption>());
  const requestVersionRef = React.useRef(0);

  const sourceEntries = React.useMemo<ResolveDataSourceEntry[]>(() => {
    if (!fields || rows.length === 0) return [];

    const hiddenSet = new Set(hiddenColumns);

    return Object.entries(fields).flatMap(([field, config]) => {
      if (!shouldResolveOptions(field, config, hiddenSet)) return [];

      const source = normalizeDataSourceConfig(getTableDataSource(config));
      const values = getResolveValues(rows, field);
      return source && values.length > 0 ? [{ field, values, source }] : [];
    });
  }, [fields, hiddenColumns, rows]);

  React.useEffect(() => {
    const requestVersion = requestVersionRef.current + 1;
    requestVersionRef.current = requestVersion;

    if (sourceEntries.length === 0) {
      setOptionsByField((current) => (Object.keys(current).length === 0 ? current : {}));
      return;
    }

    let cancelled = false;
    const activeFields = new Set(sourceEntries.map(({ field }) => field));

    const readCachedOptions = (
      entry: ResolveDataSourceEntry,
      records: readonly Record<string, unknown>[],
    ): FieldOption[] =>
      mergeFilterOptions(
        undefined,
        records.flatMap((record) => {
          const option = cacheRef.current.get(
            resolveRecordCacheKey(entry.source.key, entry.field, record),
          );
          return option ? [option] : [];
        }),
      );

    const recordsByField = new Map(
      sourceEntries.flatMap((sourceEntry) => {
        const entry = dataSources.get(sourceEntry.source.key);
        if (!entry) return [];

        return [
          [
            sourceEntry.field,
            buildResolveRecords(
              rows,
              sourceEntry.field,
              sourceEntry.values,
              resolveExtraFields(entry, sourceEntry.field),
            ),
          ],
        ] as const;
      }),
    );

    const readSourceEntryCachedOptions = (
      entry: ResolveDataSourceEntry,
    ): FieldOption[] => {
      const records = recordsByField.get(entry.field) ?? [];
      return readCachedOptions(entry, records);
    };

    const findOptionForRecord = (
      options: readonly FieldOption[],
      field: string,
      record: Record<string, unknown>,
    ): FieldOption | undefined => {
      const value = String(record[field]);
      return options.find((option) => option.value === value);
    };

    const missingRecordsFor = (
      entry: ResolveDataSourceEntry,
      records: readonly Record<string, unknown>[],
    ): Record<string, unknown>[] =>
      records.filter(
        (record) =>
          !cacheRef.current.has(
            resolveRecordCacheKey(entry.source.key, entry.field, record),
          ),
      );

    setOptionsByField((current) => {
      const next: Record<string, FieldOption[]> = {};
      for (const entry of sourceEntries) {
        const cached = readSourceEntryCachedOptions(entry);
        if (cached.length > 0) {
          next[entry.field] = cached;
        }
      }

      for (const [field, options] of Object.entries(current)) {
        if (activeFields.has(field) && !next[field]) {
          next[field] = options;
        }
      }

      return Object.keys(next).length === 0 && Object.keys(current).length === 0
        ? current
        : next;
    });

    for (const sourceEntry of sourceEntries) {
      const entry = dataSources.get(sourceEntry.source.key);
      if (!entry) continue;

      const records = recordsByField.get(sourceEntry.field) ?? [];
      const missingRecords = missingRecordsFor(sourceEntry, records);
      if (missingRecords.length === 0) continue;

      void Promise.resolve(
        entry.load({
          field: sourceEntry.field,
          type: 'resolve',
          values: missingRecords,
        }),
      ).then(
        (result) => {
          if (cancelled || requestVersionRef.current !== requestVersion) return;

          const options = normalizeOptions(result);
          for (const record of missingRecords) {
            const option = findOptionForRecord(options, sourceEntry.field, record);
            if (!option) continue;

            cacheRef.current.set(
              resolveRecordCacheKey(sourceEntry.source.key, sourceEntry.field, record),
              option,
            );
          }

          const cached = readSourceEntryCachedOptions(sourceEntry);
          setOptionsByField((current) => ({
            ...current,
            [sourceEntry.field]: cached,
          }));
        },
        (error: unknown) => {
          if (cancelled || requestVersionRef.current !== requestVersion) return;
          console.warn(
            `[AutoCrud] Failed to resolve data source "${sourceEntry.source.key}".`,
            error,
          );
        },
      );
    }

    return () => {
      cancelled = true;
    };
  }, [registryVersion, rows, sourceEntries]);

  return React.useMemo(() => {
    const displayOptionsByField = { ...optionsByField };
    for (const field of Object.keys(fields ?? {}).filter(
      (key) => !hiddenColumns.includes(key),
    )) {
      const projectedOptions = rows.flatMap((row) => {
        const option = readCrudReferenceOption(row, field, row[field]);
        return option ? [option] : [];
      });
      if (projectedOptions.length > 0) {
        displayOptionsByField[field] = mergeFilterOptions(
          projectedOptions,
          optionsByField[field] ?? [],
        );
      }
    }

    return { optionsByField: displayOptionsByField };
  }, [optionsByField, fields, hiddenColumns, rows]);
}

function getOptionLabel(value: unknown, options?: FieldOption[]) {
  const stringValue = String(value);
  return options?.find((option) => option.value === stringValue)?.label ?? stringValue;
}

function formatExportRow(
  row: Record<string, unknown>,
  fields: Fields,
  values: Record<string, unknown> = row,
): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => [
      key,
      fields[key]?.format?.(value, { row, target: 'export' }) ?? value,
    ]),
  );
}

/**
 * 从统一配置生成表格 overrides
 * 当 filter 配置存在时，合并到 meta 中（不影响列隐藏）
 */
function buildTableOverrides(
  fields?: Fields,
  legacyOverrides?: Record<string, any>,
  dynamicFilterState?: DynamicFilterState,
  dynamicResolveState?: DynamicResolveState,
): Record<string, any> {
  const result: Record<string, any> = { ...legacyOverrides };

  if (fields) {
    for (const [key, config] of Object.entries(fields)) {
      const fieldOptions = normalizeFieldOptions(config.enum);
      const tableConfig = getTableConfig(config);
      const presentationOptions = getTableOptions(config);
      const tableOptions = toTableOptions(fieldOptions);
      const filterDataSourceRegistered = dynamicFilterState?.registeredByField[key];
      const filterDataSourceSearchable = dynamicFilterState?.searchableByField[key];
      const currentDynamicOptions =
        !fieldOptions && filterDataSourceRegistered
          ? toTableOptions(dynamicFilterState?.optionsByField[key] ?? [])
          : undefined;
      const dynamicFilterLabelOptions =
        !fieldOptions && filterDataSourceRegistered
          ? (dynamicFilterState?.labelOptionsByField[key] ??
            dynamicFilterState?.optionsByField[key] ??
            [])
          : undefined;
      const dynamicResolveOptions = dynamicResolveState?.optionsByField[key];
      const sharedDynamicResolveOptions = tableConfig?.dataSource
        ? undefined
        : dynamicResolveOptions;
      const mergedSharedDynamicOptions = mergeFieldOptions(
        dynamicFilterLabelOptions,
        sharedDynamicResolveOptions,
      );
      const dynamicOptions =
        !fieldOptions && mergedSharedDynamicOptions
          ? toTableOptions(mergedSharedDynamicOptions)
          : undefined;

      // 提取 table.meta（无论 filter 配置如何都需要保留）
      const tableMeta =
        config.table !== false && typeof config.table === 'object'
          ? (config.table.meta as Record<string, unknown> | undefined)
          : undefined;
      const tableClassNames = tableConfig?.classNames;
      const fieldEnumMeta = tableOptions
        ? {
            options: tableOptions,
            variant: 'multiSelect',
          }
        : undefined;
      const fieldDataSourceMeta = dynamicOptions
        ? {
            options: dynamicOptions,
            ...(filterDataSourceRegistered
              ? {
                  autoCrudFilterOptions: currentDynamicOptions ?? dynamicOptions,
                  autoCrudFilterHasMore: dynamicFilterState?.hasMoreByField[key] ?? false,
                  autoCrudFilterLoading: dynamicFilterState?.loadingByField[key] ?? false,
                  autoCrudFilterOnPopupScroll: (event: React.UIEvent<HTMLElement>) => {
                    if (!isNearPopupScrollBottom(event.currentTarget)) return;
                    dynamicFilterState?.loadMore(key);
                  },
                  variant: 'multiSelect',
                  ...(filterDataSourceSearchable
                    ? {
                        autoCrudFilterSearchValue:
                          dynamicFilterState?.searchValues[key] ?? '',
                        autoCrudFilterOnSearch: (value: string) =>
                          dynamicFilterState?.setSearchValue(key, value),
                        autoCrudFilterShouldFilter: false,
                      }
                    : undefined),
                }
              : undefined),
          }
        : undefined;

      // 提取 filter meta
      let filterMeta: Record<string, unknown> | undefined;
      if (config.filter && typeof config.filter === 'object') {
        if (config.filter.enabled !== false && config.filter.hidden !== true) {
          const { enabled: _, hidden: __, ...filterProps } = config.filter;
          if (Object.keys(filterProps).length > 0) {
            filterMeta = filterProps;
          }
        }
      }

      // 处理 filter: false 简写
      if (config.filter === false) {
        result[key] = {
          ...result[key],
          enableColumnFilter: false,
        };
      }
      // 处理 filter 对象禁用
      else if (config.filter && typeof config.filter === 'object') {
        if (config.filter.enabled === false || config.filter.hidden === true) {
          result[key] = {
            ...result[key],
            enableColumnFilter: false,
          };
        }
      }

      // 始终合并 meta（无论 filter 状态如何）
      if (
        fieldEnumMeta ||
        fieldDataSourceMeta ||
        tableMeta ||
        tableClassNames !== undefined ||
        filterMeta
      ) {
        result[key] = {
          ...result[key],
          meta: {
            ...(result[key]?.meta ?? {}),
            ...(fieldEnumMeta ?? {}),
            ...(fieldDataSourceMeta ?? {}),
            ...(tableMeta ?? {}),
            ...(tableClassNames !== undefined ? { classNames: tableClassNames } : {}),
            ...(filterMeta ?? {}), // filter meta 优先级更高
          },
        };
      }

      // 处理共用配置
      if (config.label) {
        result[key] = {
          ...result[key],
          label: config.label,
        };
      }

      if (config.hidden) {
        result[key] = {
          ...result[key],
          hidden: true,
        };
      }

      // 处理 table: false 简写
      if (config.table === false) {
        result[key] = {
          ...result[key],
          hidden: true,
        };
      }
      // 处理 table 对象配置
      else if (config.table && typeof config.table === 'object') {
        const { meta, display, ...tableProps } = config.table;
        delete tableProps.classNames;
        delete tableProps.options;
        delete tableProps.dataSource;
        result[key] = {
          ...result[key],
          ...tableProps,
        };

        const hasTableLabels =
          config.table.options !== undefined || config.table.dataSource !== undefined;
        // The caller resolves declared components into cells; labels remain their fallback.
        const hasComponentCell =
          typeof config.table.component === 'string' && result[key]?.cell !== undefined;
        if (!hasComponentCell && ((display && display !== 'auto') || hasTableLabels)) {
          const options = tableConfig?.dataSource
            ? mergeFieldOptions(dynamicResolveOptions, presentationOptions)
            : (presentationOptions ?? mergedSharedDynamicOptions);
          result[key] = {
            ...result[key],
            cell: memoCell<Record<string, unknown>>(({ row, getValue }) => {
              const value = getValue();
              return (
                config.format?.(value, { row: row.original, target: 'display' }) ??
                renderFieldValue(
                  value,
                  'string',
                  { true: 'true', false: 'false' },
                  options,
                  display ?? 'auto',
                )
              );
            }),
          };
        }
      }
    }
  }

  return result;
}

function buildCapabilityTableOverrides(
  schema: z.ZodObject<z.ZodRawShape>,
  capabilities?: AutoCrudQueryCapabilities,
): Record<string, any> {
  if (!capabilities) return {};

  const result: Record<string, any> = {};
  const filterFields = capabilities.filters?.fields;
  const sortFields = capabilities.sort?.fields;
  const filterSet = Array.isArray(filterFields) ? new Set(filterFields) : null;
  const sortSet = Array.isArray(sortFields) ? new Set(sortFields) : null;

  for (const key of Object.keys(schema.shape)) {
    const override: Record<string, unknown> = {};

    if (capabilities.filters) {
      if (!capabilities.filters.enabled) {
        override.enableColumnFilter = false;
      } else if (filterSet && !filterSet.has(key)) {
        override.enableColumnFilter = false;
      }
    }

    if (capabilities.sort) {
      if (!capabilities.sort.enabled) {
        override.enableSorting = false;
      } else if (sortSet && !sortSet.has(key)) {
        override.enableSorting = false;
      }
    }

    if (Object.keys(override).length > 0) {
      result[key] = override;
    }
  }

  return result;
}

function mergeTableOverrides(
  base: Record<string, any> | undefined,
  enforced: Record<string, any>,
): Record<string, any> {
  const result: Record<string, any> = { ...(base ?? {}) };

  for (const [key, override] of Object.entries(enforced)) {
    result[key] = {
      ...(result[key] ?? {}),
      ...override,
    };
  }

  return result;
}

/**
 * 从统一配置生成隐藏列列表
 */
function buildHiddenColumns(
  fields?: Fields,
  legacyHidden?: string[],
  denyFields?: string[],
  legacyOverrides?: Record<string, any>,
): string[] {
  const legacyHiddenSet = new Set(legacyHidden ?? []);
  const denySet = new Set(denyFields ?? []);
  const hidden = new Set([
    ...DEFAULT_HIDDEN_AUDIT_FIELDS,
    ...legacyHiddenSet,
    ...denySet,
  ]);

  for (const key of DEFAULT_HIDDEN_AUDIT_FIELDS) {
    if (
      !legacyHiddenSet.has(key) &&
      !denySet.has(key) &&
      isTableOverrideExplicitlyVisible(legacyOverrides?.[key])
    ) {
      hidden.delete(key);
    }
  }

  if (fields) {
    for (const [key, config] of Object.entries(fields)) {
      if (
        isDefaultHiddenAuditField(key) &&
        !legacyHiddenSet.has(key) &&
        !denySet.has(key) &&
        isFieldTableExplicitlyVisible(config)
      ) {
        hidden.delete(key);
      }

      // table.hidden 是表格专属显隐声明，优先于共用 hidden。
      if (
        config.table &&
        typeof config.table === 'object' &&
        config.table.hidden === false
      ) {
        if (!legacyHiddenSet.has(key) && !denySet.has(key)) hidden.delete(key);
      } else if (config.hidden) {
        hidden.add(key);
      } else if (config.table === false) {
        hidden.add(key);
      } else if (
        config.table &&
        typeof config.table === 'object' &&
        config.table.hidden
      ) {
        hidden.add(key);
      }
    }
  }

  return Array.from(hidden);
}

/**
 * 从 schema 构建批量更新字段配置
 */
function buildBatchUpdateFields<T extends z.ZodObject<z.ZodRawShape>>(
  schema: T,
  batchFields?: (string | BatchUpdateField)[],
  fields?: Fields,
): BatchUpdateField[] {
  if (!batchFields || batchFields.length === 0) return [];

  const shape = schema.shape;

  return batchFields
    .map((field) => {
      // 如果是完整配置，直接使用
      if (typeof field !== 'string') {
        return field;
      }

      // 从 schema 推导 options
      const fieldSchema = shape[field];
      if (!fieldSchema) {
        console.warn(`[AutoCrudTable] Field "${field}" not found in schema`);
        return { field, label: humanize(field), options: [] };
      }

      const parsed = parseZodField(fieldSchema as z.ZodType);
      const label = fields?.[field]?.label ?? humanize(field);
      const fieldOptions = normalizeFieldOptions(fields?.[field]?.enum);
      const batchOptions = toBatchOptions(fieldOptions);

      if (batchOptions) {
        return {
          field,
          label,
          options: batchOptions,
        };
      }

      // 如果是 enum 类型，自动生成 options
      if (parsed.type === 'enum' && parsed.enumValues) {
        return {
          field,
          label,
          options: parsed.enumValues.map((v) => ({
            label: humanize(v),
            value: v,
          })),
        };
      }

      // 非 enum 类型，返回空 options（需要手动配置）
      console.warn(
        `[AutoCrudTable] Field "${field}" is not an enum type, options must be provided manually`,
      );
      return { field, label, options: [] };
    })
    .filter((f) => f.options.length > 0);
}

/**
 * 渲染字段值
 */
function renderFieldValue(
  value: unknown,
  type: string,
  booleanLocale: { true: string; false: string },
  options?: FieldOption[],
  display: FieldTableDisplay = 'auto',
  maxItems = 5,
): React.ReactNode {
  if (value === null || value === undefined) {
    return <span className="text-muted-foreground">-</span>;
  }

  if (Array.isArray(value) && value.length === 0) {
    return <span className="text-muted-foreground">-</span>;
  }

  const renderText = (item: unknown) => getOptionLabel(item, options);

  if (display === 'text') {
    return Array.isArray(value) ? value.map(renderText).join(', ') : renderText(value);
  }

  if (display === 'date' || display === 'datetime') {
    return formatDate(value as Date, {}, display);
  }

  if (display === 'badge' && (!options || options.length === 0)) {
    if (Array.isArray(value)) {
      return (
        <div className="flex gap-1 flex-wrap">
          {value.slice(0, maxItems).map((item, index) => (
            <Badge key={index} variant="secondary">
              {String(item)}
            </Badge>
          ))}
          {value.length > maxItems && (
            <Badge variant="outline">+{value.length - maxItems}</Badge>
          )}
        </div>
      );
    }

    return (
      <Badge variant="outline" className="capitalize">
        {String(value)}
      </Badge>
    );
  }

  if ((display === 'badge' || display === 'auto') && options && options.length > 0) {
    if (Array.isArray(value)) {
      return (
        <div className="flex gap-1 flex-wrap">
          {value.slice(0, maxItems).map((v, i) => (
            <Badge key={i} variant="secondary">
              {getOptionLabel(v, options)}
            </Badge>
          ))}
          {value.length > maxItems && (
            <Badge variant="outline">+{value.length - maxItems}</Badge>
          )}
        </div>
      );
    }

    const tone = options.find((option) => option.value === String(value))?.badgeTone;
    const toneClassName =
      tone &&
      {
        neutral: 'border-border bg-muted text-muted-foreground',
        success:
          'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300',
        warning:
          'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-300',
        info: 'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-800 dark:bg-blue-950 dark:text-blue-300',
      }[tone];
    if (toneClassName) {
      return (
        <Badge variant="outline" className={toneClassName}>
          <span
            aria-hidden="true"
            className="size-1.5 shrink-0 rounded-full bg-current"
          />
          {getOptionLabel(value, options)}
        </Badge>
      );
    }
    return (
      <Badge variant="outline" className="capitalize">
        {getOptionLabel(value, options)}
      </Badge>
    );
  }

  switch (type) {
    case 'boolean':
      return value ? booleanLocale.true : booleanLocale.false;
    case 'date':
      return formatDate(value as Date);
    case 'enum':
      return (
        <Badge variant="outline" className="capitalize">
          {String(value)}
        </Badge>
      );
    case 'array':
      return Array.isArray(value) ? (
        <div className="flex gap-1 flex-wrap">
          {value.slice(0, maxItems).map((v, i) => (
            <Badge key={i} variant="secondary">
              {String(v)}
            </Badge>
          ))}
          {value.length > maxItems && (
            <Badge variant="outline">+{value.length - maxItems}</Badge>
          )}
        </div>
      ) : null;
    default:
      return String(value);
  }
}

/**
 * ViewModal 组件 - 详情查看弹窗
 */
interface ViewModalProps<TSchema extends z.ZodObject<z.ZodRawShape>> {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: ModalVariant;
  data: z.output<TSchema> | null;
  schema: TSchema;
  fields?: Fields;
  dynamicOptions?: Record<string, FieldOption[]>;
  denyFields?: string[];
  locale: { viewModal: { title: string }; boolean: { true: string; false: string } };
  tableOverrides?: ColumnOverrides<z.output<TSchema>>;
  view?: AutoCrudTableProps<TSchema>['view'];
  form?: AutoCrudTableProps<TSchema>['form'];
}

function ViewModal<TSchema extends z.ZodObject<z.ZodRawShape>>(
  props: ViewModalProps<TSchema>,
) {
  if (!props.open || !props.data) return null;
  return <ViewModalContent {...props} />;
}

function ViewModalContent<TSchema extends z.ZodObject<z.ZodRawShape>>({
  open,
  onOpenChange,
  variant,
  data,
  schema,
  fields: fieldConfig,
  dynamicOptions,
  denyFields,
  locale,
  tableOverrides,
  view,
  form,
}: ViewModalProps<TSchema>) {
  const excluded = React.useMemo(() => {
    const denied = new Set(denyFields ?? []);
    return Object.keys(schema.shape).filter((key) => {
      const config = fieldConfig?.[key];
      return (
        denied.has(key) ||
        config?.hidden ||
        view?.overrides?.[key]?.hidden ||
        (isDefaultHiddenAuditField(key) &&
          !isFieldTableExplicitlyVisible(config) &&
          view?.overrides?.[key]?.hidden !== false)
      );
    });
  }, [schema, fieldConfig, denyFields, view?.overrides]);
  const rows = React.useMemo(() => (data ? [data] : []), [data]);
  const resolvedOptions = useDynamicResolveOptions(fieldConfig, rows, excluded);
  const columns = React.useMemo(() => {
    const overrides: Record<
      string,
      NonNullable<ColumnOverrides<z.output<TSchema>>[keyof z.output<TSchema>]>
    > = {};
    for (const [key, fieldSchema] of Object.entries(schema.shape).filter(
      ([fieldKey]) => !excluded.includes(fieldKey),
    )) {
      const config = fieldConfig?.[key] ?? {};
      const tableConfig = getTableConfig(config);
      const listOverride = tableOverrides?.[key];
      const options =
        getTableOptions(config) ??
        resolvedOptions.optionsByField[key] ??
        (tableConfig?.dataSource !== undefined ? undefined : dynamicOptions?.[key]);
      overrides[key] = {
        label: tableConfig?.label ?? config.label ?? listOverride?.label ?? humanize(key),
        index: tableConfig?.index ?? listOverride?.index,
        cell: ({
          getValue,
          row,
        }: CellContext<z.output<TSchema>, unknown>): React.ReactNode => {
          const value = getValue();
          return (
            config.format?.(value, { row: row.original, target: 'display' }) ??
            ((tableConfig?.display && tableConfig.display !== 'auto') ||
            options?.some((option) => option.badgeTone) ? (
              renderFieldValue(
                value,
                parseZodField(fieldSchema as z.ZodType).type,
                locale.boolean,
                options,
                tableConfig?.display ?? 'auto',
                Infinity,
              )
            ) : (
              <ReadPrettyValue
                value={value}
                options={options}
                date={parseZodField(fieldSchema as z.ZodType).type === 'date'}
              />
            ))
          );
        },
        ...(view?.presentation === 'table' ? listOverride : undefined),
        // List visibility does not govern details. Shared hidden/deny are excluded above.
        hidden: false,
        ...view?.overrides?.[key],
      };
    }
    return createTableSchema(schema, {
      overrides: overrides as NonNullable<
        Parameters<typeof createTableSchema<TSchema>>[1]
      >['overrides'],
      exclude: excluded,
    });
  }, [
    schema,
    excluded,
    fieldConfig,
    tableOverrides,
    view,
    resolvedOptions.optionsByField,
    dynamicOptions,
    locale.boolean,
  ]);
  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const detailSchema = React.useMemo<z.ZodObject<z.ZodRawShape>>(
    () => schema.omit(Object.fromEntries(excluded.map((key) => [key, true as const]))),
    [schema, excluded],
  );
  const overrides = buildFormOverrides(fieldConfig, form?.overrides, denyFields, 'view');
  const renderers: Record<string, () => React.ReactNode> = {};
  for (const cell of table.getRowModel().rows[0]?.getAllCells() ?? []) {
    const key = cell.column.id;
    const index = view?.overrides?.[key]?.index;
    overrides[key] = {
      ...overrides[key],
      title: cell.column.columnDef.meta?.label ?? humanize(key),
      ...(index !== undefined ? { 'x-index': index } : {}),
    };
    renderers[key] = () => flexRender(cell.column.columnDef.cell, cell.getContext());
    // Detail options are already resolved by the shared table data source above.
    delete overrides[key]['x-data-source'];
  }

  return (
    <ReadPrettyBooleanLocale.Provider value={locale.boolean}>
      <ReadPrettyRenderers.Provider value={renderers}>
        <CrudFormModal
          open={open}
          onOpenChange={onOpenChange}
          mode="view"
          variant={variant}
          schema={detailSchema}
          initialValues={data ?? undefined}
          overrides={overrides}
          scope={form?.scope}
          title={locale.viewModal.title}
          gridColumns={form?.columns}
          labelAlign={form?.labelAlign}
          labelWidth={form?.labelWidth}
          className={form?.className}
        />
      </ReadPrettyRenderers.Provider>
    </ReadPrettyBooleanLocale.Provider>
  );
}

/**
 * 解析列表行操作
 */
export function resolveActions<T>(
  actions: readonly RowActionItem<T>[],
  defaults: {
    openView: (row: T) => void;
    openEdit: ((row: T) => void) | undefined;
    copyRow: ((row: T) => void) | undefined;
    openDelete: ((row: T) => void) | undefined;
  },
  rowActionsLocale: { view: string; edit: string; copy: string; delete: string },
  context: {
    crudId: string;
    idKey: string;
    openComponent: (component: React.ReactElement<RowActionDialogProps>) => void;
  },
): ResolvedActionItem<T>[] {
  const getContext = (row: T): AutoCrudRowActionContext<T> => ({
    MenuItem: DropdownMenuItem,
    crudId: context.crudId,
    idKey: context.idKey,
    row,
    rowId: readRowId(row, context.idKey),
    openView: defaults.openView,
    ...(defaults.openEdit ? { openEdit: defaults.openEdit } : {}),
    ...(defaults.copyRow ? { copyRow: defaults.copyRow } : {}),
    ...(defaults.openDelete ? { openDelete: defaults.openDelete } : {}),
    open: (options) => {
      if (options.type === 'custom') {
        context.openComponent(options.component);
      } else {
        handlerMap[options.type]?.(options.row);
      }
    },
  });

  // Owner defaults and plugin ordering have already been resolved. Only render
  // the merged array; restoring defaults here would undo explicit hiding.
  const items = actions.filter((item) => !item.hidden);
  const handlerMap: Record<string, ((row: T) => void) | undefined> = {
    view: defaults.openView,
    edit: defaults.openEdit,
    copy: defaults.copyRow,
    delete: defaults.openDelete,
  };
  const visibleMap: Record<string, boolean> = {
    view: true,
    edit: !!defaults.openEdit,
    copy: !!defaults.copyRow,
    delete: !!defaults.openDelete,
  };
  const variantMap: Record<string, 'destructive' | undefined> = { delete: 'destructive' };

  return items.flatMap((item): ResolvedActionItem<T>[] => {
    if (item.type === 'custom') {
      return [
        {
          label: item.label,
          onClick: item.onClick,
          component: item.component,
          getContext,
          separator: item.separator,
          variant: item.variant,
        },
      ];
    }
    if (!visibleMap[item.type]) return [];
    const handler = item.onClick ?? handlerMap[item.type];
    if (!handler) return [];
    return [
      {
        label: item.label ?? rowActionsLocale[item.type as keyof typeof rowActionsLocale],
        onClick: handler,
        separator: item.separator,
        variant: variantMap[item.type],
      },
    ];
  });
}

/**
 * AutoCrudTable 组件
 *
 * 高级 CRUD 表格组件，封装了完整的增删改查流程
 */
export function AutoCrudTable<TSchema extends z.ZodObject<z.ZodRawShape>>({
  id,
  title,
  description,
  schema,
  resource,
  fields,
  table: tableConfig,
  form: formConfig,
  view: viewConfig,
  permissions,
  actions: actionItems,
  toolbar,
  toolbarActions,
  locale: localeProp,
  onCreate,
  onExport,
}: AutoCrudTableProps<TSchema>) {
  const services = useAutoCrudConfig();
  const viewsEnabled = tableConfig?.views ?? false;
  if (viewsEnabled && !id)
    throw new Error('Saved views require a stable AutoCrudTable id');
  const locale = React.useMemo(() => resolveLocale(localeProp), [localeProp]);
  const getPagination = React.useCallback(
    () => (id ? tablePagination.get(id) : undefined),
    [id],
  );
  const registeredPagination = React.useSyncExternalStore(
    tablePagination.subscribe,
    getPagination,
    getPagination,
  );
  const pagination = tableConfig?.pagination ?? registeredPagination;
  const paginationOptions = React.useMemo(
    () => ({
      locale: locale.pagination,
      pageJumpLabel: locale.pagination?.pageJump,
      ...pagination,
    }),
    [pagination, locale.pagination],
  );
  const resolvedSchema = resource.schema ?? schema;
  const queryKeys = tableConfig?.queryKeys ?? resource.queryKeys;
  const resolvedFields = React.useMemo<Fields>(
    () =>
      applyResourceTablePresentation(
        mergeFields(resource.fields, fields),
        resource.fields,
      ) ?? {},
    [fields, resource.fields],
  );

  // 解析权限配置（默认全部允许）
  const can = {
    create: permissions?.can?.create ?? true,
    update: permissions?.can?.update ?? true,
    delete: permissions?.can?.delete ?? true,
    export: permissions?.can?.export ?? true,
    import: permissions?.can?.import ?? true,
  };
  const denyFields = permissions?.deny;

  // 从 resource.handlers 自动检测 import/export 能力
  const canImport = can.import && !!resource.handlers.import;
  // 导出：只要权限允许就显示按钮（选中导出始终可用，全量导出需要 handlers.export）
  const canExport = can.export;

  // Import dialog state
  const [importOpen, setImportOpen] = React.useState(false);
  const resourceIdKey = resource.idKey ?? 'id';
  const modal = resource.modal;
  const deleteTarget =
    modal.selected && (readRowId(modal.selected, resourceIdKey) ?? modal.selected);
  const deleteRequest = React.useRef<{
    target: typeof deleteTarget;
    modal: typeof modal;
  } | null>(null);
  const [deletePhase, setDeletePhase] = React.useState<'idle' | 'pending' | 'settled'>(
    'idle',
  );
  const deleting = deletePhase !== 'idle' || resource.mutations.isDeleting;

  // Read the committed modal state after a handler has had a chance to open another dialog.
  React.useEffect(() => {
    if (deletePhase !== 'settled' || !deleteRequest.current) return;
    const submitted = deleteRequest.current;
    deleteRequest.current = null;
    setDeletePhase('idle');
    if (
      modal.deleteOpen &&
      submitted.target === deleteTarget &&
      submitted.modal.viewOpen === modal.viewOpen &&
      submitted.modal.editOpen === modal.editOpen &&
      submitted.modal.createOpen === modal.createOpen
    ) {
      resource.handlers.closeModals();
    }
  }, [deletePhase, deleteTarget, modal, resource.handlers]);

  const confirmDelete = async () => {
    if (deleteRequest.current || deleting) return;
    deleteRequest.current = { target: deleteTarget, modal };
    setDeletePhase('pending');
    try {
      await resource.handlers.confirmDelete();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : String(error));
    } finally {
      setDeletePhase('settled');
    }
  };

  const [selectedRows, setSelectedRows] = React.useState<z.output<TSchema>[]>([]);
  const [exporting, setExporting] = React.useState(false);
  const exportBusyRef = React.useRef(false);
  const exportTableRef = React.useRef<Table<z.output<TSchema>> | null>(null);
  const getSelectedRowsRef = React.useRef<(() => z.output<TSchema>[]) | null>(null);
  const dynamicFilterOptions = useDynamicFilterOptions(resolvedFields);
  const filterOnly = React.useMemo(
    () =>
      Object.entries(resolvedFields)
        .filter(
          ([key, config]) =>
            config.table === false &&
            config.filter &&
            config.hidden !== true &&
            !denyFields?.includes(key) &&
            !tableConfig?.hidden?.includes(key) &&
            tableConfig?.overrides?.[key]?.hidden !== true,
        )
        .map(([key]) => key),
    [resolvedFields, denyFields, tableConfig?.hidden, tableConfig?.overrides],
  );
  const hiddenColumns = React.useMemo(
    () =>
      buildHiddenColumns(
        resolvedFields,
        tableConfig?.hidden,
        denyFields,
        tableConfig?.overrides,
      ),
    [resolvedFields, tableConfig?.hidden, denyFields, tableConfig?.overrides],
  );
  const excludedColumns = React.useMemo(
    () => hiddenColumns.filter((key) => !filterOnly.includes(key)),
    [hiddenColumns, filterOnly],
  );
  const dynamicResolveOptions = useDynamicResolveOptions(
    resolvedFields,
    resource.tableData.data as readonly Record<string, unknown>[],
    hiddenColumns,
  );
  const tagFields = React.useMemo(
    () =>
      Object.entries(resolvedFields)
        .filter(
          ([field, config]) =>
            config.tags && !config.hidden && !denyFields?.includes(field),
        )
        .map(([field, config]) => {
          const label = config.label ?? humanize(field);
          return {
            field,
            actionId: `tags:${field}`,
            label: locale.tagAssignment?.(label) ?? `${locale.rowActions.edit} ${label}`,
          };
        }),
    [resolvedFields, denyFields, locale],
  );
  if (tagFields.length && (!id || !services?.tagService)) {
    throw new Error('Tag fields require a CRUD id and AutoCrudProvider.tagService');
  }
  const [tagAssignment, setTagAssignment] = React.useState<Pick<
    TagAssignmentProps,
    'resourceId' | 'field' | 'title' | 'entities'
  > | null>(null);
  const canAssignTags = can.update && Boolean(services?.tagService?.assign);
  const tagAssignmentVisible =
    canAssignTags &&
    tagAssignment?.resourceId === id &&
    tagFields.some(({ field }) => field === tagAssignment?.field);
  React.useEffect(() => {
    if (!tagAssignmentVisible) setTagAssignment(null);
  }, [tagAssignmentVisible]);
  const openTagAssignment = React.useCallback(
    (field: string, dialogTitle: string, rows: z.output<TSchema>[]) => {
      if (!id || !canAssignTags || !rows.length) return;
      const entities: TagAssignmentProps['entities'] = [];
      for (const row of rows) {
        const rowId = readRowId(row, resourceIdKey);
        const tagIds = (row as Record<string, unknown>)[field] ?? [];
        if (
          !rowId ||
          !Array.isArray(tagIds) ||
          !tagIds.every((tagId): tagId is string => typeof tagId === 'string')
        ) {
          toast.error('Tag assignment requires a record id and an array of tag ids');
          return;
        }
        entities.push({ id: rowId, tagIds: [...tagIds] });
      }
      setTagAssignment({
        resourceId: id,
        field,
        title: dialogTitle,
        entities,
      });
    },
    [id, canAssignTags, resourceIdKey],
  );
  const actionRegistryVersion = useCrudActionsVersion();
  const unifiedActions = React.useMemo<AutoCrudActionsConfig<z.output<TSchema>>>(() => {
    if (isUnifiedActionsConfig<z.output<TSchema>>(actionItems)) {
      return actionItems;
    }

    return { row: actionItems };
  }, [actionItems]);
  const ownerToolbarConfig = unifiedActions.toolbar ?? toolbar ?? toolbarActions;
  const ownerRowConfig = unifiedActions.row;
  const ownerBatchConfig = unifiedActions.batch ?? tableConfig?.batchActions;
  const ownerToolbarActions = React.useMemo(
    () => resolveOwnerToolbarActions(ownerToolbarConfig),
    [ownerToolbarConfig],
  );
  const ownerRowActions = React.useMemo(
    () => [
      ...resolveOwnerRowActions(ownerRowConfig),
      ...(canAssignTags
        ? tagFields.map(
            ({ field, actionId, label }): RowCustomActionItem<z.output<TSchema>> => ({
              type: 'custom',
              id: actionId,
              label,
              onClick: (row) => openTagAssignment(field, label, [row]),
            }),
          )
        : []),
    ],
    [ownerRowConfig, canAssignTags, tagFields, openTagAssignment],
  );
  const ownerBatchActions = React.useMemo(
    () => [
      ...resolveOwnerBatchActions(ownerBatchConfig),
      ...(canAssignTags
        ? tagFields.map(
            ({ field, actionId, label }): BatchActionItem<z.output<TSchema>> => ({
              type: 'custom',
              id: actionId,
              label,
              onClick: (rows) => openTagAssignment(field, label, rows),
            }),
          )
        : []),
    ],
    [ownerBatchConfig, canAssignTags, tagFields, openTagAssignment],
  );
  const registryToolbarActions = React.useMemo(
    () => crudActions.resolve<ToolbarActionItem>(id, 'toolbar', ownerToolbarActions),
    [id, ownerToolbarActions, actionRegistryVersion],
  );
  const registryRowActions = React.useMemo(
    () =>
      crudActions.resolve<RowActionItem<z.output<TSchema>>>(id, 'row', ownerRowActions),
    [id, ownerRowActions, actionRegistryVersion],
  );
  const preserveBatchIds = tableConfig?.additionalSelection !== undefined;
  const registryBatchActions = React.useMemo(
    () =>
      crudActions.resolve<BatchActionItem<z.output<TSchema>>>(
        id,
        'batch',
        ownerBatchActions,
        { preserveIds: preserveBatchIds },
      ),
    [id, ownerBatchActions, actionRegistryVersion, preserveBatchIds],
  );
  const selectedCount = selectedRows.length;
  const selectedRowIds = React.useMemo(
    () => readRowIds(selectedRows, resourceIdKey),
    [selectedRows, resourceIdKey],
  );
  const rowIds = React.useMemo(
    () => readRowIds(resource.tableData.data, resourceIdKey),
    [resource.tableData.data, resourceIdKey],
  );
  const handleSelectedRowsChange = React.useCallback(
    (rows: z.output<TSchema>[]) => {
      setSelectedRows((currentRows) =>
        haveSameRowSelection(currentRows, rows, resourceIdKey) ? currentRows : rows,
      );
    },
    [resourceIdKey],
  );
  const ownerRefreshAction = React.useMemo(
    () => readToolbarAction(ownerToolbarActions, 'refresh'),
    [ownerToolbarActions],
  );
  const ownerImportAction = React.useMemo(
    () => readToolbarAction(ownerToolbarActions, 'import'),
    [ownerToolbarActions],
  );
  const ownerExportAction = React.useMemo(
    () => readToolbarAction(ownerToolbarActions, 'export'),
    [ownerToolbarActions],
  );
  const ownerCreateAction = React.useMemo(
    () => readToolbarAction(ownerToolbarActions, 'create'),
    [ownerToolbarActions],
  );

  // 从 schema 提取可导入的列名（排除 deny 字段）
  const importColumns = React.useMemo(() => {
    const shape = resolvedSchema.shape;
    const denySet = new Set([...DEFAULT_IMPORT_MANAGED_FIELDS, ...(denyFields ?? [])]);
    return Object.keys(shape).filter((key) => !denySet.has(key));
  }, [resolvedSchema, denyFields]);

  // 导出处理（支持选中/筛选两种模式）
  const handleExport = React.useCallback(
    async (mode: ExportMode) => {
      if (onExport) {
        if (exportBusyRef.current || !exportTableRef.current) return;
        exportBusyRef.current = true;
        setExporting(true);
        try {
          // Capture order, visibility and localized labels before fetching any rows.
          const denied = new Set(denyFields);
          const columns = getVisibleExportColumns(exportTableRef.current, denyFields);
          const rows =
            mode === 'selected'
              ? getSelectedRowsRef.current?.()
              : await resource.handlers.export?.();
          if (!rows || (mode === 'selected' && rows.length === 0)) return;
          await onExport({
            mode,
            rows: denied.size
              ? rows.map((row) =>
                  Object.fromEntries(
                    Object.entries(row).filter(([key]) => !denied.has(key)),
                  ),
                )
              : rows,
            columns,
          });
        } finally {
          exportBusyRef.current = false;
          setExporting(false);
        }
        return;
      }
      const filename = title ?? 'export';
      const excludeColumns = denyFields;

      if (mode === 'selected') {
        // 导出选中行（纯客户端，不需要 exportFetcher）
        const selectedRows = getSelectedRowsRef.current?.();
        if (!selectedRows || selectedRows.length === 0) return;
        exportAllToCSV(
          selectedRows.map((row) => formatExportRow(row, resolvedFields)),
          { filename, excludeColumns },
        );
      } else {
        // 导出筛选结果（通过服务端 export 接口获取）
        if (!resource.handlers.export) return;
        const data = await resource.handlers.export();
        exportAllToCSV(
          data.map((row) => formatExportRow(row, resolvedFields)),
          { filename, excludeColumns },
        );
      }
    },
    [resource.handlers.export, title, denyFields, resolvedFields, onExport],
  );

  // 导出按钮点击：根据选中状态智能判断导出模式
  const handleExportClick = React.useCallback(async () => {
    const mode: ExportMode = selectedCount > 0 ? 'selected' : 'filtered';
    if (onExport) return handleExport(mode);
    setExporting(true);
    try {
      await handleExport(mode);
    } finally {
      setExporting(false);
    }
  }, [selectedCount, handleExport, onExport]);
  const exportBatchActions = React.useMemo(() => {
    if (onExport) {
      return registryBatchActions.map((action) =>
        action.type === 'export' && action.onClick === undefined && !action.component
          ? {
              ...action,
              onClick: () => {
                void handleExport('selected').catch(reportExportError);
              },
            }
          : action,
      );
    }
    if (!Object.values(resolvedFields).some((field) => field.format)) {
      return registryBatchActions;
    }
    return registryBatchActions.map((action) => {
      if (
        action.type !== 'export' ||
        action.onClick !== undefined ||
        Boolean(action.component)
      )
        return action;
      return {
        ...action,
        onClick: (_rows, { table }) => {
          const headers = getExportColumnIds(table).filter(
            (key) => key !== 'select' && key !== 'actions' && !denyFields?.includes(key),
          );
          const data = getSelectedTableRows(table).map((row) =>
            formatExportRow(
              row.original,
              resolvedFields,
              Object.fromEntries(headers.map((key) => [key, row.getValue(key)])),
            ),
          );
          exportAllToCSV(data, { filename: 'table', headers });
        },
      } satisfies BatchActionItem<z.output<TSchema>>;
    });
  }, [registryBatchActions, resolvedFields, denyFields, onExport, handleExport]);
  const toolbarRefresh = React.useMemo<AutoCrudToolbarContext['refresh']>(() => {
    const refresh = ownerRefreshAction?.onClick ?? resource.handlers.refresh;
    if (!refresh) return undefined;

    return async () => refresh();
  }, [ownerRefreshAction?.onClick, resource.handlers.refresh]);
  const toolbarOpenImport = React.useMemo<AutoCrudToolbarContext['openImport']>(() => {
    if (!canImport) return undefined;
    return ownerImportAction?.onClick ?? (() => setImportOpen(true));
  }, [canImport, ownerImportAction?.onClick]);
  const toolbarExportData = React.useMemo<AutoCrudToolbarContext['exportData']>(() => {
    if (!canExport) return undefined;
    const exportData = ownerExportAction?.onClick ?? handleExportClick;
    return async () => exportData();
  }, [canExport, handleExportClick, ownerExportAction?.onClick]);
  const toolbarOpenCreate = React.useMemo<AutoCrudToolbarContext['openCreate']>(() => {
    if (!can.create) return undefined;
    return ownerCreateAction?.onClick ?? onCreate ?? resource.handlers.openCreate;
  }, [can.create, onCreate, ownerCreateAction?.onClick, resource.handlers.openCreate]);
  const toolbarContext = React.useMemo<AutoCrudToolbarContext>(
    () => ({
      crudId: id ?? '',
      idKey: resourceIdKey,
      rowIds,
      selectedRowIds,
      selectedCount,
      isRefreshing: resource.tableData.isFetching,
      isExporting: exporting,
      ...(toolbarRefresh ? { refresh: toolbarRefresh } : {}),
      ...(toolbarOpenImport ? { openImport: toolbarOpenImport } : {}),
      ...(toolbarExportData ? { exportData: toolbarExportData } : {}),
      ...(toolbarOpenCreate ? { openCreate: toolbarOpenCreate } : {}),
    }),
    [
      id,
      resourceIdKey,
      rowIds,
      selectedRowIds,
      selectedCount,
      resource.tableData.isFetching,
      exporting,
      toolbarRefresh,
      toolbarOpenImport,
      toolbarExportData,
      toolbarOpenCreate,
    ],
  );
  const resolvedToolbarActions = resolveToolbarActionsWithResolver(
    id,
    registryToolbarActions,
    toolbarContext,
  );

  // 构建表格和表单的 overrides（memoized）
  const { tableOverrides, detailTableOverrides } = React.useMemo(() => {
    const presentationOverrides = mergeTableOverrides(
      buildTableOverrides(
        resolvedFields,
        tableConfig?.overrides,
        dynamicFilterOptions,
        dynamicResolveOptions,
      ),
      buildCapabilityTableOverrides(resolvedSchema, resource.capabilities),
    );
    const formattedOverrides: ColumnOverrides<Record<string, unknown>> = {
      ...presentationOverrides,
    };
    for (const [key, config] of Object.entries(resolvedFields)) {
      const override = formattedOverrides[key];
      // Custom cells own their rendering. Keep detail defaults separate from list defaults.
      if (config.format && override?.cell === undefined && resolvedSchema.shape[key]) {
        const { type } = parseZodField(resolvedSchema.shape[key] as z.ZodType);
        formattedOverrides[key] = {
          ...override,
          cell: memoCell<Record<string, unknown>>((context) => {
            const value = context.getValue();
            return (
              config.format?.(value, { row: context.row.original, target: 'display' }) ??
              renderCell(value, type, context.column.columnDef.meta?.options)
            );
          }),
        };
      }
    }
    for (const [field, config] of Object.entries(resolvedFields)) {
      if (
        (!config.tags && (!config.filter || config.filter.variant !== 'tags')) ||
        formattedOverrides[field]?.cell
      )
        continue;
      formattedOverrides[field] = {
        ...formattedOverrides[field],
        enableSorting: formattedOverrides[field]?.enableSorting ?? false,
        cell: ({ row }) => (
          <TagCell
            field={field}
            ids={
              Array.isArray(row.original[field]) ? (row.original[field] as string[]) : []
            }
          />
        ),
      };
    }
    return {
      tableOverrides: formattedOverrides,
      detailTableOverrides: presentationOverrides,
    };
  }, [
    resolvedFields,
    tableConfig?.overrides,
    dynamicFilterOptions,
    dynamicResolveOptions,
    resolvedSchema,
    resource.capabilities,
  ]);
  const defaultSort = React.useMemo(
    () =>
      resource.defaultSort ??
      tableConfig?.defaultSort ??
      getDefaultSortingForSchema(resolvedSchema),
    [resource.defaultSort, resolvedSchema, tableConfig?.defaultSort],
  );
  // Critical #2: 传入 denyFields 到表单 overrides
  const formOverrides = React.useMemo(
    () => buildFormOverrides(resolvedFields, formConfig?.overrides, denyFields),
    [resolvedFields, formConfig?.overrides, denyFields],
  );
  const searchConfig = React.useMemo(() => {
    const tableSearch = tableConfig?.search;
    const searchCapability = resource.capabilities?.search;

    if (tableSearch === false) return false;
    if (searchCapability) {
      if (!searchCapability.enabled) return false;
      if (tableSearch && typeof tableSearch === 'object') return tableSearch;
      return true;
    }
    if (tableSearch && typeof tableSearch === 'object') return tableSearch;
    if (tableSearch === true) return true;
    return Object.values(resolvedFields).some((field) => field?.search === true)
      ? true
      : false;
  }, [resolvedFields, resource.capabilities?.search, tableConfig?.search]);
  const batchSearch = React.useMemo<AutoTableProps<TSchema>['batchSearch']>(() => {
    if (
      !resource.batchSearch ||
      !resource.filterState ||
      resource.metadataPending ||
      tableConfig?.batchSearch === false ||
      tableConfig?.search === false ||
      resource.capabilities?.filters?.enabled === false
    )
      return undefined;
    const { fields: allowed } = resource.capabilities?.filters ?? {};
    const batchSearchFields = Object.entries(resolvedFields).flatMap(([key, field]) => {
      const { filter } = field;
      const fieldSchema = resolvedSchema.shape[key] as z.ZodType | undefined;
      if (
        !filter ||
        !filter.batch ||
        filter.enabled === false ||
        filter.hidden ||
        field.hidden ||
        denyFields?.includes(key) ||
        excludedColumns.includes(key) ||
        (allowed && !allowed.includes(key)) ||
        !fieldSchema
      )
        return [];
      const { type } = parseZodField(fieldSchema);
      return type === 'string' || type === 'number'
        ? [{ id: key, label: field.label ?? humanize(key) }]
        : [];
    });
    if (!batchSearchFields.length) return undefined;
    return {
      ...resource.batchSearch,
      ...tableConfig?.batchSearch,
      fields: batchSearchFields,
      locale: locale.batchSearch,
    };
  }, [
    resource.batchSearch,
    resource.filterState,
    resource.metadataPending,
    resource.capabilities?.filters,
    resolvedFields,
    resolvedSchema,
    denyFields,
    excludedColumns,
    tableConfig?.batchSearch,
    tableConfig?.search,
    locale.batchSearch,
  ]);
  const batchFilter = resource.batchSearch?.filter;
  const changeBatchFilter = resource.batchSearch?.onFilterChange;
  React.useEffect(() => {
    if (
      batchFilter &&
      !batchSearch?.fields.some((field) => field.id === batchFilter.id)
    ) {
      changeBatchFilter?.(null);
    }
  }, [batchFilter, batchSearch?.fields, changeBatchFilter]);
  const batchFields = React.useMemo(
    () =>
      buildBatchUpdateFields(resolvedSchema, tableConfig?.batchFields, resolvedFields),
    [resolvedSchema, tableConfig?.batchFields, resolvedFields],
  );
  const formInitialValues = React.useMemo(() => {
    return resource.modal.createOpen
      ? (resource.modal.copySource ?? undefined)
      : (resource.modal.selected ?? undefined);
  }, [resource.modal.createOpen, resource.modal.copySource, resource.modal.selected]);
  const rowActionDefaults = React.useMemo(
    () => ({
      openView: resource.handlers.openView,
      openEdit: can.update ? resource.handlers.openEdit : undefined,
      copyRow: can.create ? resource.handlers.copyRow : undefined,
      openDelete: can.delete ? resource.handlers.openDelete : undefined,
    }),
    [
      can.create,
      can.delete,
      can.update,
      resource.handlers.copyRow,
      resource.handlers.openDelete,
      resource.handlers.openEdit,
      resource.handlers.openView,
    ],
  );
  const { openComponent, dialog: rowActionDialog } = useRowActionDialog();
  const tableRowActions = React.useMemo(
    () =>
      resolveActions(registryRowActions, rowActionDefaults, locale.rowActions, {
        crudId: id ?? '',
        idKey: resourceIdKey,
        openComponent,
      }),
    [
      id,
      locale.rowActions,
      registryRowActions,
      resourceIdKey,
      rowActionDefaults,
      openComponent,
    ],
  );

  const normalizedToolbarActions =
    resolvedToolbarActions.length > 0
      ? resolveOwnerToolbarActions(resolvedToolbarActions)
      : [];

  const renderBuiltinButton = (
    type: ToolbarBuiltinActionType,
    overrides?: { onClick?: () => void; label?: string },
  ): React.ReactNode => {
    if (type === 'refresh') {
      const onRefresh = overrides?.onClick ?? toolbarRefresh;
      const label = overrides?.label ?? locale.toolbar.refresh;
      if (!onRefresh) return null;
      return (
        <Button
          key="refresh"
          variant="outline"
          size="icon-sm"
          aria-label={label}
          title={label}
          onClick={onRefresh}
          disabled={resource.tableData.isFetching}
        >
          <RefreshCw
            className={resource.tableData.isFetching ? 'h-4 w-4 animate-spin' : 'h-4 w-4'}
          />
        </Button>
      );
    }
    if (type === 'import' && canImport) {
      return (
        <Button
          key="import"
          variant="outline"
          size="sm"
          onClick={overrides?.onClick ?? toolbarOpenImport}
        >
          <Download className="mr-2 h-4 w-4" />
          {overrides?.label ?? locale.toolbar.import}
        </Button>
      );
    }
    if (type === 'export' && canExport) {
      return (
        <Button
          key="export"
          variant="outline"
          size="sm"
          onClick={
            overrides?.onClick ??
            (!ownerExportAction?.onClick
              ? () => {
                  void toolbarExportData?.().catch(reportExportError);
                }
              : toolbarExportData)
          }
          disabled={exporting || (selectedCount === 0 && !resource.handlers.export)}
        >
          {exporting ? (
            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          ) : (
            <Upload className="mr-2 h-4 w-4" />
          )}
          {overrides?.label ??
            (selectedCount > 0
              ? locale.toolbar.exportSelected(selectedCount)
              : locale.toolbar.export)}
        </Button>
      );
    }
    if (type === 'create' && can.create) {
      return (
        <Button key="create" onClick={overrides?.onClick ?? toolbarOpenCreate}>
          {overrides?.label ?? locale.toolbar.create}
        </Button>
      );
    }
    return null;
  };
  const renderToolbarComponent = (component: ActionComponent<AutoCrudToolbarContext>) =>
    typeof component === 'function' ? component(toolbarContext) : component;

  const renderToolbarAction = (
    action: ToolbarActionItem,
    index: number,
  ): React.ReactNode => {
    if (action.type === 'custom') {
      return (
        <React.Fragment key={`custom-${index}`}>
          {renderToolbarComponent(action.component)}
        </React.Fragment>
      );
    }
    const builtinVisible = (() => {
      switch (action.type) {
        case 'refresh':
          return !!(resource.handlers.refresh || action.onClick || action.component);
        case 'import':
          return canImport;
        case 'export':
          return canExport;
        case 'create':
          return can.create;
      }
    })();
    if (!builtinVisible) {
      return null;
    }
    // 内置项：支持完全替换组件
    if (action.component) {
      return (
        <React.Fragment key={action.type}>
          {renderToolbarComponent(action.component)}
        </React.Fragment>
      );
    }
    // 内置项：复用工厂函数，传入用户覆盖
    return renderBuiltinButton(action.type, {
      onClick: action.onClick,
      label: action.label,
    });
  };
  const toolbarNodes = normalizedToolbarActions
    .filter((action) => action.type !== 'refresh')
    .map(renderToolbarAction)
    .filter((node) => node !== null);
  const refreshNodes = normalizedToolbarActions
    .filter((action) => action.type === 'refresh')
    .map(renderToolbarAction);
  const views: ResolvedSavedViewsConfig | false = viewsEnabled
    ? {
        ...(typeof viewsEnabled === 'object' ? viewsEnabled : {}),
        locale: locale.savedViews,
        countSource: resource.tableData.countSource,
        sortCapability: resource.capabilities?.sort,
        fieldsReady:
          !resource.metadataPending &&
          (typeof viewsEnabled !== 'object' || viewsEnabled.fieldsReady !== false),
      }
    : false;

  const { isLoading, isFetching } = resource.tableData;
  let loadingContent: React.ReactNode;
  if (tableConfig?.renderLoading && (isLoading || isFetching)) {
    const content = tableConfig.renderLoading(isLoading ? 'initial' : 'refresh');
    loadingContent = content === false || content === undefined ? null : content;
  }

  return (
    <CrudResourceContext.Provider value={id}>
      <div className="space-y-4">
        {/* Header */}
        {(title || description) && (
          <div className="space-y-2">
            {title && <h2 className="text-2xl font-bold tracking-tight">{title}</h2>}
            {description && <p className="text-muted-foreground">{description}</p>}
          </div>
        )}

        {/* Toolbar */}
        {toolbarNodes.length > 0 && (
          <div className="flex items-center justify-end gap-4">
            <div className="flex items-center gap-2">{toolbarNodes}</div>
          </div>
        )}

        {/* Table */}
        <AutoTable
          resourceId={id}
          views={views}
          data={resource.tableData.data}
          schema={resolvedSchema as TSchema}
          pageCount={resource.tableData.pageCount}
          pagination={paginationOptions}
          {...(resource.tableData.total !== undefined
            ? { total: resource.tableData.total }
            : {})}
          queryKeys={queryKeys}
          sortState={
            (queryKeys?.sort ?? 'sort') === (resource.queryKeys?.sort ?? 'sort')
              ? resource.sortState
              : undefined
          }
          enableRowSelection={tableConfig?.enableRowSelection}
          selectionColumn={tableConfig?.selectionColumn}
          additionalSelection={tableConfig?.additionalSelection}
          initialColumnVisibility={tableConfig?.initialColumnVisibility}
          getRowId={tableConfig?.getRowId}
          idKey={resourceIdKey}
          selectionScope={resource.tableData.selectionScope}
          loadingContent={loadingContent}
          pagePending={
            resource.tableData.isLoading ||
            resource.tableData.isPlaceholderData ||
            (Boolean(resource.tableData.error) && resource.tableData.data.length === 0)
          }
          expandedRow={tableConfig?.expandedRow}
          rowFooter={tableConfig?.rowFooter}
          defaultExpanded={tableConfig?.defaultExpanded}
          overrides={tableOverrides as any}
          classNames={tableConfig?.classNames}
          exclude={excludedColumns as any}
          filterOnly={filterOnly}
          filterMode={tableConfig?.filterModes}
          search={searchConfig}
          batchSearch={batchSearch}
          filterState={batchSearch ? resource.filterState : undefined}
          toolbarExtra={refreshNodes}
          locale={locale.tableControls}
          actionBarLocale={locale.actionBar}
          actions={tableRowActions}
          onDeleteSelected={can.delete ? resource.handlers.deleteMany : undefined}
          onUpdateSelected={can.update ? resource.handlers.updateMany : undefined}
          batchUpdateFields={can.update ? batchFields : undefined}
          actionBarActions={exportBatchActions}
          deleteConfirmation={locale.bulkDeleteModal}
          enableExport={canExport}
          showDefaultExport={false}
          initialSorting={defaultSort}
          onSelectedRowsChange={handleSelectedRowsChange}
          getSelectedRows={getSelectedRowsRef}
          {...(onExport ? { exportTableRef } : {})}
        />

        {/* Custom row dialogs outlive their source menu and row. */}
        {rowActionDialog}
        {tagAssignmentVisible && tagAssignment && (
          <TagAssignment
            {...tagAssignment}
            open
            onOpenChange={(open) => {
              if (!open) setTagAssignment(null);
            }}
            onSaved={resource.handlers.refresh}
          />
        )}

        {/* Modals */}
        {/* Create/Edit Modal */}
        <CrudFormModal
          open={resource.modal.createOpen || resource.modal.editOpen}
          onOpenChange={(open) => !open && resource.handlers.closeModals()}
          mode={resource.modal.createOpen ? 'create' : 'edit'}
          schema={resolvedSchema}
          initialValues={formInitialValues}
          onSubmit={(values) => {
            if (resource.modal.createOpen) {
              resource.handlers.submitCreate(values as z.output<TSchema>);
            } else {
              resource.handlers.submitUpdate(values as z.output<TSchema>);
            }
          }}
          loading={resource.mutations.isCreating || resource.mutations.isUpdating}
          variant={resource.modal.variant}
          overrides={formOverrides}
          scope={formConfig?.scope}
          locale={locale.formModal}
          gridColumns={formConfig?.columns}
          labelAlign={formConfig?.labelAlign}
          labelWidth={formConfig?.labelWidth}
          className={formConfig?.className}
        />

        {/* View Modal */}
        <ViewModal
          open={resource.modal.viewOpen}
          onOpenChange={(open) => !open && resource.handlers.closeModals()}
          variant={resource.modal.variant}
          data={resource.modal.selected}
          schema={resolvedSchema as TSchema}
          fields={resolvedFields}
          dynamicOptions={dynamicFilterOptions.labelOptionsByField}
          denyFields={denyFields}
          locale={locale}
          tableOverrides={detailTableOverrides as ColumnOverrides<z.output<TSchema>>}
          view={viewConfig}
          form={formConfig}
        />

        {/* Delete Confirmation */}
        <AlertDialog
          open={resource.modal.deleteOpen}
          onOpenChange={(open) => {
            if (!open && !deleteRequest.current && !deleting)
              resource.handlers.closeModals();
          }}
        >
          <AlertDialogContent aria-busy={deleting}>
            <AlertDialogHeader>
              <AlertDialogTitle>{locale.deleteModal.title}</AlertDialogTitle>
              <AlertDialogDescription>
                {locale.deleteModal.description}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={deleting}>
                {locale.deleteModal.cancel}
              </AlertDialogCancel>
              <AlertDialogAction
                onClick={(event) => {
                  event.preventDefault();
                  void confirmDelete();
                }}
                disabled={deleting}
              >
                {deleting && (
                  <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" />
                )}
                {deleting ? locale.deleteModal.confirming : locale.deleteModal.confirm}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Import Dialog */}
        {canImport && resource.handlers.import && (
          <ImportDialog
            open={importOpen}
            onOpenChange={setImportOpen}
            onImport={resource.handlers.import}
            columns={importColumns}
            fields={resolvedFields}
            locale={locale.importDialog}
          />
        )}
      </div>
    </CrudResourceContext.Provider>
  );
}

/** Allows consumers to coordinate an upgrade when AutoCrud is shared by the host. */
AutoCrudTable.supportsAdditionalSelection = true;
