/** 运动记录（活动的类型目录 + 每次运动的记录 + 月历聚合） */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { ACTIVITY_TYPES, CATEGORY_LABEL, estimateKcal, findType, type ActivityCategory } from '../../domain/activity.ts';
import { getUser } from './me.ts';

export type ActivityRow = {
  id: number;
  date: string;
  type_id: string;
  name: string;
  category: string;
  kcal: number;
  distance_km: number | null;
  duration_sec: number;
  start_time: string | null;
  end_time: string | null;
  note: string | null;
  created_at: string;
};

/** 目录写进表里，前端可以直接查（也方便以后加自定义类型） */
export function seedActivityTypes(db: DatabaseSync = getDb()): number {
  const stmt = db.prepare(
    'INSERT INTO activity_types (id, name, category, icon, color, met) VALUES (?,?,?,?,?,?) ' +
      'ON CONFLICT(id) DO UPDATE SET name=excluded.name, category=excluded.category, icon=excluded.icon, color=excluded.color, met=excluded.met'
  );
  for (const t of ACTIVITY_TYPES) stmt.run(t.id, t.name, t.category, t.icon, t.color, t.met);
  return ACTIVITY_TYPES.length;
}

export function listTypes(db: DatabaseSync = getDb()): Array<{
  id: string;
  name: string;
  category: ActivityCategory;
  categoryLabel: string;
  icon: string;
  color: string;
  met: number;
  recent: number;
}> {
  const recentRows = db
    .prepare(
      'SELECT type_id, count(*) AS c FROM activities GROUP BY type_id ORDER BY max(created_at) DESC LIMIT 6'
    )
    .all() as Array<{ type_id: string; c: number }>;
  const recentMap = new Map(recentRows.map((r) => [r.type_id, r.c]));
  const rows = db.prepare('SELECT * FROM activity_types').all() as Array<{
    id: string;
    name: string;
    category: ActivityCategory;
    icon: string;
    color: string;
    met: number;
  }>;
  return rows.map((r) => ({
    ...r,
    categoryLabel: CATEGORY_LABEL[r.category] ?? '其他',
    recent: recentMap.get(r.id) ?? 0
  }));
}

export function createActivity(
  input: {
    date: string;
    typeId: string;
    kcal?: number;
    distanceKm?: number | null;
    durationSec?: number;
    startTime?: string | null;
    endTime?: string | null;
    note?: string | null;
  },
  db: DatabaseSync = getDb()
): ActivityRow {
  const type = findType(input.typeId);
  if (!type) throw new Error(`未知运动类型：${input.typeId}`);

  let durationSec = Math.max(0, Math.round(input.durationSec ?? 0));
  if (!durationSec && input.startTime && input.endTime) {
    durationSec = Math.max(0, Math.round((new Date(input.endTime).getTime() - new Date(input.startTime).getTime()) / 1000));
  }
  const minutes = Math.max(1, Math.round(durationSec / 60));
  const weight = getUser(db).weight_kg ?? 58;
  const kcal = input.kcal && input.kcal > 0 ? Math.round(input.kcal) : estimateKcal(type.met, weight, minutes);

  const info = db
    .prepare(`
      INSERT INTO activities (date, type_id, name, category, kcal, distance_km, duration_sec, start_time, end_time, note)
      VALUES (?,?,?,?,?,?,?,?,?,?)
    `)
    .run(
      input.date,
      type.id,
      type.name,
      type.category,
      kcal,
      input.distanceKm ?? null,
      durationSec,
      input.startTime ?? null,
      input.endTime ?? null,
      input.note ?? null
    );
  return db.prepare('SELECT * FROM activities WHERE id = ?').get(Number(info.lastInsertRowid)) as ActivityRow;
}

export function listActivities(from: string, to: string, db: DatabaseSync = getDb()): ActivityRow[] {
  return db
    .prepare('SELECT * FROM activities WHERE date BETWEEN ? AND ? ORDER BY date DESC, id DESC')
    .all(from, to) as ActivityRow[];
}

export function deleteActivity(id: number, db: DatabaseSync = getDb()): boolean {
  return Number(db.prepare('DELETE FROM activities WHERE id = ?').run(id).changes) > 0;
}

/** 月历：每天几条、消耗多少、用了哪些项目（图标取第一个） */
export function calendar(from: string, to: string, db: DatabaseSync = getDb()): Array<{
  date: string;
  count: number;
  kcal: number;
  minutes: number;
  icons: Array<{ icon: string; color: string }>;
}> {
  const rows = db
    .prepare(
      `SELECT date, count(*) AS count, round(sum(kcal),0) AS kcal, round(sum(duration_sec)/60.0,0) AS minutes
       FROM activities WHERE date BETWEEN ? AND ? GROUP BY date`
    )
    .all(from, to) as Array<{ date: string; count: number; kcal: number; minutes: number }>;

  const typeRows = db
    .prepare('SELECT id, icon, color FROM activity_types')
    .all() as Array<{ id: string; icon: string; color: string }>;
  const typeMap = new Map(typeRows.map((t) => [t.id, t]));

  const detail = db
    .prepare('SELECT date, type_id FROM activities WHERE date BETWEEN ? AND ? ORDER BY id DESC')
    .all(from, to) as Array<{ date: string; type_id: string }>;

  const iconsByDate = new Map<string, Array<{ icon: string; color: string }>>();
  for (const d of detail) {
    const t = typeMap.get(d.type_id);
    if (!t) continue;
    const list = iconsByDate.get(d.date) ?? [];
    if (list.length < 3 && !list.some((x) => x.icon === t.icon)) list.push({ icon: t.icon, color: t.color });
    iconsByDate.set(d.date, list);
  }

  return rows.map((r) => ({ ...r, icons: iconsByDate.get(r.date) ?? [] }));
}
