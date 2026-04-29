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
