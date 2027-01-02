'use client';

import type {
  ColumnDef,
  Row,
  Table,
  TableOptions,
  VisibilityState,
} from '@tanstack/react-table';
import type {
  AdditionalSelection,
  BatchActionConfig,
  BatchDeleteConfirmation,
  BatchUpdateField,
} from './auto-table-action-bar';
import type { BatchSearchLocale } from '@/i18n/batch-search';
import { getExpandedRowModel } from '@tanstack/react-table';
import { z } from 'zod';
import { SavedViews, type SavedViewsConfig } from './saved-views';
import { CrudResourceContext } from './auto-crud-provider';
import type { TablePaginationOptions } from '@/types/data-table';
import {
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ChevronRightIcon,
  ChevronsRightIcon,
  CommandIcon,
  FileSpreadsheetIcon,
  ListFilterIcon,
} from 'lucide-react';
import { DataTable, type DataTableProps } from '@/components/data-table/data-table';
import { DataTableFilterList } from '@/components/data-table/data-table-filter-list';
import { DataTableFilterMenu } from '@/components/data-table/data-table-filter-menu';
import { DataTableSortList } from '@/components/data-table/data-table-sort-list';
import { DataTableViewOptions } from '@/components/data-table/data-table-view-options';
import { Button } from '@wordrhyme/shadcn';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@wordrhyme/shadcn';
import { filterSignature, useReadableFilters } from '@/hooks/use-readable-filters';
import { parseAsString, parseAsStringEnum, useQueryState } from '@/hooks/use-url-state';
import { enUSBatchSearch } from '@/i18n/batch-search';
import { enUSTableControls } from '@/i18n/locale';
import { isBatchSearchFilter } from '@/lib/batch-search';
import { getSelectionTotal, readRowId, type RowSelectionScope } from '@/lib/data-table';
import { AutoTableSimpleFilters } from './auto-table-simple-filters';
import { AutoTableSearch } from './auto-table-search';
import { AutoTableActionBar } from './auto-table-action-bar';
import { useDataTable } from '@/hooks/use-data-table';
import type { TableSortState } from '@/hooks/use-sorting';
import {
  createTableSchema,
  createSelectColumn,
  createActionsColumn,
  type ActionsColumnConfig,
} from '@/lib/schema-bridge/zod-to-columns';
import type { TableActionBarLocale, TableControlsLocale } from '@/i18n/locale';
import type {
  BatchSearchConfig,
  BatchSearchField,
  BatchSearchState,
} from '@/lib/batch-search';
import type { ColumnOverrides } from '@/lib/schema-bridge/types';
import type {
  DataTableClassNames,
  QueryKeys,
  TableFilterState,
} from '@/types/data-table';

/** 过滤模式类型 */
export type FilterMode = 'simple' | 'advanced' | 'command';

export interface TableSearchProps extends Pick<
  React.ComponentPropsWithoutRef<'input'>,
  'onCompositionStart' | 'onCompositionEnd'
> {
  value: string;
  onValueChange: (value: string) => void;
  placeholder: string;
  /** Reset pagination when an additional search criterion changes. */
  resetPage: () => void;
  /** Bind to a custom input's double-click or keyboard shortcut. */
  openBatchSearch?: () => void;
  batchSearchHint?: string;
  /** Applied shared filter for an inline search input adornment. */
  batchSearch?: { label: string; onRemove: () => void };
}

export interface TableBatchSearchConfig extends BatchSearchConfig, BatchSearchState {
  fields: BatchSearchField[];
  locale?: BatchSearchLocale;
}

export interface TableSearchConfig {
  placeholder?: string;
  /** Search delay in milliseconds. Defaults to 200; use 0 for immediate queries. */
  debounceMs?: number;
  /** Content before the default input; preserves built-in search and batch controls. */
  prefix?: React.ReactNode;
  /** Replaces the entire search control, including prefix and built-in batch controls. */
  render?: (props: TableSearchProps) => React.ReactNode;
}

const DEFAULT_MODES: FilterMode[] = ['simple', 'advanced', 'command'];

/** 过滤模式配置 */
const filterModeConfig: Record<
  FilterMode,
  { label: string; icon: typeof ListFilterIcon; tooltip: string }
> = {
  simple: {
    label: 'Simple',
    icon: ListFilterIcon,
    tooltip: 'Simple column filters',
  },
  advanced: {
    label: 'Advanced',
    icon: FileSpreadsheetIcon,
    tooltip: 'Airtable-style advanced filters',
  },
  command: {
    label: 'Command',
    icon: CommandIcon,
    tooltip: 'Linear-style command filters',
  },
};

export interface AutoTableProps<T extends z.ZodObject<z.ZodRawShape>> extends Pick<
  DataTableProps<z.infer<T>>,
  'expandedRow' | 'rowFooter' | 'loadingContent'
> {
  /** Stable CRUD identity for saved views and tag services. */
  resourceId?: string;
  /** Disabled by default. Pass true or a config to enable; requires viewStorage and a resourceId. */
  views?: boolean | SavedViewsConfig;
  schema: T;
  data: z.infer<T>[];
  /** Stable row identity; required when expandedRow is provided. */
  getRowId?: TableOptions<z.infer<T>>['getRowId'];
  /** Business key for row selection. Defaults to id; getRowId takes precedence. */
  idKey?: string;
  /** @internal Result set supplied by useAutoCrudResource. */
  selectionScope?: RowSelectionScope<z.infer<T>>;
  /** Displayed rows are loading or belong to a previous request. */
  pagePending?: boolean;
  /** Initially expand all rows. Defaults to false; only applies with expandedRow. */
  defaultExpanded?: boolean;
  pageCount?: number;
  pagination?: TablePaginationOptions;
  /** Total rows matching the current search and filters. */
  total?: number;
  overrides?: ColumnOverrides<z.infer<T>>;
  /** 按元素分组的全局表格类名 */
  classNames?: DataTableClassNames;
  enableRowSelection?: boolean;
  /** Customize the selection column while preserving the table's full-row selection. */
  selectionColumn?: Pick<ColumnDef<z.infer<T>>, 'cell' | 'header'>;
  additionalSelection?: AdditionalSelection;
  /** URL keys shared with useAutoCrudResource. */
  queryKeys?: Partial<QueryKeys>;
  /** Initial visibility; users can still toggle columns in the view options. */
  initialColumnVisibility?: VisibilityState;
  exclude?: (keyof z.infer<T>)[];
  filterOnly?: string[];
  actions?: ActionsColumnConfig<z.infer<T>>;
  /** 自定义固定列配置 */
  pinnedColumns?: {
    left?: string[];
    right?: string[];
  };
  /**
   * 过滤模式配置
   * - 单个值: 只使用该模式，不显示切换按钮
   * - 数组: 第一个为默认值，显示切换按钮
   * 默认: ["simple", "advanced", "command"] (全部显示)
   */
  filterMode?: FilterMode | FilterMode[];
  /** 全局搜索框 */
  search?: boolean | TableSearchConfig;
  /** Controlled batch criteria opened by double-clicking the search input. */
  batchSearch?: TableBatchSearchConfig;
  /** Controlled filter state shared with the resource hook. */
  filterState?: TableFilterState<z.infer<T>>;
  /** Extra table controls rendered between sorting and column visibility. */
  toolbarExtra?: React.ReactNode;
  /** Sorting and column visibility strings. Defaults to English for standalone use. */
  locale?: TableControlsLocale;
  /** 批量删除回调 */
  onDeleteSelected?: (rows: z.infer<T>[]) => void;
  /** 批量更新回调 */
  onUpdateSelected?: (rows: z.infer<T>[], data: Record<string, unknown>) => void;
  /** 批量更新字段配置 */
  batchUpdateFields?: BatchUpdateField[];
  /** 批量操作栏额外按钮 */
  actionBarExtra?: React.ReactNode;
  actionBarLocale?: Partial<TableActionBarLocale>;
  /** 批量悬浮操作配置 */
  actionBarActions?: BatchActionConfig<z.infer<T>>;
  /** 批量删除二次确认文案 */
  deleteConfirmation?: BatchDeleteConfirmation;
  /** 初始排序 */
  initialSorting?: any[];
  /** Sorting owned by the resource that supplies the rows. */
  sortState?: TableSortState;
  /** 是否启用导出功能 (默认 true) */
  enableExport?: boolean;
  /** 未配置批量 actions / 只配置 custom actions 时，是否展示默认导出按钮 */
  showDefaultExport?: boolean;
  /** 选中行数变化回调（用于外层组件获知选中状态） */
  onSelectedCountChange?: (count: number) => void;
  /** 选中行数据变化回调（用于外层组件获知选中行身份变化） */
  onSelectedRowsChange?: (rows: z.infer<T>[]) => void;
  /** @internal Supplies the current table for opt-in export snapshots. */
  exportTableRef?: React.MutableRefObject<Table<z.infer<T>> | null>;
  /** 获取选中行数据的回调（由外层组件调用） */
  getSelectedRows?: React.MutableRefObject<(() => z.infer<T>[]) | null>;
}

export function AutoTable<T extends z.ZodObject<z.ZodRawShape>>({
  resourceId,
  views,
  schema,
  data,
  getRowId,
  idKey = 'id',
  selectionScope,
  pagePending = false,
  loadingContent,
  expandedRow,
  rowFooter,
  defaultExpanded = false,
  pageCount = 1,
  pagination,
  total,
  overrides,
  classNames,
  enableRowSelection = true,
  selectionColumn,
  additionalSelection,
  queryKeys,
  initialColumnVisibility,
  exclude,
  filterOnly,
  actions,
  pinnedColumns,
  filterMode,
  search = false,
  batchSearch,
  filterState,
  toolbarExtra,
  locale = enUSTableControls,
  onDeleteSelected,
  onUpdateSelected,
  batchUpdateFields,
  actionBarExtra,
  actionBarLocale,
  actionBarActions,
  deleteConfirmation,
  initialSorting,
  sortState,
  enableExport = true,
  showDefaultExport = true,
  onSelectedCountChange,
  onSelectedRowsChange,
  getSelectedRows,
  exportTableRef,
}: AutoTableProps<T>) {
  const inheritedResourceId = useContext(CrudResourceContext);
  const activeResourceId = resourceId ?? inheritedResourceId;
  const viewsEnabled = views ?? false;
  if (viewsEnabled && !activeResourceId)
    throw new Error('Saved views require a stable resourceId');

  if (expandedRow && !getRowId) {
    throw new Error('AutoTable requires getRowId when expandedRow is provided.');
  }
  const enableExpansion = !!expandedRow;

  // 解析过滤模式配置，默认显示全部 3 个模式
  const modes = filterMode
    ? Array.isArray(filterMode)
      ? filterMode
      : [filterMode]
    : DEFAULT_MODES;
  const [currentMode, setCurrentMode] = useQueryState(
    'filterMode',
    parseAsStringEnum<FilterMode>(modes).withDefault(modes[0] ?? 'simple'),
  );
  const showToggle = modes.length > 1;
  const searchConfig = search && typeof search === 'object' ? search : {};
  const batchSearchEntryRef = useRef<(() => void) | null>(null);
  const renderFilterValue = useCallback<
    NonNullable<
      import('@tanstack/react-table').TableMeta<z.infer<T>>['renderFilterValue']
    >
  >(
    (filter, props) => {
      if (!batchSearch || !isBatchSearchFilter(filter)) return undefined;
      const field = batchSearch.fields.find((item) => item.id === filter.id);
      const label = (batchSearch.locale ?? enUSBatchSearch).edit(
        field?.label ?? filter.id,
        filter.value.length,
      );
      return (
        <Button
          {...props}
          type="button"
          variant="outline"
          title={label}
          onClick={() => batchSearchEntryRef.current?.()}
        >
          <span className="truncate">{label}</span>
        </Button>
      );
    },
    [batchSearch],
  );
  const clearBatchSearch = useCallback(() => {
    if (batchSearch?.filter) batchSearch.onFilterChange(null);
  }, [batchSearch]);

  // All modes share filters; ordinary values sync to the URL, batch values stay local.
  // 区别只在于 UI 展示方式
  const enableAdvancedFilter = true;
  const { columns, expandColumnId } = useMemo(() => {
    const columnOverrides = Object.assign({}, overrides);
    for (const key of filterOnly ?? []) {
      const field = key as keyof z.infer<T>;
      Object.assign(columnOverrides, {
        [field]: { ...columnOverrides[field], hidden: false },
      });
    }
    const result = createTableSchema(schema, {
      overrides: columnOverrides,
      exclude,
    }).map((column) => {
      const key =
        column.id ?? ('accessorKey' in column ? String(column.accessorKey) : '');
      return filterOnly?.includes(key)
        ? { ...column, enableHiding: false, enableSorting: false }
        : column;
    });
    if (enableRowSelection) {
      const select = createSelectColumn<z.infer<T>>();
      select.header = selectionColumn?.header ?? select.header;
      select.cell = selectionColumn?.cell ?? select.cell;
      result.unshift(select);
    }

    let expandColumnId = 'expand';
    if (enableExpansion) {
      while (
        expandColumnId in schema.shape ||
        result.some((column) => column.id === expandColumnId)
      ) {
        expandColumnId = `_${expandColumnId}`;
      }
      result.unshift({
        id: expandColumnId,
        meta: { autoCrudExpandColumn: true },
        header: ({ table }) => {
          const isAllExpanded = table.getIsAllRowsExpanded();
          const label = isAllExpanded ? '全部折叠' : '全部展开';

          return (
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              aria-label={label}
              title={label}
              aria-expanded={isAllExpanded}
              disabled={!table.getCanSomeRowsExpand()}
              onClick={table.getToggleAllRowsExpandedHandler()}
            >
              <ChevronsRightIcon
                className={isAllExpanded ? 'size-4 rotate-90' : 'size-4'}
              />
            </Button>
          );
        },
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={row.getIsExpanded() ? 'Collapse row' : 'Expand row'}
            aria-expanded={row.getIsExpanded()}
            onClick={row.getToggleExpandedHandler()}
          >
            <ChevronRightIcon
              className={row.getIsExpanded() ? 'size-4 rotate-90' : 'size-4'}
            />
          </Button>
        ),
        enableHiding: false,
        enableSorting: false,
        size: 48,
      });
    }

    // 如果有 actions 配置，添加操作列到表格末尾
    if (actions) {
      result.push(createActionsColumn<z.infer<T>>(actions));
    }

    return { columns: result, expandColumnId };
  }, [
    schema,
    overrides,
    enableRowSelection,
    selectionColumn,
    enableExpansion,
    exclude,
    actions,
    filterOnly,
  ]);

  const stableInitialState = useMemo(
    () => ({
      sorting: initialSorting,
      columnVisibility: initialColumnVisibility,
      expanded: enableExpansion && defaultExpanded ? (true as const) : {},
      columnPinning: pinnedColumns ?? {
        left: [
          ...(enableExpansion ? [expandColumnId] : []),
          ...(enableRowSelection ? ['select'] : []),
        ],
        right: actions ? ['actions'] : [],
      },
    }),
    [
      initialSorting,
      initialColumnVisibility,
      pinnedColumns,
      enableRowSelection,
      enableExpansion,
      defaultExpanded,
      expandColumnId,
      actions,
    ],
  );

  const expandedRowModel = useMemo(() => getExpandedRowModel<z.infer<T>>(), []);
  const resolveRowId = useMemo(() => {
    if (getRowId) return getRowId;
    const anonymousRows = new WeakMap<object, string>();
    let nextId = 0;
    return (record: z.infer<T>) => {
      const key = readRowId(record, idKey);
      if (key !== undefined) return `key:${key}`;
      let id = anonymousRows.get(record);
      if (id === undefined) {
        id = `local:${nextId++}`;
        anonymousRows.set(record, id);
      }
      return id;
    };
  }, [getRowId, idKey]);

  // TanStack keys its row model by the array reference, including when idKey changes.
  const keyedData = useMemo(() => data.slice(), [data, idKey]);
  const { table, shallow, debounceMs, throttleMs } = useDataTable({
    data: keyedData,
    columns,
    queryKeys,
    enableRowSelection: enableRowSelection && !pagePending,
    getRowId: resolveRowId,
    getRowCanExpand: () => enableExpansion,
    getExpandedRowModel: enableExpansion ? expandedRowModel : undefined,
    autoResetExpanded: defaultExpanded ? false : undefined,
    pageCount,
    // Pass undefined to clear the previous count when the total is unknown.
    rowCount: total,
    enableAdvancedFilter,
    initialState: stableInitialState,
    sortState,
    shallow: false,
    clearOnDefault: true,
    meta: { filterState, renderFilterValue },
  });

  useEffect(() => {
    if (!filterOnly?.length) return;
    table.setColumnVisibility((previous) => {
      if (filterOnly.every((key) => previous[key] === false)) return previous;
      return {
        ...previous,
        ...Object.fromEntries(filterOnly.map((key) => [key, false])),
      };
    });
  }, [table, filterOnly]);

  useEffect(() => {
    if (!exportTableRef) return;
    exportTableRef.current = table;
    return () => {
      exportTableRef.current = null;
    };
  }, [table, exportTableRef]);

  const [filters] = useReadableFilters(columns, { state: filterState });
  const [query] = useQueryState('search', parseAsString.withDefault(''));
  const [join] = useQueryState(
    queryKeys?.joinOperator ?? 'joinOperator',
    parseAsString.withDefault('and'),
  );
  const resultSet = useMemo(
    () =>
      selectionScope ??
      JSON.stringify([query.trim(), join, filterSignature(filters), batchSearch?.filter]),
    [selectionScope, query, join, filters, batchSearch?.filter],
  );
  const scope = useMemo(
    () => ({ activeResourceId, idKey, enableRowSelection, resultSet }),
    [activeResourceId, idKey, enableRowSelection, resultSet],
  );
  const [previousScope, setPreviousScope] = useState(scope);
  if (previousScope !== scope) {
    setPreviousScope(scope);
    table.resetRowSelection(true);
  }

  const {
    rowSelection,
    pagination: { pageIndex },
  } = table.getState();
  const pageSelection = table.getFilteredSelectedRowModel().rows;
  const retained = useRef<Row<z.infer<T>>[]>([]);
  // Navigation can render before its response. An unchanged array still belongs to its loaded page.
  const loadedPage = useRef<{ data: typeof data; index: number } | null>(null);
  const loadedIndex =
    loadedPage.current?.data === data ? loadedPage.current.index : pageIndex;
  const allRowsLoaded =
    !pagePending && getSelectionTotal(table, loadedIndex) === data.length;
  const selectedTableRows: Row<z.infer<T>>[] = useMemo(() => {
    if (pagePending) return retained.current.filter((row) => rowSelection[row.id]);
    if (allRowsLoaded || pageSelection.length === Object.keys(rowSelection).length) {
      return pageSelection;
    }
    const rows = new Map<string, Row<z.infer<T>>>();
    for (const row of retained.current) {
      if (rowSelection[row.id] && (getRowId || row.original[idKey] != null)) {
        rows.set(row.id, row);
      }
    }
    for (const row of pageSelection) rows.set(row.id, row);
    return Array.from(rows.values());
  }, [allRowsLoaded, pagePending, pageSelection, rowSelection, getRowId, idKey]);
  table.setOptions((options) => ({
    ...options,
    meta: { ...options.meta, selectedRows: selectedTableRows },
  }));
  useLayoutEffect(() => {
    loadedPage.current = pagePending ? null : { data, index: loadedIndex };
    retained.current = selectedTableRows;
    // Drop missing page-local rows, or deleted records when the full result is loaded.
    if (!pagePending && Object.keys(rowSelection).length > selectedTableRows.length) {
      table.setRowSelection(
        Object.fromEntries(selectedTableRows.map((row) => [row.id, true])),
      );
    }
  }, [table, rowSelection, selectedTableRows, pagePending, data, loadedIndex]);
  useLayoutEffect(
    () =>
      selectionScope?.onDelete((deleted) => {
        const id = readRowId(deleted, idKey);
        const rows = retained.current.filter(
          (row) =>
            row.original === deleted ||
            (id !== undefined && readRowId(row.original, idKey) === id),
        );
        if (!rows.length) return;
        table.setRowSelection((current) => {
          const next = { ...current };
          for (const row of rows) delete next[row.id];
          return next;
        });
      }),
    [selectionScope, table, idKey],
  );
  const selectedRows = useMemo(
    () => selectedTableRows.map((row) => row.original),
    [selectedTableRows],
  );

  // 暴露选中行数据给外层组件
  const getSelectedRowsFn = useCallback(() => selectedRows, [selectedRows]);

  useEffect(() => {
    if (getSelectedRows) {
      getSelectedRows.current = getSelectedRowsFn;
    }
    return () => {
      if (getSelectedRows) {
        getSelectedRows.current = null;
      }
    };
  }, [getSelectedRows, getSelectedRowsFn]);

  // 通知外层选中行数变化
  const selectedRowCount = selectedRows.length;
  useEffect(() => {
    onSelectedCountChange?.(selectedRowCount);
  }, [selectedRowCount, onSelectedCountChange]);

  useEffect(() => {
    onSelectedRowsChange?.(selectedRows);
  }, [selectedRows, onSelectedRowsChange]);

  // 过滤模式切换组件（放在表格右侧控制区）
  const FilterModeSelect = showToggle ? (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label={`Switch filter mode, current: ${filterModeConfig[currentMode].label}`}
          title={filterModeConfig[currentMode].tooltip}
        >
          {(() => {
            const Icon = filterModeConfig[currentMode].icon;
            return <Icon className="size-4 text-muted-foreground" />;
          })()}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup
          value={currentMode}
          onValueChange={(v) => setCurrentMode(v as FilterMode)}
        >
          {modes.map((mode) => {
            const config = filterModeConfig[mode];
            return (
              <DropdownMenuRadioItem key={mode} value={mode}>
                <config.icon className="size-4" />
                {config.label}
              </DropdownMenuRadioItem>
            );
          })}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  ) : null;

  const searchInput =
    search !== false || batchSearch !== undefined ? (
      <AutoTableSearch
        {...searchConfig}
        schema={schema}
        searchEnabled={Boolean(search)}
        batchSearch={batchSearch}
        openRef={batchSearchEntryRef}
        pageKey={queryKeys?.page}
      />
    ) : null;

  // 渲染过滤器组件（memoized to avoid recreating on every render）
  const filtersContent = useMemo(() => {
    switch (currentMode) {
      case 'simple':
        return null;
      case 'command':
        return (
          <DataTableFilterMenu
            table={table}
            shallow={shallow}
            debounceMs={debounceMs}
            throttleMs={throttleMs}
          />
        );
      default:
        return (
          <DataTableFilterList
            table={table}
            shallow={shallow}
            debounceMs={debounceMs}
            throttleMs={throttleMs}
            align="start"
          />
        );
    }
  }, [
    currentMode,
    table,
    columns,
    shallow,
    debounceMs,
    throttleMs,
    filterState,
    renderFilterValue,
  ]);

  const renderToolbar = (viewSelector?: React.ReactNode, onInteract?: () => void) => (
    <div
      className="flex w-full items-start justify-between gap-2 p-1"
      onPointerDownCapture={onInteract}
      onClickCapture={onInteract}
      onKeyDownCapture={onInteract}
      onChangeCapture={onInteract}
    >
      <div
        className="flex min-h-[40px] min-w-0 flex-1 items-start gap-2"
        data-filter-parent
      >
        {currentMode === 'simple' ? (
          <AutoTableSimpleFilters
            table={table}
            shallow={shallow}
            leading={
              viewSelector || searchInput ? (
                <div className="flex flex-wrap items-center gap-2">
                  {viewSelector}
                  {searchInput}
                </div>
              ) : undefined
            }
          />
        ) : (
          <>
            {viewSelector}
            {searchInput}
            {filtersContent}
          </>
        )}
      </div>
      <div className="flex items-center gap-2">
        {FilterModeSelect}
        <DataTableSortList table={table} align="end" locale={locale.sort} />
        {toolbarExtra}
        <DataTableViewOptions table={table} align="end" locale={locale.columns} />
      </div>
    </div>
  );

  const state = table.getState();
  // Parent selection callbacks can render AutoTable again without changing its inputs.
  // Keep every table state dependency so cells observing selection or layout still update.
  const tableContent = useMemo(
    () => (
      <DataTable
        pagination={{
          ...pagination,
          locale: { selectedCount: actionBarLocale?.selected, ...pagination?.locale },
        }}
        table={table}
        classNames={classNames}
        loadingContent={loadingContent}
        expandedRow={expandedRow}
        rowFooter={rowFooter}
      />
    ),
    [
      table,
      keyedData,
      pagePending,
      columns,
      getRowId,
      pageCount,
      total,
      stableInitialState,
      pagination,
      actionBarLocale?.selected,
      classNames,
      loadingContent,
      expandedRow,
      rowFooter,
      state.columnFilters,
      state.columnOrder,
      state.columnPinning,
      state.columnSizing,
      state.columnSizingInfo,
      state.columnVisibility,
      state.expanded,
      state.globalFilter,
      state.grouping,
      state.pagination,
      state.rowPinning,
      state.rowSelection,
      state.sorting,
    ],
  );

  return (
    <CrudResourceContext.Provider value={activeResourceId}>
      <div className="space-y-4">
        {viewsEnabled && activeResourceId ? (
          <SavedViews
            {...(typeof views === 'object' ? views : {})}
            resourceId={activeResourceId}
            table={table}
            onApply={clearBatchSearch}
          >
            {(controls, display, onInteract) =>
              display === 'tabs' ? (
                <div
                  className="space-y-2"
                  onPointerDownCapture={onInteract}
                  onClickCapture={onInteract}
                  onKeyDownCapture={onInteract}
                  onChangeCapture={onInteract}
                >
                  {controls}
                  {renderToolbar()}
                </div>
              ) : (
                renderToolbar(controls, onInteract)
              )
            }
          </SavedViews>
        ) : (
          renderToolbar()
        )}
        {tableContent}
        {enableRowSelection && (
          <AutoTableActionBar
            table={table}
            additionalSelection={additionalSelection}
            locale={actionBarLocale}
            onDeleteSelected={onDeleteSelected}
            onUpdateSelected={onUpdateSelected}
            batchUpdateFields={batchUpdateFields}
            enableDelete={!!onDeleteSelected}
            enableExport={enableExport}
            showDefaultExport={showDefaultExport}
            extraActions={actionBarExtra}
            actions={actionBarActions}
            deleteConfirmation={deleteConfirmation}
          />
        )}
      </div>
    </CrudResourceContext.Provider>
  );
}
