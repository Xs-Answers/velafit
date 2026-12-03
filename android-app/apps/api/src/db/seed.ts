/**
 * 种子数据：把项目自带的原始数据集灌进 SQLite。
 *
 * 数据来源（都随仓库走，项目离线可跑）：
 *   1. data/raw/food_bank.csv        —— 505 条食物（中文名 + 别名 + 每 100g 热量与三大营养素）
 *   2. data/raw/nutrients_data_cn.csv —— 中国食物成分表口径的每 100g 能量（kJ）+ 三大营养素
 *   3. data/raw/BreakdownData.json   —— 468 个训练动作 + 58 肌群 + 24 器械 + 9 身体部位
 *
 * 用法：
 *   pnpm db:seed            # 只灌数据 + 默认用户 + 训练计划
 *   pnpm db:seed -- --demo  # 再补 3 天示例饮食 / 体重 / 饮水 / 一次训练 + 一份周报
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';
import { applySchema, DATA_DIR, getDb, RAW_DIR } from './client.ts';
import { parseCsv, parseNumberWithUnit, splitAliases } from './csv.ts';
import { kcalFromKj, round } from '../domain/energy.ts';
import { ageFromBirthday, computeTargets, generateWorkoutPlan, type ExerciseRow } from '../domain/planner.ts';

const SOURCES = [
  ['local_bank', 'dataset', 'Orea 内置食物库', 'https://github.com/', '项目自带', '505 条，含中英别名'],
  ['cn_fct', 'dataset', '中国食物成分表（每 100g）', 'https://www.chinanutri.cn/', '公开数据', '能量以 kJ 计'],
  ['openfoodfacts', 'provider', 'Open Food Facts', 'https://world.openfoodfacts.org/', 'ODbL', '条码级商品库'],
  ['usda_fdc', 'provider', 'USDA FoodData Central', 'https://fdc.nal.usda.gov/', 'CC0', '英文食品库'],
  ['label', 'user', '营养标签扫描（用户录入）', null, null, '来自营养成分表解析'],
  ['manual', 'user', '手动录入', null, null, null]
] as const;

function seedSources(db: DatabaseSync): void {
  const stmt = db.prepare(
    'INSERT INTO food_sources (id, kind, name, url, license, note, imported_at) VALUES (?, ?, ?, ?, ?, ?, datetime(\'now\')) ' +
      'ON CONFLICT(id) DO UPDATE SET name=excluded.name, note=excluded.note, imported_at=datetime(\'now\')'
  );
  for (const s of SOURCES) stmt.run(s[0], s[1], s[2], s[3], s[4], s[5]);
}

type InsertFoodInput = {
  source_id: string;
  external_id: string;
  name_zh: string;
  name_en?: string | null;
  brand?: string | null;
  category?: string | null;
  aliases?: string[];
  kcal?: number | null;
  kj?: number | null;
  protein_g?: number | null;
  fat_g?: number | null;
  carb_g?: number | null;
  fiber_g?: number | null;
  sugar_g?: number | null;
  sodium_mg?: number | null;
  energy_basis: string;
  barcode?: string | null;
  image_url?: string | null;
  confidence?: number;
};

function insertFood(db: DatabaseSync, f: InsertFoodInput): number | null {
  const insert = db.prepare(`
    INSERT INTO foods (source_id, external_id, name_zh, name_en, brand, category, aliases,
      kj, kcal, protein_g, fat_g, carb_g, fiber_g, sugar_g, sodium_mg, energy_basis,
      barcode, image_url, confidence)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(source_id, external_id) DO NOTHING
  `);
  const aliases = (f.aliases ?? []).join(';');
  const info = insert.run(
    f.source_id, f.external_id, f.name_zh, f.name_en ?? null, f.brand ?? null, f.category ?? null, aliases,
    f.kj ?? null, f.kcal ?? null, f.protein_g ?? null, f.fat_g ?? null, f.carb_g ?? null,
    f.fiber_g ?? null, f.sugar_g ?? null, f.sodium_mg ?? null, f.energy_basis,
    f.barcode ?? null, f.image_url ?? null, f.confidence ?? null
  );
  if (Number(info.changes) === 0) return null;
  const id = Number(info.lastInsertRowid);

  const aliasStmt = db.prepare(
    'INSERT OR IGNORE INTO food_aliases (food_id, alias, lang, weight) VALUES (?,?,?,?)'
  );
  const seen = new Set<string>();
  for (const alias of [f.name_zh, ...(f.aliases ?? [])]) {
    const key = alias.trim();
    if (!key || seen.has(key)) continue;
    seen.add(key);
    const lang = /[\u4e00-\u9fa5]/.test(key) ? 'zh' : 'en';
    const weight = key === f.name_zh ? 1 : lang === 'zh' ? 0.8 : 0.5;
    aliasStmt.run(id, key, lang, weight);
  }
  return id;
}

// ---------------------------------------------------------------- 1. 食物库
function importFoodBank(db: DatabaseSync): number {
  const path = join(RAW_DIR, 'food_bank.csv');
  if (!existsSync(path)) {
    console.warn('[seed] food_bank.csv 不存在，跳过');
    return 0;
  }
  const rows = parseCsv(readFileSync(path, 'utf8'));
  const header = rows.shift();
  if (!header) return 0;

  let categoryZh = '';
  let count = 0;
  for (const [i, row] of rows.entries()) {
    const catZh = (row[0] ?? '').trim();
    if (catZh) categoryZh = catZh;
    const zhAliases = splitAliases(row[4]);
    const enAliases = splitAliases(row[5]);
    const name = zhAliases[0] ?? enAliases[0] ?? '';
    if (!name) continue;
    const kcal = parseNumberWithUnit(row[6]);
    const id = insertFood(db, {
      source_id: 'local_bank',
      external_id: `row_${i + 2}`,
      name_zh: name,
      name_en: enAliases[0] ?? null,
      category: categoryZh || null,
      aliases: [...zhAliases.slice(1), ...enAliases],
      kcal,
      protein_g: parseNumberWithUnit(row[9]),
      fat_g: parseNumberWithUnit(row[8]),
      carb_g: parseNumberWithUnit(row[7]),
      energy_basis: 'dataset',
      image_url: row[3] ? `icon:${row[3].trim()}` : null
    });
    if (id) count += 1;
  }
  return count;
}

// ---------------------------------------------------------------- 2. 成分表
function importCnFct(db: DatabaseSync): number {
  const path = join(RAW_DIR, 'nutrients_data_cn.csv');
  if (!existsSync(path)) {
    console.warn('[seed] nutrients_data_cn.csv 不存在，跳过');
    return 0;
  }
  const rows = parseCsv(readFileSync(path, 'utf8'));
  let count = 0;
  for (const [i, row] of rows.entries()) {
    const name = (row[0] ?? '').trim();
    if (!name) continue;
    const kj = parseNumberWithUnit(row[1]);
    if (kj === null) continue;
    const id = insertFood(db, {
      source_id: 'cn_fct',
      external_id: `fct_${i + 1}`,
      name_zh: name,
      kj,
      kcal: round(kcalFromKj(kj), 1),
      protein_g: parseNumberWithUnit(row[2]),
      fat_g: parseNumberWithUnit(row[3]),
      carb_g: parseNumberWithUnit(row[4]),
      energy_basis: 'dataset'
    });
    if (id) count += 1;
  }
  return count;
}

// ---------------------------------------------------------------- 3. 动作库
type BreakdownData = {
  exercises: Array<{
    id: string;
    name: { zh?: string; en?: string };
    difficulty_level?: string;
    training_type?: string;
    body_parts?: string[];
    secondary_body_parts?: string[];
    equipment?: string;
    target_muscles?: string[];
    secondary_muscles?: string[];
    search_aliases?: { zh?: string[]; en?: string[] };
    display_image_urls?: { default?: string; male?: string; female?: string };
  }>;
  muscles: Array<{ id: string; name: { zh?: string; en?: string } }>;
  equipments: Array<{ id: string; name: { zh?: string; en?: string } }>;
  body_parts: Array<{ id: string; name: { zh?: string; en?: string } }>;
};

function importExercises(db: DatabaseSync): { exercises: number; taxonomy: number } {
  const path = join(RAW_DIR, 'BreakdownData.json');
  if (!existsSync(path)) {
    console.warn('[seed] BreakdownData.json 不存在，跳过');
    return { exercises: 0, taxonomy: 0 };
  }
  const data = JSON.parse(readFileSync(path, 'utf8')) as BreakdownData;

  let taxonomy = 0;
  const runTax = (table: string, rows: Array<{ id: string; name: { zh?: string; en?: string } }>) => {
    const stmt = db.prepare(
      `INSERT INTO ${table} (id, name_zh, name_en) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET name_zh=excluded.name_zh, name_en=excluded.name_en`
    );
    for (const r of rows ?? []) {
      stmt.run(r.id, r.name?.zh ?? null, r.name?.en ?? null);
      taxonomy += 1;
    }
  };
  runTax('muscles', data.muscles);
  runTax('equipments', data.equipments);
  runTax('body_parts', data.body_parts);

  const stmt = db.prepare(`
    INSERT INTO exercises (external_id, name_zh, name_en, aliases, difficulty, training_type,
      primary_muscles, secondary_muscles, equipment, body_parts, image_url)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(external_id) DO NOTHING
  `);
  let count = 0;
  for (const ex of data.exercises ?? []) {
    const aliases = [...(ex.search_aliases?.zh ?? []), ...(ex.search_aliases?.en ?? [])].join(';');
    const info = stmt.run(
      ex.id,
      ex.name?.zh ?? ex.name?.en ?? '未命名动作',
      ex.name?.en ?? null,
      aliases,
      ex.difficulty_level ?? null,
      ex.training_type ?? null,
      (ex.target_muscles ?? []).join(';'),
      (ex.secondary_muscles ?? []).join(';'),
      ex.equipment ?? null,
      (ex.body_parts ?? []).join(';'),
      ex.display_image_urls?.default ?? null
    );
    if (Number(info.changes) > 0) count += 1;
  }
  return { exercises: count, taxonomy };
}

// ---------------------------------------------------------------- 4. 默认用户 + 计划
function seedUser(db: DatabaseSync): void {
  const exists = db.prepare('SELECT id FROM users WHERE id = 1').get();
  if (exists) return;
  const demo = {
    nickname: 'YS',
    gender: 'female' as const,
    birthday: '1996-05-20',
    height_cm: 165,
    weight_kg: 58,
    activity_level: 'moderate' as const,
    goal_type: 'lose' as const,
    target_weight_kg: 54,
    speed_kg_week: 0.5
  };
  const t = computeTargets({
    gender: demo.gender,
    age: ageFromBirthday(demo.birthday),
    heightCm: demo.height_cm,
    weightKg: demo.weight_kg,
    activityLevel: demo.activity_level,
    goalType: demo.goal_type,
    speedKgWeek: demo.speed_kg_week
  });
  db.prepare(`
    INSERT INTO users (id, nickname, gender, birthday, height_cm, weight_kg, activity_level,
      goal_type, target_weight_kg, speed_kg_week, calorie_goal, protein_goal_g, fat_goal_g, carb_goal_g)
    VALUES (1,?,?,?,?,?,?,?,?,?,?,?,?,?)
  `).run(
    demo.nickname, demo.gender, demo.birthday, demo.height_cm, demo.weight_kg, demo.activity_level,
    demo.goal_type, demo.target_weight_kg, demo.speed_kg_week, t.calorieGoal, t.proteinG, t.fatG, t.carbG
  );
  console.log(`[seed] user #1 created · ${t.calorieGoal} kcal · P${t.proteinG}/F${t.fatG}/C${t.carbG}`);
}

function seedPlan(db: DatabaseSync): void {
  const existing = db.prepare('SELECT id FROM workout_plans LIMIT 1').get();
  if (existing) return;
  const rows = db
    .prepare("SELECT id, name_zh, name_en, difficulty, training_type, body_parts, equipment FROM exercises WHERE training_type IS NOT NULL")
    .all() as Array<Record<string, unknown>>;
  const exercises: ExerciseRow[] = rows.map((r) => ({
    id: Number(r.id),
    name_zh: String(r.name_zh),
    name_en: r.name_en ? String(r.name_en) : null,
    difficulty: r.difficulty ? String(r.difficulty) : null,
    training_type: r.training_type ? String(r.training_type) : null,
    body_parts: r.body_parts ? String(r.body_parts) : null,
    equipment: r.equipment ? String(r.equipment) : null
  }));
  const plan = generateWorkoutPlan({ goal: 'lose', daysPerWeek: 3, level: 'beginner', exercises });
  db.prepare(
    'INSERT INTO workout_plans (name, status, cycle_type, days_json, goal) VALUES (?,?,?,?,?)'
  ).run(plan.name, 'active', plan.cycleType, JSON.stringify(plan.days), plan.goal);
  const trainDays = plan.days.filter((d) => d.kind === 'train').length;
  console.log(`[seed] workout plan created · ${plan.name} · ${trainDays} 训练日`);
}

// ---------------------------------------------------------------- 5. demo 数据
function pad(n: number): string {
  return String(n).padStart(2, '0');
}

function isoDate(offsetDays: number): string {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function seedDemo(db: DatabaseSync): void {
  const already = db.prepare('SELECT count(*) AS c FROM food_entries').get() as { c: number };
  if (already.c > 0) {
    console.log('[seed] demo 数据已存在，跳过');
    return;
  }
  const findFood = db.prepare(
    "SELECT id, name_zh, kcal, protein_g, fat_g, carb_g FROM foods WHERE name_zh LIKE ? AND kcal IS NOT NULL ORDER BY id LIMIT 1"
  );
  const plan = [
    { day: 0, meal: 'breakfast', name: '燕麦片', grams: 60 },
    { day: 0, meal: 'breakfast', name: '鸡蛋', grams: 50 },
    { day: 0, meal: 'lunch', name: '鸡胸肉', grams: 150 },
    { day: 0, meal: 'lunch', name: '米饭', grams: 180 },
    { day: 0, meal: 'dinner', name: '西兰花', grams: 200 },
    { day: -1, meal: 'breakfast', name: '鸡蛋', grams: 100 },
    { day: -1, meal: 'lunch', name: '米饭', grams: 200 },
    { day: -1, meal: 'snack', name: '苹果', grams: 200 },
    { day: -1, meal: 'dinner', name: '香蕉', grams: 120 },
    { day: -2, meal: 'lunch', name: '鸡胸肉', grams: 120 },
    { day: -2, meal: 'lunch', name: '生菜', grams: 150 },
    { day: -2, meal: 'dinner', name: '米饭', grams: 150 },
    { day: -3, meal: 'breakfast', name: '燕麦片', grams: 50 },
    { day: -3, meal: 'lunch', name: '米饭', grams: 160 },
    { day: -3, meal: 'dinner', name: '鸡胸肉', grams: 100 },
    { day: -5, meal: 'lunch', name: '米饭', grams: 150 },
    { day: -5, meal: 'dinner', name: '西兰花', grams: 180 },
    { day: -6, meal: 'lunch', name: '鸡蛋', grams: 100 },
    { day: -6, meal: 'dinner', name: '香蕉', grams: 100 }
  ];
  const insert = db.prepare(`
    INSERT INTO food_entries (date, meal, food_id, name, quantity_g, kcal, protein_g, fat_g, carb_g, source)
    VALUES (?,?,?,?,?,?,?,?,?,?)
  `);
  let added = 0;
  for (const item of plan) {
    const food = findFood.get(`%${item.name}%`) as
      | { id: number; name_zh: string; kcal: number; protein_g: number | null; fat_g: number | null; carb_g: number | null }
      | undefined;
    if (!food) continue;
    const factor = item.grams / 100;
    insert.run(
      isoDate(item.day), item.meal, food.id, food.name_zh, item.grams,
      round(food.kcal * factor, 1),
      round((food.protein_g ?? 0) * factor, 1),
      round((food.fat_g ?? 0) * factor, 1),
      round((food.carb_g ?? 0) * factor, 1),
      'search'
    );
    added += 1;
  }

  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(isoDate(0), 58);
  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(isoDate(-1), 58.2);
  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(isoDate(-3), 58.6);
  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(isoDate(-5), 58.9);
  db.prepare('INSERT INTO weight_entries (date, weight_kg) VALUES (?,?)').run(isoDate(-6), 59.1);
  db.prepare('INSERT INTO water_entries (date, ml) VALUES (?,?)').run(isoDate(0), 800);
  db.prepare('INSERT INTO water_entries (date, ml) VALUES (?,?)').run(isoDate(0), 400);
  db.prepare('INSERT INTO water_entries (date, ml) VALUES (?,?)').run(isoDate(-1), 1200);

  const planRow = db.prepare('SELECT id, days_json FROM workout_plans LIMIT 1').get() as
    | { id: number; days_json: string }
    | undefined;
  if (planRow) {
    const days = JSON.parse(planRow.days_json) as Array<{ dayIndex: number; kind: string; title: string; exercises: Array<{ exerciseId: number; name: string; sets: number; reps: string }> }>;
    const firstTrain = days.find((d) => d.kind === 'train');
    if (firstTrain) {
      const sets = firstTrain.exercises.slice(0, 3).flatMap((ex) =>
        Array.from({ length: Math.min(3, ex.sets) }, (_, i) => ({
          exerciseId: ex.exerciseId,
          exerciseName: ex.name,
          setIndex: i + 1,
          weightKg: 12.5,
          reps: 12,
          done: true
        }))
      );
      db.prepare(`
        INSERT INTO workout_sessions (date, plan_id, day_index, title, started_at, ended_at, intensity, volume_kg, sets_json)
        VALUES (?,?,?,?,?,?,?,?,?)
      `).run(
        isoDate(0), planRow.id, firstTrain.dayIndex, firstTrain.title,
        `${isoDate(0)} 19:10`, `${isoDate(0)} 19:46`, 3,
        sets.length * 12.5 * 12, JSON.stringify(sets)
      );
    }
  }
  console.log(`[seed] demo: ${added} 条饮食记录 / 体重 / 饮水 / 1 次训练`);
}

// ---------------------------------------------------------------- main
function main(): void {
  const demo = process.argv.includes('--demo');
  const db = getDb();
  applySchema(db);
  const t0 = Date.now();

  db.exec('BEGIN');
  try {
    seedSources(db);
    const bank = importFoodBank(db);
    const fct = importCnFct(db);
    const ex = importExercises(db);
    seedUser(db);
    seedPlan(db);
    if (demo) seedDemo(db);
    db.exec('COMMIT');
    console.log(
      `[seed] done in ${Date.now() - t0}ms · foods: local_bank=${bank} cn_fct=${fct} · exercises=${ex.exercises} · taxonomy=${ex.taxonomy}`
    );
    const total = db.prepare('SELECT count(*) AS c FROM foods').get() as { c: number };
    const aliases = db.prepare('SELECT count(*) AS c FROM food_aliases').get() as { c: number };
    console.log(`[seed] foods total=${total.c} aliases=${aliases.c} data=${DATA_DIR}`);
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

main();
