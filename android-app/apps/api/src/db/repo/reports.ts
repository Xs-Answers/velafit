/** 周报读写：没有就现算一份并落库（周报是幂等的，同一周重复生成会覆盖） */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { seriesByDay } from './entries.ts';
import { getUser } from './me.ts';
import { addDays, startOfWeek, endOfWeek, today } from '../../domain/dates.ts';
import { buildWeeklyReport, type ReportOutput } from '../../domain/report.ts';

export type ReportRow = {
  week_start: string;
  week_end: string;
  status: string;
  days_logged: number;
  foods_logged: number;
  headline: string | null;
  body: string | null;
  tip: string | null;
  stats_json: string | null;
  generated_at: string;
};

function goalsFromUser(db: DatabaseSync): { kcal: number; protein_g: number; fat_g: number; carb_g: number } {
  const u = getUser(db);
  return {
    kcal: u.calorie_goal ?? 2000,
    protein_g: u.protein_goal_g ?? 100,
    fat_g: u.fat_goal_g ?? 55,
    carb_g: u.carb_goal_g ?? 250
  };
}

export function buildReport(weekStartInput: string, db: DatabaseSync = getDb()): { row: ReportRow; fresh: ReportOutput } {
  const weekStart = startOfWeek(weekStartInput);
  const weekEnd = endOfWeek(weekStart);
  const days = seriesByDay(weekStart, weekEnd, db);
  const fresh = buildWeeklyReport({ weekStart, days, goals: goalsFromUser(db) });

  db.prepare(`
    INSERT INTO weekly_reports (week_start, status, days_logged, foods_logged, headline, body, tip, stats_json, generated_at)
    VALUES (?,?,?,?,?,?,?,?,datetime('now'))
    ON CONFLICT(week_start) DO UPDATE SET status=excluded.status, days_logged=excluded.days_logged,
      foods_logged=excluded.foods_logged, headline=excluded.headline, body=excluded.body, tip=excluded.tip,
      stats_json=excluded.stats_json, generated_at=datetime('now')
  `).run(
    weekStart,
    fresh.status,
    fresh.daysLogged,
    fresh.foodsLogged,
    fresh.headline,
    fresh.body,
    fresh.tip,
    JSON.stringify({ signals: fresh.signals, progress: fresh.progress, days })
  );

  return {
    row: {
      week_start: weekStart,
      week_end: weekEnd,
      status: fresh.status,
      days_logged: fresh.daysLogged,
      foods_logged: fresh.foodsLogged,
      headline: fresh.headline,
      body: fresh.body,
      tip: fresh.tip,
      stats_json: JSON.stringify({ signals: fresh.signals }),
      generated_at: new Date().toISOString()
    },
    fresh
  };
}

export function listReports(limit = 12, db: DatabaseSync = getDb()): ReportRow[] {
  return db
    .prepare('SELECT * FROM weekly_reports ORDER BY week_start DESC LIMIT ?')
    .all(limit)
    .map((r) => {
      const row = r as Omit<ReportRow, 'week_end'>;
      return { ...row, week_end: endOfWeek(row.week_start) };
    });
}

export function currentWeek(): string {
  return startOfWeek(today());
}

export function reportWeeks(count = 8): Array<{ weekStart: string; weekEnd: string; label: string }> {
  const cur = currentWeek();
  return Array.from({ length: count }, (_, i) => {
    const start = addDays(cur, -7 * i);
    return { weekStart: start, weekEnd: endOfWeek(start), label: i === 0 ? '本周' : i === 1 ? '上周' : `${i} 周前` };
  });
}
