/**
 * 轻量迁移：schema.sql 用的是 CREATE TABLE IF NOT EXISTS，
 * 老库里加不了新列，这里按需 ALTER（幂等）。
 */
import type { DatabaseSync } from 'node:sqlite';
import { getDb } from './client.ts';

const COLUMNS: Array<[string, string, string]> = [
  ['exercises', 'source', "TEXT NOT NULL DEFAULT 'orea'"],
  ['exercises', 'dataset_id', 'TEXT'],
  ['exercises', 'gif_url', 'TEXT'],
  ['exercises', 'image_url_female', 'TEXT'],
  ['exercises', 'gif_url_female', 'TEXT'],
  ['exercises', 'instructions_zh', 'TEXT'],
  ['exercises', 'instruction_steps_zh', 'TEXT'],
  ['exercises', 'media_kind', 'TEXT'],
  ['exercises', 'equipment_label', 'TEXT'],
  ['exercises', 'attribution', 'TEXT']
];

export function runLightMigrations(db: DatabaseSync = getDb()): string[] {
  const done: string[] = [];
  for (const [table, column, type] of COLUMNS) {
    const info = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
    if (!info.some((c) => c.name === column)) {
      db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
      done.push(`${table}.${column}`);
    }
  }
  // 新列建完才能建索引（schema.sql 里建会撞「no such column」）
  db.exec("CREATE INDEX IF NOT EXISTS idx_ex_source ON exercises(source)");
  db.exec("CREATE INDEX IF NOT EXISTS idx_ex_dataset ON exercises(dataset_id)");
  return done;
}
