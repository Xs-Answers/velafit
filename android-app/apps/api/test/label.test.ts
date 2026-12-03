import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseNutritionLabel } from '../src/domain/label.ts';

const CONSISTENT_LABEL = `营养成分表
项目 每100克 NRV%
能量 577kJ 7%
蛋白质 6.0g 10%
脂肪 3.2g 5%
—饱和脂肪 1.1g 6%
碳水化合物 20.0g 7%
—糖 5.0g
膳食纤维 2.1g 8%
钠 400mg 20%`;

describe('parseNutritionLabel · 每 100g 一致标签', () => {
  const r = parseNutritionLabel(CONSISTENT_LABEL);

  it('基准识别为 per_100g', () => {
    assert.equal(r.basis, 'per_100g');
  });

  it('kJ 换算成 kcal（÷4.184）', () => {
    assert.ok(r.per100.kcal !== undefined);
    assert.ok(Math.abs((r.per100.kcal ?? 0) - 137.9) < 2, `kcal=${r.per100.kcal}`);
  });

  it('七大项都读到', () => {
    assert.equal(r.per100.protein_g, 6);
    assert.equal(r.per100.fat_g, 3.2);
    assert.equal(r.per100.sat_fat_g, 1.1);
    assert.equal(r.per100.carb_g, 20);
    assert.equal(r.per100.sugar_g, 5);
    assert.equal(r.per100.fiber_g, 2.1);
    assert.equal(r.per100.sodium_mg, 400);
  });

  it('钠自动补出盐（×2.54）', () => {
    assert.ok(Math.abs((r.per100.salt_g ?? 0) - 1.016) < 0.01);
  });

  it('能量与营养素自洽，无能量警告', () => {
    const energyWarn = r.warnings.filter((w) => w.includes('不自洽'));
    assert.deepEqual(energyWarn, []);
  });

  it('能量来源记为 label_kj', () => {
    assert.equal(r.energyBasis, 'label_kj');
  });

  it('置信度 ≥ 0.9（核心项齐全且无警告）', () => {
    assert.ok(r.confidence >= 0.9, `confidence=${r.confidence}`);
  });
});

describe('parseNutritionLabel · 错标与异常', () => {
  it('能量与营养素差距 >20% 时给出提示', () => {
    const r = parseNutritionLabel(CONSISTENT_LABEL.replace('577kJ', '1200kJ'));
    assert.ok(r.warnings.some((w) => w.includes('不自洽')), JSON.stringify(r.warnings));
  });

  it('糖大于碳水时报警', () => {
    const r = parseNutritionLabel(CONSISTENT_LABEL.replace('碳水化合物 20.0g', '碳水化合物 2.0g'));
    assert.ok(r.warnings.some((w) => w.includes('糖')));
  });

  it('饱和脂肪大于总脂肪时报警', () => {
    const r = parseNutritionLabel(CONSISTENT_LABEL.replace('脂肪 3.2g', '脂肪 1.0g'));
    assert.ok(r.warnings.some((w) => w.includes('饱和脂肪')));
  });

  it('NRV% 与 GB 参考值差太多时报警', () => {
    const r = parseNutritionLabel(CONSISTENT_LABEL.replace('蛋白质 6.0g 10%', '蛋白质 6.0g 30%'));
    assert.ok(r.warnings.some((w) => w.includes('NRV')));
  });
});

describe('parseNutritionLabel · 按份标注', () => {
  const PER_SERVING = `营养成分表
每份（30克）
能量 174kJ
蛋白质 1.8g
脂肪 0.9g
碳水化合物 6.0g
钠 120mg`;

  it('基准识别为 per_serving 且记录每份克数', () => {
    const r = parseNutritionLabel(PER_SERVING);
    assert.equal(r.basis, 'per_serving');
    assert.equal(r.basisAmount, 30);
  });

  it('折算到每 100g 后数值 ×100/30', () => {
    const r = parseNutritionLabel(PER_SERVING);
    assert.ok(Math.abs((r.per100.protein_g ?? 0) - 6) < 0.05, `protein=${r.per100.protein_g}`);
    assert.ok(Math.abs((r.per100.sodium_mg ?? 0) - 400) < 1, `sodium=${r.per100.sodium_mg}`);
  });
});

describe('parseNutritionLabel · 缺基准 / 缺字段', () => {
  it('没有「每100克」也没有「每份」时给出假设提醒', () => {
    const r = parseNutritionLabel('能量 500kJ\n蛋白质 5g\n脂肪 2g\n碳水化合物 10g');
    assert.ok(r.warnings.some((w) => w.includes('默认按每 100g')));
  });

  it('核心项过少时降置信度并提示补录', () => {
    const r = parseNutritionLabel('能量 500kJ');
    assert.ok(r.confidence < 0.6, `confidence=${r.confidence}`);
    assert.ok(r.warnings.some((w) => w.includes('核心项')));
  });

  it('什么都没有时返回 0 能量并说明原因', () => {
    const r = parseNutritionLabel('这一行没有任何营养信息');
    assert.equal(r.per100.kcal, undefined);
    assert.ok(r.warnings.length > 0);
  });
});
