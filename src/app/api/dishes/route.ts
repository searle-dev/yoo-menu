import { NextResponse } from "next/server";
import { getDb } from "@/lib/db-singleton";
import { listDishes } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const dishes = listDishes(getDb(), {
    search: url.searchParams.get("search") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    tag: url.searchParams.get("tag") ?? undefined,
  });
  return NextResponse.json({ dishes });
}
