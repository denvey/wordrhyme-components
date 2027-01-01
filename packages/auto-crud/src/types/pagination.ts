export interface TablePaginationLocale {
  selected: (count: number, total: number) => string;
  /** Selection summary when the server omits the total across pages. */
  selectedCount?: (count: number) => string;
  total: (count: number) => string;
  rowsPerPage: string;
  /** Use pageText in place of the current number when rendering an inline jump field. */
  page: (page: number, total: number, pageText?: string) => string;
  pageJump: string;
  firstPage: string;
  previousPage: string;
  nextPage: string;
  lastPage: string;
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
