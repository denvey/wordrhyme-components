import { describe, expect, it } from 'vitest';
import { applyReadableFilters, parseReadableFilters } from './readable-filters';

const columns = [{ id: 'priceCents', meta: { variant: 'range' as const } }];

describe('numeric readable filters', () => {
  it.each(['eq', 'ne', 'lt', 'lte', 'gt', 'gte'])(
    'keeps %s comparisons scalar through URL round trips',
    (operator) => {
      const params = new URLSearchParams({ priceCents: '100', priceCents__op: operator });
      const filters = parseReadableFilters(params, columns);
      expect(filters).toEqual([
        {
          id: 'priceCents',
          variant: 'range',
          operator,
          value: '100',
          filterId: 'priceCents',
        },
      ]);
      expect(
        parseReadableFilters(
          applyReadableFilters(new URLSearchParams(), columns, filters),
          columns,
        ),
      ).toEqual(filters);
    },
  );

  it('reads old scalar URLs without an explicit operator', () => {
    expect(
      parseReadableFilters(new URLSearchParams('priceCents=100'), columns)[0],
    ).toMatchObject({ operator: 'eq', value: '100' });
  });

  it.each([
    ['isBetween', '100,200', ['100', '200']],
    ['isBetween', '100,', ['100', '']],
    ['inArray', '100,200', ['100', '200']],
    ['notInArray', '100,200', ['100', '200']],
  ])('retains arrays for %s', (operator, value, expected) => {
    const filters = parseReadableFilters(
      new URLSearchParams({ priceCents: value, priceCents__op: operator }),
      columns,
    );
    expect(filters[0]?.value).toEqual(expected);
    expect(
      parseReadableFilters(
        applyReadableFilters(new URLSearchParams(), columns, filters),
        columns,
      ),
    ).toEqual(filters);
  });

  it('preserves date-range equality and other filters', () => {
    const filters = parseReadableFilters(
      new URLSearchParams('createdAt=1,2&status=draft&sort=priceCents.desc'),
      [
        { id: 'createdAt', meta: { variant: 'dateRange' as const } },
        { id: 'status', meta: { variant: 'select' as const } },
      ],
    );
    expect(filters.map(({ value }) => value)).toEqual([['1', '2'], 'draft']);
  });
});
