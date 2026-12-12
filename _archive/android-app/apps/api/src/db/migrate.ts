import { applySchema, DB_PATH, dbStats, getDb } from './client.ts';

const db = getDb();
applySchema(db);
const version = (db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version;
console.log(`[migrate] schema applied · db=${DB_PATH} · user_version=${version}`);
console.log('[migrate] counts:', JSON.stringify(dbStats(db)));
