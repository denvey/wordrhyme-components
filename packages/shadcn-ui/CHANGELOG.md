# @pixpilot/shadcn-ui

## 2.2.0

### Minor Changes

- d08ac46: Add an optional `table.renderLoading` callback to AutoCrudTable for initial loads and background refreshes. AutoTable and DataTable accept `loadingContent` without replacing rows or pagination. LoadingOverlay accepts a custom `indicator` or `null` to reserve the icon space while an asset loads.

## 2.1.7

### Patch Changes

- 0155502: Center the batch action bar and show the first four visible actions inline. Place the rest under More in their configured order and support vertical keyboard navigation.

## 2.1.6

### Patch Changes

- d4d2f6a: Show a pointer cursor on actionable rows in searchable dropdowns and lightly highlight the row under the pointer or reached with the arrow keys.

## 2.1.5

### Patch Changes

- 7f6e1e0: Use checkbox indicators for multiple selections and preserve their foreground color in searchable select menus.

## 2.1.4

### Patch Changes

- a256253: Allow pagination labels, page summaries, and accessible text to follow the consuming application's locale while preserving English defaults.
- Updated dependencies [a256253]
  - @wordrhyme/shadcn@2.0.3

## 2.1.3

### Patch Changes

- 1cc9e99: Display selected values while their options are loading, then use the resolved labels when available.

## 2.1.2

### Patch Changes

- Updated dependencies [73c9763]
  - @wordrhyme/shadcn@2.0.2

## 2.1.1

### Patch Changes

- f564a13: Correct repository links in published package metadata and READMEs.
- Updated dependencies [f564a13]
  - @wordrhyme/shadcn@2.0.1

## 2.1.0

### Minor Changes

- b8045ed: Reuse DatePicker with Day.js valueFormat strings for parsing and serializing dates (empty string when cleared), retaining the default Date output when valueFormat is omitted and a deprecated DateOnlyPicker compatibility alias.

### Patch Changes

- d2b58fc: Show a checkmark for the current single Combobox option and highlight selected options in the popup.

## 2.0.1

### Patch Changes

- 4ba625e: Constrain the multi-select combobox popup to the available viewport height and keep long option lists scrollable inside dialogs.

## 2.0.0

### Major Changes

- Sync pixpilot/shadcn-components through 1ef005a5387331a697bc04decbd2652487846da6.

  Introduce OverlayProvider and drawer/dialog registries, component MCP servers,
  date clearing, richer editor and loading interactions, and Formily overlay
  decorators. Preserve WordRhyme searchable Select, MultiCombobox scrolling,
  Formily compatibility props and array DOM filtering. DialogProvider remains a
  deprecated alias for OverlayProvider.

  Replace the unused authentication package with the upstream provider, magic
  link, email OTP and profile components. Introduce the controlled Kanban package
  with drag-and-drop, filtering, paging, virtualization and touch support.

  See docs/upstream-upgrade.md for migration details.

### Patch Changes

- 4d8f1b1: Align shared Radix UI and date-fns dependency ranges with the existing workspace versions so dependency installation passes workspace validation.

  Document the inherited Radix outside-pointer deferral option in Drawer metadata.

- 492c940: Publish the transitive Tailwind CSS source entries across the complete component dependency chain.

  Generate both CSS entries in `dist` during the package build, keeping the public import paths unchanged. Component packages share one CSS build function; no per-package source stylesheet needs to be maintained.

  Release all four packages together so workspace dependencies resolve to newly published versions that export `./tailwind.css`, rather than older registry packages without that entry. The Tailwind entries contain source declarations only and do not inject theme or reset rules.

  Also publish an opt-in `./styles.css` entry for applications without a Tailwind build. Each package builds a self-contained stylesheet covering its own components and the transitive component dependencies, including the shared default theme, dark mode, and animation utilities. It does not include global Preflight or page background rules. CSS imports are marked as side effects so production bundlers preserve them.

- Updated dependencies
- Updated dependencies [492c940]
  - @wordrhyme/shadcn@2.0.0

## 1.32.9

### Patch Changes

- Updated dependencies [d227d42]
  - @wordrhyme/shadcn@1.3.4

## 1.32.8

### Patch Changes

- Updated dependencies [f6ad223]
  - @wordrhyme/shadcn@1.3.3

## 1.32.7

### Patch Changes

- f68b210: Fix MultiCombobox popovers inside independently scrollable Sheet and Dialog content so they follow the trigger and become non-interactive after the trigger leaves the scroll viewport.

## 1.32.6

### Patch Changes

- 18e82db: Portal MultiCombobox popovers directly into the nearest Sheet or Dialog content so table stacking contexts and overflow containers cannot cover or clip the options.

## 1.32.5

### Patch Changes

- a88920b: Fix MultiCombobox popover rendering inside Sheet content.

## 1.32.5-beta.0

### Patch Changes

- 67fe420: Add shadcn Designable Formily materials, support designable-compatible Formily props, add the Input.TextArea runtime alias, and tighten shadcn UI input prefix typings.

## 1.32.4

### Patch Changes

- Hide the multi-select checkbox indicator in searchable single-select option lists while keeping multi-select checkboxes intact.

## 1.32.3

### Patch Changes

- Publish the unified Select implementation with searchable single-select and multi-select modes so AutoCrud simple filters can render their custom triggers correctly.

## 1.32.2

### Patch Changes

- Fix auto-crud remote filter search pagination and publish matching Wordrhyme UI dependencies.
- Updated dependencies
  - @wordrhyme/shadcn@1.3.2

## 1.32.1

### Patch Changes

- adjust padding and margins for Dialog components

## 1.32.0

### Minor Changes

- enhance Dialog component with new DialogClose functionality and improved styling

## 1.31.0

### Minor Changes

- enhance DialogContent styling and add WideCardsRow story

## 1.30.1

### Patch Changes

- simplify Card component and remove marginBottom prop

## 1.30.0

### Minor Changes

- add Card component and related stories

## 1.29.2

### Patch Changes

- correct typo in 'use client' directive

## 1.29.1

### Patch Changes

- update package versions for release
- 65120f4: fix release
- Updated dependencies [65120f4]
  - @pixpilot/shadcn@1.3.1

## 1.29.0

### Minor Changes

- add `asChild` prop for rendering as a child element

## 1.28.0

### Minor Changes

- add link popover with target options

## 1.27.0

### Minor Changes

- enhance component with title, description, and close button

## 1.26.0

### Minor Changes

- refactor loading prop to show and add delayed visibility hook

## 1.25.0

### Minor Changes

- enhance Alert component with structured layout and new story examples

## 1.24.0

### Minor Changes

- add id prop support across various components for improved accessibility

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@1.3.0

## 1.23.0

### Minor Changes

- enhance ID handling for Select component

## 1.22.0

### Minor Changes

- implement `getId` utility for consistent ID generation

## 1.21.2

### Patch Changes

- simplify ColorPickerSwatch usage in Button and Input components

## 1.21.1

### Patch Changes

- 4237cd7: fix release
- Updated dependencies [4237cd7]
  - @pixpilot/shadcn@1.2.7

## 1.21.0

### Minor Changes

- enhance ColorPickerSwatch functionality and update tests

## 1.20.0

### Minor Changes

- support reset-to-inherit swatch

## 1.19.4

### Patch Changes

- update color handling to use `swatchColor`
- Updated dependencies
  - @pixpilot/shadcn@1.2.6

## 1.19.3

### Patch Changes

- simplify swatchChildren assignment logic

## 1.19.2

### Patch Changes

- correct swatchChildren assignment logic

## 1.19.1

### Patch Changes

- fix reset title

## 1.19.0

### Minor Changes

- add reset options and clear button functionality

## 1.18.2

### Patch Changes

- enhance display with truncation and clear button

## 1.18.1

### Patch Changes

- 01ccd0c: fix release
- Updated dependencies [01ccd0c]
  - @pixpilot/shadcn@1.2.5

## 1.18.0

### Minor Changes

- update Storybook configuration and dependencies

### Patch Changes

- package issue
- Updated dependencies
  - @pixpilot/shadcn@1.2.4

## 1.17.1

### Patch Changes

- 3d902a3: new release
- Updated dependencies [3d902a3]
  - @pixpilot/shadcn@1.2.3

## 1.17.0

### Minor Changes

- add README and scaffoldfy configuration for package generator

## 1.16.0

### Minor Changes

- add optional `disabled` and `className` props to BaseSelectProps

## 1.15.0

### Minor Changes

- add optional `id` prop to BaseSelectProps

## 1.14.0

### Minor Changes

- implement nesting support in DialogProvider

## 1.13.0

### Minor Changes

- update variant handling for ConfirmationDialog

## 1.12.1

### Patch Changes

- remove unnecessary DialogClose component

## 1.12.0

### Minor Changes

- enhance `description` prop type to support React nodes

## 1.11.1

### Patch Changes

- cc5d0dc: new fix release
- Updated dependencies [cc5d0dc]
  - @pixpilot/shadcn@1.2.2

## 1.11.0

### Minor Changes

- add onReplace callback and related logic

## 1.10.7

### Patch Changes

- refactor FormFileUploadOptions and update imports

## 1.10.6

### Patch Changes

- update upload options type and logic

## 1.10.5

### Patch Changes

- clear upload warning feedback on single file deletion

## 1.10.4

### Patch Changes

- update change icon visibility logic

## 1.10.3

### Patch Changes

- update message display logic based on image presence

## 1.10.2

### Patch Changes

- update size handling and component structure
- remove unnecessary delay in upload success handling
- Updated dependencies
  - @pixpilot/shadcn@1.2.1

## 1.10.1

### Patch Changes

- update message display logic in `MessageComponent`

## 1.10.0

### Minor Changes

- refactor file handling and improve error management

## 1.9.0

### Minor Changes

- add `clearable` prop to AvatarUpload component

## 1.8.0

### Minor Changes

- enhance file upload components with improved type handling and mapping

## 1.7.0

### Minor Changes

- add onSuccess and onError callbacks to file upload components

## 1.6.0

### Minor Changes

- add onChange and onError callbacks to upload components

## 1.5.0

### Minor Changes

- update file upload display text and add story

### Patch Changes

- pass onChange to useFileUploadProgressCallbacks

## 1.4.0

### Minor Changes

- removed iconSize

## 1.3.1

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@1.2.0

## 1.3.0

### Minor Changes

- enhance dialog component with container support and backdrop click prevention

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@1.1.0

## 1.2.2

### Patch Changes

- ensure className is applied to PopoverContent

## 1.2.1

### Patch Changes

- reorganize PopoverContent components and styles

## 1.2.0

### Minor Changes

- add support for multiple selection and update props

## 1.1.2

### Patch Changes

- enhance button selection handling and class management

## 1.1.1

### Patch Changes

- extract button classes to a constant

## 1.1.0

### Minor Changes

- export ColorPickerContent component

## 1.0.0

### Major Changes

- 47dbbfb: new release

### Patch Changes

- Updated dependencies [47dbbfb]
  - @pixpilot/shadcn@1.0.0

## 0.67.1

### Patch Changes

- ffaab2d: new release
- Updated dependencies [ffaab2d]
  - @pixpilot/shadcn@0.11.1

## 0.67.0

### Minor Changes

- introduce `ButtonExtended` component and update related imports

## 0.66.0

### Minor Changes

- introduce `ToggleButton` component and update `IconToggle`

## 0.65.0

### Minor Changes

- add `SetValueWithForm` story and improve controlled value handling

## 0.64.0

### Minor Changes

- return ID from toast methods and update dismiss functionality

## 0.63.1

### Patch Changes

- ensure variant is included in toast message options

## 0.63.0

### Minor Changes

- simplify toast options handling

## 0.62.0

### Minor Changes

- add non-dismissible toast option

## 0.61.0

### Minor Changes

- enhance toast functionality with custom component support

## 0.60.1

### Patch Changes

- update message prop type to support React nodes

## 0.60.0

### Minor Changes

- enhance alert component with icon support and improved children rendering

## 0.59.0

### Minor Changes

- add support for rendering alerts with children only

## 0.58.0

### Minor Changes

- introduce `FileUploadRoot` and refactor `FileUploadInline`

## 0.57.2

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.11.0

## 0.57.1

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.10.1

## 0.57.0

### Minor Changes

- improve loading behavior with immediate mount option

## 0.56.0

### Minor Changes

- 5fe21ce: new release

### Patch Changes

- Updated dependencies [5fe21ce]
  - @pixpilot/shadcn@0.10.0

## 0.55.0

### Minor Changes

- add slots for customizable inner elements' props

## 0.54.0

### Minor Changes

- add slots for customizable tooltip and loader props

### Patch Changes

- remove unnecessary file path from README

## 0.53.0

### Minor Changes

- support React nodes for tooltips and enhance tooltip rendering

## 0.52.2

### Patch Changes

- adjust loader placement for ghost variant

## 0.52.1

### Patch Changes

- remove unnecessary class from Loader2 component

## 0.52.0

### Minor Changes

- add variant methods for toast notifications

## 0.51.0

### Minor Changes

- enhance component with additional props and fullscreen support

## 0.50.0

### Minor Changes

- add optional description prop to AlertToastProps

## 0.49.0

### Minor Changes

- update description prop to support React nodes

## 0.48.0

### Minor Changes

- adds add button

## 0.47.0

### Minor Changes

- add ButtonGroup and ToggleGroup components
- enhance component creation guidelines

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @pixpilot/shadcn@0.9.0

## 0.46.1

### Patch Changes

- simplify color classes for better readability

## 0.46.0

### Minor Changes

- refactor to use options instead of labels for rating component

## 0.45.0

### Minor Changes

- add Rating component to shadcn-ui and shadcn-formily packages

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.8.0

## 0.44.0

### Minor Changes

- add placeholder support to RichTextEditor

## 0.43.0

### Minor Changes

- add TagsInput component for inline tag management

## 0.42.0

### Minor Changes

- improve clearable button positioning in Select component

## 0.41.0

### Minor Changes

- enhance Select component with position prop for SelectContent
- enhance array item editing with titles and descriptions

## 0.40.0

### Minor Changes

- add Popover component and related functionality

## 0.39.0

### Minor Changes

- add tooltip mode for toolbar buttons

### Patch Changes

- ensure proper button functionality and accessibility

## 0.38.1

### Patch Changes

- 2792697: new release
- Updated dependencies [2792697]
  - @pixpilot/shadcn@0.7.1

## 0.38.0

### Minor Changes

- add `iconSize` prop for customizable icon dimensions

### Patch Changes

- update SVG mask class for improved sizing

## 0.37.1

### Patch Changes

- update class name for SVG mask styling

## 0.37.0

### Minor Changes

- add IconToggle component with customizable icons

## 0.36.0

### Minor Changes

- add link and text alignment support

## 0.35.0

### Minor Changes

- refactor editor component and add toolbar

## 0.34.0

### Minor Changes

- rename toolbarOptions to toolbarItems and update related functionality

## 0.33.0

### Minor Changes

- enhance editor functionality and add ToolbarButton component

## 0.32.0

### Minor Changes

- add AlertToast stories

## 0.31.1

### Patch Changes

- rename `popover` prop to `popoverProps` for consistency

## 0.31.0

### Minor Changes

- enhance icon picker with improved button styling and icon display

## 0.30.0

### Minor Changes

- add showValueText and emptyText props
- add tooltips to Array operation buttons

## 0.29.0

### Minor Changes

- refactor theme props in dropdown and switch components

## 0.28.0

### Minor Changes

- remove ThemeToggle component and related stories

## 0.27.0

### Minor Changes

- add theme toggle components and update exports

## 0.26.0

### Minor Changes

- add data-slot attributes for improved accessibility

## 0.25.1

### Patch Changes

- spread `rest` props to `ColorPickerContent`

## 0.25.0

### Minor Changes

- add contentProps for customization and new story

## 0.24.0

### Minor Changes

- fix focus issue and adds contentProps-width

## 0.23.0

### Minor Changes

- add sections prop to control UI rendering

## 0.22.0

### Minor Changes

- add formatDisplayValue prop and enhance ColorPicker stories

## 0.21.0

### Minor Changes

- enhance color picker with preset colors and tooltips

## 0.20.0

### Minor Changes

- add ColorSelect component for color selection

## 0.19.0

### Minor Changes

- add keyboard navigation support for cycle mode

## 0.18.0

### Minor Changes

- add `as` prop to Layout components for flexible element rendering

## 0.17.0

### Minor Changes

- add SliderSelect component and related functionality

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.7.0

## 0.16.1

### Patch Changes

- update input prop type in SliderInput

## 0.16.0

### Minor Changes

- implement Slider and SliderInput components

## 0.15.1

### Patch Changes

- fix npm installation issue
- Updated dependencies [82285a5]
  - @pixpilot/shadcn@0.6.1

## 0.15.0

### Minor Changes

- enhance color parsing and alpha handling

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.6.0

## 0.14.0

### Minor Changes

- add ColorPicker component with Formily integration
- add slot and className to Card component

## 0.13.0

### Minor Changes

- adds ColorPicker component

## 0.12.0

### Minor Changes

- enhance TabsList with customizable className support

### Patch Changes

- correct className handling in TabsList component

## 0.11.0

### Minor Changes

- add ScaledPreview component with customizable scaling
- introduce TabsContext for variant management

## 0.10.0

### Minor Changes

- add Tabs component with variants and stories

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.5.0

## 0.9.1

### Patch Changes

- enhance tooltip functionality for disabled buttons

## 0.9.0

### Minor Changes

- enhanced schema fields

### Patch Changes

- update buttonText handling for file upload

## 0.8.0

### Minor Changes

- add Layout, LayoutHeader, LayoutFooter, and LayoutMain components

## 0.7.0

### Minor Changes

- renames Spinner to CircleLoader

## 0.6.0

### Minor Changes

- add Formily-connected AvatarUpload component

## 0.5.1

### Patch Changes

- fixes bundle type generation issue

## 0.5.0

### Minor Changes

- refactor array components and improve type safety

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.4.0

## 0.4.4

### Patch Changes

- 6c1ff42: ensure release
- Updated dependencies [6c1ff42]
  - @pixpilot/shadcn@0.3.2

## 0.4.3

### Patch Changes

- remove unused export and update bundle settings

## 0.4.2

### Patch Changes

- update imports for Alert and ConfirmationDialog components
- fix import and exports
- Updated dependencies
- Updated dependencies
  - @pixpilot/shadcn@0.3.1

## 0.4.1

### Patch Changes

- disable minification and update external dependencies

## 0.4.0

### Minor Changes

- adds rich text editor
- refactor FileUpload component and add FileUploadItems

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @pixpilot/shadcn@0.3.0

## 0.3.0

### Minor Changes

- enhance file upload integration and configuration
- fix file upload

### Patch Changes

- Updated dependencies
- Updated dependencies
  - @pixpilot/shadcn@0.2.0

## 0.2.0

### Minor Changes

- adds AvatarUpload
- include msw script

## 0.1.0

### Minor Changes

- adds icon selector

## 0.0.7

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.11

## 0.0.6

### Patch Changes

- fix release
- Updated dependencies
  - @pixpilot/shadcn@0.1.10

## 0.0.5

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.9

## 0.0.4

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.8

## 0.0.3

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.7

## 0.0.2

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.6

## 0.0.1

### Patch Changes

- Updated dependencies
  - @pixpilot/shadcn@0.1.0
