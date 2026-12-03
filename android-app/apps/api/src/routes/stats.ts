import type { FastifyInstance } from 'fastify';
import { dayTotals, rangeTotals, seriesByDay } from '../db/repo/entries.ts';
import { getUser } from '../db/repo/me.ts';
import { buildReport, currentWeek, listReports, reportWeeks } from '../db/repo/reports.ts';
import { addDays, endOfWeek, formatRange, isoWeekNumber, startOfWeek, today, WEEKDAY_LABEL } from '../domain/dates.ts';
import { round } from '../domain/energy.ts';
import { sessionStats } from '../db/repo/workout.ts';

export function statsRoutes(app: FastifyInstance): void {
  app.get('/api/stats/day', async (req) => {
    const date = (req.query as { date?: string }).date ?? today();
    const user = getUser();
    const totals = dayTotals(date);
    const goals = {
      kcal: user.calorie_goal ?? 2000,
      protein_g: user.protein_goal_g ?? 100,
      fat_g: user.fat_goal_g ?? 55,
      carb_g: user.carb_goal_g ?? 250
    };
    return {
      date,
      totals,
      goals,
      progress: {
        kcal: round((totals.kcal / goals.kcal) * 100, 1),
        protein: round((totals.protein_g / goals.protein_g) * 100, 1),
        fat: round((totals.fat_g / goals.fat_g) * 100, 1),
        carb: round((totals.carb_g / goals.carb_g) * 100, 1)
      },
      remaining: {
        kcal: round(goals.kcal - totals.kcal, 1),
        protein_g: round(goals.protein_g - totals.protein_g, 1),
        fat_g: round(goals.fat_g - totals.fat_g, 1),
        carb_g: round(goals.carb_g - totals.carb_g, 1)
      }
    };
  });

  /**
   * 区间统计。日均口径：**只按有记录的天数算**（不是按 7 天算）——
   * 这条规则来自真实产品的说明文案，能避免「漏记一天就把平均值拉低」的误读。
   */
  app.get('/api/stats/range', async (req) => {
    const q = req.query as { from?: string; to?: string; anchor?: string };
    const anchor = q.anchor ?? today();
    const from = q.from ?? startOfWeek(anchor);
    const to = q.to ?? endOfWeek(anchor);
    const series = seriesByDay(from, to);
    const logged = series.filter((d) => d.entries > 0);
    const totals = rangeTotals(from, to);
    const user = getUser();

    const avg = (pick: (d: (typeof series)[number]) => number) =>
      logged.length ? round(logged.reduce((s, d) => s + pick(d), 0) / logged.length, 1) : 0;

    const best = logged.reduce<null | { date: string; kcal: number }>((acc, d) => {
      if (!acc || Math.abs(d.kcal - (user.calorie_goal ?? 2000)) < Math.abs(acc.kcal - (user.calorie_goal ?? 2000))) {
        return { date: d.date, kcal: d.kcal };
      }
      return acc;
    }, null);

    return {
      from,
      to,
      label: formatRange(from, to),
      week: {
        isoWeek: isoWeekNumber(from),
        index: WEEKDAY_LABEL.map((label, i) => ({ label, date: addDays(from, i) }))
      },
      goals: {
        kcal: user.calorie_goal,
        protein_g: user.protein_goal_g,
        fat_g: user.fat_goal_g,
        carb_g: user.carb_goal_g
      },
      series,
      totals,
      averages: {
        basisDays: logged.length,
        kcal: avg((d) => d.kcal),
        protein_g: avg((d) => d.protein_g),
        fat_g: avg((d) => d.fat_g),
        carb_g: avg((d) => d.carb_g),
        fiber_g: avg((d) => d.fiber_g),
        sugar_g: avg((d) => d.sugar_g),
        sodium_mg: avg((d) => d.sodium_mg)
      },
      best,
      workout: sessionStats()
    };
  });

  app.get('/api/reports', async (req) => {
    const limit = Number((req.query as { limit?: string }).limit ?? 12);
    return { weeks: reportWeeks(8), reports: listReports(limit), currentWeek: currentWeek() };
  });

  app.get('/api/reports/:weekStart', async (req, reply) => {
    const weekStart = (req.params as { weekStart: string }).weekStart;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(weekStart)) {
      return reply.code(400).send({ error: 'bad_date', message: 'weekStart 需要 yyyy-MM-dd' });
    }
    const { row, fresh } = buildReport(weekStart);
    return {
      ...row,
      rule: {
        threshold: '一周记录 ≥4 天、≥10 个食物才生成周报',
        progress: fresh.progress,
        signals: fresh.signals
      }
    };
  });
}
