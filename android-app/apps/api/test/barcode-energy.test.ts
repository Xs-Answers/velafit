import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { validateBarcode, normalizeBarcode, lookupCandidates, detectType } from '../src/domain/barcode.ts';
import { energyFromMacros, resolveEnergy, kcalFromKj } from '../src/domain/energy.ts';

describe('barcode · 校验位', () => {
  it('EAN-13 合法码通过', () => {
    const r = validateBarcode('4006381333931');
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.type, 'ean13');
  });

  it('UPC-A 合法码通过并识别类型', () => {
    const r = validateBarcode('036000291452');
    assert.equal(r.ok, true);
    if (r.ok) assert.equal(r.type, 'upca');
  });

  it('校验位错误时给出期望值', () => {
    const r = validateBarcode('4006381333932');
    assert.equal(r.ok, false);
    if (!r.ok) assert.ok(r.reason.includes('应为 1'), r.reason);
  });

  it('长度不合法时报错', () => {
    const r = validateBarcode('123456');
    assert.equal(r.ok, false);
  });

  it('带空格/连字符的输入能归一化', () => {
    assert.equal(normalizeBarcode(' 4006381-333931 '), '4006381333931');
    assert.equal(validateBarcode('400 6381 333931').ok, true);
  });

  it('UPC-A 会同时给补零的 EAN-13 候选', () => {
    const c = lookupCandidates('036000291452');
    assert.ok(c.includes('0036000291452'));
  });

  it('长度判断', () => {
    assert.equal(detectType('12345678'), 'ean8');
    assert.equal(detectType('1234567890123'), 'ean13');
    assert.equal(detectType('12345678901234'), 'gtin14');
    assert.equal(detectType('123'), 'unknown');
  });
});

describe('energy · GB 系数', () => {
  it('17/37/17/8 反推', () => {
    const e = energyFromMacros({ protein_g: 6, fat_g: 3.2, carb_g: 20, fiber_g: 2.1 });
    assert.ok(Math.abs(e.kj - 577.2) < 0.2, `kj=${e.kj}`);
    assert.ok(Math.abs(e.kcal - 137.96) < 0.5, `kcal=${e.kcal}`);
  });

  it('kJ → kcal', () => {
    assert.equal(kcalFromKj(4184), 1000);
  });

  it('无能量但有三营养素时用 atwater', () => {
    const r = resolveEnergy({ protein_g: 10, fat_g: 10, carb_g: 10 });
    assert.equal(r.basis, 'atwater');
    assert.ok(r.kcal > 0);
  });

  it('标注与反推差太多时给警告', () => {
    const r = resolveEnergy({ kcal: 500, protein_g: 1, fat_g: 1, carb_g: 1 });
    assert.ok(r.warnings.some((w) => w.includes('不自洽')));
  });

  it('完全没数据时返回 0 与警告', () => {
    const r = resolveEnergy({});
    assert.equal(r.kcal, 0);
    assert.ok(r.warnings.length > 0);
  });
});
