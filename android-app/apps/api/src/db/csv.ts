/** 最小 RFC4180 CSV 解析（带引号、逗号、换行、BOM） —— 不引第三方依赖 */
export function parseCsv(text: string, delimiter = ','): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = '';
    } else if (ch === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (ch !== '\r') {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

/** "1497kJ" / "11.2g" / "400mg" / "1.2" -> number | null */
export function parseNumberWithUnit(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.normalize('NFKC').match(/(-?\d+(?:\.\d+)?)/);
  if (!m) return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

export function splitAliases(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(/[,，、;；|]/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
