import { NextResponse } from "next/server";
import { z } from "zod";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";
import { extractDishes } from "@/lib/extract";
import { mergeDishes } from "@/lib/dedupe";

export const runtime = "nodejs";

const Body = z.object({ text: z.string().min(1) });

export async function POST(req: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return NextResponse.json({ error: "未配置 ANTHROPIC_API_KEY" }, { status: 400 });
  }
  const json = await req.json();
  const parsed = Body.safeParse(json);
  if (!parsed.success) return NextResponse.json({ error: parsed.error.flatten() }, { status: 400 });

  const db = getDb();
  const existing = listDishes(db);
  const existingCategories = Array.from(new Set(existing.map((d) => d.category)));
  const existingTags = Array.from(new Set(existing.flatMap((d) => d.tags)));

  try {
    const dishes = await extractDishes(parsed.data.text, {
      existingDishes: existing.map((d) => ({ name: d.name, aliases: d.aliases })),
      existingCategories,
      existingTags,
    });
    const report = mergeDishes(db, dishes);
    console.log(`[extract/route] merge report: added=${report.added.length} merged=${report.merged.length} skipped=${report.skipped.length}`);
    if (report.skipped.length) console.warn("[extract/route] skipped:", report.skipped);
    return NextResponse.json({ extracted: dishes.length, ...report });
  } catch (e: any) {
    console.error("[extract/route] error:", e);
    return NextResponse.json({ error: e?.message ?? "提取失败" }, { status: 500 });
  }
}
