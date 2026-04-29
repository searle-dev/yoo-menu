import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";
import { pickRandom } from "@/lib/random";

export const runtime = "nodejs";

const Body = z.object({
  total: z.number().int().positive().optional(),
  byCategory: z.record(z.string(), z.number().int().positive()).optional(),
  dedupeIngredient: z.boolean().optional(),
  includeTags: z.array(z.string()).optional(),
  excludeTags: z.array(z.string()).optional(),
});

export async function POST(req: Request) {
  const json = await req.json();
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });
  if (!parsed.data.total && !parsed.data.byCategory)
    return NextResponse.json({ error: "需要 total 或 byCategory 之一" }, { status: 400 });
  const all = listDishes(getDb());
  const result = pickRandom(all, parsed.data);
  return NextResponse.json(result);
}
