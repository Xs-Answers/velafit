/** 中文口语里的数量、单位、餐次识别 —— Agent 的第一层（纯规则，可单测） */

const CN_NUM: Record<string, number> = {
  零: 0, 〇: 0, 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
  半: 0.5
};

/** 单位到「克」的默认折算；体积单位按水密度近似（食谱场景够用） */
export const UNIT_GRAMS: Record<string, number> = {
  克: 1, g: 1, 公斤: 1000, kg: 1000, 两: 50, 斤: 500,
  毫升: 1, ml: 1, 升: 1000, l: 1000,
  碗: 250, 杯: 250, 份: 200, 个: 100, 只: 80, 片: 30, 块: 40, 勺: 15, 袋: 50, 盒: 250, 串: 60, 根: 80
};

export type Quantity = {
  value: number;
  unit: string | null;
  grams: number;
  label: string;
  /** 从原句里切掉数量后剩下的食物名 */
  rest: string;
};

const UNIT_PATTERN = Object.keys(UNIT_GRAMS).sort((a, b) => b.length - a.length).join('|');

export function parseQuantity(raw: string, defaultGrams = 100): Quantity {
  const text = raw.normalize('NFKC');

  // 1) 阿拉伯数字 + 单位（150克 / 350 ml / 0.5kg）
  let m = new RegExp(`(\\d+(?:\\.\\d+)?)\\s*(${UNIT_PATTERN})`, 'i').exec(text);
  if (m) {
    const numText = m[1] ?? '';
    const unitText = m[2] ?? '';
    const value = Number(numText);
    const unit = unitText.toLowerCase();
    const grams = value * (UNIT_GRAMS[unit] ?? 1);
    return {
      value,
      unit: unitText,
      grams: Math.round(grams),
      label: `${numText}${unitText}`,
      rest: text.replace(m[0], ' ')
    };
  }

  // 2) 中文数字 + 单位（一碗 / 两个 / 半份）
  m = new RegExp(`([零〇一二两三四五六七八九十半])\\s*(${UNIT_PATTERN})`).exec(text);
  if (m) {
    const numText = m[1] ?? '一';
    const unitText = m[2] ?? '份';
    const value = CN_NUM[numText] ?? 1;
    const unit = unitText.toLowerCase();
    const grams = value * (UNIT_GRAMS[unit] ?? 1);
    return {
      value,
      unit: unitText,
      grams: Math.round(grams),
      label: `${numText}${unitText}`,
      rest: text.replace(m[0], ' ')
    };
  }

  // 3) 只有数字没有单位（"吃了 300 克" 会被上面接住，这里处理裸数字）
  m = /(\d+(?:\.\d+)?)/.exec(text);
  if (m) {
    const numText = m[1] ?? '0';
    return {
      value: Number(numText),
      unit: null,
      grams: Math.round(Number(numText)),
      label: `${numText}g`,
      rest: text.replace(m[0], ' ')
    };
  }

  return { value: 1, unit: null, grams: defaultGrams, label: `约${defaultGrams}g`, rest: text };
}

export type MealGuess = { meal: string; source: 'explicit' | 'time' };

export function detectMeal(text: string, now = new Date()): MealGuess {
  if (/早餐|早饭|早上/.test(text)) return { meal: 'breakfast', source: 'explicit' };
  if (/午餐|午饭|中午|晌午/.test(text)) return { meal: 'lunch', source: 'explicit' };
  if (/晚餐|晚饭|晚上|傍晚/.test(text)) return { meal: 'dinner', source: 'explicit' };
  if (/夜宵|宵夜|深夜/.test(text)) return { meal: 'supper', source: 'explicit' };
  if (/加餐|下午茶|零食|小吃/.test(text)) return { meal: 'snack', source: 'explicit' };

  const h = now.getHours();
  if (h >= 5 && h < 10) return { meal: 'breakfast', source: 'time' };
  if (h >= 10 && h < 15) return { meal: 'lunch', source: 'time' };
  if (h >= 15 && h < 21) return { meal: 'dinner', source: 'time' };
  return { meal: 'snack', source: 'time' };
}

/** 把一段口语切成多个食物片段 */
export function splitSegments(text: string): string[] {
  return text
    .normalize('NFKC')
    .split(/[、,，;；。\n]|和|还有|外加|再来|加上|配|\+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}
