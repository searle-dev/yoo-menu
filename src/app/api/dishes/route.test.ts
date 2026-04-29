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
