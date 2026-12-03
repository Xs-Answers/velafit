import Fastify from 'fastify';
import cors from '@fastify/cors';
import { dbStats, applySchema, getDb, DB_PATH } from './db/client.ts';
import { foodsRoutes } from './routes/foods.ts';
import { entriesRoutes } from './routes/entries.ts';
import { statsRoutes } from './routes/stats.ts';
import { workoutRoutes } from './routes/workout.ts';
import { meRoutes } from './routes/me.ts';
import { agentRoutes } from './routes/agent.ts';
import { activityRoutes } from './routes/activities.ts';

const PORT = Number(process.env.PORT ?? 8787);
const HOST = process.env.HOST ?? '0.0.0.0';

const app = Fastify({
  logger: {
    level: process.env.LOG_LEVEL ?? 'info',
    transport: undefined
  }
});

await app.register(cors, { origin: true });

// 启动即确保 schema 存在（幂等），避免第一次跑忘记 migrate
applySchema(getDb());

app.get('/api/health', async () => ({
  ok: true,
  service: 'orea-api',
  version: '0.1.0',
  db: DB_PATH,
  counts: dbStats(),
  time: new Date().toISOString()
}));

foodsRoutes(app);
entriesRoutes(app);
statsRoutes(app);
workoutRoutes(app);
meRoutes(app);
agentRoutes(app);
activityRoutes(app);

app.setErrorHandler((error: unknown, _req, reply) => {
  app.log.error({ err: error }, 'request failed');
  const e = error as { statusCode?: number; code?: string; message?: string };
  const status = e.statusCode && e.statusCode >= 400 ? e.statusCode : 500;
  reply.code(status).send({
    error: e.code ?? 'internal_error',
    message: e.message ?? '未知错误'
  });
});

const close = async () => {
  await app.close();
  process.exit(0);
};
process.on('SIGINT', close);
process.on('SIGTERM', close);

await app.listen({ port: PORT, host: HOST });
app.log.info(`orea-api listening on http://127.0.0.1:${PORT} (db=${DB_PATH})`);
