'use client';

import { enUSActionBar, type TableActionBarLocale } from '@/i18n/locale';
import type { Table } from '@tanstack/react-table';
import { ChevronDown, Download, Trash2, X } from 'lucide-react';
import * as React from 'react';
import {
  ActionBar,
  ActionBarClose,
  ActionBarGroup,
  ActionBarItem,
  ActionBarSelection,
  ActionBarSeparator,
} from '@wordrhyme/shadcn-ui';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@wordrhyme/shadcn';
import { getSelectedTableRows } from '@/lib/data-table';
import { exportTableToCSV } from '@/lib/export';
import { positionActions, type ActionPosition } from '@/position';

/** 批量更新字段配置 */
export interface BatchUpdateField {
  /** 字段名 */
  field: string;
  /** 显示标签 */
  label: string;
  /** 可选值 */
  options: Array<{ label: string; value: string }>;
}

export interface BatchActionContext<TData> {
  /** 选中的原始行数据 */
  rows: TData[];
  /** TanStack Table 实例 */
  table: Table<TData>;
  /** 清空当前选择 */
  clearSelection: () => void;
  /** For an expanded contribution, pass the currently available actions to the native bar. */
  renderActions?: (actions: React.ReactNode) => React.ReactNode;
  /** Owner-supplied selection outside the table's fully selected rows. */
  additionalSelection?: unknown;
}

export interface AdditionalSelection {
  count: number;
  value: unknown;
  actionIds: readonly string[];
  clear: () => void;
}

export type BatchBuiltinActionType = 'batchUpdate' | 'export' | 'delete';

export type BatchActionMeta = {
  id?: string;
  order?: number;
  hidden?: boolean;
};

export type BatchBuiltinActionItem<TData> = BatchActionMeta & {
  type: BatchBuiltinActionType;
  /** 替代默认行为 */
  onClick?: (
    rows: TData[],
    context: BatchActionContext<TData>,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => void;
  /** 替代默认标签，仅对 export/delete 生效 */
  label?: string;
  /** 替代整个内置操作的渲染 */
  component?: React.ReactNode | ((context: BatchActionContext<TData>) => React.ReactNode);
};

export type BatchCustomActionItem<TData> = BatchActionMeta & {
  type: 'custom';
  /** 操作文本。传 component 时可省略 */
  label?: string;
  /** Let a stateful component supply separate actions through context.renderActions. */
  expand?: boolean;
  /** 自定义点击行为。传 component 时可省略 */
  onClick?: (
    rows: TData[],
    context: BatchActionContext<TData>,
    event: React.MouseEvent<HTMLButtonElement>,
  ) => void;
  /** 渲染自定义内容 */
  component?: React.ReactNode | ((context: BatchActionContext<TData>) => React.ReactNode);
  /** start/end 仅在无内置项时生效（默认 end）；也可指定锚点的 before/after。 */
  position?: ActionPosition;
  variant?: 'default' | 'destructive';
};

export type BatchActionItem<TData> =
  | BatchBuiltinActionItem<TData>
  | BatchCustomActionItem<TData>;

export type BatchActionConfig<TData> =
  | BatchActionItem<TData>[]
  | ((defaults: BatchBuiltinActionItem<TData>[]) => BatchActionItem<TData>[]);

export interface BatchDeleteConfirmation {
  title: string;
  description: (count: number) => string;
  cancel: string;
  confirm: string;
}

const DEFAULT_DELETE_CONFIRMATION: BatchDeleteConfirmation = {
  title: '确认批量删除',
  description: (count) => `此操作无法撤销。确定要删除选中的 ${count} 条记录吗？`,
  cancel: '取消',
  confirm: '确认删除',
};

const MAX_INLINE_ACTIONS = 4;

type ActionGroup<TData> = {
  key: string;
  render: (context: BatchActionContext<TData>) => React.ReactNode;
};

function isActionGroup<TData>(
  action: React.ReactNode | ActionGroup<TData>,
): action is ActionGroup<TData> {
  return (
    typeof action === 'object' && action !== null && 'render' in action && 'key' in action
  );
}

function isBatchCustomAction<TData>(
  action: BatchActionItem<TData>,
): action is BatchCustomActionItem<TData> {
  return action.type === 'custom';
}

interface AutoTableActionBarProps<TData> {
  table: Table<TData>;
  additionalSelection?: AdditionalSelection;
  locale?: Partial<TableActionBarLocale>;
  onDeleteSelected?: (rows: TData[]) => void;
  /** 批量更新回调 */
  onUpdateSelected?: (rows: TData[], data: Record<string, unknown>) => void;
  /** 批量更新字段配置 */
  batchUpdateFields?: BatchUpdateField[];
  /** 是否启用导出功能 */
  enableExport?: boolean;
  /** 未配置 actions / 只配置 custom actions 时，是否展示默认导出按钮 */
  showDefaultExport?: boolean;
  /** 是否启用删除功能 */
  enableDelete?: boolean;
  /** 额外的操作按钮 */
  extraActions?: React.ReactNode;
  /** 批量操作配置，支持和行操作/顶部工具栏一致的顺序接管语义 */
  actions?: BatchActionConfig<TData>;
  /** 批量删除二次确认文案 */
  deleteConfirmation?: BatchDeleteConfirmation;
}

export function AutoTableActionBar<TData>({
  table,
  additionalSelection,
  locale: localeProp,
  onDeleteSelected,
  onUpdateSelected,
  batchUpdateFields,
  enableExport = true,
  showDefaultExport = true,
  enableDelete = true,
  extraActions,
  actions,
  deleteConfirmation = DEFAULT_DELETE_CONFIRMATION,
}: AutoTableActionBarProps<TData>) {
  const locale = React.useMemo(() => ({ ...enUSActionBar, ...localeProp }), [localeProp]);
  const moreLabel = locale.more ?? enUSActionBar.more;
  const rows = getSelectedTableRows(table);
  const selectedRows = React.useMemo(() => rows.map((row) => row.original), [rows]);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);

  React.useEffect(() => {
    if (selectedRows.length === 0) {
      setDeleteDialogOpen(false);
    }
  }, [selectedRows.length]);

  const clearAdditional = additionalSelection?.clear;
  const clearSelection = React.useCallback(() => {
    table.resetRowSelection(true);
    clearAdditional?.();
  }, [clearAdditional, table]);

  const actionContext = React.useMemo<BatchActionContext<TData>>(
    () => ({
      rows: selectedRows,
      table,
      clearSelection,
      ...(additionalSelection && { additionalSelection: additionalSelection.value }),
    }),
    [selectedRows, table, clearSelection, additionalSelection],
  );

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      if (!open) {
        clearSelection();
      }
    },
    [clearSelection],
  );

  const onExport = React.useCallback(() => {
    exportTableToCSV(table, {
      excludeColumns: ['select', 'actions'],
      onlySelected: true,
    });
  }, [table]);

  const onDelete = React.useCallback(() => {
    if (onDeleteSelected && selectedRows.length > 0) {
      onDeleteSelected(selectedRows);
      clearSelection();
    }
    setDeleteDialogOpen(false);
  }, [selectedRows, onDeleteSelected, clearSelection]);

  const runDeleteAction = React.useCallback(
    (
      action: BatchBuiltinActionItem<TData>,
      event: React.MouseEvent<HTMLButtonElement>,
    ) => {
      if (selectedRows.length === 0) {
        setDeleteDialogOpen(false);
        return;
      }

      if (action.onClick) {
        action.onClick(selectedRows, actionContext, event);
        clearSelection();
        setDeleteDialogOpen(false);
        return;
      }

      onDelete();
    },
    [actionContext, clearSelection, onDelete, selectedRows],
  );

  const handleBatchUpdate = React.useCallback(
    (field: string, value: string) => {
      if (onUpdateSelected) {
        onUpdateSelected(selectedRows, { [field]: value });
        clearSelection();
      }
    },
    [selectedRows, onUpdateSelected, clearSelection],
  );

  const renderComponent = React.useCallback(
    (component: NonNullable<BatchActionItem<TData>['component']>, key: string) => {
      const content =
        typeof component === 'function' ? component(actionContext) : component;
      if (content == null || typeof content === 'boolean') return null;
      return <React.Fragment key={key}>{content}</React.Fragment>;
    },
    [actionContext],
  );

  const renderBatchUpdate = React.useCallback(
    (keyPrefix = 'batch-update') =>
      batchUpdateFields?.map((fieldConfig) => (
        <DropdownMenu key={`${keyPrefix}-${fieldConfig.field}`}>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="h-7 gap-1 px-2">
              {fieldConfig.label}
              <ChevronDown className="size-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start">
            {fieldConfig.options.map((option) => (
              <DropdownMenuItem
                key={option.value}
                onClick={() => handleBatchUpdate(fieldConfig.field, option.value)}
              >
                {option.label}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      )),
    [batchUpdateFields, handleBatchUpdate],
  );

  const renderBuiltinAction = React.useCallback(
    (action: BatchBuiltinActionItem<TData>) => {
      const visible =
        action.type === 'batchUpdate'
          ? !!onUpdateSelected && !!batchUpdateFields?.length
          : action.type === 'export'
            ? enableExport
            : enableDelete && !!onDeleteSelected;

      if (!visible) return null;

      if (action.component) {
        return renderComponent(action.component, action.id ?? action.type);
      }

      if (action.type === 'batchUpdate') {
        return renderBatchUpdate(action.type);
      }

      if (action.type === 'export') {
        return (
          <ActionBarItem
            key="export"
            onClick={(event) =>
              action.onClick
                ? action.onClick(selectedRows, actionContext, event)
                : onExport()
            }
          >
            <Download />
            {action.label ?? locale.export}
          </ActionBarItem>
        );
      }

      if (action.type === 'delete') {
        return (
          <AlertDialog
            key="delete"
            open={deleteDialogOpen}
            onOpenChange={setDeleteDialogOpen}
          >
            <ActionBarItem
              variant="destructive"
              onClick={() => setDeleteDialogOpen(true)}
              onSelect={(event) => event.preventDefault()}
            >
              <Trash2 />
              {action.label ?? locale.delete}
            </ActionBarItem>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{deleteConfirmation.title}</AlertDialogTitle>
                <AlertDialogDescription>
                  {deleteConfirmation.description(selectedRows.length)}
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>{deleteConfirmation.cancel}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30"
                  disabled={selectedRows.length === 0}
                  onClick={(event) => runDeleteAction(action, event)}
                >
                  {deleteConfirmation.confirm}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        );
      }

      return null;
    },
    [
      actionContext,
      batchUpdateFields?.length,
      locale,
      enableDelete,
      enableExport,
      deleteConfirmation,
      deleteDialogOpen,
      onDelete,
      onDeleteSelected,
      onUpdateSelected,
      onExport,
      renderBatchUpdate,
      renderComponent,
      runDeleteAction,
      selectedRows,
    ],
  );

  const renderCustomAction = React.useCallback(
    (action: BatchCustomActionItem<TData>, index: number) => {
      if (action.expand && typeof action.component === 'function') {
        return { key: action.id ?? `custom-${index}`, render: action.component };
      }
      if (action.component) {
        return renderComponent(action.component, action.id ?? `custom-${index}`);
      }

      if (!action.label || !action.onClick) return null;

      return (
        <ActionBarItem
          key={action.id ?? `custom-${index}`}
          variant={action.variant === 'destructive' ? 'destructive' : 'secondary'}
          onClick={(event) => action.onClick?.(selectedRows, actionContext, event)}
        >
          {action.label}
        </ActionBarItem>
      );
    },
    [actionContext, renderComponent, selectedRows],
  );

  const renderedActions = React.useMemo(() => {
    const defaults: BatchBuiltinActionItem<TData>[] = [
      { type: 'batchUpdate' },
      { type: 'export' },
      { type: 'delete' },
    ];
    const configuredActions = typeof actions === 'function' ? actions(defaults) : actions;
    if (selectedRows.length === 0) {
      if (!additionalSelection || additionalSelection.count <= 0) return null;
      return configuredActions
        ?.filter(isBatchCustomAction)
        .filter(
          (action) =>
            !action.hidden &&
            Boolean(action.component) &&
            action.id !== undefined &&
            additionalSelection.actionIds.includes(action.id),
        )
        .map(renderCustomAction);
    }
    let resolvedActions = configuredActions?.filter((action) => !action.hidden);

    if (configuredActions === undefined) {
      return [
        renderBuiltinAction({ type: 'batchUpdate' }),
        extraActions,
        showDefaultExport && renderBuiltinAction({ type: 'export' }),
        renderBuiltinAction({ type: 'delete' }),
      ];
    }

    if (!resolvedActions || resolvedActions.length === 0) {
      return null;
    }

    let hasBuiltin = resolvedActions.some((action) => action.type !== 'custom');

    if (
      resolvedActions.some(
        (action) => 'position' in action && typeof action.position === 'object',
      )
    ) {
      if (!hasBuiltin) {
        resolvedActions = positionActions<BatchActionItem<TData>>(
          [
            { type: 'batchUpdate' },
            ...(extraActions
              ? [{ type: 'custom' as const, component: extraActions }]
              : []),
            ...(showDefaultExport ? [{ type: 'export' as const }] : []),
            { type: 'delete' },
          ],
          resolvedActions,
        );
        hasBuiltin = true;
      } else {
        resolvedActions = positionActions(resolvedActions);
      }
    }

    if (!hasBuiltin) {
      const startNodes = resolvedActions
        .filter(isBatchCustomAction)
        .filter((action) => action.position === 'start')
        .map((action, index) => renderCustomAction(action, index));
      const endNodes = resolvedActions
        .filter(isBatchCustomAction)
        .filter((action) => action.position !== 'start')
        .map((action, index) => renderCustomAction(action, index));

      return [
        startNodes,
        renderBuiltinAction({ type: 'batchUpdate' }),
        extraActions,
        showDefaultExport && renderBuiltinAction({ type: 'export' }),
        renderBuiltinAction({ type: 'delete' }),
        endNodes,
      ];
    }

    return resolvedActions.map((action, index) => {
      if (action.type === 'custom') {
        return renderCustomAction(action, index);
      }
      return renderBuiltinAction(action);
    });
  }, [
    actions,
    additionalSelection,
    extraActions,
    renderBuiltinAction,
    renderCustomAction,
    selectedRows.length,
    showDefaultExport,
  ]);

  const count = rows.length + (additionalSelection?.count ?? 0);
  const renderBar = (actions: React.ReactNode[]) => {
    const visibleActions = React.Children.toArray(actions);
    const inlineActions = visibleActions.slice(0, MAX_INLINE_ACTIONS);
    const overflowActions = visibleActions.slice(MAX_INLINE_ACTIONS);

    return (
      <ActionBar
        open={count > 0}
        onOpenChange={onOpenChange}
        align="center"
        className="w-max max-w-[calc(100%-2rem)]"
      >
        <ActionBarSelection className="shrink-0 whitespace-nowrap">
          <span className="font-medium">{locale.selected(count)}</span>
          <ActionBarSeparator />
          <ActionBarClose aria-label={locale.clearSelection}>
            <X />
          </ActionBarClose>
        </ActionBarSelection>
        {inlineActions.length > 0 && (
          <>
            <ActionBarSeparator className="shrink-0" />
            <ActionBarGroup className="min-w-0">
              <div className="-m-1 flex min-w-0 items-center gap-2 overflow-x-auto p-1 [&>*]:shrink-0">
                {inlineActions}
              </div>
              {overflowActions.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild>
                    <ActionBarItem
                      className="shrink-0"
                      onSelect={(event) => event.preventDefault()}
                    >
                      {moreLabel}
                      <ChevronDown />
                    </ActionBarItem>
                  </PopoverTrigger>
                  <PopoverContent
                    aria-label={moreLabel}
                    side="top"
                    align="end"
                    className="max-h-(--radix-popover-content-available-height) w-max max-w-(--radix-popover-content-available-width) overflow-y-auto p-1"
                  >
                    <ActionBarGroup
                      orientation="vertical"
                      className="gap-1 [&>button]:justify-start"
                    >
                      {overflowActions}
                    </ActionBarGroup>
                  </PopoverContent>
                </Popover>
              )}
            </ActionBarGroup>
          </>
        )}
      </ActionBar>
    );
  };

  // The providers stay mounted when their actions become available or move into More.
  const entries = (renderedActions ?? []).flat();
  const renderGroups = (start: number, visible: React.ReactNode[]): React.ReactNode => {
    const next = [...visible];
    for (let index = start; index < entries.length; index++) {
      const entry = entries[index];
      if (isActionGroup<TData>(entry)) {
        return (
          <React.Fragment key={entry.key}>
            {entry.render({
              ...actionContext,
              renderActions: (actions) => renderGroups(index + 1, [...next, actions]),
            })}
          </React.Fragment>
        );
      }
      next.push(entry);
    }
    return renderBar(next);
  };
  return renderGroups(0, []);
}
