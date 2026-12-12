import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

/** apps/api/data —— 可通过环境变量挪走（测试用临时目录） */
export const DATA_DIR = process.env.OREA_DATA_DIR
  ? resolve(process.env.OREA_DATA_DIR)
  : resolve(here, '../../data');

export const DB_PATH = process.env.OREA_DB ?? join(DATA_DIR, 'orea.db');
export const RAW_DIR = resolve(here, '../../data/raw');

let instance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (instance) return instance;
  mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');
  db.exec('PRAGMA busy_timeout = 5000');
  instance = db;
  return db;
}

export function closeDb(): void {
  instance?.close();
  instance = null;
}

export function schemaSql(): string {
  return readFileSync(join(here, 'schema.sql'), 'utf8');
}

export function applySchema(db: DatabaseSync = getDb()): void {
  db.exec(schemaSql());
}

export function dbStats(db: DatabaseSync = getDb()): Record<string, number> {
  const tables = [
    'foods', 'food_aliases', 'barcode_products', 'label_scans', 'food_entries',
    'exercises', 'muscles', 'equipments', 'body_parts', 'workout_plans',
    'workout_sessions', 'weight_entries', 'water_entries', 'weekly_reports', 'agent_turns'
  ];
  const out: Record<string, number> = {};
  for (const t of tables) {
    try {
      const row = db.prepare(`SELECT count(*) AS c FROM ${t}`).get() as { c: number } | undefined;
      out[t] = row?.c ?? 0;
    } catch {
      out[t] = -1;
    }
  }
  return out;
}
