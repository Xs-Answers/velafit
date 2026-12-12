/** 日期工具：周一起算、ISO 周、格式化 */

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

export function toIsoDate(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function today(): string {
  return toIsoDate(new Date());
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** 周一作为一周的开始 */
export function startOfWeek(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  const day = d.getDay(); // 0=周日
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return toIsoDate(d);
}

export function endOfWeek(iso: string): string {
  return addDays(startOfWeek(iso), 6);
}

export function isoWeekNumber(iso: string): number {
  const d = new Date(`${iso}T00:00:00`);
  const target = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = (target.getUTCDay() + 6) % 7;
  target.setUTCDate(target.getUTCDate() - dayNum + 3);
  const firstThursday = new Date(Date.UTC(target.getUTCFullYear(), 0, 4));
  const firstDayNum = (firstThursday.getUTCDay() + 6) % 7;
  firstThursday.setUTCDate(firstThursday.getUTCDate() - firstDayNum + 3);
  return 1 + Math.round((target.getTime() - firstThursday.getTime()) / (7 * 24 * 3600 * 1000));
}

export function weekdayIndex(iso: string): number {
  const d = new Date(`${iso}T00:00:00`).getDay();
  return d === 0 ? 7 : d; // 1=周一 ... 7=周日
}

export const WEEKDAY_LABEL = ['一', '二', '三', '四', '五', '六', '日'];

export function formatRange(from: string, to: string): string {
  const f = from.split('-');
  const t = to.split('-');
  return `${Number(f[1])}月${Number(f[2])}日 – ${Number(t[1])}月${Number(t[2])}日`;
}
