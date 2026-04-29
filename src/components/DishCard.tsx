import type { Dish } from "@/lib/db";

export function DishCard({ dish }: { dish: Dish }) {
  return (
    <div className="rounded-lg border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900">
      {dish.image_url && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={dish.image_url} alt={dish.name} className="mb-3 h-40 w-full rounded object-cover" />
      )}
      <div className="text-lg font-semibold">{dish.name}</div>
      {dish.aliases.length > 0 && (
        <div className="text-xs text-zinc-500">别名：{dish.aliases.join(" / ")}</div>
      )}
      <div className="mt-2 flex flex-wrap gap-1 text-xs">
        <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.category}</span>
        {dish.main_ingredient && (
          <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.main_ingredient}</span>
        )}
        {dish.cooking_method && (
          <span className="rounded bg-zinc-100 px-2 py-0.5 dark:bg-zinc-800">{dish.cooking_method}</span>
        )}
      </div>
      {dish.tags.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1 text-xs">
          {dish.tags.map((t) => (
            <span key={t} className="rounded bg-amber-100 px-2 py-0.5 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">{t}</span>
          ))}
        </div>
      )}
    </div>
  );
}
