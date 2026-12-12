/**
 * 条码识别：EAN-8 / UPC-A / EAN-13 / GTIN-14。
 * 只做「能不能用」的判断与归一化，不做联网查询（查询在 routes/barcode.ts）。
 */

export type BarcodeType = 'ean8' | 'upca' | 'ean13' | 'gtin14' | 'unknown';

export type BarcodeInfo =
  | { ok: true; code: string; type: BarcodeType }
  | { ok: false; reason: string };

/** 去掉空格、连字符、全角数字等干扰，只保留数字；UPC-A 补零成 EAN-13 由调用方决定 */
export function normalizeBarcode(raw: string): string {
  return raw
    .normalize('NFKC')
    .replace(/[\s\-_]/g, '')
    .replace(/[^\d]/g, '');
}

function checkDigitFor(digits: string): number {
  // GS1 通用算法：从右往左，奇数位 ×3，偶数位 ×1，校验位 = (10 - sum%10) % 10
  let sum = 0;
  const chars = digits.split('').reverse();
  for (let i = 0; i < chars.length; i += 1) {
    const d = Number(chars[i]);
    sum += i % 2 === 0 ? d * 3 : d;
  }
  return (10 - (sum % 10)) % 10;
}

export function detectType(code: string): BarcodeType {
  switch (code.length) {
    case 8:
      return 'ean8';
    case 12:
      return 'upca';
    case 13:
      return 'ean13';
    case 14:
      return 'gtin14';
    default:
      return 'unknown';
  }
}

export function validateBarcode(raw: string): BarcodeInfo {
  const code = normalizeBarcode(raw);
  if (code.length === 0) return { ok: false, reason: '条码为空' };

  const type = detectType(code);
  if (type === 'unknown') {
    return { ok: false, reason: `长度 ${code.length} 不是 GS1 标准长度（8 / 12 / 13 / 14）` };
  }

  const body = code.slice(0, -1);
  const given = Number(code.slice(-1));
  const expected = checkDigitFor(body);
  if (given !== expected) {
    return { ok: false, reason: `校验位不匹配：末位是 ${given}，按 GS1 计算应为 ${expected}` };
  }
  return { ok: true, code, type };
}

/** 查询用的候选码：UPC-A 在多数商品库里以 EAN-13（前补 0）存储，两种都试 */
export function lookupCandidates(code: string): string[] {
  const out = new Set<string>([code]);
  if (code.length === 12) out.add(`0${code}`);
  if (code.length === 13 && code.startsWith('0')) out.add(code.slice(1));
  return [...out];
}
