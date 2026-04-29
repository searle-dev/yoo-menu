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
