# @wordrhyme/auto-crud-server

> tRPC server utilities for auto-crud - automatic CRUD routers for Drizzle ORM

为 Drizzle ORM 表自动生成 tRPC CRUD 路由，支持分页、排序、高级过滤。

[![npm version](https://img.shields.io/npm/v/@wordrhyme/auto-crud-server.svg)](https://www.npmjs.com/package/@wordrhyme/auto-crud-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

---

## ✨ 特性

- 🚀 **零代码 CRUD**: 一行代码生成完整 CRUD 路由
- 🔒 **类型安全**: 完整的 TypeScript 类型推断
- 🎯 **高级过滤**: 支持多条件、多操作符（等于、包含、范围等）
- 📊 **排序分页**: 内置分页和多字段排序支持
- 🔌 **Drizzle 集成**: 无缝集成 Drizzle ORM
- 🌐 **tRPC 原生**: 基于 tRPC v11 构建
- 📦 **零依赖**: 所有依赖都是 peer dependencies

---

## 📦 安装

```bash
# pnpm
pnpm add @wordrhyme/auto-crud-server

# npm
npm install @wordrhyme/auto-crud-server

# yarn
yarn add @wordrhyme/auto-crud-server
```

### Peer Dependencies

```json
{
  "@trpc/server": "^11.0.0",
  "drizzle-orm": "^0.40.0",
  "zod": "^3.0.0 || ^4.0.0"
}
```

---

## 🚀 快速开始

### 步骤 1: 定义数据库 Schema

```typescript
// src/db/schema.ts
import { pgTable, varchar, real, boolean, timestamp } from 'drizzle-orm/pg-core';

export const tasks = pgTable('tasks', {
  id: varchar('id', { length: 30 }).primaryKey(),
  title: varchar('title', { length: 128 }).notNull(),
  status: varchar('status', {
    enum: ['todo', 'in-progress', 'done', 'canceled'],
  })
    .notNull()
    .default('todo'),
  priority: varchar('priority', {
    enum: ['low', 'medium', 'high'],
  })
    .notNull()
    .default('low'),
  estimatedHours: real('estimated_hours').default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});
```

### 步骤 2: 创建 CRUD 路由

```typescript
// src/server/routers/tasks.ts
import { createCrudRouter } from '@wordrhyme/auto-crud-server';
import { tasks } from '@/db/schema';

// 🚀 零配置！一行代码生成完整 CRUD 路由
export const tasksRouter = createCrudRouter({
  table: tasks,
  // Schema 自动从 table 派生，排除平台托管字段
});
```

**或者，显式传入 Schema：**

```typescript
import { createCrudRouter } from '@wordrhyme/auto-crud-server';
import { tasks } from '@/db/schema';
import { createSelectSchema } from 'drizzle-zod';

// 从 Drizzle Schema 自动生成 Zod Schema
const taskSchema = createSelectSchema(tasks).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const tasksRouter = createCrudRouter({
  table: tasks,
  schema: taskSchema, // 主 Schema（用于 create/upsert）
  // updateSchema 自动派生为 schema.partial()
});
```

### 步骤 3: 汇总路由

```typescript
// src/server/routers/index.ts
import { router } from '../trpc';
import { tasksRouter } from './tasks';

export const appRouter = router({
  tasks: tasksRouter,
});

export type AppRouter = typeof appRouter;
```

### 步骤 4: 创建 API 路由处理器

```typescript
// src/app/api/trpc/[trpc]/route.ts (Next.js App Router)
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from '@/server/routers';
import { db } from '@/db';

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: '/api/trpc',
    req,
    router: appRouter,
    createContext: () => ({ db }),
  });

export { handler as GET, handler as POST };
```

---

## 📖 自动生成的路由

`createCrudRouter` 会自动生成以下 8 个路由：

### 1. `list` - 列表查询

**输入**:

```typescript
{
  page: number;           // 页码（从 1 开始）
  perPage: number;        // 每页条数
  sort?: Array<{          // 排序
    id: string;           // 字段名
    desc: boolean;        // 是否降序
  }>;
  filters?: Array<{       // 过滤条件
    id: string;           // 字段名
    value: any;           // 值
    operator: string;     // 操作符
    variant: string;      // 筛选器类型
  }>;
  joinOperator?: "and" | "or";  // 多条件连接方式
}
```

未传 `sort` 或传空数组时，如果表存在 `createdAt` 且未被 `sortableColumns`
白名单排除，列表默认按 `createdAt` 降序返回。存在有效排序时，服务端会自动追加
主键作为同方向的稳定排序条件，避免 OFFSET 分页在相同排序值之间漂移。

**输出**:

```typescript
{
  data: Task[];           // 数据列表
  total: number;          // 总条数
}
```

**示例**:

```typescript
const result = await trpc.tasks.list({
  page: 1,
  perPage: 10,
  sort: [{ id: 'createdAt', desc: true }],
  filters: [
    { id: 'status', value: 'done', operator: 'eq', variant: 'select' },
    { id: 'priority', value: 'high', operator: 'eq', variant: 'select' },
  ],
  joinOperator: 'and',
});
```

### 2. `get` - 单条查询

**输入**:

```typescript
{
  id: string;
}
```

**输出**:

```typescript
Task;
```

**示例**:

```typescript
const task = await trpc.tasks.get({ id: '123' });
```

### 3. `create` - 创建

**输入**:

```typescript
Omit<Task, 'id' | 'createdAt' | 'updatedAt'>;
```

**输出**:

```typescript
Task;
```

**示例**:

```typescript
const newTask = await trpc.tasks.create({
  title: 'New Task',
  status: 'todo',
  priority: 'high',
});
```

### 4. `update` - 更新

**输入**:

```typescript
{
  id: string;
  data: Partial<Omit<Task, 'id' | 'createdAt' | 'updatedAt'>>;
}
```

**输出**:

```typescript
Task;
```

**示例**:

```typescript
const updatedTask = await trpc.tasks.update({
  id: '123',
  data: { status: 'done' },
});
```

### 5. `delete` - 删除

**输入**:

```typescript
{
  id: string;
}
```

**输出**:

```typescript
void
```

**示例**:

```typescript
await trpc.tasks.delete({ id: '123' });
```

### 6. `deleteMany` - 批量删除

**输入**:

```typescript
{ ids: string[] }
```

**输出**:

```typescript
void
```

**示例**:

```typescript
await trpc.tasks.deleteMany({ ids: ['1', '2', '3'] });
```

### 7. `updateMany` - 批量更新

**输入**:

```typescript
{
  ids: string[];
  data: Partial<Omit<Task, "id" | "createdAt" | "updatedAt">>;
}
```

**输出**:

```typescript
{
  updated: number;
}
```

**示例**:

```typescript
await trpc.tasks.updateMany({
  ids: ['1', '2', '3'],
  data: { status: 'done' },
});
```

### 8. `upsert` - 存在则更新，不存在则创建

**输入**:

```typescript
Omit<Task, 'createdAt' | 'updatedAt'>; // 需要包含 id
```

**输出**:

```typescript
{
  data: Task; // 创建或更新后的记录
  isNew: boolean; // true = 新建, false = 更新
}
```

**示例**:

```typescript
// 如果 id="123" 存在则更新，不存在则创建
const { data, isNew } = await trpc.tasks.upsert({
  id: '123',
  title: 'My Task',
  status: 'todo',
});

if (isNew) {
  console.log('Created new task');
} else {
  console.log('Updated existing task');
}
```

**适用场景**：

- 同步外部数据
- 幂等导入
- 配置项更新

---

## 🎯 高级过滤

### 支持的操作符

| 操作符      | 说明       | 示例                                              |
| ----------- | ---------- | ------------------------------------------------- |
| `eq`        | 等于       | `status = "done"`                                 |
| `ne`        | 不等于     | `status != "canceled"`                            |
| `gt`        | 大于       | `estimatedHours > 5`                              |
| `gte`       | 大于等于   | `estimatedHours >= 5`                             |
| `lt`        | 小于       | `estimatedHours < 10`                             |
| `lte`       | 小于等于   | `estimatedHours <= 10`                            |
| `like`      | 包含       | `title LIKE "%bug%"`                              |
| `notLike`   | 不包含     | `title NOT LIKE "%test%"`                         |
| `in`        | 在列表中   | `status IN ["todo", "in-progress"]`               |
| `notIn`     | 不在列表中 | `status NOT IN ["canceled"]`                      |
| `between`   | 范围       | `createdAt BETWEEN "2024-01-01" AND "2024-12-31"` |
| `isNull`    | 为空       | `description IS NULL`                             |
| `isNotNull` | 不为空     | `description IS NOT NULL`                         |

### 过滤示例

#### 单条件过滤

```typescript
await trpc.tasks.list({
  page: 1,
  perPage: 10,
  filters: [{ id: 'status', value: 'done', operator: 'eq', variant: 'select' }],
});
```

#### 多条件 AND 过滤

```typescript
await trpc.tasks.list({
  page: 1,
  perPage: 10,
  filters: [
    { id: 'status', value: 'done', operator: 'eq', variant: 'select' },
    { id: 'priority', value: 'high', operator: 'eq', variant: 'select' },
  ],
  joinOperator: 'and', // status = "done" AND priority = "high"
});
```

#### 多条件 OR 过滤

```typescript
await trpc.tasks.list({
  page: 1,
  perPage: 10,
  filters: [
    { id: 'status', value: 'todo', operator: 'eq', variant: 'select' },
    { id: 'status', value: 'in-progress', operator: 'eq', variant: 'select' },
  ],
  joinOperator: 'or', // status = "todo" OR status = "in-progress"
});
```

#### 范围过滤

```typescript
await trpc.tasks.list({
  page: 1,
  perPage: 10,
  filters: [
    {
      id: 'createdAt',
      value: ['2024-01-01', '2024-12-31'],
      operator: 'between',
      variant: 'dateRange',
    },
  ],
});
```

#### 模糊搜索

```typescript
await trpc.tasks.list({
  page: 1,
  perPage: 10,
  filters: [{ id: 'title', value: 'bug', operator: 'like', variant: 'text' }],
});
```

---

## 🔧 API 参考

### `createCrudRouter(config)`

创建 CRUD 路由。

#### 参数

```typescript
interface CrudRouterConfig<TTable, TSelect, TInsert, TUpdate> {
  // ========== 必填 ==========
  table: TTable; // Drizzle 表定义

  // ========== Schema 配置（可选） ==========
  schema?: z.ZodType<TInsert>; // 主 Schema（用于 create/upsert）
  updateSchema?: z.ZodType<TUpdate>; // 更新 Schema（覆盖自动派生）
  selectSchema?: z.ZodType<TSelect>; // 查询返回 Schema
  listInputSchema?: z.ZodType; // list 输入 Schema（可扩展）
  getInputSchema?: z.ZodType; // get 输入 Schema（可扩展）
  exportInputSchema?: z.ZodType; // export 输入 Schema（可扩展）

  // ========== 其他配置 ==========
  idField?: string; // ID 字段名，默认 "id"
  filterableColumns?: CrudColumnRef<TTable>[]; // 可过滤字段白名单
  sortableColumns?: CrudColumnRef<TTable>[]; // 可排序字段白名单
  omitFields?: string[]; // 自动派生时额外排除的业务字段
  // 默认已排除 ["id", "createdAt", "updatedAt", "createdBy", "createdByType", "updatedBy", "updatedByType"]
}
```

#### Schema 派生规则

| 配置              | 派生行为                                             |
| ----------------- | ---------------------------------------------------- |
| 无 `schema`       | 从 `table` 自动派生，排除默认托管字段和 `omitFields` |
| 无 `updateSchema` | 从 `schema.partial().refine(nonEmpty)` 派生          |
| 无 `selectSchema` | 若有 `schema` 则使用它，否则从 `table` 派生          |

#### 使用示例

```typescript
// 1. 零配置 - 全部自动派生
const tasksRouter = createCrudRouter({
  table: tasks,
});

// 2. 传入 schema，updateSchema 自动派生
const postsRouter = createCrudRouter({
  table: posts,
  schema: postSchema,
});

// 3. 传入 schema + 自定义 updateSchema
const usersRouter = createCrudRouter({
  table: users,
  schema: userSchema,
  updateSchema: customUpdateSchema,
});

// 4. 自定义排除字段
const ordersRouter = createCrudRouter({
  table: orders,
  omitFields: ['internalCode'],
});
```

### 扩展读取输入

默认 `list` 输入为 `baseListInputSchema`：

```typescript
{
  page: number;
  perPage: number;
  sort?: Array<{ id: string; desc: boolean }>;
  filters?: Array<FilterItem>;
  joinOperator: "and" | "or";
}
```

业务侧可以用 `baseListInputSchema.extend(...)` 增加自定义参数，不需要覆盖
`list` procedure。自定义字段会保留在 `middleware.list` 的 `input` 中。

```typescript
import { baseListInputSchema, createCrudRouter } from '@wordrhyme/auto-crud-server';
import { z } from 'zod';

const productsRouter = createCrudRouter({
  table: shopProducts,
  idField: 'spuId',
  schema: createProductSchema,
  updateSchema: updateProductSchema,
  listInputSchema: baseListInputSchema.extend({
    total: z.boolean().optional(),
    include: z
      .object({
        skus: z.boolean().optional(),
      })
      .optional(),
  }),
  middleware: {
    list: async ({ ctx, input, next }) => {
      const result = await next(input);
      if (!input.include?.skus) return result;
      return attachSkus(ctx, result);
    },
  },
});

// 调用方
await trpc.products.list.query({
  page: 1,
  perPage: 20,
  include: { skus: true },
});
```

列表默认查询总数，响应的 `total` 是符合筛选条件的总条数。按上例在列表输入中声明
`total` 后，调用 `list.query({ total: false })` 会跳过计数，响应省略 `total`，
并以 `pageCount: -1` 表示总页数未知。省略参数或传入 `total: true` 时仍返回精确总数。
如果使用联合输入，只有命中的对象分支显式声明了 `total` 才支持跳过计数。

`get` 也可以扩展。默认仍兼容 `get("spu_1")`，业务侧如需详情页按需挂载关联数据，可以改成对象输入：

```typescript
import { baseGetInputSchema, createCrudRouter } from '@wordrhyme/auto-crud-server';
import { z } from 'zod';

const productsRouter = createCrudRouter({
  table: shopProducts,
  idField: 'spuId',
  schema: createProductSchema,
  updateSchema: updateProductSchema,
  getInputSchema: baseGetInputSchema.extend({
    include: z.object({ skus: z.boolean().optional() }).optional(),
  }),
  middleware: {
    get: async ({ ctx, input, next }) => {
      const product = await next(input);
      if (!product || typeof input === 'string' || !input.include?.skus) {
        return product;
      }
      return attachProductSkus(ctx, product);
    },
  },
});

await trpc.products.get.query({
  id: 'spu_1',
  include: { skus: true },
});
```

`export` 支持同样的扩展方式，默认导出逻辑只读取 `sort`、`filters`、`joinOperator` 和 `limit`：

```typescript
import { baseExportInputSchema, createCrudRouter } from '@wordrhyme/auto-crud-server';
import { z } from 'zod';

const productsRouter = createCrudRouter({
  table: shopProducts,
  schema: createProductSchema,
  updateSchema: updateProductSchema,
  exportInputSchema: baseExportInputSchema.extend({
    format: z.enum(['csv', 'xlsx']).optional(),
  }),
  middleware: {
    export: async ({ input, next }) => {
      const result = await next(input);
      return input.format === 'xlsx' ? toXlsxExport(result) : result;
    },
  },
});

await trpc.products.export.query({
  limit: 1000,
  format: 'xlsx',
});
```

写入类内置方法（`create`、`update`、`upsert`、`createMany`）不提供通用控制参数扩展；它们的输入字段会进入默认写入逻辑。需要 `dryRun`、`notify` 等控制参数时，建议单独设计 envelope 或自定义业务 procedure。

#### 返回值

```typescript
// 返回增强的 tRPC router，带有 .procedures 属性
{
  // 标准 tRPC router（可直接嵌套到 appRouter）
  ...routerMethods,

  // 可 spread 的 procedures 对象（用于扩展自定义路由）
  procedures: {
    list: Procedure<ListInput, ListOutput>,
    get: Procedure<string | { id: string, ...extra }, TSelect>,
    create: Procedure<TInsert, TSelect>,
    update: Procedure<{ id: string, data: TUpdate }, TSelect>,
    delete: Procedure<string, TSelect>,
    deleteMany: Procedure<string[], { deleted: number }>,
    updateMany: Procedure<{ ids: string[], data: TUpdate }, { updated: number }>,
    upsert: Procedure<TInsert, { data: TSelect, isNew: boolean }>,
  }
}
```

---

## 🔐 权限控制

### 使用 procedure 配置

```typescript
import { createCrudRouter } from '@wordrhyme/auto-crud-server';
import { protectedProcedure, adminProcedure, publicProcedure } from '../trpc';

export const tasksRouter = createCrudRouter({
  table: tasks,
  // 按操作指定不同的 procedure
  procedure: {
    list: publicProcedure, // 公开读
    get: publicProcedure,
    create: protectedProcedure, // 需要登录
    update: protectedProcedure,
    delete: adminProcedure, // 需要管理员
    default: protectedProcedure,
  },
});
```

### 使用 guard（操作级守卫）

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  guard: (ctx, operation) => {
    // 删除操作需要管理员权限
    if (operation === 'delete') {
      return ctx.user.role === 'admin';
    }
    // 其他操作需要登录
    return !!ctx.user;
  },
});
```

### 使用 scope（行级过滤 RLS）

```typescript
import { eq } from 'drizzle-orm';

export const tasksRouter = createCrudRouter({
  table: tasks,
  // 自动注入到所有查询的 WHERE 子句
  scope: (ctx, table, operation) => {
    return eq(table.tenantId, ctx.user.tenantId);
  },
});
```

### 使用 authorize（资源级检查 ABAC）

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  // 在 get/update/delete 时，预取资源后调用
  authorize: (ctx, resource, operation) => {
    return resource.ownerId === ctx.user.id;
  },
});
```

### 使用 inject（强制注入字段）

`inject` 继续覆盖普通字段。`upsert` 显式提供的 `idField` 用于预查、授权及 INSERT 冲突定位，不会被 create 注入替换。未提供主键且输入 schema 允许省略时，仍可由 create 注入生成。普通 create 仍允许注入覆盖主键。

单条 `upsert` 和 `import({ onConflict: 'upsert' })` 发生冲突时，update 注入优先于输入值，但不会修改主键。批量导入依靠返回的主键匹配每行的扩展字段。

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  // 写入时强制覆盖字段（防止伪造）
  inject: (ctx, operation) => ({
    tenantId: ctx.user.tenantId,
    ...(operation === 'create' ? { createdBy: ctx.user.id } : { updatedBy: ctx.user.id }),
  }),
});
```

---

## 🎨 自定义扩展

### 添加自定义路由（推荐方式）

使用 `.procedures` 属性 spread 出 CRUD 路由，然后添加自定义路由：

```typescript
import { createCrudRouter, router } from '@wordrhyme/auto-crud-server';
import { protectedProcedure } from '../trpc';
import { z } from 'zod';

// 创建基础 CRUD
const tasksCrud = createCrudRouter({
  table: tasks,
});

// 使用 .procedures spread 并添加自定义路由
export const tasksRouter = router({
  ...tasksCrud.procedures,

  // 自定义路由：归档
  archive: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      return ctx.db.update(tasks).set({ archived: true }).where(eq(tasks.id, input.id));
    }),

  // 自定义路由：取消归档
  unarchive: protectedProcedure
    .input(z.object({ id: z.string() }))
    .mutation(async ({ input, ctx }) => {
      return ctx.db.update(tasks).set({ archived: false }).where(eq(tasks.id, input.id));
    }),
});
```

### 直接使用（不需要扩展时）

如果不需要添加自定义路由，可以直接使用返回的 router：

```typescript
const tasksCrud = createCrudRouter({
  table: tasks,
});

// 直接嵌套到 appRouter
export const appRouter = router({
  tasks: tasksCrud,
});
```

### 自定义过滤逻辑

```typescript
// 通过 middleware 调整输入，继续复用内置分页/排序/过滤/count/scope/guard
const tasksCrud = createCrudRouter({
  table: tasks,
  middleware: {
    list: async ({ input, next }) => {
      const filters = input.filters?.map((filter) => {
        if (filter.id === 'customField') {
          return { ...filter, operator: 'custom' };
        }
        return filter;
      });

      return next({ ...input, filters });
    },
  },
});
```

---

## 🔄 生命周期中间件

使用 `middleware` 配置在 CRUD 操作前后注入自定义逻辑，类似 tRPC middleware 模式。

### 完整控制模式

```typescript
import { createCrudRouter } from '@wordrhyme/auto-crud-server';

const tasksRouter = createCrudRouter({
  table: tasks,

  // 中间件：完全控制操作流程
  middleware: {
    // 创建：修改输入 + 执行副作用
    create: async ({ ctx, input, next }) => {
      // 1. 修改输入数据
      const data = { ...input, slug: slugify(input.title), createdBy: ctx.user.id };

      // 2. 执行核心操作
      const result = await next(data);

      // 3. 执行副作用
      await sendNotification(result);
      await logAudit(ctx.user, 'create', result);

      // 4. 返回结果（可修改）
      return result;
    },

    // 更新：可访问原记录
    update: async ({ ctx, id, data, existing, next }) => {
      // 检查权限
      if (existing.ownerId !== ctx.user.id) {
        throw new Error('Forbidden');
      }
      return next(data);
    },

    // 删除：条件拦截
    delete: async ({ ctx, id, existing, next }) => {
      if (existing.status === 'locked') {
        throw new Error('Cannot delete locked resource');
      }
      return next();
    },
  },
});
```

### 使用便捷工具函数

对于简单场景，使用工具函数简化代码：

```typescript
import {
  createCrudRouter,
  afterMiddleware,
  beforeMiddleware,
  afterCreate,
  beforeCreate,
} from '@wordrhyme/auto-crud-server';

const tasksRouter = createCrudRouter({
  table: tasks,

  middleware: {
    // 简单副作用：只在操作后执行
    create: afterMiddleware(async (ctx, result) => {
      await sendEmail(result);
      await logAudit(ctx.user, 'create', result);
    }),

    // 修改输入：只在操作前执行
    update: beforeMiddleware(async (ctx, data) => {
      return { ...data, updatedAt: new Date(), updatedBy: ctx.user.id };
    }),

    // 类型安全的便捷函数
    delete: afterDelete(async (ctx, deleted) => {
      await cleanupRelatedData(deleted.id);
    }),
  },
});
```

### 可用的工具函数

| 函数                           | 用途               | 示例                 |
| ------------------------------ | ------------------ | -------------------- |
| `afterMiddleware(fn)`          | 操作后执行副作用   | 日志、通知、审计     |
| `afterMiddlewareTransform(fn)` | 操作后修改返回值   | 添加计算字段         |
| `beforeMiddleware(fn)`         | 操作前修改输入     | 注入用户ID、生成slug |
| `composeMiddleware(...fns)`    | 组合多个中间件     | 复杂场景             |
| `afterList`, `beforeList`      | list 操作专用      | 分页后处理           |
| `afterCreate`, `beforeCreate`  | create 操作专用    | 创建通知             |
| `afterUpdate`, `afterDelete`   | update/delete 专用 | 更新/删除通知        |

---

## 🔌 与其他库集成

### 与 Drizzle ORM 集成

```typescript
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const client = postgres(process.env.DATABASE_URL!);
export const db = drizzle(client, { schema });

// 在 createContext 中传递 db
export const createContext = () => ({ db });
```

### 使用业务时区解析日期过滤

AutoCrud 默认保留历史行为：使用服务器本地时区解析日期过滤。如果宿主已经有用户或租户的业务时区，可在 tRPC context 中提供 `resolveDateRange`，将日历日期转换为 UTC 半开区间：

```typescript
import type { DateRangeResolver } from '@wordrhyme/auto-crud-server';

const resolveDateRange: DateRangeResolver = (filter) => {
  // 由宿主根据 filter.value、filter.operator 和当前业务时区进行转换。
  // resolveCalendarFilterToUtc 应返回 UTC Date 对象。
  return resolveCalendarFilterToUtc(filter, getBusinessTimeZone());
};

export const createContext = () => ({
  db,
  resolveDateRange,
});
```

Resolver 返回值遵循以下契约：

```typescript
interface DateFilterRange {
  start?: Date; // 日历范围的 UTC 起点，包含
  endExclusive?: Date; // UTC 终点，不包含
}
```

- 返回 `undefined`：使用原有服务器本地时区逻辑。
- 返回非空范围：该结果是权威结果，不再回退到本地时区。
- `lt` / `gte` 需要 `start`；`lte` / `gt` 需要 `endExclusive`。
- `eq`、`ne`、`isBetween`、`isRelativeToToday` 可使用单边或双边范围。
- 无效日期、空范围、反向范围或缺少操作符所需边界会抛出 `RangeError`，避免过滤条件意外扩大。

### 与 Next.js 集成

```typescript
// app/api/trpc/[trpc]/route.ts
import { fetchRequestHandler } from '@trpc/server/adapters/fetch';
import { appRouter } from '@/server/routers';

const handler = (req: Request) =>
  fetchRequestHandler({
    endpoint: '/api/trpc',
    req,
    router: appRouter,
    createContext: () => ({ db }),
  });

export { handler as GET, handler as POST };
```

### 与 Express 集成

```typescript
import express from 'express';
import { createExpressMiddleware } from '@trpc/server/adapters/express';
import { appRouter } from './server/routers';

const app = express();

app.use(
  '/trpc',
  createExpressMiddleware({
    router: appRouter,
    createContext: () => ({ db }),
  }),
);

app.listen(3000);
```

---

## 🛠️ 配置选项

### 自定义 ID 字段

```typescript
export const usersRouter = createCrudRouter({
  table: users,
  idField: 'userId', // 使用自定义 ID 字段
});
```

### 自定义排除字段

```typescript
export const ordersRouter = createCrudRouter({
  table: orders,
  // 自动派生 schema 时额外排除这些字段；默认托管字段无需重复写
  omitFields: ['internalCode'],
});
```

### 软删除

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  // 方式 1：使用默认列名 'deletedAt'
  softDelete: true,

  // 方式 2：指定列名
  softDelete: 'deletedAt',

  // 方式 3：完整配置（用于布尔字段）
  softDelete: { column: 'isDeleted', value: () => true },
});
```

### 批量操作限制

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  maxBatchSize: 50, // 默认 100
});
```

### 列白名单

```typescript
export const tasksRouter = createCrudRouter({
  table: tasks,
  filterableColumns: ['title', 'status', 'priority'], // 只允许这些列过滤
  sortableColumns: ['title', 'createdAt', 'priority'], // 只允许这些列排序
});
```

普通字段不需要特殊配置，前端仍然传字段 id：

```typescript
filters: [{ id: 'title', value: 'bug', operator: 'iLike', variant: 'text', filterId: 'title' }],
sort: [{ id: 'createdAt', desc: true }],
```

jsonb/i18n 字段可以在对应字段配置里声明读取哪个 JSON field。服务端会显式生成
text expression，不会自动把所有 jsonb 字段都 cast 成 text：

```typescript
export const productsRouter = createCrudRouter({
  table: shopProducts,
  idField: 'spuId',
  filterableColumns: [
    { id: 'name', jsonField: ['zh-CN', 'en-US', 'en', 'zh'] },
    'status',
    'categoryId',
  ],
  sortableColumns: [
    { id: 'name', jsonField: ['zh-CN', 'en-US', 'en', 'zh'] },
    'createdAt',
  ],
});
```

上面的 `name` 过滤会生成类似 SQL：

```sql
case jsonb_typeof(name)
  when 'object' then coalesce(name ->> 'zh-CN', name ->> 'en-US', name ->> 'en', name ->> 'zh', '')
  when 'string' then name #>> '{}'
  else ''
end ilike '%关键词%'
```

复杂业务仍可用 `expression` 显式接管查询目标：

```typescript
import { sql } from 'drizzle-orm';

createCrudRouter({
  table: products,
  filterableColumns: [
    { id: 'displayName', expression: ({ table }) => sql<string>`lower(${table.name})` },
  ],
});
```

---

## ⚡ 性能与索引

- `list` 和 `export` 会并发执行数据查询与精确计数，降低一次数据库往返延迟。
- 多字段 `sort` 会全部应用，并自动追加 `idField` 作为稳定 tie-breaker。
- `perPage`、批量写入和导出都有上限，但深分页仍建议由业务 middleware 改为
  cursor/keyset pagination。
- 不要开放所有字段过滤和排序；请通过 `filters`、`sort`、`search` 白名单只暴露
  已有索引支持的字段。

常见列表至少应覆盖默认排序；有租户和软删除时可使用部分复合索引：

```sql
create index tasks_created_at_id_idx
  on tasks (created_at desc, id desc);

create index tasks_tenant_created_at_id_idx
  on tasks (tenant_id, created_at desc, id desc)
  where deleted_at is null;
```

全局搜索默认按整段文本匹配，例如 `ACME, Inc` 不会被逗号拆分。
需要批量查找订单编号等场景时，在 `createCrudRouter` 中显式配置 `searchMode: 'terms'`：

```ts
search: ['orderNumber'],
searchMode: 'terms',
```

此模式支持英文逗号、中文逗号和顿号分隔，忽略空项、首尾空格与重复项；
关键词按 OR 匹配。基础字段与扩展字段使用同一模式，列表、统计、导出保持一致，
其他筛选条件继续叠加。省略该配置或设置 `searchMode: 'text'` 保留整串匹配。

`search` 的 contains 查询使用 `ILIKE '%term%'`。PostgreSQL 普通 B-tree 无法高效处理，
应为真实文本列配置 `pg_trgm` GIN 索引；JSON/custom expression 需要与生成 SQL 一致的
表达式索引。

可信扩展 provider 的 `getMetadata()` 可以通过 `fields[fieldId].search: false`
关闭某个基础字段的全局搜索。该覆盖同时收窄能力元数据、列表、数量统计及导出查询；
未声明覆盖的字段沿用 router 的搜索白名单。`search: true` 不会把白名单以外的基础字段
加入搜索，router 的 `search: false` 仍关闭整个搜索能力。客户端不能通过请求参数扩大范围。

扩展字段筛选与搜索使用可信服务端 provider 的 `buildConditions` 契约。Host 接收
CRUD target、原表 ID 列、扩展筛选条件和搜索词，返回组织隔离的 SQL `filter` / `search`
条件（例如关联 `EXISTS`），不返回全量 ID 数组。基础筛选与扩展筛选按 `joinOperator`
组合；基础搜索与扩展搜索按 OR 组合，两组再按 AND 组合。最终仍经过原有 scope、
软删除和 Host 的权限治理，列表、精确总数与导出使用同一条件。

这个契约只适用于同进程可信 Host，不接受客户端 SQL，也不授予插件 Core 表访问权限。
扩展条件不设匹配 ID 数量上限；数据库负载仍需通过索引和查询执行策略管理。
Host 与此版本必须配套升级：仅提供旧 `matchEntityIds` / `searchEntityIds` 的 provider
执行扩展查询时会收到 `PRECONDITION_FAILED`，不会静默降级到可能截断的 ID 查询。
纯基础表查询、分页大小和导出数量限制保持原有行为。

扩展字段 provider 可以实现批量写接口，避免 `createMany`、`updateMany` 和 `import`
逐行访问数据库。未实现时仍兼容旧的 `saveExtraValues`：

```typescript
const extensions: CrudExtensionsProvider = {
  saveExtraValuesMany: async ({ id, rows, tx }) => {
    await saveExtensionRowsInOneStatement(tx, id, rows);
  },
};
```

`createMany` 和 `import` 中携带扩展字段的每一行都必须提供唯一、稳定的 `idField`。
服务端只按显式 ID 关联 `RETURNING` 结果，不依赖数据库未承诺的返回顺序；无法可靠映射时
会在写入前返回 `PRECONDITION_FAILED`。

任意组合筛选的列表缓存失效成本较高。优先优化索引和查询计划；metadata 或低频变更的
无筛选计数才适合按 TTL 缓存。

---

## 📦 导出的类型

```typescript
// 主要导出
export {
  baseExportInputSchema,
  baseGetInputSchema,
  baseListInputSchema,
  createCrudRouter,
} from './routers/_factory';
export type {
  CrudColumnConfig,
  CrudColumnExpression,
  CrudColumnRef,
  CrudExtensionValueWrite,
  CrudExtensionsProvider,
  CrudRouterConfig,
  CrudMiddleware,
  GetInput,
  ListInput,
  ListResult,
  ExportInput,
  ExportResult,
} from './types/config';

// Middleware 工具函数
export {
  afterMiddleware,
  afterMiddlewareTransform,
  beforeMiddleware,
  composeMiddleware,
  afterList,
  beforeList,
  afterCreate,
  beforeCreate,
  afterUpdate,
  afterDelete,
} from './lib/middleware-helpers';

// tRPC 工具
export { router, publicProcedure } from './trpc';

// 示例路由（可选）
export { appRouter } from './routers';
export type { AppRouter } from './routers';
```

---

## 🐛 故障排除

### 问题 1: 模块找不到

**错误**: `Cannot find module '@wordrhyme/auto-crud-server'`

**解决方案**:

```bash
pnpm install @wordrhyme/auto-crud-server
```

### 问题 2: 类型错误

**错误**: `Type 'X' is not assignable to type 'Y'`

**解决方案**: 确保 Zod 版本一致

```bash
pnpm list zod
# 确保所有包使用相同的 Zod 版本
```

### 问题 3: 数据库连接失败

**错误**: `connect ECONNREFUSED`

**解决方案**: 检查数据库连接字符串

```typescript
// .env
DATABASE_URL = 'postgresql://user:password@localhost:5432/dbname';
```

---

## 🤝 贡献

欢迎贡献代码！请查看 [CONTRIBUTING.md](../../CONTRIBUTING.md)。

---

## 📄 许可证

MIT © [wordrhyme](https://github.com/denvey/wordrhyme-components)

---

## 🔗 相关链接

- [GitHub](https://github.com/denvey/wordrhyme-components)
- [文档](https://github.com/denvey/wordrhyme-components/tree/main/packages/auto-crud-server)
- [@wordrhyme/auto-crud](https://github.com/denvey/wordrhyme-components/tree/main/packages/auto-crud) - 前端组件库
- [Changelog](./CHANGELOG.md)

---

## 💡 灵感来源

- [tRPC](https://trpc.io/) - End-to-end typesafe APIs
- [Drizzle ORM](https://orm.drizzle.team/) - TypeScript ORM
- [Prisma](https://www.prisma.io/) - Next-generation ORM

## Server-side resource metadata

Every generated procedure includes `CrudResourceMetadata` in its tRPC metadata:

- `__crudResource.table`: the original Drizzle table object.
- `__crudResource.idField`: the configured primary-key field (defaults to `id`).
- `__crudOperation`: the generated CRUD operation. The schema `meta` endpoint uses `list`.

The resource binding is frozen. These two keys are reserved and override caller values; other metadata (such as permission or billing configuration) is preserved. Single procedures, procedure maps (including a custom `meta` procedure), and procedure factories are supported.

This metadata stays on the server; it is not added to the client-facing `meta` response. It describes the route and does not authorize requests. Applications remain responsible for permission checks and tenant isolation.

```ts
import type { CrudResourceMetadata } from '@wordrhyme/auto-crud-server';

const t = initTRPC
  .meta<Partial<CrudResourceMetadata> & { permission?: string }>()
  .create();
```

## Optional batch counts

Set `counts: true` on `createCrudRouter` to expose `counts({ queries })`. Each query has a unique `key` and the ordinary list `filters`, `joinOperator`, and optional `search`. A batch accepts 1–100 queries and returns `{ counts: { [key]: number } }` from one conditional aggregate SQL query.

This route uses the list procedure, guard, scope, soft deletion and extension conditions. It does not load or enrich rows. Keep the supplied database scoped to the caller. Counts are disabled by default. If list middleware transforms filters or enforces additional visibility restrictions, supply the equivalent transformation through `middleware.counts({ ctx, input, next })` before opting in; row enrichment middleware is deliberately not executed.

The database provider must implement governed `$counts(table, predicates)`, applying the same tenant, row and field observation rules as scalar counts. Missing support returns `PRECONDITION_FAILED`; this route never falls back to raw aggregation or repeated list calls. Deliver the Host capability before enabling counts in consumers, and pin a published Components version containing this route.

## 结构化标签条件

列表与导出共享标签条件协议：

```ts
{
  id: 'tags', variant: 'tags', operator: 'matches', filterId: 'tags',
  value: { include: ['vip'], exclude: ['blocked'], match: 'any' },
}
```

固定字段对应动态标签 ID；包含与排除不能有同一个 ID。标签条件内部是 `(任一/全部正选) AND (无反选)`，然后与普通条件按照 `joinOperator` 组合。客户端应删除空标签条件；服务端 provider 应拒绝空条件和不存在的 ID。

为 CRUD extension provider 实现 `buildConditions({ id, entityId, filters, joinOperator, search })`，返回 `{ filter?: SQL, search?: SQL }`。这属于可信进程内接口，客户端不能提供 SQL。使用 `entityId` 与标签关联表构造相关 `EXISTS` 查询，列表、总数和导出会在原有数据权限条件内组合这些谓词，无须先取一批实体 ID。

扩展筛选统一通过既有 `buildConditions` 接口生成 SQL。标签字段不直接映射为基础表列，应由扩展 provider 提供条件和读取投影；赋值服务负责校验租户、字段及记录更新权限。

## 按请求补充查询条件

`query({ ctx, input, operation })` 在守卫之后执行，`operation` 为 `list` 或 `export`，`input` 来自对应输入 schema 和 middleware。返回的 `where` 始终与普通筛选、搜索、scope 求交集，先于列表与导出总数、分页及导出限制执行。未配置时保持原行为。

```ts
createCrudRouter({
  table: products,
  listInputSchema,
  exportInputSchema,
  query: async ({ ctx, input }) => {
    if (!input.image) return {};
    const distance = await imageDistance(ctx, input.image);
    return {
      where: sql`${distance} <= ${0.65}`,
      ...(!input.sort?.length ? { orderBy: [asc(distance), asc(products.id)] } : {}),
    };
  },
});
```

`orderBy` 提供时替换默认排序；权限和作用域不会被覆盖。SQL 表达式必须通过当前数据库 capability 的治理机制构造，不能把其他租户或无权读取的数据带入派生条件。本扩展只作用于列表及导出；批量 counts 仍使用其原有输入契约。

### 服务端列表字段投影

`query.select` 可以在保留 list 权限、过滤和分页链路的情况下减少 SQL 查询列。
至少选择一个本表列，键名沿用表字段名，并同时声明 `listSelectSchema`。投影列表只用
`listSelectSchema` 校验，并跳过扩展字段补充。普通列表、get 和 export 沿用完整行和扩展字段。

```typescript
const listSelectSchema = orderSelectSchema.pick({ id: true, lineItems: true }).strict();

createCrudRouter({
  table: orders,
  selectSchema: orderSelectSchema,
  listSelectSchema,
  listInputSchema: baseListInputSchema.extend({ snapshotOnly: z.boolean().optional() }),
  query: ({ input, operation }) =>
    operation === 'list' && 'snapshotOnly' in input && input.snapshotOnly
      ? { select: { id: orders.id, lineItems: orders.lineItems } }
      : {},
  middleware: {
    list: async ({ next }) => {
      const result = await next();
      if (result.projected) {
        // 此分支只有 listSelectSchema 声明的字段，不能当作完整订单处理。
        return result;
      }
      // 此分支保留完整实体类型，可执行原有完整行后处理。
      return result;
    },
  },
});
```

`projected: true` 仅供服务端中间件区分结果类型，输出校验后会移除，不返回客户端。
修改分页结果时保留该标记（例如返回 `{ ...result, data: nextRows }`），避免将投影行
误当成完整行。未配置投影的 CRUD 继续使用原有完整行类型与响应格式。
