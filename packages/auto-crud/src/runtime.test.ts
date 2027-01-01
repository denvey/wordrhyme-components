import { afterEach, describe, expect, it } from 'vitest';
import * as runtime from './runtime';
import {
  components,
  dataSources,
  formComponents,
  tablePagination,
} from './lib/registries';
import { crudActions } from './lib/crud-actions';
import { formatDate, setDateFormatter } from './lib/format';

afterEach(() => {
  dataSources.unregister('runtime-test');
  components.unregister('runtime-test');
  setDateFormatter(undefined);
});

describe('lightweight runtime', () => {
  it('reuses the registries consumed by the UI entry', () => {
    expect(runtime.components).toBe(components);
    expect(runtime.formComponents).toBe(formComponents);
    expect(runtime.tablePagination).toBe(tablePagination);
    expect(runtime.dataSources).toBe(dataSources);
    expect(runtime.crudActions).toBe(crudActions);
    runtime.dataSources.register('runtime-test', () => [{ value: 'a', label: 'A' }]);
    expect(dataSources.get('runtime-test')).toBe(runtime.dataSources.get('runtime-test'));
  });

  it('updates the formatter used by UI cells', () => {
    const cleanup = runtime.setDateFormatter(() => 'localized', {
      locale: 'zh-CN',
      timeZone: 'Asia/Shanghai',
    });
    expect(formatDate(new Date('2026-01-01T00:00:00Z'))).toBe('localized');
    cleanup();
    expect(formatDate(new Date('2026-01-01T00:00:00Z'))).not.toBe('localized');
  });
});
