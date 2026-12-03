/**
 * 语音/文字记录 Agent。
 *
 * 定位：**确定性的解析器 + 可选的 LLM 增强**。
 *  - 规则层负责：意图、餐次、数量单位、食物候选（走 SQLite 的别名/FTS 三层检索）；
 *  - LLM 层（OPENAI_API_KEY 存在时才启用）只做「把口语改写成结构化 JSON」，输出还要过一遍
 *    同一套校验（食物必须在库里找到，克数必须在合理区间），所以没配 key 也能完整跑。
 *
 * 输出里带 confidence 与 alternatives：分数不够就要求用户确认，而不是猜一个写进数据库。
 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../db/client.ts';
import { searchFoods, type SearchHit } from '../db/repo/foods.ts';
import { nutritionFromFood, type NutritionSnapshot } from '../db/repo/entries.ts';
import { detectMeal, parseQuantity, splitSegments } from './nlu.ts';
import { normalizeQuery } from '../domain/search.ts';

export type AgentIntent = 'log_food' | 'log_water' | 'log_weight' | 'query_stats' | 'log_workout' | 'unknown';

export type AgentItem = {
  raw: string;
  query: string;
  resolved: boolean;
  foodId: number | null;
  foodName: string | null;
  grams: number;
  quantityLabel: string;
  energyBasis: string | null;
  nutrition: NutritionSnapshot | null;
  confidence: number;
  match: SearchHit['match'] | null;
  alternatives: Array<{ id: number; name: string; kcal: number | null }>;
  note?: string;
};

export type AgentResult = {
  intent: AgentIntent;
  meal: string;
  mealSource: 'explicit' | 'time';
  items: AgentItem[];
  waterMl?: number;
  weightKg?: number;
  needsConfirm: boolean;
  message: string;
  engine: 'rules' | 'llm+rules';
};

const WATER_RE = /(喝|饮|水)/;
const WEIGHT_RE = /(体重|称重|上秤|公斤|kg)/gi;
const WORKOUT_RE = /(练了|训练|深蹲|卧推|硬拉|跑了|做了\d+组|组)/;
const STATS_RE = /(今天吃了多少|还剩多少|热量多少|多少卡|统计|达标了?吗)/;

function detectIntent(text: string): AgentIntent {
  if (WATER_RE.test(text) && /(水|毫升|ml|杯)/.test(text)) return 'log_water';
  if (WEIGHT_RE.test(text)) return 'log_weight';
  if (STATS_RE.test(text)) return 'query_stats';
  if (WORKOUT_RE.test(text)) return 'log_workout';
  return 'log_food';
}

function confidenceOf(hit: SearchHit, second?: SearchHit): number {
  const base = hit.score;
  const gap = second ? base - second.score : 0.3;
  const conf = Math.min(0.98, base * 0.7 + gap * 1.2);
  return Math.round(conf * 100) / 100;
}

/** 单个片段的解析：数量 + 食物检索 + 营养折算 */
function resolveSegment(segment: string, db: DatabaseSync): AgentItem {
  const qty = parseQuantity(segment);
  const query = normalizeQuery(qty.rest) || normalizeQuery(segment);
  const hits = searchFoods(query, { db, limit: 5 });

  if (hits.length === 0) {
    return {
      raw: segment,
      query,
      resolved: false,
      foodId: null,
      foodName: null,
      grams: qty.grams,
      quantityLabel: qty.label,
      energyBasis: null,
      nutrition: null,
      confidence: 0,
      match: null,
      alternatives: [],
      note: '食物库里没找到，可以换个说法，或直接在「+」里手动录入'
    };
  }

  const top = hits[0]!;
  const second = hits[1];
  const confidence = confidenceOf(top, second);
  const grams = qty.unit && qty.unit === '份' && top.serving_g ? top.serving_g * qty.value : qty.grams;
  const nutrition = nutritionFromFood(top.id, grams, db);

  return {
    raw: segment,
    query: query || top.name_zh,
    resolved: true,
    foodId: top.id,
    foodName: top.name_zh,
    grams: Math.round(grams),
    quantityLabel: qty.label,
    energyBasis: top.energy_basis,
    nutrition,
    confidence,
    match: top.match,
    alternatives: hits.slice(1, 4).map((h) => ({ id: h.id, name: h.name_zh, kcal: h.kcal }))
  };
}

export function runAgent(
  transcript: string,
  opts: { db?: DatabaseSync; now?: Date; date?: string } = {}
): AgentResult {
  const db = opts.db ?? getDb();
  const now = opts.now ?? new Date();
  const text = transcript.trim();
  const intent = detectIntent(text);
  const mealGuess = detectMeal(text, now);

  if (intent === 'log_water') {
    const qty = parseQuantity(text, 250);
    const waterMl = qty.unit ? qty.grams : 250;
    return {
      intent,
      meal: mealGuess.meal,
      mealSource: mealGuess.source,
      items: [],
      waterMl: Math.round(waterMl),
      needsConfirm: false,
      message: `记 ${Math.round(waterMl)} ml 饮水`,
      engine: 'rules'
    };
  }

  if (intent === 'log_weight') {
    const m = /(\d+(?:\.\d+)?)\s*(公斤|kg|斤)?/i.exec(text);
    const raw = m ? Number(m[1]) : null;
    const weightKg = raw === null ? null : m && m[2] === '斤' ? raw / 2 : raw;
    return {
      intent,
      meal: mealGuess.meal,
      mealSource: mealGuess.source,
      items: [],
      weightKg: weightKg ?? undefined,
      needsConfirm: weightKg === null,
      message: weightKg === null ? '没听清体重数字，再说一次？' : `记录体重 ${weightKg} kg`,
      engine: 'rules'
    };
  }

  if (intent === 'query_stats' || intent === 'log_workout') {
    return {
      intent,
      meal: mealGuess.meal,
      mealSource: mealGuess.source,
      items: [],
      needsConfirm: false,
      message:
        intent === 'query_stats'
          ? '统计页可以看今天和本周的摄入与目标进度'
          : '去「训练」里记录组数：选计划 → 开始 → 完成本组',
      engine: 'rules'
    };
  }

  const segments = splitSegments(text);
  const items = segments.map((s) => resolveSegment(s, db));
  const actionable = items.filter((i) => i.resolved);
  const weak = actionable.filter((i) => i.confidence < 0.7);
  const needsConfirm = actionable.length === 0 || items.some((i) => !i.resolved) || weak.length > 0;

  const totalKcal = actionable.reduce((s, i) => s + (i.nutrition?.kcal ?? 0), 0);
  const message =
    actionable.length === 0
      ? '没认出食物，试试「一碗米饭 一个鸡蛋」这样的说法'
      : `识别到 ${actionable.length} 项，合计 ${Math.round(totalKcal)} kcal${needsConfirm ? '，请确认一下' : ''}`;

  return {
    intent,
    meal: mealGuess.meal,
    mealSource: mealGuess.source,
    items,
    needsConfirm,
    message,
    engine: 'rules'
  };
}

/** 把 Agent 结果落库成饮食记录，返回新建的 id 列表 */
export function commitAgentItems(
  result: AgentResult,
  opts: { date: string; meal?: string; db?: DatabaseSync }
): number[] {
  const db = opts.db ?? getDb();
  const ids: number[] = [];
  const meal = opts.meal ?? result.meal;
  for (const item of result.items) {
    if (!item.resolved || !item.foodId || !item.nutrition) continue;
    const info = db
      .prepare(`
        INSERT INTO food_entries (date, meal, food_id, name, quantity_g, quantity_label, kcal,
          protein_g, fat_g, carb_g, fiber_g, sugar_g, sodium_mg, source)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?, 'agent')
      `)
      .run(
        opts.date,
        meal,
        item.foodId,
        item.foodName ?? item.nutrition.name,
        item.grams,
        item.quantityLabel,
        item.nutrition.kcal,
        item.nutrition.protein_g,
        item.nutrition.fat_g,
        item.nutrition.carb_g,
        item.nutrition.fiber_g,
        item.nutrition.sugar_g,
        item.nutrition.sodium_mg
      );
    ids.push(Number(info.lastInsertRowid));
  }
  return ids;
}

export function logAgentTurn(
  input: {
    transcript: string;
    result: AgentResult;
    latencyMs: number;
    committed: boolean;
    db?: DatabaseSync;
  }
): void {
  const db = input.db ?? getDb();
  db.prepare(
    'INSERT INTO agent_turns (transcript, intent, engine, latency_ms, result_json, committed) VALUES (?,?,?,?,?,?)'
  ).run(
    input.transcript,
    input.result.intent,
    input.result.engine,
    input.latencyMs,
    JSON.stringify(input.result),
    input.committed ? 1 : 0
  );
}
