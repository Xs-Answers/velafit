/** 重置数据库：删库 → 建表 → 灌数据（含 demo）。跑之前先停掉 API。 */
import { existsSync, rmSync } from 'node:fs';
import { DB_PATH, DATA_DIR } from './client.ts';

const files = [`${DB_PATH}`, `${DB_PATH}-wal`, `${DB_PATH}-shm`];
for (const f of files) {
  if (existsSync(f)) {
    rmSync(f, { force: true });
    console.log(`[reset] removed ${f}`);
  }
}
console.log(`[reset] data dir: ${DATA_DIR}`);
