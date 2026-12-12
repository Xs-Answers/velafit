/** 动作库检索（含筛选与分类法），以及「按性别选素材」的映射 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from '../client.ts';
import { normalizeQuery, toFtsQuery, isShortQuery } from '../../domain/search.ts';
import { mediaUrl } from '../import-exercise-dataset.ts';

export type ExerciseRow = {
  id: number;
  external_id: string | null;
  dataset_id: string | null;
  source: string;
  name_zh: string;
  name_en: string | null;
  difficulty: string | null;
  training_type: string | null;
  body_parts: string | null;
  primary_muscles: string | null;
  secondary_muscles: string | null;
  equipment: string | null;
  equipment_label: string | null;
  image_url: string | null;
  gif_url: string | null;
  image_url_female: string | null;
  gif_url_female: string | null;
  media_kind: string | null;
  instructions_zh: string | null;
  attribution: string | null;
};

const COLS = `e.id, e.external_id, e.dataset_id, e.source, e.name_zh, e.name_en, e.difficulty,
  e.training_type, e.body_parts, e.primary_muscles, e.secondary_muscles, e.equipment,
  e.equipment_label, e.image_url, e.gif_url, e.image_url_female, e.gif_url_female,
  e.media_kind, e.instructions_zh, e.attribution`;

export type Gender = 'male' | 'female' | 'other';

/** 素材按性别挑：女版有就上女版，没有就退回中性版，并把实际用的是哪版告诉前端 */
export function pickMedia(row: ExerciseRow, gender: Gender = 'other') {
  const preferFemale = gender === 'female';
  const image = preferFemale ? row.image_url_female ?? row.image_url : row.image_url;
  const gif = preferFemale ? row.gif_url_female ?? row.gif_url : row.gif_url;
  const kind = preferFemale ? (row.image_url_female || row.gif_url_female ? 'female' : row.media_kind ?? 'neutral') : row.media_kind ?? 'neutral';
  return {
    imageUrl: mediaUrl(image),
    gifUrl: mediaUrl(gif),
    mediaKind: kind,
    hasFemale: Boolean(row.image_url_female || row.gif_url_female)
  };
}

export function toClientExercise(row: ExerciseRow, gender: Gender = 'other') {
  return {
    id: row.id,
    externalId: row.external_id,
    datasetId: row.dataset_id,
    source: row.source,
    name: row.name_zh,
    nameEn: row.name_en,
    difficulty: row.difficulty,
    trainingType: row.training_type,
    bodyParts: row.body_parts,
    primaryMuscles: row.primary_muscles,
    secondaryMuscles: row.secondary_muscles,
    equipment: row.equipment,
    equipmentLabel: row.equipment_label,
    instructions: row.instructions_zh,
    attribution: row.attribution,
    ...pickMedia(row, gender)
  };
}

export function searchExercises(
  params: {
    q?: string;
    bodyPart?: string;
    difficulty?: string;
    equipment?: string;
    trainingType?: string;
    source?: string;
    hasMedia?: boolean;
    limit?: number;
    offset?: number;
  },
  db: DatabaseSync = getDb()
): { items: ExerciseRow[]; total: number } {
  const limit = Math.min(params.limit ?? 30, 100);
  const offset = params.offset ?? 0;
  const where: string[] = [];
  const args: Array<string | number> = [];

  if (params.bodyPart) {
    where.push("(e.body_parts LIKE ? OR e.body_parts LIKE ?)");
    args.push(`${params.bodyPart};%`, `%;${params.bodyPart}%`);
  }
  if (params.difficulty) {
    where.push('e.difficulty = ?');
    args.push(params.difficulty);
  }
  if (params.equipment) {
    where.push('e.equipment = ?');
    args.push(params.equipment);
  }
  if (params.trainingType) {
    where.push('e.training_type = ?');
    args.push(params.trainingType);
  }
  if (params.source === 'local' || params.source === 'orea' || params.source === 'gymvisual') {
    where.push('e.source = ?');
    args.push(params.source);
  }
  if (params.hasMedia) where.push('e.gif_url IS NOT NULL');

  const q = params.q ? normalizeQuery(params.q) : '';
  if (q) {
    if (!isShortQuery(q)) {
      where.push('e.id IN (SELECT rowid FROM exercises_fts WHERE exercises_fts MATCH ?)');
      args.push(toFtsQuery(q));
    } else {
      where.push("(e.name_zh LIKE ? OR coalesce(e.aliases,'') LIKE ?)");
      args.push(`%${q}%`, `%${q}%`);
    }
  }

  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';
  const total = (db.prepare(`SELECT count(*) AS c FROM exercises e ${whereSql}`).get(...args) as { c: number }).c;
  const items = db
    .prepare(`SELECT ${COLS} FROM exercises e ${whereSql} ORDER BY e.source = 'orea' DESC, e.id LIMIT ? OFFSET ?`)
    .all(...args, limit, offset) as ExerciseRow[];
  return { items, total };
}

export function getExercise(id: number, db: DatabaseSync = getDb()): Record<string, unknown> | null {
  const row = db
    .prepare(
      `SELECT ${COLS},
         group_concat(DISTINCT b.name_zh) AS body_parts_label,
         group_concat(DISTINCT q.name_zh) AS equipment_zh
       FROM exercises e
       LEFT JOIN body_parts b ON (';' || e.body_parts || ';') LIKE ('%;' || b.id || ';%')
       LEFT JOIN equipments q ON q.id = e.equipment
       WHERE e.id = ? GROUP BY e.id`
    )
    .get(id) as (ExerciseRow & { body_parts_label: string | null; equipment_zh: string | null; instruction_steps_zh?: string | null }) | undefined;
  if (!row) return null;

  const steps = db.prepare('SELECT instruction_steps_zh FROM exercises WHERE id = ?').get(id) as
    | { instruction_steps_zh: string | null }
    | undefined;

  return {
    ...toClientExercise(row),
    bodyPartsLabel: row.body_parts_label,
    equipmentZh: row.equipment_zh,
    steps: steps?.instruction_steps_zh ? (JSON.parse(steps.instruction_steps_zh) as string[]) : null
  };
}

export function taxonomy(db: DatabaseSync = getDb()): {
  bodyParts: Array<{ id: string; name: string; count: number }>;
  equipments: Array<{ id: string; name: string; count: number }>;
  difficulties: Array<{ id: string; count: number }>;
  trainingTypes: Array<{ id: string; count: number }>;
  sources: Array<{ id: string; count: number }>;
} {
  const bodyParts = db
    .prepare(
      `SELECT b.id AS id, coalesce(b.name_zh, b.id) AS name, count(e.id) AS count
       FROM body_parts b LEFT JOIN exercises e ON (';' || e.body_parts || ';') LIKE ('%;' || b.id || ';%')
       GROUP BY b.id ORDER BY count DESC`
    )
    .all() as Array<{ id: string; name: string; count: number }>;
  const equipments = db
    .prepare(
      `SELECT q.id AS id, coalesce(q.name_zh, q.id) AS name, count(e.id) AS count
       FROM equipments q LEFT JOIN exercises e ON e.equipment = q.id
       GROUP BY q.id ORDER BY count DESC`
    )
    .all() as Array<{ id: string; name: string; count: number }>;
  const difficulties = db
    .prepare("SELECT coalesce(difficulty, 'unknown') AS id, count(*) AS count FROM exercises GROUP BY difficulty ORDER BY count DESC")
    .all() as Array<{ id: string; count: number }>;
  const trainingTypes = db
    .prepare("SELECT coalesce(training_type, 'unknown') AS id, count(*) AS count FROM exercises GROUP BY training_type ORDER BY count DESC")
    .all() as Array<{ id: string; count: number }>;
  const sources = db
    .prepare('SELECT source AS id, count(*) AS count FROM exercises GROUP BY source ORDER BY count DESC')
    .all() as Array<{ id: string; count: number }>;
  return { bodyParts, equipments, difficulties, trainingTypes, sources };
}

export function libraryRows(db: DatabaseSync = getDb()): Array<{
  id: number;
  name_zh: string;
  name_en: string | null;
  difficulty: string | null;
  training_type: string | null;
  body_parts: string | null;
  equipment: string | null;
}> {
  return db
    .prepare('SELECT id, name_zh, name_en, difficulty, training_type, body_parts, equipment FROM exercises')
    .all() as Array<{
    id: number;
    name_zh: string;
    name_en: string | null;
    difficulty: string | null;
    training_type: string | null;
    body_parts: string | null;
    equipment: string | null;
  }>;
}
