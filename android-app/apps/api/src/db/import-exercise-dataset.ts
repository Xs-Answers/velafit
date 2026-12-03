/**
 * 开源动作库：hasaneyldrm/exercises-dataset（1324 个动作，每个都有 jpg + gif + 中文说明）
 * 数据源：https://github.com/hasaneyldrm/exercises-dataset
 * 素材版权：© Gym visual — https://gymvisual.com/（见仓库 LICENSE / NOTICE.md）
 *
 * 素材默认走 jsDelivr CDN 直链，不落进仓库；想离线就自己镜像一份，
 * 然后把 MEDIA_BASE 指过去（例如 http://localhost:8787/media/）。
 */
import type { DatabaseSync } from 'node:sqlite';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { getDb, RAW_DIR, applySchema } from './client.ts';
import { runLightMigrations } from './migrate-light.ts';

export const MEDIA_BASE =
  process.env.MEDIA_BASE ?? 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@main/';

export function mediaUrl(relative: string | null | undefined): string | null {
  if (!relative) return null;
  if (/^https?:\/\//i.test(relative)) return relative;
  return `${MEDIA_BASE.replace(/\/$/, '')}/${relative.replace(/^\//, '')}`;
}

/** 数据集的 body_part / equipment 映射到我们自己的分类法 */
const BODY_PART: Record<string, string> = {
  waist: 'bp_abs',
  chest: 'bp_chest',
  back: 'bp_back',
  shoulders: 'bp_shoulders',
  'upper arms': 'bp_biceps',
  'lower arms': 'bp_forearms',
  'upper legs': 'bp_legs',
  'lower legs': 'bp_legs',
  cardio: 'bp_legs',
  neck: 'bp_shoulders'
};

const EQUIPMENT: Record<string, string> = {
  'body weight': 'eq_bodyweight',
  dumbbell: 'eq_dumbbell',
  barbell: 'eq_barbell',
  'ez barbell': 'eq_barbell',
  cable: 'eq_cable',
  'smith machine': 'eq_smith_machine',
  kettlebell: 'eq_kettlebell',
  band: 'eq_resistance_band',
  'leverage machine': 'eq_machine',
  'stability ball': 'eq_machine',
  assisted: 'eq_machine',
  weighted: 'eq_bodyweight'
};

type DatasetExercise = {
  id: string;
  name: string;
  category: string;
  body_part: string;
  equipment: string;
  target?: string;
  muscle_group?: string;
  secondary_muscles?: string[];
  image?: string;
  gif_url?: string;
  instructions?: Record<string, string>;
  instruction_steps?: Record<string, unknown>;
  attribution?: string;
};

export function importDataset(db: DatabaseSync = getDb()): { inserted: number; skipped: number } {
  const path = join(RAW_DIR, 'exercises-dataset.json');
  if (!existsSync(path)) {
    console.warn('[import] data/raw/exercises-dataset.json 不存在，先下载：见 docs/DATA-PIPELINE.md');
    return { inserted: 0, skipped: 0 };
  }
  applySchema(db);
  runLightMigrations(db);

  const rows = JSON.parse(readFileSync(path, 'utf8')) as DatasetExercise[];
  const insert = db.prepare(`
    INSERT INTO exercises (external_id, dataset_id, source, name_zh, name_en, aliases, difficulty,
      training_type, primary_muscles, secondary_muscles, equipment, equipment_label, body_parts,
      image_url, gif_url, instructions_zh, instruction_steps_zh, media_kind, attribution)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
    ON CONFLICT(external_id) DO UPDATE SET
      name_zh=excluded.name_zh, image_url=excluded.image_url, gif_url=excluded.gif_url,
      instructions_zh=excluded.instructions_zh, instruction_steps_zh=excluded.instruction_steps_zh,
      equipment=excluded.equipment, equipment_label=excluded.equipment_label,
      body_parts=excluded.body_parts, primary_muscles=excluded.primary_muscles,
      secondary_muscles=excluded.secondary_muscles
  `);

  let inserted = 0;
  let skipped = 0;
  db.exec('BEGIN');
  for (const r of rows) {
    const nameEn = r.name?.trim();
    if (!nameEn) {
      skipped += 1;
      continue;
    }
    const zh = r.instructions?.zh ?? null;
    const steps = r.instruction_steps?.zh;
    const info = insert.run(
      `gv_${r.id}`,
      r.id,
      'gymvisual',
      nameEn,
      nameEn,
      '',
      null,
      r.category === 'cardio' ? 'cardio' : 'strength',
      r.target ?? null,
      JSON.stringify(r.secondary_muscles ?? []),
      EQUIPMENT[r.equipment] ?? null,
      r.equipment ?? null,
      BODY_PART[r.body_part] ?? null,
      r.image ?? null,
      r.gif_url ?? null,
      zh,
      steps ? JSON.stringify(steps) : null,
      'neutral',
      r.attribution ?? '© Gym visual — https://gymvisual.com/'
    );
    if (Number(info.changes) > 0) inserted += 1;
  }
  db.exec('COMMIT');
  return { inserted, skipped };
}

if (import.meta.url === `file://${process.argv[1]?.replace(/\\/g, '/')}` || process.argv[1]?.endsWith('import-exercise-dataset.ts')) {
  const r = importDataset();
  const db = getDb();
  const total = (db.prepare('SELECT count(*) AS c FROM exercises').get() as { c: number }).c;
  const gv = (db.prepare("SELECT count(*) AS c FROM exercises WHERE source='gymvisual'").get() as { c: number }).c;
  console.log(`[import] 开源库写入 ${r.inserted} 条（跳过 ${r.skipped}）· 动作总数 ${total}（其中开源 ${gv}）`);
}
