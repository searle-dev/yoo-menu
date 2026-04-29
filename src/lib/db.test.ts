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
