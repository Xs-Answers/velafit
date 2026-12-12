/**
 * AI 周报生成（规则版）。
 *
 * 生成条件照抄真实产品的规则：**一周记录 ≥4 天、≥10 个食物** 才有周报，周一生成。
 * 文本不是随机拼的：先从统计里挑出「本周最值得说的一件事」，再套模板。
 * 这样每条结论都能追到数字，不会被夸大成空话（也是我不想直接调 LLM 的原因）。
 */
import type { DayTotals } from '../db/repo/entries.ts';
import { round } from './energy.ts';
import { formatRange, isoWeekNumber } from './dates.ts';

export type ReportInput = {
  weekStart: string;
  days: DayTotals[];
  goals: { kcal: number; protein_g: number; fat_g: number; carb_g: number };
};

export type ReportOutput = {
  status: 'ready' | 'insufficient';
  daysLogged: number;
  foodsLogged: number;
  headline: string;
  body: string;
  tip: string;
  signals: Record<string, number | string>;
  progress: { daysNeed: number; foodsNeed: number };
};

const MIN_DAYS = 4;
const MIN_FOODS = 10;

function pick<T>(arr: T[], seed: number): T {
  return arr[Math.abs(seed) % arr.length]!;
}

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i += 1) h = (h * 31 + text.charCodeAt(i)) | 0;
  return h;
}

export function buildWeeklyReport(input: ReportInput): ReportOutput {
  const { days, goals, weekStart } = input;
  const logged = days.filter((d) => d.entries > 0);
  const foodsLogged = logged.reduce((s, d) => s + d.entries, 0);
  const daysLogged = logged.length;
  const progress = { daysNeed: Math.max(0, MIN_DAYS - daysLogged), foodsNeed: Math.max(0, MIN_FOODS - foodsLogged) };

  if (daysLogged < MIN_DAYS || foodsLogged < MIN_FOODS) {
    return {
      status: 'insufficient',
      daysLogged,
      foodsLogged,
      headline: '这一周的记录还不够写周报',
      body: `本周已记录 ${daysLogged} 天、${foodsLogged} 个食物。记录满 ${MIN_DAYS} 天且 ${MIN_FOODS} 个食物后，周一会自动生成周报。`,
      tip: progress.daysNeed > 0 ? `还需补记 ${progress.daysNeed} 天` : `还需记录 ${progress.foodsNeed} 个食物`,
      signals: { daysLogged, foodsLogged },
      progress
    };
  }

  const avgKcal = logged.reduce((s, d) => s + d.kcal, 0) / daysLogged;
  const avgProtein = logged.reduce((s, d) => s + d.protein_g, 0) / daysLogged;
  const avgFat = logged.reduce((s, d) => s + d.fat_g, 0) / daysLogged;
  const avgCarb = logged.reduce((s, d) => s + d.carb_g, 0) / daysLogged;
  const kcalDev = (avgKcal - goals.kcal) / (goals.kcal || 1);
  const proteinRatio = goals.protein_g ? avgProtein / goals.protein_g : 1;

  const byWeekday = new Map<number, number[]>();
  for (const d of logged) {
    const idx = (new Date(`${d.date}T00:00:00`).getDay() + 6) % 7;
    if (!byWeekday.has(idx)) byWeekday.set(idx, []);
    byWeekday.get(idx)!.push(d.kcal);
  }
  const weekendKcal = [5, 6].flatMap((i) => byWeekday.get(i) ?? []);
  const weekdayKcal = [0, 1, 2, 3, 4].flatMap((i) => byWeekday.get(i) ?? []);
  const avg = (arr: number[]) => (arr.length ? arr.reduce((s, v) => s + v, 0) / arr.length : 0);
  const weekendGap = avg(weekdayKcal) > 0 ? avg(weekendKcal) / avg(weekdayKcal) - 1 : 0;

  const signals: Record<string, number | string> = {
    daysLogged,
    foodsLogged,
    avgKcal: round(avgKcal, 0),
    goalKcal: goals.kcal,
    kcalDev: round(kcalDev, 3),
    avgProtein: round(avgProtein, 1),
    proteinRatio: round(proteinRatio, 2),
    weekendGap: round(weekendGap, 3)
  };

  const seed = hash(weekStart);
  let headline: string;
  let body: string;
  let tip: string;

  if (proteinRatio < 0.75) {
    headline = pick(
      [
        '蛋白质差得有点多，先把这一项补上',
        '热量控制住了，蛋白质还没跟上',
        '这一周的蛋白质，明显欠账'
      ],
      seed
    );
    body = `本周平均每天摄入 ${Math.round(avgKcal)} kcal（目标 ${goals.kcal}），但蛋白质只有 ${round(
      avgProtein,
      1
    )} g，只有目标的 ${Math.round(proteinRatio * 100)}%。碳水 ${round(avgCarb, 0)} g、脂肪 ${round(
      avgFat,
      0
    )} g。热量不是问题，结构是问题——同等热量下把一部分碳水换成蛋白（鸡蛋、鸡胸、希腊酸奶），饱腹感会稳很多。`;
    tip = '下一周先保证每餐有一份蛋白质来源，再看热量。';
  } else if (weekendGap > 0.2) {
    headline = pick(['周末把一周的节奏吃回去了', '工作日很稳，周末松了口', '五天克制，两天超支'], seed);
    body = `工作日平均 ${Math.round(avg(weekdayKcal))} kcal，周末平均 ${Math.round(
      avg(weekendKcal)
    )} kcal，高出 ${Math.round(weekendGap * 100)}%。整周平均 ${Math.round(avgKcal)} kcal（目标 ${
      goals.kcal
    }），蛋白质 ${round(avgProtein, 1)} g。真正影响体重的是周末的增量，而不是工作日的努力。`;
    tip = '周末照常吃，但把主食和酒分开记，能看见到底多吃了多少。';
  } else if (kcalDev < -0.15) {
    headline = pick(['吃得太少了，这不是减脂该有的状态', '热量偏低，代谢会先降下来', '记录很完整，但吃得太省'], seed);
    body = `本周平均 ${Math.round(avgKcal)} kcal，比目标 ${goals.kcal} 低了 ${Math.round(
      Math.abs(kcalDev) * 100
    )}%。蛋白质 ${round(avgProtein, 1)} g（目标 ${goals.protein_g} g）。长期低于目标会影响训练表现、肌肉保留和代谢率——不是越少越好。`;
    tip = '先把热量抬到目标的 90% 以上，再谈减脂速度。';
  } else if (daysLogged >= 6) {
    headline = pick(['记录很稳，节奏回来了', '这周几乎每天都在记，变化看得见', '连续记录的一周，数据说了算'], seed);
    body = `本周记录 ${daysLogged} 天、${foodsLogged} 个食物，平均 ${Math.round(avgKcal)} kcal（目标 ${
      goals.kcal
    }），偏差 ${Math.round(kcalDev * 100)}%。三大营养素分别是蛋白 ${round(avgProtein, 1)} g、脂肪 ${round(
      avgFat,
      0
    )} g、碳水 ${round(avgCarb, 0)} g。这种「稳态」是最值钱的状态——不用一次做到完美，能连续做对就够了。`;
    tip = '保持记录密度，下一周试着把晚餐的蛋白再提 10g。';
  } else {
    headline = pick(['这周吃得不急不缓，节奏刚好', '数字在目标附近，人也没受罪', '稳定的一周，没有大起大落'], seed);
    body = `本周记录 ${daysLogged} 天，平均 ${Math.round(avgKcal)} kcal（目标 ${
      goals.kcal
    }），偏差 ${Math.round(kcalDev * 100)}%；蛋白质 ${round(avgProtein, 1)} g、脂肪 ${round(
      avgFat,
      0
    )} g、碳水 ${round(avgCarb, 0)} g。整体在目标区间内，属于可以长期维持的吃法。`;
    tip = '下周可以在训练日多加 20–30g 碳水，把训练质量提上去。';
  }

  return { status: 'ready', daysLogged, foodsLogged, headline, body, tip, signals, progress };
}

export function weekTitle(weekStart: string, weekEnd: string): string {
  return `${new Date(`${weekStart}T00:00:00`).getFullYear()} 年第 ${isoWeekNumber(weekStart)} 周 · ${formatRange(
    weekStart,
    weekEnd
  )}`;
}
