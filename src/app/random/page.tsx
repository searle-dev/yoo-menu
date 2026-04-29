"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { DishCard } from "@/components/DishCard";
import type { Dish } from "@/lib/db";

type Mode = "total" | "byCategory";

export default function RandomPage() {
  const [mode, setMode] = useState<Mode>("total");
  const [total, setTotal] = useState(3);
  const [byCategory, setByCategory] = useState<Record<string, number>>({ 热菜: 2, 凉菜: 1, 汤: 1 });
  const [dedupeIngredient, setDedupeIngredient] = useState(true);
  const [categories, setCategories] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [includeTags, setIncludeTags] = useState<string[]>([]);
  const [excludeTags, setExcludeTags] = useState<string[]>([]);

  const [result, setResult] = useState<{ dishes: Dish[]; relaxed: boolean } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/dishes").then((r) => r.json()).then((data) => {
      const all: Dish[] = data.dishes ?? [];
      setCategories(Array.from(new Set(all.map((d) => d.category))));
      setTags(Array.from(new Set(all.flatMap((d) => d.tags))));
    });
  }, []);

  async function roll() {
    setLoading(true);
    setError(null);
    try {
      const body: any = { dedupeIngredient, includeTags, excludeTags };
      if (mode === "total") body.total = total;
      else body.byCategory = byCategory;
      const res = await fetch("/api/random", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? "失败");
      setResult(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function toggle(list: string[], setList: (v: string[]) => void, value: string) {
    setList(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  }

  return (
    <main className="mx-auto max-w-4xl p-6">
      <header className="mb-4 flex items-center justify-between">
        <h1 className="text-2xl font-bold">随机点菜</h1>
        <Link href="/" className="text-sm underline">返回列表</Link>
      </header>

      <section className="mb-6 space-y-4 rounded-lg border border-zinc-200 p-4 dark:border-zinc-800">
        <div className="flex gap-2 text-sm">
          <label><input type="radio" checked={mode === "total"} onChange={() => setMode("total")} /> 总数</label>
          <label><input type="radio" checked={mode === "byCategory"} onChange={() => setMode("byCategory")} /> 分类组合</label>
        </div>

        {mode === "total" ? (
          <div className="text-sm">
            <span>随机 </span>
            <input type="number" min={1} max={20} value={total} onChange={(e) => setTotal(+e.target.value)} className="w-20 rounded border px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900" />
            <span> 个</span>
          </div>
        ) : (
          <div className="space-y-2 text-sm">
            {categories.map((c) => (
              <div key={c} className="flex items-center gap-2">
                <span className="w-16">{c}</span>
                <input
                  type="number"
                  min={0}
                  max={10}
                  value={byCategory[c] ?? 0}
                  onChange={(e) => setByCategory({ ...byCategory, [c]: +e.target.value })}
                  className="w-20 rounded border px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
            ))}
          </div>
        )}

        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={dedupeIngredient} onChange={(e) => setDedupeIngredient(e.target.checked)} />
          主食材去重（不要都是同一种肉）
        </label>

        {tags.length > 0 && (
          <div className="text-sm">
            <div className="mb-1">必含标签：</div>
            <div className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <button key={t} type="button" onClick={() => toggle(includeTags, setIncludeTags, t)}
                  className={`rounded px-2 py-0.5 ${includeTags.includes(t) ? "bg-amber-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{t}</button>
              ))}
            </div>
            <div className="mt-2 mb-1">排除标签：</div>
            <div className="flex flex-wrap gap-1">
              {tags.map((t) => (
                <button key={t} type="button" onClick={() => toggle(excludeTags, setExcludeTags, t)}
                  className={`rounded px-2 py-0.5 ${excludeTags.includes(t) ? "bg-red-500 text-white" : "bg-zinc-100 dark:bg-zinc-800"}`}>{t}</button>
              ))}
            </div>
          </div>
        )}

        <button onClick={roll} disabled={loading} className="rounded bg-amber-500 px-4 py-2 text-white disabled:opacity-50">
          {loading ? "随机中..." : "来一组"}
        </button>
        {error && <div className="text-red-600">{error}</div>}
      </section>

      {result && (
        <section>
          {result.relaxed && <p className="mb-3 text-sm text-amber-600">候选不足，已放宽主食材去重约束。</p>}
          {result.dishes.length === 0 ? (
            <p className="text-zinc-500">没有命中任何菜品，调整下条件试试。</p>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {result.dishes.map((d) => <DishCard key={d.id} dish={d} />)}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
