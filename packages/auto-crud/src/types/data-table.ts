import type { TablePaginationLocale } from '@/i18n/locale';
import type { ColumnSort, Row, RowData } from '@tanstack/react-table';
import type { DataTableConfig } from '@/config/data-table';
import type { FilterItemSchema } from '@/lib/parsers';

export interface DataTableClassNames {
  table?: string;
  thead?: string;
  tbody?: string;
  /** 应用于表头行、正文行和空状态行 */
  tr?: string;
  th?: string;
  td?: string;
}

/** Optional pagination controls. Omitted options preserve the existing layout. */
export interface TablePaginationOptions {
  locale?: Partial<TablePaginationLocale>;
  /** Show first/last page buttons at every viewport width; default remains lg-only. */
  alwaysShowFirstLast?: boolean;
  /** Hide optional controls when their measured content does not fit the container. */
  responsive?: boolean;
  /** Make the current page number editable; defaults to false. */
  showPageJump?: boolean;
  /** Accessible name of the page number input. */
  pageJumpLabel?: string;
}

declare module '@tanstack/react-table' {
  // biome-ignore lint/correctness/noUnusedVariables: TData is used in the TableMeta interface
  interface TableMeta<TData extends RowData> {
    /** Selected records retained by AutoTable across server pages. */
    selectedRows?: Row<TData>[];
    queryKeys?: QueryKeys;
    queryStateOptions?: import('@/hooks/use-url-state').UrlStateOptions;
    filterState?: TableFilterState<TData>;
    /** @internal Renders the batch value using the existing filter controls. */
    renderFilterValue?: (
      filter: ExtendedColumnFilter<TData>,
      props: { className?: string },
    ) => React.ReactNode;
  }

  // biome-ignore lint/correctness/noUnusedVariables: TData and TValue are used in the ColumnMeta interface
  interface ColumnMeta<TData extends RowData, TValue> {
    label?: string;
    index?: number;
    /** @internal Identifies the generated row expansion control, regardless of its id. */
    autoCrudExpandColumn?: boolean;
    /** 按元素分组的列类名，优先于全局单元格类名 */
    classNames?: Pick<DataTableClassNames, 'th' | 'td'>;
    placeholder?: string;
    variant?: FilterVariant;
    options?: Option[];
    range?: [number, number];
    /** Latest selectable calendar day (YYYY-MM-DD), or today in the Host time zone. */
    maxDate?: string;
    unit?: string;
    icon?: React.FC<React.SVGProps<SVGSVGElement>>;
    /** 控制在哪些筛选模式下显示（未设置则在所有模式显示） */
    modes?: Array<'simple' | 'advanced' | 'command'>;
    /** 内部：远程筛选选项搜索值 */
    autoCrudFilterSearchValue?: string;
    /** 内部：远程筛选选项搜索回调 */
    autoCrudFilterOnSearch?: (value: string) => void;
    /** 内部：是否启用本地选项过滤 */
    autoCrudFilterShouldFilter?: boolean;
    /** 内部：远程筛选当前弹窗选项，和稳定标签缓存分离 */
    autoCrudFilterOptions?: Option[];
    /** 内部：远程筛选是否还有更多选项 */
    autoCrudFilterHasMore?: boolean;
    /** 内部：远程筛选是否正在加载 */
    autoCrudFilterLoading?: boolean;
    /** 内部：远程筛选弹窗滚动回调 */
    autoCrudFilterOnPopupScroll?: React.UIEventHandler<HTMLElement>;
  }
}

export interface QueryKeys {
  /** Saved view slug or ID. Defaults to "view". */
  view?: string;
  page: string;
  perPage: string;
  sort: string;
  filters: string;
  joinOperator: string;
}

export interface Option {
  label: string;
  value: string;
  searchText?: string;
  count?: number;
  color?: string;
  icon?: React.FC<React.SVGProps<SVGSVGElement>>;
}

export type FilterOperator = DataTableConfig['operators'][number];
export type FilterVariant = DataTableConfig['filterVariants'][number];
export type JoinOperator = DataTableConfig['joinOperators'][number];

export interface ExtendedColumnSort<TData> extends Omit<ColumnSort, 'id'> {
  id: Extract<keyof TData, string>;
}

export type ExtendedColumnFilter<TData> = FilterItemSchema & {
  id: Extract<keyof TData, string>;
};

export interface TableFilterState<TData> {
  filters: ExtendedColumnFilter<TData>[];
  onFiltersChange: (
    updater:
      | ExtendedColumnFilter<TData>[]
      | ((previous: ExtendedColumnFilter<TData>[]) => ExtendedColumnFilter<TData>[]),
  ) => void;
}

export interface DataTableRowAction<TData> {
  row: Row<TData>;
  variant: 'update' | 'delete';
}
