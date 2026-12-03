import type { SortingState, Updater } from '@tanstack/react-table';
import { useCallback, useMemo } from 'react';
import { useUrlState } from '@/hooks/use-url-state';
import { getSortingStateParser } from '@/lib/parsers';

const sortParam = {
  defaultValue: null,
  parse: (value: string) => value,
  serialize: (value: string | null) => value ?? '',
};
const emptySorting: SortingState = [];
export type TableSortState = readonly [
  SortingState,
  (update: Updater<SortingState>) => void,
];

/** Resolve URLs against the current defaults and columns, including ones loaded after mount. */
export function useSorting(
  key: string,
  defaults = emptySorting,
  columnIds?: Set<string>,
): TableSortState {
  const [raw, setRaw] = useUrlState<string | null>(key, sortParam);
  const parser = useMemo(
    () => getSortingStateParser<Record<string, unknown>>(columnIds),
    [columnIds],
  );
  const resolve = useCallback(
    (value: string | null) =>
      value === null ? defaults : (parser.parse(value) ?? defaults),
    [defaults, parser],
  );
  const sorting = useMemo(() => resolve(raw), [raw, resolve]);
  const setSorting = useCallback(
    (update: Updater<SortingState>) => {
      setRaw((previous) => {
        const next = typeof update === 'function' ? update(resolve(previous)) : update;
        const serialized = parser.serialize(next);
        return serialized === parser.serialize(defaults) ? null : serialized;
      });
    },
    [defaults, parser, resolve, setRaw],
  );
  return [sorting, setSorting] as const;
}
