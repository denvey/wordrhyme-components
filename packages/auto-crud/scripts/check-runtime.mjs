import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const files = new Set();
const external = new Set();
async function inspect(file) {
  if (files.has(file)) return;
  files.add(file);
  const source = await readFile(file, 'utf8');
  const imports = [
    ...source.matchAll(/\bfrom\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]/g),
    ...source.matchAll(/\bimport\s*['"]([^'"]+)['"]/g),
  ];
  for (const [, id] of imports) {
    if (id.startsWith('.')) await inspect(path.resolve(path.dirname(file), id));
    else external.add(id);
  }
}
await inspect(path.join(dist, 'runtime.js'));
await inspect(path.join(dist, 'runtime.cjs'));
for (const id of external) {
  assert.ok(
    id === 'react' || id === 'zod' || id.startsWith('zod/'),
    `Unexpected UI dependency: ${id}`,
  );
}

const require = createRequire(import.meta.url);
const names = [
  'components',
  'formComponents',
  'tablePagination',
  'dataSources',
  'crudActions',
  'formatDate',
  'setDateFormatter',
];

// Resolve the root entry's actual export bindings without executing unrelated UI
// providers. A duplicate inlined registry or a different shared chunk fails here.
async function cjsBindings() {
  const source = await readFile(path.join(dist, 'index.cjs'), 'utf8');
  const bindings = new Map();
  for (const [, local, file] of source.matchAll(
    /\bconst\s+(\w+)\s*=\s*require\(['"]([^'"]+)['"]\)/g,
  ))
    bindings.set(local, file);
  return Object.fromEntries(
    names.map((key) => {
      const binding = source.match(new RegExp(`exports\\.${key} = (\\w+)\\.(\\w+);`));
      assert.ok(binding && bindings.has(binding[1]), `Root export is not shared: ${key}`);
      return [key, require(path.resolve(dist, bindings.get(binding[1])))[binding[2]]];
    }),
  );
}
const esmRuntime = await import('@wordrhyme/auto-crud/runtime');
const cjsRuntime = require('@wordrhyme/auto-crud/runtime');
const pairs = [
  [await import('@wordrhyme/auto-crud'), esmRuntime],
  [await cjsBindings(), cjsRuntime],
];
for (const [root, runtime] of pairs) {
  for (const name of names) {
    assert.equal(root[name], runtime[name], `Duplicate shared instance: ${name}`);
  }
  runtime.dataSources.register('runtime-export-test', () => [{ value: 'a', label: 'A' }]);
  assert.deepEqual(
    await root.dataSources
      .get('runtime-export-test')
      .load({ field: 'test', type: 'resolve' }),
    [{ value: 'a', label: 'A' }],
  );
  root.dataSources.unregister('runtime-export-test');
  const cleanup = runtime.setDateFormatter(() => 'localized', {
    locale: 'zh-CN',
    timeZone: 'Asia/Shanghai',
  });
  assert.equal(root.formatDate(new Date('2026-01-01T00:00:00Z')), 'localized');
  cleanup();
}
console.log(
  JSON.stringify({
    formats: ['esm', 'cjs'],
    builtRootBindingsShared: true,
    runtimeFiles: files.size,
    external: [...external],
  }),
);
