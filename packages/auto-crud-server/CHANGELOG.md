# @wordrhyme/auto-crud-server

## 2.6.3

### Patch Changes

- 8d242e1: Parse numeric filter values by operator and reject invalid scalar comparisons before querying the database.

## 2.6.2

### Patch Changes

- 0a15525: Keep create injection in upsert INSERT values, apply update injection only in conflict SET, and use physical column names for import conflict updates without overriding server-managed fields.

  Preserve an explicit upsert key across lookup, authorization and INSERT. Allow create injection to generate an omitted key. Keep row identity stable during conflict updates in both upsert and import, and respect Drizzle's column casing configuration during import.

## 2.6.1

### Patch Changes

- 5ea23c8: Add opt-in searchMode: 'terms' for comma and ideographic comma separated OR search in lists, counts, and exports. Preserve full-text matching by default.

## 2.6.0

### Minor Changes

- cf53e44: Use the resource's extension provider to sort declared fields in standard lists and exports before pagination.

  Keep supported sort keys in URLs and saved views when a resource no longer offers a column for sorting.

## 2.5.0

### Minor Changes

- ef58457: Support server-selected table columns for CRUD lists. Projected lists use their own row schema and skip extension enrichment while retaining list permissions, filtering, and pagination.

## 2.4.0

### Minor Changes

- 6c8d6a4: Declare `total: z.boolean().optional()` in a router's list input schema to support `list({ total: false })`. This skips the count, omits `total` from the response, and returns `pageCount: -1`. Requests that omit the flag or pass `true` receive the exact count. While the total is unknown, the pager disables last-page navigation and stops advancing once the current page contains fewer rows than requested.

## 2.3.0

### Minor Changes

- 1cc9e99: Add custom table search rendering and tRPC query context forwarding, expose list errors, and support request conditions before list/export counts and limits.

## 2.2.0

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

### Patch Changes

- 4d490ba: Localize structured import validation errors with the active table locale and field labels, while preserving string errors and custom business messages.

## 2.1.1

### Patch Changes

- eab903e: Honor explicit field search exclusions from trusted extension metadata consistently in lists, counts, and exports. Preserve router search defaults, global search disabling, and extension-only search capabilities.

## 2.1.0

### Minor Changes

- 7a6ca3d: Add opt-in batch counts that reuse list authorization, filters, scope, and soft-delete rules. The new route requires a governed database provider with `$counts` support and does not fetch or enrich list rows. Existing CRUD routers keep their current routes unless `counts: true` is configured.

## 2.0.3

### Patch Changes

- Publish a patch release to validate npm Trusted Publisher connections after repairing the workspace release workflow.

## 2.0.2

### Patch Changes

- f564a13: Correct repository links in published package metadata and READMEs.

## 2.0.1

### Patch Changes

- 82eb4a2: Preserve reference IDs and display labels in CRUD row projection metadata for list and edit presentation.

## 2.0.0

### Major Changes

- 2333d62: Return raw extension values by default from list, get, and export. A defined refId (including null) takes precedence over value; display is only a fallback for legacy projections without a raw value. No field opt-in or metadata read is needed.

  Migration: consumers that relied on display labels in CRUD rows must resolve labels through field data sources or their presentation layer. Providers should supply editable values in value, including ID arrays for multi-reference fields. Exports now contain raw values when available; human-readable reports must resolve labels explicitly.

### Patch Changes

- 4d8f1b1: Align shared Radix UI and date-fns dependency ranges with the existing workspace versions so dependency installation passes workspace validation.

  Document the inherited Radix outside-pointer deferral option in Drawer metadata.

## 1.5.1

### Patch Changes

- 0cf6f23: Allow the host date formatter registration to carry calendar locale and time-zone policy. Keep calendar selections as YYYY-MM-DD values and update mounted date filters when the host policy changes.

  Accept strict calendar-date strings in the default server date-filter fallback while retaining timestamp input support.

  Preserve selected-date labels from existing formatter-only registrations until the host explicitly opts into calendar locale presentation.

- 1b16a12: Keep Drizzle columns intact while building filter comparisons so column driver encoders serialize timestamp and other typed values correctly. Normalize Date parameters for raw SQL targets.
- 2333d62: Support preserveReferenceValue in extension field metadata so list, get and export return reference IDs for editing and data-source label resolution while retaining display values by default.

## 1.5.0

### Minor Changes

- d97a2a0: Expose typed server-side resource metadata on all generated CRUD procedures. Preserve the table object, primary-key field and operation for host integrations while retaining caller metadata, middleware and per-operation procedure configuration.

## 1.4.1

### Patch Changes

- fd5a82d: Combine base and extension search results with OR semantics and use a type-safe false condition for empty extension ID matches.

## 1.4.0

### Minor Changes

- 0360609: Run list and export count queries concurrently, apply stable multi-column sorting, preserve indexable text and JSON search targets, and add bulk CRUD extension persistence with a backward-compatible per-row fallback. Batch extension writes now require stable unique ids so returned rows are never associated by position.

## 1.3.1

### Patch Changes

- 36052f0: Import date helpers from their dedicated date-fns entry points to avoid loading the full package graph in Node.js processes.

## 1.3.0

### Minor Changes

- 72da093: Allow hosts to resolve date filters into UTC half-open ranges through an optional request-context adapter while preserving the existing server-local behavior when no adapter is provided.

  Treat non-empty host ranges as authoritative and reject invalid, reversed, or incomplete boundaries instead of silently widening a query or falling back to server-local parsing.

  Allow hosts to provide AutoCrud's process-wide date formatter so shared tables follow the host's locale and timezone policy without making AutoCrud select a timezone. Formatter registrations can be disposed safely even when cleanup occurs out of order.

## 1.2.0

### Minor Changes

- Add query capability metadata for auto-crud search, filters, and sorting, and merge provider capabilities with base router capabilities.

### Patch Changes

- 3503ad2: Derive CRUD lifecycle hook ids from plugin context when extension target ids include the plugin id prefix.
- 996881c: Treat audit actor fields as platform-managed defaults in generated CRUD schemas and UI.
  Default list views to `createdAt` descending when that column is available.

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
