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
