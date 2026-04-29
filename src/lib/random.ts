import type { Dish } from "./db";

export type RandomQuery = {
  total?: number;
  byCategory?: Record<string, number>;
  dedupeIngredient?: boolean;
  includeTags?: string[];
  excludeTags?: string[];
};

export type RandomResult = {
  dishes: Dish[];
  relaxed: boolean;
};

type RandFn = () => number;

function shuffle<T>(arr: T[], rand: RandFn): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function applyTagFilter(pool: Dish[], q: RandomQuery): Dish[] {
  return pool.filter((d) => {
    if (q.includeTags?.length && !q.includeTags.every((t) => d.tags.includes(t))) return false;
    if (q.excludeTags?.length && q.excludeTags.some((t) => d.tags.includes(t))) return false;
    return true;
  });
}

function pickWithDedupe(pool: Dish[], n: number, dedupe: boolean, rand: RandFn): { picked: Dish[]; relaxed: boolean } {
  const shuffled = shuffle(pool, rand);
  if (!dedupe) return { picked: shuffled.slice(0, n), relaxed: false };
  const picked: Dish[] = [];
  const used = new Set<string>();
  for (const d of shuffled) {
    if (picked.length >= n) break;
    const k = d.main_ingredient ?? `__no_ingredient_${d.id}`;
    if (used.has(k)) continue;
    used.add(k);
    picked.push(d);
  }
  if (picked.length < n) {
    for (const d of shuffled) {
      if (picked.length >= n) break;
      if (!picked.includes(d)) picked.push(d);
    }
    return { picked, relaxed: true };
  }
  return { picked, relaxed: false };
}

export function pickRandom(allDishes: Dish[], q: RandomQuery, rand: RandFn = Math.random): RandomResult {
  const pool = applyTagFilter(allDishes, q);
  if (q.byCategory) {
    let relaxed = false;
    const out: Dish[] = [];
    for (const [cat, count] of Object.entries(q.byCategory)) {
      const sub = pool.filter((d) => d.category === cat);
      const r = pickWithDedupe(sub, count, !!q.dedupeIngredient, rand);
      relaxed = relaxed || r.relaxed;
      out.push(...r.picked);
    }
    return { dishes: out, relaxed };
  }
  const total = q.total ?? 1;
  const r = pickWithDedupe(pool, total, !!q.dedupeIngredient, rand);
  return { dishes: r.picked, relaxed: r.relaxed };
}
