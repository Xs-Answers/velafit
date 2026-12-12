import type { FastifyInstance } from 'fastify';
import {
  calendar,
  createActivity,
  deleteActivity,
  listActivities,
  listTypes,
  seedActivityTypes
} from '../db/repo/activities.ts';
import { getDb } from '../db/client.ts';
import { endOfWeek, startOfWeek, today } from '../domain/dates.ts';
import { CATEGORY_LABEL } from '../domain/activity.ts';

export function activityRoutes(app: FastifyInstance): void {
  seedActivityTypes(getDb());

  app.get('/api/activity-types', async () => ({
    categories: CATEGORY_LABEL,
    types: listTypes()
  }));

  /** 区间内的运动记录 + 日历 + 汇总 */
  app.get('/api/activities', async (req) => {
    const q = req.query as { from?: string; to?: string; month?: string };
    let from = q.from;
    let to = q.to;
    if (q.month && /^\d{4}-\d{2}$/.test(q.month)) {
      from = `${q.month}-01`;
      const [y, m] = q.month.split('-').map(Number);
      to = `${q.month}-${String(new Date(y!, m!, 0).getDate()).padStart(2, '0')}`;
    }
    const anchor = today();
    from = from ?? startOfWeek(anchor);
    to = to ?? endOfWeek(anchor);

    const items = listActivities(from, to);
    const days = calendar(from, to);
    const kcal = items.reduce((s, x) => s + x.kcal, 0);
    const minutes = Math.round(items.reduce((s, x) => s + x.duration_sec, 0) / 60);
    return {
      from,
      to,
      items,
      days,
      totals: {
        count: items.length,
        kcal: Math.round(kcal),
        minutes,
        activeDays: days.length,
        avgKcal: days.length ? Math.round(kcal / days.length) : 0
      }
    };
  });

  app.post('/api/activities', async (req, reply) => {
    const body = req.body as
      | {
          date?: string;
          typeId?: string;
          kcal?: number;
          distanceKm?: number | null;
          durationSec?: number;
          startTime?: string | null;
          endTime?: string | null;
          note?: string | null;
        }
      | undefined;
    if (!body?.typeId) return reply.code(400).send({ error: 'need_type', message: '先选一个运动项目' });
    try {
      const row = createActivity({
        date: body.date ?? today(),
        typeId: body.typeId,
        kcal: body.kcal,
        distanceKm: body.distanceKm ?? null,
        durationSec: body.durationSec ?? 0,
        startTime: body.startTime ?? null,
        endTime: body.endTime ?? null,
        note: body.note ?? null
      });
      return { ok: true, activity: row };
    } catch (err) {
      return reply.code(400).send({ error: 'create_failed', message: err instanceof Error ? err.message : String(err) });
    }
  });

  app.delete('/api/activities/:id', async (req, reply) => {
    const id = Number((req.params as { id: string }).id);
    if (!deleteActivity(id)) return reply.code(404).send({ error: 'not_found', id });
    return { ok: true };
  });
}
