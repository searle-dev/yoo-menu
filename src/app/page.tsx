import Link from "next/link";
import { headers } from "next/headers";
import { listDishes } from "@/lib/db";
import { getDb } from "@/lib/db-singleton";
import { DishCard } from "@/components/DishCard";

export const dynamic = "force-dynamic";

export default async function Home({ searchParams }: { searchParams: Promise<{ search?: string; category?: string; tag?: string }> }) {
  await headers(); // 标记为动态渲染
  const sp = await searchParams;
  const dishes = listDishes(getDb(), { search: sp.search, category: sp.category, tag: sp.tag });
  const categories = Array.from(new Set(dishes.map((d) => d.category)));

  return (
    <main className="mx-auto max-w-6xl p-6">
      <header className="mb-6 flex items-center justify-between">
        <h1 className="text-2xl font-bold">阿悠的菜单</h1>
        <nav className="flex gap-3 text-sm">
          <Link href="/random" className="rounded bg-amber-500 px-3 py-1.5 text-white">随机点菜</Link>
          <Link href="/import" className="rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700">导入</Link>
        </nav>
      </header>

      <form className="mb-6 flex flex-wrap gap-2">
        <input
          type="search"
          name="search"
          defaultValue={sp.search ?? ""}
          placeholder="搜菜名 / 别名"
          className="flex-1 rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-900"
        />
        <select name="category" defaultValue={sp.category ?? ""} className="rounded border border-zinc-300 px-3 py-1.5 dark:border-zinc-700 dark:bg-zinc-900">
          <option value="">所有分类</option>
          {categories.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <button className="rounded bg-zinc-900 px-3 py-1.5 text-white dark:bg-white dark:text-zinc-900">筛选</button>
      </form>

      {dishes.length === 0 ? (
        <p className="text-zinc-500">暂无菜品。去 <Link href="/import" className="underline">导入</Link> 一些试试。</p>
      ) : (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {dishes.map((d) => <DishCard key={d.id} dish={d} />)}
        </div>
      )}
    </main>
  );
}
