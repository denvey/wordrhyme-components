# @wordrhyme/auto-crud

## 1.28.0

### Minor Changes

- 8d2567d: Allow a table to customize its selection column and show selected items in its existing batch action bar. Batch actions still receive fully selected rows. The table owner can allow specific actions to handle item selection on its own.

## 1.27.0

### Minor Changes

- f202ab6: Add a lightweight runtime entry for shared registries and date formatting, preserving the same instances used by the table and form entry.

## 1.26.0

### Minor Changes

- 36371e5: Allow a stateful batch action contribution to supply individual actions through `expand` and `renderActions`. Only the actions supplied for the current selection count toward the native More menu.

## 1.25.0

### Minor Changes

- d08ac46: Add an optional `table.renderLoading` callback to AutoCrudTable for initial loads and background refreshes. AutoTable and DataTable accept `loadingContent` without replacing rows or pagination. LoadingOverlay accepts a custom `indicator` or `null` to reserve the icon space while an asset loads.

### Patch Changes

- Updated dependencies [d08ac46]
  - @wordrhyme/shadcn-ui@2.2.0
  - @wordrhyme/formily-shadcn@2.1.8

## 1.24.8

### Patch Changes

- 5c7c349: Show modified filters on the All view and reapply the active view when its tab is clicked again.
- 8d242e1: Parse numeric filter values by operator and reject invalid scalar comparisons before querying the database.

## 1.24.7

### Patch Changes

- 23ddd19: Send a scalar value for single-select filters when batch search shares filter state with the table. Multi-select filters continue to send arrays.

## 1.24.6

### Patch Changes

- 0155502: Center the batch action bar and show the first four visible actions inline. Place the rest under More in their configured order and support vertical keyboard navigation.
- Updated dependencies [0155502]
  - @wordrhyme/shadcn-ui@2.1.7
  - @wordrhyme/formily-shadcn@2.1.7

## 1.24.5

### Patch Changes

- cf53e44: Use the resource's extension provider to sort declared fields in standard lists and exports before pagination.

  Keep supported sort keys in URLs and saved views when a resource no longer offers a column for sorting.

## 1.24.4

### Patch Changes

- Updated dependencies [d4d2f6a]
  - @wordrhyme/shadcn-ui@2.1.6
  - @wordrhyme/formily-shadcn@2.1.6

## 1.24.3

### Patch Changes

- ac6abb5: Refresh sorting choices, labels and defaults when table columns change. Preserve the selected saved view while its sort fields load.

## 1.24.2

### Patch Changes

- 3c33a47: Use compact icon buttons for saving a new view, restoring a view, and clearing table filters.

## 1.24.1

### Patch Changes

- 3f8be79: Keep the selected row count on one line and allow batch actions to scroll horizontally when the toolbar reaches the viewport width.
- 90a0996: Edit the current page number directly when page jumping is enabled. Enter or leaving the field applies a valid page, and Escape cancels the edit.

## 1.24.0

### Minor Changes

- 3c95f79: Keep selected records across server-paginated pages for batch actions, selection counts, and exports. The header checkbox still selects the current page.

## 1.23.3

### Patch Changes

- 56d51f3: 将另存为新视图、保存修改和还原放在视图标签栏的齿轮左侧，避免编辑或还原筛选条件时下方工具栏跳动。
- Updated dependencies [7f6e1e0]
  - @wordrhyme/shadcn-ui@2.1.5
  - @wordrhyme/formily-shadcn@2.1.5

## 1.23.2

### Patch Changes

- 1815c10: 列表翻页、排序和切换视图时复用已加载的视图计数。写入成功后即使立即翻页也会刷新角标，同一查询的行数据变化仍会合并刷新。

## 1.23.1

### Patch Changes

- 295c869: Keep single-record deletion confirmations open while the request is pending and preserve dialogs opened by completion handlers.

## 1.23.0

### Minor Changes

- 6c8d6a4: Declare `total: z.boolean().optional()` in a router's list input schema to support `list({ total: false })`. This skips the count, omits `total` from the response, and returns `pageCount: -1`. Requests that omit the flag or pass `true` receive the exact count. While the total is unknown, the pager disables last-page navigation and stops advancing once the current page contains fewer rows than requested.

## 1.22.1

### Patch Changes

- Updated dependencies [a256253]
  - @wordrhyme/shadcn@2.0.3
  - @wordrhyme/shadcn-ui@2.1.4
  - @wordrhyme/formily-shadcn@2.1.4

## 1.22.0

### Minor Changes

- 510ae31: Add an optional rowFooter renderer to DataTable, AutoTable, and AutoCrudTable for full-width row content that remains visible when collapsed.

## 1.21.3

### Patch Changes

- ebf7fc9: 修复列表加载和数据更新时视图统计请求被反复取消的问题，合并执行中产生的统计刷新。

## 1.21.2

### Patch Changes

- beb687c: Apply asynchronously registered default views when no URL query, personal preference, intervening navigation, or toolbar interaction has taken precedence, preserving local batch conditions and unfinished search input.

## 1.21.1

### Patch Changes

- c599065: Preserve caller-resolved field component cells when declarative display or label sources are also configured, while retaining existing presentation priority for other fields.

## 1.21.0

### Minor Changes

- f01bf51: Allow personal display ordering and hiding/restoring across presets and saved views through the existing view settings. Store display preferences per user/tenant/resource without changing shared queries or invoking adapter reorder permissions.

  Add a single views.hiddenViews option accepting view IDs or slugs to hide any view independently of personal preferences, with selection fallback and no restore option for configured hidden entries. Personal preferences remain ID-based and migrate older browser data from hiddenPresetIds.

  Simplify view configuration forwarding and integration examples while retaining fieldsReady and the adapter reorder API for compatibility. Use smaller view counts in both selectors and include preset/shared views in the line tab stories.

## 1.20.0

### Minor Changes

- ee00420: Support immutable code presets alongside stored views, with shared reference validation, counts, selection, and view controls. Add Host-provided operation capabilities and opaque save scopes without embedding personal or organization semantics in the component. Scope selection is opt-in through `views.scopeOptions`; reorder only writes the complete set of reorderable stored IDs and preserves fixed views.

## 1.19.0

### Minor Changes

- 65790e6: Support selecting an initial saved view by slug or ID with views.defaultView, and sharing or navigating views with the configurable queryKeys.view URL parameter. Add optional editable view slugs with unique references per resource, retaining compatibility with existing views without slugs. Add an optional ViewStorage.reorder method, a drag and keyboard ordering dialog, and persistent reordering in createLocalViewStorage.

## 1.18.0

### Minor Changes

- 9cbb0c7: Add field-level `tags: true` to enable tag display, filtering, and permission-aware row and batch assignment actions. Reuse the table identity, resource primary key, existing tag service, and refresh handler.

### Patch Changes

- ff26bae: Disable saved views by default. Providing global viewStorage no longer enables view controls automatically. Existing consumers must set AutoCrudTable table.views or standalone AutoTable views to true or a configuration object to retain the controls. Stored display preferences do not override this opt-in.

## 1.17.1

### Patch Changes

- 0f4176c: Use a view icon for the default All dropdown trigger, retaining an accessible label and hover title.

## 1.17.0

### Minor Changes

- 1de627d: Add exact batch filtering from the search input's inline list icon, double-click, or Alt+Enter shortcut, with field opt-in, paste validation, deduplication, and shared filter state for all filter controls, list queries, and exports. Large batch values remain page-local and reset through the existing filter controls.

  Support a `table.search.prefix` content slot for image-search triggers and other leading content while preserving the built-in input and batch search controls.

## 1.16.0

### Minor Changes

- 1cc9e99: Add custom table search rendering and tRPC query context forwarding, expose list errors, and support request conditions before list/export counts and limits.

### Patch Changes

- Updated dependencies [1cc9e99]
  - @wordrhyme/shadcn-ui@2.1.3
  - @wordrhyme/formily-shadcn@2.1.3

## 1.15.0

### Minor Changes

- 9974482: Add globally configured saved query views and dynamic tags with inclusion, exclusion, any/all matching, tag management and record assignment. Support structured tag filters through the existing correlated extension SQL conditions on the server.

  Keep tag columns read-only by default and expose a controlled assignment dialog so consumers can place text or icon triggers in existing row, toolbar, cell or batch action slots.

  Initialize tag selection from current record tags, preserve untouched mixed selections in batch editing and submit only the resulting additions and removals. Place editor actions in a single row.

  Create tags from the current picker list and edit names and colors inline through per-tag icons, with inline deletion confirmation and no separate management dialog.

  Allow switching saved views between a dropdown before search and tabs above the toolbar, with contextual settings and a configurable selector.

  Limit TagService.list to resource/field scope and query/page/pageSize/signal inputs, and require a single paginated result with TagOption entries and hasMore.

  Add an optional views.counts callback for batched saved-view totals in tabs and dropdowns, with loading, zero and retry states, and an in-memory Storybook example.

  Remember view selector mode and selected view ID in localStorage by user/tenant scope and resource. Restore saved queries only when no explicit URL query is present, and discard unavailable selections without blocking the table.

  Support line-style view tabs with top or bottom active indicators and external class overrides for the list, triggers and indicator. Add Storybook examples for both positions.

  Keep the line-tab baseline continuous across the settings control and keep active indicators within the scrollable list.

  Restore cached views after URL subscriptions are ready and wait for asynchronous field metadata before validating remembered views. Clear structured tag URL conditions for removed fields, and allow standalone TagFilter usage with an explicit resourceId.

- f2257e7: Localize pagination and batch action bars through the existing seven built-in locale packs. Keep English defaults for direct low-level component consumers and support partial custom locale overrides.

### Patch Changes

- 832637b: Keep import dialog actions outside the scrollable body so wide previews and long error lists do not move the header or footer.
- 4336509: Add a UTF-8 BOM to downloaded CSV import templates so Excel correctly displays non-ASCII column headers.
- 4d490ba: Localize structured import validation errors with the active table locale and field labels, while preserving string errors and custom business messages.
- 5bf1c89: Add an expand/collapse all icon to the row expansion column header.

## 1.14.3

### Patch Changes

- 81badf6: Debounce global table search by 200ms, commit search and pagination together, and avoid queries during IME composition. Support search.debounceMs: 0 for immediate queries.

## 1.14.2

### Patch Changes

- 9091ecd: Preserve shared form spans in details instead of forcing array, object and long-text fields to occupy a full row.

## 1.14.1

### Patch Changes

- c63b98f: Preserve form field order and layout in record details while allowing explicit detail ordering and custom table cell formatting.

## 1.14.0

### Minor Changes

- 3c73b8d: Support shared URL query keys for resource and table pagination and sorting, initial column visibility, and disabling row selection. Add equality and array membership filters and multi-column sorting to memory data sources.

## 1.13.0

### Minor Changes

- df11a36: Render details through Formily readPretty with shared field configuration and readable spacing. Add form.labelAlign and form.labelWidth for create, edit, and detail modals, while preserving detail formatting and custom cell overrides.

## 1.12.2

### Patch Changes

- 92b3524: Keep excluded column configuration stable when row selection changes to avoid rebuilding table columns and remounting cells.

  Reuse the table body when parent selection callbacks rerender without changing data or table state, while preserving selection-dependent cells and live date formatting.

  Memoize generated value cells so row selection does not rerun record-only formatters, while retaining custom selection-aware renderers and date formatter subscriptions.

## 1.12.1

### Patch Changes

- e749926: Wait for metadata and URL filter hydration before requesting list data, preventing an unfiltered first request and its dependent row queries.

## 1.12.0

### Minor Changes

- fc4acd9: Publish the optional displayed-value export callback and lazy multi-sheet Excel workbook writer. Keep the existing CSV export behavior for consumers that do not opt in.

## 1.11.2

### Patch Changes

- 73c9763: Localize sorting and column visibility controls in all seven AutoCrud languages, including keyboard drag instructions and announcements. Preserve English defaults for standalone controls and support partial locale overrides. Export PopoverContentProps for reusable control props.
- Updated dependencies [73c9763]
  - @wordrhyme/shadcn@2.0.2
  - @wordrhyme/formily-shadcn@2.1.2
  - @wordrhyme/shadcn-ui@2.1.2

## 1.11.1

### Patch Changes

- 65fe0bf: Move the refresh action between sorting and column visibility in the table controls, preserve toolbar overrides, and omit empty top toolbars. Add an AutoTable toolbarExtra slot for controls in the same position.

## 1.11.0

### Minor Changes

- a3902a0: Support initially expanded rows and pass resolved table row contexts to expanded content.

## 1.10.0

### Minor Changes

- df76440: Add expandedRow rendering to AutoCrudTable and AutoTable with stable row IDs and on-demand detail mounting.

## 1.9.0

### Minor Changes

- 4536454: Support filter-only fields through the standard filter bar and share field filter configuration between tables and resource queries. Preserve custom action hiding, replacement, and fallback behavior when positioning before builtin actions.

## 1.8.2

### Patch Changes

- e3ab9a5: Share the React-free action position contract and merge owner and extension action arrays at start/end or before/after named anchors, preserving existing action ordering and overrides.

## 1.8.1

### Patch Changes

- f564a13: Correct repository links in published package metadata and READMEs.
- Updated dependencies [f564a13]
  - @wordrhyme/shadcn@2.0.1
  - @wordrhyme/shadcn-ui@2.1.1
  - @wordrhyme/formily-shadcn@2.1.1

## 1.8.0

### Minor Changes

- b8045ed: Reuse DatePicker with Day.js valueFormat strings for parsing and serializing dates (empty string when cleared), retaining the default Date output when valueFormat is omitted and a deprecated DateOnlyPicker compatibility alias.
- 1081129: Add opt-in page jump and always-visible first/last buttons, configurable per table or registered public CRUD id. Optional responsive mode measures available container space and hides extra controls when they do not fit. Existing pagination defaults remain unchanged.

### Patch Changes

- 91102c1: Add field-level `format(value, { row, target })` for default table/detail text and CSV values. Returning `undefined` preserves existing formatting. Keep existing export columns, headers and permission exclusions, and add a UTF-8 BOM for CSV downloads.
- 82eb4a2: Preserve reference IDs and display labels in CRUD row projection metadata for list and edit presentation.
- Updated dependencies [b8045ed]
- Updated dependencies [d2b58fc]
  - @wordrhyme/shadcn-ui@2.1.0
  - @wordrhyme/formily-shadcn@2.1.0

## 1.7.1

### Patch Changes

- 5b729e2: Add an optional calendar date upper bound to simple and advanced date filters.

  Use the Host's configured time zone for both the today upper bound and the calendar's today marker so default focus and selectable dates stay consistent.

  Keep relative bounds and today markers current across Host midnight, time zone changes, and page resumes.

- 01d9112: Constrain import dialog height and use a balanced desktop width while retaining scrollable previews.
- 6948496: Use Host UI alert dialogs for deletion so row menus and confirmation dialogs share the same Radix interaction lock.
- Updated dependencies [4ba625e]
  - @wordrhyme/shadcn-ui@2.0.1
  - @wordrhyme/formily-shadcn@2.0.1

## 1.7.0

### Minor Changes

- 9c68dfb: 支持通过选项元数据配置状态徽标颜色和装饰圆点。
- fa1b134: 为自定义行操作提供所属菜单组件；插件操作按声明数组的相对顺序增量合并，保留未提及的操作和现有权限过滤。同一插件内原先依赖 order 排列显示顺序的调用方需改为按所需顺序声明数组。
- 6c83180: Allow custom row actions to open controlled dialogs hosted by AutoCrudTable. Dialogs survive menu dismissal, column updates, and source-row removal; closing releases the dialog, and each new opening starts a fresh session.

  Add a typed `open(options)` row-action entry point for built-in operations and custom dialogs while preserving all existing action methods.

### Patch Changes

- 81c9c3b: Allow column metadata to customize header and body cell classes and apply configured column sizes.

  Use fixed column tracks for tables with a finite maxSize so browser auto layout cannot stretch capped columns. Tables without a width cap keep their automatic layout.

  Keep column tracks in pinned rendering order, contain overflowing cell content in fixed layouts, and let default text inherit configured cell wrapping.

  Group column classes under `fields.xxx.table.classNames`, with `th` applied to headers and `td` to body cells. Add global `table.classNames` for `table`, `thead`, `tbody`, `tr`, `th`, and `td`, shared by AutoTable and DataTable. Merge cell classes in default, global, then column order.

- d96982b: Resolve custom action overrides by ID within each CRUD target and zone, preserving anonymous append behavior and owner action positions. Hidden IDs mask matching actions.
- 4d8f1b1: Align shared Radix UI and date-fns dependency ranges with the existing workspace versions so dependency installation passes workspace validation.

  Document the inherited Radix outside-pointer deferral option in Drawer metadata.

- 5d8fea8: Allow registered hidden custom actions to mask matching action IDs within their target and zone.
- e7926b3: 保留字段配置显式关闭的筛选项，不让查询能力白名单重新启用它。
- 4e1b38b: Use the shared @wordrhyme/ui entry for extensible row action menus. Consumers
  must provide the new @wordrhyme/ui peer dependency and use its menu items for
  custom actions, including Host resource permission entries.

  Requires @wordrhyme/ui ^0.1.0-alpha.20 at runtime, including its CommonJS root
  export. Publish the UI provider first; alpha.19 is only a development fixture.

- 492c940: Publish the transitive Tailwind CSS source entries across the complete component dependency chain.

  Generate both CSS entries in `dist` during the package build, keeping the public import paths unchanged. Component packages share one CSS build function; no per-package source stylesheet needs to be maintained.

  Release all four packages together so workspace dependencies resolve to newly published versions that export `./tailwind.css`, rather than older registry packages without that entry. The Tailwind entries contain source declarations only and do not inject theme or reset rules.

  Also publish an opt-in `./styles.css` entry for applications without a Tailwind build. Each package builds a self-contained stylesheet covering its own components and the transitive component dependencies, including the shared default theme, dark mode, and animation utilities. It does not include global Preflight or page background rules. CSS imports are marked as side effects so production bundlers preserve them.

- Updated dependencies [4d8f1b1]
- Updated dependencies [4b2ca4b]
- Updated dependencies
- Updated dependencies [492c940]
  - @wordrhyme/shadcn-ui@2.0.0
  - @wordrhyme/formily-shadcn@2.0.0
  - @wordrhyme/shadcn@2.0.0

## 1.6.0

### Minor Changes

- 827d0ac: Share field labels, option resolution and date/status formatting with detail views by default. Details preserve full text and arrays, resolve the selected record independently of list visibility, and support detail-only label, cell, order and visibility overrides. Shared hidden fields and denied fields remain excluded. Custom list cells can be reused explicitly with a separate single-row table context.

### Patch Changes

- 0cf6f23: Allow the host date formatter registration to carry calendar locale and time-zone policy. Keep calendar selections as YYYY-MM-DD values and update mounted date filters when the host policy changes.

  Accept strict calendar-date strings in the default server date-filter fallback while retaining timestamp input support.

  Preserve selected-date labels from existing formatter-only registrations until the host explicitly opts into calendar locale presentation.

## 1.5.7

### Patch Changes

- c07aea5: Reset pagination to the first page when clear-all or remove-filter operations change the active readable filters.

## 1.5.6

### Patch Changes

- 28c74b8: Merge table data-source labels with explicit static labels, giving static labels precedence for matching values, and render empty arrays as the standard empty placeholder.

## 1.5.5

### Patch Changes

- ccb5651: Allow host metadata to override owner field visibility, provide table-only value labels, and select declarative text, badge, date, or date-time cell presentation.

## 1.5.4

### Patch Changes

- 20c85a3: Show the total number of rows matching the current search and filters in the table footer.

## 1.5.3

### Patch Changes

- Updated dependencies [d227d42]
  - @wordrhyme/shadcn@1.3.4
  - @wordrhyme/formily-shadcn@1.13.4
  - @wordrhyme/shadcn-ui@1.32.9

## 1.5.2

### Patch Changes

- Updated dependencies [f6ad223]
  - @wordrhyme/shadcn@1.3.3
  - @wordrhyme/formily-shadcn@1.13.3
  - @wordrhyme/shadcn-ui@1.32.8

## 1.5.1

### Patch Changes

- 0360609: Refresh mounted DataTable cells when the host date formatter changes while preserving safe out-of-order formatter cleanup.

## 1.5.0

### Minor Changes

- 72da093: Allow hosts to resolve date filters into UTC half-open ranges through an optional request-context adapter while preserving the existing server-local behavior when no adapter is provided.

  Treat non-empty host ranges as authoritative and reject invalid, reversed, or incomplete boundaries instead of silently widening a query or falling back to server-local parsing.

  Allow hosts to provide AutoCrud's process-wide date formatter so shared tables follow the host's locale and timezone policy without making AutoCrud select a timezone. Formatter registrations can be disposed safely even when cleanup occurs out of order.

## 1.4.4

### Patch Changes

- Updated dependencies [f68b210]
  - @wordrhyme/shadcn-ui@1.32.7
  - @wordrhyme/formily-shadcn@1.13.2

## 1.4.3

### Patch Changes

- f28e217: Add an interactive AutoCrud dialog regression story that verifies searchable
  multi-select option lists remain portal-contained and scrollable.

## 1.4.2

### Patch Changes

- Keep searchable multi-select option lists scrollable in dialog forms by emitting the
  AutoCrud viewport height and overflow constraints.
- Updated dependencies [18e82db]
  - @wordrhyme/shadcn-ui@1.32.6
  - @wordrhyme/formily-shadcn@1.13.1

## 1.4.1

### Patch Changes

- Updated dependencies [a88920b]
  - @wordrhyme/shadcn-ui@1.32.5
  - @wordrhyme/formily-shadcn@1.13.0

## 1.4.0

### Minor Changes

- Add query capability metadata for auto-crud search, filters, and sorting, and merge provider capabilities with base router capabilities.

### Patch Changes

- 996881c: Treat audit actor fields as platform-managed defaults in generated CRUD schemas and UI.
  Default list views to `createdAt` descending when that column is available.

## 1.3.5

### Patch Changes

- Release against @wordrhyme/shadcn-ui@1.32.4 so searchable single-select filters no longer show a multi-select checkbox indicator.
- Updated dependencies
  - @wordrhyme/shadcn-ui@1.32.4

## 1.3.4

### Patch Changes

- Fix published AutoCrud simple filters by releasing against @wordrhyme/shadcn-ui@1.32.3, which includes the searchable Select API used by filter triggers.
- Updated dependencies
  - @wordrhyme/shadcn-ui@1.32.3

## 1.3.3

### Patch Changes

- Render the default AutoCrudTable refresh action as an icon-only button while preserving its accessible label.

## 1.3.2

### Patch Changes

- Add a default AutoCrudTable refresh toolbar action that refetches the current list query, with optional resource handler compatibility for manually constructed resources.

## 1.3.1

### Patch Changes

- Fix auto-crud remote filter search pagination and publish matching Wordrhyme UI dependencies.
- Updated dependencies
  - @wordrhyme/formily-shadcn@1.12.9
  - @wordrhyme/shadcn-ui@1.32.2
  - @wordrhyme/shadcn@1.3.2

## 1.2.0

### Minor Changes

- Add a reusable searchable MultiCombobox inside AutoCrud and reuse it in table filters and generated forms. The option list stays scrollable inside dialogs by constraining the command group and handling wheel events inside the scroll container.

  Expose AutoCrud form component and data source registries from the package entry so plugins can register custom Formily components and dynamic option loaders.

### Patch Changes

- Move entity extension support into the AutoCrud packages: AutoCrud now discovers extension fields, merges schema/field config, renders extension columns/filters/search, hydrates list rows from projections, and submits extension form values through `ext`. AutoCrud Server now accepts an optional globally unique CRUD `id`, `search`, extension write payloads, and projection-backed extension filter/search matching. Also fixes AutoCrud form Combobox search by label/searchText/keywords while preserving submitted option values.
- 0653981: Fix readable filter URL synchronization when clearing the final active filter.

## 1.0.4

### Patch Changes

- Fix workspace dependency resolution to force @pixpilot/shadcn back to exactly 1.2.0 properly.

## 1.0.3

### Patch Changes

- 83ed986: Fix AutoForm default to single column.

## 1.0.0

### Major Changes

- 1# Please enter a summary for your changes.

## 0.4.0

### Minor Changes

- feat: 新增权限控制系统
  - 新增 `permissions` prop 支持 AutoCrudTable 权限控制
  - 新增 `CrudPermissions` 和 `CrudOperationPermissions` 类型导出
  - 支持通过 `can.create/update/delete/export` 控制按钮显示
  - 支持通过 `deny` 字段列表隐藏敏感字段

## 0.3.0

### Minor Changes

- refactor: rename createColumns to createTableSchema for consistent naming

  BREAKING CHANGE:
  - `createColumns` → `createTableSchema`
  - `CreateColumnsOptions` → `CreateTableSchemaOptions`

  This provides consistent naming with `createFormSchema`.

## 0.2.2

### Patch Changes

- docs: add comprehensive documentation for tool functions, schema types, and base components
  - Add tool functions section (createColumns, createFormSchema, parseZodField, etc.)
  - Add custom column rendering examples with cell override
  - Add custom form rendering examples with x-component
  - Document three schema types support (Zod, JSON Schema, Simple Config)
  - Add SchemaAdapter usage documentation
  - Document base components for custom composition (DataTable, AutoTable, AutoForm, etc.)
  - Update exports list with all available APIs

## 0.2.1

### Patch Changes

- docs: update documentation to reflect new Fields API
  - Replace fieldOverrides with fields prop
  - Update Field type documentation
  - Add table.meta configuration examples
  - Document default filter mode as "simple"

## 0.2.0

### Minor Changes

- Initial public release of auto-crud packages:

  **@wordrhyme/auto-crud** - Schema-first CRUD components
  - AutoCrudTable: Complete CRUD interface with table and form modals
  - AutoTable: Data table with simple/advanced/command filter modes
  - AutoForm: Schema-driven form generation
  - Default filter mode changed to "simple"

  **@wordrhyme/auto-crud-server** - tRPC server utilities
  - createCrudRouter: Auto-generate CRUD routers for Drizzle ORM
  - Advanced filtering, sorting, and pagination support
