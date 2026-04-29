# 阿悠的菜单 设计文档

日期：2026-04-30

## 目标

一个个人用的菜单管理工具，提供两个核心能力：

1. **LLM 辅助入库**：把聊天记录等非结构化文本喂给 Claude，提取出菜品（含分类、标签、别名等），去重后入库。
2. **网页查看与随机点菜**：浏览菜品库；按数量、分类组合、主食材去重等条件随机点菜。

## 技术栈

- **Next.js 15（App Router）+ TypeScript**：单一项目同时承担网页与 API。
- **better-sqlite3**：本地文件数据库 `data/menu.db`，同步 API、零运维。
- **`@anthropic-ai/sdk`**：直接调 messages API + tool use 强制结构化输出。**不使用 Agent SDK**——任务是一次性 ETL，无需 agent 循环，工具调用 + 脚本侧逻辑更可控、更便宜。
- **Tailwind CSS**：UI。

## 数据模型

```sql
CREATE TABLE dishes (
  id              INTEGER PRIMARY KEY,
  name            TEXT NOT NULL UNIQUE,
  category        TEXT NOT NULL,         -- 凉菜/热菜/汤/主食 等
  main_ingredient TEXT,                  -- 鸡肉/牛肉/豆腐 等
  cooking_method  TEXT,                  -- 炒/烤/蒸/煮 等
  image_url       TEXT,                  -- 本地路径或网络 URL
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL
);

CREATE TABLE dish_aliases (
  dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  alias   TEXT NOT NULL,
  PRIMARY KEY (dish_id, alias)
);
CREATE INDEX idx_dish_aliases_alias ON dish_aliases(alias);

CREATE TABLE dish_tags (
  dish_id INTEGER NOT NULL REFERENCES dishes(id) ON DELETE CASCADE,
  tag     TEXT NOT NULL,
  PRIMARY KEY (dish_id, tag)
);
CREATE INDEX idx_dish_tags_tag ON dish_tags(tag);
```

### 去重策略

归一化函数 `normalize(name)`：去空白、去标点、全角转半角、繁简不做转换（保留原字）。

匹配优先级：
1. 归一化后命中现有 `dishes.name` → 同一菜，新名称作为别名追加。
2. 归一化后命中 `dish_aliases.alias` → 同一菜。
3. 都未命中 → 新建。

冲突时直接自动合并为别名（用户已确认无需人工确认）。

## 模块结构

```
src/
  lib/
    db.ts              建库/迁移/查询封装
    extract.ts         调 Claude，tool use 返回结构化菜品
    dedupe.ts          归一化 + 已有菜品匹配
    random.ts          随机算法
  app/
    api/
      extract/route.ts POST 文本 → 提取 → 入库 → 返回报告
      dishes/route.ts  GET 列表（搜索/筛选）
      random/route.ts  POST 条件 → 返回随机结果
    page.tsx           列表 + 搜索 + 筛选
    random/page.tsx    随机点菜
    import/page.tsx    贴文本提取入库
data/
  menu.db              SQLite 数据库（gitignore）
```

不做命令行版本——网页入口已经够用。

## LLM 提取流程

输入：
- 原始文本（聊天记录等）
- 现有所有菜品的 `[{name, aliases}]`（提示模型避免重复、合并别名）
- 现有分类/标签词表（鼓励复用，避免词表爆炸）

工具定义（强制 `tool_choice`）：

```ts
{
  name: "save_dishes",
  input_schema: {
    type: "object",
    properties: {
      dishes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            name:            { type: "string" },
            aliases:         { type: "array", items: { type: "string" } },
            category:        { type: "string" },
            tags:            { type: "array", items: { type: "string" } },
            main_ingredient: { type: "string" },
            cooking_method:  { type: "string" },
          },
          required: ["name", "category"],
        },
      },
    },
    required: ["dishes"],
  },
}
```

提示词要点：能识别就归类；不确定的字段留空，不瞎编；别名包含常见错别字与同物异名（如"宫爆鸡丁"是"宫保鸡丁"的别名）。

脚本侧拿到结果后：归一化 → 匹配现有 → 写库 → 返回 `{added: [...], merged: [...], skipped: [...]}` 报告。

模型选择：默认 `claude-sonnet-4-6`（足够准确且成本可控）。

## 随机算法

输入：

```ts
type RandomQuery = {
  total?: number;                     // 总数（与 byCategory 二选一）
  byCategory?: Record<string, number>; // {热菜: 2, 凉菜: 1, 汤: 1}
  dedupeIngredient?: boolean;          // 主食材去重
  includeTags?: string[];
  excludeTags?: string[];
};
```

流程：

1. 按 `includeTags` / `excludeTags` 过滤候选池。
2. 若 `byCategory`：每个分类内独立抽取；否则从总池抽 `total` 个。
3. `dedupeIngredient=true`：抽到已出现的主食材时跳过、从剩余候选换一个；候选不够时放宽（允许重复，并在响应里标注 `relaxed: true`）。
4. Fisher-Yates 洗牌后取前 N，避免简单 `Math.random()` 排序的偏置。

## 错误处理

- LLM 返回空 `dishes` 数组：正常返回，报告 `added: 0`。
- LLM 调用失败（网络/限流）：API 路由返回 5xx + 错误消息，前端展示。
- 写库期间 unique 约束冲突：归一化逻辑应已避免；若发生，作为同名合并处理。
- `ANTHROPIC_API_KEY` 缺失：启动时检查，提取接口直接返回 400 + 明确提示。

## 测试

- `lib/dedupe.ts`：单测覆盖归一化、别名匹配、新建三种分支。
- `lib/random.ts`：单测覆盖数量模式、分类组合模式、主食材去重、放宽兜底。
- `lib/extract.ts`：mock Anthropic SDK，验证 prompt 组装与解析。
- API 路由：用真实 SQLite 临时文件做集成测试。

## 非目标（暂不做）

- 用户/多租户/登录。
- 网页上手动新增、编辑、删除菜品（先靠 LLM 提取入库；后续按需再加）。
- 图片上传（只存 URL 字段）。
- 远程数据库 / 部署。先纯本地跑。
