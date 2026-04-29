# 阿悠的菜单 实施计划

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** 实现阿悠的菜单：LLM 辅助提取菜品入库 + 网页查看 + 条件随机点菜。

**Architecture:** Next.js 15 单仓库一体化，better-sqlite3 本地数据库，`@anthropic-ai/sdk` 通过 tool use 强制结构化输出。先打底层（db / dedupe / random），再 Claude 提取，再 API 路由，最后 UI。每层 TDD 推进。

**Tech Stack:** Next.js 15 (App Router) · TypeScript · Tailwind · better-sqlite3 · @anthropic-ai/sdk · vitest · pnpm

设计文档：`docs/plans/2026-04-30-yoo-menu-design.md`

---

## Task 1：项目脚手架

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `postcss.config.mjs`, `vitest.config.ts`, `.gitignore`, `.env.example`, `README.md`

**Step 1：初始化 Next.js + TS + Tailwind**

在 `/Users/ai/Project/yoo_menu` 下执行：

```bash
pnpm create next-app@latest . --typescript --tailwind --app --src-dir --no-eslint --import-alias "@/*" --use-pnpm --turbopack
```

如果交互卡住，改用非交互参数补全。完成后删除默认的 `src/app/page.tsx` 中的 demo 内容，保留外壳。

**Step 2：装运行时与开发依赖**

```bash
pnpm add better-sqlite3 @anthropic-ai/sdk zod
pnpm add -D @types/better-sqlite3 vitest @vitest/ui
```

**Step 3：写 `vitest.config.ts`**

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": path.resolve(__dirname, "src") },
  },
});
```

**Step 4：写 `.env.example`**

```
ANTHROPIC_API_KEY=sk-ant-xxxx
```

**Step 5：补 `.gitignore`**

确认 `.gitignore` 含 `node_modules`、`.next`、`.env*.local`、`data/`。

**Step 6：在 `package.json` 加测试脚本**

```json
"scripts": {
  "dev": "next dev --turbopack",
  "build": "next build",
  "start": "next start",
  "test": "vitest run",
  "test:watch": "vitest"
}
```

**Step 7：跑通 build 与 test**

```bash
pnpm build
pnpm test
```

期望：build 成功；test 因为没有用例提示 "No test files found" 但退出码 0（vitest 默认会报错；加 `passWithNoTests` 选项）。

修正 `vitest.config.ts`：在 `test` 下加 `passWithNoTests: true`。再跑 `pnpm test`，退出码 0。

**Step 8：Commit**

```bash
git add -A
git commit -m "chore: 初始化 Next.js + Tailwind + vitest 脚手架"
```

---

## Task 2：数据库模块（schema + 基础 CRUD）

**Files:**
- Create: `src/lib/db.ts`
- Create: `src/lib/db.test.ts`
- Create: `data/.gitkeep`

**Step 1：写测试 `src/lib/db.test.ts`**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, insertDish, getDish, listDishes, type DishInput } from "./db";
import type Database from "better-sqlite3";

let db: Database.Database;

beforeEach(() => {
  db = createDb(":memory:");
});

const sample: DishInput = {
  name: "宫保鸡丁",
  category: "热菜",
  main_ingredient: "鸡肉",
  cooking_method: "炒",
  image_url: null,
  aliases: ["宫爆鸡丁"],
  tags: ["辛辣", "下饭"],
};

describe("db", () => {
  it("inserts and retrieves a dish with aliases and tags", () => {
    const id = insertDish(db, sample);
    const dish = getDish(db, id);
    expect(dish?.name).toBe("宫保鸡丁");
    expect(dish?.aliases).toEqual(["宫爆鸡丁"]);
    expect(dish?.tags.sort()).toEqual(["下饭", "辛辣"]);
  });

  it("listDishes returns all dishes with their tags/aliases", () => {
    insertDish(db, sample);
    insertDish(db, { ...sample, name: "麻婆豆腐", main_ingredient: "豆腐", aliases: [], tags: ["辛辣"] });
    const all = listDishes(db);
    expect(all.length).toBe(2);
  });

  it("listDishes filters by category and tag", () => {
    insertDish(db, sample);
    insertDish(db, { ...sample, name: "凉拌黄瓜", category: "凉菜", main_ingredient: "黄瓜", aliases: [], tags: ["清淡"] });
    expect(listDishes(db, { category: "凉菜" }).length).toBe(1);
    expect(listDishes(db, { tag: "辛辣" }).length).toBe(1);
  });

  it("listDishes searches by name or alias substring", () => {
    insertDish(db, sample);
    expect(listDishes(db, { search: "宫爆" }).length).toBe(1);
    expect(listDishes(db, { search: "鸡丁" }).length).toBe(1);
    expect(listDishes(db, { search: "不存在" }).length).toBe(0);
  });
});
```

**Step 2：运行测试，确认全部失败**

```bash
pnpm test
```

期望：四个用例全部失败，提示 `createDb` 等未导出。

**Step 3：实现 `src/lib/db.ts`**

```ts
import Database from "better-sqlite3";

export type DishInput = {
  name: string;
  category: string;
  main_ingredient: string | null;
  cooking_method: string | null;
  image_url: string | null;
  aliases: string[];
  tags: string[];
};

export type Dish = DishInput & {
  id: number;
  created_at: number;
  updated_at: number;
};

const SCHEMA = `
CREATE TABLE IF NOT EXISTS dishes (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  category        TEXT NOT NULL,
  main_ingredient TEXT,
  cooking_method  TEXT,
  image_url       TEXT,
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS dish_aliases (
  dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  alias   TEXT NOT NULL,
  PRIMARY KEY (dish_id, alias)
);
CREATE INDEX IF NOT EXISTS idx_dish_aliases_alias ON dish_aliases(alias);
CREATE TABLE IF NOT EXISTS dish_tags (
  dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (dish_id, tag)
);
CREATE INDEX IF NOT EXISTS idx_dish_tags_tag ON dish_tags(tag);
`;

export function createDb(file = "data/menu.db"): Database.Database {
  const db = new Database(file);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(SCHEMA);
  return db;
}

export function insertDish(db: Database.Database, input: DishInput): number {
  const now = Date.now();
  const tx = db.transaction(() => {
    const info = db.prepare(
      `INSERT INTO dishes (name, category, main_ingredient, cooking_method, image_url, created_at, updated_at)
       VALUES (@name, @category, @main_ingredient, @cooking_method, @image_url, @now, @now)`,
    ).run({ ...input, now });
    const id = Number(info.lastInsertRowid);
    const insAlias = db.prepare(`INSERT OR IGNORE INTO dish_aliases (dish_id, alias) VALUES (?, ?)`);
    for (const a of input.aliases) insAlias.run(id, a);
    const insTag = db.prepare(`INSERT OR IGNORE INTO dish_tags (dish_id, tag) VALUES (?, ?)`);
    for (const t of input.tags) insTag.run(id, t);
    return id;
  });
  return tx();
}

export function getDish(db: Database.Database, id: number): Dish | null {
  const row = db.prepare(`SELECT * FROM dishes WHERE id = ?`).get(id) as any;
  if (!row) return null;
  const aliases = db.prepare(`SELECT alias FROM dish_aliases WHERE dish_id = ?`).all(id).map((r: any) => r.alias);
  const tags = db.prepare(`SELECT tag FROM dish_tags WHERE dish_id = ?`).all(id).map((r: any) => r.tag);
  return { ...row, aliases, tags };
}

export type ListFilter = { search?: string; category?: string; tag?: string };

export function listDishes(db: Database.Database, filter: ListFilter = {}): Dish[] {
  const where: string[] = [];
  const params: any[] = [];
  if (filter.category) {
    where.push("d.category = ?");
    params.push(filter.category);
  }
  if (filter.tag) {
    where.push("EXISTS (SELECT 1 FROM dish_tags t WHERE t.dish_id = d.id AND t.tag = ?)");
    params.push(filter.tag);
  }
  if (filter.search) {
    where.push(`(d.name LIKE ? OR EXISTS (SELECT 1 FROM dish_aliases a WHERE a.dish_id = d.id AND a.alias LIKE ?))`);
    params.push(`%${filter.search}%`, `%${filter.search}%`);
  }
  const sql = `SELECT d.* FROM dishes d ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY d.id DESC`;
  const rows = db.prepare(sql).all(...params) as any[];
  return rows.map((row) => {
    const aliases = db.prepare(`SELECT alias FROM dish_aliases WHERE dish_id = ?`).all(row.id).map((r: any) => r.alias);
    const tags = db.prepare(`SELECT tag FROM dish_tags WHERE dish_id = ?`).all(row.id).map((r: any) => r.tag);
    return { ...row, aliases, tags };
  });
}
```

**Step 4：运行测试**

```bash
pnpm test
```

期望：4/4 PASS。

**Step 5：Commit**

```bash
git add -A
git commit -m "feat: 添加 SQLite 数据库模块（schema + 基础 CRUD）"
```

---

## Task 3：去重 / 归一化模块

**Files:**
- Create: `src/lib/dedupe.ts`
- Create: `src/lib/dedupe.test.ts`

**Step 1：写测试 `src/lib/dedupe.test.ts`**

```ts
import { describe, it, expect, beforeEach } from "vitest";
import { createDb, insertDish } from "./db";
import { normalize, findExistingDish, mergeDishes, type ExtractedDish } from "./dedupe";

describe("normalize", () => {
  it("strips whitespace, punctuation and lowercases", () => {
    expect(normalize(" 宫 保 鸡-丁! ")).toBe("宫保鸡丁");
    expect(normalize("Kung Pao Chicken")).toBe("kungpaochicken");
  });
  it("converts fullwidth to halfwidth", () => {
    expect(normalize("ＡＢＣ１２３")).toBe("abc123");
  });
});

describe("findExistingDish", () => {
  it("matches by exact name after normalization", () => {
    const db = createDb(":memory:");
    insertDish(db, { name: "宫保鸡丁", category: "热菜", main_ingredient: null, cooking_method: null, image_url: null, aliases: [], tags: [] });
    expect(findExistingDish(db, " 宫保 鸡丁 ")?.name).toBe("宫保鸡丁");
  });
  it("matches by alias", () => {
    const db = createDb(":memory:");
    insertDish(db, { name: "宫保鸡丁", category: "热菜", main_ingredient: null, cooking_method: null, image_url: null, aliases: ["宫爆鸡丁"], tags: [] });
    expect(findExistingDish(db, "宫爆鸡丁")?.name).toBe("宫保鸡丁");
  });
  it("returns null when no match", () => {
    const db = createDb(":memory:");
    expect(findExistingDish(db, "不存在的菜")).toBeNull();
  });
});

describe("mergeDishes", () => {
  it("inserts new dishes and merges duplicates as aliases", () => {
    const db = createDb(":memory:");
    insertDish(db, { name: "宫保鸡丁", category: "热菜", main_ingredient: "鸡肉", cooking_method: "炒", image_url: null, aliases: [], tags: ["辛辣"] });

    const incoming: ExtractedDish[] = [
      { name: "宫爆鸡丁", category: "热菜", aliases: [], tags: ["下饭"], main_ingredient: "鸡肉", cooking_method: "炒" },
      { name: "麻婆豆腐", category: "热菜", aliases: ["麻辣豆腐"], tags: ["辛辣"], main_ingredient: "豆腐", cooking_method: "炖" },
    ];
    const report = mergeDishes(db, incoming);
    expect(report.added.map((d) => d.name)).toEqual(["麻婆豆腐"]);
    expect(report.merged.map((m) => m.into)).toEqual(["宫保鸡丁"]);
    expect(report.merged[0].newAliases).toContain("宫爆鸡丁");
  });
});
```

**Step 2：运行测试，确认全部失败**

```bash
pnpm test
```

**Step 3：实现 `src/lib/dedupe.ts`**

```ts
import type Database from "better-sqlite3";
import { getDish, insertDish, type Dish, type DishInput } from "./db";

export type ExtractedDish = {
  name: string;
  category: string;
  aliases: string[];
  tags: string[];
  main_ingredient?: string | null;
  cooking_method?: string | null;
};

const FULLWIDTH_OFFSET = 0xfee0;

export function normalize(s: string): string {
  let out = "";
  for (const ch of s) {
    const code = ch.codePointAt(0)!;
    if (code === 0x3000) continue; // 全角空格
    if (code >= 0xff01 && code <= 0xff5e) out += String.fromCodePoint(code - FULLWIDTH_OFFSET);
    else out += ch;
  }
  return out.replace(/[\s\p{P}]+/gu, "").toLowerCase();
}

export function findExistingDish(db: Database.Database, rawName: string): Dish | null {
  const target = normalize(rawName);
  if (!target) return null;
  const all = db.prepare(`SELECT id, name FROM dishes`).all() as { id: number; name: string }[];
  for (const row of all) {
    if (normalize(row.name) === target) return getDish(db, row.id);
  }
  const aliases = db.prepare(`SELECT dish_id, alias FROM dish_aliases`).all() as { dish_id: number; alias: string }[];
  for (const row of aliases) {
    if (normalize(row.alias) === target) return getDish(db, row.dish_id);
  }
  return null;
}

export type MergeReport = {
  added: { id: number; name: string }[];
  merged: { into: string; newAliases: string[] }[];
  skipped: { name: string; reason: string }[];
};

export function mergeDishes(db: Database.Database, dishes: ExtractedDish[]): MergeReport {
  const report: MergeReport = { added: [], merged: [], skipped: [] };
  const insAlias = db.prepare(`INSERT OR IGNORE INTO dish_aliases (dish_id, alias) VALUES (?, ?)`);
  const insTag = db.prepare(`INSERT OR IGNORE INTO dish_tags (dish_id, tag) VALUES (?, ?)`);
  const touch = db.prepare(`UPDATE dishes SET updated_at = ? WHERE id = ?`);

  for (const d of dishes) {
    if (!d.name?.trim() || !d.category?.trim()) {
      report.skipped.push({ name: d.name ?? "(空)", reason: "缺少 name 或 category" });
      continue;
    }
    const existing = findExistingDish(db, d.name);
    if (existing) {
      const newAliases: string[] = [];
      const candidates = [d.name, ...(d.aliases ?? [])].filter((a) => normalize(a) !== normalize(existing.name));
      for (const a of candidates) {
        const before = db.prepare(`SELECT 1 FROM dish_aliases WHERE dish_id = ? AND alias = ?`).get(existing.id, a);
        if (!before) {
          insAlias.run(existing.id, a);
          newAliases.push(a);
        }
      }
      for (const t of d.tags ?? []) insTag.run(existing.id, t);
      touch.run(Date.now(), existing.id);
      report.merged.push({ into: existing.name, newAliases });
      continue;
    }
    const input: DishInput = {
      name: d.name,
      category: d.category,
      main_ingredient: d.main_ingredient ?? null,
      cooking_method: d.cooking_method ?? null,
      image_url: null,
      aliases: d.aliases ?? [],
      tags: d.tags ?? [],
    };
    const id = insertDish(db, input);
    report.added.push({ id, name: d.name });
  }
  return report;
}
```

**Step 4：运行测试**

```bash
pnpm test
```

期望：所有用例 PASS。

**Step 5：Commit**

```bash
git add -A
git commit -m "feat: 添加菜品去重与归一化（按名称/别名合并）"
```

---

## Task 4：随机点菜算法

**Files:**
- Create: `src/lib/random.ts`
- Create: `src/lib/random.test.ts`

**Step 1：写测试 `src/lib/random.test.ts`**

```ts
import { describe, it, expect } from "vitest";
import { pickRandom, type RandomQuery } from "./random";
import type { Dish } from "./db";

const makeDish = (id: number, over: Partial<Dish> = {}): Dish => ({
  id,
  name: `菜${id}`,
  category: "热菜",
  main_ingredient: "鸡肉",
  cooking_method: "炒",
  image_url: null,
  aliases: [],
  tags: [],
  created_at: 0,
  updated_at: 0,
  ...over,
});

describe("pickRandom", () => {
  it("returns N dishes when total is given", () => {
    const pool = Array.from({ length: 10 }, (_, i) => makeDish(i + 1));
    const q: RandomQuery = { total: 3 };
    const r = pickRandom(pool, q, () => 0.5);
    expect(r.dishes.length).toBe(3);
  });

  it("respects byCategory composition", () => {
    const pool = [
      ...Array.from({ length: 5 }, (_, i) => makeDish(i + 1, { category: "热菜" })),
      ...Array.from({ length: 5 }, (_, i) => makeDish(i + 100, { category: "凉菜" })),
    ];
    const r = pickRandom(pool, { byCategory: { 热菜: 2, 凉菜: 1 } }, () => 0.5);
    expect(r.dishes.filter((d) => d.category === "热菜").length).toBe(2);
    expect(r.dishes.filter((d) => d.category === "凉菜").length).toBe(1);
  });

  it("dedupes by main_ingredient when requested", () => {
    const pool = [
      makeDish(1, { main_ingredient: "鸡肉" }),
      makeDish(2, { main_ingredient: "鸡肉" }),
      makeDish(3, { main_ingredient: "牛肉" }),
      makeDish(4, { main_ingredient: "豆腐" }),
    ];
    const r = pickRandom(pool, { total: 3, dedupeIngredient: true }, () => 0);
    const ingredients = r.dishes.map((d) => d.main_ingredient);
    expect(new Set(ingredients).size).toBe(3);
    expect(r.relaxed).toBe(false);
  });

  it("relaxes ingredient dedupe when pool is too small", () => {
    const pool = [
      makeDish(1, { main_ingredient: "鸡肉" }),
      makeDish(2, { main_ingredient: "鸡肉" }),
    ];
    const r = pickRandom(pool, { total: 2, dedupeIngredient: true }, () => 0);
    expect(r.dishes.length).toBe(2);
    expect(r.relaxed).toBe(true);
  });

  it("filters by includeTags and excludeTags", () => {
    const pool = [
      makeDish(1, { tags: ["辛辣"] }),
      makeDish(2, { tags: ["清淡"] }),
      makeDish(3, { tags: ["辛辣", "下饭"] }),
    ];
    const r = pickRandom(pool, { total: 5, includeTags: ["辛辣"], excludeTags: ["下饭"] }, () => 0.5);
    expect(r.dishes.map((d) => d.id)).toEqual([1]);
  });
});
```

**Step 2：运行测试，确认全部失败**

```bash
pnpm test
```

**Step 3：实现 `src/lib/random.ts`**

```ts
import type { Dish } from "./db";

export type RandomQuery = {
  total?: number;
  byCategory?: Record<string, number>;
  dedupeIngredient?: boolean;
  includeTags?: string[];
  excludeTags?: string[];
};

export type RandomResult = {
  dishes: Dish[];
  relaxed: boolean;
};

type RandFn = () => number;

function shuffle<T>(arr: T[], rand: RandFn): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function applyTagFilter(pool: Dish[], q: RandomQuery): Dish[] {
  return pool.filter((d) => {
    if (q.includeTags?.length && !q.includeTags.every((t) => d.tags.includes(t))) return false;
    if (q.excludeTags?.length && q.excludeTags.some((t) => d.tags.includes(t))) return false;
    return true;
  });
}

function pickWithDedupe(pool: Dish[], n: number, dedupe: boolean, rand: RandFn): { picked: Dish[]; relaxed: boolean } {
  const shuffled = shuffle(pool, rand);
  if (!dedupe) return { picked: shuffled.slice(0, n), relaxed: false };
  const picked: Dish[] = [];
  const used = new Set<string>();
  for (const d of shuffled) {
    if (picked.length >= n) break;
    const k = d.main_ingredient ?? `__no_ingredient_${d.id}`;
    if (used.has(k)) continue;
    used.add(k);
    picked.push(d);
  }
  if (picked.length < n) {
    for (const d of shuffled) {
      if (picked.length >= n) break;
      if (!picked.includes(d)) picked.push(d);
    }
    return { picked, relaxed: true };
  }
  return { picked, relaxed: false };
}

export function pickRandom(allDishes: Dish[], q: RandomQuery, rand: RandFn = Math.random): RandomResult {
  const pool = applyTagFilter(allDishes, q);
  if (q.byCategory) {
    let relaxed = false;
    const out: Dish[] = [];
    for (const [cat, count] of Object.entries(q.byCategory)) {
      const sub = pool.filter((d) => d.category === cat);
      const r = pickWithDedupe(sub, count, !!q.dedupeIngredient, rand);
      relaxed = relaxed || r.relaxed;
      out.push(...r.picked);
    }
    return { dishes: out, relaxed };
  }
  const total = q.total ?? 1;
  const r = pickWithDedupe(pool, total, !!q.dedupeIngredient, rand);
  return { dishes: r.picked, relaxed: r.relaxed };
}
```

**Step 4：运行测试**

```bash
pnpm test
```

期望：所有 random 用例 PASS。

**Step 5：Commit**

```bash
git add -A
git commit -m "feat: 添加随机点菜算法（数量/分类组合/主食材去重）"
```

---

## Task 5：Claude 提取模块

**Files:**
- Create: `src/lib/extract.ts`
- Create: `src/lib/extract.test.ts`

**Step 1：写测试 `src/lib/extract.test.ts`**

mock `@anthropic-ai/sdk`，验证 prompt 组装与解析。

```ts
import { describe, it, expect, vi } from "vitest";

const createMock = vi.fn();
vi.mock("@anthropic-ai/sdk", () => {
  return {
    default: class {
      messages = { create: createMock };
    },
  };
});

import { extractDishes } from "./extract";

describe("extractDishes", () => {
  it("returns parsed dishes from tool_use response", async () => {
    createMock.mockResolvedValueOnce({
      content: [
        {
          type: "tool_use",
          name: "save_dishes",
          input: {
            dishes: [
              { name: "宫保鸡丁", category: "热菜", aliases: ["宫爆鸡丁"], tags: ["辛辣"], main_ingredient: "鸡肉", cooking_method: "炒" },
            ],
          },
        },
      ],
    });
    const result = await extractDishes("...聊天记录...", { existingDishes: [], existingCategories: [], existingTags: [] });
    expect(result).toHaveLength(1);
    expect(result[0].name).toBe("宫保鸡丁");
  });

  it("returns empty array when no tool_use block", async () => {
    createMock.mockResolvedValueOnce({ content: [{ type: "text", text: "no dishes" }] });
    const result = await extractDishes("text", { existingDishes: [], existingCategories: [], existingTags: [] });
    expect(result).toEqual([]);
  });

  it("includes existing dishes / categories / tags in the system prompt", async () => {
    createMock.mockResolvedValueOnce({ content: [{ type: "tool_use", name: "save_dishes", input: { dishes: [] } }] });
    await extractDishes("text", {
      existingDishes: [{ name: "麻婆豆腐", aliases: ["麻辣豆腐"] }],
      existingCategories: ["热菜", "凉菜"],
      existingTags: ["辛辣"],
    });
    const args = createMock.mock.calls.at(-1)![0];
    const sys = JSON.stringify(args.system);
    expect(sys).toContain("麻婆豆腐");
    expect(sys).toContain("麻辣豆腐");
    expect(sys).toContain("热菜");
    expect(sys).toContain("辛辣");
  });
});
```

**Step 2：运行测试，确认全部失败**

```bash
pnpm test
```

**Step 3：实现 `src/lib/extract.ts`**

```ts
import Anthropic from "@anthropic-ai/sdk";
import type { ExtractedDish } from "./dedupe";

export type ExtractContext = {
  existingDishes: { name: string; aliases: string[] }[];
  existingCategories: string[];
  existingTags: string[];
};

const TOOL = {
  name: "save_dishes",
  description: "保存从文本中提取出的菜品列表",
  input_schema: {
    type: "object" as const,
    properties: {
      dishes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "菜品标准名" },
            aliases: { type: "array", items: { type: "string" }, description: "别名 / 错别字 / 同物异名" },
            category: { type: "string", description: "凉菜/热菜/汤/主食 等" },
            tags: { type: "array", items: { type: "string" }, description: "辛辣/清淡/素 等" },
            main_ingredient: { type: "string", description: "主食材，如鸡肉/豆腐" },
            cooking_method: { type: "string", description: "烹饪方式，如炒/蒸" },
          },
          required: ["name", "category"],
        },
      },
    },
    required: ["dishes"],
  },
};

function buildSystemPrompt(ctx: ExtractContext): string {
  const dishesList = ctx.existingDishes
    .map((d) => `- ${d.name}${d.aliases.length ? `（别名：${d.aliases.join(", ")}）` : ""}`)
    .join("\n") || "（暂无）";
  return [
    "你是一个菜品信息抽取助手。从用户提供的非结构化文本中识别出所有提到的菜品，并以结构化形式返回。",
    "",
    "规则：",
    "1. 只提取明确出现的菜品名，不要凭空想象。",
    "2. 如果一个菜品已经存在于下方现有菜品列表中（含别名），把它当作同一菜，把任何新出现的写法放进 aliases。",
    "3. 不确定的字段（main_ingredient / cooking_method / tags）允许留空，不要瞎编。",
    "4. 优先复用现有分类与标签词表，避免词表爆炸。",
    "5. 必须通过 save_dishes 工具返回结果。",
    "",
    "现有菜品：",
    dishesList,
    "",
    `现有分类：${ctx.existingCategories.join(", ") || "（暂无）"}`,
    `现有标签：${ctx.existingTags.join(", ") || "（暂无）"}`,
  ].join("\n");
}

export async function extractDishes(text: string, ctx: ExtractContext): Promise<ExtractedDish[]> {
  const client = new Anthropic();
  const resp: any = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 4096,
    system: buildSystemPrompt(ctx),
    tools: [TOOL],
    tool_choice: { type: "tool", name: "save_dishes" },
    messages: [{ role: "user", content: text }],
  });
  const block = resp.content.find((c: any) => c.type === "tool_use" && c.name === "save_dishes");
  if (!block) return [];
  const dishes = (block.input?.dishes ?? []) as ExtractedDish[];
  return dishes;
}
```

**Step 4：运行测试**

```bash
pnpm test
```

期望：3/3 PASS。

**Step 5：Commit**

```bash
git add -A
git commit -m "feat: 添加 Claude 菜品提取模块（tool use 强制结构化输出）"
```

---

## Task 6：API 路由 — 列表 / 提取 / 随机

**Files:**
- Create: `src/lib/db-singleton.ts`
- Create: `src/app/api/dishes/route.ts`
- Create: `src/app/api/extract/route.ts`
- Create: `src/app/api/random/route.ts`
- Create: `src/app/api/dishes/route.test.ts`（集成测试）

**Step 1：实现 `src/lib/db-singleton.ts`（生产用单例）**

```ts
import "server-only";
import path from "node:path";
import fs from "node:fs";
import { createDb } from "./db";

const DB_PATH = path.join(process.cwd(), "data", "menu.db");
let _db: ReturnType<typeof createDb> | null = null;

export function getDb() {
  if (!_db) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    _db = createDb(DB_PATH);
  }
  return _db;
}
```

**Step 2：写集成测试 `src/app/api/dishes/route.test.ts`**

```ts
import { describe, it, expect, vi, beforeEach } from "vitest";
import { createDb, insertDish } from "@/lib/db";

const fakeDb = createDb(":memory:");
vi.mock("@/lib/db-singleton", () => ({ getDb: () => fakeDb }));

import { GET } from "./route";

beforeEach(() => {
  fakeDb.exec("DELETE FROM dish_tags; DELETE FROM dish_aliases; DELETE FROM dishes;");
});

describe("GET /api/dishes", () => {
  it("returns all dishes as JSON", async () => {
    insertDish(fakeDb, { name: "宫保鸡丁", category: "热菜", main_ingredient: "鸡肉", cooking_method: "炒", image_url: null, aliases: [], tags: ["辛辣"] });
    const req = new Request("http://x/api/dishes");
    const res = await GET(req);
    const data = await res.json();
    expect(data.dishes.length).toBe(1);
    expect(data.dishes[0].tags).toEqual(["辛辣"]);
  });

  it("filters by category query param", async () => {
    insertDish(fakeDb, { name: "宫保鸡丁", category: "热菜", main_ingredient: "鸡肉", cooking_method: "炒", image_url: null, aliases: [], tags: [] });
    insertDish(fakeDb, { name: "凉拌黄瓜", category: "凉菜", main_ingredient: "黄瓜", cooking_method: "凉拌", image_url: null, aliases: [], tags: [] });
    const res = await GET(new Request("http://x/api/dishes?category=凉菜"));
    const data = await res.json();
    expect(data.dishes.length).toBe(1);
    expect(data.dishes[0].name).toBe("凉拌黄瓜");
  });
});
```

**Step 3：实现 `src/app/api/dishes/route.ts`**

```ts
import { NextResponse } from "next/server";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const dishes = listDishes(getDb(), {
    search: url.searchParams.get("search") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    tag: url.searchParams.get("tag") ?? undefined,
  });
  return NextResponse.json({ dishes });
}
```

**Step 4：实现 `src/app/api/random/route.ts`**

```ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";
import { pickRandom } from "@/lib/random";

export const runtime = "nodejs";

const Body = z.object({
  total: z.number().int().positive().optional(),
  byCategory: z.record(z.string(), z.number().int().positive()).optional(),
  dedupeIngredient: z.boolean().optional(),
  includeTags: z.array(z.string()).optional(),
  excludeTags: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  const json = await req.json();
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  if (!parsed.data.total && !parsed.data.byCategory)
    return NextResponse.json({ error: "需要 total 或 byCategory 之一" }, { status: 400 });
  const all = listDishes(getDb());
  const result = pickRandom(all, parsed.data);
  return NextResponse.json(result);
}
```

**Step 5：实现 `src/app/api/extract/route.ts`**

```ts
import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";
import { extractDishes } from "@/lib/extract";
import { mergeDishes } from "@/lib/dedupe";

export const runtime = "nodejs";

const Body = z.object({ text: z.string().min(1) });

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "未配置 ANTHROPIC_API_KEY" }, { status: 400 });
  }
  const json = await req.json();
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const db = getDb();
  const existing = listDishes(db);
  const existingCategories = Array.from(new Set(existing.map((d) => d.category)));
  const existingTags = Array.from(new Set(existing.flatMap((d) => d.tags)));

  try {
    const dishes = await extractDishes(parsed.data.text, {
      existingDishes: existing.map((d) => ({ name: d.name, aliases: d.aliases })),
      existingCategories,
      existingTags,
    });
    const report = mergeDishes(db, dishes);
    return NextResponse.json({ extracted: dishes.length, ...report });
  } catch (e: any) {
    return NextResponse.json({ error: e?.message ?? "提取失败" }, { status: 500 });
  }
}
```

**Step 6：运行测试**

```bash
pnpm test
```

期望：所有测试 PASS（包括 `route.test.ts` 的两个 GET 用例）。

**Step 7：Commit**

```bash
git add -A
git commit -m "feat: 添加 API 路由（菜品列表/随机/LLM 提取）"
```

---

## Task 7：UI — 菜品列表页

**Files:**
- Create: `src/app/page.tsx`
- Create: `src/app/layout.tsx`（已由脚手架生成，调整一下）
- Create: `src/components/DishCard.tsx`
- Create: `src/components/Filters.tsx`

**Step 1：实现 `src/components/DishCard.tsx`**

```tsx
import type { Dish } from "@/lib/db";

export function DishCard({ dish }: { dish: Dish }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      {dish.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dish.image_url} alt={dish.name} className="mb-3 h-40 w-full rounded object-cover" />
      )}
      <div className="text-lg font-semibold">{dish.name}</div>
      {dish.aliases.length > 0 && (
        <div className="text-xs text-zinc-500">别名：{dish.aliases.join(" / ")}</div>
      )}
      <div className="mt-2 flex flex-wrap gap-1 text-xs">
        <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.category}</span>
        {dish.main_ingredient && (
          <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.main_ingredient}</span>
        )}
        {dish.cooking_method && (
          <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.cooking_method}</span>
        )}
      </div>
      {dish.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 text-xs">
          {dish.tags.map((t) => (
            <span key={t} className="rounded bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}
```

**Step 2：实现 `src/app/page.tsx`（服务端渲染列表 + 客户端搜索框）**

```tsx
import Link from "next/link";
import { headers } from "next/headers";
import { listDishes } from "@/lib/db";
import { getDb } from "@/lib/db-singleton";
import { DishCard } from "@/components/DishCard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ search?: string; category?: string; tag?: string }> }) {
  await headers(); // 标记为动态渲染
  const sp = await searchParams;
  const dishes = listDishes(getDb(), { search: sp.search, category: sp.category, tag: sp.tag });
  const categories = Array.from(new Set(dishes.map((d) => d.category)));

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">阿悠的菜单</h1>
        <nav className="flex gap-3 text-sm">
          <Link href="/random" className="rounded bg-amber-500 px-3 py-1.5 text-white">随机点菜</Link>
          <Link href="/import" className="rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700">导入</Link>
        </nav>
      </header>

      <form className="mb-6 flex flex-wrap gap-2">
        <input
          type="search"
          name="search"
          defaultValue={sp.search ?? ""}
          placeholder="搜菜名 / 别名"
          className="flex-1 rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select name="category" defaultValue={sp.category ?? ""} className="rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-900">
          <option value="">所有分类</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="rounded bg-zinc-900 px-3 py-1.5 text-white dark:bg-white dark:text-zinc-900">筛选</button>
      </form>

      {dishes.length === 0 ? (
        <p className="text-zinc-500">暂无菜品。去 <Link href="/import" className="underline">导入</Link> 一些试试。</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dishes.map((d) => <DishCard key={d.id} dish={d} />)}
        </div>
      )}
    </main>
  );
}
```

**Step 3：手动验证**

```bash
pnpm dev
```

打开 `http://localhost:3000`，应看到"暂无菜品"提示。Ctrl-C 停掉。

**Step 4：Commit**

```bash
git add -A
git commit -m "feat: 添加菜品列表页（搜索 + 分类筛选）"
```

---

## Task 8：UI — 导入页（贴文本调 LLM 入库）

**Files:**
- Create: `src/app/import/page.tsx`

**Step 1：实现页面**

```tsx
"use client";
import { useState } from "react";
import Link from "next/link";

type Report = {
  extracted: number;
  added: { id: number; name: string }[];
  merged: { into: string; newAliases: string[] }[];
  skipped: { name: string; reason: string }[];
};

export default function ImportPage() {
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setLoading(true);
    setError(null);
    setReport(null);
    try {
      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ text }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "提取失败");
      setReport(data as Report);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-3xl p-6">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">导入菜品</h1>
        <Link href="/" className="text-sm underline">返回列表</Link>
      </header>
      <p className="mb-3 text-sm text-zinc-500">把聊天记录或菜单文本贴下面，Claude 会帮你提取出菜品并去重入库。</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={12}
        placeholder="贴聊天记录、菜单截图 OCR 结果、菜单文本..."
        className="w-full rounded border border-zinc-300 p-3 font-mono text-sm dark:border-zinc-700 dark:bg-zinc-900"
      />
      <button
        onClick={submit}
        disabled={loading || !text.trim()}
        className="mt-3 rounded bg-amber-500 px-4 py-2 text-white disabled:opacity-50"
      >
        {loading ? "提取中..." : "提取并入库"}
      </button>
      {error && <div className="mt-4 rounded border border-red-300 bg-red-50 p-3 text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">{error}</div>}
      {report && (
        <div className="mt-6 space-y-3 text-sm">
          <div>共识别：<b>{report.extracted}</b></div>
          <div>新增 ({report.added.length})：{report.added.map((d) => d.name).join("、") || "无"}</div>
          <div>
            合并 ({report.merged.length})：
            <ul className="ml-4 list-disc">
              {report.merged.map((m, i) => (
                <li key={i}>{m.into}{m.newAliases.length ? `（新增别名：${m.newAliases.join("、")}）` : "（无新别名）"}</li>
              ))}
            </ul>
          </div>
          {report.skipped.length > 0 && (
            <div>
              跳过 ({report.skipped.length})：
              <ul className="ml-4 list-disc">
                {report.skipped.map((s, i) => <li key={i}>{s.name}：{s.reason}</li>)}
              </ul>
            </div>
          )}
        </div>
      )}
    </main>
  );
}
```

**Step 2：手动验证**

```bash
ANTHROPIC_API_KEY=sk-ant-xxx pnpm dev
```

打开 `http://localhost:3000/import`，贴一段菜品文本，点提取并入库，应看到提取报告。回到列表页，应看到入库的菜品。Ctrl-C 停掉。

如果没有 API key 暂时不便测，也可以先跳过实测，等做完所有任务再一起跑。

**Step 3：Commit**

```bash
git add -A
git commit -m "feat: 添加导入页（贴文本调 Claude 提取入库）"
```

---

## Task 9：UI — 随机点菜页

**Files:**
- Create: `src/app/random/page.tsx`

**Step 1：实现页面**

```tsx
"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { DishCard } from "@/components/DishCard";
import type { Dish } from "@/lib/db";

type Mode = "total" | "byCategory";

export default function RandomPage() {
  const [mode, setMode] = useState<Mode>("total");
  const [total, setTotal] = useState(3);
  const [byCategory, setByCategory] = useState<Record<string, number>>({ 热菜: 2, 凉菜: 1, 汤: 1 });
  const [dedupeIngredient, setDedupeIngredient] = useState(true);
  const [categories, setCategories] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [includeTags, setIncludeTags] = useState<string[]>([]);
  const [excludeTags, setExcludeTags] = useState<string[]>([]);

  const [result, setResult] = useState<{ dishes: Dish[]; relaxed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dishes").then((r) => r.json()).then((data) => {
      const all: Dish[] = data.dishes ?? [];
      setCategories(Array.from(new Set(all.map((d) => d.category))));
      setTags(Array.from(new Set(all.flatMap((d) => d.tags))));
    });
  }, []);

  async function roll() {
    setLoading(true);
    setError(null);
    try {
      const body: any = { dedupeIngredient, includeTags, excludeTags };
      if (mode === "total") body.total = total;
      else body.byCategory = byCategory;
      const res = await fetch("/api/random", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "失败");
      setResult(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function toggle(list: string[], setList: (v: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">随机点菜</h1>
        <Link href="/" className="text-sm underline">返回列表</Link>
      </header>

      <section className="mb-6 space-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex gap-2 text-sm">
          <label><input type="radio" checked={mode === "total"} onChange={() => setMode("total")} /> 总数</label>
          <label><input type="radio" checked={mode === "byCategory"} onChange={() => setMode("byCategory")} /> 分类组合</label>
        </div>

        {mode === "total" ? (
          <div className="text-sm">
            <span>随机 </span>
            <input type="number" min={1} max={20} value={total} onChange={(e) => setTotal(+e.target.value)} className="w-20 rounded border px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900" />
            <span> 个</span>
          </div>
        ) : (
          <div className="space-y-2 text-sm">
            {categories.map((c) => (
              <div key={c} className="flex items-center gap-2">
                <span className="w-16">{c}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={byCategory[c] ?? 0}
                  onChange={(e) => setByCategory({ ...byCategory, [c]: +e.target.value })}
                  className="w-20 rounded border px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={dedupeIngredient} onChange={(e) => setDedupeIngredient(e.target.checked)} />
          主食材去重（不要都是同一种肉）
        </label>

        {tags.length > 0 && (
          <div className="text-sm">
            <div className="mb-1">必含标签：</div>
            <div className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <button key={t} type="button" onClick={() => toggle(includeTags, setIncludeTags, t)}
                  className={`rounded px-2 py-0.5 ${includeTags.includes(t) ? "bg-amber-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{t}</button>
              ))}
            </div>
            <div className="mt-2 mb-1">排除标签：</div>
            <div className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <button key={t} type="button" onClick={() => toggle(excludeTags, setExcludeTags, t)}
                  className={`rounded px-2 py-0.5 ${excludeTags.includes(t) ? "bg-red-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{t}</button>
              ))}
            </div>
          </div>
        )}

        <button onClick={roll} disabled={loading} className="rounded bg-amber-500 px-4 py-2 text-white disabled:opacity-50">
          {loading ? "随机中..." : "来一组"}
        </button>
        {error && <div className="text-red-600">{error}</div>}
      </section>

      {result && (
        <section>
          {result.relaxed && <p className="mb-3 text-sm text-amber-600">候选不足，已放宽主食材去重约束。</p>}
          {result.dishes.length === 0 ? (
            <p className="text-zinc-500">没有命中任何菜品，调整下条件试试。</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.dishes.map((d) => <DishCard key={d.id} dish={d} />)}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
```

**Step 2：手动验证**

```bash
pnpm dev
```

打开 `http://localhost:3000/random`，调整条件并点"来一组"，应看到结果（前提是已经入了一些菜）。

**Step 3：Commit**

```bash
git add -A
git commit -m "feat: 添加随机点菜页（数量/分类组合/标签筛选/主食材去重）"
```

---

## Task 10：端到端冒烟测试 + README

**Files:**
- Modify: `README.md`

**Step 1：写 README**

```markdown
# 阿悠的菜单

LLM 辅助入库 + 网页查看 + 条件随机点菜的私人菜单管理工具。

## 启动

```bash
cp .env.example .env.local
# 填入 ANTHROPIC_API_KEY
pnpm install
pnpm dev
```

打开 http://localhost:3000

## 三个页面

- `/`        菜品列表（搜索 + 分类筛选）
- `/import`  贴文本，Claude 提取菜品入库
- `/random`  按数量 / 分类组合 / 标签 / 主食材去重 随机点菜

## 测试

```bash
pnpm test
```

## 数据

SQLite 数据库存在 `data/menu.db`，已 gitignore。备份直接拷贝该文件即可。
```

**Step 2：端到端冒烟**

```bash
ANTHROPIC_API_KEY=sk-ant-xxx pnpm dev
```

依次：
1. 打开 `/import`，贴一段含 5+ 个菜品的中文文本，点提取，确认报告里 `added` ≥ 1。
2. 打开 `/`，确认菜品出现，搜索 / 分类筛选可用。
3. 再回 `/import`，贴一段重叠的文本，确认 `merged` 命中。
4. 打开 `/random`，分别试 "总数 3"、"分类组合"、"开/关主食材去重"，结果合理。

**Step 3：Commit**

```bash
git add -A
git commit -m "docs: 添加 README 与端到端使用说明"
```

---

## 完成标准

- [ ] `pnpm test` 全绿
- [ ] `pnpm build` 成功
- [ ] 手动跑通：导入 → 列表 → 随机三个页面
- [ ] 数据库文件落在 `data/menu.db` 并被 gitignore
- [ ] 没有死代码 / 未用依赖
