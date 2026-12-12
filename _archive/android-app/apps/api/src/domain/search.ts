/** 检索词处理：中文子串检索的查询归一化 + FTS/LIKE 策略选择 */

const STOPWORDS = new RegExp(
  [
    '我', '今天', '昨天', '刚才', '刚', '吃了', '吃', '喝了', '喝', '了', '的', '还有', '和', '跟',
    '一份', '一碗', '一杯', '一个', '一份儿', '一点', '点', '些', '大概', '差不多', '约', '左右',
    '早餐', '午餐', '晚餐', '加餐', '夜宵', '早上', '中午', '晚上', '下午', '上午'
  ].join('|'),
  'g'
);

/** 把口语化的检索词压成食物名：去标点、去量词、去餐次词 */
export function normalizeQuery(input: string): string {
  return input
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s,.;:!?、，。；：！？()（）[\]【】"'“”‘’/\\]/g, '')
    .replace(STOPWORDS, '')
    .trim();
}

/** trigram 分词至少要 3 个字符，1~2 字的查询必须走 LIKE */
export function isShortQuery(query: string): boolean {
  return query.length < 3;
}

/** 把用户输入变成 FTS5 查询串：整体作为短语，内部双引号转义 */
export function toFtsQuery(query: string): string {
  const safe = query.replace(/"/g, '""');
  return `"${safe}"`;
}

/** 去掉中文数字以外的干扰，抽出「阿拉伯数字 + 可选单位」 */
export function extractAmounts(text: string): Array<{ value: number; unit?: string }> {
  const out: Array<{ value: number; unit?: string }> = [];
  const re = /(\d+(?:\.\d+)?)\s*(克|g|公斤|kg|毫升|ml|杯|碗|份|个|片|只|袋|盒|勺)?/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    out.push({ value: Number(m[1]), unit: m[2] });
  }
  return out;
}
