/** 饮食记录 / 饮水 / 体重的读写，以及按天、按周聚合 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { round } from '../../domain/energy.ts';
import { getFood } from './foods.ts';

export type EntryRow = {
  id: number;
  date: string;
  meal: string;
  food_id: number | null;
  name: string;
  quantity_g: number;
  quantity_label: string | null;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  source: string;
  note: string | null;
  created_at: string;
};

export type NutritionSnapshot = {
  name: string;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
};

export const MEALS = ['breakfast', 'lunch', 'dinner', 'snack', 'supper'] as const;
export type Meal = (typeof MEALS)[number];

export const MEAL_LABEL: Record<Meal, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
  supper: '夜宵'
};

export function isMeal(value: string): value is Meal {
  return (MEALS as readonly string[]).includes(value);
}

/** 由「食物 + 克数」算出这条记录的营养快照 */
export function nutritionFromFood(foodId: number, grams: number, db: DatabaseSync = getDb()): NutritionSnapshot | null {
  const food = getFood(foodId, db);
  if (!food) return null;
  const f = grams / 100;
  return {
    name: food.name_zh,
    kcal: round((food.kcal ?? 0) * f, 1),
    protein_g: round((food.protein_g ?? 0) * f, 1),
    fat_g: round((food.fat_g ?? 0) * f, 1),
    carb_g: round((food.carb_g ?? 0) * f, 1),
    fiber_g: round((food.fiber_g ?? 0) * f, 1),
    sugar_g: round((food.sugar_g ?? 0) * f, 1),
    sodium_mg: round((food.sodium_mg ?? 0) * f, 1)
  };
}

export type CreateEntryInput = {
  date: string;
  meal: string;
  foodId?: number | null;
  name?: string;
  quantityG: number;
  quantityLabel?: string | null;
  nutrition?: NutritionSnapshot;
  source?: string;
  note?: string | null;
  photoUrl?: string | null;
};

export function createEntry(input: CreateEntryInput, db: DatabaseSync = getDb()): EntryRow {
  let snap = input.nutrition;
  if (!snap && input.foodId) {
    snap = nutritionFromFood(input.foodId, input.quantityG, db) ?? undefined;
  }
  if (!snap) {
    throw new Error('缺少营养数据：要么给 foodId，要么直接给 nutrition 快照');
  }
  const info = db.prepare(`
    INSERT INTO food_entries (date, meal, food_id, name, quantity_g, quantity_label, kcal,
      protein_g, fat_g, carb_g, fiber_g, sugar_g, sodium_mg, source, note, photo_url)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    input.date,
    input.meal,
    input.foodId ?? null,
    input.name ?? snap.name,
    input.quantityG,
    input.quantityLabel ?? null,
    snap.kcal,
    snap.protein_g,
    snap.fat_g,
    snap.carb_g,
    snap.fiber_g,
    snap.sugar_g,
    snap.sodium_mg,
    input.source ?? 'manual',
    input.note ?? null,
    input.photoUrl ?? null
  );
  return db.prepare('SELECT * FROM food_entries WHERE id = ?').get(Number(info.lastInsertRowid)) as EntryRow;
}

export function listEntries(date: string, db: DatabaseSync = getDb()): EntryRow[] {
  return db
    .prepare('SELECT * FROM food_entries WHERE date = ? ORDER BY id ASC')
    .all(date) as EntryRow[];
}

export function deleteEntry(id: number, db: DatabaseSync = getDb()): boolean {
  const info = db.prepare('DELETE FROM food_entries WHERE id = ?').run(id);
  return Number(info.changes) > 0;
}

export type DayTotals = {
  date: string;
  kcal: number;
  protein_g: number;
  fat_g: number;
  carb_g: number;
  fiber_g: number;
  sugar_g: number;
  sodium_mg: number;
  entries: number;
};

const EMPTY_TOTALS = {
  kcal: 0,
  protein_g: 0,
  fat_g: 0,
  carb_g: 0,
  fiber_g: 0,
  sugar_g: 0,
  sodium_mg: 0,
  entries: 0
};

export function dayTotals(date: string, db: DatabaseSync = getDb()): DayTotals {
  const row = db.prepare('SELECT * FROM v_daily_nutrition WHERE date = ?').get(date) as
    | Omit<DayTotals, 'date'>
    | undefined;
  return { date, ...(row ?? EMPTY_TOTALS) } as DayTotals;
}

export function rangeTotals(from: string, to: string, db: DatabaseSync = getDb()): DayTotals {
  const row = db
    .prepare(
      `SELECT round(sum(kcal),1) AS kcal, round(sum(protein_g),1) AS protein_g, round(sum(fat_g),1) AS fat_g,
        round(sum(carb_g),1) AS carb_g, round(sum(fiber_g),1) AS fiber_g, round(sum(sugar_g),1) AS sugar_g,
        round(sum(sodium_mg),0) AS sodium_mg, count(*) AS entries
      FROM food_entries WHERE date BETWEEN ? AND ?`
    )
    .get(from, to) as Omit<DayTotals, 'date'> | undefined;
  return { date: `${from}~${to}`, ...(row ?? EMPTY_TOTALS) } as DayTotals;
}

/** 日期区间序列（缺的日期补 0，前端直接画图） */
export function seriesByDay(from: string, to: string, db: DatabaseSync = getDb()): DayTotals[] {
  const rows = db
    .prepare(
      `SELECT date, kcal, protein_g, fat_g, carb_g, fiber_g, sugar_g, sodium_mg, entries
       FROM v_daily_nutrition WHERE date BETWEEN ? AND ? ORDER BY date`
    )
    .all(from, to) as DayTotals[];
  const map = new Map(rows.map((r) => [r.date, r]));
  const out: DayTotals[] = [];
  const cursor = new Date(`${from}T00:00:00`);
  const end = new Date(`${to}T00:00:00`);
  while (cursor <= end) {
    const key = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, '0')}-${String(
      cursor.getDate()
    ).padStart(2, '0')}`;
    out.push(
      map.get(key) ?? {
        date: key,
        ...EMPTY_TOTALS
      }
    );
    cursor.setDate(cursor.getDate() + 1);
  }
  return out;
}

// ---------------------------------------------------------------- 饮水 / 体重

export function addWater(date: string, ml: number, db: DatabaseSync = getDb()): number {
  db.prepare('INSERT INTO water_entries (date, ml) VALUES (?,?)').run(date, Math.round(ml));
  const row = db.prepare('SELECT coalesce(sum(ml),0) AS total FROM water_entries WHERE date = ?').get(date) as {
    total: number;
  };
  return row.total;
}

export function waterTotal(date: string, db: DatabaseSync = getDb()): number {
  const row = db.prepare('SELECT coalesce(sum(ml),0) AS total FROM water_entries WHERE date = ?').get(date) as {
    total: number;
  };
  return row.total;
}

export function addWeight(date: string, kg: number, db: DatabaseSync = getDb()): void {
  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(date, kg);
  db.prepare('UPDATE users SET weight_kg = ? WHERE id = 1').run(kg);
}

export function weightSeries(limit = 30, db: DatabaseSync = getDb()): Array<{ date: string; weight_kg: number }> {
  return db
    .prepare('SELECT date, weight_kg FROM weight_entries ORDER BY date DESC LIMIT ?')
    .all(limit)
    .reverse() as Array<{ date: string; weight_kg: number }>;
}
