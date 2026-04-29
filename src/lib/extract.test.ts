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
