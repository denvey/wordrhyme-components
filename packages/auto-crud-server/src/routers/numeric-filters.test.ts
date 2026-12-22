import { describe, expect, it } from 'vitest';
import { baseExportInputSchema, baseListInputSchema } from './_factory';

for (const [name, schema] of [
  ['list', baseListInputSchema],
  ['export', baseExportInputSchema],
] as const) {
  describe(`${name} numeric filter validation`, () => {
    const input = (operator: string, value: string | string[]) => ({
      filters: [
        {
          id: 'priceCents',
          filterId: 'priceCents',
          variant: 'range',
          operator,
          value,
        },
      ],
    });

    it.each(['eq', 'ne', 'lt', 'lte', 'gt', 'gte'])(
      'accepts finite scalar %s comparisons',
      (operator) => {
        for (const value of ['100', '0', '-1', '1.5']) {
          expect(schema.safeParse(input(operator, value)).success).toBe(true);
        }
      },
    );

    it.each(['eq', 'ne', 'lt', 'lte', 'gt', 'gte'])(
      'rejects invalid %s values before SQL execution',
      (operator) => {
        for (const value of [
          ['100', ''],
          ['100', '200'],
          '100,',
          'NaN',
          'Infinity',
          '1e999',
          '',
          ' ',
        ]) {
          expect(schema.safeParse(input(operator, value)).success).toBe(false);
        }
      },
    );

    it.each(['isBetween', 'inArray', 'notInArray'])(
      'retains valid %s arrays',
      (operator) => {
        expect(schema.safeParse(input(operator, ['100', '200'])).success).toBe(true);
      },
    );
  });
}
