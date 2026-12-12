/**
 * 营养成分表解析（GB 28050「1+4」结构）。
 *
 * 现实里的标签长这样（OCR 出来的文本经常带空格、错字、全角符号）：
 *
 *   营养成分表
 *   项目           每100克    NRV%
 *   能量           1200kJ     14%
 *   蛋白质         6.0g       10%
 *   脂肪           3.2g        5%
 *   — 饱和脂肪     1.1g        6%
 *   碳水化合物     20.0g       7%
 *   — 糖           5.0g
 *   膳食纤维       2.1g        8%
 *   钠             400mg      20%
 *
 * 这个模块只吃「文本」，不负责 OCR —— OCR 是可替换的一层（前端 Tesseract.js / 服务端 PaddleOCR
 * 都能接），文本进来之后的解析与校验必须确定、可测。
 */

import { energyFromMacros, kcalFromKj, relativeDeviation, resolveEnergy, round, type EnergyBasis } from './energy.ts';

export type LabelBasis = 'per_100g' | 'per_100ml' | 'per_serving';

export type LabelFields = {
  kj?: number;
  kcal?: number;
  protein_g?: number;
  fat_g?: number;
  sat_fat_g?: number;
  trans_fat_g?: number;
  carb_g?: number;
  sugar_g?: number;
  fiber_g?: number;
  sodium_mg?: number;
  salt_g?: number;
  cholesterol_mg?: number;
};

export type LabelParseResult = {
  basis: LabelBasis;
  /** per_serving 时是这一份的克数/毫升数 */
  basisAmount: number | null;
  /** 归一化到「每 100g/100ml」之后的数值 */
  per100: LabelFields;
  /** 标签原文里读到的（按标签自己的基准，未折算） */
  raw: LabelFields;
  nrv: Record<string, number>;
  energyBasis: EnergyBasis;
  confidence: number;
  warnings: string[];
  matched: Record<string, string>;
};

/** GB 28050 的 NRV 参考值（能量按 kJ 计） */
const NRV_REFERENCE = {
  energy_kj: 8400,
  protein_g: 60,
  fat_g: 60,
  sat_fat_g: 20,
  cholesterol_mg: 300,
  carb_g: 300,
  fiber_g: 25,
  sodium_mg: 2000
} as const;

type NutrientKey = keyof typeof NUTRIENT_PATTERNS;

/**
 * 关键词按「越具体越先匹配」排序：饱和脂肪/反式脂肪必须排在「脂肪」之前，
 * 否则一行「饱和脂肪 1.1g」会被读成总脂肪。
 */
const NUTRIENT_PATTERNS: Record<string, RegExp> = {
  trans_fat: /反式脂肪酸|反式脂肪|trans\s*fat/i,
  sat_fat: /饱和脂肪酸|饱和脂肪|saturat/i,
  cholesterol: /胆固醇|cholesterol/i,
  fiber: /膳食纤维|可溶性膳食纤维|纤维/i,
  sugar: /糖(?!醇)|含糖量|sugar/i,
  sodium: /钠|sodium/i,
  salt: /食盐|盐分|^盐$|盐\s/i,
  energy: /能量|热量|卡路里|energy|calorie/i,
  protein: /蛋白质|蛋白|protein/i,
  fat: /脂肪|油脂|fat/i,
  carb: /碳水化合物|碳水|carbs?|carbohydrate/i
};

const ORDER: NutrientKey[] = [
  'trans_fat',
  'sat_fat',
  'cholesterol',
  'fiber',
  'sugar',
  'sodium',
  'salt',
  'energy',
  'protein',
  'fat',
  'carb'
];

const UNIT_TO_G: Record<string, number> = { g: 1, 克: 1, mg: 0.001, 毫克: 0.001 };
const ENERGY_UNIT: Record<string, 'kj' | 'kcal'> = {
  kj: 'kj',
  '千焦': 'kj',
  kcal: 'kcal',
  '千卡': 'kcal',
  '大卡': 'kcal',
  '卡': 'kcal',
  '卡路里': 'kcal'
};

function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/\u3000/g, ' ')
    .replace(/[，、]/g, ',')
    .replace(/：/g, ':')
    .replace(/[ \t]+/g, ' ')
    .replace(/\r/g, '');
}

type Measurement = { value: number; unit: string };

/** 抽一行里的「第一个数值+单位」，百分号数字（NRV%）单独抽出来 */
function extractMeasurements(line: string): { values: Measurement[]; percents: number[] } {
  const percents: number[] = [];
  const withoutPercents = line.replace(/(\d+(?:\.\d+)?)\s*%/g, (_m, p: string) => {
    percents.push(Number(p));
    return ' ';
  });

  const values: Measurement[] = [];
  const re = /(\d+(?:\.\d+)?)\s*(kj|kcal|千焦|千卡|大卡|卡路里|毫克|mg|毫升|ml|克|g|卡)/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(withoutPercents)) !== null) {
    const unit = (m[2] ?? '').toLowerCase();
    values.push({ value: Number(m[1] ?? 0), unit });
  }
  return { values, percents };
}

function detectBasis(text: string): { basis: LabelBasis; amount: number | null; warning?: string } {
  const per100 = /每\s*100\s*(克|g|毫升|ml|mL)/i.exec(text);
  if (per100) {
    const isVolume = /毫升|ml/i.test(per100[1] ?? '');
    return { basis: isVolume ? 'per_100ml' : 'per_100g', amount: 100 };
  }

  const perServing =
    /每\s*份\s*(?:[（(]?\s*(\d+(?:\.\d+)?)\s*(克|g|毫升|ml)\s*[）)]?)?/i.exec(text) ??
    /每\s*(\d+(?:\.\d+)?)\s*(克|g|毫升|ml)/i.exec(text);
  if (perServing && perServing[1]) {
    return { basis: 'per_serving', amount: Number(perServing[1]) };
  }
  if (/每\s*份/i.test(text)) {
    return {
      basis: 'per_serving',
      amount: null,
      warning: '标签按「每份」标注但没写每份多少克，已按每 100g 处理，请手动核对'
    };
  }
  return {
    basis: 'per_100g',
    amount: 100,
    warning: '没找到「每 100 克 / 每份」的基准说明，默认按每 100g 解析'
  };
}

function assign(fields: LabelFields, key: NutrientKey, value: number, unit: string): void {
  if (key === 'energy') {
    const kind = ENERGY_UNIT[unit.toLowerCase()];
    if (kind === 'kj') fields.kj = value;
    else if (kind === 'kcal') fields.kcal = value;
    return;
  }
  if (key === 'sodium') {
    if (unit === 'g' || unit === '克') fields.sodium_mg = value * 1000;
    else fields.sodium_mg = value;
    return;
  }
  const factor = UNIT_TO_G[unit.toLowerCase()];
  if (factor === undefined) return;
  const grams = round(value * factor, 3);
  switch (key) {
    case 'protein':
      fields.protein_g = grams;
      break;
    case 'fat':
      fields.fat_g = grams;
      break;
    case 'sat_fat':
      fields.sat_fat_g = grams;
      break;
    case 'trans_fat':
      fields.trans_fat_g = grams;
      break;
    case 'carb':
      fields.carb_g = grams;
      break;
    case 'sugar':
      fields.sugar_g = grams;
      break;
    case 'fiber':
      fields.fiber_g = grams;
      break;
    case 'salt':
      fields.salt_g = grams;
      break;
    case 'cholesterol':
      fields.cholesterol_mg = unit === 'mg' || unit === '毫克' ? value : value * 1000;
      break;
    default:
      break;
  }
}

function scaleFields(fields: LabelFields, factor: number): LabelFields {
  const out: LabelFields = {};
  for (const [k, v] of Object.entries(fields)) {
    if (typeof v === 'number') out[k as keyof LabelFields] = round(v * factor, 3);
  }
  return out;
}

/**
 * 主入口。传进来你从标签上看到的文本（OCR 结果 / 手动抄录），拿回结构化结果 + 警告。
 */
export function parseNutritionLabel(text: string): LabelParseResult {
  const warnings: string[] = [];
  const normalized = normalize(text);
  const lines = normalized
    .split(/\n|;|。/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const raw: LabelFields = {};
  const matched: Record<string, string> = {};
  const nrv: Record<string, number> = {};
  const consumed = new Set<number>();

  for (const [index, line] of lines.entries()) {
    if (consumed.has(index)) continue;
    // 「营养成分表」「项目 每100克 NRV%」这种表头跳过
    if (/营养成分表|项目|每\s*100|NRV/i.test(line) && !/\d+(?:\.\d+)?\s*(kj|kcal|g|mg|千焦|千卡)/i.test(line)) {
      continue;
    }
    if (/^[\u4e00-\u9fa5a-zA-Z\s—\-·*()（）]+$/.test(line)) continue;

    for (const key of ORDER) {
      const pat = NUTRIENT_PATTERNS[key]!;
      if (!pat.test(line)) continue;

      const { values, percents } = extractMeasurements(line);
      if (values.length === 0) continue;

      // 同一行里既有「脂肪」又有子项时，specific 关键词已经先命中，不会被重复消费
      const first = values[0]!;
      assign(raw, key, first.value, first.unit);
      matched[key] = line;
      if (percents.length > 0 && nrv[key] === undefined) nrv[key] = percents[0]!;
      break;
    }
  }

  const basisInfo = detectBasis(normalized);
  if (basisInfo.warning) warnings.push(basisInfo.warning);

  let factor = 1;
  if (basisInfo.basis === 'per_serving' && basisInfo.amount && basisInfo.amount > 0) {
    factor = 100 / basisInfo.amount;
  }
  const per100 = scaleFields(raw, factor);

  // 钠 ↔ 盐 互补
  if (per100.sodium_mg !== undefined && per100.salt_g === undefined) {
    per100.salt_g = round((per100.sodium_mg * 2.54) / 1000, 3);
  }
  if (per100.salt_g !== undefined && per100.sodium_mg === undefined) {
    per100.sodium_mg = round((per100.salt_g * 1000) / 2.54, 1);
  }

  // 能量：标签写了就用标签的，同时和营养素反推做交叉校验
  const energy = resolveEnergy({
    kcal: per100.kcal,
    kj: per100.kj,
    protein_g: per100.protein_g,
    fat_g: per100.fat_g,
    carb_g: per100.carb_g,
    fiber_g: per100.fiber_g
  });
  if (energy.kcal > 0) {
    per100.kcal = energy.kcal;
    per100.kj = energy.kj;
  }
  warnings.push(...energy.warnings);

  // 逻辑一致性
  if (per100.sugar_g !== undefined && per100.carb_g !== undefined && per100.sugar_g > per100.carb_g + 0.05) {
    warnings.push(`糖（${per100.sugar_g}g）大于碳水化合物（${per100.carb_g}g），标签可能错标或读错行`);
  }
  if (per100.sat_fat_g !== undefined && per100.fat_g !== undefined && per100.sat_fat_g > per100.fat_g + 0.05) {
    warnings.push(`饱和脂肪（${per100.sat_fat_g}g）大于总脂肪（${per100.fat_g}g）`);
  }
  if (per100.trans_fat_g !== undefined && per100.fat_g !== undefined && per100.trans_fat_g > per100.fat_g + 0.05) {
    warnings.push(`反式脂肪（${per100.trans_fat_g}g）大于总脂肪（${per100.fat_g}g）`);
  }

  // NRV% 校验
  const nrvChecks: Array<[string, number | undefined, number]> = [
    ['energy', per100.kj, NRV_REFERENCE.energy_kj],
    ['protein', per100.protein_g, NRV_REFERENCE.protein_g],
    ['fat', per100.fat_g, NRV_REFERENCE.fat_g],
    ['sat_fat', per100.sat_fat_g, NRV_REFERENCE.sat_fat_g],
    ['carb', per100.carb_g, NRV_REFERENCE.carb_g],
    ['fiber', per100.fiber_g, NRV_REFERENCE.fiber_g],
    ['sodium', per100.sodium_mg, NRV_REFERENCE.sodium_mg],
    ['cholesterol', per100.cholesterol_mg, NRV_REFERENCE.cholesterol_mg]
  ];
  for (const [key, value, ref] of nrvChecks) {
    const given = nrv[key];
    if (given === undefined || value === undefined) continue;
    const expected = (value / ref) * 100;
    if (Math.abs(given - expected) > 5) {
      warnings.push(`NRV% 对不上：${key} 标 ${given}%，按 GB 28050 参考值应为 ${Math.round(expected)}%`);
    }
  }

  const core = [per100.kcal, per100.protein_g, per100.fat_g, per100.carb_g, per100.sodium_mg];
  const found = core.filter((v) => v !== undefined && v !== null).length;
  const confidence = round(
    Math.max(0.2, Math.min(1, (found / core.length) * 0.85 + (warnings.length === 0 ? 0.15 : 0.05))),
    2
  );

  if (found < 3) warnings.push('核心项（能量/蛋白质/脂肪/碳水/钠）识别不足 3 项，建议手工补录');

  return {
    basis: basisInfo.basis,
    basisAmount: basisInfo.amount,
    per100,
    raw,
    nrv,
    energyBasis: energy.basis,
    confidence,
    warnings,
    matched
  };
}

/** 给「按份吃」的场景算一条记录的数值 */
export function scaleForServing(per100: LabelFields, grams: number): LabelFields {
  return scaleFields(per100, grams / 100);
}

export { kcalFromKj, energyFromMacros, relativeDeviation, NRV_REFERENCE };
