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
  const client = new Anthropic({
    ...(process.env.ANTHROPIC_BASE_URL ? { baseURL: process.env.ANTHROPIC_BASE_URL } : {}),
  });

  const system = buildSystemPrompt(ctx);
  console.log("[extract] system prompt:\n" + system);
  console.log("[extract] user text:\n" + text);

  const t0 = Date.now();
  const resp: any = await client.messages.create({
    model: "claude-sonnet-4-6",
    max_tokens: 16384,
    system,
    tools: [TOOL],
    tool_choice: { type: "tool", name: "save_dishes" },
    messages: [{ role: "user", content: text }],
  });
  console.log(`[extract] LLM responded in ${Date.now() - t0}ms, stop_reason=${resp.stop_reason}, output_tokens=${resp.usage?.output_tokens}`);
  if (resp.stop_reason === "max_tokens") console.warn("[extract] WARNING: hit max_tokens limit, response was truncated — increase max_tokens or split input");
  console.log("[extract] raw response content:\n" + JSON.stringify(resp.content, null, 2));

  const block = resp.content.find((c: any) => c.type === "tool_use" && c.name === "save_dishes");
  if (!block) {
    console.warn("[extract] no save_dishes tool_use block found");
    return [];
  }
  const dishes = (block.input?.dishes ?? []) as ExtractedDish[];
  console.log(`[extract] extracted ${dishes.length} dishes:`, JSON.stringify(dishes, null, 2));
  return dishes;
}
