/** 食物检索与写入：别名精确 > 前缀 > FTS(trigram) > LIKE 兜底 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { isShortQuery, normalizeQuery, toFtsQuery } from '../../domain/search.ts';

export type FoodRow = {
  id: number;
  source_id: string;
  name_zh: string;
  name_en: string | null;
  brand: string | null;
  category: string | null;
  aliases: string | null;
  kj: number | null;
  kcal: number | null;
  protein_g: number | null;
  fat_g: number | null;
  carb_g: number | null;
  fiber_g: number | null;
  sugar_g: number | null;
  sodium_mg: number | null;
  salt_g: number | null;
  energy_basis: string | null;
  serving_g: number | null;
  serving_label: string | null;
  barcode: string | null;
  image_url: string | null;
  confidence: number | null;
};

export type SearchHit = FoodRow & { score: number; match: 'alias_exact' | 'alias_prefix' | 'fts' | 'like' | 'heat' };

const SELECT_COLS = `f.id, f.source_id, f.name_zh, f.name_en, f.brand, f.category, f.aliases,
  f.kj, f.kcal, f.protein_g, f.fat_g, f.carb_g, f.fiber_g, f.sugar_g, f.sodium_mg, f.salt_g,
  f.energy_basis, f.serving_g, f.serving_label, f.barcode, f.image_url, f.confidence`;

export function getFood(id: number, db: DatabaseSync = getDb()): FoodRow | null {
  const row = db.prepare(`SELECT ${SELECT_COLS} FROM foods f WHERE f.id = ?`).get(id) as FoodRow | undefined;
  return row ?? null;
}

export function getFoodByBarcode(rawCode: string, db: DatabaseSync = getDb()): FoodRow | null {
  const row = db
    .prepare(`SELECT ${SELECT_COLS} FROM foods f WHERE f.barcode = ? ORDER BY f.confidence DESC NULLS LAST LIMIT 1`)
    .get(rawCode) as FoodRow | undefined;
  return row ?? null;
}

/**
 * 检索。返回按分数排序的候选，并带上「怎么命中的」，Agent 用它判断要不要让用户确认。
 */
export function searchFoods(
  rawQuery: string,
  options: { limit?: number; db?: DatabaseSync; withKcalOnly?: boolean } = {}
): SearchHit[] {
  const db = options.db ?? getDb();
  const limit = options.limit ?? 12;
  const q = normalizeQuery(rawQuery);
  if (!q) return [];

  const hits = new Map<number, SearchHit>();
  const kcalFilter = options.withKcalOnly === false ? '' : ' AND f.kcal IS NOT NULL';

  const addRows = (rows: FoodRow[], score: number, match: SearchHit['match']) => {
    for (const row of rows) {
      const prev = hits.get(row.id);
      if (!prev || prev.score < score) hits.set(row.id, { ...row, score, match });
    }
  };

  // 1) 别名/名称精确命中
  addRows(
    db
      .prepare(
        `SELECT DISTINCT ${SELECT_COLS} FROM food_aliases a JOIN foods f ON f.id = a.food_id
         WHERE a.alias = ?${kcalFilter} LIMIT ?`
      )
      .all(q, limit) as FoodRow[],
    1,
    'alias_exact'
  );

  // 2) 别名前缀
  addRows(
    db
      .prepare(
        `SELECT DISTINCT ${SELECT_COLS} FROM food_aliases a JOIN foods f ON f.id = a.food_id
         WHERE a.alias LIKE ? AND a.alias <> ?${kcalFilter} LIMIT ?`
      )
      .all(`${q}%`, q, limit) as FoodRow[],
    0.9,
    'alias_prefix'
  );

  // 3) FTS trigram（≥3 字才有意义）
  if (!isShortQuery(q)) {
    try {
      addRows(
        db
          .prepare(
            `SELECT ${SELECT_COLS} FROM foods_fts t JOIN foods f ON f.id = t.rowid
             WHERE foods_fts MATCH ?${kcalFilter} ORDER BY rank LIMIT ?`
          )
          .all(toFtsQuery(q), limit) as FoodRow[],
        0.8,
        'fts'
      );
    } catch {
      // FTS 查询串异常时静默退回 LIKE
    }
  }

  // 4) LIKE 兜底（覆盖 1~2 字的短词、以及 FTS 没命中的边缘情况）
  addRows(
    db
      .prepare(
        `SELECT ${SELECT_COLS} FROM foods f
         WHERE (f.name_zh LIKE ? OR f.aliases LIKE ? OR coalesce(f.name_en,'') LIKE ?)${kcalFilter}
         ORDER BY length(f.name_zh) ASC LIMIT ?`
      )
      .all(`%${q}%`, `%${q}%`, `%${q}%`, limit) as FoodRow[],
    0.7,
    'like'
  );

  return [...hits.values()].sort((a, b) => b.score - a.score || (a.name_zh.length - b.name_zh.length)).slice(0, limit);
}

export type LabelFoodInput = {
  name_zh: string;
  brand?: string | null;
  barcode?: string | null;
  category?: string | null;
  serving_g?: number | null;
  kcal?: number | null;
  kj?: number | null;
  protein_g?: number | null;
  fat_g?: number | null;
  carb_g?: number | null;
  fiber_g?: number | null;
  sugar_g?: number | null;
  sodium_mg?: number | null;
  salt_g?: number | null;
  sat_fat_g?: number | null;
  trans_fat_g?: number | null;
  energy_basis: string;
  confidence?: number | null;
  nrv_json?: string | null;
};

/** 把一份解析结果写成 foods 记录（source=label），并挂别名表 */
export function upsertLabelFood(input: LabelFoodInput, db: DatabaseSync = getDb()): number {
  const externalId = input.barcode ?? `label_${Date.now()}`;
  const existing = db
    .prepare("SELECT id FROM foods WHERE source_id='label' AND external_id = ?")
    .get(externalId) as { id: number } | undefined;

  if (existing) {
    db.prepare(`
      UPDATE foods SET name_zh=?, brand=?, kcal=?, kj=?, protein_g=?, fat_g=?, carb_g=?, fiber_g=?,
        sugar_g=?, sodium_mg=?, salt_g=?, sat_fat_g=?, trans_fat_g=?, energy_basis=?, confidence=?,
        nrv_json=?, updated_at=datetime('now')
      WHERE id=?
    `).run(
      input.name_zh, input.brand ?? null, input.kcal ?? null, input.kj ?? null, input.protein_g ?? null,
      input.fat_g ?? null, input.carb_g ?? null, input.fiber_g ?? null, input.sugar_g ?? null,
      input.sodium_mg ?? null, input.salt_g ?? null, input.sat_fat_g ?? null, input.trans_fat_g ?? null,
      input.energy_basis, input.confidence ?? null, input.nrv_json ?? null, existing.id
    );
    return existing.id;
  }

  const info = db.prepare(`
    INSERT INTO foods (source_id, external_id, name_zh, brand, category, kcal, kj, protein_g, fat_g, carb_g,
      fiber_g, sugar_g, sodium_mg, salt_g, sat_fat_g, trans_fat_g, energy_basis, serving_g, barcode,
      confidence, nrv_json)
    VALUES ('label', ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    externalId, input.name_zh, input.brand ?? null, input.category ?? null, input.kcal ?? null, input.kj ?? null,
    input.protein_g ?? null, input.fat_g ?? null, input.carb_g ?? null, input.fiber_g ?? null,
    input.sugar_g ?? null, input.sodium_mg ?? null, input.salt_g ?? null, input.sat_fat_g ?? null,
    input.trans_fat_g ?? null, input.energy_basis, input.serving_g ?? null, input.barcode ?? null,
    input.confidence ?? null, input.nrv_json ?? null
  );
  const id = Number(info.lastInsertRowid);
  db.prepare("INSERT OR IGNORE INTO food_aliases (food_id, alias, lang, weight) VALUES (?,?,'zh',1)").run(
    id,
    input.name_zh
  );
  return id;
}

/** 条码缓存读写 */
export function getBarcodeCache(
  barcode: string,
  db: DatabaseSync = getDb()
): { barcode: string; food_id: number | null; status: string; provider: string | null; fetched_at: string } | null {
  const row = db
    .prepare('SELECT barcode, food_id, status, provider, fetched_at FROM barcode_products WHERE barcode = ?')
    .get(barcode) as
    | { barcode: string; food_id: number | null; status: string; provider: string | null; fetched_at: string }
    | undefined;
  return row ?? null;
}

export function putBarcodeCache(
  input: { barcode: string; foodId?: number | null; status: string; provider?: string | null; raw?: unknown; error?: string | null },
  db: DatabaseSync = getDb()
): void {
  db.prepare(`
    INSERT INTO barcode_products (barcode, food_id, status, provider, raw_json, fetched_at, error)
    VALUES (?,?,?,?,?,datetime('now'),?)
    ON CONFLICT(barcode) DO UPDATE SET food_id=excluded.food_id, status=excluded.status,
      provider=excluded.provider, raw_json=excluded.raw_json, fetched_at=datetime('now'), error=excluded.error
  `).run(
    input.barcode,
    input.foodId ?? null,
    input.status,
    input.provider ?? null,
    input.raw ? JSON.stringify(input.raw) : null,
    input.error ?? null
  );
}

export function foodCounts(db: DatabaseSync = getDb()): Array<{ source_id: string; c: number }> {
  return db.prepare('SELECT source_id, count(*) AS c FROM foods GROUP BY source_id ORDER BY c DESC').all() as Array<{
    source_id: string;
    c: number;
  }>;
}
