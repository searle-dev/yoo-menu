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
