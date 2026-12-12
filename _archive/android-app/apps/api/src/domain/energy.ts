/**
 * 能量与营养素的换算规则。
 *
 * 中国 GB 28050《预包装食品营养标签通则》用的能量系数（kJ/g）：
 *   蛋白质 17、脂肪 37、碳水化合物 17、膳食纤维 8
 * 折算成千卡：1 kcal = 4.184 kJ。
 *
 * 这里所有函数都是纯函数，便于单测（见 test/energy.test.ts）。
 */

export const KJ_PER_KCAL = 4.184;

/** GB 28050 能量系数（kJ/g） */
export const GB_ENERGY_FACTOR = {
  protein: 17,
  fat: 37,
  carb: 17,
  fiber: 8,
  /** 糖醇类（赤藓糖醇除外），一般标签不标，留作扩展 */
  polyol: 10
} as const;

export type MacroSet = {
  protein_g?: number | null;
  fat_g?: number | null;
  carb_g?: number | null;
  fiber_g?: number | null;
  sugar_g?: number | null;
};

export function kcalFromKj(kj: number): number {
  return kj / KJ_PER_KCAL;
}

export function kjFromKcal(kcal: number): number {
  return kcal * KJ_PER_KCAL;
}

export function round(value: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(value * f) / f;
}

/** 按 GB 系数从三大营养素反推能量（用于校验标签标注值是否自洽） */
export function energyFromMacros(m: MacroSet): { kj: number; kcal: number } {
  const protein = m.protein_g ?? 0;
  const fat = m.fat_g ?? 0;
  const carb = m.carb_g ?? 0;
  const fiber = m.fiber_g ?? 0;
  const kj =
    protein * GB_ENERGY_FACTOR.protein +
    fat * GB_ENERGY_FACTOR.fat +
    carb * GB_ENERGY_FACTOR.carb +
    fiber * GB_ENERGY_FACTOR.fiber;
  return { kj: round(kj, 1), kcal: round(kcalFromKj(kj), 1) };
}

/** 相对偏差（以 reference 为分母），用于「标注值 vs 反推值」比较 */
export function relativeDeviation(value: number, reference: number): number {
  if (!reference) return 0;
  return Math.abs(value - reference) / reference;
}

export type EnergyBasis = 'label_kcal' | 'label_kj' | 'atwater' | 'dataset';

export type ResolvedEnergy = {
  kcal: number;
  kj: number;
  basis: EnergyBasis;
  /** 标签标注值与营养反推值偏差超过 20% 时给出提示（标签错标 / OCR 读错都是常见原因） */
  warnings: string[];
};

/**
 * 决定「用哪一个能量值」，并把依据记下来。
 * 优先级：标签明写 kcal > 标签明写 kJ > 三大营养素反推 > 数据集给的值。
 */
export function resolveEnergy(input: MacroSet & {
  kcal?: number | null;
  kj?: number | null;
  datasetKcal?: number | null;
  datasetKj?: number | null;
}): ResolvedEnergy {
  const warnings: string[] = [];
  const fromMacros = energyFromMacros(input);

  let kcal: number | null = null;
  let basis: EnergyBasis = 'atwater';

  if (typeof input.kcal === 'number' && input.kcal > 0) {
    kcal = input.kcal;
    basis = 'label_kcal';
  } else if (typeof input.kj === 'number' && input.kj > 0) {
    kcal = kcalFromKj(input.kj);
    basis = 'label_kj';
  } else if (fromMacros.kcal > 0) {
    kcal = fromMacros.kcal;
    basis = 'atwater';
  } else if (typeof input.datasetKcal === 'number' && input.datasetKcal > 0) {
    kcal = input.datasetKcal;
    basis = 'dataset';
  } else if (typeof input.datasetKj === 'number' && input.datasetKj > 0) {
    kcal = kcalFromKj(input.datasetKj);
    basis = 'dataset';
  }

  if (kcal === null) {
    return { kcal: 0, kj: 0, basis: 'atwater', warnings: ['无法确定能量值：既没有标签能量，也没有可反推的营养素'] };
  }

  const dev = relativeDeviation(kcal, fromMacros.kcal);
  if (basis !== 'atwater' && fromMacros.kcal > 0 && dev > 0.2) {
    warnings.push(
      `能量与营养素不自洽：标注 ${round(kcal)} kcal，按 17/37/17/8 反推 ${round(fromMacros.kcal)} kcal（偏差 ${Math.round(dev * 100)}%）`
    );
  }

  return { kcal: round(kcal, 1), kj: round(kjFromKcal(kcal), 1), basis, warnings };
}
