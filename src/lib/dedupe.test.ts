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
      // "宫保 鸡丁" 去除空格后与 "宫保鸡丁" 归一化一致 → merge；"宫爆鸡丁" 是新别名
      { name: "宫保 鸡丁", category: "热菜", aliases: ["宫爆鸡丁"], tags: ["下饭"], main_ingredient: "鸡肉", cooking_method: "炒" },
      { name: "麻婆豆腐", category: "热菜", aliases: ["麻辣豆腐"], tags: ["辛辣"], main_ingredient: "豆腐", cooking_method: "炖" },
    ];
    const report = mergeDishes(db, incoming);
    expect(report.added.map((d) => d.name)).toEqual(["麻婆豆腐"]);
    expect(report.merged.map((m) => m.into)).toEqual(["宫保鸡丁"]);
    expect(report.merged[0].newAliases).toContain("宫爆鸡丁");
  });
});
