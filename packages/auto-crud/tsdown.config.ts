import { defineConfig } from 'tsdown';
import { buildStyles } from '@internal/tsdown-config/styles';
import path from 'path';
import { fileURLToPath } from 'url';
import { dirname } from 'path';

export default defineConfig({
  entry: ['src/index.ts', 'src/position.ts', 'src/runtime.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  // Both public entries must use the same registry and formatter instances.
  splitting: true,
  treeshake: true,
  hooks: {
    'build:done': (ctx) =>
      buildStyles(
        ctx,
        '@wordrhyme/formily-shadcn',
        './node_modules/@wordrhyme/ui/dist/**/*.js',
      ),
  },
  resolve: {
    alias: {
      '@': path.resolve(dirname(fileURLToPath(import.meta.url)), 'src'),
    },
  },
  tsconfig: 'tsconfig.json',
  external: [
    'react',
    'react-dom',
    'react/jsx-runtime',
    'zod',
    '@wordrhyme/ui',
    '@wordrhyme/shadcn',
    '@wordrhyme/shadcn-ui',
    '@formily/core',
    '@formily/react',
    '@formily/reactive',
    '@formily/json-schema',
    '@tanstack/react-table',
    '@tanstack/react-virtual',
    'lucide-react',
    'sonner',
    'exceljs',
    'vaul',
    'cmdk',
    'date-fns',
    'react-day-picker',
    'clsx',
    'tailwind-merge',
    'class-variance-authority',
  ],
});
